# Runbook de Backup Integral (`pg_dump`) e Homologação em Staging — AlfaJuros

Este documento define o procedimento obrigatório de segurança operacional **antes de qualquer alteração no banco de dados Supabase de produção** (`P-10`).

---

## 1. Diferença Crítica: Backup `.zip` do Aplicativo vs. Backup Integral `pg_dump`

> **ATENÇÃO:** O backup `.zip` gerado na interface do AlfaJuros (`src/lib/fortecredBackup.ts`) **NÃO substitui** o backup integral do banco PostgreSQL antes de uma migração.

| Escopo / Item | Backup `.zip` do App (`fortecredBackup.ts`) | Backup Integral PostgreSQL (`pg_dump`) |
| :--- | :--- | :--- |
| Dados operacionais da conta logada (`user_id = auth.uid()`) | Sim | Sim (todas as empresas/contas simultaneamente) |
| Registros antigos sem proprietário (`user_id IS NULL`) | **NÃO** (filtrados por isolamento multi-tenant) | **SIM** |
| Dados de todas as empresas cadastradas na plataforma | **NÃO** (apenas a conta autenticada no navegador) | **SIM** |
| Esquema DDL (tabelas, tipos `UUID`/`TEXT`, defaults, `CHECK`s) | **NÃO** | **SIM** |
| Políticas RLS, `FORCE ROW LEVEL SECURITY` e `GRANT`/`REVOKE` | **NÃO** | **SIM** |
| Funções RPC `SECURITY DEFINER`, triggers e índices | **NÃO** | **SIM** |
| Tabelas `auth.users` e `auth.identities` | **NÃO** | **SIM** |
| Tabelas `subscriptions`, `webhook_events`, `legacy_unowned_records_backup` | **NÃO** | **SIM** |
| Tabelas `collection_templates` e `collection_automation_settings` | **NÃO** | **SIM** |

**Regra absoluta:** Jamais aplique `supabase/migrations/20261027_canonical_security_and_schema_remediation.sql` em produção sem possuir um arquivo `pg_dump` íntegro, recém-gerado e **testado em restauração** em ambiente separado.

---

## 2. Passo 1 — Gerar Backup Integral (`pg_dump`) Fora do App

Execute os comandos abaixo a partir de uma máquina administrativa segura com `postgresql-client` (mesma versão principal do Postgres do projeto Supabase, ex.: PostgreSQL 15/17), utilizando a **Connection String Direta / Session Pooler (porta 5432)** obtida em `Supabase Dashboard -> Connect -> Direct connection`:

```bash
# Defina a data/hora do snapshot e a URL de conexão (NUNCA salve a senha no repositório Git!)
export SNAPSHOT_TS="$(date -u +%Y%m%dT%H%M%SZ)"
export SUPABASE_DB_URL="postgresql://postgres:<SENHA_DO_BANCO>@db.<PROJECT_REF>.supabase.co:5432/postgres"

# 1. Dump binário completo (formato custom comprimido, ideal para pg_restore seletivo ou total)
pg_dump "${SUPABASE_DB_URL}" \
  --format=custom \
  --compress=9 \
  --no-owner \
  --schema=public \
  --schema=auth \
  --file="alfajuros_full_backup_${SNAPSHOT_TS}.dump"

# 2. Dump em SQL legível apenas de esquema (DDL, funções, triggers, políticas RLS, índices e grants)
pg_dump "${SUPABASE_DB_URL}" \
  --schema-only \
  --schema=public \
  --schema=auth \
  --file="alfajuros_schema_only_${SNAPSHOT_TS}.sql"

# 3. Gerar e registrar checksum SHA-256 dos artefatos de backup
sha256sum "alfajuros_full_backup_${SNAPSHOT_TS}.dump" "alfajuros_schema_only_${SNAPSHOT_TS}.sql" \
  > "alfajuros_backup_${SNAPSHOT_TS}.sha256"
```

### Validação Obrigatória do Arquivo de Dump
```bash
# Confirmar que o catálogo interno do .dump lista tabelas, dados, funções, triggers e políticas
pg_restore --list "alfajuros_full_backup_${SNAPSHOT_TS}.dump" | head -n 60
sha256sum --check "alfajuros_backup_${SNAPSHOT_TS}.sha256"
```

> **Complemento para Supabase Storage:** Caso utilize o bucket privado `backups` no Supabase Storage, faça também o download dos objetos do bucket via Supabase CLI ou painel administrativo antes da janela de manutenção.

---

## 3. Passo 2 — Executar o Diagnóstico Somente-Leitura (`PRE_MIGRATION_DIAGNOSTIC_READONLY.sql`)

Antes de aplicar qualquer migração:

1. Abra o arquivo `supabase/PRE_MIGRATION_DIAGNOSTIC_READONLY.sql` (v2.1).
2. Execute cada uma das **10 consultas `SELECT`** (ou em conjunto em ferramenta que exiba múltiplos result sets, desativando o limite automático de 100 linhas no SQL Editor: selecione **"No limit"**).
3. Este diagnóstico é 100% somente-leitura (zero DDL/DML/`SET`) e **não aborta caso alguma tabela ou coluna não exista** no banco alvo.
4. Confira obrigatoriamente nos resultados:
   - **Seção 1:** Quais das 21 tabelas esperadas retornam `status_tabela = 'AUSENTE'` ou `status_user_id = 'COLUNA_USER_ID_AUSENTE'`.
   - **Seção 2:** Tipos reais (`data_type` / `udt_name`) de `id`, `user_id`, `company_id`, `client_id`, `loan_id`, `installment_id`, `product_id`, `sale_id` e `backup_id` (confirmando onde há `text` vs `uuid`).
   - **Seção 3:** Contagem exata de registros `registros_sem_proprietario` (`user_id IS NULL`) por tabela e quantos `company_id` distintos existem.
   - **Seção 4:** Quantos registros sem `user_id` são recuperáveis deterministicamente por FK unívoca versus quantos exigirão revisão manual em `public.legacy_unowned_records_backup` (`PENDING_MANUAL_REVIEW` ou conflito entre pais).
   - **Seção 5:** Existência de CPFs duplicados na mesma empresa, `subscriptions` duplicadas por `user_id`, `payments` com `(user_id, idempotency_key)` duplicados ou IDs fixos repetidos em `collection_templates` / `collection_automation_settings`.
   - **Seção 6 a 10:** Constraints, FKs, índices únicos globais legados (como `clients_cpf_key` ou `idx_payments_idempotency_key`), políticas RLS com `USING (true)` / `OR user_id IS NULL`, triggers e funções `SECURITY DEFINER`.

---

## 4. Passo 3 — Homologação Completa em Ambiente de Staging

1. Crie um projeto **Supabase de Staging** separado (ou instância local via `supabase start`).
2. Restaure o dump de produção no ambiente de Staging:
   ```bash
   export STAGING_DB_URL="postgresql://postgres:<SENHA_STAGING>@db.<STAGING_REF>.supabase.co:5432/postgres"
   pg_restore --clean --if-exists --no-owner --dbname="${STAGING_DB_URL}" "alfajuros_full_backup_${SNAPSHOT_TS}.dump"
   ```
3. Aplique `supabase/migrations/20261027_canonical_security_and_schema_remediation.sql` (v2.1) **exclusivamente no Staging** e verifique:
   - Ausência total de erros SQL durante a transação `BEGIN ... COMMIT`.
   - Consulta de conferência pós-migração:
     ```sql
     SELECT resolution_status, source_table, count(*)
     FROM public.legacy_unowned_records_backup
     GROUP BY resolution_status, source_table
     ORDER BY resolution_status, source_table;
     ```
   - Verificar se registros em `DUPLICATE_CPF_REVIEW`, `DUPLICATE_SUBSCRIPTION_REVIEW`, `DUPLICATE_IDEMPOTENCY_REVIEW` ou `PENDING_MANUAL_REVIEW` foram preservados e documentados sem perda.
4. Execute a bateria funcional em Staging com **duas contas de teste distintas (Empresa A e Empresa B)**:
   - Criar conta nova (Empresa B) -> confirmar que o Dashboard inicia com todos os indicadores em `R$ 0,00` e zero empréstimos/clientes.
   - Confirmar que `ensure_user_trial` cria o período de teste de 5 dias e `check_user_access` libera o acesso.
   - Cadastrar cliente, empréstimo, pagamento parcial, quitação e produto/venda Brique na Empresa A -> confirmar que a Empresa B não visualiza nem consegue alterar nenhum ID da Empresa A via API REST/SDK.
   - Testar personalização de modelos de cobrança (`collection_templates`) e automação (`collection_automation_settings`) nas duas empresas sem colisão de chave primária.
   - Fazer deploy de `cakto-webhook` em Staging com `CAKTO_WEBHOOK_TOKEN` configurado e testar:
     - Requisição sem token -> deve retornar `HTTP 401`.
     - Compra aprovada com `?sck=campanha_teste` (não-UUID) -> deve conciliar pelo e-mail sem erro `22P02` e gravar `provider`, `billing_cycle`, `access_type` e `amount` em `subscriptions`.
     - Compra aprovada antes do cadastro -> deve gravar `status = 'pending_user_signup'` e ativar a assinatura somente após confirmação do e-mail da conta recém-criada.
     - Evento de reembolso (`refund`) -> deve cancelar imediatamente o acesso em `subscriptions`.

---

## 5. Plano de Rollback (Contingência)

Caso qualquer anomalia seja detectada durante a homologação ou janela de manutenção:
1. Como toda a migração canônica está encapsulada em `BEGIN; ... COMMIT;`, qualquer falha de execução SQL reverte automaticamente a transação sem efeitos parciais.
2. Se for necessário reverter após o `COMMIT`, coloque a aplicação em modo de manutenção, gere um novo `pg_dump` do estado pós-incidente para perícia (nunca sobrescreva o dump pré-migração) e restaure o artefato `alfajuros_full_backup_${SNAPSHOT_TS}.dump` validado no Passo 1.
