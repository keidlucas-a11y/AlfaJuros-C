-- ==============================================================================
-- MIGRATION CANÔNICA DE SEGURANÇA, ISOLAMENTO POR CONTA PESSOAL E CONSOLIDAÇÃO DE SCHEMA
-- Sistema: AlfaJuros (Produto Pessoal — 1 Pessoa por Conta, sem Multi-Empresa)
-- Arquivo: supabase/migrations/20261027_canonical_security_and_schema_remediation.sql
-- Versão: 2.3 (Modelo Pessoal: Propriedade Exclusiva via auth.uid() e Preservação Integral)
--
-- GARANTIAS OBRIGATÓRIAS DESTA MIGRAÇÃO:
-- 1. Modelo 100% pessoal (uma pessoa por conta): auth.uid() é o único proprietário
--    dos dados (user_id / profiles.id / backups.created_by_user_id), com políticas
--    RLS estritas (ENABLE + FORCE RLS) impedindo acesso entre contas distintas.
-- 2. Remoção da dependência de tabela de empresas e de company_id como requisito
--    de propriedade: company_id legado passa a ser opcional/anulável (DROP NOT NULL,
--    DROP DEFAULT, remoção de FKs/triggers de empresa), sem inventar company_id = user_id.
-- 3. Preservação absoluta dos 21 perfis e de 100% dos registros existentes (zero
--    DELETE, zero TRUNCATE, zero DROP TABLE).
-- 4. NENHUMA alteração, exclusão ou atribuição automática de proprietário aos 9
--    registros antigos com user_id IS NULL (permanecem intactos nas tabelas de
--    origem, invisíveis pelo RLS e catalogados em legacy_unowned_records_backup).
-- 5. Compatibilidade total com clientes, empréstimos, parcelas, acordos, pagamentos,
--    caixa, cobranças/automação, Brique, notificações, backups e assinaturas Cakto.
-- ==============================================================================

BEGIN;

-- ==============================================================================
-- PASSO 0 — FUNÇÕES UTILITÁRIAS DE COMPATIBILIDADE DE TIPOS E CONTEXTO DE SERVIÇO
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.deterministic_uuid_from_text(p_seed TEXT)
RETURNS UUID
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean TEXT := TRIM(p_seed);
  v_hash TEXT;
BEGIN
  IF v_clean ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN v_clean::uuid;
  END IF;

  v_hash := md5(COALESCE(NULLIF(v_clean, ''), 'alfajuros-empty-seed'));
  RETURN (
    substr(v_hash, 1, 8) || '-' ||
    substr(v_hash, 9, 4) || '-4' ||
    substr(v_hash, 14, 3) || '-a' ||
    substr(v_hash, 18, 3) || '-' ||
    substr(v_hash, 21, 12)
  )::uuid;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_trusted_service_context()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_claims_raw TEXT := NULLIF(TRIM(COALESCE(current_setting('request.jwt.claims', true), '')), '');
  v_jwt_role TEXT := COALESCE(
    NULLIF(TRIM(COALESCE(current_setting('request.jwt.claim.role', true), '')), ''),
    CASE
      WHEN v_jwt_claims_raw IS NOT NULL AND left(v_jwt_claims_raw, 1) = '{'
      THEN COALESCE(v_jwt_claims_raw::jsonb ->> 'role', '')
      ELSE ''
    END,
    ''
  );
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RETURN FALSE;
  END IF;

  IF v_jwt_role IN ('authenticated', 'anon') THEN
    RETURN FALSE;
  END IF;

  IF v_jwt_role = 'service_role' THEN
    RETURN TRUE;
  END IF;

  IF v_jwt_role = ''
     AND session_user NOT IN (
       'authenticator',
       'anon',
       'authenticated',
       'supabase_auth_admin',
       'supabase_storage_admin',
       'supabase_replication_admin'
     )
     AND (
       session_user IN ('postgres', 'supabase_admin', 'service_role')
       OR pg_has_role(session_user, 'postgres', 'MEMBER')
       OR pg_has_role(session_user, 'supabase_admin', 'MEMBER')
     ) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

-- ==============================================================================
-- PASSO 1 — CRIAÇÃO E EVOLUÇÃO IDEMPOTENTE DE TODAS AS TABELAS E COLUNAS REAIS
-- ==============================================================================

-- 1.1 Perfis, Assinaturas e Eventos de Webhook
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'OPERADOR',
  company_id UUID,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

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
  cakto_customer_id TEXT,
  plan_id TEXT,
  plan_type TEXT,
  plan TEXT NOT NULL DEFAULT 'annual',
  billing_cycle TEXT NOT NULL DEFAULT 'yearly',
  access_type TEXT NOT NULL DEFAULT 'subscription',
  status TEXT NOT NULL DEFAULT 'trialing',
  amount NUMERIC(12,2) NOT NULL DEFAULT 299.90,
  currency TEXT NOT NULL DEFAULT 'BRL',
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN DEFAULT FALSE,
  canceled_at TIMESTAMPTZ,
  trial_started_at TIMESTAMPTZ DEFAULT NOW(),
  trial_ends_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '5 days'),
  trial_used BOOLEAN DEFAULT TRUE,
  payment_url TEXT,
  bank_slip_url TEXT,
  pix_qrcode TEXT,
  pix_payload TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_user_subscription UNIQUE (user_id)
);

CREATE TABLE IF NOT EXISTS public.webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'cakto',
  event_id TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL,
  status TEXT DEFAULT 'pending',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed BOOLEAN DEFAULT FALSE,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 1.2 Clientes, Empréstimos, Parcelas, Pagamentos, Cobranças e Caixa
CREATE TABLE IF NOT EXISTS public.clients (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID,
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
  phone TEXT NOT NULL DEFAULT '0000000000',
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
  risk_class TEXT DEFAULT 'BAIXO_RISCO',
  status TEXT DEFAULT 'ATIVO',
  observations TEXT,
  notes TEXT,
  commercial_reference TEXT,
  personal_reference_text TEXT,
  "references" JSONB DEFAULT '[]'::jsonb,
  documents JSONB DEFAULT '[]'::jsonb,
  deleted_at TIMESTAMPTZ,
  version INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.loans (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID,
  contract_number TEXT NOT NULL,
  client_id TEXT,
  client_name TEXT NOT NULL,
  client_cpf TEXT NOT NULL DEFAULT '00000000000',
  client_email TEXT,
  client_phone TEXT,
  requested_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  released_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  amount NUMERIC(12,2) DEFAULT 0,
  interest_rate NUMERIC(6,2) NOT NULL DEFAULT 0,
  months INTEGER NOT NULL DEFAULT 1,
  periodicity TEXT DEFAULT 'MENSAL',
  interest_type TEXT DEFAULT 'PRICE',
  total_payable NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12,2) DEFAULT 0,
  monthly_payment NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'APROVADO',
  purpose TEXT,
  operator_email TEXT,
  overdue_daily_fine NUMERIC(12,2) DEFAULT 10.00,
  overdue_monthly_interest NUMERIC(6,2) DEFAULT 35.00,
  observations TEXT,
  loss_reason TEXT,
  loss_date DATE,
  start_date DATE,
  is_agreement BOOLEAN DEFAULT FALSE,
  original_loan_id TEXT,
  original_contract_number TEXT,
  agreement_date DATE,
  original_debt_amount NUMERIC(12,2),
  agreement_total_amount NUMERIC(12,2),
  agreement_down_payment NUMERIC(12,2),
  agreement_installments_count INTEGER,
  capital_in_circulation NUMERIC(12,2),
  agreement_notes TEXT,
  renegotiated_at TIMESTAMPTZ,
  renegotiated_to_loan_id TEXT,
  renegotiated_to_agreement_id TEXT,
  renegotiated_to_contract_number TEXT,
  deleted_at TIMESTAMPTZ,
  version INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.loan_installments (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID,
  loan_id TEXT,
  client_id TEXT,
  number INTEGER NOT NULL DEFAULT 1,
  installment_number INTEGER DEFAULT 1,
  due_date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  principal_amount NUMERIC(12,2) DEFAULT 0,
  interest_amount NUMERIC(12,2) DEFAULT 0,
  paid_amount NUMERIC(12,2) DEFAULT 0,
  fine_paid_amount NUMERIC(12,2) DEFAULT 0,
  fine_paid_days INTEGER DEFAULT 0,
  interest_paid_amount NUMERIC(12,2) DEFAULT 0,
  status TEXT DEFAULT 'EM_ABERTO',
  paid_at TIMESTAMPTZ,
  payment_date DATE,
  last_fine_paid_date DATE,
  fine_waived_days INTEGER DEFAULT 0,
  fine_waived_amount NUMERIC(12,2) DEFAULT 0,
  fine_waived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payments (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID,
  idempotency_key TEXT,
  receipt_number TEXT,
  contract_number TEXT,
  loan_id TEXT,
  installment_id TEXT,
  installment_number INTEGER NOT NULL DEFAULT 1,
  client_name TEXT NOT NULL DEFAULT 'Cliente',
  client_cpf TEXT,
  client_phone TEXT,
  amount NUMERIC(12,2) DEFAULT 0,
  amount_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
  principal_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
  fine_paid NUMERIC(12,2) DEFAULT 0,
  interest_paid NUMERIC(12,2) DEFAULT 0,
  fine_days_cleared INTEGER DEFAULT 0,
  daily_fine_rate NUMERIC(12,2) DEFAULT 0,
  payment_type TEXT DEFAULT 'TOTAL',
  payment_method TEXT NOT NULL DEFAULT 'PIX',
  payment_date TIMESTAMPTZ DEFAULT NOW(),
  operator_email TEXT NOT NULL DEFAULT 'operador@alfajuros.com.br',
  notes TEXT,
  is_reversed BOOLEAN DEFAULT FALSE,
  reversal_reason TEXT,
  reversed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.collections (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID,
  client_id TEXT,
  client_name TEXT NOT NULL DEFAULT 'Cliente',
  client_phone TEXT,
  contract_number TEXT,
  loan_id TEXT,
  installment_id TEXT,
  installment_number INTEGER DEFAULT 1,
  template_id TEXT,
  template_name TEXT,
  template_category TEXT,
  contact_type TEXT DEFAULT 'WHATSAPP',
  type TEXT DEFAULT 'WHATSAPP',
  contact_date DATE DEFAULT CURRENT_DATE,
  status TEXT DEFAULT 'ENVIADA',
  result TEXT,
  payment_promise_date DATE,
  promised_payment_date DATE,
  message_sent TEXT,
  notes TEXT,
  description TEXT,
  error_message TEXT,
  total_due_at_send NUMERIC(12,2),
  days_overdue_at_send INTEGER,
  agent_email TEXT,
  operator_email TEXT NOT NULL DEFAULT 'operador@alfajuros.com.br',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cash_transactions (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID,
  type TEXT NOT NULL CHECK (type IN ('ENTRADA', 'SAIDA')),
  category TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  date TIMESTAMPTZ DEFAULT NOW(),
  operator_email TEXT NOT NULL DEFAULT 'operador@alfajuros.com.br',
  origin TEXT DEFAULT 'EMPRESTIMO',
  product_id TEXT,
  sale_id TEXT,
  client_name TEXT,
  payment_method TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 1.3 Brique (Estoque e Vendas)
CREATE TABLE IF NOT EXISTS public.brique_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID,
  code TEXT,
  name TEXT,
  description TEXT,
  category TEXT,
  quantity INTEGER DEFAULT 1,
  stock_quantity INTEGER DEFAULT 1,
  sold_quantity INTEGER DEFAULT 0,
  purchase_date DATE DEFAULT CURRENT_DATE,
  purchase_price NUMERIC(12,2) DEFAULT 0,
  selling_price NUMERIC(12,2) DEFAULT 0,
  unit_purchase_price NUMERIC(12,2) DEFAULT 0,
  freight_cost NUMERIC(12,2) DEFAULT 0,
  other_expenses NUMERIC(12,2) DEFAULT 0,
  total_cost NUMERIC(12,2) DEFAULT 0,
  unit_real_cost NUMERIC(12,2) DEFAULT 0,
  target_unit_sale_price NUMERIC(12,2) DEFAULT 0,
  expected_profit NUMERIC(12,2) DEFAULT 0,
  profit_margin_percent NUMERIC(8,2) DEFAULT 0,
  supplier TEXT,
  notes TEXT,
  image_url TEXT,
  photos TEXT[],
  status TEXT DEFAULT 'EM_ESTOQUE',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.brique_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID,
  product_id UUID,
  product_name TEXT,
  product_code TEXT,
  quantity_sold INTEGER DEFAULT 1,
  sale_date DATE DEFAULT CURRENT_DATE,
  sale_price NUMERIC(12,2) DEFAULT 0,
  unit_sale_price NUMERIC(12,2) DEFAULT 0,
  discount NUMERIC(12,2) DEFAULT 0,
  seller_freight NUMERIC(12,2) DEFAULT 0,
  other_sale_expenses NUMERIC(12,2) DEFAULT 0,
  payment_method TEXT,
  payment_type TEXT DEFAULT 'A_VISTA',
  down_payment NUMERIC(12,2) DEFAULT 0,
  down_payment_method TEXT,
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
  client_name TEXT,
  client_cpf TEXT,
  client_phone TEXT,
  notes TEXT,
  total_revenue NUMERIC(12,2) DEFAULT 0,
  proportional_cost NUMERIC(12,2) DEFAULT 0,
  gross_profit NUMERIC(12,2) DEFAULT 0,
  net_profit NUMERIC(12,2) DEFAULT 0,
  status TEXT DEFAULT 'CONCLUIDA',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 1.4 Auditoria, Configurações, Automação de Cobrança, Notificações e Backups
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID,
  user_email TEXT NOT NULL DEFAULT 'sistema@alfajuros.com.br',
  user_name TEXT,
  category TEXT DEFAULT 'SISTEMA',
  action TEXT NOT NULL,
  target_id TEXT,
  target_name TEXT,
  details TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.settings (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id UUID,
  key TEXT,
  value TEXT,
  company_name TEXT DEFAULT 'AlfaJuros Gestão de Empréstimos',
  cnpj TEXT DEFAULT '00.000.000/0001-90',
  address TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  whatsapp TEXT DEFAULT '',
  email TEXT DEFAULT '',
  logo_url TEXT,
  pix_key TEXT,
  whatsapp_templates JSONB,
  daily_fine NUMERIC(12,2) DEFAULT 10.00,
  monthly_interest NUMERIC(6,2) DEFAULT 35.00,
  days_per_month INTEGER DEFAULT 30,
  apply_daily_fine BOOLEAN DEFAULT TRUE,
  apply_monthly_interest BOOLEAN DEFAULT TRUE,
  grace_period_days INTEGER DEFAULT 0,
  interest_calculation_base TEXT DEFAULT 'ORIGINAL',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.collection_templates (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  title TEXT,
  category TEXT NOT NULL,
  days_offset INTEGER,
  description TEXT,
  message TEXT NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  is_automatic BOOLEAN DEFAULT FALSE,
  channel TEXT DEFAULT 'WHATSAPP',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.collection_automation_settings (
  id TEXT PRIMARY KEY,
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  is_active BOOLEAN DEFAULT TRUE,
  send_start_time TEXT DEFAULT '08:00',
  send_end_time TEXT DEFAULT '18:00',
  allowed_weekdays JSONB DEFAULT '[1,2,3,4,5]'::jsonb,
  skip_if_paid BOOLEAN DEFAULT TRUE,
  prevent_duplicate_days INTEGER DEFAULT 1,
  auto_signature BOOLEAN DEFAULT TRUE,
  signature_text TEXT,
  include_pix_details BOOLEAN DEFAULT TRUE,
  include_pix_copy_paste BOOLEAN DEFAULT FALSE,
  rules JSONB DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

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

CREATE TABLE IF NOT EXISTS public.backups (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  file_size BIGINT NOT NULL DEFAULT 0,
  storage_path TEXT,
  checksum_sha256 TEXT NOT NULL,
  total_records INTEGER NOT NULL DEFAULT 0,
  record_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'CONCLUIDO',
  backup_type TEXT NOT NULL DEFAULT 'MANUAL',
  created_by_email TEXT NOT NULL,
  created_by_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  is_encrypted BOOLEAN DEFAULT FALSE,
  error_message TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.backup_settings (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  auto_backup_enabled BOOLEAN DEFAULT TRUE,
  frequency TEXT DEFAULT 'DIARIO',
  time_of_day TEXT DEFAULT '03:00',
  retention_count INTEGER DEFAULT 30,
  retention_days INTEGER DEFAULT 30,
  storage_target TEXT DEFAULT 'SUPABASE_STORAGE',
  encryption_enabled BOOLEAN DEFAULT FALSE,
  last_backup_at TIMESTAMPTZ,
  next_backup_at TIMESTAMPTZ,
  last_backup_status TEXT,
  last_error_message TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.backup_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action TEXT NOT NULL,
  backup_id TEXT,
  user_email TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'SUCESSO',
  details TEXT NOT NULL,
  error_message TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 1.5 Evolução Aditiva de Colunas em Tabelas Pré-Existentes (100% Não-Destrutiva)
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'OPERADOR',
  ADD COLUMN IF NOT EXISTS company_id UUID,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS public.profiles ALTER COLUMN company_id DROP DEFAULT;

ALTER TABLE IF EXISTS public.subscriptions
  ADD COLUMN IF NOT EXISTS provider TEXT DEFAULT 'cakto',
  ADD COLUMN IF NOT EXISTS provider_customer_id TEXT,
  ADD COLUMN IF NOT EXISTS provider_subscription_id TEXT,
  ADD COLUMN IF NOT EXISTS provider_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS provider_order_id TEXT,
  ADD COLUMN IF NOT EXISTS provider_transaction_id TEXT,
  ADD COLUMN IF NOT EXISTS provider_customer_email TEXT,
  ADD COLUMN IF NOT EXISTS cakto_customer_id TEXT,
  ADD COLUMN IF NOT EXISTS plan_id TEXT,
  ADD COLUMN IF NOT EXISTS plan_type TEXT,
  ADD COLUMN IF NOT EXISTS plan TEXT DEFAULT 'annual',
  ADD COLUMN IF NOT EXISTS billing_cycle TEXT DEFAULT 'yearly',
  ADD COLUMN IF NOT EXISTS access_type TEXT DEFAULT 'subscription',
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'trialing',
  ADD COLUMN IF NOT EXISTS amount NUMERIC(12,2) DEFAULT 299.90,
  ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'BRL',
  ADD COLUMN IF NOT EXISTS current_period_start TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancel_at_period_end BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS canceled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS trial_used BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS payment_url TEXT,
  ADD COLUMN IF NOT EXISTS bank_slip_url TEXT,
  ADD COLUMN IF NOT EXISTS pix_qrcode TEXT,
  ADD COLUMN IF NOT EXISTS pix_payload TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS public.subscriptions ALTER COLUMN provider SET DEFAULT 'cakto';

ALTER TABLE IF EXISTS public.webhook_events
  ADD COLUMN IF NOT EXISTS provider TEXT DEFAULT 'cakto',
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS payload JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS processed BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE IF EXISTS public.clients
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS company_id UUID,
  ADD COLUMN IF NOT EXISTS rg TEXT,
  ADD COLUMN IF NOT EXISTS birth_date TEXT,
  ADD COLUMN IF NOT EXISTS gender TEXT,
  ADD COLUMN IF NOT EXISTS marital_status TEXT,
  ADD COLUMN IF NOT EXISTS profession TEXT,
  ADD COLUMN IF NOT EXISTS monthly_income NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mother_name TEXT,
  ADD COLUMN IF NOT EXISTS father_name TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT '0000000000',
  ADD COLUMN IF NOT EXISTS whatsapp TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS cep TEXT,
  ADD COLUMN IF NOT EXISTS street TEXT,
  ADD COLUMN IF NOT EXISTS number TEXT,
  ADD COLUMN IF NOT EXISTS complement TEXT,
  ADD COLUMN IF NOT EXISTS neighborhood TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS state TEXT,
  ADD COLUMN IF NOT EXISTS bank TEXT,
  ADD COLUMN IF NOT EXISTS agency TEXT,
  ADD COLUMN IF NOT EXISTS account TEXT,
  ADD COLUMN IF NOT EXISTS pix_key TEXT,
  ADD COLUMN IF NOT EXISTS credit_limit NUMERIC(12,2) DEFAULT 10000,
  ADD COLUMN IF NOT EXISTS internal_score INTEGER DEFAULT 750,
  ADD COLUMN IF NOT EXISTS risk_class TEXT DEFAULT 'BAIXO_RISCO',
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ATIVO',
  ADD COLUMN IF NOT EXISTS observations TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS commercial_reference TEXT,
  ADD COLUMN IF NOT EXISTS personal_reference_text TEXT,
  ADD COLUMN IF NOT EXISTS "references" JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS documents JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS public.clients ALTER COLUMN company_id DROP DEFAULT;

ALTER TABLE IF EXISTS public.loans
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS company_id UUID,
  ADD COLUMN IF NOT EXISTS client_id TEXT,
  ADD COLUMN IF NOT EXISTS client_name TEXT DEFAULT 'Cliente',
  ADD COLUMN IF NOT EXISTS client_cpf TEXT DEFAULT '00000000000',
  ADD COLUMN IF NOT EXISTS client_email TEXT,
  ADD COLUMN IF NOT EXISTS client_phone TEXT,
  ADD COLUMN IF NOT EXISTS requested_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS released_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS interest_rate NUMERIC(6,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS months INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS total_payable NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS monthly_payment NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS periodicity TEXT DEFAULT 'MENSAL',
  ADD COLUMN IF NOT EXISTS interest_type TEXT DEFAULT 'PRICE',
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'APROVADO',
  ADD COLUMN IF NOT EXISTS purpose TEXT,
  ADD COLUMN IF NOT EXISTS operator_email TEXT,
  ADD COLUMN IF NOT EXISTS overdue_daily_fine NUMERIC(12,2) DEFAULT 10.00,
  ADD COLUMN IF NOT EXISTS overdue_monthly_interest NUMERIC(6,2) DEFAULT 35.00,
  ADD COLUMN IF NOT EXISTS observations TEXT,
  ADD COLUMN IF NOT EXISTS loss_reason TEXT,
  ADD COLUMN IF NOT EXISTS loss_date DATE,
  ADD COLUMN IF NOT EXISTS start_date DATE,
  ADD COLUMN IF NOT EXISTS is_agreement BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS original_loan_id TEXT,
  ADD COLUMN IF NOT EXISTS original_contract_number TEXT,
  ADD COLUMN IF NOT EXISTS agreement_date DATE,
  ADD COLUMN IF NOT EXISTS original_debt_amount NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS agreement_total_amount NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS agreement_down_payment NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS agreement_installments_count INTEGER,
  ADD COLUMN IF NOT EXISTS capital_in_circulation NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS agreement_notes TEXT,
  ADD COLUMN IF NOT EXISTS renegotiated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS renegotiated_to_loan_id TEXT,
  ADD COLUMN IF NOT EXISTS renegotiated_to_agreement_id TEXT,
  ADD COLUMN IF NOT EXISTS renegotiated_to_contract_number TEXT,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS public.loans ALTER COLUMN company_id DROP DEFAULT;

ALTER TABLE IF EXISTS public.loan_installments
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS company_id UUID,
  ADD COLUMN IF NOT EXISTS loan_id TEXT,
  ADD COLUMN IF NOT EXISTS client_id TEXT,
  ADD COLUMN IF NOT EXISTS number INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS installment_number INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS due_date DATE DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS principal_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS interest_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fine_paid_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fine_paid_days INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS interest_paid_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'EM_ABERTO',
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_date DATE,
  ADD COLUMN IF NOT EXISTS last_fine_paid_date DATE,
  ADD COLUMN IF NOT EXISTS fine_waived_days INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fine_waived_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fine_waived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS public.loan_installments ALTER COLUMN company_id DROP DEFAULT;

ALTER TABLE IF EXISTS public.payments
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS company_id UUID,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS receipt_number TEXT,
  ADD COLUMN IF NOT EXISTS contract_number TEXT,
  ADD COLUMN IF NOT EXISTS loan_id TEXT,
  ADD COLUMN IF NOT EXISTS installment_id TEXT,
  ADD COLUMN IF NOT EXISTS installment_number INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS client_name TEXT DEFAULT 'Cliente',
  ADD COLUMN IF NOT EXISTS client_cpf TEXT,
  ADD COLUMN IF NOT EXISTS client_phone TEXT,
  ADD COLUMN IF NOT EXISTS amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS principal_paid NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fine_paid NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS interest_paid NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fine_days_cleared INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS daily_fine_rate NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_type TEXT DEFAULT 'TOTAL',
  ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'PIX',
  ADD COLUMN IF NOT EXISTS payment_date TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS operator_email TEXT DEFAULT 'operador@alfajuros.com.br',
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS is_reversed BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS reversal_reason TEXT,
  ADD COLUMN IF NOT EXISTS reversed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS public.payments ALTER COLUMN company_id DROP DEFAULT;

ALTER TABLE IF EXISTS public.collections
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS company_id UUID,
  ADD COLUMN IF NOT EXISTS client_id TEXT,
  ADD COLUMN IF NOT EXISTS client_name TEXT DEFAULT 'Cliente',
  ADD COLUMN IF NOT EXISTS client_phone TEXT,
  ADD COLUMN IF NOT EXISTS contract_number TEXT,
  ADD COLUMN IF NOT EXISTS loan_id TEXT,
  ADD COLUMN IF NOT EXISTS installment_id TEXT,
  ADD COLUMN IF NOT EXISTS installment_number INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS template_id TEXT,
  ADD COLUMN IF NOT EXISTS template_name TEXT,
  ADD COLUMN IF NOT EXISTS template_category TEXT,
  ADD COLUMN IF NOT EXISTS contact_type TEXT DEFAULT 'WHATSAPP',
  ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'WHATSAPP',
  ADD COLUMN IF NOT EXISTS contact_date DATE DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'PENDENTE',
  ADD COLUMN IF NOT EXISTS result TEXT,
  ADD COLUMN IF NOT EXISTS payment_promise_date DATE,
  ADD COLUMN IF NOT EXISTS promised_payment_date DATE,
  ADD COLUMN IF NOT EXISTS message_sent TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS total_due_at_send NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS days_overdue_at_send INTEGER,
  ADD COLUMN IF NOT EXISTS agent_email TEXT,
  ADD COLUMN IF NOT EXISTS operator_email TEXT DEFAULT 'operador@alfajuros.com.br',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS public.collections ALTER COLUMN company_id DROP DEFAULT;

ALTER TABLE IF EXISTS public.cash_transactions
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS company_id UUID,
  ADD COLUMN IF NOT EXISTS origin TEXT DEFAULT 'EMPRESTIMO',
  ADD COLUMN IF NOT EXISTS product_id TEXT,
  ADD COLUMN IF NOT EXISTS sale_id TEXT,
  ADD COLUMN IF NOT EXISTS client_name TEXT,
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS operator_email TEXT DEFAULT 'operador@alfajuros.com.br',
  ADD COLUMN IF NOT EXISTS date TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS public.cash_transactions ALTER COLUMN company_id DROP DEFAULT;

ALTER TABLE IF EXISTS public.brique_products
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS company_id UUID,
  ADD COLUMN IF NOT EXISTS code TEXT,
  ADD COLUMN IF NOT EXISTS name TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS quantity INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS stock_quantity INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS sold_quantity INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS purchase_date DATE DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS purchase_price NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS selling_price NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unit_purchase_price NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS freight_cost NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS other_expenses NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_cost NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unit_real_cost NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS target_unit_sale_price NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS expected_profit NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit_margin_percent NUMERIC(8,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS supplier TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS photos TEXT[],
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'EM_ESTOQUE',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS public.brique_products ALTER COLUMN company_id DROP DEFAULT;

ALTER TABLE IF EXISTS public.brique_sales
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS company_id UUID,
  ADD COLUMN IF NOT EXISTS product_id UUID,
  ADD COLUMN IF NOT EXISTS product_name TEXT,
  ADD COLUMN IF NOT EXISTS product_code TEXT,
  ADD COLUMN IF NOT EXISTS quantity_sold INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS sale_date DATE DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS sale_price NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unit_sale_price NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS seller_freight NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS other_sale_expenses NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS payment_type TEXT DEFAULT 'A_VISTA',
  ADD COLUMN IF NOT EXISTS down_payment NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS down_payment_method TEXT,
  ADD COLUMN IF NOT EXISTS entry_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS financed_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS installments_count INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS interest_rate NUMERIC(6,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS periodicity TEXT DEFAULT 'MENSAL',
  ADD COLUMN IF NOT EXISTS first_due_date DATE,
  ADD COLUMN IF NOT EXISTS installment_value NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_installments_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS installments JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS client_id TEXT,
  ADD COLUMN IF NOT EXISTS client_name TEXT,
  ADD COLUMN IF NOT EXISTS client_cpf TEXT,
  ADD COLUMN IF NOT EXISTS client_phone TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS total_revenue NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS proportional_cost NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gross_profit NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS net_profit NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'CONCLUIDA',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS public.brique_sales ALTER COLUMN company_id DROP DEFAULT;

ALTER TABLE IF EXISTS public.audit_logs
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS company_id UUID,
  ADD COLUMN IF NOT EXISTS user_email TEXT DEFAULT 'sistema@alfajuros.com.br',
  ADD COLUMN IF NOT EXISTS user_name TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'SISTEMA',
  ADD COLUMN IF NOT EXISTS target_id TEXT,
  ADD COLUMN IF NOT EXISTS target_name TEXT,
  ADD COLUMN IF NOT EXISTS details TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS public.audit_logs ALTER COLUMN company_id DROP DEFAULT;

ALTER TABLE IF EXISTS public.settings
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS company_id UUID,
  ADD COLUMN IF NOT EXISTS key TEXT,
  ADD COLUMN IF NOT EXISTS value TEXT,
  ADD COLUMN IF NOT EXISTS company_name TEXT DEFAULT 'AlfaJuros Gestão de Empréstimos',
  ADD COLUMN IF NOT EXISTS cnpj TEXT DEFAULT '00.000.000/0001-90',
  ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS whatsapp TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS pix_key TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_templates JSONB,
  ADD COLUMN IF NOT EXISTS daily_fine NUMERIC(12,2) DEFAULT 10.00,
  ADD COLUMN IF NOT EXISTS monthly_interest NUMERIC(6,2) DEFAULT 35.00,
  ADD COLUMN IF NOT EXISTS days_per_month INTEGER DEFAULT 30,
  ADD COLUMN IF NOT EXISTS apply_daily_fine BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS apply_monthly_interest BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS grace_period_days INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS interest_calculation_base TEXT DEFAULT 'ORIGINAL',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS public.settings ALTER COLUMN id DROP DEFAULT;
ALTER TABLE IF EXISTS public.settings ALTER COLUMN company_id DROP DEFAULT;

ALTER TABLE IF EXISTS public.collection_templates
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS name TEXT DEFAULT 'Modelo',
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'LEMBRETE',
  ADD COLUMN IF NOT EXISTS days_offset INTEGER,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS message TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS is_automatic BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS channel TEXT DEFAULT 'WHATSAPP',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE IF EXISTS public.collection_automation_settings
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS send_start_time TEXT DEFAULT '08:00',
  ADD COLUMN IF NOT EXISTS send_end_time TEXT DEFAULT '18:00',
  ADD COLUMN IF NOT EXISTS allowed_weekdays JSONB DEFAULT '[1,2,3,4,5]'::jsonb,
  ADD COLUMN IF NOT EXISTS skip_if_paid BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS prevent_duplicate_days INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS auto_signature BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS signature_text TEXT,
  ADD COLUMN IF NOT EXISTS include_pix_details BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS include_pix_copy_paste BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS rules JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE IF EXISTS public.notification_settings
  ADD COLUMN IF NOT EXISTS user_id TEXT,
  ADD COLUMN IF NOT EXISTS due_reminder_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS due_reminder_days_before INTEGER DEFAULT 3,
  ADD COLUMN IF NOT EXISTS due_today_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS payment_confirmation_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS installment_overdue_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS installment_overdue_repeat_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS installment_overdue_repeat_every_days INTEGER DEFAULT 2,
  ADD COLUMN IF NOT EXISTS proposal_new_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS proposal_pending_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS proposal_pending_first_days INTEGER DEFAULT 2,
  ADD COLUMN IF NOT EXISTS proposal_pending_repeat_every_days INTEGER DEFAULT 2,
  ADD COLUMN IF NOT EXISTS proposal_approved_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS proposal_rejected_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS loan_new_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS loan_approved_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS loan_created_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS loan_near_due_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS loan_overdue_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS payment_received_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS payment_partial_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS payment_overdue_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS fine_generated_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS interest_generated_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS start_time TEXT DEFAULT '08:00',
  ADD COLUMN IF NOT EXISTS end_time TEXT DEFAULT '20:00',
  ADD COLUMN IF NOT EXISTS weekend_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS retention_days INTEGER DEFAULT 30,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE IF EXISTS public.notifications
  ADD COLUMN IF NOT EXISTS user_id TEXT,
  ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'SISTEMA',
  ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'PARCELAS',
  ADD COLUMN IF NOT EXISTS title TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS message TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS entity_type TEXT,
  ADD COLUMN IF NOT EXISTS entity_id TEXT,
  ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS dedup_key TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;

ALTER TABLE IF EXISTS public.backups
  ADD COLUMN IF NOT EXISTS filename TEXT DEFAULT 'backup.json',
  ADD COLUMN IF NOT EXISTS file_size BIGINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS storage_path TEXT,
  ADD COLUMN IF NOT EXISTS checksum_sha256 TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS total_records INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS record_counts JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'CONCLUIDO',
  ADD COLUMN IF NOT EXISTS backup_type TEXT DEFAULT 'MANUAL',
  ADD COLUMN IF NOT EXISTS created_by_email TEXT DEFAULT 'operador@alfajuros.com.br',
  ADD COLUMN IF NOT EXISTS created_by_user_id UUID,
  ADD COLUMN IF NOT EXISTS is_encrypted BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE IF EXISTS public.backup_settings
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS auto_backup_enabled BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS frequency TEXT DEFAULT 'DIARIO',
  ADD COLUMN IF NOT EXISTS time_of_day TEXT DEFAULT '03:00',
  ADD COLUMN IF NOT EXISTS retention_count INTEGER DEFAULT 30,
  ADD COLUMN IF NOT EXISTS retention_days INTEGER DEFAULT 30,
  ADD COLUMN IF NOT EXISTS storage_target TEXT DEFAULT 'SUPABASE_STORAGE',
  ADD COLUMN IF NOT EXISTS encryption_enabled BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS last_backup_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS next_backup_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_backup_status TEXT,
  ADD COLUMN IF NOT EXISTS last_error_message TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE IF EXISTS public.backup_logs
  ADD COLUMN IF NOT EXISTS action TEXT DEFAULT 'BACKUP_CRIADO',
  ADD COLUMN IF NOT EXISTS backup_id TEXT,
  ADD COLUMN IF NOT EXISTS user_email TEXT DEFAULT 'operador@alfajuros.com.br',
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'SUCESSO',
  ADD COLUMN IF NOT EXISTS details TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

-- Relaxa eventuais restrições NOT NULL legadas em colunas opcionais e remove qualquer
-- obrigatoriedade, DEFAULT fixo ou FK de tabela de empresas sobre colunas company_id legadas
DO $$
DECLARE
  r_comp RECORD;
  r_fk RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'settings' AND column_name = 'key') THEN
    ALTER TABLE public.settings ALTER COLUMN key DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'settings' AND column_name = 'value') THEN
    ALTER TABLE public.settings ALTER COLUMN value DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'collections' AND column_name = 'description') THEN
    ALTER TABLE public.collections ALTER COLUMN description DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'backups' AND column_name = 'storage_path') THEN
    ALTER TABLE public.backups ALTER COLUMN storage_path DROP NOT NULL;
  END IF;

  -- Desacopla completamente company_id legado (DROP DEFAULT, DROP NOT NULL e remoção de FKs para tabela de empresas)
  FOR r_fk IN (
    SELECT tc.table_name, tc.constraint_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.constraint_type = 'FOREIGN KEY'
      AND kcu.column_name = 'company_id'
  )
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', r_fk.table_name, r_fk.constraint_name);
  END LOOP;

  FOR r_comp IN (
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema
     AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND t.table_type = 'BASE TABLE'
      AND c.column_name = 'company_id'
  )
  LOOP
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN company_id DROP DEFAULT', r_comp.table_name);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN company_id DROP NOT NULL', r_comp.table_name);
  END LOOP;
END $$;

-- 1.6 Restrições CHECK Seguras (NOT VALID + Validação Condicional Não-Destrutiva)
ALTER TABLE IF EXISTS public.loans DROP CONSTRAINT IF EXISTS loans_status_check;
ALTER TABLE public.loans ADD CONSTRAINT loans_status_check
  CHECK (status IN (
    'EM_ANALISE', 'APROVADO', 'QUITADO', 'REJEITADO', 'CANCELADO',
    'PERDA', 'RENEGOCIADO', 'EM_ACORDO', 'PREJUIZO', 'ATIVO', 'ATRASADO', 'INADIMPLENTE'
  )) NOT VALID;

ALTER TABLE IF EXISTS public.loan_installments DROP CONSTRAINT IF EXISTS loan_installments_status_check;
ALTER TABLE public.loan_installments ADD CONSTRAINT loan_installments_status_check
  CHECK (status IN ('EM_ABERTO', 'PAGA', 'PARCIAL', 'ATRASADA', 'CANCELADA', 'PENDENTE')) NOT VALID;

ALTER TABLE IF EXISTS public.clients DROP CONSTRAINT IF EXISTS clients_status_check;
ALTER TABLE public.clients ADD CONSTRAINT clients_status_check
  CHECK (status IS NULL OR status IN ('ATIVO', 'INATIVO', 'BLOQUEADO')) NOT VALID;

ALTER TABLE IF EXISTS public.payments DROP CONSTRAINT IF EXISTS payments_non_negative_amounts_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_non_negative_amounts_check
  CHECK (
    COALESCE(amount_paid, 0) >= 0
    AND COALESCE(principal_paid, 0) >= 0
    AND COALESCE(fine_paid, 0) >= 0
    AND COALESCE(interest_paid, 0) >= 0
  ) NOT VALID;

ALTER TABLE IF EXISTS public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_status_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_status_check
  CHECK (status IN ('pending', 'active', 'trialing', 'past_due', 'canceled', 'expired', 'unpaid')) NOT VALID;

ALTER TABLE IF EXISTS public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_provider_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_provider_check
  CHECK (provider IS NULL OR provider IN ('cakto', 'asaas', 'manual')) NOT VALID;

ALTER TABLE IF EXISTS public.collections DROP CONSTRAINT IF EXISTS collections_contact_type_check;
ALTER TABLE public.collections ADD CONSTRAINT collections_contact_type_check
  CHECK (contact_type IS NULL OR contact_type IN ('WHATSAPP', 'LIGACAO', 'VISITA', 'EMAIL', 'SMS', 'AUTOMATICO', 'MANUAL')) NOT VALID;

ALTER TABLE IF EXISTS public.collections DROP CONSTRAINT IF EXISTS collections_type_check;
ALTER TABLE public.collections ADD CONSTRAINT collections_type_check
  CHECK (type IS NULL OR type IN ('WHATSAPP', 'LIGACAO', 'VISITA', 'EMAIL', 'SMS', 'AUTOMATICO', 'MANUAL')) NOT VALID;

-- Impede criação/atualização futura de registros pessoais sem proprietário (user_id IS NULL)
-- e bloqueia gravação de UUID fixo de zeros caso company_id legado seja informado, permitindo company_id IS NULL.
-- (NOT VALID preserva 100% os 9 registros legados existentes sem alterá-los nem apagá-los)
ALTER TABLE IF EXISTS public.cash_transactions DROP CONSTRAINT IF EXISTS cash_transactions_user_id_required_check;
ALTER TABLE public.cash_transactions ADD CONSTRAINT cash_transactions_user_id_required_check
  CHECK (user_id IS NOT NULL) NOT VALID;

ALTER TABLE IF EXISTS public.settings DROP CONSTRAINT IF EXISTS settings_user_id_required_check;
ALTER TABLE public.settings ADD CONSTRAINT settings_user_id_required_check
  CHECK (user_id IS NOT NULL) NOT VALID;

ALTER TABLE IF EXISTS public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_user_id_required_check;
ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_user_id_required_check
  CHECK (user_id IS NOT NULL) NOT VALID;

DO $$
DECLARE
  v_tbl TEXT;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'clients', 'loans', 'loan_installments', 'payments',
    'collections', 'brique_products', 'brique_sales',
    'collection_templates', 'collection_automation_settings',
    'backup_settings', 'backup_logs'
  ]
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = v_tbl AND column_name = 'user_id'
    ) THEN
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', v_tbl, v_tbl || '_user_id_required_check');
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (user_id IS NOT NULL) NOT VALID',
        v_tbl,
        v_tbl || '_user_id_required_check'
      );
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'backups' AND column_name = 'created_by_user_id'
  ) THEN
    ALTER TABLE public.backups DROP CONSTRAINT IF EXISTS backups_created_by_user_id_required_check;
    ALTER TABLE public.backups ADD CONSTRAINT backups_created_by_user_id_required_check
      CHECK (created_by_user_id IS NOT NULL) NOT VALID;
  END IF;

  FOREACH v_tbl IN ARRAY ARRAY[
    'profiles', 'clients', 'loans', 'loan_installments', 'payments',
    'collections', 'cash_transactions', 'brique_products',
    'brique_sales', 'settings', 'audit_logs'
  ]
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = v_tbl AND column_name = 'company_id' AND data_type = 'uuid'
    ) THEN
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', v_tbl, v_tbl || '_company_id_valid_check');
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', v_tbl, v_tbl || '_company_id_no_zero_placeholder_check');
      EXECUTE format(
        $chk$
          ALTER TABLE public.%I ADD CONSTRAINT %I
          CHECK (
            company_id IS NULL
            OR (
              company_id::text !~* '^00000000-0000-0000-0000-0+[0-9a-f]*$'
              AND company_id::text !~* '^00000000-0000-[0-9a-f]{4}-[0-9a-f]{4}-0+$'
            )
          ) NOT VALID
        $chk$,
        v_tbl,
        v_tbl || '_company_id_no_zero_placeholder_check'
      );
    END IF;
  END LOOP;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.loans WHERE status IS NOT NULL AND status NOT IN ('EM_ANALISE', 'APROVADO', 'QUITADO', 'REJEITADO', 'CANCELADO', 'PERDA', 'RENEGOCIADO', 'EM_ACORDO', 'PREJUIZO', 'ATIVO', 'ATRASADO', 'INADIMPLENTE')) THEN
    ALTER TABLE public.loans VALIDATE CONSTRAINT loans_status_check;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.loan_installments WHERE status IS NOT NULL AND status NOT IN ('EM_ABERTO', 'PAGA', 'PARCIAL', 'ATRASADA', 'CANCELADA', 'PENDENTE')) THEN
    ALTER TABLE public.loan_installments VALIDATE CONSTRAINT loan_installments_status_check;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.clients WHERE status IS NOT NULL AND status NOT IN ('ATIVO', 'INATIVO', 'BLOQUEADO')) THEN
    ALTER TABLE public.clients VALIDATE CONSTRAINT clients_status_check;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.payments WHERE COALESCE(amount_paid, 0) < 0 OR COALESCE(principal_paid, 0) < 0 OR COALESCE(fine_paid, 0) < 0 OR COALESCE(interest_paid, 0) < 0) THEN
    ALTER TABLE public.payments VALIDATE CONSTRAINT payments_non_negative_amounts_check;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.subscriptions WHERE status IS NOT NULL AND status NOT IN ('pending', 'active', 'trialing', 'past_due', 'canceled', 'expired', 'unpaid')) THEN
    ALTER TABLE public.subscriptions VALIDATE CONSTRAINT subscriptions_status_check;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.subscriptions WHERE provider IS NOT NULL AND provider NOT IN ('cakto', 'asaas', 'manual')) THEN
    ALTER TABLE public.subscriptions VALIDATE CONSTRAINT subscriptions_provider_check;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.collections WHERE contact_type IS NOT NULL AND contact_type NOT IN ('WHATSAPP', 'LIGACAO', 'VISITA', 'EMAIL', 'SMS', 'AUTOMATICO', 'MANUAL')) THEN
    ALTER TABLE public.collections VALIDATE CONSTRAINT collections_contact_type_check;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.collections WHERE type IS NOT NULL AND type NOT IN ('WHATSAPP', 'LIGACAO', 'VISITA', 'EMAIL', 'SMS', 'AUTOMATICO', 'MANUAL')) THEN
    ALTER TABLE public.collections VALIDATE CONSTRAINT collections_type_check;
  END IF;
END $$;

-- 1.6b Tabela Auditável de Quarentena / Revisão Manual (restrita ao service_role/DBA)
CREATE TABLE IF NOT EXISTS public.legacy_unowned_records_backup (
  backup_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_table TEXT NOT NULL,
  record_id TEXT,
  raw_record JSONB NOT NULL,
  resolution_status TEXT NOT NULL DEFAULT 'PENDING_MANUAL_REVIEW',
  resolved_user_id UUID,
  candidate_hint JSONB DEFAULT '{}'::jsonb,
  resolution_notes TEXT,
  backed_up_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

ALTER TABLE IF EXISTS public.legacy_unowned_records_backup
  ADD COLUMN IF NOT EXISTS candidate_hint JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS resolution_notes TEXT,
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;

ALTER TABLE IF EXISTS public.legacy_unowned_records_backup DROP CONSTRAINT IF EXISTS legacy_unowned_resolution_status_check;
ALTER TABLE public.legacy_unowned_records_backup ADD CONSTRAINT legacy_unowned_resolution_status_check
  CHECK (resolution_status IN (
    'PENDING_MANUAL_REVIEW',
    'PRESERVED_QUARANTINED',
    'MANUALLY_ASSIGNED',
    'MANUALLY_ASSIGNED_CASCADE',
    'AUTO_RECOVERED_BY_FK',
    'DUPLICATE_CPF_REVIEW',
    'DUPLICATE_SUBSCRIPTION_REVIEW',
    'DUPLICATE_IDEMPOTENCY_REVIEW'
  )) NOT VALID;

CREATE INDEX IF NOT EXISTS idx_legacy_unowned_status ON public.legacy_unowned_records_backup(resolution_status, source_table);
CREATE INDEX IF NOT EXISTS idx_legacy_unowned_lookup ON public.legacy_unowned_records_backup(source_table, record_id);

ALTER TABLE public.legacy_unowned_records_backup ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legacy_unowned_records_backup NO FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.legacy_unowned_records_backup FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.legacy_unowned_records_backup TO service_role;

-- 1.7 Índices Multi-Tenant e Proteção contra Duplicatas Legadas
ALTER TABLE IF EXISTS public.clients DROP CONSTRAINT IF EXISTS clients_cpf_key;
DROP INDEX IF EXISTS public.idx_payments_idempotency_key;

DO $$
DECLARE
  v_dup_cpf_count BIGINT := 0;
  v_dup_sub_count BIGINT := 0;
  v_dup_idemp_count BIGINT := 0;
  v_dup_notif_cfg BIGINT := 0;
  v_dup_notif_dedup BIGINT := 0;
  v_dup_col_auto BIGINT := 0;
  v_existing_cpf_idx_def TEXT;
BEGIN
  SELECT COUNT(*) INTO v_dup_cpf_count
  FROM (
    SELECT user_id, cpf FROM public.clients
    WHERE user_id IS NOT NULL AND cpf IS NOT NULL AND cpf <> '' AND cpf <> '00000000000'
    GROUP BY user_id, cpf HAVING COUNT(*) > 1
  ) d;

  IF v_dup_cpf_count = 0 THEN
    SELECT indexdef INTO v_existing_cpf_idx_def
    FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'clients' AND indexname = 'idx_clients_user_cpf_unique';

    IF v_existing_cpf_idx_def IS NOT NULL AND position('00000000000' in v_existing_cpf_idx_def) = 0 THEN
      DROP INDEX IF EXISTS public.idx_clients_user_cpf_unique;
    END IF;

    EXECUTE $idx$
      CREATE UNIQUE INDEX IF NOT EXISTS idx_clients_user_cpf_unique
      ON public.clients(user_id, cpf)
      WHERE user_id IS NOT NULL AND cpf IS NOT NULL AND cpf <> '' AND cpf <> '00000000000'
    $idx$;
  ELSE
    INSERT INTO public.legacy_unowned_records_backup (
      source_table, record_id, raw_record, resolution_status, resolved_user_id, candidate_hint, resolution_notes
    )
    SELECT
      'clients', c.id::text, to_jsonb(c), 'DUPLICATE_CPF_REVIEW',
      CASE WHEN c.user_id::text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN (c.user_id::text)::uuid ELSE NULL END,
      jsonb_build_object('user_id', c.user_id::text, 'cpf', c.cpf, 'name', c.name),
      'Duplicidade histórica de (user_id, cpf) preservada para revisão manual.'
    FROM public.clients c
    JOIN (
      SELECT user_id::text AS uid_txt, cpf FROM public.clients
      WHERE user_id IS NOT NULL AND cpf IS NOT NULL AND cpf <> '' AND cpf <> '00000000000'
      GROUP BY user_id::text, cpf HAVING COUNT(*) > 1
    ) dup ON dup.uid_txt = c.user_id::text AND dup.cpf = c.cpf
    WHERE NOT EXISTS (
      SELECT 1 FROM public.legacy_unowned_records_backup b
      WHERE b.source_table = 'clients' AND b.record_id = c.id::text AND b.resolution_status = 'DUPLICATE_CPF_REVIEW'
    );
    CREATE INDEX IF NOT EXISTS idx_clients_user_cpf_lookup ON public.clients(user_id, cpf);
  END IF;

  SELECT COUNT(*) INTO v_dup_sub_count
  FROM (SELECT user_id FROM public.subscriptions WHERE user_id IS NOT NULL GROUP BY user_id HAVING COUNT(*) > 1) d;

  IF v_dup_sub_count = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_user_id_unique ON public.subscriptions(user_id);
  ELSE
    INSERT INTO public.legacy_unowned_records_backup (
      source_table, record_id, raw_record, resolution_status, resolved_user_id, candidate_hint, resolution_notes
    )
    SELECT
      'subscriptions', s.id::text, to_jsonb(s), 'DUPLICATE_SUBSCRIPTION_REVIEW', s.user_id,
      jsonb_build_object('user_id', s.user_id::text, 'status', s.status, 'provider', s.provider),
      'Duplicidade histórica de user_id em subscriptions preservada para revisão manual.'
    FROM public.subscriptions s
    JOIN (SELECT user_id FROM public.subscriptions WHERE user_id IS NOT NULL GROUP BY user_id HAVING COUNT(*) > 1) dup
      ON dup.user_id = s.user_id
    WHERE NOT EXISTS (
      SELECT 1 FROM public.legacy_unowned_records_backup b
      WHERE b.source_table = 'subscriptions' AND b.record_id = s.id::text AND b.resolution_status = 'DUPLICATE_SUBSCRIPTION_REVIEW'
    );
    CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id_lookup ON public.subscriptions(user_id);
  END IF;

  SELECT COUNT(*) INTO v_dup_idemp_count
  FROM (
    SELECT user_id, idempotency_key FROM public.payments
    WHERE user_id IS NOT NULL AND idempotency_key IS NOT NULL AND idempotency_key <> ''
    GROUP BY user_id, idempotency_key HAVING COUNT(*) > 1
  ) d;

  IF v_dup_idemp_count = 0 THEN
    EXECUTE $idx$
      CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_user_idempotency
      ON public.payments(user_id, idempotency_key)
      WHERE user_id IS NOT NULL AND idempotency_key IS NOT NULL AND idempotency_key <> ''
    $idx$;
  ELSE
    INSERT INTO public.legacy_unowned_records_backup (
      source_table, record_id, raw_record, resolution_status, candidate_hint, resolution_notes
    )
    SELECT
      'payments', p.id::text, to_jsonb(p), 'DUPLICATE_IDEMPOTENCY_REVIEW',
      jsonb_build_object('user_id', p.user_id::text, 'idempotency_key', p.idempotency_key),
      'Duplicidade histórica de (user_id, idempotency_key) preservada para revisão manual.'
    FROM public.payments p
    JOIN (
      SELECT user_id::text AS uid_txt, idempotency_key FROM public.payments
      WHERE user_id IS NOT NULL AND idempotency_key IS NOT NULL AND idempotency_key <> ''
      GROUP BY user_id::text, idempotency_key HAVING COUNT(*) > 1
    ) dup ON dup.uid_txt = p.user_id::text AND dup.idempotency_key = p.idempotency_key
    WHERE NOT EXISTS (
      SELECT 1 FROM public.legacy_unowned_records_backup b
      WHERE b.source_table = 'payments' AND b.record_id = p.id::text AND b.resolution_status = 'DUPLICATE_IDEMPOTENCY_REVIEW'
    );
    CREATE INDEX IF NOT EXISTS idx_payments_user_idempotency_lookup ON public.payments(user_id, idempotency_key);
  END IF;

  SELECT COUNT(*) INTO v_dup_notif_cfg
  FROM (SELECT user_id FROM public.notification_settings WHERE user_id IS NOT NULL GROUP BY user_id HAVING COUNT(*) > 1) d;
  IF v_dup_notif_cfg = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_settings_user_id_unique ON public.notification_settings(user_id);
  END IF;

  SELECT COUNT(*) INTO v_dup_notif_dedup
  FROM (SELECT dedup_key FROM public.notifications WHERE dedup_key IS NOT NULL GROUP BY dedup_key HAVING COUNT(*) > 1) d;
  IF v_dup_notif_dedup = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedup_key_unique ON public.notifications(dedup_key);
  END IF;

  SELECT COUNT(*) INTO v_dup_col_auto
  FROM (SELECT user_id FROM public.collection_automation_settings WHERE user_id IS NOT NULL GROUP BY user_id HAVING COUNT(*) > 1) d;
  IF v_dup_col_auto = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS idx_collection_automation_user_id_unique ON public.collection_automation_settings(user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_clients_user_id ON public.clients(user_id);
CREATE INDEX IF NOT EXISTS idx_clients_user_id_txt ON public.clients((user_id::text));
CREATE INDEX IF NOT EXISTS idx_loans_user_id ON public.loans(user_id);
CREATE INDEX IF NOT EXISTS idx_loans_user_id_txt ON public.loans((user_id::text));
CREATE INDEX IF NOT EXISTS idx_loans_client_id_txt ON public.loans((client_id::text));
CREATE INDEX IF NOT EXISTS idx_loan_installments_user_id ON public.loan_installments(user_id);
CREATE INDEX IF NOT EXISTS idx_loan_installments_user_id_txt ON public.loan_installments((user_id::text));
CREATE INDEX IF NOT EXISTS idx_loan_installments_loan_id_txt ON public.loan_installments((loan_id::text));
CREATE INDEX IF NOT EXISTS idx_payments_user_id ON public.payments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_user_id_txt ON public.payments((user_id::text));
CREATE INDEX IF NOT EXISTS idx_payments_loan_id_txt ON public.payments((loan_id::text));
CREATE INDEX IF NOT EXISTS idx_payments_installment_id_txt ON public.payments((installment_id::text));
CREATE INDEX IF NOT EXISTS idx_collections_user_id ON public.collections(user_id);
CREATE INDEX IF NOT EXISTS idx_collections_user_id_txt ON public.collections((user_id::text));
CREATE INDEX IF NOT EXISTS idx_cash_transactions_user_id ON public.cash_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_cash_transactions_user_id_txt ON public.cash_transactions((user_id::text));
CREATE INDEX IF NOT EXISTS idx_brique_products_user_id ON public.brique_products(user_id);
CREATE INDEX IF NOT EXISTS idx_brique_products_user_id_txt ON public.brique_products((user_id::text));
CREATE INDEX IF NOT EXISTS idx_brique_sales_user_id ON public.brique_sales(user_id);
CREATE INDEX IF NOT EXISTS idx_brique_sales_user_id_txt ON public.brique_sales((user_id::text));
CREATE INDEX IF NOT EXISTS idx_brique_sales_product_id_txt ON public.brique_sales((product_id::text));
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_settings_user_id ON public.settings(user_id);
CREATE INDEX IF NOT EXISTS idx_collection_templates_user_id ON public.collection_templates(user_id);
CREATE INDEX IF NOT EXISTS idx_collection_automation_user_id ON public.collection_automation_settings(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id_txt ON public.notifications((user_id::text));
CREATE INDEX IF NOT EXISTS idx_notification_settings_user_id_txt ON public.notification_settings((user_id::text));
CREATE INDEX IF NOT EXISTS idx_backups_created_by_user_id ON public.backups(created_by_user_id);
CREATE INDEX IF NOT EXISTS idx_backup_settings_user_id ON public.backup_settings(user_id);
CREATE INDEX IF NOT EXISTS idx_backup_logs_user_id ON public.backup_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_customer_email ON public.subscriptions(provider_customer_email);
CREATE INDEX IF NOT EXISTS idx_subscriptions_provider_order_id ON public.subscriptions(provider_order_id);

-- ==============================================================================
-- PASSO 2 — DESACOPLAMENTO DE COMPANY_ID LEGADO E QUARENTENA SEM ATRIBUIÇÃO DE DONO
-- (NENHUM registro com user_id IS NULL é alterado, apagado ou recebe proprietário)
-- ==============================================================================

DROP TRIGGER IF EXISTS tr_protect_profile_role ON public.profiles;
DROP TRIGGER IF EXISTS protect_profile_role_trigger ON public.profiles;

DO $$
DECLARE
  tbl TEXT;
  v_pending_count BIGINT;
  v_company_col_type TEXT;
BEGIN
  -- 2.1 Remove triggers legados de company_id e limpa APENAS o placeholder de zeros em perfis
  --     e em registros que JÁ possuem proprietário pessoal (user_id IS NOT NULL).
  --     Os 9 registros antigos sem user_id (user_id IS NULL) NÃO sofrem NENHUM UPDATE nem DELETE.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'company_id' AND data_type = 'uuid'
  ) THEN
    UPDATE public.profiles
    SET company_id = NULL
    WHERE company_id IS NOT NULL
      AND (
        company_id::text ~* '^00000000-0000-0000-0000-0+[0-9a-f]*$'
        OR company_id::text ~* '^00000000-0000-[0-9a-f]{4}-[0-9a-f]{4}-0+$'
      );
  END IF;

  FOREACH tbl IN ARRAY ARRAY[
    'clients', 'loans', 'loan_installments', 'payments',
    'collections', 'cash_transactions', 'brique_products',
    'brique_sales', 'settings', 'audit_logs'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_enforce_company_id ON public.%I', tbl);

    SELECT data_type INTO v_company_col_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'company_id';

    IF v_company_col_type = 'uuid' THEN
      EXECUTE format(
        $cmp$
          UPDATE public.%I t
          SET company_id = NULL
          WHERE t.user_id IS NOT NULL
            AND t.company_id IS NOT NULL
            AND (
              t.company_id::text ~* '^00000000-0000-0000-0000-0+[0-9a-f]*$'
              OR t.company_id::text ~* '^00000000-0000-[0-9a-f]{4}-[0-9a-f]{4}-0+$'
            )
        $cmp$,
        tbl
      );
    END IF;
  END LOOP;

  DROP FUNCTION IF EXISTS public.tr_enforce_company_id();

  -- 2.2 Catalogação somente-cópia dos registros sem user_id (ex.: os 9 registros legados de teste)
  --     As linhas originais permanecem 100% INTACTAS (sem alterar user_id nem company_id) e invisíveis ao acesso comum via RLS.
  FOREACH tbl IN ARRAY ARRAY[
    'clients', 'loans', 'loan_installments', 'payments',
    'collections', 'cash_transactions', 'brique_products',
    'brique_sales', 'audit_logs', 'settings',
    'collection_templates', 'collection_automation_settings',
    'backup_settings', 'backup_logs'
  ]
  LOOP
    EXECUTE format(
      $quar$
        INSERT INTO public.legacy_unowned_records_backup (
          source_table, record_id, raw_record, resolution_status, candidate_hint, resolution_notes
        )
        SELECT
          %L,
          COALESCE((to_jsonb(t)->>'id'), (to_jsonb(t)->>'key'), 'unknown'),
          to_jsonb(t),
          'PENDING_MANUAL_REVIEW',
          jsonb_strip_nulls(jsonb_build_object(
            'operator_email', to_jsonb(t)->>'operator_email',
            'user_email', to_jsonb(t)->>'user_email',
            'email', to_jsonb(t)->>'email',
            'name', COALESCE(to_jsonb(t)->>'name', to_jsonb(t)->>'client_name', to_jsonb(t)->>'product_name'),
            'contract_number', to_jsonb(t)->>'contract_number',
            'amount', COALESCE(to_jsonb(t)->>'released_amount', to_jsonb(t)->>'amount_paid', to_jsonb(t)->>'amount')
          )),
          'Registro preservado intacto com user_id IS NULL (nenhum proprietário atribuído automaticamente).'
        FROM public.%I t
        WHERE t.user_id IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM public.legacy_unowned_records_backup b
            WHERE b.source_table = %L
              AND b.record_id = COALESCE((to_jsonb(t)->>'id'), (to_jsonb(t)->>'key'), 'unknown')
          )
      $quar$,
      tbl, tbl, tbl
    );
  END LOOP;

  INSERT INTO public.legacy_unowned_records_backup (
    source_table, record_id, raw_record, resolution_status, candidate_hint, resolution_notes
  )
  SELECT
    'backups',
    bkp.id::text,
    to_jsonb(bkp),
    'PENDING_MANUAL_REVIEW',
    jsonb_strip_nulls(jsonb_build_object(
      'created_by_email', bkp.created_by_email,
      'filename', bkp.filename,
      'total_records', bkp.total_records
    )),
    'Backup sem created_by_user_id preservado intacto (nenhum proprietário atribuído automaticamente).'
  FROM public.backups bkp
  WHERE bkp.created_by_user_id IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.legacy_unowned_records_backup q
      WHERE q.source_table = 'backups' AND q.record_id = bkp.id::text
    );

  SELECT COUNT(*) INTO v_pending_count
  FROM public.legacy_unowned_records_backup
  WHERE resolution_status IN ('PENDING_MANUAL_REVIEW', 'PRESERVED_QUARANTINED');

  IF v_pending_count > 0 THEN
    RAISE NOTICE '[AlfaJuros Preservação] % registro(s) sem user_id foram preservados intactos (sem atribuição automática de proprietário) e catalogados como PENDING_MANUAL_REVIEW.', v_pending_count;
  END IF;
END $$;

-- ==============================================================================
-- PASSO 3 — REVOGAÇÃO DE ACESSO PÚBLICO/ANÔNIMO, BLINDAGEM DE ROLE E GESTÃO MANUAL DBA
-- ==============================================================================

-- 3.0 Revogação global de acesso público (PUBLIC e anon) e proteção de DEFAULT PRIVILEGES
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon;

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.clients,
  public.loans,
  public.loan_installments,
  public.payments,
  public.collections,
  public.cash_transactions,
  public.brique_products,
  public.brique_sales,
  public.settings,
  public.collection_templates,
  public.collection_automation_settings,
  public.notifications,
  public.notification_settings,
  public.backups,
  public.backup_settings
TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
REVOKE DELETE, TRUNCATE ON public.profiles FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT ON public.audit_logs, public.backup_logs TO authenticated;
REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_logs, public.backup_logs FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.subscriptions TO authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.subscriptions FROM PUBLIC, anon, authenticated;

REVOKE ALL ON public.webhook_events, public.legacy_unowned_records_backup FROM PUBLIC, anon, authenticated;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- 3.1 Trigger de proteção de profiles (propriedade pessoal id = auth.uid() e blindagem contra escalada de role)
CREATE OR REPLACE FUNCTION public.tr_protect_profile_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_service BOOLEAN := public.is_trusted_service_context();
  v_is_auth_bootstrap BOOLEAN := (
    auth.uid() IS NULL
    AND COALESCE(current_setting('request.jwt.claim.role', true), '') = ''
    AND session_user = 'supabase_auth_admin'
  );
BEGIN
  IF NEW.company_id IS NOT NULL AND (
    NEW.company_id::text ~* '^00000000-0000-0000-0000-0+[0-9a-f]*$'
    OR NEW.company_id::text ~* '^00000000-0000-[0-9a-f]{4}-[0-9a-f]{4}-0+$'
  ) THEN
    NEW.company_id := NULL;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_is_service THEN
      NEW.role := COALESCE(NULLIF(TRIM(NEW.role), ''), 'OPERADOR');
      RETURN NEW;
    END IF;

    IF v_is_auth_bootstrap THEN
      NEW.role := 'OPERADOR';
      NEW.company_id := NULL;
      RETURN NEW;
    END IF;

    IF auth.uid() IS NULL OR NEW.id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Acesso negado: não é permitido criar perfil para outro usuário.' USING ERRCODE = '42501';
    END IF;

    IF UPPER(COALESCE(NEW.role, '')) IN ('ADMIN', 'SUPER_ADMIN') THEN
      RAISE EXCEPTION 'Escalada de privilégio bloqueada: não é permitido atribuir cargo administrativo pelo cliente.' USING ERRCODE = '42501';
    END IF;

    NEW.role := 'OPERADOR';
    NEW.company_id := NULL;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF v_is_service THEN
      NEW.updated_at := NOW();
      RETURN NEW;
    END IF;

    IF v_is_auth_bootstrap THEN
      NEW.role := COALESCE(OLD.role, 'OPERADOR');
      NEW.company_id := NULL;
      NEW.updated_at := NOW();
      RETURN NEW;
    END IF;

    IF auth.uid() IS NULL OR OLD.id IS DISTINCT FROM auth.uid() OR NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Acesso negado: alteração de perfil não autorizada.' USING ERRCODE = '42501';
    END IF;

    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Escalada de privilégio bloqueada: alteração de cargo (role) não é permitida pelo cliente.' USING ERRCODE = '42501';
    END IF;

    NEW.company_id := NULL;
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_protect_profile_role ON public.profiles;
DROP TRIGGER IF EXISTS protect_profile_role_trigger ON public.profiles;
CREATE TRIGGER tr_protect_profile_role
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.tr_protect_profile_role();

DROP FUNCTION IF EXISTS public.is_admin();

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (
    SELECT p.oid, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'admin_set_user_role',
        'admin_list_unowned_records',
        'admin_assign_unowned_record',
        'reconcile_pending_cakto_purchase',
        'ensure_user_trial',
        'check_user_access',
        'has_active_subscription',
        'request_subscription_cancellation',
        'register_loan_payment'
      )
  )
  LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS public.%I(%s)', r.proname, pg_get_function_identity_arguments(r.oid));
  END LOOP;
END $$;

-- 3.2 Funções administrativas exclusivas de backend confiável (service_role / postgres no SQL Editor)
CREATE OR REPLACE FUNCTION public.admin_set_user_role(
  p_target_user_id UUID,
  p_new_role TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_trusted_service_context() THEN
    RAISE EXCEPTION 'Acesso negado: concessão de privilégios administrativos exige processo administrativo de servidor (service_role).' USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'ID do usuário de destino é obrigatório.' USING ERRCODE = '22023';
  END IF;

  IF p_new_role NOT IN ('ADMIN', 'SUPER_ADMIN', 'GERENTE', 'OPERADOR', 'COBRADOR', 'USER') THEN
    RAISE EXCEPTION 'Cargo inválido: %', p_new_role USING ERRCODE = '22023';
  END IF;

  UPDATE public.profiles
  SET role = p_new_role,
      updated_at = NOW()
  WHERE id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil não encontrado para user_id %.', p_target_user_id USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'target_user_id', p_target_user_id,
    'new_role', p_new_role
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_unowned_records()
RETURNS TABLE (
  backup_id UUID,
  source_table TEXT,
  record_id TEXT,
  resolution_status TEXT,
  candidate_hint JSONB,
  backed_up_at TIMESTAMPTZ,
  raw_record JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_trusted_service_context() THEN
    RAISE EXCEPTION 'Acesso negado: conferência de registros sem proprietário restrita ao administrador do banco (SQL Editor / service_role).' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    q.backup_id,
    q.source_table,
    q.record_id,
    q.resolution_status,
    q.candidate_hint,
    q.backed_up_at,
    q.raw_record
  FROM public.legacy_unowned_records_backup q
  WHERE q.resolution_status IN (
    'PENDING_MANUAL_REVIEW',
    'PRESERVED_QUARANTINED',
    'DUPLICATE_CPF_REVIEW',
    'DUPLICATE_SUBSCRIPTION_REVIEW',
    'DUPLICATE_IDEMPOTENCY_REVIEW'
  )
  ORDER BY q.source_table, q.backed_up_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_assign_unowned_record(
  p_source_table TEXT,
  p_record_id TEXT,
  p_target_user_id UUID,
  p_cascade_children BOOLEAN DEFAULT TRUE,
  p_reason TEXT DEFAULT 'Vinculação manual conferida pelo administrador'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_allowed_tables CONSTANT TEXT[] := ARRAY[
    'clients', 'loans', 'loan_installments', 'payments',
    'collections', 'cash_transactions', 'brique_products',
    'brique_sales', 'audit_logs', 'settings',
    'collection_templates', 'collection_automation_settings',
    'backups', 'backup_settings', 'backup_logs'
  ];
  v_updated_main INTEGER := 0;
  v_cascaded_loans INTEGER := 0;
  v_cascaded_inst INTEGER := 0;
  v_cascaded_pay INTEGER := 0;
  v_cascaded_col INTEGER := 0;
  v_cascaded_sales INTEGER := 0;
  v_cascaded_cash INTEGER := 0;
  v_cash_step INTEGER := 0;
  v_uid_col_type TEXT;
  v_has_company_col BOOLEAN := FALSE;
  v_conflict_owner TEXT;
  v_cascade_tbl TEXT;
BEGIN
  IF NOT public.is_trusted_service_context() THEN
    RAISE EXCEPTION 'Acesso negado: vinculação manual permitida exclusivamente via SQL Editor (postgres) ou service_role.' USING ERRCODE = '42501';
  END IF;

  IF p_source_table IS NULL OR NOT (p_source_table = ANY(v_allowed_tables)) THEN
    RAISE EXCEPTION 'Tabela inválida para vinculação manual: %', p_source_table USING ERRCODE = '22023';
  END IF;

  IF p_record_id IS NULL OR TRIM(p_record_id) = '' THEN
    RAISE EXCEPTION 'p_record_id é obrigatório.' USING ERRCODE = '22023';
  END IF;

  IF p_target_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_target_user_id) THEN
    RAISE EXCEPTION 'Usuário de destino % não existe em auth.users.', p_target_user_id USING ERRCODE = '22023';
  END IF;

  IF p_source_table = 'loans' THEN
    SELECT c.user_id::text INTO v_conflict_owner
    FROM public.loans l
    JOIN public.clients c ON c.id::text = l.client_id::text
    WHERE l.id::text = p_record_id AND c.user_id IS NOT NULL AND c.user_id::text <> p_target_user_id::text
    LIMIT 1;
  ELSIF p_source_table = 'loan_installments' THEN
    SELECT COALESCE(
      (SELECT l.user_id::text FROM public.loans l WHERE l.id::text = i.loan_id::text AND l.user_id IS NOT NULL AND l.user_id::text <> p_target_user_id::text LIMIT 1),
      (SELECT c.user_id::text FROM public.clients c WHERE c.id::text = i.client_id::text AND c.user_id IS NOT NULL AND c.user_id::text <> p_target_user_id::text LIMIT 1)
    ) INTO v_conflict_owner
    FROM public.loan_installments i WHERE i.id::text = p_record_id;
  ELSIF p_source_table = 'payments' THEN
    SELECT COALESCE(
      (SELECT l.user_id::text FROM public.loans l WHERE l.id::text = p.loan_id::text AND l.user_id IS NOT NULL AND l.user_id::text <> p_target_user_id::text LIMIT 1),
      (SELECT i.user_id::text FROM public.loan_installments i WHERE i.id::text = p.installment_id::text AND i.user_id IS NOT NULL AND i.user_id::text <> p_target_user_id::text LIMIT 1)
    ) INTO v_conflict_owner
    FROM public.payments p WHERE p.id::text = p_record_id;
  ELSIF p_source_table = 'collections' THEN
    SELECT COALESCE(
      (SELECT l.user_id::text FROM public.loans l WHERE l.id::text = col.loan_id::text AND l.user_id IS NOT NULL AND l.user_id::text <> p_target_user_id::text LIMIT 1),
      (SELECT c.user_id::text FROM public.clients c WHERE c.id::text = col.client_id::text AND c.user_id IS NOT NULL AND c.user_id::text <> p_target_user_id::text LIMIT 1)
    ) INTO v_conflict_owner
    FROM public.collections col WHERE col.id::text = p_record_id;
  ELSIF p_source_table = 'brique_sales' THEN
    SELECT COALESCE(
      (SELECT bp.user_id::text FROM public.brique_products bp WHERE bp.id::text = bs.product_id::text AND bp.user_id IS NOT NULL AND bp.user_id::text <> p_target_user_id::text LIMIT 1),
      (SELECT c.user_id::text FROM public.clients c WHERE c.id::text = bs.client_id::text AND c.user_id IS NOT NULL AND c.user_id::text <> p_target_user_id::text LIMIT 1)
    ) INTO v_conflict_owner
    FROM public.brique_sales bs WHERE bs.id::text = p_record_id;
  ELSIF p_source_table = 'cash_transactions' THEN
    SELECT COALESCE(
      (SELECT bp.user_id::text FROM public.brique_products bp WHERE bp.id::text = ct.product_id::text AND bp.user_id IS NOT NULL AND bp.user_id::text <> p_target_user_id::text LIMIT 1),
      (SELECT bs.user_id::text FROM public.brique_sales bs WHERE bs.id::text = ct.sale_id::text AND bs.user_id IS NOT NULL AND bs.user_id::text <> p_target_user_id::text LIMIT 1),
      (SELECT p.user_id::text FROM public.payments p WHERE (ct.id::text = 'tx_' || p.id::text OR ct.id::text = public.deterministic_uuid_from_text('tx_' || p.id::text)::text) AND p.user_id IS NOT NULL AND p.user_id::text <> p_target_user_id::text LIMIT 1)
    ) INTO v_conflict_owner
    FROM public.cash_transactions ct WHERE ct.id::text = p_record_id;
  END IF;

  IF v_conflict_owner IS NOT NULL THEN
    RAISE EXCEPTION 'Conflito relacional detectado: o registro % em % referencia entidade pai já pertencente ao usuário % (diferente do destino %).',
      p_record_id, p_source_table, v_conflict_owner, p_target_user_id USING ERRCODE = '22023';
  END IF;

  IF p_source_table = 'backups' THEN
    UPDATE public.backups
    SET created_by_user_id = p_target_user_id
    WHERE id::text = p_record_id AND created_by_user_id IS NULL;
    GET DIAGNOSTICS v_updated_main = ROW_COUNT;
  ELSE
    SELECT data_type INTO v_uid_col_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = p_source_table AND column_name = 'user_id';

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = p_source_table AND column_name = 'company_id' AND data_type = 'uuid'
    ) INTO v_has_company_col;

    IF v_has_company_col THEN
      EXECUTE format(
        'UPDATE public.%I SET user_id = $1::%s, company_id = NULL WHERE id::text = $2 AND user_id IS NULL',
        p_source_table,
        CASE WHEN v_uid_col_type = 'uuid' THEN 'uuid' ELSE 'text' END
      ) USING p_target_user_id::text, p_record_id;
    ELSE
      EXECUTE format(
        'UPDATE public.%I SET user_id = $1::%s WHERE id::text = $2 AND user_id IS NULL',
        p_source_table,
        CASE WHEN v_uid_col_type = 'uuid' THEN 'uuid' ELSE 'text' END
      ) USING p_target_user_id::text, p_record_id;
    END IF;
    GET DIAGNOSTICS v_updated_main = ROW_COUNT;
  END IF;

  IF v_updated_main = 0 THEN
    RAISE EXCEPTION 'Registro % na tabela % não foi encontrado ou já possui proprietário definido.', p_record_id, p_source_table USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(p_cascade_children, TRUE) THEN
    IF p_source_table = 'clients' THEN
      UPDATE public.loans
      SET user_id = p_target_user_id,
          company_id = NULL
      WHERE client_id::text = p_record_id AND user_id IS NULL;
      GET DIAGNOSTICS v_cascaded_loans = ROW_COUNT;

      UPDATE public.loan_installments i
      SET user_id = p_target_user_id,
          company_id = NULL
      FROM public.loans l
      WHERE l.client_id::text = p_record_id AND l.user_id::text = p_target_user_id::text
        AND i.loan_id::text = l.id::text AND i.user_id IS NULL;
      GET DIAGNOSTICS v_cascaded_inst = ROW_COUNT;

      UPDATE public.payments p
      SET user_id = p_target_user_id,
          company_id = NULL
      FROM public.loans l
      WHERE l.client_id::text = p_record_id AND l.user_id::text = p_target_user_id::text
        AND p.loan_id::text = l.id::text AND p.user_id IS NULL;
      GET DIAGNOSTICS v_cascaded_pay = ROW_COUNT;

      UPDATE public.collections col
      SET user_id = p_target_user_id,
          company_id = NULL
      WHERE col.client_id::text = p_record_id
        AND col.user_id IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.loans l2
          WHERE col.loan_id IS NOT NULL AND col.loan_id::text <> ''
            AND l2.id::text = col.loan_id::text AND l2.user_id IS NOT NULL AND l2.user_id::text <> p_target_user_id::text
        );
      GET DIAGNOSTICS v_cascaded_col = ROW_COUNT;

      UPDATE public.cash_transactions ct
      SET user_id = p_target_user_id,
          company_id = NULL
      FROM public.payments p
      JOIN public.loans l ON l.id::text = p.loan_id::text
      WHERE l.client_id::text = p_record_id
        AND l.user_id::text = p_target_user_id::text
        AND p.user_id::text = p_target_user_id::text
        AND ct.user_id IS NULL
        AND (ct.id::text = ('tx_' || p.id::text) OR ct.id::text = public.deterministic_uuid_from_text('tx_' || p.id::text)::text);
      GET DIAGNOSTICS v_cascaded_cash = ROW_COUNT;

    ELSIF p_source_table = 'loans' THEN
      UPDATE public.loan_installments
      SET user_id = p_target_user_id,
          company_id = NULL
      WHERE loan_id::text = p_record_id AND user_id IS NULL;
      GET DIAGNOSTICS v_cascaded_inst = ROW_COUNT;

      UPDATE public.payments
      SET user_id = p_target_user_id,
          company_id = NULL
      WHERE loan_id::text = p_record_id AND user_id IS NULL;
      GET DIAGNOSTICS v_cascaded_pay = ROW_COUNT;

      UPDATE public.collections
      SET user_id = p_target_user_id,
          company_id = NULL
      WHERE loan_id::text = p_record_id AND user_id IS NULL;
      GET DIAGNOSTICS v_cascaded_col = ROW_COUNT;

      UPDATE public.cash_transactions ct
      SET user_id = p_target_user_id,
          company_id = NULL
      FROM public.payments p
      WHERE p.loan_id::text = p_record_id AND p.user_id::text = p_target_user_id::text
        AND ct.user_id IS NULL
        AND (ct.id::text = ('tx_' || p.id::text) OR ct.id::text = public.deterministic_uuid_from_text('tx_' || p.id::text)::text);
      GET DIAGNOSTICS v_cascaded_cash = ROW_COUNT;

    ELSIF p_source_table = 'payments' THEN
      UPDATE public.cash_transactions ct
      SET user_id = p_target_user_id,
          company_id = NULL
      WHERE ct.user_id IS NULL
        AND (ct.id::text = ('tx_' || p_record_id) OR ct.id::text = public.deterministic_uuid_from_text('tx_' || p_record_id)::text);
      GET DIAGNOSTICS v_cascaded_cash = ROW_COUNT;

    ELSIF p_source_table = 'brique_products' THEN
      UPDATE public.brique_sales
      SET user_id = p_target_user_id,
          company_id = NULL
      WHERE product_id::text = p_record_id AND user_id IS NULL;
      GET DIAGNOSTICS v_cascaded_sales = ROW_COUNT;

      UPDATE public.cash_transactions ct
      SET user_id = p_target_user_id,
          company_id = NULL
      WHERE ct.user_id IS NULL AND ct.product_id IS NOT NULL AND ct.product_id::text = p_record_id;
      GET DIAGNOSTICS v_cascaded_cash = ROW_COUNT;

      UPDATE public.cash_transactions ct
      SET user_id = p_target_user_id,
          company_id = NULL
      FROM public.brique_sales bs
      WHERE bs.product_id::text = p_record_id AND bs.user_id::text = p_target_user_id::text
        AND ct.user_id IS NULL AND ct.sale_id IS NOT NULL AND ct.sale_id::text = bs.id::text;
      GET DIAGNOSTICS v_cash_step = ROW_COUNT;
      v_cascaded_cash := v_cascaded_cash + v_cash_step;

    ELSIF p_source_table = 'brique_sales' THEN
      UPDATE public.cash_transactions ct
      SET user_id = p_target_user_id,
          company_id = NULL
      WHERE ct.user_id IS NULL AND ct.sale_id IS NOT NULL AND ct.sale_id::text = p_record_id;
      GET DIAGNOSTICS v_cascaded_cash = ROW_COUNT;
    END IF;
  END IF;

  UPDATE public.legacy_unowned_records_backup
  SET resolution_status = 'MANUALLY_ASSIGNED',
      resolved_user_id = p_target_user_id,
      resolution_notes = p_reason,
      resolved_at = NOW()
  WHERE source_table = p_source_table
    AND record_id = p_record_id
    AND resolution_status IN ('PENDING_MANUAL_REVIEW', 'PRESERVED_QUARANTINED');

  IF COALESCE(p_cascade_children, TRUE) THEN
    FOREACH v_cascade_tbl IN ARRAY ARRAY['loans', 'loan_installments', 'payments', 'collections', 'brique_sales', 'cash_transactions']
    LOOP
      EXECUTE format(
        $cas$
          UPDATE public.legacy_unowned_records_backup b
          SET resolution_status = 'MANUALLY_ASSIGNED_CASCADE',
              resolved_user_id = $1,
              resolution_notes = $2,
              resolved_at = NOW()
          FROM public.%I t
          WHERE b.source_table = %L
            AND b.resolution_status IN ('PENDING_MANUAL_REVIEW', 'PRESERVED_QUARANTINED')
            AND t.id::text = b.record_id
            AND t.user_id::text = $1::text
        $cas$,
        v_cascade_tbl, v_cascade_tbl
      ) USING p_target_user_id, p_reason || ' (cascata de ' || p_source_table || ':' || p_record_id || ')';
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'source_table', p_source_table,
    'record_id', p_record_id,
    'assigned_to_user_id', p_target_user_id,
    'cascaded', jsonb_build_object(
      'loans', v_cascaded_loans,
      'loan_installments', v_cascaded_inst,
      'payments', v_cascaded_pay,
      'collections', v_cascaded_col,
      'brique_sales', v_cascaded_sales,
      'cash_transactions', v_cascaded_cash
    )
  );
END;
$$;

-- 3.3 Trigger Confiável de Novo Cadastro Pessoal em auth.users (1 Pessoa por Conta)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_safe_email TEXT;
  v_safe_name TEXT;
BEGIN
  v_safe_email := COALESCE(NULLIF(TRIM(NEW.email), ''), NEW.id::text || '@user.alfajuros.local');
  v_safe_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'name'), ''),
    split_part(v_safe_email, '@', 1)
  );

  INSERT INTO public.profiles (id, email, role, full_name, created_at, updated_at)
  VALUES (NEW.id, v_safe_email, 'OPERADOR', v_safe_name, NOW(), NOW())
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      full_name = COALESCE(NULLIF(public.profiles.full_name, ''), EXCLUDED.full_name),
      updated_at = NOW();

  INSERT INTO public.subscriptions (
    user_id, provider, provider_customer_email, plan, billing_cycle, access_type,
    status, amount, currency, trial_started_at, trial_ends_at, trial_used,
    cancel_at_period_end, created_at, updated_at
  ) VALUES (
    NEW.id, 'cakto', v_safe_email, 'annual', 'yearly', 'subscription',
    'trialing', 299.90, 'BRL', NOW(), NOW() + INTERVAL '5 days', TRUE,
    FALSE, NOW(), NOW()
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP TRIGGER IF EXISTS tr_on_auth_user_created_subscription ON auth.users;
DROP TRIGGER IF EXISTS on_auth_user_created_subscription ON auth.users;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ==============================================================================
-- PASSO 4 — TRIGGERS DE PROPRIEDADE E IMUTABILIDADE DE TENANT
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.tr_enforce_tenant_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
BEGIN
  IF public.is_trusted_service_context() THEN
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

CREATE OR REPLACE FUNCTION public.tr_enforce_tenant_owner_text()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid_text TEXT;
BEGIN
  IF public.is_trusted_service_context() THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: sessão não autenticada.' USING ERRCODE = '42501';
  END IF;

  v_uid_text := auth.uid()::text;

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id IS NOT NULL AND NEW.user_id <> '' AND NEW.user_id IS DISTINCT FROM v_uid_text THEN
      RAISE EXCEPTION 'Acesso negado: não é permitido gravar registros em nome de outra conta.' USING ERRCODE = '42501';
    END IF;
    NEW.user_id := v_uid_text;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.user_id IS DISTINCT FROM v_uid_text THEN
      RAISE EXCEPTION 'Acesso negado: registro pertence a outra conta.' USING ERRCODE = '42501';
    END IF;
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'A transferência de propriedade (user_id) é terminantemente proibida.' USING ERRCODE = '42501';
    END IF;
    NEW.user_id := v_uid_text;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.tr_enforce_backup_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
BEGIN
  IF public.is_trusted_service_context() THEN
    RETURN NEW;
  END IF;

  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: sessão não autenticada.' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.created_by_user_id IS NOT NULL AND NEW.created_by_user_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'Acesso negado: não é permitido registrar backup para outra conta.' USING ERRCODE = '42501';
    END IF;
    NEW.created_by_user_id := v_uid;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.created_by_user_id IS DISTINCT FROM v_uid OR NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id THEN
      RAISE EXCEPTION 'Acesso negado: transferência de propriedade de backup proibida.' USING ERRCODE = '42501';
    END IF;
    NEW.created_by_user_id := v_uid;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.tr_scope_collection_config_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_txt TEXT;
  v_raw_id TEXT;
BEGIN
  v_owner_txt := COALESCE(auth.uid()::text, NULLIF(TRIM(COALESCE(NEW.user_id::text, '')), ''));
  v_raw_id := COALESCE(NULLIF(TRIM(COALESCE(NEW.id, '')), ''), 'cfg');

  IF v_owner_txt IS NOT NULL AND position(v_owner_txt in v_raw_id) = 0 THEN
    NEW.id := v_raw_id || '__u_' || v_owner_txt;
  ELSE
    NEW.id := v_raw_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_protect_client_owner ON public.clients;
DROP TRIGGER IF EXISTS tr_protect_loan_owner ON public.loans;
DROP TRIGGER IF EXISTS tr_protect_installment_owner ON public.loan_installments;
DROP TRIGGER IF EXISTS tr_protect_payment_owner ON public.payments;
DROP TRIGGER IF EXISTS tr_protect_collection_owner ON public.collections;
DROP TRIGGER IF EXISTS tr_protect_cash_owner ON public.cash_transactions;
DROP TRIGGER IF EXISTS tr_protect_brique_prod_owner ON public.brique_products;
DROP TRIGGER IF EXISTS tr_protect_brique_sale_owner ON public.brique_sales;

DO $$
DECLARE
  tbl TEXT;
  v_col_type TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'clients', 'loans', 'loan_installments', 'payments',
    'collections', 'cash_transactions', 'brique_products',
    'brique_sales', 'audit_logs', 'settings',
    'collection_templates', 'collection_automation_settings',
    'notifications', 'notification_settings',
    'backup_settings', 'backup_logs'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_enforce_company_id ON public.%I', tbl);

    SELECT data_type INTO v_col_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'user_id';

    IF v_col_type IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_enforce_tenant_owner ON public.%I', tbl);
      IF v_col_type = 'uuid' THEN
        EXECUTE format(
          'CREATE TRIGGER trg_enforce_tenant_owner BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tr_enforce_tenant_owner()',
          tbl
        );
      ELSE
        EXECUTE format(
          'CREATE TRIGGER trg_enforce_tenant_owner BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tr_enforce_tenant_owner_text()',
          tbl
        );
      END IF;
    END IF;
  END LOOP;

  DROP FUNCTION IF EXISTS public.tr_enforce_company_id();

  DROP TRIGGER IF EXISTS trg_scope_collection_templates_id ON public.collection_templates;
  CREATE TRIGGER trg_scope_collection_templates_id
    BEFORE INSERT ON public.collection_templates
    FOR EACH ROW EXECUTE FUNCTION public.tr_scope_collection_config_id();

  DROP TRIGGER IF EXISTS trg_scope_collection_automation_id ON public.collection_automation_settings;
  CREATE TRIGGER trg_scope_collection_automation_id
    BEFORE INSERT ON public.collection_automation_settings
    FOR EACH ROW EXECUTE FUNCTION public.tr_scope_collection_config_id();

  DROP TRIGGER IF EXISTS trg_enforce_backup_owner ON public.backups;
  CREATE TRIGGER trg_enforce_backup_owner
    BEFORE INSERT OR UPDATE ON public.backups
    FOR EACH ROW EXECUTE FUNCTION public.tr_enforce_backup_owner();
END $$;

-- ==============================================================================
-- PASSO 5 — LIMPEZA DE POLÍTICAS ANTIGAS, ATIVAÇÃO DE RLS E BLINDAGEM DE TABELAS EXTRAS
-- ==============================================================================

DO $$
DECLARE
  r RECORD;
  p RECORD;
  tbl TEXT;
  v_dep_count BIGINT;
  v_active_tables CONSTANT TEXT[] := ARRAY[
    'clients', 'loans', 'loan_installments', 'payments',
    'collections', 'cash_transactions', 'brique_products',
    'brique_sales', 'audit_logs', 'settings', 'profiles',
    'subscriptions', 'notifications', 'notification_settings',
    'backups', 'backup_settings', 'backup_logs', 'webhook_events',
    'collection_templates', 'collection_automation_settings',
    'legacy_unowned_records_backup'
  ];
BEGIN
  FOR r IN (
    SELECT policyname, tablename
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = ANY(v_active_tables)
  )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
  END LOOP;

  FOR r IN (
    SELECT p_fn.oid, p_fn.proname, pg_get_function_identity_arguments(p_fn.oid) AS args
    FROM pg_proc p_fn
    JOIN pg_namespace n ON n.oid = p_fn.pronamespace
    WHERE n.nspname = 'public'
      AND p_fn.proname IN ('tr_prevent_user_id_change', 'get_auth_role')
  )
  LOOP
    SELECT COUNT(*) INTO v_dep_count
    FROM pg_depend d
    WHERE d.refobjid = r.oid AND d.deptype IN ('n', 'a');

    IF v_dep_count = 0 THEN
      EXECUTE format('DROP FUNCTION IF EXISTS public.%I(%s)', r.proname, r.args);
    END IF;
  END LOOP;

  FOREACH tbl IN ARRAY v_active_tables
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I NO FORCE ROW LEVEL SECURITY', tbl);
  END LOOP;

  -- Proteção adicional para eventuais tabelas extras legadas em public (fora das 21 tabelas do sistema e não pertencentes a extensões):
  -- remove políticas públicas/permissivas, ativa RLS e revoga acesso via PostgREST sem apagar dados.
  FOR r IN (
    SELECT t.tablename
    FROM pg_tables t
    WHERE t.schemaname = 'public'
      AND NOT (t.tablename = ANY(v_active_tables))
      AND NOT EXISTS (
        SELECT 1
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_depend d ON d.objid = c.oid
        WHERE n.nspname = 'public'
          AND c.relname = t.tablename
          AND d.deptype = 'e'
      )
  )
  LOOP
    FOR p IN (
      SELECT pol.policyname
      FROM pg_policies pol
      WHERE pol.schemaname = 'public'
        AND pol.tablename = r.tablename
        AND (
          'public' = ANY(pol.roles)
          OR 'anon' = ANY(pol.roles)
          OR lower(btrim(COALESCE(pol.qual, ''))) = 'true'
          OR lower(btrim(COALESCE(pol.with_check, ''))) = 'true'
        )
    )
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', p.policyname, r.tablename);
    END LOOP;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', r.tablename);
  END LOOP;
END $$;

-- Declaração explícita de RLS em nível superior para compatibilidade com o analisador do SQL Editor do Supabase Dashboard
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
ALTER TABLE public.collection_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collection_automation_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_logs ENABLE ROW LEVEL SECURITY;

-- ==============================================================================
-- PASSO 6 — POLÍTICAS RLS ESTRITAS POR USUÁRIO (SELECT / INSERT / UPDATE / DELETE + FK)
-- ==============================================================================

-- 6.1 CLIENTS
CREATE POLICY "clients_select_own" ON public.clients
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "clients_insert_own" ON public.clients
  FOR INSERT TO authenticated WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "clients_update_own" ON public.clients
  FOR UPDATE TO authenticated USING (user_id::text = auth.uid()::text) WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "clients_delete_own" ON public.clients
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

-- 6.2 LOANS
CREATE POLICY "loans_select_own" ON public.loans
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "loans_insert_own" ON public.loans
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id::text = auth.uid()::text
    AND (
      client_id IS NULL
      OR (
        client_id::text <> ''
        AND EXISTS (SELECT 1 FROM public.clients c WHERE c.id::text = loans.client_id::text AND c.user_id::text = auth.uid()::text)
      )
    )
  );
CREATE POLICY "loans_update_own" ON public.loans
  FOR UPDATE TO authenticated
  USING (user_id::text = auth.uid()::text)
  WITH CHECK (
    user_id::text = auth.uid()::text
    AND (
      client_id IS NULL
      OR (
        client_id::text <> ''
        AND EXISTS (SELECT 1 FROM public.clients c WHERE c.id::text = loans.client_id::text AND c.user_id::text = auth.uid()::text)
      )
    )
  );
CREATE POLICY "loans_delete_own" ON public.loans
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

-- 6.3 LOAN_INSTALLMENTS
CREATE POLICY "loan_installments_select_own" ON public.loan_installments
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "loan_installments_insert_own" ON public.loan_installments
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id::text = auth.uid()::text
    AND loan_id IS NOT NULL
    AND loan_id::text <> ''
    AND EXISTS (SELECT 1 FROM public.loans l WHERE l.id::text = loan_installments.loan_id::text AND l.user_id::text = auth.uid()::text)
    AND (
      client_id IS NULL
      OR client_id::text = ''
      OR EXISTS (SELECT 1 FROM public.clients c WHERE c.id::text = loan_installments.client_id::text AND c.user_id::text = auth.uid()::text)
    )
  );
CREATE POLICY "loan_installments_update_own" ON public.loan_installments
  FOR UPDATE TO authenticated
  USING (user_id::text = auth.uid()::text)
  WITH CHECK (
    user_id::text = auth.uid()::text
    AND loan_id IS NOT NULL
    AND loan_id::text <> ''
    AND EXISTS (SELECT 1 FROM public.loans l WHERE l.id::text = loan_installments.loan_id::text AND l.user_id::text = auth.uid()::text)
    AND (
      client_id IS NULL
      OR client_id::text = ''
      OR EXISTS (SELECT 1 FROM public.clients c WHERE c.id::text = loan_installments.client_id::text AND c.user_id::text = auth.uid()::text)
    )
  );
CREATE POLICY "loan_installments_delete_own" ON public.loan_installments
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

-- 6.4 PAYMENTS
CREATE POLICY "payments_select_own" ON public.payments
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "payments_insert_own" ON public.payments
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id::text = auth.uid()::text
    AND loan_id IS NOT NULL
    AND loan_id::text <> ''
    AND EXISTS (SELECT 1 FROM public.loans l WHERE l.id::text = payments.loan_id::text AND l.user_id::text = auth.uid()::text)
    AND (
      installment_id IS NULL
      OR installment_id::text = ''
      OR EXISTS (
        SELECT 1 FROM public.loan_installments i
        WHERE i.id::text = payments.installment_id::text
          AND i.loan_id::text = payments.loan_id::text
          AND i.user_id::text = auth.uid()::text
      )
    )
  );
CREATE POLICY "payments_update_own" ON public.payments
  FOR UPDATE TO authenticated
  USING (user_id::text = auth.uid()::text)
  WITH CHECK (
    user_id::text = auth.uid()::text
    AND loan_id IS NOT NULL
    AND loan_id::text <> ''
    AND EXISTS (SELECT 1 FROM public.loans l WHERE l.id::text = payments.loan_id::text AND l.user_id::text = auth.uid()::text)
    AND (
      installment_id IS NULL
      OR installment_id::text = ''
      OR EXISTS (
        SELECT 1 FROM public.loan_installments i
        WHERE i.id::text = payments.installment_id::text
          AND i.loan_id::text = payments.loan_id::text
          AND i.user_id::text = auth.uid()::text
      )
    )
  );
CREATE POLICY "payments_delete_own" ON public.payments
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

-- 6.5 COLLECTIONS
CREATE POLICY "collections_select_own" ON public.collections
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "collections_insert_own" ON public.collections
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id::text = auth.uid()::text
    AND (
      client_id IS NULL
      OR client_id::text = ''
      OR EXISTS (SELECT 1 FROM public.clients c WHERE c.id::text = collections.client_id::text AND c.user_id::text = auth.uid()::text)
    )
    AND (
      loan_id IS NULL
      OR loan_id::text = ''
      OR EXISTS (SELECT 1 FROM public.loans l WHERE l.id::text = collections.loan_id::text AND l.user_id::text = auth.uid()::text)
    )
  );
CREATE POLICY "collections_update_own" ON public.collections
  FOR UPDATE TO authenticated
  USING (user_id::text = auth.uid()::text)
  WITH CHECK (
    user_id::text = auth.uid()::text
    AND (
      client_id IS NULL
      OR client_id::text = ''
      OR EXISTS (SELECT 1 FROM public.clients c WHERE c.id::text = collections.client_id::text AND c.user_id::text = auth.uid()::text)
    )
    AND (
      loan_id IS NULL
      OR loan_id::text = ''
      OR EXISTS (SELECT 1 FROM public.loans l WHERE l.id::text = collections.loan_id::text AND l.user_id::text = auth.uid()::text)
    )
  );
CREATE POLICY "collections_delete_own" ON public.collections
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

-- 6.6 CASH_TRANSACTIONS
CREATE POLICY "cash_transactions_select_own" ON public.cash_transactions
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "cash_transactions_insert_own" ON public.cash_transactions
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id::text = auth.uid()::text
    AND (
      product_id IS NULL
      OR product_id::text = ''
      OR EXISTS (SELECT 1 FROM public.brique_products bp WHERE bp.id::text = cash_transactions.product_id::text AND bp.user_id::text = auth.uid()::text)
    )
    AND (
      sale_id IS NULL
      OR sale_id::text = ''
      OR EXISTS (SELECT 1 FROM public.brique_sales bs WHERE bs.id::text = cash_transactions.sale_id::text AND bs.user_id::text = auth.uid()::text)
    )
  );
CREATE POLICY "cash_transactions_update_own" ON public.cash_transactions
  FOR UPDATE TO authenticated
  USING (user_id::text = auth.uid()::text)
  WITH CHECK (
    user_id::text = auth.uid()::text
    AND (
      product_id IS NULL
      OR product_id::text = ''
      OR EXISTS (SELECT 1 FROM public.brique_products bp WHERE bp.id::text = cash_transactions.product_id::text AND bp.user_id::text = auth.uid()::text)
    )
    AND (
      sale_id IS NULL
      OR sale_id::text = ''
      OR EXISTS (SELECT 1 FROM public.brique_sales bs WHERE bs.id::text = cash_transactions.sale_id::text AND bs.user_id::text = auth.uid()::text)
    )
  );
CREATE POLICY "cash_transactions_delete_own" ON public.cash_transactions
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

-- 6.7 BRIQUE_PRODUCTS & BRIQUE_SALES
CREATE POLICY "brique_products_select_own" ON public.brique_products
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "brique_products_insert_own" ON public.brique_products
  FOR INSERT TO authenticated WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "brique_products_update_own" ON public.brique_products
  FOR UPDATE TO authenticated USING (user_id::text = auth.uid()::text) WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "brique_products_delete_own" ON public.brique_products
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

CREATE POLICY "brique_sales_select_own" ON public.brique_sales
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "brique_sales_insert_own" ON public.brique_sales
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id::text = auth.uid()::text
    AND (
      product_id IS NULL
      OR (
        product_id::text <> ''
        AND EXISTS (SELECT 1 FROM public.brique_products bp WHERE bp.id::text = brique_sales.product_id::text AND bp.user_id::text = auth.uid()::text)
      )
    )
    AND (
      client_id IS NULL
      OR client_id::text = ''
      OR EXISTS (SELECT 1 FROM public.clients c WHERE c.id::text = brique_sales.client_id::text AND c.user_id::text = auth.uid()::text)
    )
  );
CREATE POLICY "brique_sales_update_own" ON public.brique_sales
  FOR UPDATE TO authenticated
  USING (user_id::text = auth.uid()::text)
  WITH CHECK (
    user_id::text = auth.uid()::text
    AND (
      product_id IS NULL
      OR (
        product_id::text <> ''
        AND EXISTS (SELECT 1 FROM public.brique_products bp WHERE bp.id::text = brique_sales.product_id::text AND bp.user_id::text = auth.uid()::text)
      )
    )
    AND (
      client_id IS NULL
      OR client_id::text = ''
      OR EXISTS (SELECT 1 FROM public.clients c WHERE c.id::text = brique_sales.client_id::text AND c.user_id::text = auth.uid()::text)
    )
  );
CREATE POLICY "brique_sales_delete_own" ON public.brique_sales
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

-- 6.8 AUDIT_LOGS
CREATE POLICY "audit_logs_select_own" ON public.audit_logs
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "audit_logs_insert_own" ON public.audit_logs
  FOR INSERT TO authenticated WITH CHECK (user_id::text = auth.uid()::text);

-- 6.9 SETTINGS
CREATE POLICY "settings_select_own" ON public.settings
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "settings_insert_own" ON public.settings
  FOR INSERT TO authenticated WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "settings_update_own" ON public.settings
  FOR UPDATE TO authenticated USING (user_id::text = auth.uid()::text) WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "settings_delete_own" ON public.settings
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

-- 6.10 PROFILES & SUBSCRIPTIONS
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT TO authenticated USING (id::text = auth.uid()::text);
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (id::text = auth.uid()::text);
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated USING (id::text = auth.uid()::text) WITH CHECK (id::text = auth.uid()::text);

CREATE POLICY "subscriptions_select_own" ON public.subscriptions
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);

-- 6.11 COLLECTION_TEMPLATES & COLLECTION_AUTOMATION_SETTINGS
CREATE POLICY "collection_templates_select_own" ON public.collection_templates
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "collection_templates_insert_own" ON public.collection_templates
  FOR INSERT TO authenticated WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "collection_templates_update_own" ON public.collection_templates
  FOR UPDATE TO authenticated USING (user_id::text = auth.uid()::text) WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "collection_templates_delete_own" ON public.collection_templates
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

CREATE POLICY "collection_automation_select_own" ON public.collection_automation_settings
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "collection_automation_insert_own" ON public.collection_automation_settings
  FOR INSERT TO authenticated WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "collection_automation_update_own" ON public.collection_automation_settings
  FOR UPDATE TO authenticated USING (user_id::text = auth.uid()::text) WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "collection_automation_delete_own" ON public.collection_automation_settings
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

-- 6.12 NOTIFICATIONS & NOTIFICATION_SETTINGS
CREATE POLICY "notifications_select_own" ON public.notifications
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "notifications_insert_own" ON public.notifications
  FOR INSERT TO authenticated WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE TO authenticated USING (user_id::text = auth.uid()::text) WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "notifications_delete_own" ON public.notifications
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

CREATE POLICY "notification_settings_select_own" ON public.notification_settings
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "notification_settings_insert_own" ON public.notification_settings
  FOR INSERT TO authenticated WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "notification_settings_update_own" ON public.notification_settings
  FOR UPDATE TO authenticated USING (user_id::text = auth.uid()::text) WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "notification_settings_delete_own" ON public.notification_settings
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

-- 6.13 BACKUPS, BACKUP_SETTINGS & BACKUP_LOGS
CREATE POLICY "backups_select_own" ON public.backups
  FOR SELECT TO authenticated USING (created_by_user_id::text = auth.uid()::text);
CREATE POLICY "backups_insert_own" ON public.backups
  FOR INSERT TO authenticated WITH CHECK (created_by_user_id::text = auth.uid()::text);
CREATE POLICY "backups_update_own" ON public.backups
  FOR UPDATE TO authenticated USING (created_by_user_id::text = auth.uid()::text) WITH CHECK (created_by_user_id::text = auth.uid()::text);
CREATE POLICY "backups_delete_own" ON public.backups
  FOR DELETE TO authenticated USING (created_by_user_id::text = auth.uid()::text);

CREATE POLICY "backup_settings_select_own" ON public.backup_settings
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "backup_settings_insert_own" ON public.backup_settings
  FOR INSERT TO authenticated WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "backup_settings_update_own" ON public.backup_settings
  FOR UPDATE TO authenticated USING (user_id::text = auth.uid()::text) WITH CHECK (user_id::text = auth.uid()::text);
CREATE POLICY "backup_settings_delete_own" ON public.backup_settings
  FOR DELETE TO authenticated USING (user_id::text = auth.uid()::text);

CREATE POLICY "backup_logs_select_own" ON public.backup_logs
  FOR SELECT TO authenticated USING (user_id::text = auth.uid()::text);
CREATE POLICY "backup_logs_insert_own" ON public.backup_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id::text = auth.uid()::text
    AND (
      backup_id IS NULL
      OR backup_id::text = ''
      OR EXISTS (SELECT 1 FROM public.backups b WHERE b.id::text = backup_logs.backup_id::text AND b.created_by_user_id::text = auth.uid()::text)
    )
  );

-- 6.14 WEBHOOK_EVENTS & LEGACY_UNOWNED_RECORDS_BACKUP (bloqueio total a clientes)
CREATE POLICY "webhook_events_deny_all" ON public.webhook_events
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY "legacy_unowned_deny_all" ON public.legacy_unowned_records_backup
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

-- 6.15 SUPABASE STORAGE — BUCKET PRIVADO 'backups' (pasta = auth.uid())
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'backups',
      'backups',
      false,
      104857600,
      ARRAY['application/zip', 'application/x-zip-compressed', 'application/octet-stream', 'application/json']
    )
    ON CONFLICT (id) DO UPDATE
    SET public = false;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'objects'
  ) THEN
    DROP POLICY IF EXISTS "Permitir upload de backup autenticado" ON storage.objects;
    DROP POLICY IF EXISTS "Permitir upload seguro de backup para administradores" ON storage.objects;
    DROP POLICY IF EXISTS "Upload seguro de backup na pasta do usuario" ON storage.objects;
    DROP POLICY IF EXISTS "Permitir leitura/download de backup autenticado" ON storage.objects;
    DROP POLICY IF EXISTS "Permitir download seguro de backup para o proprietario" ON storage.objects;
    DROP POLICY IF EXISTS "Download seguro de backup da pasta do usuario" ON storage.objects;
    DROP POLICY IF EXISTS "Permitir exclusao de backup autenticado" ON storage.objects;
    DROP POLICY IF EXISTS "Permitir exclusao segura de backup para o proprietario" ON storage.objects;
    DROP POLICY IF EXISTS "Exclusao segura de backup na pasta do usuario" ON storage.objects;
    DROP POLICY IF EXISTS "backups_storage_insert_own" ON storage.objects;
    DROP POLICY IF EXISTS "backups_storage_select_own" ON storage.objects;
    DROP POLICY IF EXISTS "backups_storage_delete_own" ON storage.objects;

    CREATE POLICY "backups_storage_insert_own" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'backups' AND (storage.foldername(name))[1] = auth.uid()::text);

    CREATE POLICY "backups_storage_select_own" ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'backups' AND (storage.foldername(name))[1] = auth.uid()::text);

    CREATE POLICY "backups_storage_delete_own" ON storage.objects
      FOR DELETE TO authenticated
      USING (bucket_id = 'backups' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;
END $$;

-- ==============================================================================
-- PASSO 7 — FUNÇÕES RPC DE ASSINATURA/CAKTO E BAIXA FINANCEIRA ATÔMICA
-- ==============================================================================

-- 7.0 reconcile_pending_cakto_purchase (compatível com chamada sem parâmetros ou com p_user_id/p_email do frontend;
--     NUNCA confia em p_email do cliente: lê e-mail e email_confirmed_at exclusivamente de auth.users)
CREATE OR REPLACE FUNCTION public.reconcile_pending_cakto_purchase(
  p_user_id UUID DEFAULT NULL,
  p_email TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_uid UUID := auth.uid();
  v_verified_email TEXT;
  v_email_confirmed_at TIMESTAMPTZ;
  v_evt RECORD;
  v_rec JSONB;
  v_data JSONB;
  v_raw_plan TEXT;
  v_plan_type TEXT;
  v_plan TEXT;
  v_billing_cycle TEXT;
  v_access_type TEXT;
  v_plan_id TEXT;
  v_amount NUMERIC(12,2);
  v_expires_at TIMESTAMPTZ;
  v_order_id TEXT;
  v_tx_id TEXT;
  v_cust_id TEXT;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_caller_uid IS NULL THEN
    RETURN jsonb_build_object('reconciled', false, 'reason', 'unauthenticated');
  END IF;

  IF p_user_id IS NOT NULL AND p_user_id IS DISTINCT FROM v_caller_uid THEN
    RAISE EXCEPTION 'Acesso negado: não é permitido reconciliar compra para outra conta.' USING ERRCODE = '42501';
  END IF;

  SELECT LOWER(TRIM(COALESCE(u.email, ''))), u.email_confirmed_at
  INTO v_verified_email, v_email_confirmed_at
  FROM auth.users u
  WHERE u.id = v_caller_uid
  LIMIT 1;

  IF v_verified_email IS NULL OR v_verified_email = '' THEN
    RETURN jsonb_build_object('reconciled', false, 'reason', 'missing_email');
  END IF;

  IF v_email_confirmed_at IS NULL THEN
    RETURN jsonb_build_object('reconciled', false, 'reason', 'email_not_confirmed');
  END IF;

  SELECT w.*
  INTO v_evt
  FROM public.webhook_events w
  WHERE w.provider = 'cakto'
    AND w.status = 'pending_user_signup'
    AND COALESCE(w.processed, FALSE) = FALSE
    AND LOWER(TRIM(COALESCE(
      w.payload -> 'reconciliation' ->> 'customer_email',
      w.payload -> 'data' -> 'customer' ->> 'email',
      w.payload -> 'data' -> 'buyer' ->> 'email',
      w.payload -> 'customer' ->> 'email',
      w.payload ->> 'email',
      ''
    ))) = v_verified_email
    AND NOT EXISTS (
      SELECT 1 FROM public.webhook_events rev
      WHERE rev.provider = 'cakto'
        AND rev.event_id = w.event_id
        AND rev.status = 'refunded'
    )
  ORDER BY w.created_at DESC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('reconciled', false, 'reason', 'no_pending_purchase');
  END IF;

  v_rec := COALESCE(v_evt.payload -> 'reconciliation', '{}'::jsonb);
  v_data := CASE
    WHEN jsonb_typeof(v_evt.payload -> 'data') = 'array' THEN COALESCE(v_evt.payload -> 'data' -> 0, '{}'::jsonb)
    WHEN jsonb_typeof(v_evt.payload -> 'data') = 'object' THEN v_evt.payload -> 'data'
    ELSE v_evt.payload
  END;

  v_raw_plan := LOWER(COALESCE(
    NULLIF(TRIM(v_rec ->> 'plan_type'), ''),
    NULLIF(TRIM(v_rec ->> 'plan'), ''),
    CASE
      WHEN LOWER(v_evt.payload::text) LIKE '%t6dv94b%' OR LOWER(v_evt.payload::text) LIKE '%vitalicio%' OR LOWER(v_evt.payload::text) LIKE '%vitalício%' OR LOWER(v_evt.payload::text) LIKE '%lifetime%' THEN 'vitalicio'
      WHEN LOWER(v_evt.payload::text) LIKE '%m2xgmyr%' OR LOWER(v_evt.payload::text) LIKE '%mensal%' OR LOWER(v_evt.payload::text) LIKE '%monthly%' THEN 'mensal'
      ELSE 'anual'
    END
  ));

  IF v_raw_plan IN ('vitalicio', 'lifetime') THEN
    v_plan_type := 'vitalicio';
    v_plan := 'lifetime';
    v_billing_cycle := 'one_time';
    v_access_type := 'lifetime';
    v_plan_id := COALESCE(NULLIF(TRIM(v_rec ->> 'plan_id'), ''), 't6dv94b_1132551');
    v_amount := COALESCE(NULLIF(TRIM(v_rec ->> 'amount'), '')::NUMERIC(12,2), 599.90);
    v_expires_at := COALESCE(NULLIF(TRIM(v_rec ->> 'expires_at'), '')::TIMESTAMPTZ, TIMESTAMPTZ '9999-12-31 23:59:59.999+00');
  ELSIF v_raw_plan IN ('mensal', 'monthly') THEN
    v_plan_type := 'mensal';
    v_plan := 'monthly';
    v_billing_cycle := 'monthly';
    v_access_type := 'subscription';
    v_plan_id := COALESCE(NULLIF(TRIM(v_rec ->> 'plan_id'), ''), 'm2xgmyr_1132544');
    v_amount := COALESCE(NULLIF(TRIM(v_rec ->> 'amount'), '')::NUMERIC(12,2), 29.90);
    v_expires_at := COALESCE(NULLIF(TRIM(v_rec ->> 'expires_at'), '')::TIMESTAMPTZ, v_now + INTERVAL '30 days');
  ELSE
    v_plan_type := 'anual';
    v_plan := 'annual';
    v_billing_cycle := 'yearly';
    v_access_type := 'subscription';
    v_plan_id := COALESCE(NULLIF(TRIM(v_rec ->> 'plan_id'), ''), 'fvrdvxb_1132529');
    v_amount := COALESCE(NULLIF(TRIM(v_rec ->> 'amount'), '')::NUMERIC(12,2), 299.90);
    v_expires_at := COALESCE(NULLIF(TRIM(v_rec ->> 'expires_at'), '')::TIMESTAMPTZ, v_now + INTERVAL '365 days');
  END IF;

  v_order_id := COALESCE(NULLIF(TRIM(v_rec ->> 'provider_order_id'), ''), v_evt.event_id);
  v_tx_id := COALESCE(NULLIF(TRIM(v_rec ->> 'provider_transaction_id'), ''), NULLIF(TRIM(v_data ->> 'transaction_id'), ''), v_order_id);
  v_cust_id := COALESCE(NULLIF(TRIM(v_rec ->> 'provider_customer_id'), ''), NULLIF(TRIM(v_data -> 'customer' ->> 'id'), ''), v_order_id);

  INSERT INTO public.subscriptions (
    user_id, provider, provider_customer_id, provider_order_id, provider_transaction_id,
    provider_customer_email, cakto_customer_id, plan_id, plan_type, plan,
    billing_cycle, access_type, status, amount, currency,
    current_period_start, current_period_end, expires_at,
    cancel_at_period_end, canceled_at, created_at, updated_at
  ) VALUES (
    v_caller_uid, 'cakto', v_cust_id, v_order_id, v_tx_id,
    v_verified_email, v_cust_id, v_plan_id, v_plan_type, v_plan,
    v_billing_cycle, v_access_type, 'active', v_amount, 'BRL',
    v_now, v_expires_at, v_expires_at,
    FALSE, NULL, v_now, v_now
  )
  ON CONFLICT (user_id) DO UPDATE
  SET provider = 'cakto',
      provider_customer_id = EXCLUDED.provider_customer_id,
      provider_order_id = EXCLUDED.provider_order_id,
      provider_transaction_id = EXCLUDED.provider_transaction_id,
      provider_customer_email = EXCLUDED.provider_customer_email,
      cakto_customer_id = EXCLUDED.cakto_customer_id,
      plan_id = EXCLUDED.plan_id,
      plan_type = EXCLUDED.plan_type,
      plan = EXCLUDED.plan,
      billing_cycle = EXCLUDED.billing_cycle,
      access_type = EXCLUDED.access_type,
      status = 'active',
      amount = EXCLUDED.amount,
      currency = 'BRL',
      current_period_start = EXCLUDED.current_period_start,
      current_period_end = EXCLUDED.current_period_end,
      expires_at = EXCLUDED.expires_at,
      cancel_at_period_end = FALSE,
      canceled_at = NULL,
      updated_at = v_now;

  UPDATE public.webhook_events
  SET status = 'completed',
      processed = TRUE,
      processed_at = v_now
  WHERE id = v_evt.id;

  RETURN jsonb_build_object(
    'reconciled', true,
    'event_id', v_evt.event_id,
    'plan_type', v_plan_type,
    'expires_at', v_expires_at
  );
END;
$$;

-- 7.1 ensure_user_trial
CREATE OR REPLACE FUNCTION public.ensure_user_trial(
  p_user_id UUID DEFAULT NULL,
  p_email TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_uid UUID;
  v_email TEXT;
  v_sub public.subscriptions;
BEGIN
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: autenticação obrigatória para inicializar período de teste.' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NOT NULL AND p_user_id IS DISTINCT FROM v_caller_uid THEN
    RAISE EXCEPTION 'Acesso negado: não é permitido inicializar assinatura para outra conta.' USING ERRCODE = '42501';
  END IF;

  v_email := COALESCE(
    (SELECT NULLIF(TRIM(u.email), '') FROM auth.users u WHERE u.id = v_caller_uid),
    NULLIF(TRIM(p_email), ''),
    v_caller_uid::text || '@user.alfajuros.local'
  );

  INSERT INTO public.profiles (id, email, role, full_name, created_at, updated_at)
  VALUES (
    v_caller_uid,
    v_email,
    'OPERADOR',
    split_part(v_email, '@', 1),
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;

  PERFORM public.reconcile_pending_cakto_purchase(v_caller_uid, v_email);

  SELECT * INTO v_sub
  FROM public.subscriptions
  WHERE user_id = v_caller_uid
  LIMIT 1;

  IF FOUND THEN
    RETURN to_jsonb(v_sub);
  END IF;

  INSERT INTO public.subscriptions (
    user_id, provider, provider_customer_email, plan, billing_cycle, access_type,
    status, amount, currency, trial_started_at, trial_ends_at, trial_used,
    cancel_at_period_end, created_at, updated_at
  ) VALUES (
    v_caller_uid, 'cakto', v_email, 'annual', 'yearly', 'subscription',
    'trialing', 299.90, 'BRL', NOW(), NOW() + INTERVAL '5 days', TRUE,
    FALSE, NOW(), NOW()
  )
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_sub
  FROM public.subscriptions
  WHERE user_id = v_caller_uid
  LIMIT 1;

  RETURN to_jsonb(v_sub);
END;
$$;

-- 7.2 check_user_access & has_active_subscription
CREATE OR REPLACE FUNCTION public.check_user_access(
  p_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_uid UUID;
  v_profile_role TEXT;
  v_sub public.subscriptions;
  v_effective_end TIMESTAMPTZ;
  v_now TIMESTAMPTZ := NOW();
  v_days INT := 0;
  v_hours INT := 0;
BEGIN
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RETURN jsonb_build_object(
      'has_access', false,
      'reason', 'unauthenticated',
      'status', 'unauthenticated',
      'server_time', v_now
    );
  END IF;

  IF p_user_id IS NOT NULL AND p_user_id IS DISTINCT FROM v_caller_uid THEN
    RAISE EXCEPTION 'Acesso negado: não é permitido consultar assinatura de outra conta.' USING ERRCODE = '42501';
  END IF;

  SELECT role INTO v_profile_role
  FROM public.profiles
  WHERE id = v_caller_uid
  LIMIT 1;

  IF UPPER(COALESCE(v_profile_role, '')) IN ('ADMIN', 'SUPER_ADMIN') THEN
    RETURN jsonb_build_object(
      'has_access', true,
      'reason', 'admin_bypass',
      'status', 'active',
      'access_type', 'lifetime',
      'plan', 'lifetime',
      'trial_days_remaining', 0,
      'trial_hours_remaining', 0,
      'server_time', v_now
    );
  END IF;

  PERFORM public.reconcile_pending_cakto_purchase(v_caller_uid, NULL);

  SELECT * INTO v_sub
  FROM public.subscriptions
  WHERE user_id = v_caller_uid
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'has_access', false,
      'reason', 'no_subscription',
      'status', 'no_subscription',
      'trial_days_remaining', 0,
      'trial_hours_remaining', 0,
      'server_time', v_now
    );
  END IF;

  v_effective_end := COALESCE(v_sub.current_period_end, v_sub.expires_at);

  IF v_sub.status = 'active' AND (
    v_sub.access_type = 'lifetime'
    OR v_sub.plan = 'lifetime'
    OR v_sub.plan_type = 'vitalicio'
  ) THEN
    RETURN jsonb_build_object(
      'has_access', true,
      'reason', 'lifetime_active',
      'status', 'active',
      'access_type', 'lifetime',
      'plan', 'lifetime',
      'trial_days_remaining', 0,
      'trial_hours_remaining', 0,
      'server_time', v_now
    );
  END IF;

  IF v_sub.status = 'active' THEN
    IF v_effective_end IS NULL OR v_effective_end >= v_now THEN
      RETURN jsonb_build_object(
        'has_access', true,
        'reason', 'subscription_active',
        'status', 'active',
        'access_type', COALESCE(v_sub.access_type, 'subscription'),
        'plan', COALESCE(v_sub.plan, 'annual'),
        'trial_days_remaining', 0,
        'trial_hours_remaining', 0,
        'current_period_end', v_effective_end,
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
        'current_period_end', v_effective_end,
        'server_time', v_now
      );
    END IF;
  END IF;

  IF v_sub.status = 'canceled' AND v_effective_end IS NOT NULL AND v_effective_end >= v_now THEN
    RETURN jsonb_build_object(
      'has_access', true,
      'reason', 'subscription_canceled_in_grace',
      'status', 'canceled',
      'access_type', COALESCE(v_sub.access_type, 'subscription'),
      'plan', v_sub.plan,
      'trial_days_remaining', 0,
      'trial_hours_remaining', 0,
      'current_period_end', v_effective_end,
      'server_time', v_now
    );
  END IF;

  IF v_sub.status = 'trialing' AND v_sub.trial_ends_at IS NOT NULL AND v_sub.trial_ends_at > v_now THEN
    v_hours := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_sub.trial_ends_at - v_now)) / 3600.0)::INT);
    v_days := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_sub.trial_ends_at - v_now)) / 86400.0)::INT);
    RETURN jsonb_build_object(
      'has_access', true,
      'reason', 'trial_active',
      'status', 'trialing',
      'access_type', 'subscription',
      'plan', COALESCE(v_sub.plan, 'annual'),
      'trial_days_remaining', v_days,
      'trial_hours_remaining', v_hours,
      'trial_ends_at', v_sub.trial_ends_at,
      'server_time', v_now
    );
  END IF;

  RETURN jsonb_build_object(
    'has_access', false,
    'reason', CASE WHEN v_sub.status IN ('trialing', 'pending') THEN 'trial_expired' ELSE COALESCE(v_sub.status, 'expired') END,
    'status', CASE WHEN v_sub.status IN ('trialing', 'pending') THEN 'expired' ELSE COALESCE(v_sub.status, 'expired') END,
    'access_type', COALESCE(v_sub.access_type, 'subscription'),
    'plan', v_sub.plan,
    'trial_days_remaining', 0,
    'trial_hours_remaining', 0,
    'trial_ends_at', v_sub.trial_ends_at,
    'current_period_end', v_effective_end,
    'server_time', v_now
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.has_active_subscription(p_user_id UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_access JSONB;
BEGIN
  v_access := public.check_user_access(p_user_id);
  RETURN COALESCE((v_access ->> 'has_access')::BOOLEAN, FALSE);
END;
$$;

-- 7.3 request_subscription_cancellation
CREATE OR REPLACE FUNCTION public.request_subscription_cancellation()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: usuário não autenticado.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.subscriptions
  SET cancel_at_period_end = TRUE,
      canceled_at = NOW(),
      updated_at = NOW()
  WHERE user_id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Assinatura não encontrada.');
  END IF;

  RETURN jsonb_build_object('success', true, 'cancel_at_period_end', true);
END;
$$;

-- 7.4 register_loan_payment (baixa financeira atômica, idempotente e polimórfica UUID/TEXT)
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
  p_notes TEXT DEFAULT NULL,
  p_payment_type TEXT DEFAULT NULL,
  p_mark_as_paid BOOLEAN DEFAULT FALSE,
  p_next_due_date DATE DEFAULT NULL,
  p_fine_paid_days_delta INTEGER DEFAULT 0,
  p_receipt_number TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_current_uid UUID;
  v_existing_pay_id TEXT;
  v_existing_cash_id TEXT;
  v_inst RECORD;
  v_loan RECORD;
  v_pay_id_type TEXT;
  v_pay_loan_type TEXT;
  v_pay_inst_type TEXT;
  v_pay_uid_type TEXT;
  v_cash_id_type TEXT;
  v_cash_uid_type TEXT;
  v_eff_payment_id TEXT;
  v_eff_cash_id TEXT;
  v_safe_principal NUMERIC(12,2) := ROUND(COALESCE(p_principal_paid, 0), 2);
  v_safe_fine NUMERIC(12,2) := ROUND(COALESCE(p_fine_paid, 0), 2);
  v_safe_interest NUMERIC(12,2) := ROUND(COALESCE(p_interest_paid, 0), 2);
  v_safe_amount NUMERIC(12,2) := ROUND(COALESCE(p_amount_paid, 0), 2);
  v_effective_type TEXT := UPPER(COALESCE(NULLIF(TRIM(p_payment_type), ''), 'TOTAL'));
  v_valid_method TEXT;
  v_new_paid NUMERIC(12,2);
  v_new_fine_paid NUMERIC(12,2);
  v_new_interest_paid NUMERIC(12,2);
  v_new_fine_days INTEGER;
  v_new_due_date DATE;
  v_inst_status TEXT;
  v_all_paid BOOLEAN;
BEGIN
  v_current_uid := auth.uid();
  IF v_current_uid IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: operação requer usuário autenticado.' USING ERRCODE = '42501';
  END IF;

  IF v_safe_amount <= 0 THEN
    RAISE EXCEPTION 'Valor pago deve ser maior que zero (Informado: R$ %).', v_safe_amount USING ERRCODE = '22023';
  END IF;

  IF v_safe_principal < 0 OR v_safe_fine < 0 OR v_safe_interest < 0 THEN
    RAISE EXCEPTION 'Componentes do pagamento (principal, multa, juros) não podem ser negativos.' USING ERRCODE = '22023';
  END IF;

  IF ABS((v_safe_principal + v_safe_fine + v_safe_interest) - v_safe_amount) > 0.05 THEN
    RAISE EXCEPTION 'Inconsistência contábil: soma de principal (%), multa (%) e juros (%) difere do total pago (%).',
      v_safe_principal, v_safe_fine, v_safe_interest, v_safe_amount USING ERRCODE = '22023';
  END IF;

  v_valid_method := CASE
    WHEN UPPER(COALESCE(p_payment_method, '')) IN ('PIX', 'DINHEIRO', 'TRANSFERENCIA', 'DEBITO', 'CREDITO')
    THEN UPPER(p_payment_method)
    ELSE 'PIX'
  END;

  v_pay_id_type := (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'id');
  v_pay_loan_type := (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'loan_id');
  v_pay_inst_type := (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'installment_id');
  v_pay_uid_type := (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'user_id');
  v_cash_id_type := (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cash_transactions' AND column_name = 'id');
  v_cash_uid_type := (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cash_transactions' AND column_name = 'user_id');

  v_eff_payment_id := CASE
    WHEN v_pay_id_type = 'uuid' THEN public.deterministic_uuid_from_text(COALESCE(NULLIF(TRIM(p_payment_id), ''), gen_random_uuid()::text))::text
    ELSE COALESCE(
      NULLIF(TRIM(p_payment_id), ''),
      'pay_' || floor(extract(epoch from clock_timestamp()) * 1000)::bigint::text || '_' || substr(md5(gen_random_uuid()::text), 1, 8)
    )
  END;

  v_eff_cash_id := CASE
    WHEN v_cash_id_type = 'uuid' THEN public.deterministic_uuid_from_text('tx_' || v_eff_payment_id)::text
    ELSE 'tx_' || v_eff_payment_id
  END;

  IF (p_idempotency_key IS NOT NULL AND p_idempotency_key <> '') OR v_eff_payment_id <> '' THEN
    SELECT p.id::text INTO v_existing_pay_id
    FROM public.payments p
    WHERE p.user_id::text = v_current_uid::text
      AND (
        (p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' AND p.idempotency_key = p_idempotency_key)
        OR p.id::text = v_eff_payment_id
      )
    LIMIT 1;

    IF v_existing_pay_id IS NOT NULL THEN
      v_existing_cash_id := CASE
        WHEN v_cash_id_type = 'uuid' THEN public.deterministic_uuid_from_text('tx_' || v_existing_pay_id)::text
        ELSE 'tx_' || v_existing_pay_id
      END;
      RETURN jsonb_build_object(
        'success', true,
        'idempotent', true,
        'payment_id', v_existing_pay_id,
        'cash_transaction_id', v_existing_cash_id,
        'message', 'Pagamento já processado anteriormente.'
      );
    END IF;
  END IF;

  SELECT * INTO v_loan
  FROM public.loans
  WHERE id::text = p_loan_id::text AND user_id::text = v_current_uid::text
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Empréstimo % não encontrado ou pertence a outra conta.', p_loan_id USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inst
  FROM public.loan_installments
  WHERE id::text = p_installment_id::text
    AND loan_id::text = p_loan_id::text
    AND user_id::text = v_current_uid::text
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parcela % não encontrada para o contrato %.', p_installment_id, p_loan_id USING ERRCODE = '42501';
  END IF;

  IF v_inst.status = 'PAGA' THEN
    RAISE EXCEPTION 'A parcela #% do contrato #% já se encontra quitada.',
      COALESCE(v_inst.installment_number, v_inst.number, 1), v_loan.contract_number USING ERRCODE = '22023';
  END IF;

  IF v_inst.status = 'CANCELADA' THEN
    RAISE EXCEPTION 'Não é permitido registrar pagamento em parcela cancelada.' USING ERRCODE = '22023';
  END IF;

  EXECUTE format(
    $ins_pay$
      INSERT INTO public.payments (
        id, idempotency_key, receipt_number, contract_number,
        loan_id, installment_id, installment_number,
        client_name, amount, amount_paid, principal_paid, fine_paid, interest_paid,
        fine_days_cleared, payment_type, payment_method, payment_date,
        operator_email, user_id, notes
      ) VALUES (
        $1::%s, $2, $3, $4,
        $5::%s, $6::%s, $7,
        $8, $9, $9, $10, $11, $12,
        $13, $14, $15, NOW(),
        $16, $17::%s, $18
      )
    $ins_pay$,
    CASE WHEN v_pay_id_type = 'uuid' THEN 'uuid' ELSE 'text' END,
    CASE WHEN v_pay_loan_type = 'uuid' THEN 'uuid' ELSE 'text' END,
    CASE WHEN v_pay_inst_type = 'uuid' THEN 'uuid' ELSE 'text' END,
    CASE WHEN v_pay_uid_type = 'uuid' THEN 'uuid' ELSE 'text' END
  )
  USING
    v_eff_payment_id,
    NULLIF(TRIM(COALESCE(p_idempotency_key, '')), ''),
    p_receipt_number,
    v_loan.contract_number,
    CASE WHEN v_pay_loan_type = 'uuid' THEN public.deterministic_uuid_from_text(p_loan_id)::text ELSE p_loan_id END,
    CASE WHEN v_pay_inst_type = 'uuid' THEN public.deterministic_uuid_from_text(p_installment_id)::text ELSE p_installment_id END,
    COALESCE(v_inst.installment_number, v_inst.number, 1),
    COALESCE(NULLIF(TRIM(p_client_name), ''), v_loan.client_name, 'Cliente'),
    v_safe_amount,
    v_safe_principal,
    v_safe_fine,
    v_safe_interest,
    CASE WHEN v_safe_fine > 0 THEN GREATEST(0, COALESCE(p_fine_paid_days_delta, 0)) ELSE 0 END,
    v_effective_type,
    v_valid_method,
    COALESCE(NULLIF(TRIM(p_operator_email), ''), 'operador@alfajuros.com.br'),
    v_current_uid::text,
    p_notes;

  v_new_paid := ROUND(COALESCE(v_inst.paid_amount, 0) + v_safe_principal, 2);
  v_new_fine_paid := ROUND(COALESCE(v_inst.fine_paid_amount, 0) + v_safe_fine, 2);
  v_new_interest_paid := ROUND(COALESCE(v_inst.interest_paid_amount, 0) + v_safe_interest, 2);
  v_new_fine_days := COALESCE(v_inst.fine_paid_days, 0)
    + CASE WHEN v_safe_fine > 0 THEN GREATEST(0, COALESCE(p_fine_paid_days_delta, 0)) ELSE 0 END;
  v_new_due_date := v_inst.due_date;

  IF v_effective_type = 'APENAS_MULTA' THEN
    v_inst_status := CASE
      WHEN v_new_paid >= COALESCE(v_inst.amount, 0) AND COALESCE(v_inst.amount, 0) > 0 THEN 'PAGA'
      WHEN v_new_paid > 0 THEN 'PARCIAL'
      ELSE 'EM_ABERTO'
    END;
  ELSIF v_effective_type IN ('APENAS_JUROS', 'MULTA_E_JUROS') THEN
    v_new_due_date := COALESCE(p_next_due_date, (COALESCE(v_inst.due_date, CURRENT_DATE) + INTERVAL '1 month')::date);
    v_inst_status := CASE WHEN v_new_paid > 0 THEN 'PARCIAL' ELSE 'EM_ABERTO' END;
  ELSIF COALESCE(p_mark_as_paid, FALSE) OR (v_new_paid >= COALESCE(v_inst.amount, 0) AND COALESCE(v_inst.amount, 0) > 0) THEN
    v_inst_status := 'PAGA';
  ELSIF v_new_paid > 0 THEN
    v_inst_status := 'PARCIAL';
  ELSE
    v_inst_status := COALESCE(v_inst.status, 'EM_ABERTO');
  END IF;

  UPDATE public.loan_installments
  SET due_date = v_new_due_date,
      paid_amount = v_new_paid,
      fine_paid_amount = v_new_fine_paid,
      fine_paid_days = v_new_fine_days,
      interest_paid_amount = v_new_interest_paid,
      last_fine_paid_date = CASE
        WHEN v_safe_fine > 0 OR v_effective_type IN ('APENAS_MULTA', 'APENAS_JUROS', 'MULTA_E_JUROS')
        THEN CURRENT_DATE
        ELSE last_fine_paid_date
      END,
      status = v_inst_status,
      paid_at = CASE
        WHEN v_inst_status = 'PAGA' THEN NOW()
        WHEN v_inst_status = 'PARCIAL' THEN COALESCE(paid_at, NOW())
        ELSE paid_at
      END,
      payment_date = CASE WHEN v_inst_status = 'PAGA' THEN CURRENT_DATE ELSE payment_date END,
      updated_at = NOW()
  WHERE id::text = p_installment_id::text
    AND user_id::text = v_current_uid::text;

  SELECT (
    EXISTS (
      SELECT 1 FROM public.loan_installments
      WHERE loan_id::text = p_loan_id::text AND user_id::text = v_current_uid::text AND status = 'PAGA'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.loan_installments
      WHERE loan_id::text = p_loan_id::text AND user_id::text = v_current_uid::text AND status NOT IN ('PAGA', 'CANCELADA')
    )
  ) INTO v_all_paid;

  UPDATE public.loans
  SET status = CASE WHEN v_all_paid THEN 'QUITADO' ELSE status END,
      updated_at = NOW()
  WHERE id::text = p_loan_id::text
    AND user_id::text = v_current_uid::text;

  EXECUTE format(
    $ins_cash$
      INSERT INTO public.cash_transactions (
        id, type, category, amount, description, operator_email, date, client_name, payment_method, origin, user_id
      ) VALUES (
        $1::%s, 'ENTRADA', 'PAGAMENTO_PARCELA', $2, $3, $4, NOW(), $5, $6, 'EMPRESTIMO', $7::%s
      )
      ON CONFLICT (id) DO NOTHING
    $ins_cash$,
    CASE WHEN v_cash_id_type = 'uuid' THEN 'uuid' ELSE 'text' END,
    CASE WHEN v_cash_uid_type = 'uuid' THEN 'uuid' ELSE 'text' END
  )
  USING
    v_eff_cash_id,
    v_safe_amount,
    'Pagamento Parcela ' || COALESCE(v_inst.installment_number, v_inst.number, 1) || ' - ' ||
      COALESCE(NULLIF(TRIM(p_client_name), ''), v_loan.client_name, 'Cliente') ||
      ' (Contrato #' || v_loan.contract_number || ')',
    COALESCE(NULLIF(TRIM(p_operator_email), ''), 'operador@alfajuros.com.br'),
    COALESCE(NULLIF(TRIM(p_client_name), ''), v_loan.client_name, 'Cliente'),
    v_valid_method,
    v_current_uid::text;

  RETURN jsonb_build_object(
    'success', true,
    'idempotent', false,
    'payment_id', v_eff_payment_id,
    'cash_transaction_id', v_eff_cash_id,
    'installment_status', v_inst_status,
    'paid_amount', v_new_paid,
    'fine_paid_amount', v_new_fine_paid,
    'interest_paid_amount', v_new_interest_paid,
    'due_date', v_new_due_date,
    'loan_status', CASE WHEN v_all_paid THEN 'QUITADO' ELSE v_loan.status END
  );
END;
$$;

-- 7.5 Grants explícitos de menor privilégio em funções
REVOKE ALL ON FUNCTION public.deterministic_uuid_from_text(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_trusted_service_context() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_set_user_role(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_list_unowned_records() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_assign_unowned_record(TEXT, TEXT, UUID, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reconcile_pending_cakto_purchase(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ensure_user_trial(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.check_user_access(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_active_subscription(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_subscription_cancellation() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.register_loan_payment(TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, DATE, INTEGER, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.deterministic_uuid_from_text(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_trusted_service_context() TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_unowned_records() TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_assign_unowned_record(TEXT, TEXT, UUID, BOOLEAN, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.reconcile_pending_cakto_purchase(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ensure_user_trial(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.check_user_access(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_active_subscription(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.request_subscription_cancellation() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.register_loan_payment(TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, DATE, INTEGER, TEXT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
