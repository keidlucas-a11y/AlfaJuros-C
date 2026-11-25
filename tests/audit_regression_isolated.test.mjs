import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import JSZip from 'jszip';

/**
 * MemoryStorage: Simula localStorage / sessionStorage em ambiente isolado de navegador
 */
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
 * Sandbox em memória que simula Auth + PostgreSQL RLS + Triggers + FK ownership checks (INSERT & UPDATE) + RPCs
 * ZERO conexão externa — 100% isolado de produção.
 */
function createIsolatedSupabaseSandbox() {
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

  let activeSessionUser = null;
  let bypassServerRlsOnSelect = false;
  let enableAtomicPaymentRpc = true;

  const resetAllTables = () => {
    for (const k of Object.keys(tables)) {
      tables[k] = [];
    }
  };

  const ownerColumnFor = (table) => {
    if (table === 'profiles') return 'id';
    if (table === 'backups') return 'created_by_user_id';
    return 'user_id';
  };

  const checkFkOwnership = (table, row, uid) => {
    if (table === 'loans' && row.client_id) {
      const parent = tables.clients.find((c) => String(c.id) === String(row.client_id));
      if (!parent || parent.user_id !== uid) {
        return { message: 'new row violates row-level security policy (loans.client_id cross-tenant)', code: '42501' };
      }
    }
    if (table === 'loan_installments') {
      if (!row.loan_id) {
        return { message: 'new row violates row-level security policy (loan_installments.loan_id required)', code: '42501' };
      }
      const parent = tables.loans.find((l) => String(l.id) === String(row.loan_id));
      if (!parent || parent.user_id !== uid) {
        return { message: 'new row violates row-level security policy (loan_installments.loan_id cross-tenant)', code: '42501' };
      }
    }
    if (table === 'payments') {
      if (!row.loan_id) {
        return { message: 'new row violates row-level security policy (payments.loan_id required)', code: '42501' };
      }
      const parentLoan = tables.loans.find((l) => String(l.id) === String(row.loan_id));
      if (!parentLoan || parentLoan.user_id !== uid) {
        return { message: 'new row violates row-level security policy (payments.loan_id cross-tenant)', code: '42501' };
      }
      if (row.installment_id) {
        const parentInst = tables.loan_installments.find(
          (i) => String(i.id) === String(row.installment_id) && String(i.loan_id) === String(row.loan_id)
        );
        if (!parentInst || parentInst.user_id !== uid) {
          return { message: 'new row violates row-level security policy (payments.installment_id cross-tenant)', code: '42501' };
        }
      }
    }
    if (table === 'collections') {
      if (row.client_id) {
        const parentClient = tables.clients.find((c) => String(c.id) === String(row.client_id));
        if (!parentClient || parentClient.user_id !== uid) {
          return { message: 'new row violates row-level security policy (collections.client_id cross-tenant)', code: '42501' };
        }
      }
      if (row.loan_id) {
        const parentLoan = tables.loans.find((l) => String(l.id) === String(row.loan_id));
        if (!parentLoan || parentLoan.user_id !== uid) {
          return { message: 'new row violates row-level security policy (collections.loan_id cross-tenant)', code: '42501' };
        }
      }
    }
    if (table === 'brique_sales') {
      if (row.product_id) {
        const parentProd = tables.brique_products.find((bp) => String(bp.id) === String(row.product_id));
        if (!parentProd || parentProd.user_id !== uid) {
          return { message: 'new row violates row-level security policy (brique_sales.product_id cross-tenant)', code: '42501' };
        }
      }
      if (row.client_id && String(row.client_id).trim() !== '') {
        const parentClient = tables.clients.find((c) => String(c.id) === String(row.client_id));
        if (!parentClient || parentClient.user_id !== uid) {
          return { message: 'new row violates row-level security policy (brique_sales.client_id cross-tenant)', code: '42501' };
        }
      }
    }
    if (table === 'cash_transactions') {
      if (row.product_id && String(row.product_id).trim() !== '') {
        const parentProd = tables.brique_products.find((bp) => String(bp.id) === String(row.product_id));
        if (!parentProd || parentProd.user_id !== uid) {
          return { message: 'new row violates row-level security policy (cash_transactions.product_id cross-tenant)', code: '42501' };
        }
      }
      if (row.sale_id && String(row.sale_id).trim() !== '') {
        const parentSale = tables.brique_sales.find((bs) => String(bs.id) === String(row.sale_id));
        if (!parentSale || parentSale.user_id !== uid) {
          return { message: 'new row violates row-level security policy (cash_transactions.sale_id cross-tenant)', code: '42501' };
        }
      }
    }
    if (table === 'backup_logs') {
      if (row.backup_id && String(row.backup_id).trim() !== '') {
        const parentBkp = tables.backups.find((b) => String(b.id) === String(row.backup_id));
        if (!parentBkp || parentBkp.created_by_user_id !== uid) {
          return { message: 'new row violates row-level security policy (backup_logs.backup_id cross-tenant)', code: '42501' };
        }
      }
    }
    return null;
  };

  class QueryBuilder {
    constructor(table) {
      this.table = table;
      this.op = 'select';
      this.payload = null;
      this.filters = [];
      this.singleMode = false;
    }
    select() {
      return this;
    }
    eq(col, val) {
      this.filters.push((r) => r[col] === val);
      return this;
    }
    in(col, vals) {
      const set = new Set(vals);
      this.filters.push((r) => set.has(r[col]));
      return this;
    }
    order() {
      return this;
    }
    limit() {
      return this;
    }
    maybeSingle() {
      this.singleMode = true;
      return this._exec();
    }
    single() {
      this.singleMode = true;
      return this._exec();
    }
    insert(rows) {
      this.op = 'insert';
      this.payload = Array.isArray(rows) ? rows : [rows];
      return this;
    }
    upsert(rows) {
      this.op = 'upsert';
      this.payload = Array.isArray(rows) ? rows : [rows];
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
    then(resolve, reject) {
      return this._exec().then(resolve, reject);
    }

    async _exec() {
      const uid = activeSessionUser?.id ?? null;
      if (!uid) {
        return { data: null, error: { message: 'permission denied for role anon', code: '42501' } };
      }

      if (this.table === 'webhook_events') {
        return { data: null, error: { message: 'RLS deny all on webhook_events for authenticated', code: '42501' } };
      }

      if (this.table === 'subscriptions' && this.op !== 'select') {
        return { data: null, error: { message: 'permission denied for table subscriptions (write revoked)', code: '42501' } };
      }

      if ((this.table === 'audit_logs' || this.table === 'backup_logs') && (this.op === 'update' || this.op === 'delete')) {
        return { data: null, error: { message: `permission denied: ${this.table} is immutable`, code: '42501' } };
      }

      const ownerCol = ownerColumnFor(this.table);
      const list = tables[this.table];

      if (this.op === 'select') {
        let rows = list.filter((r) => (bypassServerRlsOnSelect ? true : r[ownerCol] === uid));
        for (const fn of this.filters) rows = rows.filter(fn);
        const cloned = rows.map((r) => structuredClone(r));
        if (this.singleMode) {
          return { data: cloned[0] ?? null, error: null };
        }
        return { data: cloned, error: null };
      }

      if (this.op === 'insert' || this.op === 'upsert') {
        const saved = [];
        for (const raw of this.payload) {
          // Simula tr_enforce_tenant_owner: bloqueia user_id explícito de outra conta
          if (raw[ownerCol] && raw[ownerCol] !== uid) {
            return {
              data: null,
              error: { message: 'Acesso negado: não é permitido gravar registros em nome de outra conta.', code: '42501' },
            };
          }

          // Simula tr_protect_profile_role na tabela profiles
          if (this.table === 'profiles') {
            const requestedRole = String(raw.role || '').toUpperCase();
            if (requestedRole === 'ADMIN' || requestedRole === 'SUPER_ADMIN') {
              return {
                data: null,
                error: { message: 'Escalada de privilégio bloqueada: não é permitido atribuir cargo administrativo pelo cliente.', code: '42501' },
              };
            }
          }

          const idx = list.findIndex(
            (existing) =>
              (existing.id && rowHasSameId(existing, raw)) ||
              (this.table === 'notification_settings' && existing.user_id === uid)
          );

          if (idx >= 0) {
            if (this.op === 'insert') {
              return { data: null, error: { message: 'duplicate key value violates unique constraint', code: '23505' } };
            }
            if (list[idx][ownerCol] !== uid) {
              return {
                data: null,
                error: { message: 'RLS violation: cannot overwrite another tenant record', code: '42501' },
              };
            }
            if (this.table === 'profiles' && raw.role && raw.role !== list[idx].role) {
              return {
                data: null,
                error: { message: 'Escalada de privilégio bloqueada: alteração de cargo (role) não é permitida pelo cliente.', code: '42501' },
              };
            }
            const merged = {
              ...list[idx],
              ...structuredClone(raw),
              [ownerCol]: uid,
              ...(this.table === 'profiles' ? { role: list[idx].role || 'OPERADOR' } : {}),
            };
            const fkErr = checkFkOwnership(this.table, merged, uid);
            if (fkErr) return { data: null, error: fkErr };
            list[idx] = merged;
            saved.push(structuredClone(merged));
          } else {
            const row = {
              ...structuredClone(raw),
              [ownerCol]: uid,
              ...(this.table === 'profiles' ? { role: 'OPERADOR' } : {}),
            };
            const fkErr = checkFkOwnership(this.table, row, uid);
            if (fkErr) return { data: null, error: fkErr };
            list.push(row);
            saved.push(structuredClone(row));
          }
        }
        return { data: this.singleMode ? saved[0] ?? null : saved, error: null };
      }

      if (this.op === 'update') {
        const updated = [];
        for (let i = 0; i < list.length; i++) {
          const r = list[i];
          if (r[ownerCol] !== uid) continue;
          if (!this.filters.every((fn) => fn(r))) continue;

          if (this.payload[ownerCol] && this.payload[ownerCol] !== uid) {
            return {
              data: null,
              error: { message: 'Operação negada: não é permitido transferir propriedade', code: '42501' },
            };
          }

          if (this.table === 'profiles' && this.payload.role !== undefined && this.payload.role !== r.role) {
            return {
              data: null,
              error: { message: 'Escalada de privilégio bloqueada: alteração de cargo (role) não é permitida pelo cliente.', code: '42501' },
            };
          }

          const candidate = { ...r, ...structuredClone(this.payload), [ownerCol]: uid };
          // Validação de propriedade de FK TAMBÉM em UPDATE (WITH CHECK)
          const fkErr = checkFkOwnership(this.table, candidate, uid);
          if (fkErr) return { data: null, error: fkErr };

          list[i] = candidate;
          updated.push(structuredClone(candidate));
        }
        return { data: this.singleMode ? updated[0] ?? null : updated, error: null };
      }

      if (this.op === 'delete') {
        if (this.table === 'profiles') {
          return { data: null, error: { message: 'permission denied: DELETE revoked on profiles', code: '42501' } };
        }
        const kept = [];
        const removed = [];
        for (const r of list) {
          if (r[ownerCol] === uid && this.filters.every((fn) => fn(r))) {
            removed.push(r);
          } else {
            kept.push(r);
          }
        }
        tables[this.table] = kept;
        return { data: removed, error: null };
      }

      return { data: null, error: null };
    }
  }

  function rowHasSameId(existing, incoming) {
    return incoming.id !== undefined && String(existing.id) === String(incoming.id);
  }

  const supabaseMock = {
    auth: {
      async getSession() {
        return {
          data: { session: activeSessionUser ? { user: activeSessionUser } : null },
          error: null,
        };
      },
      async getUser() {
        return {
          data: { user: activeSessionUser },
          error: null,
        };
      },
      async signOut() {
        activeSessionUser = null;
        return { error: null };
      },
    },
    from(table) {
      return new QueryBuilder(table);
    },
    storage: {
      from() {
        return {
          async upload() {
            return { data: { path: 'mock/path.zip' }, error: null };
          },
          async remove() {
            return { data: null, error: null };
          },
        };
      },
    },
    async rpc(fnName, params = {}) {
      const uid = activeSessionUser?.id ?? null;

      if (fnName === 'admin_set_user_role') {
        return {
          data: null,
          error: {
            message: 'Acesso negado: concessão de privilégios administrativos exige processo administrativo de servidor (service_role).',
            code: '42501',
          },
        };
      }

      if (fnName === 'ensure_user_trial') {
        if (!uid) {
          return { data: null, error: { message: 'Acesso negado: autenticação obrigatória.', code: '42501' } };
        }
        if (params.p_user_id && params.p_user_id !== uid) {
          return { data: null, error: { message: 'Acesso negado: não é permitido inicializar assinatura para outra conta.', code: '42501' } };
        }
        let existing = tables.subscriptions.find((s) => s.user_id === uid);
        if (!existing) {
          const startedAt = new Date();
          const endsAt = new Date(startedAt.getTime() + 5 * 24 * 60 * 60 * 1000);
          existing = {
            id: `sub_${uid.slice(0, 8)}`,
            user_id: uid,
            provider: 'cakto',
            provider_customer_email: params.p_email || activeSessionUser?.email || '',
            plan: 'annual',
            billing_cycle: 'yearly',
            access_type: 'subscription',
            status: 'trialing',
            amount: 299.9,
            currency: 'BRL',
            trial_started_at: startedAt.toISOString(),
            trial_ends_at: endsAt.toISOString(),
            trial_used: true,
            cancel_at_period_end: false,
            created_at: startedAt.toISOString(),
            updated_at: startedAt.toISOString(),
          };
          tables.subscriptions.push(existing);
        }
        return { data: structuredClone(existing), error: null };
      }

      if (fnName === 'check_user_access') {
        if (!uid) {
          return {
            data: { has_access: false, reason: 'unauthenticated', status: 'unauthenticated', server_time: new Date().toISOString() },
            error: null,
          };
        }
        if (params.p_user_id && params.p_user_id !== uid) {
          return { data: null, error: { message: 'Acesso negado: não é permitido consultar assinatura de outra conta.', code: '42501' } };
        }
        const profile = tables.profiles.find((p) => p.id === uid);
        if (profile && ['ADMIN', 'SUPER_ADMIN'].includes(String(profile.role || '').toUpperCase())) {
          return {
            data: {
              has_access: true,
              reason: 'admin_bypass',
              status: 'active',
              access_type: 'lifetime',
              plan: 'lifetime',
              trial_days_remaining: 0,
              trial_hours_remaining: 0,
              server_time: new Date().toISOString(),
            },
            error: null,
          };
        }
        const sub = tables.subscriptions.find((s) => s.user_id === uid);
        if (!sub) {
          return {
            data: {
              has_access: false,
              reason: 'no_subscription',
              status: 'no_subscription',
              trial_days_remaining: 0,
              trial_hours_remaining: 0,
              server_time: new Date().toISOString(),
            },
            error: null,
          };
        }
        const now = Date.now();
        const trialEnds = sub.trial_ends_at ? new Date(sub.trial_ends_at).getTime() : 0;
        if (sub.status === 'trialing' && trialEnds > now) {
          const hours = Math.max(1, Math.ceil((trialEnds - now) / (1000 * 60 * 60)));
          const days = Math.max(1, Math.ceil((trialEnds - now) / (1000 * 60 * 60 * 24)));
          return {
            data: {
              has_access: true,
              reason: 'trial_active',
              status: 'trialing',
              access_type: 'subscription',
              plan: sub.plan || 'annual',
              trial_days_remaining: days,
              trial_hours_remaining: hours,
              trial_ends_at: sub.trial_ends_at,
              server_time: new Date().toISOString(),
            },
            error: null,
          };
        }
        return {
          data: {
            has_access: sub.status === 'active',
            reason: sub.status === 'active' ? 'subscription_active' : 'trial_expired',
            status: sub.status === 'active' ? 'active' : 'expired',
            trial_days_remaining: 0,
            trial_hours_remaining: 0,
            server_time: new Date().toISOString(),
          },
          error: null,
        };
      }

      if (fnName === 'request_subscription_cancellation') {
        if (!uid) {
          return { data: null, error: { message: 'Acesso negado: usuário não autenticado.', code: '42501' } };
        }
        const subIdx = tables.subscriptions.findIndex((s) => s.user_id === uid);
        if (subIdx < 0) {
          return { data: { success: false, error: 'Assinatura não encontrada.' }, error: null };
        }
        tables.subscriptions[subIdx] = {
          ...tables.subscriptions[subIdx],
          cancel_at_period_end: true,
          canceled_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        return { data: { success: true, cancel_at_period_end: true }, error: null };
      }

      if (fnName === 'admin_list_unowned_records' || fnName === 'admin_assign_unowned_record') {
        return {
          data: null,
          error: {
            message: 'Acesso negado: operação restrita ao administrador do banco (SQL Editor / service_role).',
            code: '42501',
          },
        };
      }

      if (fnName === 'register_loan_payment') {
        if (!enableAtomicPaymentRpc) {
          return { data: null, error: { message: 'Could not find the function public.register_loan_payment', code: 'PGRST202' } };
        }
        if (!uid) {
          return { data: null, error: { message: 'Acesso negado: operação requer usuário autenticado.', code: '42501' } };
        }
        const safeAmount = Math.round(Number(params.p_amount_paid || 0) * 100) / 100;
        const safePrincipal = Math.round(Number(params.p_principal_paid || 0) * 100) / 100;
        const safeFine = Math.round(Number(params.p_fine_paid || 0) * 100) / 100;
        const safeInterest = Math.round(Number(params.p_interest_paid || 0) * 100) / 100;

        if (safeAmount <= 0) {
          return { data: null, error: { message: 'Valor pago deve ser maior que zero.', code: '22023' } };
        }
        if (safePrincipal < 0 || safeFine < 0 || safeInterest < 0) {
          return { data: null, error: { message: 'Componentes do pagamento não podem ser negativos.', code: '22023' } };
        }
        if (Math.abs(safePrincipal + safeFine + safeInterest - safeAmount) > 0.05) {
          return {
            data: null,
            error: { message: 'Inconsistência contábil: soma de principal, multa e juros difere do total pago.', code: '22023' },
          };
        }

        const dup = tables.payments.find(
          (p) =>
            p.user_id === uid &&
            ((params.p_idempotency_key && p.idempotency_key === params.p_idempotency_key) ||
              (params.p_payment_id && String(p.id) === String(params.p_payment_id)))
        );
        if (dup) {
          return {
            data: {
              success: true,
              idempotent: true,
              payment_id: dup.id,
              cash_transaction_id: `tx_${dup.id}`,
              message: 'Pagamento já processado anteriormente.',
            },
            error: null,
          };
        }

        const loanIdx = tables.loans.findIndex(
          (l) => String(l.id) === String(params.p_loan_id) && l.user_id === uid
        );
        if (loanIdx < 0) {
          return { data: null, error: { message: 'Empréstimo não encontrado ou pertence a outra conta.', code: '42501' } };
        }
        const instIdx = tables.loan_installments.findIndex(
          (i) =>
            String(i.id) === String(params.p_installment_id) &&
            String(i.loan_id) === String(params.p_loan_id) &&
            i.user_id === uid
        );
        if (instIdx < 0) {
          return { data: null, error: { message: 'Parcela não encontrada para o contrato.', code: '42501' } };
        }

        const inst = tables.loan_installments[instIdx];
        const loan = tables.loans[loanIdx];

        if (inst.status === 'PAGA') {
          return { data: null, error: { message: 'A parcela já se encontra quitada.', code: '22023' } };
        }
        if (inst.status === 'CANCELADA') {
          return { data: null, error: { message: 'Não é permitido registrar pagamento em parcela cancelada.', code: '22023' } };
        }

        const effectiveType = String(params.p_payment_type || 'TOTAL').toUpperCase();
        const fineDaysDelta = safeFine > 0 ? Math.max(0, Number(params.p_fine_paid_days_delta || 0)) : 0;

        const payRow = {
          id: params.p_payment_id,
          idempotency_key: params.p_idempotency_key || null,
          receipt_number: params.p_receipt_number || null,
          contract_number: loan.contract_number,
          loan_id: params.p_loan_id,
          installment_id: params.p_installment_id,
          installment_number: inst.installment_number || inst.number || 1,
          client_name: params.p_client_name,
          amount: safeAmount,
          amount_paid: safeAmount,
          principal_paid: safePrincipal,
          fine_paid: safeFine,
          interest_paid: safeInterest,
          fine_days_cleared: fineDaysDelta,
          payment_type: effectiveType,
          payment_method: params.p_payment_method || 'PIX',
          payment_date: new Date().toISOString(),
          operator_email: params.p_operator_email,
          user_id: uid,
          notes: params.p_notes || null,
        };
        tables.payments.push(payRow);

        const newPaid = Math.round((Number(inst.paid_amount || 0) + safePrincipal) * 100) / 100;
        const newFinePaid = Math.round((Number(inst.fine_paid_amount || 0) + safeFine) * 100) / 100;
        const newInterestPaid = Math.round((Number(inst.interest_paid_amount || 0) + safeInterest) * 100) / 100;
        const newFineDays = Number(inst.fine_paid_days || 0) + fineDaysDelta;
        let newDueDate = inst.due_date;
        let newStatus;

        if (effectiveType === 'APENAS_MULTA') {
          newStatus = newPaid >= Number(inst.amount || 0) && Number(inst.amount || 0) > 0 ? 'PAGA' : newPaid > 0 ? 'PARCIAL' : 'EM_ABERTO';
        } else if (effectiveType === 'APENAS_JUROS' || effectiveType === 'MULTA_E_JUROS') {
          newDueDate = params.p_next_due_date || inst.due_date;
          newStatus = newPaid > 0 ? 'PARCIAL' : 'EM_ABERTO';
        } else if (Boolean(params.p_mark_as_paid) || (newPaid >= Number(inst.amount || 0) && Number(inst.amount || 0) > 0)) {
          newStatus = 'PAGA';
        } else if (newPaid > 0) {
          newStatus = 'PARCIAL';
        } else {
          newStatus = inst.status || 'EM_ABERTO';
        }

        const todayIsoDate = new Date().toISOString().split('T')[0];
        tables.loan_installments[instIdx] = {
          ...inst,
          due_date: newDueDate,
          paid_amount: newPaid,
          fine_paid_amount: newFinePaid,
          fine_paid_days: newFineDays,
          interest_paid_amount: newInterestPaid,
          last_fine_paid_date:
            safeFine > 0 || ['APENAS_MULTA', 'APENAS_JUROS', 'MULTA_E_JUROS'].includes(effectiveType)
              ? todayIsoDate
              : inst.last_fine_paid_date,
          status: newStatus,
          paid_at: newStatus === 'PAGA' ? new Date().toISOString() : newStatus === 'PARCIAL' ? inst.paid_at || new Date().toISOString() : inst.paid_at,
          updated_at: new Date().toISOString(),
        };

        const nonCancelled = tables.loan_installments.filter(
          (i) => String(i.loan_id) === String(params.p_loan_id) && i.user_id === uid && i.status !== 'CANCELADA'
        );
        const allPaid = nonCancelled.length > 0 && nonCancelled.every((i) => i.status === 'PAGA');

        if (allPaid) {
          tables.loans[loanIdx] = { ...loan, status: 'QUITADO', updated_at: new Date().toISOString() };
        }

        const cashId = `tx_${params.p_payment_id}`;
        if (!tables.cash_transactions.some((tx) => tx.id === cashId)) {
          tables.cash_transactions.push({
            id: cashId,
            type: 'ENTRADA',
            category: 'PAGAMENTO_PARCELA',
            amount: safeAmount,
            description: `Pagamento Parcela ${inst.installment_number || inst.number || 1} - ${params.p_client_name}`,
            operator_email: params.p_operator_email,
            date: new Date().toISOString(),
            client_name: params.p_client_name,
            payment_method: params.p_payment_method || 'PIX',
            origin: 'EMPRESTIMO',
            user_id: uid,
          });
        }

        return {
          data: {
            success: true,
            idempotent: false,
            payment_id: params.p_payment_id,
            cash_transaction_id: cashId,
            installment_status: newStatus,
            paid_amount: newPaid,
            fine_paid_amount: newFinePaid,
            interest_paid_amount: newInterestPaid,
            due_date: newDueDate,
            loan_status: allPaid ? 'QUITADO' : loan.status,
          },
          error: null,
        };
      }

      return { data: null, error: { message: `RPC ${fnName} not mocked`, code: 'PGRST202' } };
    },
  };

  return {
    supabaseMock,
    tables,
    resetAllTables,
    setSession(id, email, userMetadata = {}, appMetadata = undefined) {
      activeSessionUser = id
        ? {
            id,
            email,
            user_metadata: userMetadata,
            app_metadata: appMetadata !== undefined ? appMetadata : {},
          }
        : null;
    },
    setBypassServerRlsOnSelect(flag) {
      bypassServerRlsOnSelect = Boolean(flag);
    },
    setEnableAtomicPaymentRpc(flag) {
      enableAtomicPaymentRpc = Boolean(flag);
    },
  };
}

let compiledBundleDir = null;
let modules = null;
let sandbox = null;

async function setupIsolatedModules() {
  if (modules) return { modules, sandbox };

  globalThis.localStorage = new MemoryStorage();
  globalThis.sessionStorage = new MemoryStorage();

  sandbox = createIsolatedSupabaseSandbox();
  globalThis.__AUDIT_SUPABASE_SANDBOX__ = sandbox;

  compiledBundleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alfajuros-audit-'));
  const entryFile = path.join(compiledBundleDir, 'entry.ts');
  const rootDir = process.cwd();

  fs.writeFileSync(
    entryFile,
    `
    export * as tenantIsolation from ${JSON.stringify(path.join(rootDir, 'src/lib/tenantIsolation.ts'))};
    export * as cloudSync from ${JSON.stringify(path.join(rootDir, 'src/lib/fortecredCloudSync.ts'))};
    export * as calculations from ${JSON.stringify(path.join(rootDir, 'src/lib/fortecredCalculations.ts'))};
    export * as backup from ${JSON.stringify(path.join(rootDir, 'src/lib/fortecredBackup.ts'))};
    export * as notifications from ${JSON.stringify(path.join(rootDir, 'src/lib/fortecredNotifications.ts'))};
    export * as subscriptionService from ${JSON.stringify(path.join(rootDir, 'src/lib/subscriptionService.ts'))};
    export * as collectionEngine from ${JSON.stringify(path.join(rootDir, 'src/lib/fortecredCollectionEngine.ts'))};
    `
  );

  const mockSupabasePath = path.join(compiledBundleDir, 'mockSupabaseEntry.js');
  fs.writeFileSync(
    mockSupabasePath,
    `
    export const supabaseUrl = 'https://isolated-audit-sandbox.local';
    export const supabaseAnonKey = 'isolated-anon-key';
    export const isSupabaseConfigured = true;
    export const checkIsSupabaseConfigured = () => true;
    export const getSupabaseConfig = () => ({
      url: supabaseUrl,
      anonKey: supabaseAnonKey,
      isConfigured: true,
    });
    export const supabase = new Proxy({}, {
      get(_target, prop) {
        return globalThis.__AUDIT_SUPABASE_SANDBOX__.supabaseMock[prop];
      }
    });
    `,
    'utf8'
  );

  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    resolve: {
      alias: [
        { find: /^.*\/lib\/supabase(\.ts)?$/, replacement: mockSupabasePath },
        { find: /^\.\/supabase(\.ts)?$/, replacement: mockSupabasePath },
        { find: /^.*supabaseClient(\.ts)?$/, replacement: mockSupabasePath },
      ],
    },
    build: {
      outDir: compiledBundleDir,
      emptyOutDir: false,
      minify: false,
      target: 'esnext',
      lib: {
        entry: entryFile,
        formats: ['es'],
        fileName: () => 'bundle.mjs',
      },
    },
  });

  modules = await import(pathToFileURL(path.join(compiledBundleDir, 'bundle.mjs')).href);
  return { modules, sandbox };
}

const CONTA_A_UID = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const CONTA_A_EMAIL = 'conta.a.teste@isolado.local';
const CONTA_B_UID = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';
const CONTA_B_EMAIL = 'conta.b.teste@isolado.local';

test('Cenário 1 & 6 — Cadastro + trial automático de 5 dias (provider_customer_email, idempotente) e bloqueio total de escalada para ADMIN/SUPER_ADMIN', async () => {
  const { modules: m, sandbox: sb } = await setupIsolatedModules();
  const { subscriptionService } = m;
  sb.resetAllTables();

  sb.setSession(CONTA_A_UID, CONTA_A_EMAIL, { role: 'SUPER_ADMIN' });

  // 1.1 Criação normal de perfil deve ignorar/forçar OPERADOR e bloquear tentativa explícita de ADMIN
  const attackInsertAdmin = await sb.supabaseMock.from('profiles').insert({
    id: CONTA_A_UID,
    email: CONTA_A_EMAIL,
    role: 'ADMIN',
  });
  assert.ok(attackInsertAdmin.error, 'INSERT em profiles com role=ADMIN deve ser bloqueado');
  assert.equal(attackInsertAdmin.error.code, '42501');

  const normalProfile = await sb.supabaseMock.from('profiles').insert({
    id: CONTA_A_UID,
    email: CONTA_A_EMAIL,
    full_name: 'Operador A',
  });
  assert.equal(normalProfile.error, null);
  assert.equal(sb.tables.profiles[0].role, 'OPERADOR');

  // 1.2 Tentativas de autopromoção por UPDATE, UPSERT e RPC direta devem falhar
  const attackUpdateAdmin = await sb.supabaseMock
    .from('profiles')
    .update({ role: 'SUPER_ADMIN' })
    .eq('id', CONTA_A_UID);
  assert.ok(attackUpdateAdmin.error, 'UPDATE de profiles.role para SUPER_ADMIN deve ser bloqueado');
  assert.equal(sb.tables.profiles[0].role, 'OPERADOR');

  const attackRpcAdmin = await sb.supabaseMock.rpc('admin_set_user_role', {
    p_target_user_id: CONTA_A_UID,
    p_new_role: 'ADMIN',
  });
  assert.ok(attackRpcAdmin.error, 'RPC admin_set_user_role chamada por cliente autenticado comum deve ser negada');

  // 1.3 Escrita direta na tabela subscriptions pelo cliente é revogada
  const directSubWrite = await sb.supabaseMock.from('subscriptions').insert({
    user_id: CONTA_A_UID,
    status: 'active',
    access_type: 'lifetime',
  });
  assert.ok(directSubWrite.error, 'Cliente não pode inserir diretamente em subscriptions');

  // 1.4 ensureUserTrialOnSignup cria trial de 5 dias usando provider_customer_email e é idempotente
  const trial1 = await subscriptionService.ensureUserTrialOnSignup(CONTA_A_UID, CONTA_A_EMAIL);
  assert.ok(trial1, 'ensureUserTrialOnSignup deve retornar a assinatura criada');
  assert.equal(trial1.user_id, CONTA_A_UID);
  assert.equal(trial1.provider_customer_email, CONTA_A_EMAIL);
  assert.equal('email' in trial1, false, 'Não deve usar coluna inexistente subscriptions.email');
  assert.equal(trial1.status, 'trialing');

  const durationDays =
    (new Date(trial1.trial_ends_at).getTime() - new Date(trial1.trial_started_at).getTime()) /
    (1000 * 60 * 60 * 24);
  assert.equal(Math.round(durationDays), 5, 'Período de teste deve preservar exatamente 5 dias');

  const trial2 = await subscriptionService.ensureUserTrialOnSignup(CONTA_A_UID, CONTA_A_EMAIL);
  assert.equal(trial2.id, trial1.id);
  assert.equal(sb.tables.subscriptions.length, 1, 'Chamada repetida não pode duplicar assinatura');

  // Tentativa de inicializar trial para outro usuário é negada
  const spoofTrial = await subscriptionService.ensureUserTrialOnSignup(CONTA_B_UID, CONTA_B_EMAIL);
  assert.equal(spoofTrial, null);

  // 1.5 check_user_access valida no servidor e concede acesso pelo trial ativo (e bloqueia consulta cruzada)
  const accessState = await subscriptionService.fetchUserSubscriptionAndAccess(CONTA_A_UID);
  assert.equal(accessState.access.hasAccess, true);
  assert.equal(accessState.access.reason, 'trial_active');
  assert.equal(accessState.access.trialDaysRemaining, 5);

  const crossAccessRpc = await sb.supabaseMock.rpc('check_user_access', { p_user_id: CONTA_B_UID });
  assert.ok(crossAccessRpc.error, 'check_user_access deve negar consulta de user_id de terceiro');
});

test('Cenários 2, 3, 4, 5 & 7 — Isolamento multi-tenant completo, bloqueio de FK cruzada em INSERT e UPDATE, e cálculo exato de pagamento parcial e integral', async () => {
  const { modules: m, sandbox: sb } = await setupIsolatedModules();
  const { tenantIsolation, cloudSync, calculations } = m;

  sb.resetAllTables();
  sb.setEnableAtomicPaymentRpc(false); // Testa caminho de tabela no primeiro fluxo; Cenário 10 testa o RPC atômico
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();

  sb.setSession(CONTA_A_UID, CONTA_A_EMAIL);

  const clientA = {
    id: 'cli_alfa_001',
    name: 'TESTE CLIENTE ALFA',
    cpf: '111.222.333-44',
    phone: '(11) 99999-0001',
    whatsapp: '(11) 99999-0001',
    email: 'cliente.alfa@isolado.local',
    monthly_income: 5000,
    credit_limit: 10000,
    internal_score: 800,
    risk_class: 'BAIXO_RISCO',
    status: 'ATIVO',
    created_at: '2026-10-01T10:00:00.000Z',
  };
  assert.equal((await cloudSync.syncClientToCloud(clientA, CONTA_A_UID)).success, true);

  const loanA = {
    id: 'loan_alfa_001',
    contract_number: 'CTR-2026-ALFA1',
    client_id: clientA.id,
    client_name: clientA.name,
    client_cpf: clientA.cpf,
    client_phone: clientA.phone,
    requested_amount: 1000,
    released_amount: 1000,
    interest_rate: 20,
    interest_type: 'SIMPLES',
    months: 5,
    total_payable: 1200,
    monthly_payment: 240,
    overdue_daily_fine: 10,
    overdue_monthly_interest: 35,
    status: 'APROVADO',
    created_at: '2026-10-01T10:05:00.000Z',
    installments: [
      {
        id: 'inst_alfa_1',
        loan_id: 'loan_alfa_001',
        number: 1,
        due_date: '2026-11-10',
        amount: 240,
        paid_amount: 200,
        paid_at: '2026-10-15T12:00:00.000Z',
        status: 'PARCIAL',
      },
      { id: 'inst_alfa_2', loan_id: 'loan_alfa_001', number: 2, due_date: '2026-12-10', amount: 240, paid_amount: 0, status: 'EM_ABERTO' },
      { id: 'inst_alfa_3', loan_id: 'loan_alfa_001', number: 3, due_date: '2027-01-10', amount: 240, paid_amount: 0, status: 'EM_ABERTO' },
      { id: 'inst_alfa_4', loan_id: 'loan_alfa_001', number: 4, due_date: '2027-02-10', amount: 240, paid_amount: 0, status: 'EM_ABERTO' },
      { id: 'inst_alfa_5', loan_id: 'loan_alfa_001', number: 5, due_date: '2027-03-10', amount: 240, paid_amount: 0, status: 'EM_ABERTO' },
    ],
  };
  assert.equal((await cloudSync.syncLoanToCloud(loanA, CONTA_A_UID)).success, true);

  const prodA = {
    id: 'prod_alfa_001',
    code: 'BRQ-A1',
    name: 'Notebook Conta A',
    category: 'ELETRONICOS',
    quantity: 1,
    stock_quantity: 1,
    sold_quantity: 0,
    purchase_date: '2026-10-01',
    unit_purchase_price: 2000,
    total_cost: 2000,
    unit_real_cost: 2000,
    target_unit_sale_price: 2800,
    status: 'EM_ESTOQUE',
    created_at: '2026-10-01T10:00:00.000Z',
    updated_at: '2026-10-01T10:00:00.000Z',
  };
  assert.equal((await cloudSync.syncBriqueProductToCloud(prodA, CONTA_A_UID)).success, true);
  const prodAUuid = cloudSync.ensureUuid(prodA.id);

  // Alterna para CONTA B
  await sb.supabaseMock.auth.signOut();
  tenantIsolation.purgeLegacyUnscopedStorage();
  sb.setSession(CONTA_B_UID, CONTA_B_EMAIL);

  const dataContaB = await cloudSync.fetchCloudData(CONTA_B_UID);
  assert.ok(dataContaB);
  assert.equal(dataContaB.clients.length, 0);
  assert.equal(dataContaB.loans.length, 0);
  assert.equal(dataContaB.briqueProducts.length, 0);

  // Cenário 2: Nova conta inicia 100% zerada
  const dashB = calculations.computeDashboardFinancialSummary({
    loans: dataContaB.loans,
    clients: dataContaB.clients,
    briqueSales: dataContaB.briqueSales,
    referenceDate: '2026-10-20',
  });
  assert.equal(dashB.meuLucroMes, 0);
  assert.equal(dashB.lucroAcumulado, 0);
  assert.equal(dashB.capitalGirando, 0);
  assert.equal(dashB.totalAReceber, 0);
  assert.equal(dashB.emAtraso, 0);
  assert.equal(dashB.activeLoansCount, 0);
  assert.equal(dashB.overdueLoansCount, 0);

  // Cenário 4 & 5 (INSERT cruzado): Conta B tenta vincular FK pertencente à Conta A
  const crossInsertLoan = await sb.supabaseMock.from('loans').insert({
    id: 'loan_b_bad_fk',
    client_id: clientA.id,
    contract_number: 'BAD',
  });
  assert.ok(crossInsertLoan.error, 'INSERT em loans com client_id de outra conta deve falhar');

  const crossInsertInst = await sb.supabaseMock.from('loan_installments').insert({
    id: 'inst_b_bad_fk',
    loan_id: loanA.id,
    number: 9,
    due_date: '2026-12-01',
    amount: 100,
  });
  assert.ok(crossInsertInst.error, 'INSERT em loan_installments com loan_id de outra conta deve falhar');

  const crossInsertPayment = await sb.supabaseMock.from('payments').insert({
    id: 'pay_b_bad_fk',
    loan_id: loanA.id,
    installment_id: 'inst_alfa_1',
    amount_paid: 100,
  });
  assert.ok(crossInsertPayment.error, 'INSERT em payments com loan_id de outra conta deve falhar');

  const crossInsertCollection = await sb.supabaseMock.from('collections').insert({
    id: 'col_b_bad_fk',
    client_id: clientA.id,
    loan_id: loanA.id,
    client_name: 'Invasão',
  });
  assert.ok(crossInsertCollection.error, 'INSERT em collections com client_id/loan_id de outra conta deve falhar');

  const crossInsertBriqueSale = await sb.supabaseMock.from('brique_sales').insert({
    id: cloudSync.ensureUuid('sale_b_bad_fk'),
    product_id: prodAUuid,
    sale_price: 500,
  });
  assert.ok(crossInsertBriqueSale.error, 'INSERT em brique_sales com product_id de outra conta deve falhar');

  // Cenário 5 (UPDATE cruzado): Conta B cria registros próprios legítimos e tenta apontar FK para Conta A via UPDATE
  const clientB = { ...clientA, id: 'cli_beta_001', name: 'CLIENTE B', cpf: '222.333.444-55' };
  assert.equal((await cloudSync.syncClientToCloud(clientB, CONTA_B_UID)).success, true);

  const loanB = {
    ...loanA,
    id: 'loan_beta_001',
    contract_number: 'CTR-B1',
    client_id: clientB.id,
    client_name: clientB.name,
    installments: [
      { id: 'inst_beta_1', loan_id: 'loan_beta_001', number: 1, due_date: '2026-12-01', amount: 240, paid_amount: 0, status: 'EM_ABERTO' },
    ],
  };
  assert.equal((await cloudSync.syncLoanToCloud(loanB, CONTA_B_UID)).success, true);

  const prodB = { ...prodA, id: 'prod_beta_001', code: 'BRQ-B1' };
  assert.equal((await cloudSync.syncBriqueProductToCloud(prodB, CONTA_B_UID)).success, true);
  const prodBUuid = cloudSync.ensureUuid(prodB.id);

  const saleBId = cloudSync.ensureUuid('sale_beta_001');
  assert.equal(
    (
      await sb.supabaseMock.from('brique_sales').insert({
        id: saleBId,
        product_id: prodBUuid,
        client_id: clientB.id,
        sale_price: 2500,
      })
    ).error,
    null
  );

  // Agora testa UPDATE malicioso apontando FKs da Conta B para registros da Conta A:
  const updLoanCrossClient = await sb.supabaseMock
    .from('loans')
    .update({ client_id: clientA.id })
    .eq('id', loanB.id);
  assert.ok(updLoanCrossClient.error, 'UPDATE em loans apontando client_id para outra conta deve ser bloqueado');

  const updInstCrossLoan = await sb.supabaseMock
    .from('loan_installments')
    .update({ loan_id: loanA.id })
    .eq('id', 'inst_beta_1');
  assert.ok(updInstCrossLoan.error, 'UPDATE em loan_installments apontando loan_id para outra conta deve ser bloqueado');

  const updSaleCrossProd = await sb.supabaseMock
    .from('brique_sales')
    .update({ product_id: prodAUuid })
    .eq('id', saleBId);
  assert.ok(updSaleCrossProd.error, 'UPDATE em brique_sales apontando product_id para outra conta deve ser bloqueado');

  const updSaleCrossClient = await sb.supabaseMock
    .from('brique_sales')
    .update({ client_id: clientA.id })
    .eq('id', saleBId);
  assert.ok(updSaleCrossClient.error, 'UPDATE em brique_sales apontando client_id para outra conta deve ser bloqueado');

  // Cenário 7: Consistência contábil em pagamento parcial (R$ 200 de R$ 240) e quitação integral
  sb.setSession(CONTA_A_UID, CONTA_A_EMAIL);
  const reloadContaA = await cloudSync.fetchCloudData(CONTA_A_UID);
  const dashAPartial = calculations.computeDashboardFinancialSummary({
    loans: reloadContaA.loans,
    clients: reloadContaA.clients,
    referenceDate: '2026-10-20',
  });
  assert.equal(dashAPartial.totalAReceber, 1000, 'Saldo nominal restante após R$ 200 pagos de R$ 1.200 deve ser R$ 1.000');
  assert.equal(dashAPartial.capitalGirando, 800, 'Capital girando após R$ 200 de retorno de principal deve ser R$ 800 (zero desaparecimento contábil)');
  assert.equal(dashAPartial.lucroAcumulado, 0, 'Pagamento parcial até o custo de capital (R$ 200) ainda não realiza lucro excedente');

  // Quita os R$ 40 restantes da 1ª parcela (totalizando R$ 240 pagos na parcela 1) + R$ 240 integrais da 2ª parcela
  const updatedLoansFull = structuredClone(reloadContaA.loans);
  updatedLoansFull[0].installments[0].paid_amount = 240;
  updatedLoansFull[0].installments[0].status = 'PAGA';
  updatedLoansFull[0].installments[0].paid_at = '2026-10-18T10:00:00.000Z';
  updatedLoansFull[0].installments[1].paid_amount = 240;
  updatedLoansFull[0].installments[1].status = 'PAGA';
  updatedLoansFull[0].installments[1].paid_at = '2026-10-19T10:00:00.000Z';

  const dashAFull = calculations.computeDashboardFinancialSummary({
    loans: updatedLoansFull,
    clients: reloadContaA.clients,
    referenceDate: '2026-10-20',
  });
  assert.equal(dashAFull.capitalGirando, 600, '2 parcelas quitadas amortizam 2 * R$ 200 = R$ 400 -> restam R$ 600 de capital girando');
  assert.equal(dashAFull.lucroAcumulado, 80, '2 parcelas quitadas realizam 2 * R$ 40 = R$ 80 de lucro');
  assert.equal(dashAFull.meuLucroMes, 80);
  assert.equal(dashAFull.totalAReceber, 720, 'Restam 3 parcelas de R$ 240 = R$ 720 a receber');

  sb.setEnableAtomicPaymentRpc(true);
});

test('Cenário 8 — Isenção de multa preserva valores já pagos, não infla lucro realizado e persiste após reload da nuvem', async () => {
  const { modules: m, sandbox: sb } = await setupIsolatedModules();
  const { cloudSync, calculations } = m;

  sb.resetAllTables();
  sb.setSession(CONTA_A_UID, CONTA_A_EMAIL);

  const overdueSettings = {
    daily_fine: 10,
    monthly_interest: 35,
    grace_period_days: 0,
    apply_daily_fine: true,
    apply_monthly_interest: true,
  };

  const client = {
    id: 'cli_waive_1',
    name: 'Cliente Isenção',
    cpf: '444.555.666-77',
    phone: '11999998888',
    credit_limit: 5000,
    status: 'ATIVO',
    created_at: '2026-09-01',
  };
  await cloudSync.syncClientToCloud(client, CONTA_A_UID);

  // Parcela vencida em 2026-10-10; em 2026-10-15 tem 5 dias de atraso (R$ 50 multa bruta).
  // Cliente já havia pago R$ 100 de principal parcial + R$ 20 (2 dias de multa). Restam 3 dias pendentes (R$ 30).
  const loan = {
    id: 'loan_waive_1',
    contract_number: 'CTR-WAIVE-01',
    client_id: client.id,
    client_name: client.name,
    requested_amount: 200,
    released_amount: 200,
    interest_rate: 20,
    months: 1,
    total_payable: 240,
    monthly_payment: 240,
    overdue_daily_fine: 10,
    overdue_monthly_interest: 35,
    status: 'APROVADO',
    created_at: '2026-09-10',
    installments: [
      {
        id: 'inst_waive_1',
        loan_id: 'loan_waive_1',
        number: 1,
        due_date: '2026-10-10',
        amount: 240,
        paid_amount: 100,
        fine_paid_amount: 20,
        fine_paid_days: 2,
        interest_paid_amount: 0,
        paid_at: '2026-10-12T10:00:00.000Z',
        status: 'PARCIAL',
      },
    ],
  };
  await cloudSync.syncLoanToCloud(loan, CONTA_A_UID);

  const beforeWaive = calculations.calculateInstallmentOverdue(loan.installments[0], overdueSettings, '2026-10-15');
  assert.equal(beforeWaive.dailyFineTotal, 30, 'Antes da isenção devem restar 3 dias = R$ 30 de multa pendente');

  // Executa a isenção da multa pendente (mesma lógica do handleWaiveFine corrigido em App.tsx)
  const waivedInstallment = {
    ...loan.installments[0],
    fine_waived_days: (loan.installments[0].fine_waived_days || 0) + 3,
    fine_waived_amount: Number(((loan.installments[0].fine_waived_amount || 0) + beforeWaive.dailyFineTotal).toFixed(2)),
    fine_waived_at: '2026-10-15T14:00:00.000Z',
    last_fine_paid_date: '2026-10-15',
  };

  const syncRes = await cloudSync.syncSingleInstallmentToCloud(waivedInstallment, CONTA_A_UID);
  assert.equal(syncRes.success, true, 'syncSingleInstallmentToCloud deve persistir isenção sem violar constraints');

  // Recarrega do servidor (simulando F5 / novo login)
  const reloaded = await cloudSync.fetchCloudData(CONTA_A_UID);
  const reloadedInst = reloaded.loans[0].installments[0];

  assert.equal(reloadedInst.paid_amount, 100, 'Valor parcial já pago (R$ 100) deve ser integralmente preservado');
  assert.equal(reloadedInst.fine_paid_amount, 20, 'Multa efetivamente paga antes (R$ 20) deve ser preservada');
  assert.equal(reloadedInst.fine_waived_days, 3, 'Dias de multa isentos devem persistir na nuvem');
  assert.equal(reloadedInst.fine_waived_amount, 30, 'Valor isento deve persistir separadamente da multa paga');

  const afterReloadCalc = calculations.calculateInstallmentOverdue(reloadedInst, overdueSettings, '2026-10-15');
  assert.equal(afterReloadCalc.dailyFineTotal, 0, 'Multa pendente deve permanecer R$ 0,00 após reload');
  assert.equal(afterReloadCalc.totalDue, 140, 'Saldo devedor deve ser apenas os R$ 140 restantes da parcela');

  const dash = calculations.computeDashboardFinancialSummary({
    loans: reloaded.loans,
    clients: reloaded.clients,
    settings: overdueSettings,
    referenceDate: '2026-10-15',
  });
  assert.equal(dash.lucroAcumulado, 20, 'Lucro deve contabilizar apenas os R$ 20 realmente pagos, jamais os R$ 30 isentados');
});

test('Cenário 9 — Renegociação / Acordo sem dupla contagem de capital girando, recebíveis ou lucro', () => {
  const { calculations } = modules;
  const overdueSettings = {
    daily_fine: 10,
    monthly_interest: 35,
    grace_period_days: 0,
    apply_daily_fine: true,
    apply_monthly_interest: true,
  };

  const originalLoan = {
    id: 'loan_orig_1',
    contract_number: 'CTR-ORIG',
    client_id: 'c1',
    client_name: 'Cliente Acordo',
    requested_amount: 600,
    released_amount: 600,
    interest_rate: 20,
    months: 3,
    total_payable: 720,
    monthly_payment: 240,
    status: 'RENEGOCIADO',
    created_at: '2026-06-01',
    installments: [
      { id: 'o1', loan_id: 'loan_orig_1', number: 1, due_date: '2026-07-01', amount: 240, paid_amount: 0, status: 'ATRASADA' },
    ],
  };

  const agreementLoan = {
    id: 'loan_agr_1',
    contract_number: 'CTR-ACORDO',
    client_id: 'c1',
    client_name: 'Cliente Acordo',
    is_agreement: true,
    original_loan_id: 'loan_orig_1',
    capital_in_circulation: 600,
    requested_amount: 800,
    released_amount: 800,
    interest_rate: 12.5,
    months: 2,
    total_payable: 900,
    monthly_payment: 450,
    status: 'APROVADO',
    created_at: '2026-10-01',
    installments: [
      { id: 'ag1', loan_id: 'loan_agr_1', number: 1, due_date: '2026-10-15', amount: 450, paid_amount: 450, paid_at: '2026-10-15T10:00:00Z', status: 'PAGA' },
      { id: 'ag2', loan_id: 'loan_agr_1', number: 2, due_date: '2026-11-15', amount: 450, paid_amount: 0, status: 'EM_ABERTO' },
    ],
  };

  const summary = calculations.computeDashboardFinancialSummary({
    loans: [originalLoan, agreementLoan],
    clients: [],
    settings: overdueSettings,
    referenceDate: '2026-10-20',
  });
  const consolidated = calculations.calculateConsolidatedIndicators(
    [originalLoan, agreementLoan],
    overdueSettings,
    '2026-10-20'
  );

  // Razão de capital do acordo = 600 / 900 (2/3). Na 1ª parcela paga de R$ 450 => R$ 300 amortizam capital, R$ 150 são lucro!
  assert.equal(summary.activeLoansCount, 1, 'Apenas o acordo ativo deve ser contado');
  assert.equal(summary.totalAReceber, 450, 'Apenas a 2ª parcela do acordo resta a receber');
  assert.equal(summary.capitalGirando, 300, 'Capital girando restante deve ser R$ 600 - R$ 300 = R$ 300');
  assert.equal(consolidated.capitalGirando, 300, 'calculateConsolidatedIndicators deve convergir em R$ 300');
  assert.equal(summary.lucroAcumulado, 150, 'Lucro realizado na 1ª parcela do acordo deve ser R$ 150');
});

test('Cenário 10 — Registro atômico de pagamento via RPC sem duplicar movimentação de caixa e sem pagamentos órfãos', async () => {
  const { modules: m, sandbox: sb } = await setupIsolatedModules();
  const { cloudSync } = m;

  sb.resetAllTables();
  sb.setEnableAtomicPaymentRpc(true);
  sb.setSession(CONTA_A_UID, CONTA_A_EMAIL);

  await cloudSync.syncClientToCloud(
    { id: 'cli_pay_1', name: 'Cliente Atômico', cpf: '777.888.999-00', phone: '11999997777', credit_limit: 5000, status: 'ATIVO', created_at: '2026-10-01' },
    CONTA_A_UID
  );
  await cloudSync.syncLoanToCloud(
    {
      id: 'loan_pay_1',
      contract_number: 'CTR-ATOM-01',
      client_id: 'cli_pay_1',
      client_name: 'Cliente Atômico',
      requested_amount: 500,
      released_amount: 500,
      interest_rate: 20,
      months: 1,
      total_payable: 600,
      monthly_payment: 600,
      status: 'APROVADO',
      created_at: '2026-10-01',
      installments: [
        { id: 'inst_pay_1', loan_id: 'loan_pay_1', number: 1, due_date: '2026-11-01', amount: 600, paid_amount: 0, status: 'EM_ABERTO' },
      ],
    },
    CONTA_A_UID
  );

  const payment = {
    id: 'pay_atom_001',
    receipt_number: 'REC-ATOM-1',
    contract_number: 'CTR-ATOM-01',
    loan_id: 'loan_pay_1',
    installment_id: 'inst_pay_1',
    installment_number: 1,
    client_name: 'Cliente Atômico',
    amount: 600,
    amount_paid: 600,
    principal_paid: 600,
    fine_paid: 0,
    interest_paid: 0,
    payment_method: 'PIX',
    payment_date: '2026-10-20T10:00:00.000Z',
    operator_email: CONTA_A_EMAIL,
  };

  const res1 = await cloudSync.syncPaymentToCloud(payment, 'idemp_atom_001', CONTA_A_UID);
  assert.equal(res1.success, true);
  assert.equal(res1.handledAtomicallyByRpc, true, 'Deve indicar que o RPC já gravou pagamento + parcela + caixa atomicamente');
  assert.equal(res1.idempotent, false);
  assert.equal(res1.cashTransactionId, 'tx_pay_atom_001');
  assert.equal(sb.tables.payments.length, 1);
  assert.equal(sb.tables.cash_transactions.length, 1, 'Deve existir exatamente 1 transação de caixa gerada pelo RPC');
  assert.equal(sb.tables.loans[0].status, 'QUITADO');

  // Reenvio idempotente (clique duplo / retry de rede)
  const res2 = await cloudSync.syncPaymentToCloud(payment, 'idemp_atom_001', CONTA_A_UID);
  assert.equal(res2.success, true);
  assert.equal(res2.idempotent, true);
  assert.equal(sb.tables.payments.length, 1, 'Idempotência impede duplicação em payments');
  assert.equal(sb.tables.cash_transactions.length, 1, 'Idempotência impede duplicação em cash_transactions');

  // Pagamento com loan_id inexistente ou nulo deve falhar e NUNCA criar pagamento órfão
  const orphanAttempt = await cloudSync.syncPaymentToCloud(
    { ...payment, id: 'pay_orphan_999', loan_id: 'loan_inexistente_999' },
    'idemp_orphan_999',
    CONTA_A_UID
  );
  assert.equal(orphanAttempt.success, false, 'Pagamento para empréstimo inexistente deve ser rejeitado');
  assert.equal(sb.tables.payments.length, 1, 'Nenhum pagamento órfão pode ser inserido');
});

test('Cenário 11 — Venda parcelada do Brique persiste UUIDs determinísticos, entrada e cronograma de parcelas no banco e recupera intacta', async () => {
  const { modules: m, sandbox: sb } = await setupIsolatedModules();
  const { cloudSync, calculations } = m;

  sb.resetAllTables();
  sb.setSession(CONTA_A_UID, CONTA_A_EMAIL);

  const product = {
    id: 'bprod_legacy_id_42',
    code: 'IPH-15',
    name: 'iPhone 15 Seminovo',
    category: 'CELULARES',
    quantity: 1,
    stock_quantity: 0,
    sold_quantity: 1,
    purchase_date: '2026-10-01',
    unit_purchase_price: 3000,
    total_cost: 3000,
    unit_real_cost: 3000,
    target_unit_sale_price: 4200,
    status: 'VENDIDO',
    created_at: '2026-10-01T10:00:00.000Z',
    updated_at: '2026-10-05T10:00:00.000Z',
  };
  const prodRes = await cloudSync.syncBriqueProductToCloud(product, CONTA_A_UID);
  assert.equal(prodRes.success, true);

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  assert.match(sb.tables.brique_products[0].id, uuidRegex, 'ID legado do produto deve ser convertido deterministicamente para UUID v4');

  const parceladoSale = {
    id: 'bsale_legacy_id_99',
    product_id: product.id,
    product_name: product.name,
    product_code: product.code,
    quantity_sold: 1,
    sale_date: '2026-10-05',
    unit_sale_price: 4200,
    discount: 0,
    seller_freight: 0,
    other_sale_expenses: 0,
    payment_method: 'PARCELADO',
    client_name: 'Comprador Brique',
    client_cpf: '123.123.123-12',
    client_phone: '11988881111',
    total_revenue: 4200,
    proportional_cost: 3000,
    gross_profit: 1200,
    net_profit: 1200,
    status: 'EM_ANDAMENTO',
    down_payment: 1200,
    financed_amount: 3000,
    installment_count: 3,
    interest_rate: 0,
    periodicity: 'MENSAL',
    first_due_date: '2026-11-05',
    installment_amount: 1000,
    total_installments_amount: 3000,
    installments: [
      { id: 'bi_1', sale_id: 'bsale_legacy_id_99', number: 1, due_date: '2026-11-05', amount: 1000, paid_amount: 1000, paid_at: '2026-10-10T10:00:00.000Z', status: 'PAGA' },
      { id: 'bi_2', sale_id: 'bsale_legacy_id_99', number: 2, due_date: '2026-12-05', amount: 1000, paid_amount: 0, status: 'PENDENTE' },
      { id: 'bi_3', sale_id: 'bsale_legacy_id_99', number: 3, due_date: '2027-01-05', amount: 1000, paid_amount: 0, status: 'PENDENTE' },
    ],
    created_at: '2026-10-05T10:00:00.000Z',
  };

  const saleRes = await cloudSync.syncBriqueSaleToCloud(parceladoSale, CONTA_A_UID);
  assert.equal(saleRes.success, true);
  assert.match(sb.tables.brique_sales[0].id, uuidRegex);

  const loaded = await cloudSync.fetchCloudData(CONTA_A_UID);
  assert.equal(loaded.briqueSales.length, 1);
  const recoveredSale = loaded.briqueSales[0];
  assert.equal(recoveredSale.payment_method, 'PARCELADO');
  assert.equal(recoveredSale.down_payment, 1200, 'Entrada deve ser recuperada intacta');
  assert.equal(recoveredSale.installments_count, 3);
  assert.equal(recoveredSale.installments.length, 3, 'As 3 parcelas do Brique devem persistir e voltar intactas do banco');
  assert.equal(recoveredSale.installments[0].status, 'PAGA');

  const dash = calculations.computeDashboardFinancialSummary({
    loans: [],
    clients: [],
    briqueSales: loaded.briqueSales,
    referenceDate: '2026-10-20',
  });
  const openBriqueBalance = recoveredSale.installments
    .filter((i) => i.status !== 'PAGA')
    .reduce((acc, i) => acc + Number(i.amount || 0) - Number(i.paid_amount || 0), 0);
  assert.equal(openBriqueBalance, 2000, 'Restam 2 parcelas de R$ 1.000 do Brique em aberto');
  assert.equal(dash.pendingCollectionsCount, 2, 'Dashboard deve contabilizar as 2 parcelas pendentes do Brique');
});

test('Cenário 12 — Backup e restauração validam checksum SHA-256 real (plain e criptografado), restauram payments e bloqueiam adulteração ou cross-tenant', async () => {
  const { modules: m, sandbox: sb } = await setupIsolatedModules();
  const { backup } = m;

  sb.resetAllTables();
  sb.setSession(CONTA_A_UID, CONTA_A_EMAIL);

  const clientA = {
    id: 'cli_bkp_a',
    user_id: CONTA_A_UID,
    name: 'CLIENTE BACKUP A',
    cpf: '999.888.777-66',
    phone: '11988887777',
    credit_limit: 5000,
    status: 'ATIVO',
    created_at: '2026-10-01T00:00:00Z',
  };
  const loanA = {
    id: 'loan_bkp_a',
    user_id: CONTA_A_UID,
    contract_number: 'CTR-BKP-1',
    client_id: clientA.id,
    client_name: clientA.name,
    requested_amount: 1000,
    released_amount: 1000,
    interest_rate: 20,
    months: 1,
    total_payable: 1200,
    monthly_payment: 1200,
    status: 'APROVADO',
    created_at: '2026-10-01T00:00:00Z',
    installments: [
      { id: 'inst_bkp_a', loan_id: 'loan_bkp_a', user_id: CONTA_A_UID, number: 1, due_date: '2026-11-01', amount: 1200, paid_amount: 600, status: 'PARCIAL' },
    ],
  };

  // Insere payment real no banco para que createStructuredBackup colete a tabela payments
  sb.tables.clients.push(structuredClone(clientA));
  sb.tables.loans.push({ ...structuredClone(loanA), installments: undefined });
  sb.tables.loan_installments.push(structuredClone(loanA.installments[0]));
  sb.tables.payments.push({
    id: 'pay_bkp_a',
    user_id: CONTA_A_UID,
    loan_id: 'loan_bkp_a',
    installment_id: 'inst_bkp_a',
    installment_number: 1,
    client_name: clientA.name,
    amount: 600,
    amount_paid: 600,
    principal_paid: 500,
    fine_paid: 0,
    interest_paid: 100,
    payment_method: 'PIX',
    payment_date: '2026-10-10T10:00:00Z',
    operator_email: CONTA_A_EMAIL,
  });

  const snapshot = {
    clients: [clientA],
    loans: [loanA],
    cashTransactions: [],
    collectionLogs: [],
    auditLogs: [],
    briqueProducts: [],
    briqueSales: [],
    companySettings: { company_name: 'Empresa A', cnpj: '', phone: '', address: '' },
    overdueSettings: { daily_fine: 10, monthly_interest: 35, grace_period_days: 0, apply_daily_fine: true, apply_monthly_interest: true },
  };

  // 12.1 Backup não criptografado: verificação válida + detecção de adulteração de payload
  const plainBkp = await backup.createStructuredBackup({
    userEmail: CONTA_A_EMAIL,
    backupType: 'MANUAL',
    dataSnapshot: snapshot,
  });
  const verifyPlainOk = await backup.verifyBackupFile(plainBkp.blob);
  assert.equal(verifyPlainOk.is_valid, true);
  assert.equal(verifyPlainOk.checksum_matches, true);
  assert.equal(verifyPlainOk.records_breakdown.payments, 1, 'Backup deve incluir os registros da tabela payments');

  // Adultera clients.json dentro do ZIP mantendo o metadata.json antigo
  const tamperedZip = await JSZip.loadAsync(await plainBkp.blob.arrayBuffer());
  const rawClientsJson = await tamperedZip.file('clients.json').async('string');
  tamperedZip.file('clients.json', rawClientsJson.replace('CLIENTE BACKUP A', 'CLIENTE ADULTERADO'));
  const tamperedBlob = await tamperedZip.generateAsync({ type: 'blob' });

  const verifyTampered = await backup.verifyBackupFile(tamperedBlob);
  assert.equal(verifyTampered.checksum_matches, false, 'verifyBackupFile deve detectar adulteração real via SHA-256');
  assert.equal(verifyTampered.is_valid, false);

  const tamperedRestoreRes = await backup.restoreBackup({
    fileOrBlob: tamperedBlob,
    userEmail: CONTA_A_EMAIL,
    dataSnapshotForPreBackup: snapshot,
  });
  assert.equal(tamperedRestoreRes.success, false, 'restoreBackup deve abortar restauração de arquivo com checksum inválido');
  assert.match(tamperedRestoreRes.message, /integridade|Checksum|corrompida/i);

  // 12.2 Backup criptografado: validação real de senha e checksum
  const encBkp = await backup.createStructuredBackup({
    userEmail: CONTA_A_EMAIL,
    backupType: 'MANUAL',
    password: 'SenhaSegura#2026',
    dataSnapshot: snapshot,
  });
  const verifyEncNoPass = await backup.verifyBackupFile(encBkp.blob);
  assert.equal(verifyEncNoPass.is_valid, false, 'Backup criptografado sem senha não pode ser dado como válido');
  assert.equal(verifyEncNoPass.checksum_matches, false);

  const verifyEncOk = await backup.verifyBackupFile(encBkp.blob, 'SenhaSegura#2026');
  assert.equal(verifyEncOk.is_valid, true);
  assert.equal(verifyEncOk.checksum_matches, true);

  // 12.3 Bloqueio de restauração cruzada: Conta B não pode restaurar backup da Conta A
  sb.setSession(CONTA_B_UID, CONTA_B_EMAIL);
  const crossRestoreRes = await backup.restoreBackup({
    fileOrBlob: plainBkp.blob,
    userEmail: CONTA_B_EMAIL,
    dataSnapshotForPreBackup: {
      ...snapshot,
      clients: [],
      loans: [],
    },
  });
  assert.equal(crossRestoreRes.success, false, 'Conta B deve ser impedida de restaurar backup pertencente à Conta A');
  assert.match(crossRestoreRes.message, /outra conta|multi-tenant/i);
  assert.equal(sb.tables.clients.filter((c) => c.user_id === CONTA_B_UID).length, 0);

  // 12.4 Restauração legítima na própria Conta A restaura inclusive payments na ordem correta de FK
  sb.setSession(CONTA_A_UID, CONTA_A_EMAIL);
  sb.tables.payments = [];
  sb.tables.loan_installments = [];
  sb.tables.loans = [];
  sb.tables.clients = [];

  const restoreRes = await backup.restoreBackup({
    fileOrBlob: plainBkp.blob,
    userEmail: CONTA_A_EMAIL,
    dataSnapshotForPreBackup: {
      ...snapshot,
      clients: [],
      loans: [],
    },
  });
  assert.equal(restoreRes.success, true, restoreRes.message);
  assert.equal(restoreRes.restoredCounts.clients, 1);
  assert.equal(restoreRes.restoredCounts.loans, 1);
  assert.equal(restoreRes.restoredCounts.payments, 1, 'restoreBackup deve restaurar registros da tabela payments');
  assert.equal(sb.tables.payments.length, 1);
  assert.equal(sb.tables.payments[0].user_id, CONTA_A_UID);
});

test('Cenário 13 — Isolamento completo de localStorage (incluindo templates de cobrança, automação e backups) ao alternar contas no mesmo navegador', async () => {
  const { modules: m, sandbox: sb } = await setupIsolatedModules();
  const { tenantIsolation, collectionEngine, backup } = m;

  sb.resetAllTables();
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();

  // Injeta chaves globais legadas antigas para garantir que purgeLegacyUnscopedStorage remove todas
  globalThis.localStorage.setItem('fortecred_collection_templates_v1', '[{"id":"legacy_tpl"}]');
  globalThis.localStorage.setItem('fortecred_collection_automation_v1', '{"is_active":false}');
  globalThis.localStorage.setItem('fortecred_backup_settings_v1', '{"frequency":"SEMANAL"}');
  tenantIsolation.purgeLegacyUnscopedStorage();

  assert.equal(globalThis.localStorage.getItem('fortecred_collection_templates_v1'), null);
  assert.equal(globalThis.localStorage.getItem('fortecred_collection_automation_v1'), null);
  assert.equal(globalThis.localStorage.getItem('fortecred_backup_settings_v1'), null);

  // Conta A personaliza templates de cobrança, automação e configurações de backup
  sb.setSession(CONTA_A_UID, CONTA_A_EMAIL);
  const customTemplatesA = [
    {
      id: 'tpl_a_custom',
      name: 'Template Exclusivo Conta A',
      category: 'HOJE',
      message: 'Olá {nome}, mensagem exclusiva A',
      is_active: true,
      is_automatic: true,
      channel: 'WHATSAPP',
    },
  ];
  collectionEngine.saveStoredTemplates(customTemplatesA, CONTA_A_UID);
  collectionEngine.saveStoredAutomationSettings(
    { ...collectionEngine.DEFAULT_AUTOMATION_SETTINGS, signature_text: 'Assinatura Financeira A' },
    CONTA_A_UID
  );
  const baseSettingsA = await backup.fetchBackupSettings(CONTA_A_EMAIL);
  await backup.saveBackupSettings(
    { ...baseSettingsA, frequency: 'SEMANAL', retention_days: 90 },
    CONTA_A_EMAIL
  );

  // Alterna para Conta B no mesmo navegador: não pode herdar absolutamente nada da Conta A
  sb.setSession(CONTA_B_UID, CONTA_B_EMAIL);
  const templatesB = collectionEngine.loadStoredTemplates(CONTA_B_UID);
  const autoB = collectionEngine.loadStoredAutomationSettings(CONTA_B_UID);
  const backupSettingsB = await backup.fetchBackupSettings(CONTA_B_EMAIL);

  assert.equal(
    templatesB.some((t) => t.id === 'tpl_a_custom'),
    false,
    'Conta B não pode ver templates de cobrança salvos pela Conta A'
  );
  assert.notEqual(autoB.signature_text, 'Assinatura Financeira A', 'Conta B não pode herdar assinatura de automação da Conta A');
  assert.equal(backupSettingsB.frequency, 'DIARIO', 'Conta B deve receber configuração padrão de backup, não a da Conta A');

  // Retornando à Conta A, suas configurações permanecem preservadas
  sb.setSession(CONTA_A_UID, CONTA_A_EMAIL);
  assert.equal(collectionEngine.loadStoredTemplates(CONTA_A_UID)[0].id, 'tpl_a_custom');
  assert.equal(collectionEngine.loadStoredAutomationSettings(CONTA_A_UID).signature_text, 'Assinatura Financeira A');
  assert.equal((await backup.fetchBackupSettings(CONTA_A_EMAIL)).retention_days, 90);
});

test('Auditoria Estática Canônica — Migration 20261027, Zero Segredos Hardcoded e Preservação Integral de Dados', () => {
  const rootDir = process.cwd();
  const canonicalSql = fs.readFileSync(
    path.join(rootDir, 'supabase/migrations/20261027_canonical_security_and_schema_remediation.sql'),
    'utf8'
  );
  const stripSqlComments = (s) => s.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const cleanSql = stripSqlComments(canonicalSql);

  // 1. Zero políticas permissivas e zero comandos destrutivos
  assert.equal(/USING\s*\(\s*true\s*\)/i.test(cleanSql), false, 'Proibido USING (true)');
  assert.equal(/WITH\s+CHECK\s*\(\s*true\s*\)/i.test(cleanSql), false, 'Proibido WITH CHECK (true)');
  assert.equal(/TRUNCATE\s+TABLE/i.test(cleanSql), false, 'Proibido TRUNCATE TABLE');
  assert.equal(/DROP\s+TABLE/i.test(cleanSql), false, 'Proibido DROP TABLE na migração canônica');

  // 2. Presença obrigatória das proteções de segurança e colunas consolidadas (v2.0)
  assert.match(cleanSql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.deterministic_uuid_from_text/i);
  assert.match(cleanSql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.is_trusted_service_context/i);
  assert.equal(/alfajuros\.allow_admin_role_grant/i.test(cleanSql), false, 'Proibido GUC customizado falsificável via set_config');
  assert.equal(/EXCEPTION\s+WHEN\s+OTHERS\s+THEN\s+NULL/i.test(cleanSql), false, 'Proibido ocultar falhas críticas com EXCEPTION WHEN OTHERS THEN NULL');
  assert.match(cleanSql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.tr_protect_profile_role/i);
  assert.match(cleanSql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.admin_set_user_role/i);
  assert.match(cleanSql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.admin_list_unowned_records/i);
  assert.match(cleanSql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.admin_assign_unowned_record/i);
  assert.match(cleanSql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.ensure_user_trial/i);
  assert.match(cleanSql, /provider_customer_email/i);
  assert.match(cleanSql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.check_user_access/i);
  assert.match(cleanSql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.request_subscription_cancellation/i);
  assert.match(cleanSql, /AUTO_RECOVERED_BY_FK/i);
  assert.match(cleanSql, /PENDING_MANUAL_REVIEW/i);
  assert.match(cleanSql, /loans_status_check/i);
  assert.match(cleanSql, /loan_installments_status_check/i);
  assert.match(cleanSql, /fine_waived_days/i);
  assert.match(cleanSql, /fine_waived_amount/i);
  assert.match(cleanSql, /payments_update_own/i);
  assert.match(cleanSql, /brique_sales_update_own/i);
  assert.match(cleanSql, /collections_update_own/i);
  assert.match(cleanSql, /collection_templates_select_own/i);
  assert.match(cleanSql, /collection_automation_select_own/i);

  // 3. Zero credenciais hardcoded do Supabase no código-fonte
  const supabaseClientTs = fs.readFileSync(path.join(rootDir, 'src/supabaseClient.ts'), 'utf8');
  const libSupabaseTs = fs.readFileSync(path.join(rootDir, 'src/lib/supabase.ts'), 'utf8');
  assert.equal(/sb_publishable_/i.test(supabaseClientTs), false, 'Proibida chave publishable hardcoded em supabaseClient.ts');
  assert.equal(/sb_publishable_/i.test(libSupabaseTs), false, 'Proibida chave publishable hardcoded em src/lib/supabase.ts');
  assert.equal(/\.supabase\.co/i.test(supabaseClientTs), false, 'Proibida URL de projeto hardcoded em supabaseClient.ts');
});

test('Cenário 14 — Integridade completa de register_loan_payment (parcial + quitação com desconto preservando histórico, rolagem APENAS_JUROS/MULTA_E_JUROS, bloqueio de pagamento duplo em PAGA e isolamento entre Conta A e Conta B)', async () => {
  const { modules: m, sandbox: sb } = await setupIsolatedModules();
  const { cloudSync, subscriptionService } = m;

  sb.resetAllTables();
  sb.setEnableAtomicPaymentRpc(true);
  sb.setSession(CONTA_A_UID, CONTA_A_EMAIL);

  await cloudSync.syncClientToCloud(
    { id: 'cli_v2_1', name: 'Cliente Integridade', cpf: '321.654.987-00', phone: '11977776666', credit_limit: 8000, status: 'ATIVO', created_at: '2026-10-01' },
    CONTA_A_UID
  );

  await cloudSync.syncLoanToCloud(
    {
      id: 'loan_v2_1',
      contract_number: 'CTR-V2-01',
      client_id: 'cli_v2_1',
      client_name: 'Cliente Integridade',
      requested_amount: 1000,
      released_amount: 1000,
      interest_rate: 20,
      months: 2,
      total_payable: 1200,
      monthly_payment: 600,
      status: 'APROVADO',
      created_at: '2026-10-01',
      installments: [
        { id: 'inst_v2_1', loan_id: 'loan_v2_1', number: 1, due_date: '2026-10-10', amount: 600, paid_amount: 0, status: 'ATRASADA' },
        { id: 'inst_v2_2', loan_id: 'loan_v2_1', number: 2, due_date: '2026-11-10', amount: 600, paid_amount: 0, status: 'EM_ABERTO' },
        { id: 'inst_v2_cancel', loan_id: 'loan_v2_1', number: 3, due_date: '2026-12-10', amount: 600, paid_amount: 0, status: 'CANCELADA' },
      ],
    },
    CONTA_A_UID
  );

  // 14.1 Pagamento parcial de R$ 250 sem pagar multa: paid_amount = 250, fine_paid_days permanece 0 (não perdoa atraso!)
  const partialRes = await cloudSync.syncPaymentToCloud(
    {
      id: 'pay_v2_partial',
      receipt_number: 'REC-V2-1',
      contract_number: 'CTR-V2-01',
      loan_id: 'loan_v2_1',
      installment_id: 'inst_v2_1',
      installment_number: 1,
      client_name: 'Cliente Integridade',
      amount: 250,
      amount_paid: 250,
      principal_paid: 250,
      fine_paid: 0,
      interest_paid: 0,
      fine_days_cleared: 0,
      payment_type: 'PARCIAL',
      mark_as_paid: false,
      payment_method: 'PIX',
      payment_date: '2026-10-15T10:00:00.000Z',
      operator_email: CONTA_A_EMAIL,
    },
    'idemp_v2_partial',
    CONTA_A_UID
  );
  assert.equal(partialRes.success, true);
  assert.equal(sb.tables.loan_installments[0].paid_amount, 250);
  assert.equal(sb.tables.loan_installments[0].fine_paid_days, 0, 'Pagamento parcial sem multa não pode zerar dias de multa em atraso');
  assert.equal(sb.tables.loan_installments[0].status, 'PARCIAL');

  // 14.2 Quitação negociada com desconto (restavam R$ 350; acordo quita por R$ 300 + R$ 20 de multa = R$ 320):
  // paid_amount DEVE somar 250 + 300 = 550 (JAMAIS sobrescrever os R$ 250 históricos!) e marcar status = PAGA!
  const settleDiscountRes = await cloudSync.syncPaymentToCloud(
    {
      id: 'pay_v2_settle',
      receipt_number: 'REC-V2-2',
      contract_number: 'CTR-V2-01',
      loan_id: 'loan_v2_1',
      installment_id: 'inst_v2_1',
      installment_number: 1,
      client_name: 'Cliente Integridade',
      amount: 320,
      amount_paid: 320,
      principal_paid: 300,
      fine_paid: 20,
      interest_paid: 0,
      fine_days_cleared: 2,
      payment_type: 'TOTAL',
      mark_as_paid: true,
      payment_method: 'PIX',
      payment_date: '2026-10-16T10:00:00.000Z',
      operator_email: CONTA_A_EMAIL,
    },
    'idemp_v2_settle',
    CONTA_A_UID
  );
  assert.equal(settleDiscountRes.success, true);
  assert.equal(sb.tables.loan_installments[0].paid_amount, 550, 'Deve preservar R$ 250 anteriores + R$ 300 atuais = R$ 550');
  assert.equal(sb.tables.loan_installments[0].fine_paid_amount, 20);
  assert.equal(sb.tables.loan_installments[0].fine_paid_days, 2);
  assert.equal(sb.tables.loan_installments[0].status, 'PAGA');

  // 14.3 Tentativa de pagar novamente parcela já PAGA (com outra chave) deve ser bloqueada
  const doublePayAlreadyPaid = await cloudSync.syncPaymentToCloud(
    {
      id: 'pay_v2_dup_paga',
      loan_id: 'loan_v2_1',
      installment_id: 'inst_v2_1',
      installment_number: 1,
      client_name: 'Cliente Integridade',
      amount: 100,
      amount_paid: 100,
      principal_paid: 100,
      fine_paid: 0,
      interest_paid: 0,
      payment_type: 'TOTAL',
      payment_method: 'PIX',
      operator_email: CONTA_A_EMAIL,
    },
    'idemp_v2_dup_paga',
    CONTA_A_UID
  );
  assert.equal(doublePayAlreadyPaid.success, false, 'Parcela já PAGA deve rejeitar novo pagamento');

  // 14.4 Rolagem (MULTA_E_JUROS) na parcela 2 avança due_date e mantém EM_ABERTO sem alterar principal
  const rolloverRes = await cloudSync.syncPaymentToCloud(
    {
      id: 'pay_v2_rollover',
      receipt_number: 'REC-V2-3',
      contract_number: 'CTR-V2-01',
      loan_id: 'loan_v2_1',
      installment_id: 'inst_v2_2',
      installment_number: 2,
      client_name: 'Cliente Integridade',
      amount: 130,
      amount_paid: 130,
      principal_paid: 0,
      fine_paid: 30,
      interest_paid: 100,
      fine_days_cleared: 3,
      payment_type: 'MULTA_E_JUROS',
      next_due_date: '2026-12-10',
      payment_method: 'PIX',
      operator_email: CONTA_A_EMAIL,
    },
    'idemp_v2_rollover',
    CONTA_A_UID
  );
  assert.equal(rolloverRes.success, true);
  assert.equal(sb.tables.loan_installments[1].due_date, '2026-12-10', 'Rolagem deve avançar due_date no banco');
  assert.equal(sb.tables.loan_installments[1].interest_paid_amount, 100);
  assert.equal(sb.tables.loan_installments[1].fine_paid_amount, 30);
  assert.equal(sb.tables.loan_installments[1].paid_amount, 0);
  assert.equal(sb.tables.loan_installments[1].status, 'EM_ABERTO');

  // 14.5 Isolamento estrito: Conta B não consegue registrar pagamento na parcela da Conta A nem chamar funções admin
  sb.setSession(CONTA_B_UID, CONTA_B_EMAIL);
  const crossAccountPay = await cloudSync.syncPaymentToCloud(
    {
      id: 'pay_v2_cross_attack',
      loan_id: 'loan_v2_1',
      installment_id: 'inst_v2_2',
      installment_number: 2,
      client_name: 'Ataque Conta B',
      amount: 600,
      amount_paid: 600,
      principal_paid: 600,
      fine_paid: 0,
      interest_paid: 0,
      payment_type: 'TOTAL',
      payment_method: 'PIX',
      operator_email: CONTA_B_EMAIL,
    },
    'idemp_v2_cross_attack',
    CONTA_B_UID
  );
  assert.equal(crossAccountPay.success, false, 'Conta B jamais pode registrar pagamento em empréstimo da Conta A');

  const blockedAdminList = await sb.supabaseMock.rpc('admin_list_unowned_records');
  assert.ok(blockedAdminList.error, 'Cliente autenticado comum não pode listar registros em quarentena');

  const blockedAdminAssign = await sb.supabaseMock.rpc('admin_assign_unowned_record', {
    p_source_table: 'clients',
    p_record_id: 'cli_v2_1',
    p_target_user_id: CONTA_B_UID,
  });
  assert.ok(blockedAdminAssign.error, 'Cliente autenticado comum não pode vincular registros em quarentena');

  // 14.6 Conta A quita a parcela 2 -> contrato vai para QUITADO mesmo existindo parcela 3 CANCELADA, sem duplicar caixa
  sb.setSession(CONTA_A_UID, CONTA_A_EMAIL);
  const finalPayRes = await cloudSync.syncPaymentToCloud(
    {
      id: 'pay_v2_final',
      loan_id: 'loan_v2_1',
      installment_id: 'inst_v2_2',
      installment_number: 2,
      client_name: 'Cliente Integridade',
      amount: 600,
      amount_paid: 600,
      principal_paid: 600,
      fine_paid: 0,
      interest_paid: 0,
      payment_type: 'TOTAL',
      payment_method: 'DINHEIRO',
      operator_email: CONTA_A_EMAIL,
    },
    'idemp_v2_final',
    CONTA_A_UID
  );
  assert.equal(finalPayRes.success, true);
  assert.equal(sb.tables.loans[0].status, 'QUITADO', 'Contrato deve ir para QUITADO ignorando parcelas CANCELADA');
  assert.equal(sb.tables.payments.length, 4, 'Exatamente os 4 pagamentos legítimos registrados');
  assert.equal(sb.tables.cash_transactions.length, 4, 'Exatamente 1 lançamento no caixa por pagamento, sem duplicidade');

  // 14.7 Cancelamento seguro de assinatura via RPC request_subscription_cancellation
  await subscriptionService.ensureUserTrialOnSignup(CONTA_A_UID, CONTA_A_EMAIL);
  const cancelRes = await subscriptionService.cancelUserSubscription(CONTA_A_UID);
  assert.equal(cancelRes.success, true);
  assert.equal(sb.tables.subscriptions[0].cancel_at_period_end, true);
});
