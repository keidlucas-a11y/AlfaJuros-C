import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const TENANT_A_UID = '11111111-1111-4111-8111-111111111111';
const TENANT_A_EMAIL = 'conta.alfa@exemplo.com';
const TENANT_B_UID = '22222222-2222-4222-8222-222222222222';
const TENANT_B_EMAIL = 'conta.beta@exemplo.com';
const PAGE2_BUYER_UID = '33333333-3333-4333-8333-333333333333';
const PAGE2_BUYER_EMAIL = 'comprador.pagina2@exemplo.com';

class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  get length() {
    return this.map.size;
  }
  key(index) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  getItem(key) {
    return this.map.has(String(key)) ? this.map.get(String(key)) : null;
  }
  setItem(key, value) {
    this.map.set(String(key), String(value));
  }
  removeItem(key) {
    this.map.delete(String(key));
  }
  clear() {
    this.map.clear();
  }
}

/**
 * Cria um banco Supabase simulado em memória com suporte a:
 * - PK estrito (detectando colisões entre tenants se IDs não forem escopados!)
 * - Simulação opcional de colunas UUID estritas (erro 22P02 para valores não-UUID)
 * - Simulação de service_role para testar cakto-webhook (incluindo paginação real de auth.admin.listUsers)
 */
function createRemediationSandbox(options = {}) {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  let enforceStrictUuidOnBrique = Boolean(options.enforceStrictUuidOnBrique);
  let activeSessionUser = null;
  const missingColumns = new Map(); // table -> Set(columnName)
  const missingTables = new Set();

  const tables = {
    profiles: [],
    subscriptions: [],
    clients: [],
    loans: [],
    loan_installments: [],
    payments: [],
    cash_transactions: [],
    collections: [],
    brique_products: [],
    brique_sales: [],
    audit_logs: [],
    settings: [],
    collection_templates: [],
    collection_automation_settings: [],
    notifications: [],
    notification_settings: [],
    backups: [],
    backup_settings: [],
    backup_logs: [],
    webhook_events: [],
  };

  const authUsers = [];

  const conflictColumnFor = (table, explicitOnConflict) => {
    if (explicitOnConflict) return explicitOnConflict;
    return 'id';
  };

  const ownerColFor = (table) => {
    if (table === 'profiles') return 'id';
    if (table === 'backups') return 'created_by_user_id';
    return 'user_id';
  };

  function makeQueryBuilder(table, isServiceRole = false) {
    const state = {
      op: 'select',
      payload: null,
      upsertConflict: 'id',
      filters: [],
      singleMode: false,
      limitCount: null,
    };

    const builder = {
      select() {
        return builder;
      },
      eq(col, val) {
        if (!isServiceRole && enforceStrictUuidOnBrique && (table === 'brique_products' || table === 'brique_sales') && col === 'id') {
          if (!uuidRegex.test(String(val || ''))) {
            state.uuidError = { code: '22P02', message: `invalid input syntax for type uuid: "${val}"` };
          }
        }
        state.filters.push((r) => r[col] === val);
        return builder;
      },
      ilike(col, pattern) {
        const regexPattern =
          '^' +
          String(pattern)
            .replace(/([.+?^${}()|[\]\\])/g, '\\$1')
            .replace(/\\\\%/g, '__ESCAPED_PCT__')
            .replace(/\\\\_/g, '__ESCAPED_UND__')
            .replace(/%/g, '.*')
            .replace(/_/g, '.')
            .replace(/__ESCAPED_PCT__/g, '%')
            .replace(/__ESCAPED_UND__/g, '_') +
          '$';
        const re = new RegExp(regexPattern, 'i');
        state.filters.push((r) => re.test(String(r[col] || '')));
        return builder;
      },
      in(col, vals) {
        const set = new Set(vals);
        state.filters.push((r) => set.has(r[col]));
        return builder;
      },
      order() {
        return builder;
      },
      limit(n) {
        state.limitCount = n;
        return builder;
      },
      maybeSingle() {
        state.singleMode = true;
        return exec();
      },
      single() {
        state.singleMode = true;
        return exec();
      },
      insert(rows) {
        state.op = 'insert';
        state.payload = Array.isArray(rows) ? rows : [rows];
        return builder;
      },
      upsert(rows, opts) {
        state.op = 'upsert';
        state.payload = Array.isArray(rows) ? rows : [rows];
        state.upsertConflict = conflictColumnFor(table, opts?.onConflict);
        return builder;
      },
      update(patch) {
        state.op = 'update';
        state.payload = patch;
        return builder;
      },
      delete() {
        state.op = 'delete';
        return builder;
      },
      then(resolve, reject) {
        return exec().then(resolve, reject);
      },
    };

    async function exec() {
      if (missingTables.has(table)) {
        return { data: null, error: { code: '42P01', message: `relation "public.${table}" does not exist` } };
      }
      if (state.uuidError) {
        return { data: null, error: state.uuidError };
      }

      const uid = activeSessionUser?.id ?? null;
      if (!isServiceRole && !uid) {
        return { data: null, error: { code: '42501', message: 'permission denied for anon' } };
      }

      const ownerCol = ownerColFor(table);
      const list = tables[table];

      if (state.op === 'select') {
        let rows = isServiceRole ? [...list] : list.filter((r) => r[ownerCol] === uid);
        for (const fn of state.filters) rows = rows.filter(fn);
        if (typeof state.limitCount === 'number') rows = rows.slice(0, state.limitCount);
        const cloned = rows.map((r) => structuredClone(r));
        return { data: state.singleMode ? cloned[0] ?? null : cloned, error: null };
      }

      if (state.op === 'insert' || state.op === 'upsert') {
        const blockedCols = missingColumns.get(table);
        if (blockedCols && blockedCols.size > 0) {
          for (const raw of state.payload) {
            for (const col of blockedCols) {
              if (Object.prototype.hasOwnProperty.call(raw, col)) {
                return {
                  data: null,
                  error: {
                    code: 'PGRST204',
                    message: `Could not find the '${col}' column of '${table}' in the schema cache`,
                  },
                };
              }
            }
          }
        }
        for (const raw of state.payload) {
          if (
            enforceStrictUuidOnBrique &&
            (table === 'brique_products' || table === 'brique_sales')
          ) {
            if (!uuidRegex.test(String(raw.id || ''))) {
              return {
                data: null,
                error: { code: '22P02', message: `invalid input syntax for type uuid: "${raw.id}"` },
              };
            }
            if (table === 'brique_sales' && raw.product_id && !uuidRegex.test(String(raw.product_id))) {
              return {
                data: null,
                error: { code: '22P02', message: `invalid input syntax for type uuid: "${raw.product_id}"` },
              };
            }
          }

          if (table === 'subscriptions' && !uuidRegex.test(String(raw.user_id || ''))) {
            return {
              data: null,
              error: { code: '22P02', message: `invalid input syntax for type uuid: "${raw.user_id}"` },
            };
          }

          const row = structuredClone(raw);
          if (!isServiceRole) {
            if (row[ownerCol] && row[ownerCol] !== uid) {
              return { data: null, error: { code: '42501', message: 'cross-tenant write blocked by RLS' } };
            }
            row[ownerCol] = uid;
          }

          const conflictKey = state.upsertConflict || 'id';
          const existingIdx = list.findIndex((r) => r[conflictKey] !== undefined && r[conflictKey] === row[conflictKey]);

          if (existingIdx >= 0) {
            if (state.op === 'insert') {
              return { data: null, error: { code: '23505', message: `duplicate key value violates unique constraint (${table}.${conflictKey})` } };
            }
            // RLS no UPDATE do UPSERT: um tenant NÃO pode sobrescrever PK pertencente a outro tenant!
            if (!isServiceRole && list[existingIdx][ownerCol] !== uid) {
              return {
                data: null,
                error: {
                  code: '42501',
                  message: `new row violates row-level security policy (PK collision across tenants on ${table}.${conflictKey})`,
                },
              };
            }
            list[existingIdx] = { ...list[existingIdx], ...row };
          } else {
            // Verifica também unicidade secundária de user_id em collection_automation_settings
            if (table === 'collection_automation_settings' && row.user_id) {
              const dupUserIdx = list.findIndex((r) => r.user_id === row.user_id);
              if (dupUserIdx >= 0) {
                list[dupUserIdx] = { ...list[dupUserIdx], ...row };
                continue;
              }
            }
            list.push(row);
          }
        }
        return { data: state.payload, error: null };
      }

      if (state.op === 'update') {
        const updated = [];
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          if (!isServiceRole && item[ownerCol] !== uid) continue;
          if (!state.filters.every((fn) => fn(item))) continue;
          list[i] = { ...item, ...structuredClone(state.payload) };
          updated.push(list[i]);
        }
        return { data: updated, error: null };
      }

      if (state.op === 'delete') {
        const kept = [];
        for (const item of list) {
          const matchesOwner = isServiceRole || item[ownerCol] === uid;
          const matchesFilters = state.filters.every((fn) => fn(item));
          if (matchesOwner && matchesFilters) continue;
          kept.push(item);
        }
        tables[table] = kept;
        return { data: null, error: null };
      }

      return { data: null, error: null };
    }

    return builder;
  }

  const clientMock = {
    auth: {
      async getSession() {
        return { data: { session: activeSessionUser ? { user: activeSessionUser } : null }, error: null };
      },
      async getUser() {
        return { data: { user: activeSessionUser }, error: null };
      },
    },
    from(table) {
      return makeQueryBuilder(table, false);
    },
    storage: {
      from() {
        return {
          async upload() {
            return { data: { path: 'ok' }, error: null };
          },
          async remove() {
            return { data: [], error: null };
          },
        };
      },
    },
    async rpc() {
      return { data: null, error: { code: 'PGRST202', message: 'RPC not mocked' } };
    },
  };

  const serviceRoleClientMock = {
    from(table) {
      return makeQueryBuilder(table, true);
    },
    auth: {
      admin: {
        async getUserById(id) {
          const found = authUsers.find((u) => u.id === id) || null;
          if (!found) {
            return { data: { user: null }, error: { message: 'User not found', status: 404 } };
          }
          return { data: { user: structuredClone(found) }, error: null };
        },
        async listUsers(params = {}) {
          const page = Math.max(1, Number(params.page || 1));
          const perPage = Math.max(1, Number(params.perPage || 50));
          const start = (page - 1) * perPage;
          const slice = authUsers.slice(start, start + perPage).map((u) => structuredClone(u));
          return { data: { users: slice }, error: null };
        },
      },
    },
  };

  /**
   * Simula fielmente a função SQL public.reconcile_pending_cakto_purchase(p_user_id) da migração v2.1
   */
  function simulateReconcilePendingCaktoPurchase(userId) {
    const authUser = authUsers.find((u) => u.id === userId);
    if (!authUser || !authUser.email || !authUser.email_confirmed_at) {
      return false; // Exige e-mail confirmado para impedir sequestro pré-cadastro!
    }
    const normalizedEmail = authUser.email.trim().toLowerCase();
    const pendingIdx = tables.webhook_events.findIndex((we) => {
      if (we.provider !== 'cakto' || we.status !== 'pending_user_signup' || we.processed === true) return false;
      const emailInPayload = String(
        we.payload?.reconciliation?.customer_email || we.payload?.data?.customer?.email || ''
      )
        .trim()
        .toLowerCase();
      if (emailInPayload !== normalizedEmail) return false;
      const orderId = we.payload?.reconciliation?.provider_order_id || we.event_id;
      const wasRefunded = tables.webhook_events.some(
        (r) => r.status === 'refunded' && (r.event_id === we.event_id || r.event_id === orderId)
      );
      return !wasRefunded;
    });

    if (pendingIdx < 0) return false;
    const evt = tables.webhook_events[pendingIdx];
    const rec = evt.payload.reconciliation;

    const existingSubIdx = tables.subscriptions.findIndex((s) => s.user_id === userId);
    const subRow = {
      user_id: userId,
      provider: 'cakto',
      provider_customer_id: rec.provider_customer_id,
      provider_order_id: rec.provider_order_id,
      provider_transaction_id: rec.provider_transaction_id,
      provider_customer_email: normalizedEmail,
      cakto_customer_id: rec.provider_customer_id,
      plan_id: rec.plan_id,
      plan_type: rec.plan_type,
      plan: rec.plan,
      billing_cycle: rec.billing_cycle,
      access_type: rec.access_type,
      status: 'active',
      amount: rec.amount,
      currency: 'BRL',
      expires_at: rec.expires_at,
      cancel_at_period_end: false,
      updated_at: new Date().toISOString(),
    };
    if (existingSubIdx >= 0) {
      tables.subscriptions[existingSubIdx] = { ...tables.subscriptions[existingSubIdx], ...subRow };
    } else {
      tables.subscriptions.push(subRow);
    }

    tables.webhook_events[pendingIdx] = {
      ...evt,
      status: 'completed',
      processed: true,
      processed_at: new Date().toISOString(),
    };
    return true;
  }

  return {
    tables,
    authUsers,
    clientMock,
    serviceRoleClientMock,
    simulateReconcilePendingCaktoPurchase,
    setSession(id, email, appMetadata = undefined) {
      activeSessionUser = id
        ? {
            id,
            email,
            app_metadata: appMetadata !== undefined ? appMetadata : {},
          }
        : null;
    },
    setStrictUuidOnBrique(flag) {
      enforceStrictUuidOnBrique = Boolean(flag);
    },
    setMissingColumns(table, cols) {
      if (!cols || cols.length === 0) missingColumns.delete(table);
      else missingColumns.set(table, new Set(cols));
    },
    setMissingTables(tbls) {
      missingTables.clear();
      for (const t of tbls || []) missingTables.add(t);
    },
    reset() {
      for (const k of Object.keys(tables)) tables[k] = [];
      authUsers.length = 0;
      activeSessionUser = null;
      enforceStrictUuidOnBrique = false;
      missingColumns.clear();
      missingTables.clear();
    },
  };
}

let bundleState = null;

async function getCompiledRemediationModules() {
  if (bundleState) return bundleState;

  globalThis.localStorage = new MemoryStorage();
  globalThis.sessionStorage = new MemoryStorage();

  const sandbox = createRemediationSandbox();
  globalThis.__REMEDIATION_SANDBOX__ = sandbox;

  const rootDir = process.cwd();
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alfajuros-final-audit-'));

  const entryFile = path.join(outDir, 'remediation_entry.ts');
  fs.writeFileSync(
    entryFile,
    `
    export * as tenantIsolation from ${JSON.stringify(path.join(rootDir, 'src/lib/tenantIsolation.ts'))};
    export * as caktoWebhook from ${JSON.stringify(path.join(rootDir, 'supabase/functions/cakto-webhook/index.ts'))};
    export * as cloudSync from ${JSON.stringify(path.join(rootDir, 'src/lib/fortecredCloudSync.ts'))};
    export * as collectionEngine from ${JSON.stringify(path.join(rootDir, 'src/lib/fortecredCollectionEngine.ts'))};
    export * as backup from ${JSON.stringify(path.join(rootDir, 'src/lib/fortecredBackup.ts'))};
    export * as brique from ${JSON.stringify(path.join(rootDir, 'src/lib/fortecredBrique.ts'))};
    export * as calculations from ${JSON.stringify(path.join(rootDir, 'src/lib/fortecredCalculations.ts'))};
    export * as dashboard from ${JSON.stringify(path.join(rootDir, 'src/components/Dashboard.tsx'))};
    `,
    'utf8'
  );

  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'stub-supabase-and-deno-imports',
        enforce: 'pre',
        resolveId(source) {
          if (source.endsWith('/lib/supabase') || source === './supabase' || source === '../lib/supabase') {
            return '\0virtual:remediation-supabase';
          }
          if (source.startsWith('https://deno.land/') || source.startsWith('https://esm.sh/@supabase/supabase-js')) {
            return `\0virtual:deno-stub:${source}`;
          }
          return null;
        },
        load(id) {
          if (id === '\0virtual:remediation-supabase') {
            return `
              export const supabase = globalThis.__REMEDIATION_SANDBOX__.clientMock;
              export const isSupabaseConfigured = true;
              export const checkIsSupabaseConfigured = () => true;
            `;
          }
          if (id.startsWith('\0virtual:deno-stub:')) {
            return `
              export const serve = () => {};
              export const createClient = () => globalThis.__REMEDIATION_SANDBOX__.serviceRoleClientMock;
            `;
          }
          return null;
        },
      },
    ],
    build: {
      outDir,
      emptyOutDir: false,
      target: 'esnext',
      minify: false,
      sourcemap: false,
      lib: {
        entry: entryFile,
        formats: ['es'],
        fileName: () => 'remediation_bundle.mjs',
      },
    },
  });

  const bundled = await import(pathToFileURL(path.join(outDir, 'remediation_bundle.mjs')).href);

  bundleState = {
    sandbox,
    modules: {
      tenantIsolation: bundled.tenantIsolation,
      caktoWebhook: bundled.caktoWebhook,
      cloudSync: bundled.cloudSync,
      collectionEngine: bundled.collectionEngine,
      backup: bundled.backup,
      brique: bundled.brique,
      calculations: bundled.calculations,
      dashboard: bundled.dashboard,
    },
  };
  return bundleState;
}

test('P-01 — PRE_MIGRATION_DIAGNOSTIC_READONLY.sql é 100% somente-leitura, cobre as 21 tabelas e não aborta quando tabelas/colunas não existem', () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), 'supabase/PRE_MIGRATION_DIAGNOSTIC_READONLY.sql'),
    'utf8'
  );
  const stripComments = (s) => s.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const clean = stripComments(sql);

  const expected21Tables = [
    'profiles',
    'subscriptions',
    'clients',
    'loans',
    'loan_installments',
    'payments',
    'cash_transactions',
    'collections',
    'brique_products',
    'brique_sales',
    'audit_logs',
    'settings',
    'collection_templates',
    'collection_automation_settings',
    'notifications',
    'notification_settings',
    'backups',
    'backup_settings',
    'backup_logs',
    'webhook_events',
    'legacy_unowned_records_backup',
  ];

  for (const tbl of expected21Tables) {
    assert.match(clean, new RegExp(`'${tbl}'`), `A tabela ${tbl} deve constar no catálogo das 21 tabelas diagnosticadas`);
  }

  // Remove literais dollar-quoted ($$...$$) e entre aspas simples ('...') para inspecionar o SQL estático real
  const withoutStringLiterals = clean
    .replace(/\$\$[\s\S]*?\$\$/g, "''")
    .replace(/'(?:''|[^'])*'/g, "''");

  // Zero comandos de mutação, DDL, DML, blocos DO ou SET fora de strings literais
  assert.equal(/\b(CREATE|ALTER|DROP|INSERT|UPDATE|DELETE|TRUNCATE|GRANT|REVOKE)\b/i.test(withoutStringLiterals), false);
  assert.equal(/\bDO\s*\$\$/i.test(clean), false, 'Proibido bloco DO $$ no diagnóstico somente-leitura');

  // Nenhuma referência estática FROM/JOIN public.<tabela> fora de query_to_xml dinâmico
  assert.equal(
    /\b(FROM|JOIN)\s+public\./i.test(withoutStringLiterals),
    false,
    'Nenhuma referência estática FROM/JOIN public.<tabela> pode existir fora de query_to_xml dinâmico'
  );

  assert.match(clean, /NAO_VERIFICADO_TABELA_AUSENTE/);
  assert.match(clean, /NAO_VERIFICADO_COLUNA_AUSENTE/);
  assert.match(clean, /COLUNA_AUSENTE/);
  assert.match(clean, /query_to_xml/i);
});

test('P-04, P-06, P-07, P-08, P-09 — Auditoria estrutural da migração canônica v2.1 e desativação segura de CORRIGIR_SUPABASE.sql', () => {
  const rootDir = process.cwd();
  const stripComments = (s) => s.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

  const legacyScript = stripComments(
    fs.readFileSync(path.join(rootDir, 'supabase/CORRIGIR_SUPABASE.sql'), 'utf8')
  );
  assert.equal(/USING\s*\(\s*true\s*\)/i.test(legacyScript), false, 'CORRIGIR_SUPABASE.sql não pode conter USING (true)');
  assert.match(legacyScript, /RAISE\s+EXCEPTION/i, 'CORRIGIR_SUPABASE.sql deve abortar com RAISE EXCEPTION explícito');

  const canonical = stripComments(
    fs.readFileSync(
      path.join(rootDir, 'supabase/migrations/20261027_canonical_security_and_schema_remediation.sql'),
      'utf8'
    )
  );

  // P-04: is_trusted_service_context endurecida e revogada de authenticated/anon/PUBLIC
  assert.match(canonical, /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.is_trusted_service_context\(\)\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);
  assert.match(canonical, /'authenticator',\s*'anon',\s*'authenticated',\s*'supabase_auth_admin',\s*'supabase_storage_admin'/i);

  // P-06: Modelo pessoal (1 pessoa por conta via auth.uid()): remoção de DEFAULT/NOT NULL/FKs de company_id e desativação de tr_enforce_company_id
  assert.match(canonical, /ALTER\s+COLUMN\s+company_id\s+DROP\s+DEFAULT/i);
  assert.match(canonical, /ALTER\s+COLUMN\s+company_id\s+DROP\s+NOT\s+NULL/i);
  assert.match(canonical, /DROP\s+FUNCTION\s+IF\s+EXISTS\s+public\.tr_enforce_company_id\(\)/i);
  assert.equal(
    /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.tr_enforce_company_id/i.test(canonical),
    false,
    'Modelo pessoal não deve exigir trigger multiempresa tr_enforce_company_id'
  );
  assert.equal(
    /DEFAULT\s+'00000000-0000-0000-0000-000000000001'/i.test(canonical),
    false,
    'Proibido manter DEFAULT estático compartilhado em company_id'
  );

  // P-07: Provider padrão 'cakto' sem UPDATE destrutivo em assinaturas históricas, SMS em collections, drop de índice global de idempotência e revisão segura de duplicidades
  assert.match(canonical, /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?public\.subscriptions\s+ALTER\s+COLUMN\s+provider\s+SET\s+DEFAULT\s+'cakto'/i);
  assert.equal(
    /UPDATE\s+public\.subscriptions\s+SET\s+provider\s*=/i.test(canonical),
    false,
    'Proibido sobrescrever provider histórico de assinaturas existentes'
  );
  assert.match(canonical, /subscriptions_provider_check/i);
  assert.match(canonical, /collections_contact_type_check/i);
  assert.match(canonical, /'WHATSAPP',\s*'LIGACAO',\s*'VISITA',\s*'EMAIL',\s*'SMS',\s*'AUTOMATICO',\s*'MANUAL'/i);
  assert.match(canonical, /DROP\s+INDEX\s+IF\s+EXISTS\s+public\.idx_payments_idempotency_key/i);
  assert.match(canonical, /DUPLICATE_CPF_REVIEW/);
  assert.match(canonical, /DUPLICATE_SUBSCRIPTION_REVIEW/);
  assert.match(canonical, /DUPLICATE_IDEMPOTENCY_REVIEW/);

  // P-08: Anti-ambiguidade e cascata completa (incluindo cash_transactions) em admin_assign_unowned_record
  assert.match(canonical, /v_cascaded_cash/);
  assert.match(canonical, /'cash_transactions',\s*v_cascaded_cash/i);

  // P-03: Conciliação pré-cadastro exigindo e-mail confirmado e compatibilidade de parâmetros com subscriptionService
  assert.match(canonical, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.reconcile_pending_cakto_purchase\(\s*p_user_id\s+UUID\s+DEFAULT\s+NULL,\s*p_email\s+TEXT\s+DEFAULT\s+NULL\s*\)/i);
  assert.match(canonical, /u\.email_confirmed_at/i);
  assert.match(canonical, /IF\s+v_email_confirmed_at\s+IS\s+NULL\s+THEN/i);

  // Bloqueio explícito de PUBLIC/anon + DEFAULT PRIVILEGES + proteção de tabelas extras
  assert.match(canonical, /REVOKE\s+ALL\s+ON\s+ALL\s+TABLES\s+IN\s+SCHEMA\s+public\s+FROM\s+PUBLIC,\s*anon/i);
  assert.match(canonical, /ALTER\s+DEFAULT\s+PRIVILEGES\s+IN\s+SCHEMA\s+public\s+REVOKE\s+ALL\s+ON\s+TABLES\s+FROM\s+PUBLIC,\s*anon/i);

  // Nenhuma atribuição automática de proprietário (user_id) fora da função manual admin_assign_unowned_record
  const beforeAdminAssign = canonical.split(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.admin_assign_unowned_record/i)[0];
  const afterAdminAssign = canonical.split(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.handle_new_user/i)[1] || '';
  assert.equal(
    /SET\s+user_id\s*=/i.test(beforeAdminAssign) || /SET\s+user_id\s*=/i.test(afterAdminAssign),
    false,
    'Proibida qualquer atribuição automática de user_id a registros sem proprietário durante a execução da migração'
  );

  // Colunas reais exigidas por empréstimos/acordos, configurações e backups
  assert.match(canonical, /agreement_total_amount/i);
  assert.match(canonical, /agreement_down_payment/i);
  assert.match(canonical, /agreement_installments_count/i);
  assert.match(canonical, /whatsapp_templates/i);
  assert.match(canonical, /grace_period_days/i);
  assert.match(canonical, /interest_calculation_base/i);
  assert.match(canonical, /idx_notification_settings_user_id_unique/i);
  assert.match(canonical, /idx_notifications_dedup_key_unique/i);
});

test('P-02 & P-03 — Execução real do cakto-webhook: fail-closed sem secret, bloqueio 401, tolerância a campanha em sck, anti-spoofing de sck, paginação >50 usuários, idempotência, reembolso e compra pré-cadastro', async () => {
  const { sandbox, modules } = await getCompiledRemediationModules();
  const { handleCaktoWebhookRequest } = modules.caktoWebhook;

  sandbox.reset();

  // Popula 145 usuários em auth.users para que PAGE2_BUYER_UID fique além do limite padrão antigo de 50 usuários
  sandbox.authUsers.push({
    id: TENANT_A_UID,
    email: TENANT_A_EMAIL,
    email_confirmed_at: '2026-10-01T10:00:00.000Z',
  });
  sandbox.authUsers.push({
    id: TENANT_B_UID,
    email: TENANT_B_EMAIL,
    email_confirmed_at: '2026-10-01T10:00:00.000Z',
  });
  for (let i = 1; i <= 210; i++) {
    sandbox.authUsers.push({
      id: `99999999-9999-4999-8999-${String(i).padStart(12, '0')}`,
      email: `user_${i}@lote.com`,
      email_confirmed_at: '2026-10-01T10:00:00.000Z',
    });
  }
  sandbox.authUsers.push({
    id: PAGE2_BUYER_UID,
    email: PAGE2_BUYER_EMAIL,
    email_confirmed_at: '2026-10-01T10:00:00.000Z',
  });

  const makeDeps = (secretValue) => ({
    envGet: (key) => {
      if (key === 'SUPABASE_URL') return 'https://example-staging.supabase.co';
      if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'service_role_test_key';
      if (key === 'CAKTO_WEBHOOK_TOKEN') return secretValue;
      return undefined;
    },
    createSupabaseClient: () => sandbox.serviceRoleClientMock,
  });

  // 1) Fail-closed obrigatório (HTTP 500) quando CAKTO_WEBHOOK_TOKEN está ausente ou vazio
  const resNoSecret = await handleCaktoWebhookRequest(
    new Request('https://edge.local/cakto-webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'purchase_approved', data: { id: 'ord_1', status: 'paid' } }),
    }),
    makeDeps(undefined)
  );
  assert.equal(resNoSecret.status, 500, 'Sem CAKTO_WEBHOOK_TOKEN configurado a função deve falhar fechada com HTTP 500');
  assert.equal(sandbox.tables.subscriptions.length, 0);

  const resEmptySecret = await handleCaktoWebhookRequest(
    new Request('https://edge.local/cakto-webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-cakto-token': '   ' },
      body: JSON.stringify({ event: 'purchase_approved', data: { id: 'ord_1', status: 'paid' } }),
    }),
    makeDeps('   ')
  );
  assert.equal(resEmptySecret.status, 500);

  // 2) Rejeição HTTP 401 quando token não é enviado ou é inválido
  const validDeps = makeDeps('segredo_webhook_super_forte_2026');
  const resBadToken = await handleCaktoWebhookRequest(
    new Request('https://edge.local/cakto-webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-cakto-token': 'token_forjado_atacante' },
      body: JSON.stringify({
        event: 'purchase_approved',
        data: {
          id: 'ord_forjado',
          status: 'paid',
          product: { id: 'fvrdvxb_1132529', name: 'AlfaJuros - Plano Anual' },
          customer: { email: TENANT_A_EMAIL },
        },
      }),
    }),
    validDeps
  );
  assert.equal(resBadToken.status, 401, 'Token inválido deve retornar HTTP 401');
  assert.equal(sandbox.tables.subscriptions.length, 0);

  // 3) Compra legítima com sck de campanha não-UUID ("instagram_ads") + comprador na página 2 de auth.users (>200 registros)
  const resCampaignSck = await handleCaktoWebhookRequest(
    new Request('https://edge.local/cakto-webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-cakto-token': 'segredo_webhook_super_forte_2026',
      },
      body: JSON.stringify({
        event: 'purchase_approved',
        data: {
          order_id: 'ord_page2_001',
          transaction_id: 'trx_page2_001',
          status: 'paid',
          sck: 'instagram_ads_campanha_outubro',
          product: { id: 'fvrdvxb_1132529', name: 'AlfaJuros - Plano Anual' },
          customer: { id: 'cus_cakto_77', email: PAGE2_BUYER_EMAIL, name: 'Comprador Página 2' },
          payment: { amount: 299.9 },
        },
      }),
    }),
    validDeps
  );
  assert.equal(resCampaignSck.status, 200, 'sck de campanha não-UUID não pode causar erro 22P02');
  const bodyCampaign = await resCampaignSck.json();
  assert.equal(bodyCampaign.user_id, PAGE2_BUYER_UID, 'Deve localizar usuário na página 2 de auth.users pelo e-mail');

  const savedSub = sandbox.tables.subscriptions.find((s) => s.user_id === PAGE2_BUYER_UID);
  assert.ok(savedSub);
  assert.equal(savedSub.provider, 'cakto');
  assert.equal(savedSub.plan, 'annual');
  assert.equal(savedSub.plan_type, 'anual');
  assert.equal(savedSub.billing_cycle, 'yearly');
  assert.equal(savedSub.access_type, 'subscription');
  assert.equal(savedSub.amount, 299.9);
  assert.equal(savedSub.provider_order_id, 'ord_page2_001');
  assert.equal(savedSub.provider_transaction_id, 'trx_page2_001');
  assert.equal(savedSub.provider_customer_email, PAGE2_BUYER_EMAIL);
  assert.equal(savedSub.status, 'active');

  // 4) Idempotência de compra aprovada repetida
  const resDupOrder = await handleCaktoWebhookRequest(
    new Request('https://edge.local/cakto-webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-cakto-token': 'segredo_webhook_super_forte_2026',
      },
      body: JSON.stringify({
        event: 'purchase_approved',
        data: {
          order_id: 'ord_page2_001',
          status: 'paid',
          product: { id: 'fvrdvxb_1132529', name: 'AlfaJuros - Plano Anual' },
          customer: { email: PAGE2_BUYER_EMAIL },
        },
      }),
    }),
    validDeps
  );
  assert.equal(resDupOrder.status, 200);
  assert.equal((await resDupOrder.json()).idempotent, true);

  // 5) Anti-spoofing de sck: link compartilhado com ?sck=TENANT_A_UID mas pago por TENANT_B_EMAIL
  // JAMAIS deve ativar TENANT_A_UID; deve ativar TENANT_B_UID!
  const resSpoofedSck = await handleCaktoWebhookRequest(
    new Request('https://edge.local/cakto-webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-cakto-token': 'segredo_webhook_super_forte_2026',
      },
      body: JSON.stringify({
        event: 'purchase_approved',
        data: {
          order_id: 'ord_spoof_test',
          status: 'paid',
          sck: TENANT_A_UID,
          product: { id: 'm2xgmyr_1132544', name: 'AlfaJuros - Plano Mensal' },
          customer: { email: TENANT_B_EMAIL },
          payment: { amount: 29.9 },
        },
      }),
    }),
    validDeps
  );
  assert.equal(resSpoofedSck.status, 200);
  assert.equal(
    sandbox.tables.subscriptions.some((s) => s.user_id === TENANT_A_UID),
    false,
    'Conta A não pode receber assinatura quando o comprador no checkout é Conta B'
  );
  assert.equal(
    sandbox.tables.subscriptions.find((s) => s.user_id === TENANT_B_UID)?.status,
    'active',
    'Assinatura deve ser atribuída ao verdadeiro comprador (Conta B)'
  );

  // 6) Reembolso / estorno cancela a assinatura + idempotência de estorno + bloqueio de reativação do mesmo pedido
  const resRefund = await handleCaktoWebhookRequest(
    new Request('https://edge.local/cakto-webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-cakto-token': 'segredo_webhook_super_forte_2026',
      },
      body: JSON.stringify({
        event: 'purchase_refunded',
        data: {
          order_id: 'ord_page2_001',
          status: 'refunded',
          customer: { email: PAGE2_BUYER_EMAIL },
        },
      }),
    }),
    validDeps
  );
  assert.equal(resRefund.status, 200);
  assert.equal(sandbox.tables.subscriptions.find((s) => s.user_id === PAGE2_BUYER_UID)?.status, 'canceled');

  const resDupRefund = await handleCaktoWebhookRequest(
    new Request('https://edge.local/cakto-webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-cakto-token': 'segredo_webhook_super_forte_2026',
      },
      body: JSON.stringify({
        event: 'purchase_refunded',
        data: {
          order_id: 'ord_page2_001',
          status: 'refunded',
          customer: { email: PAGE2_BUYER_EMAIL },
        },
      }),
    }),
    validDeps
  );
  assert.equal((await resDupRefund.json()).idempotent, true);

  // 7) Compra antes do cadastro -> conciliação bloqueada enquanto e-mail não está confirmado, e ativada após confirmação
  const preSignupEmail = 'novo.comprador@empresa.com.br';
  const preSignupUid = '44444444-4444-4444-8444-444444444444';

  const resPreSignup = await handleCaktoWebhookRequest(
    new Request('https://edge.local/cakto-webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-cakto-token': 'segredo_webhook_super_forte_2026',
      },
      body: JSON.stringify({
        event: 'purchase_approved',
        data: {
          order_id: 'ord_presignup_01',
          transaction_id: 'trx_presignup_01',
          status: 'paid',
          product: { id: 't6dv94b_1132551', name: 'AlfaJuros - Acesso Vitalício' },
          customer: { id: 'cus_vital_01', email: preSignupEmail },
          payment: { amount: 599.9 },
        },
      }),
    }),
    validDeps
  );
  assert.equal(resPreSignup.status, 200);
  const pendingEvt = sandbox.tables.webhook_events.find((e) => e.event_id === 'ord_presignup_01');
  assert.ok(pendingEvt);
  assert.equal(pendingEvt.status, 'pending_user_signup');
  assert.equal(pendingEvt.processed, false);
  assert.equal(pendingEvt.payload.reconciliation.access_type, 'lifetime');

  // Cadastro inicial SEM e-mail confirmado: conciliação deve aguardar confirmação de posse do e-mail
  sandbox.authUsers.push({
    id: preSignupUid,
    email: preSignupEmail,
    email_confirmed_at: null,
  });
  assert.equal(
    sandbox.simulateReconcilePendingCaktoPurchase(preSignupUid),
    false,
    'Não deve ativar compra pendente antes da confirmação de posse do e-mail'
  );

  // Após confirmação do e-mail: conciliação ativa automaticamente o plano Vitalício
  sandbox.authUsers.find((u) => u.id === preSignupUid).email_confirmed_at = '2026-10-27T12:00:00.000Z';
  assert.equal(sandbox.simulateReconcilePendingCaktoPurchase(preSignupUid), true);
  const reconciledSub = sandbox.tables.subscriptions.find((s) => s.user_id === preSignupUid);
  assert.ok(reconciledSub);
  assert.equal(reconciledSub.plan, 'lifetime');
  assert.equal(reconciledSub.access_type, 'lifetime');
  assert.equal(reconciledSub.status, 'active');
});

test('P-05 — Preservação de IDs TEXT legados no Brique (sync e restore), fallback automático para UUID em bancos 22P02, persistência de settings no restore, escopo de templates/automação por tenant e datas ISO válidas no Dashboard', async () => {
  const { sandbox, modules } = await getCompiledRemediationModules();
  const { cloudSync, collectionEngine, backup, dashboard } = modules;

  sandbox.reset();
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();

  // 1) Banco com coluna TEXT contendo produto e venda legados com IDs TEXT ('prod_legacy_txt_1', 'sale_legacy_txt_1')
  sandbox.setStrictUuidOnBrique(false);
  sandbox.tables.brique_products.push({
    id: 'prod_legacy_txt_1',
    user_id: TENANT_A_UID,
    name: 'Moto Legada',
    category: 'VEICULOS',
    stock_quantity: 1,
    status: 'EM_ESTOQUE',
  });
  sandbox.tables.brique_sales.push({
    id: 'sale_legacy_txt_1',
    product_id: 'prod_legacy_txt_1',
    user_id: TENANT_A_UID,
    sale_price: 8500,
    status: 'CONCLUIDA',
  });

  sandbox.setSession(TENANT_A_UID, TENANT_A_EMAIL);

  // Atualizar produto legado deve preservar 'prod_legacy_txt_1' sem duplicar linha
  const updLegacyProd = await cloudSync.syncBriqueProductToCloud(
    {
      id: 'prod_legacy_txt_1',
      code: 'BRQ-MOTO',
      name: 'Moto Legada Revisada',
      category: 'VEICULOS',
      quantity: 1,
      stock_quantity: 0,
      sold_quantity: 1,
      purchase_date: '2026-09-01',
      unit_purchase_price: 7000,
      total_cost: 7000,
      unit_real_cost: 7000,
      target_unit_sale_price: 8500,
      status: 'VENDIDO',
      created_at: '2026-09-01T00:00:00Z',
    },
    TENANT_A_UID
  );
  assert.equal(updLegacyProd.success, true);
  assert.equal(sandbox.tables.brique_products.length, 1, 'Não pode criar segunda linha com UUID ao editar registro TEXT legado');
  assert.equal(sandbox.tables.brique_products[0].id, 'prod_legacy_txt_1');
  assert.equal(sandbox.tables.brique_products[0].name, 'Moto Legada Revisada');

  // Excluir venda e produto legados com ID TEXT funciona diretamente
  const delLegacySale = await cloudSync.deleteBriqueSaleFromCloud('sale_legacy_txt_1', TENANT_A_UID);
  assert.equal(delLegacySale.success, true);
  assert.equal(sandbox.tables.brique_sales.length, 0);

  const delLegacyProd = await cloudSync.deleteBriqueProductFromCloud('prod_legacy_txt_1', TENANT_A_UID);
  assert.equal(delLegacyProd.success, true);
  assert.equal(sandbox.tables.brique_products.length, 0);

  // 2) Backup & Restore: preserva IDs TEXT em banco TEXT, faz fallback automático em banco UUID (22P02) e grava settings na nuvem
  const snapshotWithLegacyBrique = {
    clients: [],
    loans: [],
    cashTransactions: [],
    collectionLogs: [],
    auditLogs: [],
    briqueProducts: [
      {
        id: 'prod_bkp_legacy_99',
        user_id: TENANT_A_UID,
        code: 'BRQ-99',
        name: 'TV 55 Legada',
        category: 'ELETRONICOS',
        quantity: 1,
        stock_quantity: 0,
        sold_quantity: 1,
        purchase_date: '2026-10-01',
        unit_purchase_price: 1500,
        total_cost: 1500,
        unit_real_cost: 1500,
        target_unit_sale_price: 2200,
        status: 'VENDIDO',
        created_at: '2026-10-01T00:00:00Z',
      },
    ],
    briqueSales: [
      {
        id: 'sale_bkp_legacy_99',
        user_id: TENANT_A_UID,
        product_id: 'prod_bkp_legacy_99',
        product_name: 'TV 55 Legada',
        quantity_sold: 1,
        sale_date: '2026-10-02',
        unit_sale_price: 2200,
        total_revenue: 2200,
        gross_profit: 700,
        net_profit: 700,
        payment_method: 'PIX',
        client_name: 'Comprador TV',
        status: 'CONCLUIDA',
        created_at: '2026-10-02T00:00:00Z',
      },
    ],
    companySettings: {
      company_name: 'AlfaJuros Matriz Restaurada',
      cnpj: '12.345.678/0001-99',
      address: 'Av. Brasil, 1000',
      phone: '11999990000',
      whatsapp: '11999990000',
      email: TENANT_A_EMAIL,
    },
    overdueSettings: {
      daily_fine: 15,
      monthly_interest: 40,
      days_per_month: 30,
      apply_daily_fine: true,
      apply_monthly_interest: true,
      interest_calculation_base: 'ORIGINAL',
    },
  };

  // Popula tabelas para createStructuredBackup coletar os IDs TEXT originais
  sandbox.tables.brique_products.push(structuredClone(snapshotWithLegacyBrique.briqueProducts[0]));
  sandbox.tables.brique_sales.push(structuredClone(snapshotWithLegacyBrique.briqueSales[0]));

  const createdBkp = await backup.createStructuredBackup({
    userEmail: TENANT_A_EMAIL,
    backupType: 'MANUAL',
    dataSnapshot: snapshotWithLegacyBrique,
  });

  // Limpa banco e restaura em esquema TEXT -> deve preservar 'prod_bkp_legacy_99' e persistir public.settings!
  sandbox.tables.brique_products = [];
  sandbox.tables.brique_sales = [];
  sandbox.tables.settings = [];

  const restoreOnTextDb = await backup.restoreBackup({
    fileOrBlob: createdBkp.blob,
    userEmail: TENANT_A_EMAIL,
    dataSnapshotForPreBackup: { ...snapshotWithLegacyBrique, briqueProducts: [], briqueSales: [] },
  });
  assert.equal(restoreOnTextDb.success, true, restoreOnTextDb.message);
  assert.equal(sandbox.tables.brique_products[0].id, 'prod_bkp_legacy_99', 'Deve preservar ID TEXT original quando o banco aceita TEXT');
  assert.equal(sandbox.tables.brique_sales[0].id, 'sale_bkp_legacy_99');
  assert.equal(sandbox.tables.brique_sales[0].product_id, 'prod_bkp_legacy_99');
  assert.equal(sandbox.tables.settings.length, 1, 'restoreBackup deve persistir settings em public.settings');
  assert.equal(sandbox.tables.settings[0].id, `settings_${TENANT_A_UID}`);
  assert.equal(sandbox.tables.settings[0].company_name, 'AlfaJuros Matriz Restaurada');
  assert.equal(sandbox.tables.settings[0].daily_fine, 15);

  // Agora limpa e restaura o MESMO backup em banco com colunas UUID estritas (22P02) -> fallback determinístico sem quebrar FK!
  sandbox.tables.brique_products = [];
  sandbox.tables.brique_sales = [];
  sandbox.setStrictUuidOnBrique(true);

  const restoreOnUuidDb = await backup.restoreBackup({
    fileOrBlob: createdBkp.blob,
    userEmail: TENANT_A_EMAIL,
    dataSnapshotForPreBackup: { ...snapshotWithLegacyBrique, briqueProducts: [], briqueSales: [] },
  });
  assert.equal(restoreOnUuidDb.success, true, restoreOnUuidDb.message);
  assert.equal(sandbox.tables.brique_products[0].id, cloudSync.ensureUuid('prod_bkp_legacy_99'));
  assert.equal(sandbox.tables.brique_sales[0].product_id, sandbox.tables.brique_products[0].id);

  // 3) Templates e Automação de Cobrança escopados por user_id no Supabase (zero colisão entre Empresa A e Empresa B)
  sandbox.setSession(TENANT_A_UID, TENANT_A_EMAIL);
  const syncTplA = await cloudSync.syncCollectionTemplatesToCloud(
    [{ ...collectionEngine.DEFAULT_COLLECTION_TEMPLATES[0], message: 'Mensagem exclusiva Empresa A' }],
    TENANT_A_UID
  );
  const syncAutoA = await cloudSync.syncCollectionAutomationToCloud(
    { ...collectionEngine.DEFAULT_AUTOMATION_SETTINGS, signature_text: 'Assinatura A' },
    TENANT_A_UID
  );
  assert.equal(syncTplA.success, true);
  assert.equal(syncAutoA.success, true);

  sandbox.setSession(TENANT_B_UID, TENANT_B_EMAIL);
  const syncTplB = await cloudSync.syncCollectionTemplatesToCloud(
    [{ ...collectionEngine.DEFAULT_COLLECTION_TEMPLATES[0], message: 'Mensagem exclusiva Empresa B' }],
    TENANT_B_UID
  );
  const syncAutoB = await cloudSync.syncCollectionAutomationToCloud(
    { ...collectionEngine.DEFAULT_AUTOMATION_SETTINGS, signature_text: 'Assinatura B' },
    TENANT_B_UID
  );
  assert.equal(syncTplB.success, true, 'Empresa B não pode sofrer colisão de PK com tpl_before_7d da Empresa A');
  assert.equal(syncAutoB.success, true, 'Empresa B não pode sofrer colisão de PK em collection_automation_settings');

  const fetchedB = await cloudSync.fetchCollectionConfigFromCloud(TENANT_B_UID);
  assert.equal(fetchedB.templates[0].id, 'tpl_before_7d', 'ID retornado para a UI deve ser normalizado de volta para tpl_before_7d');
  assert.equal(fetchedB.templates[0].message, 'Mensagem exclusiva Empresa B');
  assert.equal(fetchedB.automationSettings.signature_text, 'Assinatura B');

  sandbox.setSession(TENANT_A_UID, TENANT_A_EMAIL);
  const fetchedA = await cloudSync.fetchCollectionConfigFromCloud(TENANT_A_UID);
  assert.equal(fetchedA.templates[0].message, 'Mensagem exclusiva Empresa A');
  assert.equal(fetchedA.automationSettings.signature_text, 'Assinatura A');

  // 4) Modelo pessoal: stampRecordsWithOwner vincula exclusivamente user_id = auth.uid() e remove company_id residual
  const stampedPersonal = modules.tenantIsolation.stampRecordsWithOwner(
    [
      { id: 'rec_1', amount: 100, company_id: '00000000-0000-0000-0000-000000000001' },
      { id: 'rec_2', amount: 200, company_id: 'aaaa1111-bbbb-4ccc-8ddd-111111111111', user_id: TENANT_B_UID },
    ],
    TENANT_A_UID
  );
  assert.equal(stampedPersonal[0].user_id, TENANT_A_UID);
  assert.equal('company_id' in stampedPersonal[0], false, 'Não deve propagar company_id de zeros');
  assert.equal(stampedPersonal[1].user_id, TENANT_A_UID);
  assert.equal('company_id' in stampedPersonal[1], false, 'Não deve propagar company_id legado');

  // 5) Dashboard: IDs sem colisão e datas de vencimento ISO YYYY-MM-DD válidas mesmo em 24 parcelas ou fim de mês (31/jan)
  const generatedIds = new Set();
  for (let i = 0; i < 200; i++) {
    generatedIds.add(dashboard.generateDashboardEntityId('loan'));
  }
  assert.equal(generatedIds.size, 200, 'IDs gerados no mesmo milissegundo nunca devem colidir');

  const baseJan31 = new Date('2026-01-31T12:00:00.000Z');
  assert.equal(dashboard.computeDashboardInstallmentDueDateIso(1, baseJan31), '2026-02-28');
  assert.equal(dashboard.computeDashboardInstallmentDueDateIso(13, baseJan31), '2027-02-28');
  for (let m = 1; m <= 24; m++) {
    const iso = dashboard.computeDashboardInstallmentDueDateIso(m, baseJan31);
    assert.match(iso, /^\d{4}-\d{2}-\d{2}$/, `Parcela ${m} deve gerar data ISO válida YYYY-MM-DD`);
    assert.equal(Number.isNaN(Date.parse(`${iso}T00:00:00Z`)), false);
  }
});

test('P-10 — Documentação de Backup Integral (pg_dump), Homologação em Staging e Checklist Cakto', () => {
  const rootDir = process.cwd();
  const runbook = fs.readFileSync(path.join(rootDir, 'docs/BACKUP_AND_STAGING_RUNBOOK.md'), 'utf8');
  const caktoDoc = fs.readFileSync(path.join(rootDir, 'docs/CAKTO_SETUP.md'), 'utf8');

  assert.match(runbook, /pg_dump/);
  assert.match(runbook, /PRE_MIGRATION_DIAGNOSTIC_READONLY\.sql/);
  assert.match(runbook, /20261027_canonical_security_and_schema_remediation\.sql/);
  assert.match(runbook, /user_id IS NULL/);

  assert.match(caktoDoc, /CAKTO_WEBHOOK_TOKEN/);
  assert.match(caktoDoc, /HTTP 500/);
  assert.match(caktoDoc, /HTTP 401/);
  assert.match(caktoDoc, /pending_user_signup/);
  assert.match(caktoDoc, /email_confirmed_at/);
});

test('P-11 — Resiliência contra colunas/tabelas ausentes no Supabase remoto (PGRST204 / 42P01) preservando user_id, variáveis reais do WhatsApp e parcelamento do Brique', async () => {
  const { sandbox, modules } = await getCompiledRemediationModules();
  const { cloudSync, collectionEngine, brique } = modules;

  sandbox.reset();
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  sandbox.setSession(TENANT_A_UID, TENANT_A_EMAIL);

  // 1) Simula banco remoto sem colunas opcionais recentes (address_city, reference_contact, company_id, transaction_date)
  sandbox.setMissingColumns('clients', ['address_city', 'reference_contact', 'company_id']);
  sandbox.setMissingColumns('payments', ['company_id', 'notes']);
  sandbox.setMissingColumns('cash_transactions', ['transaction_date', 'company_id', 'reference_type']);

  const clientRes = await cloudSync.syncClientToCloud(
    {
      id: '11111111-2222-4333-8444-555555555555',
      name: 'Maria Oliveira',
      cpf: '12345678909',
      phone: '11988887777',
      address_city: 'São Paulo',
      reference_contact: 'João',
      credit_limit: 5000,
      status: 'ATIVO',
      created_at: '2026-10-28T10:00:00.000Z',
    },
    TENANT_A_UID
  );
  assert.equal(clientRes.success, true, 'syncClientToCloud deve fazer fallback seguro quando colunas opcionais não existem');
  assert.equal(sandbox.tables.clients.length, 1);
  assert.equal(sandbox.tables.clients[0].user_id, TENANT_A_UID, 'Fallback nunca pode omitir user_id');
  assert.equal(sandbox.tables.clients[0].name, 'Maria Oliveira');

  sandbox.tables.loans.push({
    id: '33333333-4444-4555-8666-777777777777',
    user_id: TENANT_A_UID,
    client_id: '11111111-2222-4333-8444-555555555555',
    status: 'APROVADO',
  });
  sandbox.tables.loan_installments.push({
    id: '44444444-5555-4666-8777-888888888888',
    loan_id: '33333333-4444-4555-8666-777777777777',
    user_id: TENANT_A_UID,
    status: 'EM_ABERTO',
  });

  const paymentRes = await cloudSync.syncPaymentToCloud(
    {
      id: '22222222-3333-4444-8555-666666666666',
      loan_id: '33333333-4444-4555-8666-777777777777',
      installment_id: '44444444-5555-4666-8777-888888888888',
      amount_paid: 350,
      payment_date: '2026-10-28',
      payment_method: 'PIX',
      notes: 'Pagamento parcial via PIX',
      created_at: '2026-10-28T10:05:00.000Z',
    },
    undefined,
    TENANT_A_UID
  );
  assert.equal(paymentRes.success, true, 'syncPaymentToCloud deve fazer fallback seguro');
  assert.equal(sandbox.tables.payments[0].user_id, TENANT_A_UID);
  assert.equal(sandbox.tables.payments[0].amount, 350);

  const cashRes = await cloudSync.syncCashTransactionToCloud(
    {
      id: '55555555-6666-4777-8888-999999999999',
      type: 'ENTRADA',
      category: 'APORTE_CAPITAL',
      description: 'Aporte inicial',
      amount: 10000,
      payment_method: 'PIX',
      date: '2026-10-28',
      created_at: '2026-10-28T10:10:00.000Z',
    },
    TENANT_A_UID
  );
  assert.equal(cashRes.success, true, 'syncCashTransactionToCloud deve fazer fallback seguro');
  assert.equal(sandbox.tables.cash_transactions[0].user_id, TENANT_A_UID);
  assert.equal(sandbox.tables.cash_transactions[0].amount, 10000);

  // 2) Simula ausência de tabelas opcionais de automação de cobrança (42P01): não deve quebrar a operação local
  sandbox.setMissingTables(['collection_templates', 'collection_automation_settings']);
  const tplRes = await cloudSync.syncCollectionTemplatesToCloud(
    collectionEngine.DEFAULT_COLLECTION_TEMPLATES,
    TENANT_A_UID
  );
  const autoRes = await cloudSync.syncCollectionAutomationToCloud(
    collectionEngine.DEFAULT_AUTOMATION_SETTINGS,
    TENANT_A_UID
  );
  assert.equal(tplRes.success, true);
  assert.equal(autoRes.success, true);

  // 3) Verifica ordem correta (inst, loan, overdueSettings, company, client) no contexto de variáveis do WhatsApp
  const sampleLoan = {
    id: 'loan-ctx-1',
    contract_number: 'CTR-2026-089',
    client_id: 'cli-ctx-1',
    client_name: 'Carlos Mendes',
    requested_amount: 2000,
    released_amount: 2000,
    total_payable: 2400,
    months: 4,
    monthly_payment: 600,
    interest_rate: 5,
    status: 'APROVADO',
    created_at: '2026-10-10T00:00:00Z',
    installments: [],
  };
  const sampleInst = {
    id: 'inst-ctx-1',
    loan_id: 'loan-ctx-1',
    number: 2,
    due_date: '2026-12-10',
    amount: 600,
    paid_amount: 0,
    status: 'EM_ABERTO',
  };
  const ctx = collectionEngine.buildVariableContext(
    sampleInst,
    sampleLoan,
    { dailyFine: 10, monthlyInterest: 35 },
    { company_name: 'AlfaJuros Crédito', pix_key: 'empresa@pix.com.br', whatsapp: '11999990000' },
    { id: 'cli-ctx-1', name: 'Carlos Mendes', cpf: '11122233344', phone: '11999998888' }
  );
  assert.equal(ctx.clientName, 'Carlos Mendes');
  assert.equal(ctx.contractNumber, 'CTR-2026-089');
  assert.equal(ctx.installmentNumber, 2);
  assert.equal(ctx.totalInstallments, 4);
  assert.equal(ctx.installmentAmount, 600);
  const renderedMsg = collectionEngine.replaceDynamicVariables(
    'Olá {NOME_CLIENTE}, contrato {NUMERO_CONTRATO}, parcela {NUMERO_PARCELA}/{TOTAL_PARCELAS}: {VALOR_PARCELA}',
    ctx
  );
  assert.match(renderedMsg, /Carlos Mendes/);
  assert.match(renderedMsg, /CTR-2026-089/);
  assert.match(renderedMsg, /2\/4/);
  assert.match(renderedMsg, /600,00/);

  // 4) Verifica geração de parcelas de venda no Brique
  const briquePlan = brique.generateBriqueSaleInstallments('sale-brq-1', 2400, 4, '2026-11-15', 'MENSAL', 0);
  assert.equal(briquePlan.installmentsCount, 4);
  assert.equal(briquePlan.installmentValue, 600);
  assert.equal(briquePlan.installments.length, 4);
  assert.equal(briquePlan.installments[0].due_date, '2026-11-15');
});

test('P-12 — Round-trip integral de Acordos (capital_in_circulation), Vendas Parceladas do Brique, Configurações (PIX/WhatsApp) e Exclusão de Modelos em esquemas pré-migração', async () => {
  const { sandbox, modules } = await getCompiledRemediationModules();
  const { cloudSync, calculations } = modules;

  sandbox.reset();
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  sandbox.setSession(TENANT_A_UID, TENANT_A_EMAIL);

  // Simula banco pré-migração onde colunas novas ainda não existem (PGRST204 / 42703)
  sandbox.setMissingColumns('loans', [
    'is_agreement',
    'original_loan_id',
    'original_contract_number',
    'capital_in_circulation',
    'agreement_date',
    'agreement_total_amount',
    'agreement_down_payment',
    'agreement_installments_count',
  ]);
  sandbox.setMissingColumns('brique_sales', [
    'installments',
    'down_payment',
    'payment_type',
    'client_name',
    'product_name',
    'gross_profit',
    'net_profit',
  ]);
  sandbox.setMissingColumns('settings', [
    'pix_key',
    'whatsapp_templates',
    'grace_period_days',
    'interest_calculation_base',
  ]);

  // 1) Acordo com capital_in_circulation deve preservar capitalGirando exato após F5 (fetchCloudData)
  const agreementLoan = {
    id: 'loan_acordo_rt_1',
    contract_number: 'ACD-2026-500',
    client_id: '11111111-2222-4333-8444-555555555555',
    client_name: 'Roberto Almeida',
    client_cpf: '12345678909',
    is_agreement: true,
    original_loan_id: 'loan_orig_500',
    original_contract_number: '2026-500',
    capital_in_circulation: 1500,
    requested_amount: 1500,
    released_amount: 1500,
    total_payable: 2100,
    months: 3,
    monthly_payment: 700,
    interest_rate: 0,
    status: 'APROVADO',
    agreement_date: '2026-10-28',
    agreement_total_amount: 2400,
    agreement_down_payment: 300,
    agreement_installments_count: 3,
    observations: 'Acordo especial firmado presencialmente.',
    installments: [
      { id: 'inst_acd_rt_1', loan_id: 'loan_acordo_rt_1', number: 1, due_date: '2026-11-28', amount: 700, paid_amount: 0, status: 'EM_ABERTO' },
      { id: 'inst_acd_rt_2', loan_id: 'loan_acordo_rt_1', number: 2, due_date: '2026-12-28', amount: 700, paid_amount: 0, status: 'EM_ABERTO' },
      { id: 'inst_acd_rt_3', loan_id: 'loan_acordo_rt_1', number: 3, due_date: '2027-01-28', amount: 700, paid_amount: 0, status: 'EM_ABERTO' },
    ],
  };

  const syncAgRes = await cloudSync.syncLoanToCloud(agreementLoan, TENANT_A_UID);
  assert.equal(syncAgRes.success, true, 'Acordo deve sincronizar mesmo sem colunas nativas de acordo');

  // 2) Produto + Venda parcelada Brique com fallback para schema legado mínimo
  const prodId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  await cloudSync.syncBriqueProductToCloud(
    {
      id: prodId,
      code: 'BRQ-900',
      name: 'Notebook Corporativo',
      category: 'ELETRONICOS',
      quantity: 2,
      stock_quantity: 1,
      sold_quantity: 1,
      purchase_date: '2026-10-20',
      unit_purchase_price: 2000,
      total_cost: 4000,
      unit_real_cost: 2000,
      target_unit_sale_price: 3200,
      status: 'PARCIALMENTE_VENDIDO',
    },
    TENANT_A_UID
  );

  const saleId = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
  const briqueSaleRes = await cloudSync.syncBriqueSaleToCloud(
    {
      id: saleId,
      product_id: prodId,
      product_name: 'Notebook Corporativo',
      product_code: 'BRQ-900',
      quantity_sold: 1,
      sale_date: '2026-10-28',
      unit_sale_price: 3200,
      payment_method: 'PIX',
      payment_type: 'PARCELADO',
      down_payment: 800,
      down_payment_method: 'PIX',
      installments_count: 2,
      client_name: 'Roberto Almeida',
      client_phone: '11977776666',
      notes: 'Entrega confirmada',
      total_revenue: 3200,
      proportional_cost: 2000,
      gross_profit: 1200,
      net_profit: 1200,
      status: 'CONCLUIDA',
      installments: [
        { id: 'brq_i_1', sale_id: saleId, number: 1, due_date: '2026-11-28', amount: 1200, paid_amount: 1200, status: 'PAGA' },
        { id: 'brq_i_2', sale_id: saleId, number: 2, due_date: '2026-12-28', amount: 1200, paid_amount: 0, status: 'EM_ABERTO' },
      ],
    },
    TENANT_A_UID
  );
  assert.equal(briqueSaleRes.success, true, 'Venda parcelada do Brique deve fazer fallback sem perder dados');

  // 3) Settings com fallback quando pix_key/whatsapp_templates não existem na tabela remota
  const settingsRes = await cloudSync.syncSettingsToCloud(
    {
      company_name: 'AlfaJuros Oficial',
      cnpj: '12.345.678/0001-99',
      address: 'Av. Paulista, 1000',
      phone: '1133334444',
      whatsapp: '11999998888',
      email: 'contato@alfajuros.com.br',
      pix_key: 'pix@alfajuros.com.br',
    },
    {
      daily_fine: 12,
      monthly_interest: 30,
      days_per_month: 30,
      apply_daily_fine: true,
      apply_monthly_interest: true,
      grace_period_days: 2,
      interest_calculation_base: 'ORIGINAL',
    },
    TENANT_A_UID
  );
  assert.equal(settingsRes.success, true, 'Configurações devem fazer fallback seguro se colunas estendidas ausentes');

  // 4) Reload (F5) via fetchCloudData deve reconstruir Acordo, Parcelas do Brique e Settings com precisão
  const reloaded = await cloudSync.fetchCloudData(TENANT_A_UID);
  assert.ok(reloaded, 'fetchCloudData deve retornar snapshot válido');

  const reloadedAgreement = reloaded.loans.find((l) => l.id === 'loan_acordo_rt_1');
  assert.ok(reloadedAgreement, 'Acordo deve ser recarregado');
  assert.equal(reloadedAgreement.is_agreement, true);
  assert.equal(reloadedAgreement.original_loan_id, 'loan_orig_500');
  assert.equal(reloadedAgreement.capital_in_circulation, 1500);
  assert.equal(reloadedAgreement.observations, 'Acordo especial firmado presencialmente.');

  const summaryAfterReload = calculations.calculateConsolidatedIndicators(reloaded.loans, reloaded.overdueSettings);
  assert.equal(summaryAfterReload.capitalGirando, 1500, 'Capital girando após F5 deve preservar exatamente R$ 1.500,00');
  assert.equal(summaryAfterReload.totalEmprestadoBruto, 0, 'Acordo recarregado não pode duplicar totalEmprestadoBruto');

  const reloadedSale = reloaded.briqueSales.find((s) => s.id === saleId);
  assert.ok(reloadedSale, 'Venda parcelada do Brique deve ser recarregada');
  assert.equal(reloadedSale.payment_type, 'PARCELADO');
  assert.equal(reloadedSale.down_payment, 800);
  assert.equal(reloadedSale.client_name, 'Roberto Almeida');
  assert.equal(reloadedSale.notes, 'Entrega confirmada');
  assert.equal(reloadedSale.installments.length, 2);
  assert.equal(reloadedSale.installments[0].status, 'PAGA');
  assert.equal(reloadedSale.installments[1].amount, 1200);

  // 5) Isolamento na exclusão de modelo de cobrança (deleteCollectionTemplateFromCloud)
  await cloudSync.syncCollectionTemplatesToCloud(
    [{ id: 'tpl_custom_1', title: 'Modelo A', category: 'CUSTOM', message: 'Olá {NOME_CLIENTE}', active: true }],
    TENANT_A_UID
  );
  sandbox.setSession(TENANT_B_UID, TENANT_B_EMAIL);
  await cloudSync.syncCollectionTemplatesToCloud(
    [{ id: 'tpl_custom_1', title: 'Modelo B', category: 'CUSTOM', message: 'Oi {NOME_CLIENTE}', active: true }],
    TENANT_B_UID
  );
  const delB = await cloudSync.deleteCollectionTemplateFromCloud('tpl_custom_1', TENANT_B_UID);
  assert.equal(delB.success, true);
  assert.equal(sandbox.tables.collection_templates.length, 1, 'Apenas o modelo do Tenant B pode ser excluído');
  assert.equal(sandbox.tables.collection_templates[0].user_id, TENANT_A_UID, 'Modelo do Tenant A permanece intacto');
});

test('P-13 — Arquitetura pessoal (1 pessoa por conta via auth.uid()): 21 perfis com company_id de zeros operam sem bloqueio multiempresa, sem gravar company_id e preservando intactos os 9 registros legados sem user_id', async () => {
  const { sandbox, modules } = await getCompiledRemediationModules();
  const { cloudSync, tenantIsolation, backup } = modules;

  sandbox.reset();
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();

  // 1) Utilitários de isolamento pessoal: sem isValidCompanyUuid e com detecção de UUID de zeros
  assert.equal(tenantIsolation.isZeroPlaceholderUuid('00000000-0000-0000-0000-000000000000'), true);
  assert.equal(tenantIsolation.isZeroPlaceholderUuid('00000000-0000-0000-0000-000000000001'), true);
  assert.equal('isValidCompanyUuid' in tenantIsolation, false, 'Modelo pessoal não deve expor validador multiempresa isValidCompanyUuid');
  assert.equal('resolveTenantCompanyId' in cloudSync, false, 'Modelo pessoal não deve depender de resolveTenantCompanyId');

  // 2) Semeia o estado real confirmado no Supabase:
  //    - 21 perfis apresentando company_id com UUID fixo de zeros
  //    - 9 registros antigos sem user_id (7 cash_transactions, 1 settings, 1 audit_logs)
  const ZERO_COMPANY_UUID = '00000000-0000-0000-0000-000000000001';
  sandbox.tables.profiles.push({
    id: TENANT_A_UID,
    email: TENANT_A_EMAIL,
    role: 'OPERADOR',
    company_id: ZERO_COMPANY_UUID,
  });
  sandbox.tables.profiles.push({
    id: TENANT_B_UID,
    email: TENANT_B_EMAIL,
    role: 'OPERADOR',
    company_id: ZERO_COMPANY_UUID,
  });
  for (let i = 3; i <= 21; i++) {
    const padded = String(i).padStart(12, '0');
    sandbox.tables.profiles.push({
      id: `44444444-4444-4444-8444-${padded}`,
      email: `perfil${i}@exemplo.com`,
      role: 'OPERADOR',
      company_id: ZERO_COMPANY_UUID,
    });
  }
  assert.equal(sandbox.tables.profiles.length, 21, 'Cenário real com 21 perfis carregado');

  for (let i = 1; i <= 7; i++) {
    sandbox.tables.cash_transactions.push({
      id: `legacy_cash_${i}`,
      type: 'ENTRADA',
      category: 'APORTE_CAPITAL',
      amount: 100 * i,
      description: `Legado caixa ${i}`,
      user_id: null,
      company_id: ZERO_COMPANY_UUID,
    });
  }
  sandbox.tables.settings.push({
    id: 'fortecred_config',
    company_name: 'Config Legada',
    user_id: null,
    company_id: ZERO_COMPANY_UUID,
  });
  sandbox.tables.audit_logs.push({
    id: 'legacy_audit_1',
    action: 'LEGACY_EVENT',
    details: 'Log legado sem user_id',
    user_id: null,
    company_id: null,
  });

  const snapshotLegacyBefore = structuredClone({
    cash: sandbox.tables.cash_transactions,
    settings: sandbox.tables.settings,
    audit: sandbox.tables.audit_logs,
  });

  // 3) Rejeita gravação sem sessão autenticada (impede novos registros com user_id nulo)
  sandbox.setSession(null, null);
  const unauthCash = await cloudSync.syncCashTransactionToCloud({
    id: 'cash_unauth_attempt',
    type: 'ENTRADA',
    category: 'APORTE_CAPITAL',
    amount: 500,
    description: 'Tentativa sem login',
    date: '2026-10-29',
  });
  const unauthSettings = await cloudSync.syncSettingsToCloud(
    { company_name: 'Sem Login', cnpj: '00', address: '', phone: '', whatsapp: '', email: '' },
    { daily_fine: 10, monthly_interest: 30, days_per_month: 30, apply_daily_fine: true, apply_monthly_interest: true }
  );
  const unauthAudit = await cloudSync.syncAuditLogToCloud({
    id: '99991111-2222-4333-8444-555555555555',
    action: 'TESTE_UNAUTH',
    details: 'Sem sessão',
    category: 'SISTEMA',
  });
  const unauthClient = await cloudSync.syncClientToCloud({
    id: '99992222-2222-4333-8444-555555555555',
    name: 'Cliente Sem Sessão',
    cpf: '12345678909',
  });
  assert.equal(unauthCash.success, false);
  assert.equal(unauthSettings.success, false);
  assert.equal(unauthAudit.success, false);
  assert.equal(unauthClient.success, false);

  // 4) Conta pessoal autenticada (mesmo com profiles.company_id = UUID de zeros!) opera normalmente
  //    vinculando todos os registros exclusivamente a user_id = auth.uid() e SEM company_id
  sandbox.setSession(TENANT_A_UID, TENANT_A_EMAIL, {});
  sandbox.setMissingColumns('cash_transactions', ['origin']);
  sandbox.setMissingColumns('settings', ['pix_key', 'whatsapp_templates']);

  const okClient = await cloudSync.syncClientToCloud(
    {
      id: '55551111-2222-4333-8444-555555555555',
      name: 'Ana Pessoal',
      cpf: '12345678909',
      phone: '11999991111',
      status: 'ATIVO',
      company_id: ZERO_COMPANY_UUID,
    },
    TENANT_A_UID
  );
  const okLoan = await cloudSync.syncLoanToCloud(
    {
      id: '55552222-2222-4333-8444-555555555555',
      contract_number: 'PES-001',
      client_id: '55551111-2222-4333-8444-555555555555',
      client_name: 'Ana Pessoal',
      requested_amount: 1000,
      released_amount: 1000,
      total_payable: 1200,
      months: 2,
      monthly_payment: 600,
      interest_rate: 10,
      status: 'APROVADO',
      company_id: ZERO_COMPANY_UUID,
      installments: [
        {
          id: '55553333-2222-4333-8444-555555555555',
          loan_id: '55552222-2222-4333-8444-555555555555',
          number: 1,
          due_date: '2026-11-29',
          amount: 600,
          paid_amount: 0,
          status: 'EM_ABERTO',
          company_id: ZERO_COMPANY_UUID,
        },
      ],
    },
    TENANT_A_UID
  );
  const okPayment = await cloudSync.syncPaymentToCloud(
    {
      id: '55554444-2222-4333-8444-555555555555',
      loan_id: '55552222-2222-4333-8444-555555555555',
      installment_id: '55553333-2222-4333-8444-555555555555',
      amount_paid: 600,
      payment_date: '2026-10-29',
      payment_method: 'PIX',
      company_id: ZERO_COMPANY_UUID,
    },
    undefined,
    TENANT_A_UID
  );
  const okCash = await cloudSync.syncCashTransactionToCloud(
    {
      id: '77771111-2222-4333-8444-555555555555',
      type: 'ENTRADA',
      category: 'APORTE_CAPITAL',
      amount: 2500,
      description: 'Aporte conta pessoal',
      origin: 'EMPRESTIMO',
      company_id: ZERO_COMPANY_UUID,
      date: '2026-10-29',
    },
    TENANT_A_UID
  );
  const okSettings = await cloudSync.syncSettingsToCloud(
    { company_name: 'AlfaJuros Pessoal', cnpj: '', address: 'Rua A', phone: '11999990000', whatsapp: '11999990000', email: TENANT_A_EMAIL, pix_key: 'pix@alfa.com' },
    { daily_fine: 10, monthly_interest: 35, days_per_month: 30, apply_daily_fine: true, apply_monthly_interest: true },
    TENANT_A_UID
  );
  const okAudit = await cloudSync.syncAuditLogToCloud(
    {
      id: '66661111-2222-4333-8444-555555555555',
      action: 'APORTE_CRIADO',
      details: 'Registro vinculado exclusivamente ao usuário autenticado',
      category: 'FINANCEIRO',
      company_id: ZERO_COMPANY_UUID,
    },
    TENANT_A_UID
  );

  assert.equal(okClient.success, true);
  assert.equal(okLoan.success, true);
  assert.equal(okPayment.success, true);
  assert.equal(okCash.success, true);
  assert.equal(okSettings.success, true);
  assert.equal(okAudit.success, true);

  const savedClient = sandbox.tables.clients.find((r) => r.id === '55551111-2222-4333-8444-555555555555');
  const savedLoan = sandbox.tables.loans.find((r) => r.id === '55552222-2222-4333-8444-555555555555');
  const savedInst = sandbox.tables.loan_installments.find((r) => r.id === '55553333-2222-4333-8444-555555555555');
  const savedPayment = sandbox.tables.payments.find((r) => r.id === '55554444-2222-4333-8444-555555555555');
  const savedCash = sandbox.tables.cash_transactions.find((r) => r.id === '77771111-2222-4333-8444-555555555555');
  const savedSettings = sandbox.tables.settings.find((r) => r.id === `settings_${TENANT_A_UID}`);
  const savedAudit = sandbox.tables.audit_logs.find((r) => r.id === '66661111-2222-4333-8444-555555555555');

  for (const [label, row] of [
    ['clients', savedClient],
    ['loans', savedLoan],
    ['loan_installments', savedInst],
    ['payments', savedPayment],
    ['cash_transactions', savedCash],
    ['settings', savedSettings],
    ['audit_logs', savedAudit],
  ]) {
    assert.ok(row, `Registro em ${label} deve existir`);
    assert.equal(row.user_id, TENANT_A_UID, `${label} deve pertencer a auth.uid()`);
    assert.equal('company_id' in row, false, `${label} não deve gravar company_id (nem UUID de zeros nem ID inventado)`);
  }

  // 5) Outra conta pessoal (TENANT_B_UID) não acessa registros de TENANT_A_UID nem os 9 registros órfãos
  sandbox.setSession(TENANT_B_UID, TENANT_B_EMAIL, {});
  const dataForB = await cloudSync.fetchCloudData(TENANT_B_UID);
  const { data: paymentsForB } = await sandbox.clientMock.from('payments').select('*');
  assert.ok(dataForB);
  assert.equal(dataForB.clients.length, 0);
  assert.equal(dataForB.loans.length, 0);
  assert.equal((paymentsForB || []).length, 0, 'Conta B não pode ver pagamentos de Conta A');
  assert.equal(dataForB.cashTransactions.length, 0, 'Conta B não pode ver caixa de Conta A nem os 7 legados sem user_id');
  assert.equal(dataForB.auditLogs.length, 0, 'Conta B não pode ver logs de Conta A nem o legado sem user_id');
  assert.equal(dataForB.companySettings ?? null, null, 'Conta B não pode herdar settings de Conta A nem o legado sem user_id');

  // 6) Restauração de backup ZIP real contendo company_id de zeros funciona na conta pessoal e descarta company_id
  const emptySnapshot = {
    clients: [],
    loans: [],
    cashTransactions: [],
    collectionLogs: [],
    auditLogs: [],
    briqueProducts: [],
    briqueSales: [],
    companySettings: { company_name: 'Conta Beta', cnpj: '', address: '', phone: '', whatsapp: '', email: TENANT_B_EMAIL },
    overdueSettings: { daily_fine: 10, monthly_interest: 30, days_per_month: 30, apply_daily_fine: true, apply_monthly_interest: true },
  };
  sandbox.tables.clients.push({
    id: '88881111-2222-4333-8444-555555555555',
    name: 'Cliente Restaurado Beta',
    cpf: '98765432100',
    phone: '11988880000',
    status: 'ATIVO',
    user_id: TENANT_B_UID,
    company_id: ZERO_COMPANY_UUID,
  });
  const createdPkg = await backup.createStructuredBackup({
    userEmail: TENANT_B_EMAIL,
    backupType: 'MANUAL',
    dataSnapshot: emptySnapshot,
  });
  sandbox.tables.clients = sandbox.tables.clients.filter((c) => c.id !== '88881111-2222-4333-8444-555555555555');
  const restoreRes = await backup.restoreBackup({
    fileOrBlob: createdPkg.blob,
    userEmail: TENANT_B_EMAIL,
    selectedTables: ['clients'],
    dataSnapshotForPreBackup: emptySnapshot,
  });
  assert.equal(restoreRes.success, true, `Restauração em conta pessoal deve funcionar (${restoreRes.message})`);
  const restoredClientB = sandbox.tables.clients.find((c) => c.id === '88881111-2222-4333-8444-555555555555');
  assert.ok(restoredClientB);
  assert.equal(restoredClientB.user_id, TENANT_B_UID);
  assert.equal('company_id' in restoredClientB, false, 'Restauração deve descartar company_id legado');

  // 7) Os 9 registros existentes com user_id nulo permanecem 100% intactos (nem apagados nem alterados)
  assert.deepEqual(sandbox.tables.cash_transactions.slice(0, 7), snapshotLegacyBefore.cash);
  assert.deepEqual(sandbox.tables.settings.slice(0, 1), snapshotLegacyBefore.settings);
  assert.deepEqual(sandbox.tables.audit_logs.slice(0, 1), snapshotLegacyBefore.audit);

  // 8) Auditoria estática da migração canônica v2.3: modelo pessoal coerente, sem company_id obrigatório e sem tocar nos 9 legados
  const canonicalRaw = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/20261027_canonical_security_and_schema_remediation.sql'),
    'utf8'
  );
  const canonicalNoComments = canonicalRaw.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(canonicalNoComments, /cash_transactions_user_id_required_check/);
  assert.match(canonicalNoComments, /settings_user_id_required_check/);
  assert.match(canonicalNoComments, /audit_logs_user_id_required_check/);
  assert.match(canonicalNoComments, /_company_id_no_zero_placeholder_check/);
  assert.match(canonicalNoComments, /ALTER\s+COLUMN\s+company_id\s+DROP\s+NOT\s+NULL/i);
  assert.match(canonicalNoComments, /DROP\s+FUNCTION\s+IF\s+EXISTS\s+public\.tr_enforce_company_id\(\)/i);
  assert.equal(/SET\s+company_id\s*=\s*id\b/i.test(canonicalNoComments), false, 'Proibido inventar company_id = user.id em profiles');
  assert.equal(/NEW\.company_id\s*:=\s*NEW\.id\b/i.test(canonicalNoComments), false, 'Proibido inventar NEW.company_id := NEW.id');
  assert.equal(
    /UPDATE\s+public\.%I\s+SET\s+company_id\s*=\s*NULL\s+WHERE\s+user_id\s+IS\s+NULL/i.test(canonicalNoComments),
    false,
    'Proibido alterar os 9 registros existentes com user_id IS NULL'
  );
});



