-- ====================================================================
-- MIGRATION: MIGRAÇÃO COMPLETA DE ASAAS PARA CAKTO
-- DATA: 2026-09-22
-- PROVEDOR OFICIAL DE PAGAMENTO: CAKTO
-- SUPABASE + CAKTO CHECKOUT & WEBHOOK
-- PLANOS:
--   - Mensal: R$ 29,90 / mês
--   - Anual (Recomendado): R$ 299,90 / ano (16,4% de economia)
--   - Vitalício: R$ 599,90 (Pagamento único)
-- ====================================================================

-- 1. ATUALIZAR TABELA subscriptions PARA SUPORTAR CAKTO
ALTER TABLE public.subscriptions 
  ALTER COLUMN provider SET DEFAULT 'cakto';

-- Adicionar colunas específicas de pedidos e transações da Cakto
ALTER TABLE public.subscriptions 
  ADD COLUMN IF NOT EXISTS provider_order_id TEXT,
  ADD COLUMN IF NOT EXISTS provider_transaction_id TEXT,
  ADD COLUMN IF NOT EXISTS provider_customer_email TEXT;

-- Atualizar registros existentes com provedor 'asaas' para 'cakto'
UPDATE public.subscriptions
SET provider = 'cakto'
WHERE provider = 'asaas' OR provider IS NULL;

-- Criar índices de busca rápida para o Webhook da Cakto
CREATE INDEX IF NOT EXISTS idx_subscriptions_provider_order_id ON public.subscriptions(provider_order_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_provider_trans_id ON public.subscriptions(provider_transaction_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_customer_email ON public.subscriptions(provider_customer_email);

-- 2. ATUALIZAR TABELA webhook_events PARA CAKTO
ALTER TABLE public.webhook_events 
  ALTER COLUMN provider SET DEFAULT 'cakto';

UPDATE public.webhook_events
SET provider = 'cakto'
WHERE provider = 'asaas' OR provider IS NULL;

-- 3. ATUALIZAR RPC ensure_user_trial PARA USAR CAKTO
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
      user_id,
      provider,
      plan,
      billing_cycle,
      access_type,
      status,
      amount,
      currency,
      trial_started_at,
      trial_ends_at,
      trial_used,
      cancel_at_period_end
    ) VALUES (
      p_user_id,
      'cakto',
      'annual',
      'yearly',
      'subscription',
      'trialing',
      299.90,
      'BRL',
      v_now,
      v_trial_end,
      true,
      false
    )
    RETURNING * INTO v_sub;
  END IF;

  RETURN to_jsonb(v_sub);
END;
$$;

-- 4. REFORÇAR A RPC check_user_access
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
      'trial_days_remaining', 0,
      'trial_hours_remaining', 0,
      'trial_ends_at', v_sub.trial_ends_at,
      'current_period_end', NULL,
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
        'trial_days_remaining', 0,
        'trial_hours_remaining', 0,
        'trial_ends_at', v_sub.trial_ends_at,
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
        'trial_days_remaining', 0,
        'trial_hours_remaining', 0,
        'trial_ends_at', v_sub.trial_ends_at,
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
        'access_type', COALESCE(v_sub.access_type, 'subscription'),
        'plan', v_sub.plan,
        'trial_days_remaining', 0,
        'trial_hours_remaining', 0,
        'trial_ends_at', v_sub.trial_ends_at,
        'current_period_end', v_sub.current_period_end,
        'server_time', v_now
      );
    ELSE
      RETURN jsonb_build_object(
        'has_access', false,
        'reason', 'canceled',
        'status', 'canceled',
        'access_type', COALESCE(v_sub.access_type, 'subscription'),
        'plan', v_sub.plan,
        'trial_days_remaining', 0,
        'trial_hours_remaining', 0,
        'trial_ends_at', v_sub.trial_ends_at,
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
      'access_type', 'subscription',
      'plan', v_sub.plan,
      'trial_days_remaining', v_days_rem,
      'trial_hours_remaining', v_hours_rem,
      'trial_ends_at', v_sub.trial_ends_at,
      'current_period_end', v_sub.current_period_end,
      'server_time', v_now
    );
  END IF;

  -- 5. TRIAL EXPIROU SEM PAGAMENTO
  IF v_sub.trial_ends_at IS NOT NULL AND v_sub.trial_ends_at <= v_now AND (v_sub.status IN ('trialing', 'pending')) THEN
    RETURN jsonb_build_object(
      'has_access', false,
      'reason', 'trial_expired',
      'status', 'expired',
      'access_type', 'subscription',
      'plan', v_sub.plan,
      'trial_days_remaining', 0,
      'trial_hours_remaining', 0,
      'trial_ends_at', v_sub.trial_ends_at,
      'current_period_end', v_sub.current_period_end,
      'server_time', v_now
    );
  END IF;

  -- 6. INADIMPLENTE OU BLOQUEADO (past_due, unpaid, expired)
  RETURN jsonb_build_object(
    'has_access', false,
    'reason', v_sub.status,
    'status', v_sub.status,
    'access_type', COALESCE(v_sub.access_type, 'subscription'),
    'plan', v_sub.plan,
    'trial_days_remaining', 0,
    'trial_hours_remaining', 0,
    'trial_ends_at', v_sub.trial_ends_at,
    'current_period_end', v_sub.current_period_end,
    'server_time', v_now
  );
END;
$$;

-- 5. REFORÇO DE SEGURANÇA RLS
-- Apenas SELECT para o próprio usuário autenticado.
-- Nenhuma modificação direta de plano ou status pode ser feita pelo cliente frontend.
DROP POLICY IF EXISTS "subscriptions_select_own" ON public.subscriptions;
DROP POLICY IF EXISTS "subscriptions_insert_own" ON public.subscriptions;
DROP POLICY IF EXISTS "subscriptions_update_own" ON public.subscriptions;
DROP POLICY IF EXISTS "subscriptions_delete_own" ON public.subscriptions;

CREATE POLICY "subscriptions_select_own" ON public.subscriptions
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "no_client_access_webhook_events" ON public.webhook_events;
CREATE POLICY "no_client_access_webhook_events" ON public.webhook_events
  FOR ALL TO authenticated USING (false);
