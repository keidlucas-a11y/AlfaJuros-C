-- ====================================================================
-- MIGRATION OFICIAL: SAAS MULTI-TENANT COM ASSINATURAS ASAAS E TRIAL
-- SUPABASE + ASAAS (MENSAL R$ 29,90, ANUAL R$ 299,90, VITALÍCIO R$ 599,90)
-- TRIAL DE 5 DIAS COM VALIDAÇÃO NO SERVIDOR POSTGRESQL
-- ====================================================================

-- 1. TABELA PROFILES (VINCULADA A auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'OPERADOR',
  company_id UUID,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. ADICIONAR user_id NAS TABELAS DE DADOS OPERACIONAIS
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

-- Índices de performance para multi-tenant
CREATE INDEX IF NOT EXISTS idx_clients_user_id ON public.clients(user_id);
CREATE INDEX IF NOT EXISTS idx_loans_user_id ON public.loans(user_id);
CREATE INDEX IF NOT EXISTS idx_loan_installments_user_id ON public.loan_installments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_user_id ON public.payments(user_id);
CREATE INDEX IF NOT EXISTS idx_collections_user_id ON public.collections(user_id);
CREATE INDEX IF NOT EXISTS idx_cash_transactions_user_id ON public.cash_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_brique_products_user_id ON public.brique_products(user_id);
CREATE INDEX IF NOT EXISTS idx_brique_sales_user_id ON public.brique_sales(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);

-- 3. TABELA DE ASSINATURAS (subscriptions)
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'asaas',
  provider_customer_id TEXT,
  provider_subscription_id TEXT UNIQUE,
  provider_payment_id TEXT,
  plan TEXT NOT NULL DEFAULT 'monthly',
  billing_cycle TEXT NOT NULL DEFAULT 'monthly',
  access_type TEXT NOT NULL DEFAULT 'subscription',
  status TEXT NOT NULL DEFAULT 'trialing' CHECK (status IN ('pending', 'active', 'trialing', 'past_due', 'canceled', 'expired', 'unpaid')),
  amount NUMERIC(12,2) NOT NULL DEFAULT 29.90,
  currency TEXT NOT NULL DEFAULT 'BRL',
  trial_started_at TIMESTAMPTZ DEFAULT NOW(),
  trial_ends_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '5 days'),
  trial_used BOOLEAN DEFAULT TRUE,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN DEFAULT FALSE,
  canceled_at TIMESTAMPTZ,
  payment_url TEXT,
  bank_slip_url TEXT,
  pix_qrcode TEXT,
  pix_payload TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_user_subscription UNIQUE (user_id)
);

-- Colunas adicionais se a tabela já existia anteriormente
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS billing_cycle TEXT NOT NULL DEFAULT 'monthly';
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS access_type TEXT NOT NULL DEFAULT 'subscription';
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS provider_payment_id TEXT;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '5 days');
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS trial_used BOOLEAN DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON public.subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_provider_sub_id ON public.subscriptions(provider_subscription_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_provider_pay_id ON public.subscriptions(provider_payment_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_customer_id ON public.subscriptions(provider_customer_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON public.subscriptions(status);

-- 4. TABELA DE LOG DE EVENTOS DE WEBHOOK (IDEMPOTÊNCIA)
CREATE TABLE IF NOT EXISTS public.webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'asaas',
  event_id TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed BOOLEAN DEFAULT FALSE,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_event_id ON public.webhook_events(event_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_type ON public.webhook_events(event_type);

-- 5. FUNÇÃO RPC: VERIFICAÇÃO DE ACESSO DO USUÁRIO (SERVER-SIDE)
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
  v_days_rem INTEGER;
  v_hours_rem INTEGER;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'has_access', false,
      'reason', 'no_user_id',
      'status', 'unauthenticated',
      'server_time', v_now
    );
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE user_id = p_user_id LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'has_access', false,
      'reason', 'no_subscription',
      'status', 'none',
      'server_time', v_now
    );
  END IF;

  -- 1. PLANO VITALÍCIO ATIVO (LIFETIME) -> ACESSO PERMANENTE
  IF (v_sub.access_type = 'lifetime' OR v_sub.plan = 'lifetime') AND v_sub.status = 'active' THEN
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

-- 6. FUNÇÃO RPC: GARANTIR TRIAL DE 5 DIAS AUTOMATICAMENTE
CREATE OR REPLACE FUNCTION public.ensure_user_trial(p_user_id UUID)
RETURNS JSONB
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_trial_end TIMESTAMPTZ := NOW() + INTERVAL '5 days';
  v_sub RECORD;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    INSERT INTO public.subscriptions (
      user_id, provider, plan, billing_cycle, access_type, status, amount, currency,
      trial_started_at, trial_ends_at, trial_used, cancel_at_period_end
    ) VALUES (
      p_user_id, 'asaas', 'monthly', 'monthly', 'subscription', 'trialing', 29.90, 'BRL',
      v_now, v_trial_end, true, false
    )
    RETURNING * INTO v_sub;
  END IF;

  RETURN to_jsonb(v_sub);
END;
$$;

-- 7. FUNÇÃO RPC AUXILIAR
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

-- 8. ATIVAÇÃO DE ROW LEVEL SECURITY (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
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

-- 9. POLÍTICAS RLS SEGURAS
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_select_own" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY "profiles_insert_own" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "subscriptions_select_own" ON public.subscriptions;
DROP POLICY IF EXISTS "subscriptions_insert_own" ON public.subscriptions;
DROP POLICY IF EXISTS "subscriptions_update_own" ON public.subscriptions;
DROP POLICY IF EXISTS "subscriptions_delete_own" ON public.subscriptions;
CREATE POLICY "subscriptions_select_own" ON public.subscriptions
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "no_client_access_webhook_events" ON public.webhook_events;
CREATE POLICY "no_client_access_webhook_events" ON public.webhook_events
  FOR ALL TO authenticated USING (false);

-- Políticas com isolamento por usuário
DROP POLICY IF EXISTS "clients_tenant_isolation" ON public.clients;
CREATE POLICY "clients_tenant_isolation" ON public.clients FOR ALL TO authenticated
  USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "loans_tenant_isolation" ON public.loans;
CREATE POLICY "loans_tenant_isolation" ON public.loans FOR ALL TO authenticated
  USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "loan_installments_tenant_isolation" ON public.loan_installments;
CREATE POLICY "loan_installments_tenant_isolation" ON public.loan_installments FOR ALL TO authenticated
  USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "payments_tenant_isolation" ON public.payments;
CREATE POLICY "payments_tenant_isolation" ON public.payments FOR ALL TO authenticated
  USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "collections_tenant_isolation" ON public.collections;
CREATE POLICY "collections_tenant_isolation" ON public.collections FOR ALL TO authenticated
  USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "cash_transactions_tenant_isolation" ON public.cash_transactions;
CREATE POLICY "cash_transactions_tenant_isolation" ON public.cash_transactions FOR ALL TO authenticated
  USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "brique_products_tenant_isolation" ON public.brique_products;
CREATE POLICY "brique_products_tenant_isolation" ON public.brique_products FOR ALL TO authenticated
  USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "brique_sales_tenant_isolation" ON public.brique_sales;
CREATE POLICY "brique_sales_tenant_isolation" ON public.brique_sales FOR ALL TO authenticated
  USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "audit_logs_tenant_isolation" ON public.audit_logs;
CREATE POLICY "audit_logs_tenant_isolation" ON public.audit_logs FOR ALL TO authenticated
  USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "settings_tenant_isolation" ON public.settings;
CREATE POLICY "settings_tenant_isolation" ON public.settings FOR ALL TO authenticated
  USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid());
