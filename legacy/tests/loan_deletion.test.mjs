import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const TENANT_A_UID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TENANT_A_EMAIL = 'conta.a@alfajuros.com';
const TENANT_B_UID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TENANT_B_EMAIL = 'conta.b@alfajuros.com';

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

function createLoanDeletionSandbox(options = {}) {
  let activeSessionUser = null;
  let forceTableError = null; // { table: string, op: 'update' | 'delete' | 'select', message: string }
  let enableDeleteLoanRpc = options.enableDeleteLoanRpc !== false;
  let simulateMissingDeletedAtColumn = Boolean(options.simulateMissingDeletedAtColumn);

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
    notifications: [],
  };

  const applyFilters = (rows, filters) =>
    rows.filter((row) =>
      filters.every((f) => {
        if (f.kind === 'eq') return String(row?.[f.col] ?? '') === String(f.val ?? '');
        if (f.kind === 'in') return f.vals.map(String).includes(String(row?.[f.col] ?? ''));
        return true;
      })
    );

  const stripMissingCols = (table, payload) => {
    if (!simulateMissingDeletedAtColumn) return payload;
    const copy = { ...payload };
    delete copy.deleted_at;
    delete copy.deleted_by;
    delete copy.deletion_reason;
    delete copy.loan_id;
    return copy;
  };

  const hasMissingSoftCol = (payload) =>
    simulateMissingDeletedAtColumn &&
    payload &&
    ('deleted_at' in payload || 'deleted_by' in payload || 'deletion_reason' in payload);

  const buildQuery = (table) => {
    const state = {
      op: 'select',
      payload: null,
      filters: [],
      singleMode: null,
      orderBy: null,
      limitCount: null,
    };

    const execute = async () => {
      if (!tables[table]) {
        return { data: null, error: { code: '42P01', message: `table ${table} not found` } };
      }

      if (forceTableError && forceTableError.table === table && forceTableError.op === state.op) {
        return {
          data: null,
          error: { code: 'XX000', message: forceTableError.message || `Erro simulado em ${table}.${state.op}` },
        };
      }

      const store = tables[table];

      if (state.op === 'select') {
        let rows = applyFilters(store, state.filters).map((r) => ({ ...r }));
        if (state.orderBy) {
          const { col, ascending } = state.orderBy;
          rows.sort((a, b) => {
            const va = String(a?.[col] ?? '');
            const vb = String(b?.[col] ?? '');
            return ascending ? va.localeCompare(vb) : vb.localeCompare(va);
          });
        }
        if (typeof state.limitCount === 'number') {
          rows = rows.slice(0, state.limitCount);
        }
        if (state.singleMode === 'maybeSingle') {
          return { data: rows[0] || null, error: null };
        }
        if (state.singleMode === 'single') {
          if (!rows[0]) return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
          return { data: rows[0], error: null };
        }
        return { data: rows, error: null };
      }

      if (state.op === 'upsert') {
        const items = Array.isArray(state.payload) ? state.payload : [state.payload];
        for (const rawItem of items) {
          const item = stripMissingCols(table, rawItem);
          const idx = store.findIndex((r) => String(r.id) === String(item.id));
          if (idx >= 0) {
            store[idx] = { ...store[idx], ...item };
          } else {
            store.push({ ...item });
          }
        }
        return { data: items, error: null };
      }

      if (state.op === 'insert') {
        const items = Array.isArray(state.payload) ? state.payload : [state.payload];
        for (const rawItem of items) {
          const item = stripMissingCols(table, rawItem);
          store.push({ id: item.id || `gen_${Date.now()}_${Math.random()}`, ...item });
        }
        return { data: items, error: null };
      }

      if (state.op === 'update') {
        if (hasMissingSoftCol(state.payload)) {
          return {
            data: null,
            error: { code: '42703', message: `column "deleted_at" of relation "${table}" does not exist` },
          };
        }
        const matched = applyFilters(store, state.filters);
        for (const row of matched) {
          Object.assign(row, state.payload);
        }
        return { data: matched, error: null };
      }

      if (state.op === 'delete') {
        const matchedIds = new Set(applyFilters(store, state.filters).map((r) => r.id));
        tables[table] = store.filter((r) => !matchedIds.has(r.id));
        return { data: null, error: null };
      }

      return { data: null, error: null };
    };

    const q = {
      select() {
        return q;
      },
      insert(payload) {
        state.op = 'insert';
        state.payload = payload;
        return q;
      },
      upsert(payload) {
        state.op = 'upsert';
        state.payload = payload;
        return q;
      },
      update(payload) {
        state.op = 'update';
        state.payload = payload;
        return q;
      },
      delete() {
        state.op = 'delete';
        return q;
      },
      eq(col, val) {
        state.filters.push({ kind: 'eq', col, val });
        return q;
      },
      in(col, vals) {
        state.filters.push({ kind: 'in', col, vals });
        return q;
      },
      order(col, opts = {}) {
        state.orderBy = { col, ascending: opts.ascending !== false };
        return q;
      },
      limit(n) {
        state.limitCount = n;
        return q;
      },
      maybeSingle() {
        state.singleMode = 'maybeSingle';
        return q;
      },
      single() {
        state.singleMode = 'single';
        return q;
      },
      then(resolve, reject) {
        return execute().then(resolve, reject);
      },
    };
    return q;
  };

  const supabaseMock = {
    auth: {
      async getSession() {
        return { data: { session: activeSessionUser ? { user: activeSessionUser } : null }, error: null };
      },
      async getUser() {
        return { data: { user: activeSessionUser }, error: null };
      },
    },
    from(table) {
      return buildQuery(table);
    },
    async rpc(fnName, args = {}) {
      if (fnName !== 'delete_loan_safely') {
        return { data: null, error: { code: 'PGRST202', message: `Could not find the function ${fnName}` } };
      }
      if (!enableDeleteLoanRpc) {
        return { data: null, error: { code: 'PGRST202', message: `Could not find the function ${fnName}` } };
      }
      if (!activeSessionUser?.id) {
        return { data: null, error: { code: '42501', message: 'Acesso negado: operação requer usuário autenticado.' } };
      }

      const uid = activeSessionUser.id;
      const profile = tables.profiles.find((p) => p.id === uid);
      const userRole = String(profile?.role || 'OPERADOR').toUpperCase();
      if (!['ADMIN', 'GERENTE', 'OPERADOR'].includes(userRole)) {
        return {
          data: null,
          error: {
            code: '42501',
            message: `Acesso negado: perfil ${userRole} não possui permissão para excluir empréstimos.`,
          },
        };
      }

      const loanId = String(args.p_loan_id || '');
      const loan = tables.loans.find((l) => l.id === loanId && l.user_id === uid && !l.deleted_at);
      if (!loan) {
        return {
          data: null,
          error: {
            code: '42501',
            message: `Acesso negado: empréstimo ${loanId} não encontrado nesta conta ou pertence a outra conta.`,
          },
        };
      }

      // Simula transação atômica com snapshot em memória (rollback completo se houver erro no meio)
      const snapshot = JSON.parse(JSON.stringify(tables));
      try {
        if (forceTableError && forceTableError.op === 'rpc_midway') {
          throw new Error(forceTableError.message || 'Falha transacional simulada durante delete_loan_safely');
        }

        const nowIso = new Date().toISOString();
        const reason = args.p_reason ? String(args.p_reason).trim() : null;

        const insts = tables.loan_installments.filter(
          (i) => i.loan_id === loanId && i.user_id === uid && !i.deleted_at
        );
        const instIds = new Set(insts.map((i) => i.id));

        const pays = tables.payments.filter(
          (p) => p.loan_id === loanId && p.user_id === uid && !p.deleted_at
        );
        const payCashIds = new Set(pays.map((p) => `tx_${p.id}`));

        for (const inst of insts) {
          inst.deleted_at = nowIso;
          inst.deleted_by = uid;
          inst.deletion_reason = reason;
        }
        for (const pay of pays) {
          pay.deleted_at = nowIso;
          pay.deleted_by = uid;
          pay.deletion_reason = reason;
        }
        for (const col of tables.collections) {
          if (col.loan_id === loanId && col.user_id === uid && !col.deleted_at) {
            col.deleted_at = nowIso;
            col.deleted_by = uid;
            col.deletion_reason = reason;
          }
        }

        const escaped = String(loan.contract_number || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const contractRegex = escaped ? new RegExp(`Contrato #${escaped}(?![0-9A-Za-z_-])`) : null;

        const deletedCashIds = [];
        for (const tx of tables.cash_transactions) {
          if (tx.user_id !== uid || tx.deleted_at) continue;
          const byLoanId = tx.loan_id === loanId;
          const byPayCashId = payCashIds.has(tx.id);
          const byLegacyDesc =
            !tx.loan_id &&
            (!tx.origin || tx.origin === 'EMPRESTIMO') &&
            contractRegex &&
            contractRegex.test(String(tx.description || '')) &&
            (!tx.client_name ||
              tx.client_name.trim().toLowerCase() === String(loan.client_name || '').trim().toLowerCase());

          if (byLoanId || byPayCashId || byLegacyDesc) {
            tx.deleted_at = nowIso;
            tx.deleted_by = uid;
            tx.deletion_reason = reason;
            deletedCashIds.push(tx.id);
          }
        }

        for (const notif of tables.notifications) {
          if (notif.user_id !== uid || notif.deleted_at) continue;
          if (
            notif.entity_id === loanId ||
            instIds.has(String(notif.entity_id || '')) ||
            notif.metadata?.loan_id === loanId
          ) {
            notif.deleted_at = nowIso;
            notif.deleted_by = uid;
            notif.deletion_reason = reason;
          }
        }

        for (const otherLoan of tables.loans) {
          if (otherLoan.user_id !== uid || otherLoan.deleted_at) continue;
          if (
            otherLoan.renegotiated_to_loan_id === loanId ||
            otherLoan.renegotiated_to_agreement_id === loanId ||
            (loan.is_agreement && loan.original_loan_id && otherLoan.id === loan.original_loan_id)
          ) {
            otherLoan.renegotiated_to_loan_id = null;
            otherLoan.renegotiated_to_agreement_id = null;
            otherLoan.renegotiated_to_contract_number = null;
          }
        }

        loan.deleted_at = nowIso;
        loan.deleted_by = uid;
        loan.deletion_reason = reason;

        tables.audit_logs.push({
          id: `audit_${Date.now()}_${Math.random()}`,
          user_id: uid,
          user_email: args.p_operator_email || activeSessionUser.email,
          category: 'EMPRESTIMOS',
          action: 'EXCLUSAO_EMPRESTIMO',
          target_id: loanId,
          target_name: loan.client_name,
          details: `Contrato #${loan.contract_number} excluído via delete_loan_safely.`,
          created_at: nowIso,
        });

        return {
          data: {
            success: true,
            soft_deleted: true,
            loan_id: loanId,
            deleted_installments: insts.length,
            deleted_payments: pays.length,
            deleted_cash_transactions: deletedCashIds.length,
            cash_transaction_ids: deletedCashIds,
          },
          error: null,
        };
      } catch (err) {
        // Rollback atômico completo em caso de erro
        for (const k of Object.keys(snapshot)) {
          tables[k] = snapshot[k];
        }
        return { data: null, error: { code: 'XX000', message: err.message } };
      }
    },
  };

  return {
    tables,
    supabaseMock,
    setSessionUser(user) {
      activeSessionUser = user;
    },
    setForceTableError(errCfg) {
      forceTableError = errCfg;
    },
    setEnableDeleteLoanRpc(val) {
      enableDeleteLoanRpc = Boolean(val);
    },
    setSimulateMissingDeletedAtColumn(val) {
      simulateMissingDeletedAtColumn = Boolean(val);
    },
  };
}

let cachedBundle = null;
async function loadLoanDeletionBundle() {
  if (cachedBundle) return cachedBundle;

  const sandbox = createLoanDeletionSandbox();
  globalThis.localStorage = new MemoryStorage();
  globalThis.__ALFAJUROS_SUPABASE_MOCK__ = sandbox.supabaseMock;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alfajuros-loan-del-'));
  const entryPath = path.join(tmpDir, 'entry.ts');
  const outDir = path.join(tmpDir, 'out');

  fs.writeFileSync(
    entryPath,
    `
      export * as cloudSync from ${JSON.stringify(path.resolve(process.cwd(), 'src/lib/fortecredCloudSync.ts'))};
      export * as calculations from ${JSON.stringify(path.resolve(process.cwd(), 'src/lib/fortecredCalculations.ts'))};
      export * as notifications from ${JSON.stringify(path.resolve(process.cwd(), 'src/lib/fortecredNotifications.ts'))};
      export * as deleteModal from ${JSON.stringify(path.resolve(process.cwd(), 'src/components/FortecredDeleteLoanModal.tsx'))};
    `,
    'utf8'
  );

  await build({
    logLevel: 'silent',
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://mock-sandbox.supabase.co'),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('mock-anon-key'),
    },
    plugins: [
      {
        name: 'mock-supabase-client-for-loan-deletion',
        enforce: 'pre',
        resolveId(source) {
          if (source === './supabase' || source.endsWith('/lib/supabase') || source.endsWith('/lib/supabase.ts')) {
            return '\0virtual-supabase-mock';
          }
          return null;
        },
        load(id) {
          if (id === '\0virtual-supabase-mock') {
            return `
              export const checkIsSupabaseConfigured = () => true;
              export const subscribeSupabaseConfigChange = () => () => {};
              export const supabase = new Proxy({}, {
                get(_, prop) {
                  return globalThis.__ALFAJUROS_SUPABASE_MOCK__[prop];
                }
              });
            `;
          }
          return null;
        },
      },
    ],
    build: {
      outDir,
      write: true,
      minify: false,
      sourcemap: false,
      lib: {
        entry: entryPath,
        formats: ['es'],
        fileName: () => 'loan_del_bundle.mjs',
      },
    },
  });

  const imported = await import(pathToFileURL(path.join(outDir, 'loan_del_bundle.mjs')).href);
  cachedBundle = { sandbox, modules: imported };
  return cachedBundle;
}

function resetSandboxData(sandbox, opts = {}) {
  for (const k of Object.keys(sandbox.tables)) {
    sandbox.tables[k] = [];
  }
  sandbox.setForceTableError(null);
  sandbox.setEnableDeleteLoanRpc(opts.enableDeleteLoanRpc !== false);
  sandbox.setSimulateMissingDeletedAtColumn(Boolean(opts.simulateMissingDeletedAtColumn));
  sandbox.tables.profiles.push({
    id: TENANT_A_UID,
    email: TENANT_A_EMAIL,
    role: opts.roleA || 'OPERADOR',
  });
  sandbox.tables.profiles.push({
    id: TENANT_B_UID,
    email: TENANT_B_EMAIL,
    role: 'OPERADOR',
  });
  sandbox.setSessionUser({ id: TENANT_A_UID, email: TENANT_A_EMAIL });
}

function computeCashSummary(cashList) {
  const entradas = cashList.filter((c) => c.type === 'ENTRADA').reduce((acc, c) => acc + Number(c.amount || 0), 0);
  const saidas = cashList.filter((c) => c.type === 'SAIDA').reduce((acc, c) => acc + Number(c.amount || 0), 0);
  return {
    entradas: Math.round(entradas * 100) / 100,
    saidas: Math.round(saidas * 100) / 100,
    saldo: Math.round((entradas - saidas) * 100) / 100,
  };
}

const DEFAULT_OVERDUE_SETTINGS = {
  daily_fine: 10,
  monthly_interest: 35,
  days_per_month: 30,
  apply_daily_fine: true,
  apply_monthly_interest: true,
  interest_calculation_base: 'ORIGINAL',
};

function seedPortfolio(sandbox) {
  // Saldo inicial no caixa (aporte manual sem vínculo a empréstimo)
  sandbox.tables.cash_transactions.push({
    id: 'tx_aporte_manual',
    user_id: TENANT_A_UID,
    type: 'ENTRADA',
    category: 'APORTE',
    amount: 10000,
    description: 'Capital inicial da conta',
    date: '2026-01-01T10:00:00.000Z',
    operator_email: TENANT_A_EMAIL,
    origin: 'EMPRESTIMO',
  });

  sandbox.tables.clients.push({
    id: 'cli_a1',
    user_id: TENANT_A_UID,
    name: 'Carlos Silva',
    cpf: '111.111.111-11',
    phone: '11999990001',
    status: 'ATIVO',
    created_at: '2026-01-02',
  });

  // Empréstimo Controle #10 (NÃO deve ser afetado quando excluirmos #1 ou #2!)
  sandbox.tables.loans.push({
    id: 'loan_keep_10',
    user_id: TENANT_A_UID,
    contract_number: '10',
    client_id: 'cli_a1',
    client_name: 'Carlos Silva',
    client_cpf: '111.111.111-11',
    client_phone: '11999990001',
    requested_amount: 1000,
    released_amount: 1000,
    interest_rate: 20,
    months: 1,
    periodicity: 'MENSAL',
    total_payable: 1200,
    monthly_payment: 1200,
    status: 'APROVADO',
    start_date: '2026-11-01',
    created_at: '2026-11-01',
  });
  sandbox.tables.loan_installments.push({
    id: 'inst_keep_10_1',
    user_id: TENANT_A_UID,
    loan_id: 'loan_keep_10',
    number: 1,
    due_date: '2026-12-10',
    amount: 1200,
    paid_amount: 0,
    status: 'EM_ABERTO',
  });
  sandbox.tables.cash_transactions.push({
    id: 'tx_keep_10_out',
    user_id: TENANT_A_UID,
    loan_id: 'loan_keep_10',
    type: 'SAIDA',
    category: 'EMPRESTIMO_LIBERADO',
    amount: 1000,
    description: 'Liberação de crédito - Contrato #10 (Carlos Silva)',
    date: '2026-11-01T10:00:00.000Z',
    operator_email: TENANT_A_EMAIL,
    origin: 'EMPRESTIMO',
    client_name: 'Carlos Silva',
  });
}

test('SQL-DEL-01 — Migration 20261123 é segura, aditiva, aplica soft delete atômico e restringe permissões de execução', () => {
  const migrationPath = path.join(
    process.cwd(),
    'supabase/migrations/20261123_loan_soft_delete_and_cash_linkage.sql'
  );
  assert.equal(fs.existsSync(migrationPath), true, 'Arquivo de migration deve existir');
  const sql = fs.readFileSync(migrationPath, 'utf8');
  const clean = sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

  assert.match(clean, /CREATE OR REPLACE FUNCTION public\.delete_loan_safely/i);
  assert.match(clean, /auth\.uid\(\)/i);
  assert.match(clean, /NOT IN \('ADMIN', 'GERENTE', 'OPERADOR'\)/i);
  assert.match(clean, /FOR UPDATE/i);
  assert.match(clean, /deleted_at\s*=\s*v_now/i);
  assert.match(clean, /INSERT INTO public\.audit_logs/i);
  assert.match(clean, /REVOKE ALL ON FUNCTION public\.delete_loan_safely[\s\S]*FROM PUBLIC, anon/i);
  assert.match(clean, /GRANT EXECUTE ON FUNCTION public\.delete_loan_safely[\s\S]*TO authenticated, service_role/i);
  assert.equal(/USING\s*\(\s*true\s*\)/i.test(clean), false, 'Proibido USING (true)');
  assert.equal(/\bTRUNCATE\b/i.test(clean), false, 'Proibido TRUNCATE');
});

test('UI-DEL-01 — Modal de confirmação e telas exigem pergunta exata, campos obrigatórios, botões CANCELAR / CONFIRMAR EXCLUSÃO e restrição de role', () => {
  const modalSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/FortecredDeleteLoanModal.tsx'),
    'utf8'
  );
  const loansViewSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/FortecredLoansView.tsx'),
    'utf8'
  );

  assert.match(
    modalSrc,
    /Tem certeza de que deseja excluir este empréstimo\? Esta ação afetará todas as parcelas, pagamentos e movimentações financeiras vinculadas a ele\./
  );
  assert.match(modalSrc, />\s*CANCELAR\s*</);
  assert.match(modalSrc, />\s*CONFIRMAR EXCLUSÃO\s*</);
  assert.match(modalSrc, /Valor Original/);
  assert.match(modalSrc, /Data do Registro/);
  assert.match(modalSrc, /Quantidade de Parcelas/);
  assert.match(modalSrc, /Total Recebido Até o Momento/);
  assert.match(loansViewSrc, /role === 'ADMIN' \|\| role === 'GERENTE' \|\| role === 'OPERADOR'/);
  assert.match(loansViewSrc, /title="Excluir empréstimo"/);
});

test('CENÁRIOS 1, 2, 8 e 9 — Excluir empréstimo sem pagamentos e com parcelas atualiza caixa e preserva contrato #10 (não colide #1 com #10)', async () => {
  const { sandbox, modules } = await loadLoanDeletionBundle();
  const { cloudSync } = modules;
  resetSandboxData(sandbox);
  seedPortfolio(sandbox);

  // Empréstimo #1 (com 2 parcelas, sem pagamentos, sem loan_id legado na descrição para testar regex exata)
  sandbox.tables.loans.push({
    id: 'loan_target_1',
    user_id: TENANT_A_UID,
    contract_number: '1',
    client_id: 'cli_a1',
    client_name: 'Carlos Silva',
    client_cpf: '111.111.111-11',
    requested_amount: 500,
    released_amount: 500,
    interest_rate: 20,
    months: 2,
    periodicity: 'MENSAL',
    total_payable: 600,
    monthly_payment: 300,
    status: 'APROVADO',
    start_date: '2026-11-05',
    created_at: '2026-11-05',
  });
  sandbox.tables.loan_installments.push(
    { id: 'inst_t1_1', user_id: TENANT_A_UID, loan_id: 'loan_target_1', number: 1, due_date: '2026-12-05', amount: 300, paid_amount: 0, status: 'EM_ABERTO' },
    { id: 'inst_t1_2', user_id: TENANT_A_UID, loan_id: 'loan_target_1', number: 2, due_date: '2027-01-05', amount: 300, paid_amount: 0, status: 'EM_ABERTO' }
  );
  sandbox.tables.cash_transactions.push({
    id: 'tx_t1_out',
    user_id: TENANT_A_UID,
    type: 'SAIDA',
    category: 'EMPRESTIMO_LIBERADO',
    amount: 500,
    description: 'Liberação de crédito - Contrato #1 (Carlos Silva)',
    date: '2026-11-05T10:00:00.000Z',
    operator_email: TENANT_A_EMAIL,
    origin: 'EMPRESTIMO',
    client_name: 'Carlos Silva',
  });
  sandbox.tables.notifications.push({
    id: 'notif_t1',
    user_id: TENANT_A_UID,
    type: 'LOAN_CREATED',
    category: 'EMPRESTIMOS',
    title: 'Novo empréstimo',
    message: 'Contrato #1',
    entity_id: 'loan_target_1',
    dedup_key: 'k1',
  });

  const res = await cloudSync.deleteLoanFromCloud('loan_target_1', TENANT_A_UID, {
    reason: 'Lançado por engano',
    operatorEmail: TENANT_A_EMAIL,
  });
  assert.equal(res.success, true);
  assert.equal(res.softDeleted, true);

  const cloudAfter = await cloudSync.fetchCloudData(TENANT_A_UID);
  assert.equal(cloudAfter.loans.length, 1);
  assert.equal(cloudAfter.loans[0].id, 'loan_keep_10', 'Contrato #10 deve permanecer intacto');
  assert.equal(
    sandbox.tables.loan_installments.filter((i) => i.loan_id === 'loan_target_1' && !i.deleted_at).length,
    0
  );
  assert.equal(
    sandbox.tables.notifications.filter((n) => n.id === 'notif_t1' && !n.deleted_at).length,
    0
  );

  // Saldo de caixa: 10000 (aporte) - 1000 (empréstimo #10) = 9000 (saída de 500 do #1 foi estornada!)
  const cashAfter = computeCashSummary(cloudAfter.cashTransactions);
  assert.equal(cashAfter.saldo, 9000);
  assert.equal(cashAfter.saidas, 1000);
});

test('CENÁRIOS 3, 4, 5, 6, 7, 8 e 9 — Excluir empréstimos (parcial, quitado, atrasado, com juros e multas) recalcula todos indicadores e caixa', async () => {
  const { sandbox, modules } = await loadLoanDeletionBundle();
  const { cloudSync, calculations, deleteModal } = modules;
  resetSandboxData(sandbox);
  seedPortfolio(sandbox);

  // A) Empréstimo com pagamento PARCIAL + juros/multa
  const loanPartial = {
    id: 'loan_partial',
    user_id: TENANT_A_UID,
    contract_number: '21',
    client_id: 'cli_a1',
    client_name: 'Carlos Silva',
    client_cpf: '111.111.111-11',
    requested_amount: 1000,
    released_amount: 1000,
    interest_rate: 30,
    months: 2,
    periodicity: 'MENSAL',
    total_payable: 1300,
    monthly_payment: 650,
    status: 'APROVADO',
    start_date: '2026-10-01',
    created_at: '2026-10-01',
  };
  sandbox.tables.loans.push(loanPartial);
  sandbox.tables.loan_installments.push(
    {
      id: 'inst_p_1',
      user_id: TENANT_A_UID,
      loan_id: 'loan_partial',
      number: 1,
      due_date: '2026-11-01',
      amount: 650,
      paid_amount: 300,
      fine_paid_amount: 40,
      interest_paid_amount: 80,
      status: 'PARCIAL',
      paid_at: '2026-11-10T12:00:00.000Z',
    },
    {
      id: 'inst_p_2',
      user_id: TENANT_A_UID,
      loan_id: 'loan_partial',
      number: 2,
      due_date: '2026-12-01',
      amount: 650,
      paid_amount: 0,
      status: 'EM_ABERTO',
    }
  );
  sandbox.tables.payments.push({
    id: 'pay_partial_1',
    user_id: TENANT_A_UID,
    loan_id: 'loan_partial',
    installment_id: 'inst_p_1',
    amount_paid: 420,
    principal_paid: 300,
    fine_paid: 40,
    interest_paid: 80,
    payment_type: 'PARCIAL',
  });
  sandbox.tables.cash_transactions.push(
    {
      id: 'tx_partial_out',
      user_id: TENANT_A_UID,
      loan_id: 'loan_partial',
      type: 'SAIDA',
      category: 'EMPRESTIMO_LIBERADO',
      amount: 1000,
      description: 'Liberação de crédito - Contrato #21 (Carlos Silva)',
      date: '2026-10-01T10:00:00.000Z',
      operator_email: TENANT_A_EMAIL,
      origin: 'EMPRESTIMO',
      client_name: 'Carlos Silva',
    },
    {
      id: 'tx_pay_partial_1',
      user_id: TENANT_A_UID,
      loan_id: 'loan_partial',
      type: 'ENTRADA',
      category: 'PAGAMENTO_PARCELA',
      amount: 420,
      description: 'Pagamento Parcial - Contrato #21 (Carlos Silva)',
      date: '2026-11-10T12:00:00.000Z',
      operator_email: TENANT_A_EMAIL,
      origin: 'EMPRESTIMO',
      client_name: 'Carlos Silva',
    }
  );

  // Verifica cálculo de total recebido mostrado no modal de confirmação
  const totalReceivedUi = deleteModal.computeLoanTotalReceived({
    ...loanPartial,
    installments: sandbox.tables.loan_installments.filter((i) => i.loan_id === 'loan_partial'),
  });
  assert.equal(totalReceivedUi, 420);

  // B) Empréstimo QUITADO com multa e juros
  sandbox.tables.loans.push({
    id: 'loan_quitado',
    user_id: TENANT_A_UID,
    contract_number: '22',
    client_id: 'cli_a1',
    client_name: 'Carlos Silva',
    client_cpf: '111.111.111-11',
    requested_amount: 800,
    released_amount: 800,
    interest_rate: 25,
    months: 1,
    periodicity: 'MENSAL',
    total_payable: 1000,
    monthly_payment: 1000,
    status: 'QUITADO',
    start_date: '2026-10-05',
    created_at: '2026-10-05',
  });
  sandbox.tables.loan_installments.push({
    id: 'inst_q_1',
    user_id: TENANT_A_UID,
    loan_id: 'loan_quitado',
    number: 1,
    due_date: '2026-11-05',
    amount: 1000,
    paid_amount: 1000,
    fine_paid_amount: 50,
    interest_paid_amount: 70,
    status: 'PAGA',
    paid_at: '2026-11-12T10:00:00.000Z',
  });
  sandbox.tables.payments.push({
    id: 'pay_quitado_1',
    user_id: TENANT_A_UID,
    loan_id: 'loan_quitado',
    installment_id: 'inst_q_1',
    amount_paid: 1120,
    principal_paid: 1000,
    fine_paid: 50,
    interest_paid: 70,
    payment_type: 'TOTAL',
  });
  sandbox.tables.cash_transactions.push(
    {
      id: 'tx_q_out',
      user_id: TENANT_A_UID,
      loan_id: 'loan_quitado',
      type: 'SAIDA',
      category: 'EMPRESTIMO_LIBERADO',
      amount: 800,
      description: 'Liberação de crédito - Contrato #22 (Carlos Silva)',
      date: '2026-10-05T10:00:00.000Z',
      operator_email: TENANT_A_EMAIL,
      origin: 'EMPRESTIMO',
      client_name: 'Carlos Silva',
    },
    {
      id: 'tx_pay_quitado_1',
      user_id: TENANT_A_UID,
      loan_id: 'loan_quitado',
      type: 'ENTRADA',
      category: 'PAGAMENTO_PARCELA',
      amount: 1120,
      description: 'Pagamento Parcela 1 - Carlos Silva (Contrato #22)',
      date: '2026-11-12T10:00:00.000Z',
      operator_email: TENANT_A_EMAIL,
      origin: 'EMPRESTIMO',
      client_name: 'Carlos Silva',
    }
  );

  // C) Empréstimo ATRASADO
  sandbox.tables.loans.push({
    id: 'loan_overdue',
    user_id: TENANT_A_UID,
    contract_number: '23',
    client_id: 'cli_a1',
    client_name: 'Carlos Silva',
    client_cpf: '111.111.111-11',
    requested_amount: 600,
    released_amount: 600,
    interest_rate: 20,
    months: 1,
    periodicity: 'MENSAL',
    total_payable: 720,
    monthly_payment: 720,
    status: 'APROVADO',
    start_date: '2026-09-01',
    created_at: '2026-09-01',
  });
  sandbox.tables.loan_installments.push({
    id: 'inst_ov_1',
    user_id: TENANT_A_UID,
    loan_id: 'loan_overdue',
    number: 1,
    due_date: '2026-10-01',
    amount: 720,
    paid_amount: 0,
    status: 'EM_ABERTO',
  });
  sandbox.tables.cash_transactions.push({
    id: 'tx_ov_out',
    user_id: TENANT_A_UID,
    loan_id: 'loan_overdue',
    type: 'SAIDA',
    category: 'EMPRESTIMO_LIBERADO',
    amount: 600,
    description: 'Liberação de crédito - Contrato #23 (Carlos Silva)',
    date: '2026-09-01T10:00:00.000Z',
    operator_email: TENANT_A_EMAIL,
    origin: 'EMPRESTIMO',
    client_name: 'Carlos Silva',
  });
  sandbox.tables.collections.push({
    id: 'col_ov_1',
    user_id: TENANT_A_UID,
    loan_id: 'loan_overdue',
    client_id: 'cli_a1',
    client_name: 'Carlos Silva',
    contact_type: 'WHATSAPP',
    notes: 'Cobrança vencida',
    created_at: '2026-10-10T10:00:00.000Z',
  });

  // Antes da exclusão: verificar que os indicadores contabilizam os 4 contratos
  const beforeData = await cloudSync.fetchCloudData(TENANT_A_UID);
  const summaryBefore = calculations.computeDashboardFinancialSummary({
    loans: beforeData.loans,
    clients: beforeData.clients,
    settings: DEFAULT_OVERDUE_SETTINGS,
    referenceDate: '2026-11-23',
  });
  assert.equal(summaryBefore.activeLoansCount, 3); // #10, #21, #23
  assert.equal(summaryBefore.overdueLoansCount, 2); // #21, #23
  assert.ok(summaryBefore.lucroAcumulado > 0);
  assert.ok(summaryBefore.emAtraso > 0);

  // Excluir os 3 contratos (#21 parcial+juros/multa, #22 quitado+juros/multa, #23 atrasado)
  for (const targetId of ['loan_partial', 'loan_quitado', 'loan_overdue']) {
    const r = await cloudSync.deleteLoanFromCloud(targetId, TENANT_A_UID, { operatorEmail: TENANT_A_EMAIL });
    assert.equal(r.success, true, `Falha ao excluir ${targetId}: ${r.error}`);
  }

  const afterData = await cloudSync.fetchCloudData(TENANT_A_UID);
  assert.equal(afterData.loans.length, 1);
  assert.equal(afterData.loans[0].id, 'loan_keep_10');
  assert.equal(afterData.collectionLogs.length, 0);

  // Indicadores financeiros recalculados (apenas contrato #10 em aberto sem pagamentos)
  const summaryAfter = calculations.computeDashboardFinancialSummary({
    loans: afterData.loans,
    clients: afterData.clients,
    settings: DEFAULT_OVERDUE_SETTINGS,
    referenceDate: '2026-11-23',
  });
  const consolidatedAfter = calculations.calculateConsolidatedIndicators(
    afterData.loans,
    DEFAULT_OVERDUE_SETTINGS,
    '2026-11-23'
  );

  assert.equal(summaryAfter.activeLoansCount, 1);
  assert.equal(summaryAfter.overdueLoansCount, 0);
  assert.equal(summaryAfter.capitalGirando, 1000);
  assert.equal(summaryAfter.totalAReceber, 1200);
  assert.equal(summaryAfter.emAtraso, 0);
  assert.equal(summaryAfter.lucroAcumulado, 0);
  assert.equal(consolidatedAfter.capitalGirando, 1000);
  assert.equal(consolidatedAfter.meuLucroRealizado, 0);
  assert.equal(consolidatedAfter.totalRecebido, 0);
  assert.equal(consolidatedAfter.totalEmprestadoBruto, 1000);

  // Saldo de caixa recalculado: 10000 aporte - 1000 empréstimo #10 = 9000
  const cashAfter = computeCashSummary(afterData.cashTransactions);
  assert.equal(cashAfter.entradas, 10000);
  assert.equal(cashAfter.saidas, 1000);
  assert.equal(cashAfter.saldo, 9000);

  // Auditoria registrada para as 3 exclusões
  const deleteAudits = afterData.auditLogs.filter((a) => a.action === 'EXCLUSAO_EMPRESTIMO');
  assert.equal(deleteAudits.length, 3);
});

test('CENÁRIO 10 — Bloqueia exclusão por usuário sem permissão (COBRADOR) e tentativa cross-account (Conta B -> Conta A)', async () => {
  const { sandbox, modules } = await loadLoanDeletionBundle();
  const { cloudSync } = modules;
  resetSandboxData(sandbox, { roleA: 'COBRADOR' });
  seedPortfolio(sandbox);

  // 10A: Usuário com role COBRADOR tentando excluir o próprio empréstimo via RPC
  const cobradorRes = await cloudSync.deleteLoanFromCloud('loan_keep_10', TENANT_A_UID, {
    operatorEmail: TENANT_A_EMAIL,
  });
  assert.equal(cobradorRes.success, false);
  assert.match(String(cobradorRes.error || ''), /COBRADOR|permissão|negado/i);
  assert.equal(
    sandbox.tables.loans.filter((l) => l.id === 'loan_keep_10' && !l.deleted_at).length,
    1,
    'Empréstimo não pode ser excluído por COBRADOR'
  );

  // 10B: Conta B autenticada tentando excluir empréstimo pertencente à Conta A
  sandbox.setSessionUser({ id: TENANT_B_UID, email: TENANT_B_EMAIL });
  const crossAccountRes = await cloudSync.deleteLoanFromCloud('loan_keep_10', TENANT_B_UID, {
    operatorEmail: TENANT_B_EMAIL,
  });
  assert.equal(crossAccountRes.success, false);
  assert.match(String(crossAccountRes.error || ''), /negado|outra conta|não encontrado/i);

  // Também rejeita se tentar forjar targetUserId = TENANT_A_UID enquanto sessão é TENANT_B_UID
  const forgedUidRes = await cloudSync.deleteLoanFromCloud('loan_keep_10', TENANT_A_UID);
  assert.equal(forgedUidRes.success, false);
  assert.match(String(forgedUidRes.error || ''), /negado|divergente/i);

  assert.equal(
    sandbox.tables.loans.filter((l) => l.id === 'loan_keep_10' && !l.deleted_at).length,
    1,
    'Empréstimo da Conta A permanece intacto'
  );
});

test('CENÁRIO 11 — Rollback integral em falha no meio da exclusão (RPC e modo fallback sem exclusão parcial)', async () => {
  const { sandbox, modules } = await loadLoanDeletionBundle();
  const { cloudSync } = modules;

  // 11A: Falha no meio da RPC atômica
  resetSandboxData(sandbox, { enableDeleteLoanRpc: true });
  seedPortfolio(sandbox);
  sandbox.tables.payments.push({
    id: 'pay_10_1',
    user_id: TENANT_A_UID,
    loan_id: 'loan_keep_10',
    installment_id: 'inst_keep_10_1',
    amount_paid: 200,
    principal_paid: 200,
    payment_method: 'PIX',
  });
  sandbox.setForceTableError({
    table: 'cash_transactions',
    op: 'rpc_midway',
    message: 'Falha forçada no meio da transação RPC',
  });

  const rpcFailRes = await cloudSync.deleteLoanFromCloud('loan_keep_10', TENANT_A_UID);
  assert.equal(rpcFailRes.success, false);
  assert.equal(sandbox.tables.loans.filter((l) => !l.deleted_at).length, 1);
  assert.equal(sandbox.tables.loan_installments.filter((i) => !i.deleted_at).length, 1);
  assert.equal(sandbox.tables.payments.filter((p) => !p.deleted_at).length, 1);
  assert.equal(sandbox.tables.cash_transactions.filter((c) => !c.deleted_at).length, 2);

  // 11B: Falha no meio do fallback (quando RPC ainda não existe, falha em cash_transactions deve reverter payments e installments!)
  resetSandboxData(sandbox, { enableDeleteLoanRpc: false });
  seedPortfolio(sandbox);
  sandbox.tables.payments.push({
    id: 'pay_10_1',
    user_id: TENANT_A_UID,
    loan_id: 'loan_keep_10',
    installment_id: 'inst_keep_10_1',
    amount_paid: 200,
    principal_paid: 200,
    payment_method: 'PIX',
  });
  sandbox.setForceTableError({
    table: 'cash_transactions',
    op: 'update',
    message: 'Falha simulada ao atualizar cash_transactions',
  });

  const fallbackFailRes = await cloudSync.deleteLoanFromCloud('loan_keep_10', TENANT_A_UID);
  assert.equal(fallbackFailRes.success, false);
  assert.match(String(fallbackFailRes.error || ''), /Falha simulada/);

  // Rollback restaurou payments, loan_installments e manteve loans e cash_transactions intactos!
  assert.equal(sandbox.tables.loans.filter((l) => !l.deleted_at).length, 1);
  assert.equal(sandbox.tables.loan_installments.filter((i) => !i.deleted_at).length, 1);
  assert.equal(sandbox.tables.payments.filter((p) => !p.deleted_at).length, 1);
  assert.equal(sandbox.tables.cash_transactions.filter((c) => !c.deleted_at).length, 2);
});
