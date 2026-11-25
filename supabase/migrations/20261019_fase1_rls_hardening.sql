-- ==============================================================================
-- FORTECRED / ALFAJUROS — FASE 1: HARDENING DEFINITIVO DE SEGURANÇA E RLS
-- ARQUIVO: supabase/migrations/20261019_fase1_rls_hardening.sql
-- VERSÃO: 4.0 (AUDITORIA CRÍTICA FINAL — OPÇÃO B DEFINITIVA)
-- STATUS: PREPARADO EXCLUSIVAMENTE PARA REVISÃO. NÃO EXECUTADO EM PRODUÇÃO.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. CAMADA DE PRIVILÉGIOS SQL (GRANT / REVOKE)
-- Princípio do Menor Privilégio: revoga mutações desnecessárias do papel anon
-- e protege tabelas sensíveis de sistema contra escrita client-side
-- ------------------------------------------------------------------------------
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON SCHEMA public FROM anon;
GRANT USAGE ON SCHEMA public TO anon;

-- Revoga execução irrestrita de funções para anon e public (neutraliza brechas de SECURITY DEFINER legadas)
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon, public;

-- Garante que o papel authenticated não consiga apagar/alterar logs nem assinaturas
REVOKE UPDATE, DELETE ON public.audit_logs FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.subscriptions FROM authenticated, anon;

-- Define defaults de user_id como auth.uid() para garantir consistência operacional
ALTER TABLE public.clients ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.loans ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.loan_installments ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.payments ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.collections ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.cash_transactions ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.brique_products ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.brique_sales ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.audit_logs ALTER COLUMN user_id SET DEFAULT auth.uid();

-- ------------------------------------------------------------------------------
-- 2. FUNÇÃO E TRIGGERS DE PROTEÇÃO CONTRA TRANSFERÊNCIA DE PROPRIEDADE (user_id)
-- Instalado em TODAS as tabelas operacionais privadas. Bloqueia alterações
-- de user_id realizadas por sessões autenticadas comuns.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tr_prevent_user_id_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Se o user_id estiver sendo alterado por um usuário comum (authenticated/anon)
  IF auth.role() IN ('authenticated', 'anon') AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'A transferência de propriedade (alteração de user_id) é terminantemente proibida.' 
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_protect_client_owner ON public.clients;
CREATE TRIGGER tr_protect_client_owner
  BEFORE UPDATE ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.tr_prevent_user_id_change();

DROP TRIGGER IF EXISTS tr_protect_loan_owner ON public.loans;
CREATE TRIGGER tr_protect_loan_owner
  BEFORE UPDATE ON public.loans
  FOR EACH ROW EXECUTE FUNCTION public.tr_prevent_user_id_change();

DROP TRIGGER IF EXISTS tr_protect_installment_owner ON public.loan_installments;
CREATE TRIGGER tr_protect_installment_owner
  BEFORE UPDATE ON public.loan_installments
  FOR EACH ROW EXECUTE FUNCTION public.tr_prevent_user_id_change();

DROP TRIGGER IF EXISTS tr_protect_payment_owner ON public.payments;
CREATE TRIGGER tr_protect_payment_owner
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.tr_prevent_user_id_change();

DROP TRIGGER IF EXISTS tr_protect_collection_owner ON public.collections;
CREATE TRIGGER tr_protect_collection_owner
  BEFORE UPDATE ON public.collections
  FOR EACH ROW EXECUTE FUNCTION public.tr_prevent_user_id_change();

DROP TRIGGER IF EXISTS tr_protect_cash_owner ON public.cash_transactions;
CREATE TRIGGER tr_protect_cash_owner
  BEFORE UPDATE ON public.cash_transactions
  FOR EACH ROW EXECUTE FUNCTION public.tr_prevent_user_id_change();

DROP TRIGGER IF EXISTS tr_protect_brique_prod_owner ON public.brique_products;
CREATE TRIGGER tr_protect_brique_prod_owner
  BEFORE UPDATE ON public.brique_products
  FOR EACH ROW EXECUTE FUNCTION public.tr_prevent_user_id_change();

DROP TRIGGER IF EXISTS tr_protect_brique_sale_owner ON public.brique_sales;
CREATE TRIGGER tr_protect_brique_sale_owner
  BEFORE UPDATE ON public.brique_sales
  FOR EACH ROW EXECUTE FUNCTION public.tr_prevent_user_id_change();

-- ------------------------------------------------------------------------------
-- 3. FUNÇÃO E TRIGGER DE BLINDAGEM DO PERFIL (PROTEÇÃO DE ROLE)
-- Impede autopromoção para ADMIN tanto em INSERT quanto em UPDATE
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tr_protect_profile_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Em INSERT por cliente comum, força o cargo padrão 'OPERADOR' (impede envio de role=ADMIN no cadastro)
  IF TG_OP = 'INSERT' THEN
    IF auth.role() IN ('authenticated', 'anon') THEN
      NEW.role := 'OPERADOR';
    END IF;
    RETURN NEW;
  END IF;

  -- Em UPDATE por cliente comum, bloqueia qualquer alteração direta de cargo
  IF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      IF current_setting('fortecred.allow_role_change', true) IS DISTINCT FROM 'true' AND auth.role() IN ('authenticated', 'anon') THEN
        RAISE EXCEPTION 'Modificação de cargo (role) não autorizada via cliente.' 
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_protect_profile_role ON public.profiles;
CREATE TRIGGER tr_protect_profile_role
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.tr_protect_profile_role();

-- ------------------------------------------------------------------------------
-- 4. FUNÇÃO RPC ADMINISTRATIVA CONTROLADA PARA GESTÃO DE CARGOS
-- Permite que administradores gerenciem papéis sem abrir brechas de frontend
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles 
    WHERE id = auth.uid() AND role = 'ADMIN'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM public;
REVOKE ALL ON FUNCTION public.is_admin() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_user_role(p_target_user_id UUID, p_new_role TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- 1. Verifica se quem está executando é comprovadamente ADMIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acesso negado: apenas administradores podem alterar cargos.' USING ERRCODE = '42501';
  END IF;

  -- 2. Valida cargo informado
  IF p_new_role NOT IN ('ADMIN', 'GERENTE', 'OPERADOR', 'COBRADOR', 'USER') THEN
    RAISE EXCEPTION 'Cargo inválido: %', p_new_role USING ERRCODE = '22023';
  END IF;

  -- 3. Habilita flag de sessão segura para permitir o UPDATE passar pelo trigger
  PERFORM set_config('fortecred.allow_role_change', 'true', true);

  -- 4. Executa a alteração
  UPDATE public.profiles 
  SET role = p_new_role, updated_at = NOW() 
  WHERE id = p_target_user_id;

  RETURN jsonb_build_object('success', true, 'target_user_id', p_target_user_id, 'new_role', p_new_role);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_user_role(UUID, TEXT) FROM public;
REVOKE ALL ON FUNCTION public.admin_set_user_role(UUID, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(UUID, TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 5. HABILITAÇÃO DE ROW LEVEL SECURITY (RLS) NAS 12 TABELAS
-- ------------------------------------------------------------------------------
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brique_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brique_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- 6. REMOÇÃO DINÂMICA DE TODAS AS POLÍTICAS EXISTENTES (ELIMINA SOBREPOSIÇÃO 'OR')
-- ------------------------------------------------------------------------------
DO $$ 
DECLARE 
    r RECORD;
BEGIN
    FOR r IN (
        SELECT policyname, tablename 
        FROM pg_policies 
        WHERE schemaname = 'public' 
          AND tablename IN (
            'clients', 'loans', 'loan_installments', 'payments', 
            'collections', 'cash_transactions', 'brique_products', 
            'brique_sales', 'audit_logs', 'settings', 'profiles', 'subscriptions'
          )
    ) 
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
    END LOOP;
END $$;

-- ------------------------------------------------------------------------------
-- 7. POLÍTICAS RLS DEFINITIVAS — OPÇÃO B (ESTRITO POR PROPRIETÁRIO)
-- Nenhuma política operacional permite acesso cruzado por ADMIN ou company_id
-- ------------------------------------------------------------------------------

-- 7.1 CLIENTS (Clientes)
CREATE POLICY "clients_select_owner" ON public.clients
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "clients_insert_owner" ON public.clients
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "clients_update_owner" ON public.clients
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "clients_delete_owner" ON public.clients
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 7.2 LOANS (Empréstimos: exige obrigatoriamente que client_id pertença ao mesmo auth.uid)
CREATE POLICY "loans_select_owner" ON public.loans
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "loans_insert_owner" ON public.loans
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid() 
    AND client_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.clients c WHERE c.id = loans.client_id AND c.user_id = auth.uid())
  );

CREATE POLICY "loans_update_owner" ON public.loans
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid() 
    AND client_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.clients c WHERE c.id = loans.client_id AND c.user_id = auth.uid())
  );

CREATE POLICY "loans_delete_owner" ON public.loans
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 7.3 LOAN_INSTALLMENTS (Parcelas: exige obrigatoriamente que loan_id pertença ao mesmo auth.uid)
CREATE POLICY "installments_select_owner" ON public.loan_installments
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "installments_insert_owner" ON public.loan_installments
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid() 
    AND loan_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.loans l WHERE l.id = loan_installments.loan_id AND l.user_id = auth.uid())
  );

CREATE POLICY "installments_update_owner" ON public.loan_installments
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid() 
    AND loan_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.loans l WHERE l.id = loan_installments.loan_id AND l.user_id = auth.uid())
  );

CREATE POLICY "installments_delete_owner" ON public.loan_installments
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 7.4 PAYMENTS (Pagamentos: exige validação relacional estrita do empréstimo e parcela)
CREATE POLICY "payments_select_owner" ON public.payments
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "payments_insert_owner" ON public.payments
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid() 
    AND (loan_id IS NULL OR EXISTS (SELECT 1 FROM public.loans l WHERE l.id = payments.loan_id AND l.user_id = auth.uid()))
    AND (installment_id IS NULL OR EXISTS (SELECT 1 FROM public.loan_installments i WHERE i.id = payments.installment_id AND i.user_id = auth.uid()))
  );

CREATE POLICY "payments_update_owner" ON public.payments
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid() 
    AND (loan_id IS NULL OR EXISTS (SELECT 1 FROM public.loans l WHERE l.id = payments.loan_id AND l.user_id = auth.uid()))
    AND (installment_id IS NULL OR EXISTS (SELECT 1 FROM public.loan_installments i WHERE i.id = payments.installment_id AND i.user_id = auth.uid()))
  );

CREATE POLICY "payments_delete_owner" ON public.payments
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 7.5 COLLECTIONS (Cobranças: exige validação relacional do cliente e do empréstimo)
CREATE POLICY "collections_select_owner" ON public.collections
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "collections_insert_owner" ON public.collections
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid() 
    AND (client_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.clients c WHERE c.id = collections.client_id AND c.user_id = auth.uid()))
    AND (loan_id IS NULL OR EXISTS (SELECT 1 FROM public.loans l WHERE l.id = collections.loan_id AND l.user_id = auth.uid()))
  );

CREATE POLICY "collections_update_owner" ON public.collections
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid() 
    AND (client_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.clients c WHERE c.id = collections.client_id AND c.user_id = auth.uid()))
    AND (loan_id IS NULL OR EXISTS (SELECT 1 FROM public.loans l WHERE l.id = collections.loan_id AND l.user_id = auth.uid()))
  );

CREATE POLICY "collections_delete_owner" ON public.collections
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 7.6 CASH_TRANSACTIONS (Transações de Caixa)
-- Registros históricos com user_id IS NULL permanecem inacessíveis para todos os clientes
CREATE POLICY "cash_select_owner" ON public.cash_transactions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "cash_insert_owner" ON public.cash_transactions
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "cash_update_owner" ON public.cash_transactions
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "cash_delete_owner" ON public.cash_transactions
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 7.7 BRIQUE_PRODUCTS (Estoque do Brique)
CREATE POLICY "brique_products_select_owner" ON public.brique_products
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "brique_products_insert_owner" ON public.brique_products
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "brique_products_update_owner" ON public.brique_products
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "brique_products_delete_owner" ON public.brique_products
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 7.8 BRIQUE_SALES (Vendas do Brique: exige que product_id pertença ao mesmo auth.uid)
CREATE POLICY "brique_sales_select_owner" ON public.brique_sales
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "brique_sales_insert_owner" ON public.brique_sales
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid() 
    AND product_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.brique_products p WHERE p.id = brique_sales.product_id AND p.user_id = auth.uid())
  );

CREATE POLICY "brique_sales_update_owner" ON public.brique_sales
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid() 
    AND product_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.brique_products p WHERE p.id = brique_sales.product_id AND p.user_id = auth.uid())
  );

CREATE POLICY "brique_sales_delete_owner" ON public.brique_sales
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 7.9 AUDIT_LOGS (Logs de Auditoria - Inserção pelo proprietário; Imutáveis)
CREATE POLICY "audit_logs_select_owner" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "audit_logs_insert_owner" ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- 7.10 SETTINGS (Configurações: isolamento estrito por proprietário — Opção B definitiva)
CREATE POLICY "settings_select_owner" ON public.settings
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "settings_insert_owner" ON public.settings
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "settings_update_owner" ON public.settings
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "settings_delete_owner" ON public.settings
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 7.11 PROFILES (Perfis de Usuários: acesso exclusivo ao próprio perfil)
CREATE POLICY "profiles_select_owner" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid());

CREATE POLICY "profiles_insert_owner" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

CREATE POLICY "profiles_update_owner" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- 7.12 SUBSCRIPTIONS (Assinaturas: Leitura estrita pelo proprietário; Escrita client-side negada)
CREATE POLICY "subscriptions_select_owner" ON public.subscriptions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- ------------------------------------------------------------------------------
-- 8. ROTINA RPC ATÔMICA E SEGURA PARA BAIXA FINANCEIRA DE PARCELAS
-- Blindada contra execução anônima e com validação estrita de tenant (auth.uid())
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_loan_payment(
  p_idempotency_key TEXT,
  p_payment_id TEXT,
  p_loan_id TEXT,
  p_installment_id TEXT,
  p_amount_paid NUMERIC(12,2),
  p_principal_paid NUMERIC(12,2),
  p_fine_paid NUMERIC(12,2),
  p_interest_paid NUMERIC(12,2),
  p_payment_method TEXT,
  p_client_name TEXT,
  p_operator_email TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing_pay_id TEXT;
  v_inst RECORD;
  v_loan RECORD;
  v_new_paid NUMERIC(12,2);
  v_new_fine_paid NUMERIC(12,2);
  v_new_interest_paid NUMERIC(12,2);
  v_inst_status TEXT;
  v_all_paid BOOLEAN;
  v_cash_id TEXT;
  v_current_uid UUID;
BEGIN
  -- 1. Exige autenticação ativa
  v_current_uid := auth.uid();
  IF v_current_uid IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: operação requer usuário autenticado.' USING ERRCODE = '42501';
  END IF;

  -- 2. Validação de valor positivo
  IF p_amount_paid <= 0 THEN
    RAISE EXCEPTION 'Valor pago deve ser maior que zero (Informado: R$ %).', p_amount_paid USING ERRCODE = '22023';
  END IF;

  -- 3. Verificação de idempotência estrita por usuário
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_pay_id 
    FROM public.payments 
    WHERE idempotency_key = p_idempotency_key AND user_id = v_current_uid 
    LIMIT 1;

    IF v_existing_pay_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'success', true, 
        'idempotent', true, 
        'payment_id', v_existing_pay_id, 
        'message', 'Pagamento já processado anteriormente.'
      );
    END IF;
  END IF;

  -- 4. Valida se o empréstimo pertence estritamente ao usuário autenticado (Opção B)
  SELECT * INTO v_loan 
  FROM public.loans 
  WHERE id = p_loan_id AND user_id = v_current_uid 
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Empréstimo % não encontrado ou você não tem permissão de acesso.', p_loan_id 
      USING ERRCODE = '42501';
  END IF;

  -- 5. Valida se a parcela pertence estritamente ao mesmo empréstimo e usuário
  SELECT * INTO v_inst 
  FROM public.loan_installments 
  WHERE id = p_installment_id AND loan_id = p_loan_id AND user_id = v_current_uid 
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parcela % não encontrada para o contrato %.', p_installment_id, p_loan_id 
      USING ERRCODE = '42501';
  END IF;

  -- 6. Inserir Registro de Pagamento na tabela payments vinculando obrigatoriamente auth.uid()
  INSERT INTO public.payments (
    id, idempotency_key, loan_id, installment_id, installment_number,
    client_name, amount_paid, principal_paid, fine_paid, interest_paid,
    payment_method, operator_email, user_id, notes
  ) VALUES (
    p_payment_id, p_idempotency_key, p_loan_id, p_installment_id, COALESCE(v_inst.installment_number, v_inst.number, 1),
    p_client_name, p_amount_paid, p_principal_paid, p_fine_paid, p_interest_paid,
    p_payment_method, p_operator_email, v_current_uid, p_notes
  );

  -- 7. Atualizar Parcela do Empréstimo
  v_new_paid := COALESCE(v_inst.paid_amount, 0) + p_principal_paid;
  v_new_fine_paid := COALESCE(v_inst.fine_paid_amount, 0) + p_fine_paid;
  v_new_interest_paid := COALESCE(v_inst.interest_paid_amount, 0) + p_interest_paid;

  IF v_new_paid >= COALESCE(v_inst.amount, 0) THEN
    v_inst_status := 'PAGA';
  ELSIF v_new_paid > 0 THEN
    v_inst_status := 'PARCIAL';
  ELSE
    v_inst_status := COALESCE(v_inst.status, 'PENDENTE');
  END IF;

  UPDATE public.loan_installments
  SET paid_amount = v_new_paid,
      fine_paid_amount = v_new_fine_paid,
      interest_paid_amount = v_new_interest_paid,
      status = v_inst_status,
      payment_date = CASE WHEN v_inst_status = 'PAGA' THEN CURRENT_DATE ELSE payment_date END,
      updated_at = NOW()
  WHERE id = p_installment_id AND user_id = v_current_uid;

  -- 8. Verificar se todas as parcelas do empréstimo estão quitadas
  SELECT NOT EXISTS (
    SELECT 1 FROM public.loan_installments 
    WHERE loan_id = p_loan_id AND user_id = v_current_uid AND status != 'PAGA'
  ) INTO v_all_paid;

  UPDATE public.loans 
  SET status = CASE WHEN v_all_paid THEN 'QUITADO' ELSE status END,
      updated_at = NOW()
  WHERE id = p_loan_id AND user_id = v_current_uid;

  -- 9. Inserir Movimentação de Entrada no Caixa vinculando obrigatoriamente auth.uid()
  v_cash_id := 'tx_' || p_payment_id;
  INSERT INTO public.cash_transactions (
    id, type, category, amount, description, operator_email, date, client_name, payment_method, user_id
  ) VALUES (
    v_cash_id, 'ENTRADA', 'PAGAMENTO_PARCELA', p_amount_paid,
    'Pagamento Parcela ' || COALESCE(v_inst.installment_number, v_inst.number, 1) || ' - ' || p_client_name || ' (Contrato #' || v_loan.contract_number || ')',
    p_operator_email, NOW(), p_client_name, p_payment_method, v_current_uid
  ) ON CONFLICT (id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'payment_id', p_payment_id,
    'installment_status', v_inst_status,
    'loan_status', CASE WHEN v_all_paid THEN 'QUITADO' ELSE v_loan.status END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.register_loan_payment FROM public, anon;
GRANT EXECUTE ON FUNCTION public.register_loan_payment TO authenticated;
