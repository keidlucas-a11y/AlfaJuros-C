-- =============================================================================
-- AlfaJuros v2 — Diagnóstico do schema REAL de produção (SOMENTE LEITURA)
-- =============================================================================
-- Como usar:
--   1. Supabase → SQL Editor → New query → cole este arquivo inteiro → Run.
--   2. O resultado é uma tabela (secao, conteudo). Clique em "Export → CSV"
--      (ou copie todas as linhas) e me envie.
--
-- Garantias:
--   * A primeira instrução coloca a transação em modo READ ONLY: qualquer
--     tentativa de escrita falharia. Nenhum INSERT/UPDATE/DELETE/DDL aqui.
--   * Consultas que dependem de tabelas/colunas que talvez não existam só são
--     executadas se a coluna existir (senão retornam "n/a"), então o script
--     não quebra em bancos com schema diferente.
--   * Não lê conteúdo pessoal (nomes, CPFs, observações): só contagens,
--     distribuições e metadados.
-- =============================================================================

SET TRANSACTION READ ONLY;

WITH
colset AS (
  SELECT array_agg(table_schema || '.' || table_name || '.' || column_name) AS a
  FROM information_schema.columns
  WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
),
consultas(ordem, nome, requisitos, sql) AS (
  VALUES
  (1, 'migrations_registradas_no_supabase',
     ARRAY['supabase_migrations.schema_migrations.version'],
     $q$SELECT jsonb_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations$q$),
  (2, 'loans_por_status',
     ARRAY['public.loans.status'],
     $q$SELECT jsonb_object_agg(coalesce(status, '(null)'), n) FROM (SELECT status, count(*) n FROM public.loans GROUP BY 1) s$q$),
  (3, 'loans_status_escondido_em_observations',
     ARRAY['public.loans.status', 'public.loans.observations'],
     $q$SELECT jsonb_build_object(
          'cancelado_com_[PERDA]',       count(*) FILTER (WHERE status = 'CANCELADO' AND observations LIKE '%[PERDA]%'),
          'cancelado_com_[RENEGOCIADO]', count(*) FILTER (WHERE status = 'CANCELADO' AND observations LIKE '%[RENEGOCIADO]%'),
          'com_[ACORDO_META:',           count(*) FILTER (WHERE observations LIKE '%[ACORDO_META:%'),
          'contrato_ACD_sem_is_agreement', count(*) FILTER (WHERE contract_number LIKE 'ACD-%' AND NOT coalesce(is_agreement, false))
        ) FROM public.loans$q$),
  (4, 'loans_colunas_de_acordo_preenchidas',
     ARRAY['public.loans.is_agreement', 'public.loans.capital_in_circulation', 'public.loans.original_loan_id'],
     $q$SELECT jsonb_build_object(
          'is_agreement_true', count(*) FILTER (WHERE is_agreement),
          'capital_in_circulation_preenchido', count(*) FILTER (WHERE capital_in_circulation IS NOT NULL),
          'original_loan_id_preenchido', count(*) FILTER (WHERE original_loan_id IS NOT NULL)
        ) FROM public.loans$q$),
  (5, 'loans_soft_delete',
     ARRAY['public.loans.deleted_at'],
     $q$SELECT jsonb_build_object('excluidos', count(*) FILTER (WHERE deleted_at IS NOT NULL), 'ativos', count(*) FILTER (WHERE deleted_at IS NULL)) FROM public.loans$q$),
  (6, 'loans_multa_juros_por_contrato_top20',
     ARRAY['public.loans.overdue_daily_fine', 'public.loans.overdue_monthly_interest'],
     $q$SELECT jsonb_agg(x) FROM (SELECT overdue_daily_fine AS multa_dia, overdue_monthly_interest AS juros_mes, count(*) n FROM public.loans GROUP BY 1, 2 ORDER BY n DESC LIMIT 20) x$q$),
  (7, 'loans_tipo_e_periodicidade',
     ARRAY['public.loans.interest_type', 'public.loans.periodicity'],
     $q$SELECT jsonb_agg(x) FROM (SELECT interest_type, periodicity, count(*) n FROM public.loans GROUP BY 1, 2 ORDER BY n DESC) x$q$),
  (8, 'loans_soma_parcelas_diferente_do_total',
     ARRAY['public.loans.total_payable', 'public.loan_installments.loan_id', 'public.loan_installments.amount', 'public.loan_installments.status'],
     $q$SELECT jsonb_build_object(
          'contratos_com_diferenca_maior_que_1_centavo', count(*),
          'maior_diferenca', max(abs(i.s - l.total_payable))
        ) FROM public.loans l
        JOIN (SELECT loan_id, sum(amount) s FROM public.loan_installments WHERE status <> 'CANCELADA' GROUP BY 1) i ON i.loan_id = l.id
        WHERE abs(i.s - l.total_payable) > 0.01$q$),
  (9, 'loans_contract_number_duplicado_por_usuario',
     ARRAY['public.loans.contract_number', 'public.loans.user_id'],
     $q$SELECT count(*) FROM (SELECT user_id, contract_number FROM public.loans GROUP BY 1, 2 HAVING count(*) > 1) d$q$),
  (10, 'parcelas_por_status',
     ARRAY['public.loan_installments.status'],
     $q$SELECT jsonb_object_agg(coalesce(status, '(null)'), n) FROM (SELECT status, count(*) n FROM public.loan_installments GROUP BY 1) s$q$),
  (11, 'parcelas_numero_duplicado_no_mesmo_contrato',
     ARRAY['public.loan_installments.loan_id', 'public.loan_installments.number'],
     $q$SELECT count(*) FROM (SELECT loan_id, number FROM public.loan_installments GROUP BY 1, 2 HAVING count(*) > 1) d$q$),
  (12, 'parcelas_pagas_com_valor_menor_que_parcela',
     ARRAY['public.loan_installments.paid_amount', 'public.loan_installments.amount', 'public.loan_installments.status'],
     $q$SELECT count(*) FROM public.loan_installments WHERE status = 'PAGA' AND coalesce(paid_amount, 0) < amount - 0.01$q$),
  (13, 'parcelas_campos_de_multa',
     ARRAY['public.loan_installments.fine_paid_days', 'public.loan_installments.fine_waived_days', 'public.loan_installments.interest_paid_amount'],
     $q$SELECT jsonb_build_object(
          'com_fine_paid_days', count(*) FILTER (WHERE fine_paid_days > 0),
          'com_fine_waived_days', count(*) FILTER (WHERE fine_waived_days > 0),
          'com_interest_paid', count(*) FILTER (WHERE interest_paid_amount > 0),
          'ids_inst_reneg', count(*) FILTER (WHERE id::text LIKE '%inst_reneg_%')
        ) FROM public.loan_installments$q$),
  (14, 'parcelas_tipo_da_coluna_due_date',
     ARRAY['public.loan_installments.due_date'],
     $q$SELECT to_jsonb(data_type) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'loan_installments' AND column_name = 'due_date'$q$),
  (15, 'pagamentos_por_tipo',
     ARRAY['public.payments.payment_type'],
     $q$SELECT jsonb_object_agg(coalesce(payment_type, '(null)'), n) FROM (SELECT payment_type, count(*) n FROM public.payments GROUP BY 1) s$q$),
  (16, 'pagamentos_idempotency_key_duplicada',
     ARRAY['public.payments.idempotency_key'],
     $q$SELECT count(*) FROM (SELECT idempotency_key FROM public.payments WHERE idempotency_key IS NOT NULL GROUP BY 1 HAVING count(*) > 1) d$q$),
  (17, 'pagamentos_receipt_number_duplicado',
     ARRAY['public.payments.receipt_number'],
     $q$SELECT count(*) FROM (SELECT receipt_number FROM public.payments WHERE receipt_number IS NOT NULL GROUP BY 1 HAVING count(*) > 1) d$q$),
  (18, 'orfaos',
     ARRAY['public.loan_installments.loan_id', 'public.payments.loan_id', 'public.loans.client_id', 'public.cash_transactions.loan_id'],
     $q$SELECT jsonb_build_object(
          'parcelas_sem_contrato',  (SELECT count(*) FROM public.loan_installments i WHERE NOT EXISTS (SELECT 1 FROM public.loans l WHERE l.id = i.loan_id)),
          'pagamentos_sem_contrato', (SELECT count(*) FROM public.payments p WHERE p.loan_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.loans l WHERE l.id = p.loan_id)),
          'contratos_sem_cliente',  (SELECT count(*) FROM public.loans l WHERE l.client_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clients c WHERE c.id = l.client_id)),
          'caixa_com_loan_inexistente', (SELECT count(*) FROM public.cash_transactions t WHERE t.loan_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.loans l WHERE l.id = t.loan_id))
        )$q$),
  (19, 'caixa_por_tipo_categoria_origem',
     ARRAY['public.cash_transactions.type', 'public.cash_transactions.category', 'public.cash_transactions.origin'],
     $q$SELECT jsonb_agg(x) FROM (SELECT type, category, origin, count(*) n FROM public.cash_transactions GROUP BY 1, 2, 3 ORDER BY n DESC) x$q$),
  (20, 'clientes_valores_padrao_e_cpf_ficticio',
     ARRAY['public.clients.cpf', 'public.clients.internal_score', 'public.clients.credit_limit'],
     $q$SELECT jsonb_build_object(
          'cpf_ficticio_S-CPF', count(*) FILTER (WHERE cpf LIKE 'S-CPF-%'),
          'cpf_zerado', count(*) FILTER (WHERE regexp_replace(coalesce(cpf, ''), '\D', '', 'g') IN ('', '00000000000')),
          'score_750', count(*) FILTER (WHERE internal_score = 750),
          'limite_10000', count(*) FILTER (WHERE credit_limit = 10000),
          'total', count(*)
        ) FROM public.clients$q$),
  (21, 'loans_client_cpf_zerado',
     ARRAY['public.loans.client_cpf'],
     $q$SELECT count(*) FROM public.loans WHERE client_cpf = '00000000000'$q$),
  (22, 'brique_vendas_com_BRIQUE_META',
     ARRAY['public.brique_sales.notes'],
     $q$SELECT jsonb_build_object('com_meta', count(*) FILTER (WHERE notes LIKE '%[BRIQUE_META:%'), 'total', count(*)) FROM public.brique_sales$q$),
  (23, 'settings_regras_de_atraso',
     ARRAY['public.settings.daily_fine', 'public.settings.monthly_interest'],
     $q$SELECT jsonb_agg(x) FROM (SELECT daily_fine, monthly_interest, count(*) n FROM public.settings GROUP BY 1, 2 ORDER BY n DESC) x$q$),
  (24, 'settings_base_de_calculo_dos_juros',
     ARRAY['public.settings.interest_calculation_base'],
     $q$SELECT jsonb_object_agg(coalesce(interest_calculation_base, '(null)'), n) FROM (SELECT interest_calculation_base, count(*) n FROM public.settings GROUP BY 1) s$q$),
  (25, 'profiles_por_papel',
     ARRAY['public.profiles.role'],
     $q$SELECT jsonb_object_agg(coalesce(role, '(null)'), n) FROM (SELECT role, count(*) n FROM public.profiles GROUP BY 1) s$q$),
  (26, 'assinaturas_por_status_e_provedor',
     ARRAY['public.subscriptions.status', 'public.subscriptions.provider'],
     $q$SELECT jsonb_agg(x) FROM (SELECT status, provider, count(*) n FROM public.subscriptions GROUP BY 1, 2 ORDER BY n DESC) x$q$),
  (27, 'webhook_events_por_status',
     ARRAY['public.webhook_events.status'],
     $q$SELECT jsonb_object_agg(coalesce(status, '(null)'), n) FROM (SELECT status, count(*) n FROM public.webhook_events GROUP BY 1) s$q$),
  (28, 'storage_buckets',
     ARRAY['storage.buckets.id'],
     $q$SELECT jsonb_agg(jsonb_build_object('id', id, 'public', public)) FROM storage.buckets$q$),
  (29, 'legacy_unowned_records_backup',
     ARRAY['public.legacy_unowned_records_backup.id'],
     $q$SELECT count(*) FROM public.legacy_unowned_records_backup$q$)
),
dados AS (
  SELECT 100 + ordem AS ordem,
         'dados.' || nome AS secao,
         CASE
           WHEN requisitos <@ (SELECT a FROM colset) THEN
             convert_from(
               decode(
                 (xpath('/row/j/text()',
                    query_to_xml(
                      'SELECT encode(convert_to(coalesce((' || sql || ')::text, ''null''), ''UTF8''), ''base64'') AS j',
                      true, true, '')))[1]::text,
                 'base64'),
               'UTF8')::jsonb
           ELSE to_jsonb('n/a: tabela ou coluna ausente (' || array_to_string(requisitos, ', ') || ')')
         END AS conteudo
  FROM consultas
),
catalogo AS (
  SELECT 1 AS ordem, 'versao_postgres' AS secao, to_jsonb(version()) AS conteudo

  UNION ALL
  SELECT 2, 'tabelas_e_colunas',
    (SELECT jsonb_object_agg(table_name, cols)
       FROM (SELECT c.table_name,
                    jsonb_agg(jsonb_build_object(
                      'coluna', c.column_name,
                      'tipo', c.data_type,
                      'nulo', c.is_nullable,
                      'default', c.column_default) ORDER BY c.ordinal_position) AS cols
               FROM information_schema.columns c
               JOIN information_schema.tables t
                 ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
              WHERE c.table_schema = 'public'
              GROUP BY c.table_name) s)

  UNION ALL
  SELECT 3, 'contagem_de_linhas',
    (SELECT jsonb_object_agg(t.table_name,
              (xpath('/row/n/text()',
                 query_to_xml(format('SELECT count(*) AS n FROM public.%I', t.table_name), true, true, '')))[1]::text::bigint)
       FROM information_schema.tables t
      WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE')

  UNION ALL
  SELECT 4, 'linhas_sem_dono_user_id_nulo',
    (SELECT jsonb_object_agg(c.table_name,
              (xpath('/row/n/text()',
                 query_to_xml(format('SELECT count(*) AS n FROM public.%I WHERE user_id IS NULL', c.table_name), true, true, '')))[1]::text::bigint)
       FROM information_schema.columns c
       JOIN information_schema.tables t
         ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
      WHERE c.table_schema = 'public' AND c.column_name = 'user_id')

  UNION ALL
  SELECT 5, 'formato_dos_ids',
    (SELECT jsonb_object_agg(c.table_name,
              (xpath('/row/n/text()',
                 query_to_xml(format(
                   'SELECT count(*) FILTER (WHERE id::text ~* ''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'') || ''_uuid / '' || count(*) FILTER (WHERE id::text !~* ''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'') || ''_texto'' AS n FROM public.%I',
                   c.table_name), true, true, '')))[1]::text)
       FROM information_schema.columns c
       JOIN information_schema.tables t
         ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
      WHERE c.table_schema = 'public' AND c.column_name = 'id')

  UNION ALL
  SELECT 6, 'rls_por_tabela',
    (SELECT jsonb_object_agg(c.relname, jsonb_build_object('rls', c.relrowsecurity, 'force', c.relforcerowsecurity))
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r')

  UNION ALL
  SELECT 7, 'policies',
    (SELECT jsonb_agg(jsonb_build_object(
              'tabela', tablename, 'policy', policyname, 'cmd', cmd, 'roles', roles,
              'using', qual, 'with_check', with_check) ORDER BY tablename, policyname)
       FROM pg_policies WHERE schemaname = 'public')

  UNION ALL
  SELECT 8, 'constraints',
    (SELECT jsonb_agg(jsonb_build_object(
              'tabela', conrelid::regclass::text, 'nome', conname, 'tipo', contype,
              'validada', convalidated, 'def', pg_get_constraintdef(oid)) ORDER BY conrelid::regclass::text, conname)
       FROM pg_constraint WHERE connamespace = 'public'::regnamespace)

  UNION ALL
  SELECT 9, 'indices',
    (SELECT jsonb_agg(jsonb_build_object('tabela', tablename, 'indice', indexname, 'def', indexdef) ORDER BY tablename, indexname)
       FROM pg_indexes WHERE schemaname = 'public')

  UNION ALL
  SELECT 10, 'funcoes_public',
    (SELECT jsonb_agg(jsonb_build_object(
              'nome', p.proname,
              'args', pg_get_function_identity_arguments(p.oid),
              'retorno', pg_get_function_result(p.oid),
              'security_definer', p.prosecdef,
              'md5_corpo', md5(p.prosrc),
              'tamanho_corpo', length(p.prosrc)) ORDER BY p.proname)
       FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.prokind = 'f')

  UNION ALL
  SELECT 11, 'triggers',
    (SELECT jsonb_agg(jsonb_build_object(
              'tabela', c.relname, 'trigger', tg.tgname,
              'funcao', tg.tgfoid::regproc::text, 'habilitado', tg.tgenabled) ORDER BY c.relname, tg.tgname)
       FROM pg_trigger tg JOIN pg_class c ON c.oid = tg.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND NOT tg.tgisinternal)

  UNION ALL
  SELECT 12, 'tabelas_no_realtime',
    (SELECT jsonb_agg(tablename ORDER BY tablename)
       FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public')

  UNION ALL
  SELECT 13, 'grants_anon_authenticated',
    (SELECT jsonb_agg(jsonb_build_object('tabela', table_name, 'role', grantee, 'privilegios', privs) ORDER BY table_name, grantee)
       FROM (SELECT table_name, grantee, string_agg(privilege_type, ',' ORDER BY privilege_type) AS privs
               FROM information_schema.role_table_grants
              WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated')
              GROUP BY 1, 2) g)
)
SELECT secao, conteudo
FROM (SELECT * FROM catalogo UNION ALL SELECT * FROM dados) r
ORDER BY ordem;
