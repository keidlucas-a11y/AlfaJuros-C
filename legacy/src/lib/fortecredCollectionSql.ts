/**
 * Schema SQL de referência para a Central de Cobranças no Supabase.
 * Alinhado à migração canônica supabase/migrations/20261027_canonical_security_and_schema_remediation.sql (v2.1):
 * - IDs primários escopados por user_id (ex: 'tpl_before_7d__u_<uuid>' e 'automation__u_<uuid>') para impedir colisão entre empresas.
 * - Políticas RLS por operação com restrição explícita user_id = auth.uid() e validação de FKs.
 * - Suporte a WHATSAPP, SMS, EMAIL, LIGACAO, VISITA, AUTOMATICO e MANUAL em public.collections.
 */

export const FORTECRED_COLLECTIONS_SQL_SCHEMA = `
-- ==============================================================================
-- 1. TABELA DE MODELOS DE COBRANÇA (TEMPLATES) — IDs ESCOPADOS POR EMPRESA
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.collection_templates (
    id TEXT PRIMARY KEY, -- Escopado por tenant: <template_base_id>__u_<user_id>
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL, -- BEFORE_DUE, DUE_TODAY, AFTER_DUE, ADVANCED, PAYMENT, CUSTOM
    days_offset INTEGER,
    description TEXT,
    message TEXT NOT NULL,
    is_active BOOLEAN DEFAULT true,
    is_automatic BOOLEAN DEFAULT false,
    channel TEXT DEFAULT 'WHATSAPP',
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.collection_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "collection_templates_select_own"
ON public.collection_templates FOR SELECT
TO authenticated
USING (user_id IS NOT NULL AND user_id = auth.uid());

CREATE POLICY "collection_templates_insert_own"
ON public.collection_templates FOR INSERT
TO authenticated
WITH CHECK (user_id IS NOT NULL AND user_id = auth.uid());

CREATE POLICY "collection_templates_update_own"
ON public.collection_templates FOR UPDATE
TO authenticated
USING (user_id IS NOT NULL AND user_id = auth.uid())
WITH CHECK (user_id IS NOT NULL AND user_id = auth.uid());

CREATE POLICY "collection_templates_delete_own"
ON public.collection_templates FOR DELETE
TO authenticated
USING (user_id IS NOT NULL AND user_id = auth.uid());

CREATE INDEX IF NOT EXISTS idx_collection_templates_user ON public.collection_templates(user_id);
CREATE INDEX IF NOT EXISTS idx_collection_templates_cat ON public.collection_templates(category);

-- ==============================================================================
-- 2. TABELA DE CONFIGURAÇÕES E REGRAS DE AUTOMAÇÃO — ID ESCOPADO POR EMPRESA
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.collection_automation_settings (
    id TEXT PRIMARY KEY, -- Escopado por tenant: automation__u_<user_id>
    user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    is_active BOOLEAN DEFAULT true,
    send_start_time TEXT DEFAULT '08:00',
    send_end_time TEXT DEFAULT '18:00',
    allowed_weekdays JSONB DEFAULT '[1,2,3,4,5]'::jsonb,
    skip_if_paid BOOLEAN DEFAULT true,
    prevent_duplicate_days INTEGER DEFAULT 1,
    auto_signature BOOLEAN DEFAULT true,
    signature_text TEXT,
    include_pix_details BOOLEAN DEFAULT true,
    include_pix_copy_paste BOOLEAN DEFAULT false,
    rules JSONB DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.collection_automation_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "collection_automation_select_own"
ON public.collection_automation_settings FOR SELECT
TO authenticated
USING (user_id IS NOT NULL AND user_id = auth.uid());

CREATE POLICY "collection_automation_insert_own"
ON public.collection_automation_settings FOR INSERT
TO authenticated
WITH CHECK (user_id IS NOT NULL AND user_id = auth.uid());

CREATE POLICY "collection_automation_update_own"
ON public.collection_automation_settings FOR UPDATE
TO authenticated
USING (user_id IS NOT NULL AND user_id = auth.uid())
WITH CHECK (user_id IS NOT NULL AND user_id = auth.uid());

CREATE POLICY "collection_automation_delete_own"
ON public.collection_automation_settings FOR DELETE
TO authenticated
USING (user_id IS NOT NULL AND user_id = auth.uid());

-- ==============================================================================
-- 3. TABELA DE HISTÓRICO DE COBRANÇAS ENVIADAS (COLLECTIONS)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.collections (
    id TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    client_id TEXT,
    client_name TEXT NOT NULL,
    client_phone TEXT,
    contract_number TEXT,
    loan_id TEXT,
    installment_id TEXT,
    installment_number INTEGER,
    template_id TEXT,
    template_name TEXT,
    template_category TEXT,
    contact_type TEXT NOT NULL CONSTRAINT collections_contact_type_check
      CHECK (contact_type IN ('WHATSAPP', 'SMS', 'LIGACAO', 'VISITA', 'EMAIL', 'AUTOMATICO', 'MANUAL')),
    status TEXT DEFAULT 'ENVIADA', -- ENVIADA, PENDENTE, FALHOU, CANCELADA
    agent_email TEXT,
    operator_email TEXT,
    message_sent TEXT,
    notes TEXT,
    error_message TEXT,
    total_due_at_send NUMERIC(15,2),
    days_overdue_at_send INTEGER,
    promised_payment_date DATE,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_collections_user ON public.collections(user_id);
CREATE INDEX IF NOT EXISTS idx_collections_client ON public.collections(client_id);
CREATE INDEX IF NOT EXISTS idx_collections_date ON public.collections(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_collections_status ON public.collections(status);
`;
