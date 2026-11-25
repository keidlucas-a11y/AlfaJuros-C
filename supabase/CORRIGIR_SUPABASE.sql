-- ==============================================================================
-- ARQUIVO DESCONTINUADO E BLOQUEADO POR SEGURANÇA — ALFAJUROS SaaS (P-09)
-- ==============================================================================
-- ATENÇÃO: NÃO UTILIZE ESTE ARQUIVO PARA MIGRAR HOMOLOGAÇÃO OU PRODUÇÃO!
--
-- Motivo da desativação:
-- Este script legado foi substituído integralmente pela migração canônica auditada.
-- Versões antigas deste arquivo não cobriam todas as 21 tabelas da plataforma,
-- mantinham company_id fixo compartilhado, utilizavam configurações GUC legadas
-- e não incluíam todas as funções atômicas e proteções de integridade atuais.
--
-- PROCEDIMENTO OFICIAL OBRIGATÓRIO:
-- 1. Realizar backup completo do banco (pg_dump de schema + dados + auth + RLS)
--    conforme documentado em: docs/BACKUP_AND_STAGING_RUNBOOK.md
-- 2. Executar o diagnóstico somente-leitura:
--    supabase/PRE_MIGRATION_DIAGNOSTIC_READONLY.sql
-- 3. Testar previamente em projeto Supabase separado de homologação (staging) e,
--    somente após aprovação integral, aplicar a migração canônica oficial:
--    supabase/migrations/20261027_canonical_security_and_schema_remediation.sql
-- ==============================================================================

DO $$
BEGIN
  RAISE EXCEPTION
    'EXECUÇÃO BLOQUEADA POR SEGURANÇA: supabase/CORRIGIR_SUPABASE.sql está obsoleto e desativado. '
    'Consulte docs/BACKUP_AND_STAGING_RUNBOOK.md, execute supabase/PRE_MIGRATION_DIAGNOSTIC_READONLY.sql '
    'e utilize exclusivamente supabase/migrations/20261027_canonical_security_and_schema_remediation.sql após homologação em staging.'
    USING ERRCODE = 'P0001';
END $$;
