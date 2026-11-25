import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { build as viteBuild } from 'vite';

const ROOT_DIR = process.cwd();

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
    return this.map.has(key) ? this.map.get(key) : null;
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
 * Simulador completo do Supabase Auth + PostgREST com políticas RLS reais
 * espelhando exatamente `supabase/migrations/20261025_strict_multi_tenant_isolation.sql`
 * (e opção `enforceRls = false` para comprovar a defesa em profundidade no cliente/serviço).
 */
function createMockSupabaseEnv({ enforceRls = true } = {}) {
  const db = {
    profiles: [],
    clients: [],
    loans: [],
    loan_installments: [],
    payments: [],
    cash_transactions: [],
    collections: [],
    audit_logs: [],
    settings: [],
    brique_products: [],
    brique_sales: [],
    notifications: [],
    notification_settings: [],
    user_subscriptions: [],
  };

  let currentSessionUser = null;

  const setAuthenticatedUser = (user) => {
    currentSessionUser = user
      ? {
          app_metadata: {},
          ...user,
        }
      : null;
  };

  const canReadRow = (table, row, uid) => {
    if (!enforceRls) return true;
    if (!uid) return false;
    if (table === 'profiles') return row.id === uid;
    if (table === 'loan_installments') {
      if (row.user_id !== uid) return false;
      const parentLoan = db.loans.find((l) => l.id === row.loan_id);
      return Boolean(parentLoan && parentLoan.user_id === uid);
    }
    if (table === 'payments') {
      if (row.user_id !== uid) return false;
      const parentLoan = db.loans.find((l) => l.id === row.loan_id);
      return Boolean(parentLoan && parentLoan.user_id === uid);
    }
    return row.user_id === uid;
  };

  const validateWriteRow = (table, incoming, uid) => {
    if (!enforceRls) return { ok: true, row: { ...incoming } };
    if (!uid) {
      return { ok: false, error: { code: '42501', message: 'new row violates row-level security policy (unauthenticated)' } };
    }

    // Trigger tr_enforce_tenant_owner simulation
    const row = { ...incoming };
    if (table !== 'profiles') {
      if (row.user_id && row.user_id !== uid) {
        return {
          ok: false,
          error: { code: '42501', message: `Violacao de isolamento multi-tenant na tabela ${table}` },
        };
      }
      row.user_id = uid;
    } else if (row.id !== uid) {
      return { ok: false, error: { code: '42501', message: 'profiles_update_own violation' } };
    }

    // FK parent ownership checks (EXISTS policies)
    if (table === 'loans' && row.client_id) {
      const client = db.clients.find((c) => c.id === row.client_id);
      if (!client || client.user_id !== uid) {
        return { ok: false, error: { code: '42501', message: 'RLS violation: client belongs to another account' } };
      }
    }
    if (table === 'loan_installments') {
      const parentLoan = db.loans.find((l) => l.id === row.loan_id);
      if (!parentLoan || parentLoan.user_id !== uid) {
        return { ok: false, error: { code: '42501', message: 'RLS violation: loan belongs to another account' } };
      }
    }
    if (table === 'payments') {
      const parentLoan = db.loans.find((l) => l.id === row.loan_id);
      if (!parentLoan || parentLoan.user_id !== uid) {
        return { ok: false, error: { code: '42501', message: 'RLS violation: payment loan belongs to another account' } };
      }
      if (row.installment_id) {
        const parentInst = db.loan_installments.find((i) => i.id === row.installment_id);
        if (!parentInst || parentInst.user_id !== uid) {
          return { ok: false, error: { code: '42501', message: 'RLS violation: installment belongs to another account' } };
        }
      }
    }

    return { ok: true, row };
  };

  class QueryBuilder {
    constructor(table) {
      this.table = table;
      this.op = 'select';
      this.payload = null;
      this.upsertOpts = {};
      this.filters = [];
      this.singleMode = null;
    }

    select() {
      return this;
    }

    insert(rows) {
      this.op = 'insert';
      this.payload = Array.isArray(rows) ? rows : [rows];
      return this;
    }

    upsert(rows, opts = {}) {
      this.op = 'upsert';
      this.payload = Array.isArray(rows) ? rows : [rows];
      this.upsertOpts = opts;
      return this;
    }

    update(patch) {
      this.op = 'update';
      this.payload = patch;
      return this;
    }

    delete() {
      this.op = 'delete';
      return this;
    }

    eq(col, val) {
      this.filters.push((r) => r[col] === val);
      return this;
    }

    neq(col, val) {
      this.filters.push((r) => r[col] !== val);
      return this;
    }

    in(col, vals) {
      const set = new Set(vals || []);
      this.filters.push((r) => set.has(r[col]));
      return this;
    }

    lt(col, val) {
      this.filters.push((r) => String(r[col] || '') < String(val));
      return this;
    }

    ilike(col, val) {
      const target = String(val || '').toLowerCase();
      this.filters.push((r) => String(r[col] || '').toLowerCase() === target);
      return this;
    }

    order() {
      return this;
    }

    limit() {
      return this;
    }

    maybeSingle() {
      this.singleMode = 'maybeSingle';
      return this._exec();
    }

    single() {
      this.singleMode = 'single';
      return this._exec();
    }

    then(resolve, reject) {
      return this._exec().then(resolve, reject);
    }

    async _exec() {
      const uid = currentSessionUser?.id || null;
      const rows = db[this.table];
      if (!rows) {
        return { data: null, error: { message: `Unknown table ${this.table}` } };
      }

      const matchesFilters = (r) => this.filters.every((fn) => fn(r));

      if (this.op === 'select') {
        const visible = rows.filter((r) => canReadRow(this.table, r, uid) && matchesFilters(r));
        if (this.singleMode === 'maybeSingle') {
          return { data: visible[0] ? { ...visible[0] } : null, error: null };
        }
        if (this.singleMode === 'single') {
          if (!visible[0]) return { data: null, error: { code: 'PGRST116', message: 'No rows found' } };
          return { data: { ...visible[0] }, error: null };
        }
        return { data: visible.map((r) => ({ ...r })), error: null };
      }

      if (this.op === 'insert' || this.op === 'upsert') {
        const conflictCols = (this.upsertOpts?.onConflict || 'id').split(',').map((s) => s.trim());
        const inserted = [];
        for (const rawItem of this.payload) {
          const check = validateWriteRow(this.table, rawItem, uid);
          if (!check.ok) return { data: null, error: check.error };
          const cleanRow = check.row;

          const existingIdx = rows.findIndex((existing) =>
            conflictCols.every((c) => existing[c] !== undefined && existing[c] === cleanRow[c])
          );

          if (existingIdx >= 0) {
            if (this.op === 'insert') {
              return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
            }
            // RLS USING check on existing row before UPDATE in UPSERT!
            if (enforceRls && !canReadRow(this.table, rows[existingIdx], uid)) {
              return {
                data: null,
                error: { code: '42501', message: 'new row violates row-level security policy (cannot overwrite another user record)' },
              };
            }
            rows[existingIdx] = { ...rows[existingIdx], ...cleanRow };
            inserted.push({ ...rows[existingIdx] });
          } else {
            rows.push(cleanRow);
            inserted.push({ ...cleanRow });
          }
        }
        const out = this.singleMode ? inserted[0] ?? null : inserted;
        return { data: out, error: null };
      }

      if (this.op === 'update') {
        const updated = [];
        for (let i = 0; i < rows.length; i++) {
          if (canReadRow(this.table, rows[i], uid) && matchesFilters(rows[i])) {
            const candidate = { ...rows[i], ...this.payload };
            if (enforceRls && this.table !== 'profiles' && rows[i].user_id && candidate.user_id !== rows[i].user_id) {
              return {
                data: null,
                error: { code: '42501', message: 'Transferencia de propriedade de registro entre contas nao permitida' },
              };
            }
            const check = validateWriteRow(this.table, candidate, uid);
            if (!check.ok) return { data: null, error: check.error };
            rows[i] = check.row;
            updated.push({ ...rows[i] });
          }
        }
        return { data: updated, error: null };
      }

      if (this.op === 'delete') {
        const kept = [];
        const deleted = [];
        for (const r of rows) {
          if (canReadRow(this.table, r, uid) && matchesFilters(r)) {
            deleted.push(r);
          } else {
            kept.push(r);
          }
        }
        db[this.table] = kept;
        return { data: deleted, error: null };
      }

      return { data: null, error: null };
    }
  }

  const supabaseMock = {
    auth: {
      async getSession() {
        return {
          data: {
            session: currentSessionUser ? { user: { ...currentSessionUser } } : null,
          },
          error: null,
        };
      },
      async getUser() {
        return {
          data: {
            user: currentSessionUser ? { ...currentSessionUser } : null,
          },
          error: null,
        };
      },
    },
    from(table) {
      return new QueryBuilder(table);
    },
    async rpc(fnName, args) {
      const uid = currentSessionUser?.id || null;
      if (fnName === 'check_user_access' || fnName === 'ensure_user_trial') {
        if (!uid || args?.target_user_id !== uid) {
          return { data: null, error: { code: '42501', message: 'Acesso negado: operacao permitida apenas para a propria conta autenticada.' } };
        }
        return {
          data: {
            hasAccess: true,
            reason: 'trial_active',
            status: 'trial',
            trialDaysRemaining: 5,
            trialHoursRemaining: 120,
          },
          error: null,
        };
      }
      return { data: null, error: { message: 'RPC not mocked, use table fallback' } };
    },
    channel() {
      const ch = {
        on() {
          return ch;
        },
        subscribe() {
          return ch;
        },
      };
      return ch;
    },
    removeChannel() {},
  };

  return { db, supabaseMock, setAuthenticatedUser };
}

let bundledModules = null;
let mockEnvRef = null;

before(async () => {
  globalThis.localStorage = new MemoryStorage();
  globalThis.sessionStorage = new MemoryStorage();

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alfajuros-isolation-test-'));

  const mockSupabasePath = path.join(tmpDir, 'mockSupabaseEntry.js');
  fs.writeFileSync(
    mockSupabasePath,
    `
export const isSupabaseConfigured = true;
export const checkIsSupabaseConfigured = () => true;
export const supabase = new Proxy({}, {
  get(_target, prop) {
    return globalThis.__ALFAJUROS_TEST_SUPABASE__[prop];
  }
});
`,
    'utf8'
  );

  const entryPath = path.join(tmpDir, 'bundleEntry.ts');
  fs.writeFileSync(
    entryPath,
    `
export * from ${JSON.stringify(path.join(ROOT_DIR, 'src/lib/tenantIsolation.ts'))};
export * from ${JSON.stringify(path.join(ROOT_DIR, 'src/lib/fortecredCalculations.ts'))};
export * from ${JSON.stringify(path.join(ROOT_DIR, 'src/lib/fortecredCloudSync.ts'))};
export * from ${JSON.stringify(path.join(ROOT_DIR, 'src/lib/fortecredNotifications.ts'))};
export * from ${JSON.stringify(path.join(ROOT_DIR, 'src/lib/subscriptionService.ts'))};
`,
    'utf8'
  );

  await viteBuild({
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    resolve: {
      alias: [
        {
          find: /^\.\/supabase(\.ts)?$/,
          replacement: mockSupabasePath,
        },
        {
          find: /^\.\.\/lib\/supabase(\.ts)?$/,
          replacement: mockSupabasePath,
        },
      ],
    },
    build: {
      outDir: path.join(tmpDir, 'dist'),
      emptyOutDir: true,
      minify: false,
      lib: {
        entry: entryPath,
        formats: ['es'],
        fileName: () => 'bundle.mjs',
      },
    },
  });

  const bundleUrl = pathToFileURL(path.join(tmpDir, 'dist', 'bundle.mjs')).href;
  bundledModules = await import(bundleUrl);
});

describe('AlfaJuros — Isolamento Multi-Tenant Definitivo (Testes Obrigatórios A–E + Auditoria SQL)', () => {
  test('Auditoria Estática de Banco de Dados e Migração RLS (Zero USING(true), anon revogado, backup seguro)', () => {
    const migrationSql = fs.readFileSync(
      path.join(ROOT_DIR, 'supabase/migrations/20261025_strict_multi_tenant_isolation.sql'),
      'utf8'
    );
    const corrigirSql = fs.readFileSync(
      path.join(ROOT_DIR, 'supabase/CORRIGIR_SUPABASE.sql'),
      'utf8'
    );

    const stripComments = (sql) =>
      sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

    const cleanMigration = stripComments(migrationSql);
    const cleanCorrigir = stripComments(corrigirSql);

    // Proíbe políticas permissivas USING (true) ou WITH CHECK (true)
    assert.equal(/USING\s*\(\s*true\s*\)/i.test(cleanMigration), false, 'Migração não pode conter USING (true)');
    assert.equal(/WITH\s+CHECK\s*\(\s*true\s*\)/i.test(cleanMigration), false, 'Migração não pode conter WITH CHECK (true)');
    assert.equal(/USING\s*\(\s*true\s*\)/i.test(cleanCorrigir), false, 'CORRIGIR_SUPABASE.sql não pode conter USING (true)');

    // Confirma revogação do papel anônimo (anon) e criação de backup não-destrutivo
    assert.match(cleanMigration, /REVOKE\s+ALL\s+ON\s+ALL\s+TABLES\s+IN\s+SCHEMA\s+public\s+FROM\s+anon/i);
    assert.match(cleanMigration, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.legacy_unowned_records_backup/i);
    assert.match(cleanMigration, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.tr_enforce_tenant_owner/i);
    assert.match(cleanMigration, /idx_clients_user_cpf_unique/i);

    // Confirma que não há comandos destrutivos de perda de dados (TRUNCATE ou DROP TABLE em tabelas de negócio)
    assert.equal(/TRUNCATE\s+TABLE/i.test(cleanMigration), false, 'Proibido TRUNCATE TABLE');
    assert.equal(/DROP\s+TABLE\s+(IF\s+EXISTS\s+)?(public\.)?(clients|loans|loan_installments|payments|cash_transactions)/i.test(cleanMigration), false);
  });

  test('Teste A — Nova conta inicia 100% zerada mesmo quando já existem dados de outra conta no banco e lixo legado no navegador', async () => {
    const env = createMockSupabaseEnv({ enforceRls: true });
    globalThis.__ALFAJUROS_TEST_SUPABASE__ = env.supabaseMock;
    globalThis.localStorage.clear();
    globalThis.sessionStorage.clear();

    const userExisting = { id: '08fc3fc8-bab1-4d96-b0e8-37a30cff2b63', email: 'conta.existente@alfajuros.com' };
    const userNew = { id: 'ce029d2e-8f77-4bd2-b1d0-a2d4d13d24e4', email: 'nova.conta@alfajuros.com' };

    // Popula dados na conta existente (simulando exatamente o cenário real de produção: 28 empréstimos ativos etc.)
    env.setAuthenticatedUser(userExisting);
    await bundledModules.syncClientToCloud({
      id: 'cli_existing_1',
      name: 'Cliente Antigo',
      cpf: '111.222.333-44',
      phone: '11999990000',
      credit_limit: 20000,
      status: 'ATIVO',
      created_at: '2026-09-01',
    });
    await bundledModules.syncLoanToCloud({
      id: 'loan_existing_1',
      contract_number: 'CTR-001',
      client_id: 'cli_existing_1',
      client_name: 'Cliente Antigo',
      requested_amount: 18100,
      released_amount: 18100,
      interest_rate: 20,
      months: 1,
      total_payable: 21854.5,
      monthly_payment: 21854.5,
      status: 'APROVADO',
      created_at: '2026-09-01',
      installments: [
        {
          id: 'inst_existing_1',
          loan_id: 'loan_existing_1',
          number: 1,
          due_date: '2026-09-15',
          amount: 21854.5,
          paid_amount: 0,
          status: 'ATRASADA',
        },
      ],
    });

    // Simula chaves globais legadas deixadas no navegador antes da criação da nova conta
    globalThis.localStorage.setItem('fortecred_data_loans_v1', JSON.stringify([{ id: 'loan_existing_1', released_amount: 18100 }]));
    globalThis.localStorage.setItem('fortecred_data_clients_v1', JSON.stringify([{ id: 'cli_existing_1', name: 'Cliente Antigo' }]));
    globalThis.localStorage.setItem('alfajuros_active_user_id', userExisting.id);

    // 1 & 2. Cria e autentica na Conta Nova
    bundledModules.purgeLegacyUnscopedStorage();
    env.setAuthenticatedUser(userNew);

    // 3. Busca dados da Conta Nova no backend e calcula o Dashboard Financeiro
    const cloudNew = await bundledModules.fetchCloudData(userNew.id);
    assert.ok(cloudNew, 'fetchCloudData deve responder para a nova conta autenticada');
    assert.equal(cloudNew.verifiedUserId, userNew.id);
    assert.equal(cloudNew.clients.length, 0);
    assert.equal(cloudNew.loans.length, 0);
    assert.equal(cloudNew.cashTransactions.length, 0);
    assert.equal(cloudNew.collectionLogs.length, 0);
    assert.equal(cloudNew.auditLogs.length, 0);
    assert.equal(cloudNew.companySettings, null);
    assert.equal(cloudNew.overdueSettings, null);

    // 4. Confirma que todos os indicadores financeiros começam exatamente zerados
    const summaryNew = bundledModules.computeDashboardFinancialSummary({
      loans: cloudNew.loans,
      clients: cloudNew.clients,
      briqueSales: cloudNew.briqueSales,
      referenceDate: '2026-10-25',
    });

    assert.equal(summaryNew.meuLucroMes, 0, 'Meu lucro deve ser R$ 0,00');
    assert.equal(summaryNew.lucroAcumulado, 0, 'Acumulado total deve ser R$ 0,00');
    assert.deepEqual(summaryNew.monthlyProfitMap, {}, 'Histórico mensal sem movimentações');
    assert.equal(summaryNew.capitalGirando, 0, 'Capital girando deve ser R$ 0,00');
    assert.equal(summaryNew.totalAReceber, 0, 'Total a receber deve ser R$ 0,00');
    assert.equal(summaryNew.emAtraso, 0, 'Em atraso deve ser R$ 0,00');
    assert.equal(summaryNew.activeLoansCount, 0, 'Empréstimos ativos deve ser 0');
    assert.equal(summaryNew.overdueLoansCount, 0, 'Empréstimos atrasados deve ser 0');
    assert.equal(summaryNew.clientsCount, 0, 'Clientes deve ser 0');
    assert.equal(summaryNew.pendingCollectionsCount, 0, 'Cobranças deve ser 0');

    // Confirma que chaves legadas foram removidas
    assert.equal(globalThis.localStorage.getItem('fortecred_data_loans_v1'), null);
    assert.equal(globalThis.localStorage.getItem('alfajuros_active_user_id'), null);
  });

  test('Teste B — Isolamento completo entre duas contas independentes (Conta A com movimentações vs Conta B zerada)', async () => {
    const env = createMockSupabaseEnv({ enforceRls: true });
    globalThis.__ALFAJUROS_TEST_SUPABASE__ = env.supabaseMock;
    globalThis.localStorage.clear();
    globalThis.sessionStorage.clear();

    const accountA = { id: '11111111-1111-4111-8111-111111111111', email: 'conta.a@alfajuros.com' };
    const accountB = { id: '22222222-2222-4222-8222-222222222222', email: 'conta.b@alfajuros.com' };

    // Login na Conta A: cadastra cliente, empréstimo, parcelas, pagamento e cobrança
    env.setAuthenticatedUser(accountA);

    const clientA = {
      id: 'cli_A_01',
      name: 'Roberto Almeida',
      cpf: '555.666.777-88',
      phone: '11988887777',
      credit_limit: 10000,
      status: 'ATIVO',
      created_at: '2026-10-01',
    };
    assert.equal((await bundledModules.syncClientToCloud(clientA, accountA.id)).success, true);

    const loanA = {
      id: 'loan_A_01',
      contract_number: 'CTR-A-100',
      client_id: 'cli_A_01',
      client_name: 'Roberto Almeida',
      requested_amount: 2000,
      released_amount: 2000,
      interest_rate: 30,
      months: 2,
      total_payable: 2600,
      monthly_payment: 1300,
      status: 'APROVADO',
      created_at: '2026-10-01',
      installments: [
        {
          id: 'inst_A_01',
          loan_id: 'loan_A_01',
          number: 1,
          due_date: '2026-10-10',
          amount: 1300,
          paid_amount: 1300,
          paid_at: '2026-10-10T14:00:00.000Z',
          status: 'PAGA',
        },
        {
          id: 'inst_A_02',
          loan_id: 'loan_A_01',
          number: 2,
          due_date: '2026-11-10',
          amount: 1300,
          paid_amount: 0,
          status: 'EM_ABERTO',
        },
      ],
    };
    assert.equal((await bundledModules.syncLoanToCloud(loanA, accountA.id)).success, true);

    const paymentA = {
      id: 'pay_A_01',
      receipt_number: 'REC-2026-10001',
      contract_number: 'CTR-A-100',
      loan_id: 'loan_A_01',
      installment_id: 'inst_A_01',
      installment_number: 1,
      client_name: 'Roberto Almeida',
      amount: 1300,
      amount_paid: 1300,
      principal_paid: 1000,
      fine_paid: 0,
      interest_paid: 300,
      payment_method: 'PIX',
      payment_date: '2026-10-10',
    };
    assert.equal((await bundledModules.syncPaymentToCloud(paymentA, 'idemp_A_1', accountA.id)).success, true);

    const cashA = {
      id: 'tx_A_01',
      type: 'ENTRADA',
      category: 'PAGAMENTO_PARCELA',
      amount: 1300,
      description: 'Parcela 1 CTR-A-100',
      operator_email: accountA.email,
      date: '2026-10-10T14:00:00.000Z',
    };
    assert.equal((await bundledModules.syncCashTransactionToCloud(cashA, accountA.id)).success, true);

    // Confirma indicadores da Conta A
    const dataA = await bundledModules.fetchCloudData(accountA.id);
    assert.equal(dataA.clients.length, 1);
    assert.equal(dataA.loans.length, 1);
    const summaryA = bundledModules.computeDashboardFinancialSummary({
      loans: dataA.loans,
      clients: dataA.clients,
      referenceDate: '2026-10-25',
    });
    assert.equal(summaryA.meuLucroMes, 300);
    assert.equal(summaryA.capitalGirando, 1000);
    assert.equal(summaryA.totalAReceber, 1300);
    assert.equal(summaryA.activeLoansCount, 1);

    // Sai da Conta A e entra na Conta B
    env.setAuthenticatedUser(accountB);
    const dataB = await bundledModules.fetchCloudData(accountB.id);
    assert.ok(dataB);
    assert.equal(dataB.clients.length, 0);
    assert.equal(dataB.loans.length, 0);
    assert.equal(dataB.cashTransactions.length, 0);

    const summaryB = bundledModules.computeDashboardFinancialSummary({
      loans: dataB.loans,
      clients: dataB.clients,
      referenceDate: '2026-10-25',
    });
    assert.equal(summaryB.meuLucroMes, 0);
    assert.equal(summaryB.lucroAcumulado, 0);
    assert.equal(summaryB.capitalGirando, 0);
    assert.equal(summaryB.totalAReceber, 0);
    assert.equal(summaryB.emAtraso, 0);
    assert.equal(summaryB.activeLoansCount, 0);
    assert.equal(summaryB.overdueLoansCount, 0);
    assert.equal(summaryB.clientsCount, 0);
  });

  test('Teste C — Isolamento no backend e na camada de sincronização (tentativa de leitura, edição e exclusão cruzada negada)', async () => {
    const env = createMockSupabaseEnv({ enforceRls: true });
    globalThis.__ALFAJUROS_TEST_SUPABASE__ = env.supabaseMock;

    const accountA = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner.a@alfajuros.com' };
    const accountB = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'attacker.b@alfajuros.com' };

    // Conta A cria cliente e empréstimo legítimos
    env.setAuthenticatedUser(accountA);
    await bundledModules.syncClientToCloud({
      id: 'cli_protected_A',
      name: 'Cliente Protegido A',
      cpf: '999.888.777-66',
      phone: '11977776666',
      credit_limit: 5000,
      status: 'ATIVO',
      created_at: '2026-10-05',
    });
    await bundledModules.syncLoanToCloud({
      id: 'loan_protected_A',
      contract_number: 'CTR-PROT-01',
      client_id: 'cli_protected_A',
      client_name: 'Cliente Protegido A',
      requested_amount: 1000,
      released_amount: 1000,
      interest_rate: 25,
      months: 1,
      total_payable: 1250,
      monthly_payment: 1250,
      status: 'APROVADO',
      created_at: '2026-10-05',
      installments: [
        {
          id: 'inst_protected_A',
          loan_id: 'loan_protected_A',
          number: 1,
          due_date: '2026-11-05',
          amount: 1250,
          paid_amount: 0,
          status: 'EM_ABERTO',
        },
      ],
    });

    // Autentica na Conta B e tenta ataques manuais / cross-tenant
    env.setAuthenticatedUser(accountB);

    // C.1 — Tentar forçar fetchCloudData passando o UID da Conta A enquanto logado na Conta B
    const spoofedFetch = await bundledModules.fetchCloudData(accountA.id);
    assert.equal(spoofedFetch, null, 'fetchCloudData deve recusar quando expectedUserId diverge da sessão autenticada');

    // C.2 — Tentar consultar diretamente via Supabase query um empréstimo da Conta A pelo ID
    const directSelect = await env.supabaseMock.from('loans').select('*').eq('id', 'loan_protected_A');
    assert.equal(directSelect.data.length, 0, 'RLS impede leitura direta do empréstimo da Conta A pela Conta B');

    // C.3 — Tentar sobrescrever/editar empréstimo da Conta A enviando o mesmo ID (loan_protected_A) pela Conta B
    const hijackLoanRes = await bundledModules.syncLoanToCloud({
      id: 'loan_protected_A',
      contract_number: 'CTR-HACKED',
      client_id: 'cli_protected_A',
      client_name: 'Hackeado',
      requested_amount: 1,
      released_amount: 1,
      interest_rate: 0,
      months: 1,
      total_payable: 1,
      monthly_payment: 1,
      status: 'QUITADO',
      created_at: '2026-10-05',
      installments: [],
    });
    assert.equal(hijackLoanRes.success, false, 'Não pode editar/sobrescrever empréstimo pertencente à Conta A');

    // C.4 — Tentar excluir empréstimo ou cliente da Conta A estando autenticado na Conta B
    const deleteLoanAttempt = await bundledModules.deleteLoanFromCloud('loan_protected_A');
    assert.equal(deleteLoanAttempt.success, false, 'Exclusão de empréstimo de outra conta deve ser bloqueada');

    const deleteClientAttempt = await bundledModules.deleteClientFromCloud('cli_protected_A');
    assert.equal(deleteClientAttempt.success, false, 'Exclusão de cliente de outra conta deve ser bloqueada');

    // C.5 — Tentar consultar assinatura/trial da Conta A via RPC estando na Conta B
    const crossRpc = await env.supabaseMock.rpc('check_user_access', { target_user_id: accountA.id });
    assert.ok(crossRpc.error, 'RPC check_user_access deve negar consulta ao user_id de outra conta');

    // Confirma que os registros da Conta A seguem 100% intactos no banco!
    env.setAuthenticatedUser(accountA);
    const verifyA = await bundledModules.fetchCloudData(accountA.id);
    assert.equal(verifyA.clients.length, 1);
    assert.equal(verifyA.loans.length, 1);
    assert.equal(verifyA.loans[0].contract_number, 'CTR-PROT-01');
    assert.equal(verifyA.loans[0].status, 'APROVADO');

    // C.6 — Defesa em profundidade: mesmo se um banco mal configurado retornasse linhas de terceiros, filterRecordsForOwner bloqueia
    const rawEnv = createMockSupabaseEnv({ enforceRls: false });
    globalThis.__ALFAJUROS_TEST_SUPABASE__ = rawEnv.supabaseMock;
    rawEnv.db.loans.push(
      { id: 'loan_other', user_id: accountA.id, contract_number: 'CTR-A', released_amount: 5000, total_payable: 6000, status: 'APROVADO' },
      { id: 'loan_orphan', user_id: null, contract_number: 'CTR-NULL', released_amount: 9000, total_payable: 11000, status: 'APROVADO' }
    );
    rawEnv.setAuthenticatedUser(accountB);
    const defenseInDepthData = await bundledModules.fetchCloudData(accountB.id);
    assert.equal(defenseInDepthData.loans.length, 0, 'Defesa em profundidade deve descartar registros de outra conta ou sem user_id');
  });

  test('Teste D — Persistência e cache isolados ao alternar entre contas, recarregar página e deslogar no mesmo navegador', () => {
    globalThis.localStorage.clear();
    globalThis.sessionStorage.clear();

    const uidA = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
    const uidB = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';

    // Conta A grava dados em seu cache escopado
    bundledModules.writeTenantArrayCache('clients', uidA, [{ id: 'cli_a', name: 'Maria Conta A' }]);
    bundledModules.writeTenantArrayCache('loans', uidA, [{ id: 'loan_a', contract_number: '101', released_amount: 4000 }]);
    bundledModules.writeTenantObjectCache('company_settings', uidA, { company_name: 'Financeira A' });

    // Alterna para Conta B no mesmo navegador
    const clientsB = bundledModules.readTenantArrayCache('clients', uidB);
    const loansB = bundledModules.readTenantArrayCache('loans', uidB);
    const companyB = bundledModules.readTenantObjectCache('company_settings', uidB, { company_name: 'Padrão' });

    assert.equal(clientsB.length, 0, 'Conta B não lê clientes do cache da Conta A');
    assert.equal(loansB.length, 0, 'Conta B não lê empréstimos do cache da Conta A');
    assert.equal(companyB.company_name, 'Padrão', 'Conta B não herda configurações da empresa da Conta A');

    // Conta B cadastra seu próprio cliente
    bundledModules.writeTenantArrayCache('clients', uidB, [{ id: 'cli_b', name: 'João Conta B' }]);

    // Simula atualização de página (F5) e retorno para Conta A e depois Conta B
    const reloadedClientsA = bundledModules.readTenantArrayCache('clients', uidA);
    const reloadedClientsB = bundledModules.readTenantArrayCache('clients', uidB);

    assert.equal(reloadedClientsA.length, 1);
    assert.equal(reloadedClientsA[0].name, 'Maria Conta A');
    assert.equal(reloadedClientsA[0].user_id, uidA);

    assert.equal(reloadedClientsB.length, 1);
    assert.equal(reloadedClientsB[0].name, 'João Conta B');
    assert.equal(reloadedClientsB[0].user_id, uidB);

    // Tentativa de injeção maliciosa no localStorage da Conta B com user_id da Conta A é bloqueada na leitura
    const keyB = bundledModules.getTenantStorageKey('loans', uidB);
    globalThis.localStorage.setItem(
      keyB,
      JSON.stringify([
        { id: 'loan_injected_from_A', user_id: uidA, released_amount: 99999 },
        { id: 'loan_legit_B', user_id: uidB, released_amount: 1500 },
      ])
    );
    const sanitizedLoansB = bundledModules.readTenantArrayCache('loans', uidB);
    assert.equal(sanitizedLoansB.length, 1);
    assert.equal(sanitizedLoansB[0].id, 'loan_legit_B');
  });

  test('Teste E — Cálculos financeiros exatos na Conta A (lucro, capital girando, recebíveis e atrasos) enquanto Conta B permanece zerada', () => {
    const overdueSettings = {
      daily_fine: 10, // R$ 10,00 por dia de atraso
      monthly_interest: 35, // 35% por ciclo completo de 30 dias
      grace_period_days: 0,
    };

    const loansAccountA = [
      // Empréstimo 1 (APROVADO): R$ 2.000 liberados -> 2x de R$ 1.300 (Total R$ 2.600; principal/parcela = R$ 1.000; lucro/parcela = R$ 300)
      // Parcela 1: PAGA em 2026-10-05 (R$ 1.300 -> lucro realizado R$ 300, principal amortizado R$ 1.000)
      // Parcela 2: Vencida em 2026-10-20 (5 dias de atraso em 2026-10-25 -> R$ 1.300 + 5 * R$ 10 multa = R$ 1.350 em atraso)
      {
        id: 'loan_calc_1',
        user_id: 'uid_A',
        contract_number: 'CTR-01',
        client_id: 'cli_1',
        client_name: 'Cliente 1',
        requested_amount: 2000,
        released_amount: 2000,
        interest_rate: 30,
        months: 2,
        total_payable: 2600,
        monthly_payment: 1300,
        status: 'APROVADO',
        created_at: '2026-09-20',
        installments: [
          {
            id: 'inst_c1_1',
            loan_id: 'loan_calc_1',
            number: 1,
            due_date: '2026-10-05',
            amount: 1300,
            paid_amount: 1300,
            paid_at: '2026-10-05T10:00:00.000Z',
            status: 'PAGA',
          },
          {
            id: 'inst_c1_2',
            loan_id: 'loan_calc_1',
            number: 2,
            due_date: '2026-10-20',
            amount: 1300,
            paid_amount: 0,
            status: 'ATRASADA',
          },
        ],
      },
      // Empréstimo 2 (CANCELADO / RENEGOCIADO): NÃO pode inflar Capital Girando, Total a Receber nem Em Atraso!
      {
        id: 'loan_calc_reneg_old',
        user_id: 'uid_A',
        contract_number: 'CTR-OLD',
        client_id: 'cli_1',
        client_name: 'Cliente 1',
        requested_amount: 5000,
        released_amount: 5000,
        interest_rate: 30,
        months: 1,
        total_payable: 6500,
        monthly_payment: 6500,
        status: 'RENEGOCIADO',
        created_at: '2026-08-01',
        installments: [
          {
            id: 'inst_old_1',
            loan_id: 'loan_calc_reneg_old',
            number: 1,
            due_date: '2026-09-01',
            amount: 6500,
            paid_amount: 0,
            status: 'ATRASADA',
          },
        ],
      },
    ];

    const summaryAccountA = bundledModules.computeDashboardFinancialSummary({
      loans: loansAccountA,
      clients: [{ id: 'cli_1', user_id: 'uid_A', name: 'Cliente 1' }],
      settings: overdueSettings,
      referenceDate: '2026-10-25',
    });

    assert.equal(summaryAccountA.meuLucroMes, 300, 'Lucro do mês de outubro = R$ 300,00');
    assert.equal(summaryAccountA.lucroAcumulado, 300, 'Lucro acumulado = R$ 300,00');
    assert.equal(summaryAccountA.capitalGirando, 1000, 'Capital girando restante = R$ 1.000,00');
    assert.equal(summaryAccountA.totalAReceber, 1300, 'Total a receber nominal ativo = R$ 1.300,00');
    assert.equal(summaryAccountA.emAtraso, 1350, 'Em atraso com 5 dias de multa (R$ 1.300 + R$ 50) = R$ 1.350,00');
    assert.equal(summaryAccountA.activeLoansCount, 1, 'Apenas 1 empréstimo ativo (RENEGOCIADO ignorado)');
    assert.equal(summaryAccountA.overdueLoansCount, 1, 'Apenas 1 empréstimo único em atraso');
    assert.equal(summaryAccountA.clientsCount, 1);
    assert.equal(summaryAccountA.pendingCollectionsCount, 1);

    // Conta B sem registros continua com todos os indicadores 100% zerados
    const filteredForB = bundledModules.filterRecordsForOwner(loansAccountA, 'uid_B', { requireExplicitOwner: true });
    const summaryAccountB = bundledModules.computeDashboardFinancialSummary({
      loans: filteredForB,
      clients: [],
      settings: overdueSettings,
      referenceDate: '2026-10-25',
    });

    assert.equal(summaryAccountB.meuLucroMes, 0);
    assert.equal(summaryAccountB.lucroAcumulado, 0);
    assert.equal(summaryAccountB.capitalGirando, 0);
    assert.equal(summaryAccountB.totalAReceber, 0);
    assert.equal(summaryAccountB.emAtraso, 0);
    assert.equal(summaryAccountB.activeLoansCount, 0);
    assert.equal(summaryAccountB.overdueLoansCount, 0);
    assert.equal(summaryAccountB.clientsCount, 0);
    assert.equal(summaryAccountB.pendingCollectionsCount, 0);
  });
});
