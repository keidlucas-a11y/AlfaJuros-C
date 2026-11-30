-- ==============================================================================
-- MIGRATION: ISOLAMENTO MULTI-TENANT ESTRITO E DEFINITIVO (ZERO-TRUST RLS)
-- Sistema: AlfaJuros SaaS
-- Data: 2026-10-25
--
-- OBJETIVOS:
-- 1. Preservar 100% dos dados legítimos existentes sem comandos destrutivos.
-- 2. Fazer backup seguro de quaisquer registros antigos sem user_id em
--    public.legacy_unowned_records_backup (restrita ao service_role).
-- 3. Atribuir user_id APENAS quando houver vínculo determinístico inequívoco
--    (FK com empréstimo/cliente já pertencente a um usuário, ou e-mail exato em profiles).
--    Registros ambíguos ou de teste órfãos permanecem isolados (user_id NULL),
--    jamais sendo atribuídos aleatoriamente e nunca ficando visíveis para outras contas.
-- 4. Revogar todos os privilégios do papel `anon` nas tabelas de negócio.
-- 5. Remover TODAS as políticas permissivas antigas (p_all_*, *_full_access)
--    e ativar ENABLE + FORCE ROW LEVEL SECURITY com user_id = auth.uid() e
--    validação relacional de chaves estrangeiras (clientes -> empréstimos -> parcelas -> pagamentos).
-- 6. Impedir falsificação ou transferência de user_id via Trigger BEFORE INSERT OR UPDATE.
-- 7. Blindar RPCs check_user_access e ensure_user_trial contra consulta cruzada entre contas.
-- ==============================================================================

BEGIN;

-- 1. GARANTIR TABELAS AUXILIARES E COLUNAS DE PROPRIEDADE (user_id)
CREATE TABLE IF NOT EXISTS public.brique_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID,
  name TEXT,
  description TEXT,
  category TEXT,
  purchase_price NUMERIC(12,2) DEFAULT 0,
  selling_price NUMERIC(12,2) DEFAULT 0,
  stock_quantity INTEGER DEFAULT 1,
  status TEXT DEFAULT 'DISPONIVEL',
  photos TEXT[],
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.brique_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID,
  product_id UUID,
  client_id TEXT,
  sale_price NUMERIC(12,2) DEFAULT 0,
  payment_method TEXT,
  installments_count INTEGER DEFAULT 1,
  sale_date DATE DEFAULT CURRENT_DATE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE IF EXISTS public.clients ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE IF EXISTS public.clients ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ATIVO';
ALTER TABLE IF EXISTS public.clients ADD COLUMN IF NOT EXISTS observations TEXT;
ALTER TABLE IF EXISTS public.clients ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE IF EXISTS public.clients ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE IF EXISTS public.loans ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE IF EXISTS public.loans ADD COLUMN IF NOT EXISTS amount NUMERIC(12,2);
ALTER TABLE IF EXISTS public.loans ADD COLUMN IF NOT EXISTS total_amount NUMERIC(12,2);
ALTER TABLE IF EXISTS public.loans ADD COLUMN IF NOT EXISTS observations TEXT;
ALTER TABLE IF EXISTS public.loans ADD COLUMN IF NOT EXISTS loss_reason TEXT;
ALTER TABLE IF EXISTS public.loans ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE IF EXISTS public.loan_installments ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE IF EXISTS public.loan_installments ADD COLUMN IF NOT EXISTS client_id TEXT;
ALTER TABLE IF EXISTS public.loan_installments ADD COLUMN IF NOT EXISTS installment_number INTEGER DEFAULT 1;
ALTER TABLE IF EXISTS public.loan_installments ADD COLUMN IF NOT EXISTS principal_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE IF EXISTS public.loan_installments ADD COLUMN IF NOT EXISTS interest_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE IF EXISTS public.loan_installments ADD COLUMN IF NOT EXISTS payment_date DATE;
ALTER TABLE IF EXISTS public.loan_installments ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE IF EXISTS public.loan_installments ADD COLUMN IF NOT EXISTS fine_paid_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE IF EXISTS public.loan_installments ADD COLUMN IF NOT EXISTS fine_paid_days INTEGER DEFAULT 0;
ALTER TABLE IF EXISTS public.loan_installments ADD COLUMN IF NOT EXISTS interest_paid_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE IF EXISTS public.loan_installments ADD COLUMN IF NOT EXISTS last_fine_paid_date DATE;
ALTER TABLE IF EXISTS public.loan_installments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE IF EXISTS public.payments ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE IF EXISTS public.payments ADD COLUMN IF NOT EXISTS amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE IF EXISTS public.payments ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE IF EXISTS public.collections ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE IF EXISTS public.collections ADD COLUMN IF NOT EXISTS contact_date DATE DEFAULT CURRENT_DATE;
ALTER TABLE IF EXISTS public.collections ADD COLUMN IF NOT EXISTS type TEXT;
ALTER TABLE IF EXISTS public.collections ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE IF EXISTS public.collections ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'PENDENTE';

ALTER TABLE IF EXISTS public.cash_transactions ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE IF EXISTS public.audit_logs ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE IF EXISTS public.settings ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE IF EXISTS public.settings ADD COLUMN IF NOT EXISTS key TEXT;
ALTER TABLE IF EXISTS public.settings ADD COLUMN IF NOT EXISTS value TEXT;

-- Unicidade de CPF por conta (dois clientes de contas distintas podem ter o mesmo CPF sem colisão cruzada)
ALTER TABLE IF EXISTS public.clients DROP CONSTRAINT IF EXISTS clients_cpf_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_clients_user_cpf_unique
  ON public.clients(user_id, cpf)
  WHERE cpf IS NOT NULL AND cpf <> '';

-- Índices de performance para filtragem estrita por user_id
CREATE INDEX IF NOT EXISTS idx_clients_user_id ON public.clients(user_id);
CREATE INDEX IF NOT EXISTS idx_loans_user_id ON public.loans(user_id);
CREATE INDEX IF NOT EXISTS idx_loan_installments_user_id ON public.loan_installments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_user_id ON public.payments(user_id);
CREATE INDEX IF NOT EXISTS idx_collections_user_id ON public.collections(user_id);
CREATE INDEX IF NOT EXISTS idx_cash_transactions_user_id ON public.cash_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_brique_products_user_id ON public.brique_products(user_id);
CREATE INDEX IF NOT EXISTS idx_brique_sales_user_id ON public.brique_sales(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_settings_user_id ON public.settings(user_id);

-- 2. BACKUP SEGURO E MIGRAÇÃO CONTROLADA DE REGISTROS ÓRFÃOS (user_id IS NULL)
CREATE TABLE IF NOT EXISTS public.legacy_unowned_records_backup (
  backup_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_table TEXT NOT NULL,
  record_id TEXT,
  raw_record JSONB NOT NULL,
  resolution_status TEXT NOT NULL DEFAULT 'PRESERVED_QUARANTINED',
  resolved_user_id UUID,
  backed_up_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.legacy_unowned_records_backup ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legacy_unowned_records_backup FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.legacy_unowned_records_backup FROM anon, authenticated;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'clients', 'loans', 'loan_installments', 'payments',
    'collections', 'cash_transactions', 'brique_products',
    'brique_sales', 'audit_logs', 'settings'
  ]
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      EXECUTE format(
        $sql$
          INSERT INTO public.legacy_unowned_records_backup (source_table, record_id, raw_record)
          SELECT %L, COALESCE((to_jsonb(t)->>'id'), (to_jsonb(t)->>'key'), 'unknown'), to_jsonb(t)
          FROM public.%I t
          WHERE t.user_id IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM public.legacy_unowned_records_backup b
              WHERE b.source_table = %L
                AND b.record_id = COALESCE((to_jsonb(t)->>'id'), (to_jsonb(t)->>'key'), 'unknown')
            )
        $sql$,
        tbl, tbl, tbl
      );
    END IF;
  END LOOP;
END $$;

-- 2.1 Backfill determinístico exclusivamente por chave estrangeira ou e-mail exato de conta única:
-- Empréstimos sem user_id cujo client_id pertence comprovadamente a um único usuário
UPDATE public.loans l
SET user_id = c.user_id
FROM public.clients c
WHERE l.user_id IS NULL
  AND l.client_id::text = c.id::text
  AND c.user_id IS NOT NULL;

-- Parcelas sem user_id cujo loan_id pertence comprovadamente a um usuário
UPDATE public.loan_installments i
SET user_id = l.user_id
FROM public.loans l
WHERE i.user_id IS NULL
  AND i.loan_id = l.id
  AND l.user_id IS NOT NULL;

-- Pagamentos sem user_id cujo loan_id pertence comprovadamente a um usuário
UPDATE public.payments p
SET user_id = l.user_id
FROM public.loans l
WHERE p.user_id IS NULL
  AND p.loan_id = l.id
  AND l.user_id IS NOT NULL;

-- Cobranças sem user_id cujo client_id pertence comprovadamente a um usuário
UPDATE public.collections col
SET user_id = c.user_id
FROM public.clients c
WHERE col.user_id IS NULL
  AND col.client_id::text = c.id::text
  AND c.user_id IS NOT NULL;

-- Movimentações de caixa sem user_id cujo operator_email corresponde a um único perfil real
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'cash_transactions' AND column_name = 'operator_email'
  ) THEN
    UPDATE public.cash_transactions ct
    SET user_id = p.id
    FROM public.profiles p
    WHERE ct.user_id IS NULL
      AND ct.operator_email IS NOT NULL
      AND LOWER(TRIM(ct.operator_email)) = LOWER(TRIM(p.email))
      AND (SELECT COUNT(*) FROM public.profiles p2 WHERE LOWER(TRIM(p2.email)) = LOWER(TRIM(ct.operator_email))) = 1;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'audit_logs' AND column_name = 'user_email'
  ) THEN
    UPDATE public.audit_logs al
    SET user_id = p.id
    FROM public.profiles p
    WHERE al.user_id IS NULL
      AND al.user_email IS NOT NULL
      AND LOWER(TRIM(al.user_email)) = LOWER(TRIM(p.email))
      AND (SELECT COUNT(*) FROM public.profiles p2 WHERE LOWER(TRIM(p2.email)) = LOWER(TRIM(al.user_email))) = 1;
  END IF;
END $$;

-- Nota: Registros órfãos sem correspondência determinística (ex.: testes antigos como op@test.com ou chave global fortecred_config)
-- NÃO são atribuídos a nenhuma conta aleatória. Permanecem preservados com user_id = NULL (inacessíveis via RLS) e salvos no backup.

-- 3. REVOGAR ACESSO ANÔNIMO EM TODAS AS TABELAS DO SCHEMA PUBLIC
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

-- 4. TRIGGER DE INTEGRIDADE DE PROPRIEDADE (IMPEDE SPOOFING E TRANSFERÊNCIA DE user_id)
CREATE OR REPLACE FUNCTION public.tr_enforce_tenant_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
BEGIN
  -- Permite operações administrativas internas do service_role / postgres (migrações e webhooks de servidor)
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'authenticated'
     AND session_user IN ('postgres', 'supabase_admin', 'service_role')
     AND auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: sessão não autenticada.' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id IS NOT NULL AND NEW.user_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'Acesso negado: não é permitido gravar registros em nome de outra conta.' USING ERRCODE = '42501';
    END IF;
    NEW.user_id := v_uid;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.user_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'Acesso negado: registro pertence a outra conta.' USING ERRCODE = '42501';
    END IF;
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'A transferência de propriedade (user_id) é terminantemente proibida.' USING ERRCODE = '42501';
    END IF;
    NEW.user_id := v_uid;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'clients', 'loans', 'loan_installments', 'payments',
    'collections', 'cash_transactions', 'brique_products',
    'brique_sales', 'audit_logs', 'settings'
  ]
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_enforce_tenant_owner ON public.%I', tbl);
      EXECUTE format(
        'CREATE TRIGGER trg_enforce_tenant_owner BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tr_enforce_tenant_owner()',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- 5. REMOVER TODAS AS POLÍTICAS EXISTENTES E ATIVAR RLS FORÇADO EM TODAS AS TABELAS
DO $$
DECLARE
  r RECORD;
  tbl TEXT;
BEGIN
  FOR r IN (
    SELECT policyname, tablename
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'clients', 'loans', 'loan_installments', 'payments',
        'collections', 'cash_transactions', 'brique_products',
        'brique_sales', 'audit_logs', 'settings', 'profiles',
        'subscriptions', 'notifications', 'notification_settings',
        'backups', 'backup_settings', 'backup_logs', 'webhook_events'
      )
  )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
  END LOOP;

  FOREACH tbl IN ARRAY ARRAY[
    'clients', 'loans', 'loan_installments', 'payments',
    'collections', 'cash_transactions', 'brique_products',
    'brique_sales', 'audit_logs', 'settings', 'profiles', 'subscriptions'
  ]
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    END IF;
  END LOOP;
END $$;

-- 6. POLÍTICAS RLS ESTRITAS POR PROPRIETÁRIO E VALIDAÇÃO RELACIONAL (FK)

-- 6.1 CLIENTS
CREATE POLICY "clients_select_own" ON public.clients
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "clients_insert_own" ON public.clients
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "clients_update_own" ON public.clients
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "clients_delete_own" ON public.clients
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- 6.2 LOANS (exige user_id = auth.uid() E que o client_id pertença à mesma conta)
CREATE POLICY "loans_select_own" ON public.loans
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "loans_insert_own" ON public.loans
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (
      client_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.clients c
        WHERE c.id::text = client_id::text AND c.user_id = auth.uid()
      )
    )
  );
CREATE POLICY "loans_update_own" ON public.loans
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND (
      client_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.clients c
        WHERE c.id::text = client_id::text AND c.user_id = auth.uid()
      )
    )
  );
CREATE POLICY "loans_delete_own" ON public.loans
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- 6.3 LOAN_INSTALLMENTS (exige user_id = auth.uid() E que o loan_id pertença à mesma conta)
CREATE POLICY "loan_installments_select_own" ON public.loan_installments
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "loan_installments_insert_own" ON public.loan_installments
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.loans l
      WHERE l.id = loan_id AND l.user_id = auth.uid()
    )
  );
CREATE POLICY "loan_installments_update_own" ON public.loan_installments
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.loans l
      WHERE l.id = loan_id AND l.user_id = auth.uid()
    )
  );
CREATE POLICY "loan_installments_delete_own" ON public.loan_installments
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- 6.4 PAYMENTS (exige user_id = auth.uid() E que o loan_id pertença à mesma conta)
CREATE POLICY "payments_select_own" ON public.payments
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "payments_insert_own" ON public.payments
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (
      loan_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.loans l
        WHERE l.id = loan_id AND l.user_id = auth.uid()
      )
    )
  );
CREATE POLICY "payments_update_own" ON public.payments
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "payments_delete_own" ON public.payments
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- 6.5 COLLECTIONS
CREATE POLICY "collections_select_own" ON public.collections
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "collections_insert_own" ON public.collections
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (
      client_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.clients c
        WHERE c.id::text = client_id::text AND c.user_id = auth.uid()
      )
    )
  );
CREATE POLICY "collections_update_own" ON public.collections
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "collections_delete_own" ON public.collections
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- 6.6 CASH_TRANSACTIONS
CREATE POLICY "cash_transactions_select_own" ON public.cash_transactions
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "cash_transactions_insert_own" ON public.cash_transactions
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "cash_transactions_update_own" ON public.cash_transactions
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "cash_transactions_delete_own" ON public.cash_transactions
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- 6.7 BRIQUE_PRODUCTS & BRIQUE_SALES
CREATE POLICY "brique_products_select_own" ON public.brique_products
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "brique_products_insert_own" ON public.brique_products
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "brique_products_update_own" ON public.brique_products
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "brique_products_delete_own" ON public.brique_products
  FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE POLICY "brique_sales_select_own" ON public.brique_sales
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "brique_sales_insert_own" ON public.brique_sales
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (
      product_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.brique_products bp
        WHERE bp.id = product_id AND bp.user_id = auth.uid()
      )
    )
  );
CREATE POLICY "brique_sales_update_own" ON public.brique_sales
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "brique_sales_delete_own" ON public.brique_sales
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- 6.8 AUDIT_LOGS (somente leitura e inserção da própria conta)
CREATE POLICY "audit_logs_select_own" ON public.audit_logs
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "audit_logs_insert_own" ON public.audit_logs
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- 6.9 SETTINGS
CREATE POLICY "settings_select_own" ON public.settings
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "settings_insert_own" ON public.settings
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "settings_update_own" ON public.settings
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "settings_delete_own" ON public.settings
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- 6.10 PROFILES & SUBSCRIPTIONS
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE POLICY "subscriptions_select_own" ON public.subscriptions
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- 6.11 TABELAS OPCIONAIS (NOTIFICATIONS, BACKUPS, WEBHOOK_EVENTS)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'notifications') THEN
    ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.notifications FORCE ROW LEVEL SECURITY;
    EXECUTE 'CREATE POLICY "notifications_own" ON public.notifications FOR ALL TO authenticated USING (user_id::text = auth.uid()::text) WITH CHECK (user_id::text = auth.uid()::text)';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'notification_settings') THEN
    ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.notification_settings FORCE ROW LEVEL SECURITY;
    EXECUTE 'CREATE POLICY "notification_settings_own" ON public.notification_settings FOR ALL TO authenticated USING (user_id::text = auth.uid()::text) WITH CHECK (user_id::text = auth.uid()::text)';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'backups') THEN
    ALTER TABLE public.backups ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.backups FORCE ROW LEVEL SECURITY;
    EXECUTE 'CREATE POLICY "backups_own" ON public.backups FOR ALL TO authenticated USING (created_by_user_id = auth.uid()) WITH CHECK (created_by_user_id = auth.uid())';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'backup_settings') THEN
    ALTER TABLE public.backup_settings ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.backup_settings FORCE ROW LEVEL SECURITY;
    EXECUTE 'CREATE POLICY "backup_settings_own" ON public.backup_settings FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'backup_logs') THEN
    ALTER TABLE public.backup_logs ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.backup_logs FORCE ROW LEVEL SECURITY;
    EXECUTE 'CREATE POLICY "backup_logs_own" ON public.backup_logs FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'webhook_events') THEN
    ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.webhook_events FORCE ROW LEVEL SECURITY;
    EXECUTE 'CREATE POLICY "webhook_events_deny_all" ON public.webhook_events FOR ALL TO authenticated USING (false)';
  END IF;
END $$;

-- 7. ENDURECIMENTO DAS FUNÇÕES RPC (IMPEDE ENUMERAÇÃO/MANIPULAÇÃO DE ASSINATURA DE OUTRA CONTA)
CREATE OR REPLACE FUNCTION public.ensure_user_trial(
  p_user_id UUID DEFAULT NULL,
  p_email TEXT DEFAULT NULL
)
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid UUID;
  v_target_uid UUID;
  v_sub public.subscriptions;
BEGIN
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NOT NULL AND p_user_id IS DISTINCT FROM v_caller_uid THEN
    RAISE EXCEPTION 'Acesso negado: não é permitido inicializar assinatura de outra conta.' USING ERRCODE = '42501';
  END IF;

  v_target_uid := v_caller_uid;

  SELECT * INTO v_sub FROM public.subscriptions WHERE user_id = v_target_uid;
  IF FOUND THEN
    RETURN v_sub;
  END IF;

  INSERT INTO public.subscriptions (
    user_id,
    email,
    provider,
    plan,
    billing_cycle,
    access_type,
    status,
    trial_started_at,
    trial_ends_at,
    trial_used
  ) VALUES (
    v_target_uid,
    COALESCE(p_email, ''),
    'cakto',
    'annual',
    'yearly',
    'subscription',
    'trialing',
    NOW(),
    NOW() + INTERVAL '5 days',
    TRUE
  )
  ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW()
  RETURNING * INTO v_sub;

  RETURN v_sub;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_user_access(p_user_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid UUID;
  v_sub public.subscriptions;
  v_now TIMESTAMPTZ := NOW();
  v_days INT := 0;
  v_hours INT := 0;
BEGIN
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RETURN jsonb_build_object('has_access', false, 'reason', 'unauthenticated', 'server_time', v_now);
  END IF;

  IF p_user_id IS NOT NULL AND p_user_id IS DISTINCT FROM v_caller_uid THEN
    RAISE EXCEPTION 'Acesso negado: não é permitido consultar assinatura de outra conta.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE user_id = v_caller_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'has_access', false,
      'reason', 'no_subscription',
      'status', 'no_subscription',
      'server_time', v_now
    );
  END IF;

  IF v_sub.status = 'active' AND (v_sub.access_type = 'lifetime' OR v_sub.plan = 'lifetime') THEN
    RETURN jsonb_build_object(
      'has_access', true,
      'reason', 'lifetime_active',
      'status', 'active',
      'access_type', 'lifetime',
      'plan', 'lifetime',
      'server_time', v_now
    );
  END IF;

  IF v_sub.status = 'active' AND (v_sub.current_period_end IS NULL OR v_sub.current_period_end >= v_now) THEN
    RETURN jsonb_build_object(
      'has_access', true,
      'reason', 'subscription_active',
      'status', 'active',
      'access_type', COALESCE(v_sub.access_type, 'subscription'),
      'plan', COALESCE(v_sub.plan, 'annual'),
      'current_period_end', v_sub.current_period_end,
      'server_time', v_now
    );
  END IF;

  IF v_sub.status = 'trialing' AND v_sub.trial_ends_at IS NOT NULL AND v_sub.trial_ends_at >= v_now THEN
    v_hours := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_sub.trial_ends_at - v_now)) / 3600.0)::INT);
    v_days := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_sub.trial_ends_at - v_now)) / 86400.0)::INT);
    RETURN jsonb_build_object(
      'has_access', true,
      'reason', 'trial_active',
      'status', 'trialing',
      'trial_days_remaining', v_days,
      'trial_hours_remaining', v_hours,
      'trial_ends_at', v_sub.trial_ends_at,
      'server_time', v_now
    );
  END IF;

  RETURN jsonb_build_object(
    'has_access', false,
    'reason', CASE WHEN v_sub.status = 'trialing' THEN 'trial_expired' ELSE 'expired' END,
    'status', v_sub.status,
    'trial_ends_at', v_sub.trial_ends_at,
    'current_period_end', v_sub.current_period_end,
    'server_time', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_user_trial(UUID, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.check_user_access(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.ensure_user_trial(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_user_access(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
