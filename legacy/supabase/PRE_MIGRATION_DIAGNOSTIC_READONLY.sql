-- ==============================================================================
-- DIAGNÓSTICO PRÉ-MIGRAÇÃO SOMENTE LEITURA (READ-ONLY) — AlfaJuros SaaS (v2.1)
-- ==============================================================================
-- REGRAS DE SEGURANÇA COMPROVÁVEIS DESTE ARQUIVO:
-- 1. Contém EXCLUSIVAMENTE instruções SELECT (zero DDL, zero DML, zero DO $$,
--    zero SET/ALTER SYSTEM/configuração). Não cria, não altera e não exclui nada.
-- 2. Resiliente a tabelas e colunas ausentes: NENHUMA consulta referencia
--    estaticamente "FROM public.<tabela>". Toda leitura dinâmica de dados usa
--    query_to_xml(...) protegida por verificação prévia em information_schema,
--    evitando abortar o diagnóstico com erro 42P01 (relation does not exist) ou
--    42703 (column does not exist).
-- 3. Quando uma tabela ou coluna esperada não existir no banco inspecionado,
--    o resultado registra explicitamente NAO_VERIFICADO_TABELA_AUSENTE ou
--    NAO_VERIFICADO_COLUNA_AUSENTE.
-- 4. No Supabase SQL Editor, selecione "No limit" (ou execute cada bloco SELECT
--    individualmente) para visualizar todas as abas/resultados sem truncamento.
-- ==============================================================================

-- ==============================================================================
-- 1. INVENTÁRIO DAS 21 TABELAS ESPERADAS, STATUS DE RLS E COLUNAS DE PROPRIEDADE
-- ==============================================================================
WITH expected_tables(table_name, expected_owner_col, expects_company_id) AS (
  VALUES
    ('profiles',                       'id',                 true),
    ('subscriptions',                  'user_id',            false),
    ('webhook_events',                 '<service_only>',     false),
    ('clients',                        'user_id',            true),
    ('loans',                          'user_id',            true),
    ('loan_installments',              'user_id',            true),
    ('payments',                       'user_id',            true),
    ('collections',                    'user_id',            true),
    ('cash_transactions',              'user_id',            true),
    ('brique_products',                'user_id',            true),
    ('brique_sales',                   'user_id',            true),
    ('audit_logs',                     'user_id',            false),
    ('settings',                       'user_id',            false),
    ('collection_templates',           'user_id',            false),
    ('collection_automation_settings', 'user_id',            false),
    ('notifications',                  'user_id',            false),
    ('notification_settings',          'user_id',            false),
    ('backups',                        'created_by_user_id', false),
    ('backup_settings',                'user_id',            false),
    ('backup_logs',                    'user_id',            false),
    ('legacy_unowned_records_backup',  '<quarantine_only>',  false)
)
SELECT
  e.table_name,
  (c.oid IS NOT NULL) AS table_exists,
  CASE
    WHEN c.oid IS NULL THEN 'NAO_VERIFICADO_TABELA_AUSENTE'
    WHEN e.expected_owner_col IN ('<service_only>', '<quarantine_only>') THEN 'OK_TABELA_RESTRITA_SERVIDOR'
    WHEN owner_col.column_name IS NULL THEN 'ALERTA_COLUNA_PROPRIETARIO_AUSENTE (' || e.expected_owner_col || ')'
    ELSE 'OK_VERIFICADA'
  END AS diagnostic_status,
  COALESCE(c.relrowsecurity, false) AS rls_enabled,
  COALESCE(c.relforcerowsecurity, false) AS rls_forced,
  CASE WHEN c.oid IS NOT NULL THEN pg_get_userbyid(c.relowner) ELSE NULL END AS table_owner,
  e.expected_owner_col,
  owner_col.data_type AS owner_col_type,
  owner_col.is_nullable AS owner_col_nullable,
  (comp_col.column_name IS NOT NULL) AS has_company_id,
  comp_col.data_type AS company_id_type,
  comp_col.column_default AS company_id_default
FROM expected_tables e
LEFT JOIN pg_namespace n
  ON n.nspname = 'public'
LEFT JOIN pg_class c
  ON c.relnamespace = n.oid
 AND c.relname = e.table_name
 AND c.relkind IN ('r', 'p')
LEFT JOIN information_schema.columns owner_col
  ON owner_col.table_schema = 'public'
 AND owner_col.table_name = e.table_name
 AND owner_col.column_name = e.expected_owner_col
LEFT JOIN information_schema.columns comp_col
  ON comp_col.table_schema = 'public'
 AND comp_col.table_name = e.table_name
 AND comp_col.column_name = 'company_id'
ORDER BY e.table_name;

-- ==============================================================================
-- 2. CONFERÊNCIA DE TIPOS DE COLUNAS CRÍTICAS (IDs, FKs, PAGAMENTOS, ASSINATURAS)
--    Registra explicitamente colunas e tabelas ausentes sem falhar.
-- ==============================================================================
WITH expected_columns(table_name, column_name, expected_purpose) AS (
  VALUES
    ('profiles',                       'id',                       'PK / FK auth.users'),
    ('profiles',                       'role',                     'Controle administrativo'),
    ('profiles',                       'company_id',               'Isolamento de empresa'),
    ('subscriptions',                  'id',                       'PK assinatura'),
    ('subscriptions',                  'user_id',                  'Proprietário da assinatura'),
    ('subscriptions',                  'provider',                 'Provedor (cakto/asaas/manual)'),
    ('subscriptions',                  'provider_customer_email',  'E-mail do comprador'),
    ('subscriptions',                  'provider_order_id',        'ID do pedido Cakto'),
    ('subscriptions',                  'provider_transaction_id',  'ID da transação Cakto'),
    ('subscriptions',                  'plan',                     'Plano normalizado'),
    ('subscriptions',                  'plan_type',                'Tipo de plano Cakto'),
    ('subscriptions',                  'billing_cycle',            'Ciclo de cobrança'),
    ('subscriptions',                  'access_type',              'subscription / lifetime'),
    ('subscriptions',                  'status',                   'Status da assinatura'),
    ('webhook_events',                 'event_id',                 'Chave única de idempotência'),
    ('webhook_events',                 'status',                   'Estado de processamento'),
    ('webhook_events',                 'processed',                'Flag booleana de conclusão'),
    ('clients',                        'id',                       'PK cliente (TEXT ou UUID)'),
    ('clients',                        'user_id',                  'Proprietário multi-tenant'),
    ('clients',                        'company_id',               'Identificador de empresa'),
    ('clients',                        'cpf',                      'Documento único por conta'),
    ('clients',                        'status',                   'Status cadastral'),
    ('loans',                          'id',                       'PK contrato (TEXT ou UUID)'),
    ('loans',                          'user_id',                  'Proprietário multi-tenant'),
    ('loans',                          'company_id',               'Identificador de empresa'),
    ('loans',                          'client_id',                'FK lógica -> clients.id'),
    ('loans',                          'status',                   'Status do contrato'),
    ('loan_installments',              'id',                       'PK parcela (TEXT ou UUID)'),
    ('loan_installments',              'user_id',                  'Proprietário multi-tenant'),
    ('loan_installments',              'loan_id',                  'FK lógica -> loans.id'),
    ('loan_installments',              'client_id',                'FK lógica -> clients.id'),
    ('loan_installments',              'paid_amount',              'Principal amortizado acumulado'),
    ('loan_installments',              'fine_paid_amount',         'Multa paga acumulada'),
    ('loan_installments',              'interest_paid_amount',     'Juros avulsos pagos'),
    ('loan_installments',              'fine_waived_days',         'Dias de multa abonados'),
    ('loan_installments',              'fine_waived_amount',       'Valor de multa abonado'),
    ('payments',                       'id',                       'PK pagamento (TEXT ou UUID)'),
    ('payments',                       'user_id',                  'Proprietário multi-tenant'),
    ('payments',                       'loan_id',                  'FK lógica -> loans.id'),
    ('payments',                       'installment_id',           'FK lógica -> loan_installments.id'),
    ('payments',                       'idempotency_key',          'Chave de idempotência por conta'),
    ('payments',                       'amount_paid',              'Total recebido em caixa'),
    ('payments',                       'principal_paid',           'Amortização de principal'),
    ('payments',                       'fine_paid',                'Multa paga'),
    ('payments',                       'interest_paid',            'Juros pagos'),
    ('payments',                       'payment_type',             'Modalidade da baixa'),
    ('collections',                    'id',                       'PK cobrança'),
    ('collections',                    'user_id',                  'Proprietário multi-tenant'),
    ('collections',                    'client_id',                'FK lógica -> clients.id'),
    ('collections',                    'loan_id',                  'FK lógica -> loans.id'),
    ('collections',                    'contact_type',             'Canal de contato'),
    ('collections',                    'type',                     'Tipo legado de contato'),
    ('cash_transactions',              'id',                       'PK lançamento caixa (TEXT ou UUID)'),
    ('cash_transactions',              'user_id',                  'Proprietário multi-tenant'),
    ('cash_transactions',              'product_id',               'FK opcional -> brique_products.id'),
    ('cash_transactions',              'sale_id',                  'FK opcional -> brique_sales.id'),
    ('brique_products',                'id',                       'PK produto Brique (UUID ou TEXT legado)'),
    ('brique_products',                'user_id',                  'Proprietário multi-tenant'),
    ('brique_sales',                   'id',                       'PK venda Brique (UUID ou TEXT legado)'),
    ('brique_sales',                   'user_id',                  'Proprietário multi-tenant'),
    ('brique_sales',                   'product_id',               'FK -> brique_products.id (UUID ou TEXT)'),
    ('brique_sales',                   'client_id',                'FK opcional -> clients.id'),
    ('brique_sales',                   'down_payment',             'Entrada de venda parcelada'),
    ('brique_sales',                   'installments',             'JSONB de parcelas do Brique'),
    ('audit_logs',                     'id',                       'PK auditoria'),
    ('audit_logs',                     'user_id',                  'Proprietário multi-tenant'),
    ('settings',                       'id',                       'PK configurações'),
    ('settings',                       'user_id',                  'Proprietário multi-tenant'),
    ('collection_templates',           'id',                       'PK template cobrança'),
    ('collection_templates',           'user_id',                  'Proprietário multi-tenant'),
    ('collection_automation_settings', 'id',                       'PK automação cobrança'),
    ('collection_automation_settings', 'user_id',                  'Proprietário multi-tenant'),
    ('notifications',                  'id',                       'PK notificação'),
    ('notifications',                  'user_id',                  'Proprietário (TEXT ou UUID)'),
    ('notification_settings',          'id',                       'PK config notificações'),
    ('notification_settings',          'user_id',                  'Proprietário (TEXT ou UUID)'),
    ('backups',                        'id',                       'PK catálogo backup'),
    ('backups',                        'created_by_user_id',       'Proprietário do backup'),
    ('backup_settings',                'id',                       'PK config backup'),
    ('backup_settings',                'user_id',                  'Proprietário multi-tenant'),
    ('backup_logs',                    'id',                       'PK log backup'),
    ('backup_logs',                    'user_id',                  'Proprietário multi-tenant'),
    ('backup_logs',                    'backup_id',                'FK opcional -> backups.id'),
    ('legacy_unowned_records_backup',  'backup_id',                'PK quarentena não-destrutiva'),
    ('legacy_unowned_records_backup',  'resolution_status',        'Status de resolução manual/FK')
)
SELECT
  ec.table_name,
  ec.column_name,
  ec.expected_purpose,
  CASE
    WHEN t.table_name IS NULL THEN 'NAO_VERIFICADO_TABELA_AUSENTE'
    WHEN c.column_name IS NULL THEN 'COLUNA_AUSENTE'
    ELSE 'PRESENTE'
  END AS verification_status,
  c.data_type,
  c.udt_name,
  c.is_nullable,
  c.column_default
FROM expected_columns ec
LEFT JOIN information_schema.tables t
  ON t.table_schema = 'public'
 AND t.table_name = ec.table_name
LEFT JOIN information_schema.columns c
  ON c.table_schema = 'public'
 AND c.table_name = ec.table_name
 AND c.column_name = ec.column_name
ORDER BY ec.table_name, ec.column_name;

-- ==============================================================================
-- 3. CONTAGEM DINÂMICA DE REGISTROS TOTAIS, SEM PROPRIETÁRIO E RECUPERÁVEIS POR FK
--    Inspeciona todas as 21 tabelas via query_to_xml somente quando tabela/colunas
--    existem no banco atual. Nunca falha se qualquer tabela ou coluna faltar.
-- ==============================================================================
WITH table_specs(table_name, owner_col, fk_recovery_sql, fk_required_tables_cols) AS (
  VALUES
    ('profiles', 'id', NULL, NULL),
    ('subscriptions', 'user_id', NULL, NULL),
    ('webhook_events', NULL, NULL, NULL),
    ('clients', 'user_id', NULL, NULL),
    (
      'loans',
      'user_id',
      $$SELECT COUNT(*)::bigint AS cnt FROM public.loans l
        WHERE l.user_id IS NULL
          AND l.client_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.clients c
            WHERE c.id::text = l.client_id::text AND c.user_id IS NOT NULL
          )$$,
      ARRAY['loans.client_id', 'clients.id', 'clients.user_id']
    ),
    (
      'loan_installments',
      'user_id',
      $$SELECT COUNT(*)::bigint AS cnt FROM public.loan_installments i
        WHERE i.user_id IS NULL
          AND i.loan_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.loans l
            LEFT JOIN public.clients c ON c.id::text = l.client_id::text
            WHERE l.id::text = i.loan_id::text
              AND COALESCE(l.user_id, c.user_id) IS NOT NULL
          )$$,
      ARRAY['loan_installments.loan_id', 'loans.id', 'loans.user_id', 'loans.client_id', 'clients.id', 'clients.user_id']
    ),
    (
      'payments',
      'user_id',
      $$SELECT COUNT(*)::bigint AS cnt FROM public.payments p
        WHERE p.user_id IS NULL
          AND (
            EXISTS (
              SELECT 1 FROM public.loans l
              LEFT JOIN public.clients c ON c.id::text = l.client_id::text
              WHERE p.loan_id IS NOT NULL
                AND l.id::text = p.loan_id::text
                AND COALESCE(l.user_id, c.user_id) IS NOT NULL
            )
            OR EXISTS (
              SELECT 1 FROM public.loan_installments i
              WHERE p.installment_id IS NOT NULL
                AND i.id::text = p.installment_id::text
                AND i.user_id IS NOT NULL
            )
          )$$,
      ARRAY['payments.loan_id', 'payments.installment_id', 'loans.id', 'loans.user_id', 'loans.client_id', 'clients.id', 'clients.user_id', 'loan_installments.id', 'loan_installments.user_id']
    ),
    (
      'collections',
      'user_id',
      $$SELECT COUNT(*)::bigint AS cnt FROM public.collections col
        WHERE col.user_id IS NULL
          AND (
            EXISTS (SELECT 1 FROM public.loans l WHERE col.loan_id IS NOT NULL AND l.id::text = col.loan_id::text AND l.user_id IS NOT NULL)
            OR EXISTS (SELECT 1 FROM public.clients c WHERE col.client_id IS NOT NULL AND c.id::text = col.client_id::text AND c.user_id IS NOT NULL)
          )$$,
      ARRAY['collections.loan_id', 'collections.client_id', 'loans.id', 'loans.user_id', 'clients.id', 'clients.user_id']
    ),
    (
      'cash_transactions',
      'user_id',
      $$SELECT COUNT(*)::bigint AS cnt FROM public.cash_transactions ct
        WHERE ct.user_id IS NULL
          AND EXISTS (
            SELECT 1 FROM public.payments p
            WHERE p.user_id IS NOT NULL
              AND (('tx_' || p.id::text) = ct.id::text)
          )$$,
      ARRAY['cash_transactions.id', 'payments.id', 'payments.user_id']
    ),
    ('brique_products', 'user_id', NULL, NULL),
    (
      'brique_sales',
      'user_id',
      $$SELECT COUNT(*)::bigint AS cnt FROM public.brique_sales s
        WHERE s.user_id IS NULL
          AND s.product_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.brique_products bp
            WHERE bp.id::text = s.product_id::text AND bp.user_id IS NOT NULL
          )$$,
      ARRAY['brique_sales.product_id', 'brique_products.id', 'brique_products.user_id']
    ),
    ('audit_logs', 'user_id', NULL, NULL),
    ('settings', 'user_id', NULL, NULL),
    ('collection_templates', 'user_id', NULL, NULL),
    ('collection_automation_settings', 'user_id', NULL, NULL),
    ('notifications', 'user_id', NULL, NULL),
    ('notification_settings', 'user_id', NULL, NULL),
    ('backups', 'created_by_user_id', NULL, NULL),
    ('backup_settings', 'user_id', NULL, NULL),
    ('backup_logs', 'user_id', NULL, NULL),
    ('legacy_unowned_records_backup', NULL, NULL, NULL)
),
schema_check AS (
  SELECT
    ts.table_name,
    ts.owner_col,
    ts.fk_recovery_sql,
    EXISTS (
      SELECT 1 FROM information_schema.tables t
      WHERE t.table_schema = 'public' AND t.table_name = ts.table_name
    ) AS table_exists,
    CASE
      WHEN ts.owner_col IS NULL THEN false
      ELSE EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public'
          AND c.table_name = ts.table_name
          AND c.column_name = ts.owner_col
      )
    END AS owner_col_exists,
    CASE
      WHEN ts.fk_required_tables_cols IS NULL THEN false
      ELSE (
        SELECT bool_and(
          EXISTS (
            SELECT 1 FROM information_schema.columns c
            WHERE c.table_schema = 'public'
              AND c.table_name = split_part(req, '.', 1)
              AND c.column_name = split_part(req, '.', 2)
          )
        )
        FROM unnest(ts.fk_required_tables_cols) AS req
      )
    END AS fk_deps_exist
  FROM table_specs ts
),
xml_counts AS (
  SELECT
    sc.*,
    CASE
      WHEN sc.table_exists THEN
        (xpath(
          '/table/row/cnt/text()',
          query_to_xml(format('SELECT COUNT(*)::bigint AS cnt FROM public.%I', sc.table_name), true, false, '')
        ))[1]::text::bigint
      ELSE NULL
    END AS total_rows,
    CASE
      WHEN sc.table_exists AND sc.owner_col IS NOT NULL AND sc.owner_col_exists THEN
        (xpath(
          '/table/row/cnt/text()',
          query_to_xml(
            format(
              'SELECT COUNT(*)::bigint AS cnt FROM public.%I WHERE %I IS NULL OR TRIM(%I::text) = ''''',
              sc.table_name, sc.owner_col, sc.owner_col
            ),
            true, false, ''
          )
        ))[1]::text::bigint
      ELSE NULL
    END AS unowned_rows,
    CASE
      WHEN sc.table_exists AND sc.owner_col_exists AND sc.fk_deps_exist AND sc.fk_recovery_sql IS NOT NULL THEN
        (xpath('/table/row/cnt/text()', query_to_xml(sc.fk_recovery_sql, true, false, '')))[1]::text::bigint
      WHEN sc.table_exists AND sc.owner_col_exists AND sc.fk_recovery_sql IS NULL THEN 0::bigint
      ELSE NULL
    END AS recoverable_by_fk
  FROM schema_check sc
)
SELECT
  table_name AS tabela,
  CASE
    WHEN NOT table_exists THEN 'NAO_VERIFICADO_TABELA_AUSENTE'
    WHEN owner_col IS NULL THEN 'VERIFICADA_SEM_COLUNA_TENANT_DIRETA'
    WHEN NOT owner_col_exists THEN 'NAO_VERIFICADO_COLUNA_AUSENTE (' || owner_col || ')'
    WHEN fk_recovery_sql IS NOT NULL AND NOT fk_deps_exist THEN 'PARCIAL_DEPENDENCIA_FK_AUSENTE'
    ELSE 'VERIFICADA_COMPLETA'
  END AS status_verificacao,
  total_rows AS total_registros,
  unowned_rows AS sem_proprietario,
  recoverable_by_fk AS recuperaveis_por_fk,
  CASE
    WHEN unowned_rows IS NOT NULL AND recoverable_by_fk IS NOT NULL
    THEN GREATEST(0, unowned_rows - recoverable_by_fk)
    ELSE unowned_rows
  END AS exigem_revisao_manual
FROM xml_counts
ORDER BY table_name;

-- ==============================================================================
-- 4. DETECÇÃO DE DUPLICIDADES E COMPARTILHAMENTO DE company_id PLACEHOLDER
--    (Sem referenciar tabelas ausentes estaticamente)
-- ==============================================================================
WITH dup_checks(check_name, required_cols, query_sql) AS (
  VALUES
    (
      'clients: (user_id, cpf) duplicados na mesma conta',
      ARRAY['clients.user_id', 'clients.cpf'],
      $$SELECT COUNT(*)::bigint AS cnt FROM (
          SELECT user_id, cpf FROM public.clients
          WHERE user_id IS NOT NULL AND cpf IS NOT NULL AND cpf <> '' AND cpf <> '00000000000'
          GROUP BY user_id, cpf HAVING COUNT(*) > 1
        ) d$$
    ),
    (
      'clients: CPF repetido entre contas distintas (bloqueado se clients_cpf_key global existir)',
      ARRAY['clients.user_id', 'clients.cpf'],
      $$SELECT COUNT(*)::bigint AS cnt FROM (
          SELECT cpf FROM public.clients
          WHERE cpf IS NOT NULL AND cpf <> '' AND cpf <> '00000000000'
          GROUP BY cpf HAVING COUNT(DISTINCT user_id) > 1
        ) d$$
    ),
    (
      'subscriptions: múltiplos registros para o mesmo user_id',
      ARRAY['subscriptions.user_id'],
      $$SELECT COUNT(*)::bigint AS cnt FROM (
          SELECT user_id FROM public.subscriptions
          WHERE user_id IS NOT NULL
          GROUP BY user_id HAVING COUNT(*) > 1
        ) d$$
    ),
    (
      'payments: (user_id, idempotency_key) duplicados na mesma conta',
      ARRAY['payments.user_id', 'payments.idempotency_key'],
      $$SELECT COUNT(*)::bigint AS cnt FROM (
          SELECT user_id, idempotency_key FROM public.payments
          WHERE user_id IS NOT NULL AND idempotency_key IS NOT NULL AND idempotency_key <> ''
          GROUP BY user_id, idempotency_key HAVING COUNT(*) > 1
        ) d$$
    ),
    (
      'payments: conflitos globais de idempotency_key entre contas distintas',
      ARRAY['payments.user_id', 'payments.idempotency_key'],
      $$SELECT COUNT(*)::bigint AS cnt FROM (
          SELECT idempotency_key FROM public.payments
          WHERE idempotency_key IS NOT NULL AND idempotency_key <> ''
          GROUP BY idempotency_key HAVING COUNT(DISTINCT user_id) > 1
        ) d$$
    ),
    (
      'collection_templates: IDs de templates padrão sem user_id ou com potencial colisão',
      ARRAY['collection_templates.id', 'collection_templates.user_id'],
      $$SELECT COUNT(*)::bigint AS cnt FROM public.collection_templates
        WHERE id LIKE 'tpl_%'$$
    ),
    (
      'profiles: perfis compartilhando company_id placeholder 00000000-0000-0000-0000-000000000001',
      ARRAY['profiles.company_id'],
      $$SELECT COUNT(*)::bigint AS cnt FROM public.profiles
        WHERE company_id::text = '00000000-0000-0000-0000-000000000001'$$
    )
),
evaluated AS (
  SELECT
    dc.check_name,
    (
      SELECT bool_and(
        EXISTS (
          SELECT 1 FROM information_schema.columns c
          WHERE c.table_schema = 'public'
            AND c.table_name = split_part(req, '.', 1)
            AND c.column_name = split_part(req, '.', 2)
        )
      )
      FROM unnest(dc.required_cols) AS req
    ) AS can_run,
    dc.required_cols,
    dc.query_sql
  FROM dup_checks dc
)
SELECT
  check_name AS verificacao,
  CASE
    WHEN can_run THEN 'VERIFICADO'
    ELSE 'NAO_VERIFICADO_TABELA_OU_COLUNA_AUSENTE (' || array_to_string(required_cols, ', ') || ')'
  END AS status_verificacao,
  CASE
    WHEN can_run THEN (xpath('/table/row/cnt/text()', query_to_xml(query_sql, true, false, '')))[1]::text::bigint
    ELSE NULL
  END AS quantidade_encontrada
FROM evaluated
ORDER BY check_name;

-- ==============================================================================
-- 5. VALORES DISTINTOS EM COLUNAS SUJEITAS A RESTRIÇÕES CHECK
--    (Verifica compatibilidade real dos dados existentes antes da migração)
-- ==============================================================================
WITH enum_targets(label, table_name, col_name) AS (
  VALUES
    ('loans.status',             'loans',             'status'),
    ('loan_installments.status', 'loan_installments', 'status'),
    ('clients.status',           'clients',           'status'),
    ('collections.contact_type', 'collections',       'contact_type'),
    ('collections.type',         'collections',       'type'),
    ('subscriptions.provider',   'subscriptions',     'provider'),
    ('subscriptions.status',     'subscriptions',     'status')
),
checked_targets AS (
  SELECT
    et.*,
    EXISTS (
      SELECT 1 FROM information_schema.tables t
      WHERE t.table_schema = 'public' AND t.table_name = et.table_name
    ) AS table_exists,
    EXISTS (
      SELECT 1 FROM information_schema.columns c
      WHERE c.table_schema = 'public' AND c.table_name = et.table_name AND c.column_name = et.col_name
    ) AS col_exists
  FROM enum_targets et
),
xml_docs AS (
  SELECT
    ct.label,
    ct.table_exists,
    ct.col_exists,
    CASE
      WHEN ct.table_exists AND ct.col_exists THEN
        query_to_xml(
          format(
            'SELECT COALESCE(%I::text, ''<NULL>'') AS val, COUNT(*)::bigint AS total FROM public.%I GROUP BY %I ORDER BY 1',
            ct.col_name, ct.table_name, ct.col_name
          ),
          true, false, ''
        )
      ELSE NULL
    END AS doc
  FROM checked_targets ct
)
SELECT
  xd.label AS campo,
  CASE
    WHEN NOT xd.table_exists THEN 'NAO_VERIFICADO_TABELA_AUSENTE'
    WHEN NOT xd.col_exists THEN 'NAO_VERIFICADO_COLUNA_AUSENTE'
    ELSE 'VERIFICADO'
  END AS status_verificacao,
  COALESCE((xpath('/row/val/text()', r.row_xml))[1]::text, '<TABELA_VAZIA_OU_AUSENTE>') AS valor_distinto,
  COALESCE((xpath('/row/total/text()', r.row_xml))[1]::text::bigint, 0) AS total_registros
FROM xml_docs xd
LEFT JOIN LATERAL unnest(
  CASE
    WHEN xd.doc IS NOT NULL AND array_length(xpath('/table/row', xd.doc), 1) > 0
    THEN xpath('/table/row', xd.doc)
    ELSE ARRAY[NULL::xml]
  END
) AS r(row_xml) ON TRUE
ORDER BY xd.label, valor_distinto;

-- ==============================================================================
-- 6. ÍNDICES ATUAIS NO SCHEMA PUBLIC (DESTAQUE PARA ÍNDICES ÚNICOS GLOBAIS)
-- ==============================================================================
SELECT
  tablename AS table_name,
  indexname AS index_name,
  (indexdef ILIKE 'CREATE UNIQUE INDEX%') AS is_unique,
  indexdef AS index_definition
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;

-- ==============================================================================
-- 7. CONSTRAINTS ATUAIS (PK, FK, UNIQUE, CHECK) E STATUS DE VALIDAÇÃO
-- ==============================================================================
SELECT
  c.conrelid::regclass::text AS table_name,
  c.conname AS constraint_name,
  CASE c.contype
    WHEN 'p' THEN 'PRIMARY KEY'
    WHEN 'f' THEN 'FOREIGN KEY'
    WHEN 'u' THEN 'UNIQUE'
    WHEN 'c' THEN 'CHECK'
    ELSE c.contype::text
  END AS constraint_type,
  c.convalidated AS is_validated,
  pg_get_constraintdef(c.oid) AS definition
FROM pg_constraint c
WHERE c.connamespace = 'public'::regnamespace
ORDER BY c.conrelid::regclass::text, c.conname;

-- ==============================================================================
-- 8. POLÍTICAS RLS ATIVAS E SINALIZAÇÃO DE POLÍTICAS PERMISSIVAS PERIGOSAS
-- ==============================================================================
SELECT
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  CASE
    WHEN TRIM(COALESCE(qual, '')) ILIKE 'true'
      OR TRIM(COALESCE(with_check, '')) ILIKE 'true'
    THEN 'CRITICO_POLITICA_ABERTA'
    ELSE 'RESTRITA'
  END AS classificacao_risco,
  qual AS using_expression,
  with_check AS with_check_expression
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- ==============================================================================
-- 9. FUNÇÕES EM PUBLIC (SECURITY DEFINER, SEARCH_PATH E PERMISSÕES ACL)
-- ==============================================================================
SELECT
  n.nspname AS schema_name,
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS args,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_settings,
  p.proacl::text AS acl_grants
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
ORDER BY p.proname, pg_get_function_identity_arguments(p.oid);

-- ==============================================================================
-- 10. TRIGGERS ATIVOS EM auth.users E public.*
-- ==============================================================================
SELECT
  ns.nspname AS table_schema,
  cl.relname AS table_name,
  tg.tgname AS trigger_name,
  CASE tg.tgenabled
    WHEN 'O' THEN 'ENABLED'
    WHEN 'D' THEN 'DISABLED'
    WHEN 'R' THEN 'REPLICA'
    WHEN 'A' THEN 'ALWAYS'
    ELSE tg.tgenabled::text
  END AS status,
  pg_get_triggerdef(tg.oid) AS trigger_definition
FROM pg_trigger tg
JOIN pg_class cl ON cl.oid = tg.tgrelid
JOIN pg_namespace ns ON ns.oid = cl.relnamespace
WHERE NOT tg.tgisinternal
  AND (
    (ns.nspname = 'auth' AND cl.relname = 'users')
    OR ns.nspname = 'public'
  )
ORDER BY ns.nspname, cl.relname, tg.tgname;
