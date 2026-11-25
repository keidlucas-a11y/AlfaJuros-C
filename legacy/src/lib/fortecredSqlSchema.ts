export const FORTECRED_SQL_SCHEMA = `-- ====================================================================
-- AlfaJuros - SISTEMA PROFISSIONAL DE GESTÃO DE EMPRÉSTIMOS E CRÉDITO
-- SCRIPT DE BANCO DE DADOS SUPABASE / POSTGRESQL COM RLS E TRACEABILIDADE
-- ====================================================================

-- 1. TABELA DE PERFIS DE USUÁRIOS (ROLES: ADMIN, GERENTE, OPERADOR, COBRADOR, USER)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'OPERADOR',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- GARANTIR QUE AS COLUNAS EXISTAM SE A TABELA FOI CRIADA ANTERIORMENTE COM OUTRO ESQUEMA
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS full_name TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS company_id UUID;
ALTER TABLE public.profiles ALTER COLUMN company_id DROP DEFAULT;
ALTER TABLE public.profiles ALTER COLUMN company_id DROP NOT NULL;

-- 2. TABELA DE CLIENTES / MUTUÁRIOS
CREATE TABLE IF NOT EXISTS public.clients (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  cpf TEXT NOT NULL,
  rg TEXT,
  birth_date TEXT,
  gender TEXT,
  marital_status TEXT,
  profession TEXT,
  monthly_income NUMERIC(12,2) DEFAULT 0,
  mother_name TEXT,
  father_name TEXT,
  phone TEXT NOT NULL,
  whatsapp TEXT,
  email TEXT,
  cep TEXT,
  street TEXT,
  number TEXT,
  complement TEXT,
  neighborhood TEXT,
  city TEXT,
  state TEXT,
  bank TEXT,
  agency TEXT,
  account TEXT,
  pix_key TEXT,
  credit_limit NUMERIC(12,2) DEFAULT 10000,
  internal_score INTEGER DEFAULT 750,
  risk_class TEXT DEFAULT 'BAIXO_RISCO' CHECK (risk_class IN ('BAIXO_RISCO', 'MEDIO_RISCO', 'ALTO_RISCO')),
  status TEXT DEFAULT 'ATIVO' CHECK (status IN ('ATIVO', 'INATIVO', 'BLOQUEADO')),
  observations TEXT,
  commercial_reference TEXT,
  personal_reference_text TEXT,
  "references" JSONB DEFAULT '[]'::jsonb,
  documents JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ATIVO';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS observations TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS commercial_reference TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS personal_reference_text TEXT;
CREATE INDEX IF NOT EXISTS idx_clients_name ON public.clients(name);
CREATE INDEX IF NOT EXISTS idx_clients_cpf ON public.clients(cpf);
CREATE INDEX IF NOT EXISTS idx_clients_phone ON public.clients(phone);
CREATE INDEX IF NOT EXISTS idx_clients_status ON public.clients(status);

-- 3. TABELA DE EMPRÉSTIMOS
CREATE TABLE IF NOT EXISTS public.loans (
  id TEXT PRIMARY KEY,
  contract_number TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id TEXT REFERENCES public.clients(id) ON DELETE CASCADE,
  client_name TEXT NOT NULL,
  client_cpf TEXT NOT NULL,
  client_email TEXT,
  client_phone TEXT,
  requested_amount NUMERIC(12,2) NOT NULL,
  released_amount NUMERIC(12,2) NOT NULL,
  interest_rate NUMERIC(5,2) NOT NULL,
  months INTEGER NOT NULL,
  periodicity TEXT DEFAULT 'MENSAL',
  interest_type TEXT DEFAULT 'PRICE',
  total_payable NUMERIC(12,2) NOT NULL,
  monthly_payment NUMERIC(12,2) NOT NULL,
  status TEXT DEFAULT 'EM_ANALISE' CHECK (status IN ('EM_ANALISE', 'APROVADO', 'QUITADO', 'REJEITADO', 'CANCELADO')),
  purpose TEXT,
  operator_email TEXT,
  overdue_daily_fine NUMERIC(12,2) DEFAULT 10.00,
  overdue_monthly_interest NUMERIC(5,2) DEFAULT 35.00,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. TABELA DE PARCELAS DO EMPRÉSTIMO
CREATE TABLE IF NOT EXISTS public.loan_installments (
  id TEXT PRIMARY KEY,
  loan_id TEXT REFERENCES public.loans(id) ON DELETE CASCADE,
  number INTEGER NOT NULL,
  due_date DATE NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  paid_amount NUMERIC(12,2) DEFAULT 0,
  fine_paid_amount NUMERIC(12,2) DEFAULT 0,
  fine_paid_days INTEGER DEFAULT 0,
  interest_paid_amount NUMERIC(12,2) DEFAULT 0,
  status TEXT DEFAULT 'EM_ABERTO',
  paid_at TIMESTAMPTZ,
  last_fine_paid_date DATE,
  fine_waived_days INTEGER DEFAULT 0,
  fine_waived_amount NUMERIC(12,2) DEFAULT 0,
  fine_waived_at TIMESTAMPTZ
);

ALTER TABLE public.loan_installments ADD COLUMN IF NOT EXISTS last_fine_paid_date DATE;
ALTER TABLE public.loan_installments ADD COLUMN IF NOT EXISTS fine_paid_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.loan_installments ADD COLUMN IF NOT EXISTS fine_paid_days INTEGER DEFAULT 0;
ALTER TABLE public.loan_installments ADD COLUMN IF NOT EXISTS interest_paid_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.loan_installments ADD COLUMN IF NOT EXISTS fine_waived_days INTEGER DEFAULT 0;
ALTER TABLE public.loan_installments ADD COLUMN IF NOT EXISTS fine_waived_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.loan_installments ADD COLUMN IF NOT EXISTS fine_waived_at TIMESTAMPTZ;

-- 5. TABELA DE REGISTROS DE PAGAMENTO (HISTÓRICO E COMPROVANTES)
CREATE TABLE IF NOT EXISTS public.payments (
  id TEXT PRIMARY KEY,
  loan_id TEXT REFERENCES public.loans(id) ON DELETE CASCADE,
  installment_id TEXT REFERENCES public.loan_installments(id),
  installment_number INTEGER NOT NULL,
  client_name TEXT NOT NULL,
  amount_paid NUMERIC(12,2) NOT NULL,
  principal_paid NUMERIC(12,2) NOT NULL,
  fine_paid NUMERIC(12,2) DEFAULT 0,
  interest_paid NUMERIC(12,2) DEFAULT 0,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('PIX', 'DINHEIRO', 'TRANSFERENCIA', 'DEBITO', 'CREDITO')),
  payment_date TIMESTAMPTZ DEFAULT NOW(),
  operator_email TEXT NOT NULL,
  is_reversed BOOLEAN DEFAULT FALSE,
  reversal_reason TEXT,
  reversed_at TIMESTAMPTZ
);

-- 6. TABELA DE HISTÓRICO DE COBRANÇAS
CREATE TABLE IF NOT EXISTS public.collections (
  id TEXT PRIMARY KEY,
  client_id TEXT REFERENCES public.clients(id) ON DELETE CASCADE,
  client_name TEXT NOT NULL,
  loan_id TEXT REFERENCES public.loans(id),
  installment_number INTEGER,
  contact_type TEXT CHECK (contact_type IN ('WHATSAPP', 'LIGACAO', 'VISITA', 'EMAIL')),
  result TEXT,
  payment_promise_date DATE,
  notes TEXT,
  operator_email TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. TABELA DE TRANSAÇÕES FINANCEIRAS DO CAIXA
CREATE TABLE IF NOT EXISTS public.cash_transactions (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('ENTRADA', 'SAIDA')),
  category TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  description TEXT NOT NULL,
  date TIMESTAMPTZ DEFAULT NOW(),
  operator_email TEXT NOT NULL,
  origin TEXT DEFAULT 'EMPRESTIMO',
  product_id TEXT,
  sale_id TEXT,
  client_name TEXT,
  payment_method TEXT
);

ALTER TABLE public.cash_transactions ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE public.cash_transactions ADD COLUMN IF NOT EXISTS origin TEXT DEFAULT 'EMPRESTIMO';
ALTER TABLE public.cash_transactions ADD COLUMN IF NOT EXISTS product_id TEXT;
ALTER TABLE public.cash_transactions ADD COLUMN IF NOT EXISTS sale_id TEXT;
ALTER TABLE public.cash_transactions ADD COLUMN IF NOT EXISTS client_name TEXT;
ALTER TABLE public.cash_transactions ADD COLUMN IF NOT EXISTS payment_method TEXT;

-- 7.1 TABELA DE PRODUTOS DO BRIQUE
CREATE TABLE IF NOT EXISTS public.brique_products (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  stock_quantity INTEGER NOT NULL DEFAULT 1,
  sold_quantity INTEGER NOT NULL DEFAULT 0,
  purchase_date DATE NOT NULL,
  unit_purchase_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  freight_cost NUMERIC(12,2) DEFAULT 0,
  other_expenses NUMERIC(12,2) DEFAULT 0,
  total_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  unit_real_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  target_unit_sale_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  expected_profit NUMERIC(12,2) DEFAULT 0,
  profit_margin_percent NUMERIC(8,2) DEFAULT 0,
  supplier TEXT,
  notes TEXT,
  image_url TEXT,
  status TEXT DEFAULT 'EM_ESTOQUE',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7.2 TABELA DE VENDAS DO BRIQUE
CREATE TABLE IF NOT EXISTS public.brique_sales (
  id TEXT PRIMARY KEY,
  product_id TEXT REFERENCES public.brique_products(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  product_code TEXT NOT NULL,
  quantity_sold INTEGER NOT NULL DEFAULT 1,
  sale_date DATE NOT NULL,
  unit_sale_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount NUMERIC(12,2) DEFAULT 0,
  seller_freight NUMERIC(12,2) DEFAULT 0,
  other_sale_expenses NUMERIC(12,2) DEFAULT 0,
  payment_method TEXT NOT NULL,
  client_name TEXT NOT NULL,
  notes TEXT,
  total_revenue NUMERIC(12,2) NOT NULL DEFAULT 0,
  proportional_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  gross_profit NUMERIC(12,2) NOT NULL DEFAULT 0,
  net_profit NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'CONCLUIDA',
  entry_amount NUMERIC(12,2) DEFAULT 0,
  financed_amount NUMERIC(12,2) DEFAULT 0,
  installments_count INTEGER DEFAULT 1,
  interest_rate NUMERIC(6,2) DEFAULT 0,
  periodicity TEXT DEFAULT 'MENSAL',
  first_due_date DATE,
  installment_value NUMERIC(12,2) DEFAULT 0,
  total_installments_amount NUMERIC(12,2) DEFAULT 0,
  installments JSONB DEFAULT '[]'::jsonb,
  client_id TEXT,
  client_cpf TEXT,
  client_phone TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. TABELA DE LOGS DE AUDITORIA E HISTÓRICO
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_id TEXT,
  details TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS user_id UUID;

-- 9. TABELA DE CONFIGURAÇÕES PESSOAIS POR CONTA (user_id = auth.uid())
CREATE TABLE IF NOT EXISTS public.settings (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  company_name TEXT DEFAULT 'AlfaJuros Gestão de Empréstimos',
  cnpj TEXT DEFAULT '00.000.000/0001-90',
  address TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  whatsapp TEXT DEFAULT '',
  email TEXT DEFAULT '',
  daily_fine NUMERIC(12,2) DEFAULT 10.00,
  monthly_interest NUMERIC(5,2) DEFAULT 35.00,
  days_per_month INTEGER DEFAULT 30,
  apply_daily_fine BOOLEAN DEFAULT TRUE,
  apply_monthly_interest BOOLEAN DEFAULT TRUE,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.settings ALTER COLUMN id DROP DEFAULT;
ALTER TABLE public.settings ADD COLUMN IF NOT EXISTS user_id UUID;

-- 10. TABELA DE CONFIGURAÇÕES DE NOTIFICAÇÕES POR USUÁRIO
CREATE TABLE IF NOT EXISTS public.notification_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL UNIQUE,
  due_reminder_enabled BOOLEAN DEFAULT TRUE,
  due_reminder_days_before INTEGER DEFAULT 3,
  due_today_enabled BOOLEAN DEFAULT TRUE,
  payment_confirmation_enabled BOOLEAN DEFAULT TRUE,
  installment_overdue_enabled BOOLEAN DEFAULT TRUE,
  installment_overdue_repeat_enabled BOOLEAN DEFAULT TRUE,
  installment_overdue_repeat_every_days INTEGER DEFAULT 2,
  proposal_new_enabled BOOLEAN DEFAULT TRUE,
  proposal_pending_enabled BOOLEAN DEFAULT TRUE,
  proposal_pending_first_days INTEGER DEFAULT 2,
  proposal_pending_repeat_every_days INTEGER DEFAULT 2,
  proposal_approved_enabled BOOLEAN DEFAULT TRUE,
  proposal_rejected_enabled BOOLEAN DEFAULT TRUE,
  loan_new_enabled BOOLEAN DEFAULT TRUE,
  loan_approved_enabled BOOLEAN DEFAULT TRUE,
  loan_created_enabled BOOLEAN DEFAULT TRUE,
  loan_near_due_enabled BOOLEAN DEFAULT TRUE,
  loan_overdue_enabled BOOLEAN DEFAULT TRUE,
  payment_received_enabled BOOLEAN DEFAULT TRUE,
  payment_partial_enabled BOOLEAN DEFAULT TRUE,
  payment_overdue_enabled BOOLEAN DEFAULT TRUE,
  fine_generated_enabled BOOLEAN DEFAULT TRUE,
  interest_generated_enabled BOOLEAN DEFAULT TRUE,
  start_time TEXT DEFAULT '08:00',
  end_time TEXT DEFAULT '20:00',
  weekend_enabled BOOLEAN DEFAULT TRUE,
  retention_days INTEGER DEFAULT 30,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 11. TABELA DE NOTIFICAÇÕES (DENTRO DO APP E REGISTRO)
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'PARCELAS',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  is_read BOOLEAN DEFAULT FALSE,
  dedup_key TEXT UNIQUE NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  read_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_dedup_key ON public.notifications(dedup_key);

-- HABILITAR RLS (ROW LEVEL SECURITY)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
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
ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

-- ÍNDICE DE IDEMPOTÊNCIA PARA EVITAR DUPLICAÇÃO DE PAGAMENTOS
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_idempotency_key ON public.payments(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- SOFT DELETE PARA DADOS FINANCEIROS
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE public.loans ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- CONTROLE DE CONCORRÊNCIA OTIMISTA (VERSIONAMENTO)
ALTER TABLE public.loans ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;

-- FUNÇÃO SECURITY DEFINER AUXILIAR PARA CONSULTAR ROLE DO USUÁRIO SEM RECURSÃO RLS
CREATE OR REPLACE FUNCTION public.get_auth_role()
RETURNS TEXT
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
DECLARE
  v_role TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 'ANON';
  END IF;
  SELECT role INTO v_role FROM public.profiles WHERE id = auth.uid();
  RETURN COALESCE(v_role, 'OPERADOR');
END;
$$;

-- LIMPEZA DE POLICIES OBSOLETAS E PERMISSIVAS
-- POLÍTICAS RLS ESTRITAS POR PROPRIETÁRIO (OPÇÃO B - ISOLAMENTO TOTAL)
DROP POLICY IF EXISTS "Permitir tudo para usuários em profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can read their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Permitir tudo para usuários autenticados em profiles" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
DROP POLICY IF EXISTS "profiles_admin_all" ON public.profiles;

CREATE POLICY "profiles_select_own" ON public.profiles 
  FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "profiles_insert_own" ON public.profiles 
  FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
CREATE POLICY "profiles_update_own" ON public.profiles 
  FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE OR REPLACE FUNCTION public.tr_protect_profile_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_allow_admin_grant TEXT := COALESCE(current_setting('alfajuros.allow_admin_role_grant', true), '');
  v_allow_bootstrap TEXT := COALESCE(current_setting('alfajuros.allow_profile_bootstrap', true), '');
  v_is_trusted_backend BOOLEAN;
BEGIN
  v_is_trusted_backend := (
    v_allow_admin_grant = 'true'
    OR v_jwt_role = 'service_role'
    OR (v_jwt_role = '' AND session_user IN ('postgres', 'supabase_admin', 'service_role') AND auth.uid() IS NULL)
  );
  IF TG_OP = 'INSERT' THEN
    IF NOT v_is_trusted_backend THEN
      IF v_allow_bootstrap <> 'true' AND (auth.uid() IS NULL OR NEW.id IS DISTINCT FROM auth.uid()) THEN
        RAISE EXCEPTION 'Acesso negado: perfil inválido.' USING ERRCODE = '42501';
      END IF;
      IF UPPER(COALESCE(NEW.role, '')) IN ('ADMIN', 'SUPER_ADMIN') THEN
        RAISE EXCEPTION 'Escalada de privilégio bloqueada.' USING ERRCODE = '42501';
      END IF;
      NEW.role := 'OPERADOR';
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NOT v_is_trusted_backend THEN
      IF auth.uid() IS NULL OR OLD.id IS DISTINCT FROM auth.uid() OR NEW.id IS DISTINCT FROM OLD.id OR NEW.role IS DISTINCT FROM OLD.role THEN
        RAISE EXCEPTION 'Escalada de privilégio bloqueada: alteração de role não permitida.' USING ERRCODE = '42501';
      END IF;
    END IF;
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_protect_profile_role ON public.profiles;
CREATE TRIGGER tr_protect_profile_role
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.tr_protect_profile_role();

-- POLÍTICAS RLS SEGURAS PARA CLIENTES
DROP POLICY IF EXISTS "Permitir tudo para usuários em clients" ON public.clients;
DROP POLICY IF EXISTS "Permitir tudo para usuários autenticados em clients" ON public.clients;
DROP POLICY IF EXISTS "clients_authenticated_select" ON public.clients;
DROP POLICY IF EXISTS "clients_authenticated_write" ON public.clients;

CREATE POLICY "clients_own" ON public.clients
  FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- POLÍTICAS RLS SEGURAS PARA EMPRÉSTIMOS E PARCELAS
DROP POLICY IF EXISTS "Permitir tudo para usuários em loans" ON public.loans;
DROP POLICY IF EXISTS "Permitir tudo para usuários autenticados em loans" ON public.loans;
DROP POLICY IF EXISTS "loans_authenticated_select" ON public.loans;
DROP POLICY IF EXISTS "loans_authenticated_write" ON public.loans;

CREATE POLICY "loans_own" ON public.loans
  FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Permitir tudo para usuários em loan_installments" ON public.loan_installments;
DROP POLICY IF EXISTS "Permitir tudo para usuários autenticados em loan_installments" ON public.loan_installments;
DROP POLICY IF EXISTS "loan_installments_authenticated_all" ON public.loan_installments;

CREATE POLICY "loan_installments_own" ON public.loan_installments
  FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- POLÍTICAS RLS SEGURAS PARA PAGAMENTOS
DROP POLICY IF EXISTS "Permitir tudo para usuários em payments" ON public.payments;
DROP POLICY IF EXISTS "Permitir tudo para usuários autenticados em payments" ON public.payments;
DROP POLICY IF EXISTS "payments_authenticated_all" ON public.payments;

CREATE POLICY "payments_own" ON public.payments
  FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- POLÍTICAS RLS SEGURAS PARA CAIXA E AUDITORIA
DROP POLICY IF EXISTS "Permitir tudo para usuários em cash_transactions" ON public.cash_transactions;
DROP POLICY IF EXISTS "Permitir tudo para usuários autenticados em cash_transactions" ON public.cash_transactions;
DROP POLICY IF EXISTS "cash_transactions_authenticated_all" ON public.cash_transactions;

CREATE POLICY "cash_transactions_own" ON public.cash_transactions
  FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Permitir tudo para usuários em audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Permitir tudo para usuários autenticados em audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "audit_logs_authenticated_all" ON public.audit_logs;

CREATE POLICY "audit_logs_select_own" ON public.audit_logs
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "audit_logs_insert_own" ON public.audit_logs
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Permitir tudo para usuários em settings" ON public.settings;
DROP POLICY IF EXISTS "Permitir leitura de settings para autenticados" ON public.settings;
DROP POLICY IF EXISTS "settings_authenticated_all" ON public.settings;

CREATE POLICY "settings_own" ON public.settings
  FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Permitir tudo para usuários em collections" ON public.collections;
DROP POLICY IF EXISTS "Permitir tudo para usuários autenticados em collections" ON public.collections;
DROP POLICY IF EXISTS "collections_authenticated_all" ON public.collections;

CREATE POLICY "collections_own" ON public.collections
  FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Permitir tudo para usuários em notification_settings" ON public.notification_settings;
CREATE POLICY "notification_settings_own" ON public.notification_settings
  FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Permitir tudo para usuários em notifications" ON public.notifications;
CREATE POLICY "notifications_own" ON public.notifications
  FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

DROP POLICY IF EXISTS "brique_products_own" ON public.brique_products;
CREATE POLICY "brique_products_own" ON public.brique_products
  FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "brique_sales_own" ON public.brique_sales;
CREATE POLICY "brique_sales_own" ON public.brique_sales
  FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- FUNÇÃO RPC ATÔMICA PARA REGISTRO DE PAGAMENTO FINANCEIRO COM IDEMPOTÊNCIA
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
  -- 1. Exige autenticação ativa da conta pessoal (auth.uid())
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

  -- 4. Valida se o empréstimo pertence estritamente ao usuário autenticado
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

-- HABILITAR TEMPO REAL (REALTIME REPLICATION) PARA O SUPABASE
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles, public.clients, public.loans, public.loan_installments, public.payments, public.collections, public.cash_transactions, public.audit_logs, public.settings, public.notification_settings, public.notifications;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- CRIAÇÃO AUTOMÁTICA DE PERFIL DE USUÁRIO E ASSINATURA VIA TRIGGER AO CADASTRAR NO SUPABASE AUTH
-- REGRA DE SEGURANÇA: Todo novo usuário criado pelo Auth recebe estritamente role = 'OPERADOR' (User comum) com blindagem contra erros
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
BEGIN
  -- 1. Cria ou atualiza o perfil em public.profiles
  BEGIN
    INSERT INTO public.profiles (id, email, role, full_name)
    VALUES (
      NEW.id,
      COALESCE(NEW.email, ''),
      'OPERADOR',
      COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'Usuario'), '@', 1))
    )
    ON CONFLICT (id) DO UPDATE 
    SET email = EXCLUDED.email,
        updated_at = NOW();
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP TRIGGER IF EXISTS tr_on_auth_user_created_subscription ON auth.users;
DROP TRIGGER IF EXISTS on_auth_user_created_subscription ON auth.users;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ====================================================================
-- ESTRUTURA SAAS MULTI-TENANT, ASSINATURAS CAKTO E ISOLAMENTO RLS
-- ====================================================================

ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.loans ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.loan_installments ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.collections ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.cash_transactions ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.brique_products ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.brique_sales ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.settings ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_clients_user_cpf_unique ON public.clients(user_id, cpf) WHERE cpf IS NOT NULL AND cpf <> '';

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'cakto',
  provider_customer_id TEXT,
  provider_subscription_id TEXT,
  provider_payment_id TEXT,
  provider_order_id TEXT,
  provider_transaction_id TEXT,
  provider_customer_email TEXT,
  plan TEXT NOT NULL DEFAULT 'monthly' CHECK (plan IN ('monthly', 'annual', 'lifetime')),
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'yearly', 'once')),
  access_type TEXT NOT NULL DEFAULT 'subscription' CHECK (access_type IN ('subscription', 'lifetime')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'trialing', 'past_due', 'canceled', 'expired', 'unpaid')),
  amount NUMERIC(12,2) NOT NULL DEFAULT 29.90,
  currency TEXT NOT NULL DEFAULT 'BRL',
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN DEFAULT FALSE,
  canceled_at TIMESTAMPTZ,
  trial_started_at TIMESTAMPTZ,
  trial_ends_at TIMESTAMPTZ,
  trial_used BOOLEAN DEFAULT FALSE,
  payment_url TEXT,
  bank_slip_url TEXT,
  pix_qrcode TEXT,
  pix_payload TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_user_subscription UNIQUE (user_id)
);

-- MIGRATION SEGURA PARA GARANTIR COLUNAS DE PLANOS CAKTO CASO JÁ EXISTA
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS provider_order_id TEXT;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS provider_transaction_id TEXT;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS provider_customer_email TEXT;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS provider_payment_id TEXT;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS billing_cycle TEXT NOT NULL DEFAULT 'monthly';
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS access_type TEXT NOT NULL DEFAULT 'subscription';
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS trial_used BOOLEAN DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS public.webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'cakto',
  event_id TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed BOOLEAN DEFAULT FALSE,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- FUNÇÃO CENTRALIZADA E DETERMINÍSTICA DE VERIFICAÇÃO DE ACESSO
CREATE OR REPLACE FUNCTION public.check_user_access(p_user_id UUID)
RETURNS JSONB
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
DECLARE
  v_sub RECORD;
  v_now TIMESTAMPTZ := NOW();
  v_diff INTERVAL;
  v_days_rem INTEGER := 0;
  v_hours_rem INTEGER := 0;
BEGIN
  IF p_user_id IS NULL OR (auth.uid() IS NOT NULL AND p_user_id <> auth.uid()) THEN
    RETURN jsonb_build_object(
      'has_access', false,
      'reason', 'no_subscription',
      'status', 'no_subscription',
      'server_time', v_now
    );
  END IF;

  SELECT * INTO v_sub
  FROM public.subscriptions
  WHERE user_id = p_user_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'has_access', false,
      'reason', 'no_subscription',
      'status', 'no_subscription',
      'server_time', v_now
    );
  END IF;

  -- 1. PLANO VITALÍCIO ATIVO (LIFETIME) -> ACESSO PERMANENTE
  IF v_sub.access_type = 'lifetime' AND v_sub.status = 'active' THEN
    RETURN jsonb_build_object(
      'has_access', true,
      'reason', 'lifetime_active',
      'status', 'active',
      'access_type', 'lifetime',
      'plan', 'lifetime',
      'server_time', v_now
    );
  END IF;

  -- 2. ASSINATURA ATIVA (MENSAL OU ANUAL)
  IF v_sub.status = 'active' THEN
    IF v_sub.current_period_end IS NULL OR v_sub.current_period_end >= v_now THEN
      RETURN jsonb_build_object(
        'has_access', true,
        'reason', 'subscription_active',
        'status', 'active',
        'access_type', COALESCE(v_sub.access_type, 'subscription'),
        'plan', v_sub.plan,
        'current_period_end', v_sub.current_period_end,
        'server_time', v_now
      );
    ELSE
      RETURN jsonb_build_object(
        'has_access', false,
        'reason', 'expired',
        'status', 'expired',
        'access_type', COALESCE(v_sub.access_type, 'subscription'),
        'plan', v_sub.plan,
        'current_period_end', v_sub.current_period_end,
        'server_time', v_now
      );
    END IF;
  END IF;

  -- 3. ASSINATURA CANCELADA, MAS DENTRO DO PERÍODO PAGO VIGENTE
  IF v_sub.status = 'canceled' AND v_sub.current_period_end IS NOT NULL THEN
    IF v_sub.current_period_end >= v_now THEN
      RETURN jsonb_build_object(
        'has_access', true,
        'reason', 'subscription_canceled_in_grace',
        'status', 'canceled',
        'current_period_end', v_sub.current_period_end,
        'server_time', v_now
      );
    ELSE
      RETURN jsonb_build_object(
        'has_access', false,
        'reason', 'canceled',
        'status', 'canceled',
        'current_period_end', v_sub.current_period_end,
        'server_time', v_now
      );
    END IF;
  END IF;

  -- 4. TRIAL GRATUITO DE 5 DIAS
  IF v_sub.trial_ends_at IS NOT NULL AND v_sub.trial_ends_at > v_now THEN
    v_diff := v_sub.trial_ends_at - v_now;
    v_days_rem := EXTRACT(DAY FROM v_diff)::INTEGER;
    v_hours_rem := EXTRACT(HOUR FROM v_diff)::INTEGER;

    RETURN jsonb_build_object(
      'has_access', true,
      'reason', 'trial_active',
      'status', 'trialing',
      'trial_days_remaining', v_days_rem,
      'trial_hours_remaining', v_hours_rem,
      'trial_ends_at', v_sub.trial_ends_at,
      'server_time', v_now
    );
  END IF;

  -- 5. TRIAL EXPIROU SEM PAGAMENTO
  IF v_sub.trial_ends_at IS NOT NULL AND v_sub.trial_ends_at <= v_now AND (v_sub.status IN ('trialing', 'pending')) THEN
    RETURN jsonb_build_object(
      'has_access', false,
      'reason', 'trial_expired',
      'status', 'expired',
      'trial_ends_at', v_sub.trial_ends_at,
      'server_time', v_now
    );
  END IF;

  -- 6. INADIMPLENTE OU BLOQUEADO (past_due, unpaid, expired)
  RETURN jsonb_build_object(
    'has_access', false,
    'reason', v_sub.status,
    'status', v_sub.status,
    'server_time', v_now
  );
END;
$$;

-- FUNÇÃO RPC PARA GARANTIR TRIAL DE 5 DIAS (provider_customer_email + auth.uid() + idempotência)
CREATE OR REPLACE FUNCTION public.ensure_user_trial(
  p_user_id UUID DEFAULT NULL,
  p_email TEXT DEFAULT NULL
)
RETURNS JSONB
SECURITY DEFINER
SET search_path = public, pg_temp
LANGUAGE plpgsql
AS $$
DECLARE
  v_caller_uid UUID;
  v_email TEXT;
  v_sub public.subscriptions;
BEGIN
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: sessão não autenticada.' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NOT NULL AND p_user_id IS DISTINCT FROM v_caller_uid THEN
    RAISE EXCEPTION 'Acesso negado: não é permitido inicializar assinatura para outra conta.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE user_id = v_caller_uid LIMIT 1;
  IF FOUND THEN
    RETURN to_jsonb(v_sub);
  END IF;

  v_email := COALESCE(NULLIF(TRIM(p_email), ''), (SELECT u.email FROM auth.users u WHERE u.id = v_caller_uid), '');

  INSERT INTO public.subscriptions (
    user_id, provider, provider_customer_email, plan, billing_cycle, access_type, status, amount, currency,
    trial_started_at, trial_ends_at, trial_used, cancel_at_period_end
  ) VALUES (
    v_caller_uid, 'cakto', v_email, 'annual', 'yearly', 'subscription', 'trialing', 299.90, 'BRL',
    NOW(), NOW() + INTERVAL '5 days', true, false
  )
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_sub FROM public.subscriptions WHERE user_id = v_caller_uid LIMIT 1;
  RETURN to_jsonb(v_sub);
END;
$$;

CREATE OR REPLACE FUNCTION public.has_active_subscription(p_user_id UUID)
RETURNS BOOLEAN
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
DECLARE
  v_access JSONB;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  v_access := public.check_user_access(p_user_id);
  RETURN COALESCE((v_access->>'has_access')::BOOLEAN, FALSE);
END;
$$;

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "subscriptions_select_own" ON public.subscriptions;
CREATE POLICY "subscriptions_select_own" ON public.subscriptions
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "no_client_access_webhook_events" ON public.webhook_events;
CREATE POLICY "no_client_access_webhook_events" ON public.webhook_events
  FOR ALL TO authenticated USING (false);
`;

export const FORTECRED_SUPABASE_SCHEMA_SQL = FORTECRED_SQL_SCHEMA;
