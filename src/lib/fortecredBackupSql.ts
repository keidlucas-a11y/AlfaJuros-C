/**
 * Script SQL para Criação das Tabelas de Backup, Políticas RLS,
 * Configuração de Storage Privado e Triggers/Functions no Supabase.
 */

export const FORTECRED_BACKUP_SQL_SCHEMA = `-- ====================================================================
-- AlfaJuros - SISTEMA PROFISSIONAL DE BACKUP, RESTAURAÇÃO E AUDITORIA
-- SUPABASE / POSTGRESQL RLS & PRIVATE STORAGE CONFIGURATION
-- ====================================================================

-- 1. TABELA DE REGISTROS DE BACKUP (ISOLADA POR USUÁRIO)
CREATE TABLE IF NOT EXISTS public.backups (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  file_size BIGINT NOT NULL DEFAULT 0,
  storage_path TEXT,
  checksum_sha256 TEXT NOT NULL,
  total_records INTEGER NOT NULL DEFAULT 0,
  record_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'CONCLUIDO' CHECK (status IN ('CONCLUIDO', 'FALHA', 'PROCESSANDO', 'RESTAURADO')),
  backup_type TEXT NOT NULL DEFAULT 'MANUAL' CHECK (backup_type IN ('MANUAL', 'AUTOMATICO', 'PRE_OPERACAO', 'IMPORTADO')),
  created_by_email TEXT NOT NULL,
  created_by_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  is_encrypted BOOLEAN DEFAULT FALSE,
  error_message TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_backups_user_id ON public.backups(created_by_user_id);
CREATE INDEX IF NOT EXISTS idx_backups_created_at ON public.backups(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_backups_status ON public.backups(status);
CREATE INDEX IF NOT EXISTS idx_backups_type ON public.backups(backup_type);

-- 2. TABELA DE CONFIGURAÇÕES DE BACKUP AUTOMÁTICO (INDIVIDUAL POR USUÁRIO)
CREATE TABLE IF NOT EXISTS public.backup_settings (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  auto_backup_enabled BOOLEAN DEFAULT TRUE,
  frequency TEXT DEFAULT 'DIARIO' CHECK (frequency IN ('DIARIO', 'SEMANAL')),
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

CREATE INDEX IF NOT EXISTS idx_backup_settings_user ON public.backup_settings(user_id);

-- 3. TABELA DE LOGS ESPECÍFICOS DE BACKUP E RESTAURAÇÃO (INDIVIDUAL POR USUÁRIO)
CREATE TABLE IF NOT EXISTS public.backup_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action TEXT NOT NULL,
  backup_id TEXT,
  user_email TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'SUCESSO' CHECK (status IN ('SUCESSO', 'ALERTA', 'ERRO')),
  details TEXT NOT NULL,
  error_message TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_backup_logs_user_id ON public.backup_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_backup_logs_created_at ON public.backup_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_backup_logs_backup_id ON public.backup_logs(backup_id);

-- 4. HABILITAR ROW LEVEL SECURITY (RLS)
ALTER TABLE public.backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.backups, public.backup_settings, public.backup_logs FROM anon;

-- 5. POLÍTICAS RLS RIGOROSAS (ISOLAMENTO ABSOLUTO POR USUÁRIO AUTENTICADO)
-- Cada usuário só tem permissão de SELECT, INSERT, UPDATE, DELETE nos seus próprios backups.
DROP POLICY IF EXISTS "Acesso total a backups para autenticados" ON public.backups;
DROP POLICY IF EXISTS "Acesso a backups para administradores" ON public.backups;
DROP POLICY IF EXISTS "Acesso a backups restrito ao proprietario admin" ON public.backups;
DROP POLICY IF EXISTS "Acesso exclusivo aos proprios backups" ON public.backups;

CREATE POLICY "Acesso exclusivo aos proprios backups" ON public.backups
  FOR ALL TO authenticated
  USING (created_by_user_id = auth.uid())
  WITH CHECK (created_by_user_id = auth.uid());

-- Configurações de backup individuais por usuário
DROP POLICY IF EXISTS "Acesso total a backup_settings para autenticados" ON public.backup_settings;
DROP POLICY IF EXISTS "Acesso a backup_settings para administradores" ON public.backup_settings;
DROP POLICY IF EXISTS "Acesso exclusivo as proprias configuracoes de backup" ON public.backup_settings;

CREATE POLICY "Acesso exclusivo as proprias configuracoes de backup" ON public.backup_settings
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR id = auth.uid()::text)
  WITH CHECK (user_id = auth.uid() OR id = auth.uid()::text);

-- Logs individuais por usuário
DROP POLICY IF EXISTS "Acesso total a backup_logs para autenticados" ON public.backup_logs;
DROP POLICY IF EXISTS "Acesso a backup_logs para administradores" ON public.backup_logs;
DROP POLICY IF EXISTS "Acesso a backup_logs restrito ao proprietario admin" ON public.backup_logs;
DROP POLICY IF EXISTS "Acesso exclusivo aos proprios logs de backup" ON public.backup_logs;

CREATE POLICY "Acesso exclusivo aos proprios logs de backup" ON public.backup_logs
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 6. CONFIGURAÇÃO DE BUCKET PRIVADO NO SUPABASE STORAGE
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'backups',
  'backups',
  false,
  104857600, -- 100MB limite por arquivo
  ARRAY['application/zip', 'application/x-zip-compressed', 'application/octet-stream', 'application/json']
)
ON CONFLICT (id) DO UPDATE
SET public = false;

-- Políticas de Storage para o bucket 'backups' (Isolamento estrito: pasta = auth.uid())
DROP POLICY IF EXISTS "Permitir upload de backup autenticado" ON storage.objects;
DROP POLICY IF EXISTS "Permitir upload seguro de backup para administradores" ON storage.objects;
DROP POLICY IF EXISTS "Upload seguro de backup na pasta do usuario" ON storage.objects;

CREATE POLICY "Upload seguro de backup na pasta do usuario" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'backups'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Permitir leitura/download de backup autenticado" ON storage.objects;
DROP POLICY IF EXISTS "Permitir download seguro de backup para o proprietario" ON storage.objects;
DROP POLICY IF EXISTS "Download seguro de backup da pasta do usuario" ON storage.objects;

CREATE POLICY "Download seguro de backup da pasta do usuario" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'backups'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Permitir exclusao de backup autenticado" ON storage.objects;
DROP POLICY IF EXISTS "Permitir exclusao segura de backup para o proprietario" ON storage.objects;
DROP POLICY IF EXISTS "Exclusao segura de backup na pasta do usuario" ON storage.objects;

CREATE POLICY "Exclusao segura de backup na pasta do usuario" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'backups'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 7. REPLICAÇÃO TEMPO REAL (REALTIME)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.backups, public.backup_settings, public.backup_logs;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
`;

export const SUPABASE_EDGE_FUNCTION_BACKUP_CODE = `// ==============================================================================
// SUPABASE EDGE FUNCTION: auto-backup
// Caminho: supabase/functions/auto-backup/index.ts
//
// Executada automaticamente via Cron Job no Supabase (pg_cron / pg_net)
// ou chamada autenticada pelo Backend/Admin.
// Utiliza SUPABASE_SERVICE_ROLE_KEY com segurança estritamente server-side.
// ==============================================================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.112.2";
import JSZip from "https://esm.sh/jszip@3.10.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error("Credenciais do Supabase não configuradas no ambiente da Edge Function.");
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // 1. Identificar o tenant autenticado que solicitou o backup
    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user?.id) {
      return new Response(
        JSON.stringify({ success: false, error: "Usuário não autenticado." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 401 }
      );
    }
    const tenantUid = user.id;

    // 2. Obter configurações de backup do tenant
    const { data: settings } = await supabase
      .from("backup_settings")
      .select("*")
      .eq("user_id", tenantUid)
      .maybeSingle();

    if (settings && !settings.auto_backup_enabled) {
      return new Response(
        JSON.stringify({ message: "Backup automático desativado nas configurações." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      );
    }

    console.log("Iniciando coleta estruturada de dados isolada do tenant:", tenantUid);

    // 3. Coletar exclusivamente os dados pertencentes ao tenant autenticado
    const [
      { data: profiles },
      { data: clients },
      { data: loans },
      { data: loan_installments },
      { data: payments },
      { data: collections },
      { data: brique_products },
      { data: brique_sales },
      { data: cash_transactions },
      { data: global_settings },
      { data: notification_settings },
      { data: notifications },
      { data: audit_logs },
    ] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", tenantUid),
      supabase.from("clients").select("*").eq("user_id", tenantUid),
      supabase.from("loans").select("*").eq("user_id", tenantUid),
      supabase.from("loan_installments").select("*").eq("user_id", tenantUid),
      supabase.from("payments").select("*").eq("user_id", tenantUid),
      supabase.from("collections").select("*").eq("user_id", tenantUid),
      supabase.from("brique_products").select("*").eq("user_id", tenantUid),
      supabase.from("brique_sales").select("*").eq("user_id", tenantUid),
      supabase.from("cash_transactions").select("*").eq("user_id", tenantUid),
      supabase.from("settings").select("*").eq("user_id", tenantUid),
      supabase.from("notification_settings").select("*").eq("user_id", tenantUid),
      supabase.from("notifications").select("*").eq("user_id", tenantUid),
      supabase.from("audit_logs").select("*").eq("user_id", tenantUid),
    ]);

    const record_counts = {
      profiles: (profiles || []).length,
      clients: (clients || []).length,
      loans: (loans || []).length,
      loan_installments: (loan_installments || []).length,
      payments: (payments || []).length,
      collections: (collections || []).length,
      brique_products: (brique_products || []).length,
      brique_sales: (brique_sales || []).length,
      cash_transactions: (cash_transactions || []).length,
      settings: (global_settings || []).length,
      notification_settings: (notification_settings || []).length,
      notifications: (notifications || []).length,
      audit_logs: (audit_logs || []).length,
    };

    const total_records = Object.values(record_counts).reduce((a, b) => a + b, 0);
    const nowIso = new Date().toISOString();
    const dateStamp = nowIso.slice(0, 10);
    const timeStamp = nowIso.slice(11, 16).replace(":", "-");
    const filename = \`AlfaJuros_Backup_\${dateStamp}_\${timeStamp}.zip\`;

    // 3. Criar arquivo ZIP
    const zip = new JSZip();

    // Payload de dados
    const payloadStr = JSON.stringify({
      clients,
      loans,
      loan_installments,
      payments,
      collections,
      brique_products,
      brique_sales,
      cash_transactions,
      settings: global_settings,
      notification_settings,
      notifications,
      audit_logs,
    });

    // Calcular Hash SHA-256
    const msgBuffer = new TextEncoder().encode(payloadStr);
    const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const checksumSha256 = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");

    const metadata = {
      app: "AlfaJuros",
      backup_version: 1,
      created_at: nowIso,
      database_schema_version: "1.2.0",
      app_version: "1.0.0",
      total_records,
      checksum_sha256: checksumSha256,
      record_counts,
      created_by: "Sistema Automático (Edge Function)",
      included_tables: Object.keys(record_counts),
      is_encrypted: false,
    };

    zip.file("metadata.json", JSON.stringify(metadata, null, 2));
    zip.file("profiles.json", JSON.stringify(profiles || [], null, 2));
    zip.file("clients.json", JSON.stringify(clients || [], null, 2));
    zip.file("loans.json", JSON.stringify(loans || [], null, 2));
    zip.file("loan_installments.json", JSON.stringify(loan_installments || [], null, 2));
    zip.file("payments.json", JSON.stringify(payments || [], null, 2));
    zip.file("collections.json", JSON.stringify(collections || [], null, 2));
    zip.file("brique_products.json", JSON.stringify(brique_products || [], null, 2));
    zip.file("brique_sales.json", JSON.stringify(brique_sales || [], null, 2));
    zip.file("cash_transactions.json", JSON.stringify(cash_transactions || [], null, 2));
    zip.file("settings.json", JSON.stringify(global_settings || [], null, 2));
    zip.file("notification_settings.json", JSON.stringify(notification_settings || [], null, 2));
    zip.file("notifications.json", JSON.stringify(notifications || [], null, 2));
    zip.file("audit_logs.json", JSON.stringify(audit_logs || [], null, 2));

    const zipBlob = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
    const storagePath = \`\${tenantUid}/automated/\${filename}\`;

    // 4. Salvar no Storage Privado 'backups' na pasta exclusiva do usuário
    const { error: uploadErr } = await supabase.storage
      .from("backups")
      .upload(storagePath, zipBlob, {
        contentType: "application/zip",
        upsert: true,
      });

    if (uploadErr) {
      console.warn("Aviso ao salvar no storage:", uploadErr.message);
    }

    const backupId = \`bkp_auto_\${Date.now()}\`;

    // 5. Registrar na tabela de backups vinculando created_by_user_id
    await supabase.from("backups").insert({
      id: backupId,
      filename,
      file_size: zipBlob.byteLength,
      storage_path: storagePath,
      checksum_sha256: checksumSha256,
      total_records,
      record_counts,
      status: "CONCLUIDO",
      backup_type: "AUTOMATICO",
      created_by_email: user.email || "sistema@alfajuros.com.br",
      created_by_user_id: tenantUid,
      metadata,
      created_at: nowIso,
    });

    // 6. Atualizar data de último backup nas configurações do tenant
    await supabase
      .from("backup_settings")
      .update({
        last_backup_at: nowIso,
        last_backup_status: "SUCESSO",
        last_error_message: null,
      })
      .eq("user_id", tenantUid);

    // 7. Registrar log de auditoria do tenant
    await supabase.from("backup_logs").insert({
      action: "BACKUP_AUTOMATICO",
      backup_id: backupId,
      user_email: user.email || "sistema@alfajuros.com.br",
      user_id: tenantUid,
      status: "SUCESSO",
      details: \`Backup automático concluído com \${total_records} registros (\${(zipBlob.byteLength / 1024).toFixed(1)} KB).\`,
      metadata: { record_counts },
    });

    return new Response(
      JSON.stringify({
        success: true,
        backup_id: backupId,
        filename,
        total_records,
        checksum: checksumSha256,
        size_bytes: zipBlob.byteLength,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    );
  } catch (error) {
    console.error("Erro no backup automático:", error);
    return new Response(
      JSON.stringify({ success: false, error: (error as Error).message }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
    );
  }
});
`;
