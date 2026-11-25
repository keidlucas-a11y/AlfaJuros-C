import { supabase, checkIsSupabaseConfigured } from './supabase';
import {
  ClientProfile,
  Loan,
  CashTransaction,
  CollectionLog,
  AuditLog,
  CompanySettings,
  OverdueSettings,
  BriqueProduct,
  BriqueSale,
  PaymentRecord,
  Installment,
} from '../types/fortecred';
import {
  isValidTenantUserId,
  filterRecordsForOwner,
  readTenantArrayCache,
  readTenantObjectCache,
  isNotDemoRecord,
} from './tenantIsolation';
import {
  CollectionTemplate,
  CollectionAutomationSettings,
} from '../types/fortecredCollections';
import {
  toCloudTemplateId,
  fromCloudTemplateId,
  toCloudAutomationSettingsId,
  getTemplateTitle,
} from './fortecredCollectionEngine';

const STRICT_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const isMissingColumnError = (err: any): boolean =>
  Boolean(
    err &&
      (err.code === '42703' ||
        err.code === 'PGRST204' ||
        /column .* does not exist|Could not find the .* column/i.test(String(err.message || '')))
  );

export const isMissingSpecificColumnError = (err: any, columnName: string): boolean => {
  if (!isMissingColumnError(err)) return false;
  const msg = String(err?.message || '');
  const escaped = columnName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    `column\\s+["']?(?:[a-z0-9_]+\\.)?${escaped}["']?\\s+does not exist|Could not find the ['"]${escaped}['"] column`,
    'i'
  ).test(msg);
};

/**
 * Gera um identificador único à prova de colisão dentro do mesmo milissegundo (P-05).
 */
export const generateCollisionSafeId = (prefix: string): string => {
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${randomPart}`;
};

const LOAN_AGREEMENT_META_TAG = '[ACORDO_META:';
const BRIQUE_SALE_META_TAG = '[BRIQUE_META:';

interface EncodedLoanAgreementMeta {
  orig?: string;
  orig_ctr?: string;
  cap?: number;
  dt?: string;
  tot?: number;
  down?: number;
  cnt?: number;
}

const encodeLoanObservationsWithMeta = (loan: Loan): string | null => {
  const rawObs = (loan.observations || '').replace(/\[ACORDO_META:\{[^\n]*?\}\]/g, '').trim();
  let prefix = '';
  if (loan.status === 'PERDA' && !rawObs.includes('[PERDA]')) {
    prefix = `[PERDA] ${loan.loss_reason || ''}`.trim();
  } else if (loan.status === 'RENEGOCIADO' && !rawObs.includes('[RENEGOCIADO]')) {
    prefix = '[RENEGOCIADO]';
  }
  const baseText = [prefix, rawObs].filter(Boolean).join(' ').trim();

  if (!loan.is_agreement) {
    return baseText || null;
  }

  const meta: EncodedLoanAgreementMeta = {
    orig: loan.original_loan_id || undefined,
    orig_ctr: loan.original_contract_number || undefined,
    cap: loan.capital_in_circulation !== undefined ? Number(loan.capital_in_circulation) : undefined,
    dt: loan.agreement_date || undefined,
    tot: loan.agreement_total_amount !== undefined ? Number(loan.agreement_total_amount) : undefined,
    down: loan.agreement_down_payment !== undefined ? Number(loan.agreement_down_payment) : undefined,
    cnt: loan.agreement_installments_count !== undefined ? Number(loan.agreement_installments_count) : undefined,
  };
  const metaToken = `${LOAN_AGREEMENT_META_TAG}${JSON.stringify(meta)}]`;
  return baseText ? `${baseText}\n${metaToken}` : metaToken;
};

const decodeLoanObservationsMeta = (
  rawObservations: unknown
): { cleanObservations: string | undefined; meta: EncodedLoanAgreementMeta | null } => {
  if (typeof rawObservations !== 'string' || !rawObservations) {
    return { cleanObservations: undefined, meta: null };
  }
  const idx = rawObservations.indexOf(LOAN_AGREEMENT_META_TAG);
  if (idx === -1) {
    return { cleanObservations: rawObservations, meta: null };
  }
  const afterTag = rawObservations.slice(idx + LOAN_AGREEMENT_META_TAG.length);
  const endIdx = afterTag.lastIndexOf('}]');
  if (endIdx === -1) {
    return { cleanObservations: rawObservations, meta: null };
  }
  const jsonCandidate = afterTag.slice(0, endIdx + 1);
  let parsed: EncodedLoanAgreementMeta | null = null;
  try {
    parsed = JSON.parse(jsonCandidate);
  } catch {
    parsed = null;
  }
  const cleaned = (
    rawObservations.slice(0, idx) + afterTag.slice(endIdx + 2)
  ).trim();
  return {
    cleanObservations: cleaned || undefined,
    meta: parsed,
  };
};

interface EncodedBriqueSaleMeta {
  pn?: string;
  pc?: string;
  qs?: number;
  usp?: number;
  dsc?: number;
  sf?: number;
  ose?: number;
  pt?: 'A_VISTA' | 'PARCELADO';
  dp?: number;
  dpm?: string | null;
  ic?: number;
  ir?: number;
  per?: string;
  cn?: string;
  cp?: string | null;
  tr?: number;
  prc?: number;
  gp?: number;
  np?: number;
  st?: string;
  inst?: any[];
}

const encodeBriqueNotesWithMeta = (sale: BriqueSale, normalizedInstallments: any[]): string => {
  const cleanUserNotes = (sale.notes || '').replace(/\[BRIQUE_META:\{[\s\S]*?\}\]/g, '').trim();
  const meta: EncodedBriqueSaleMeta = {
    pn: sale.product_name || 'Produto Brique',
    pc: sale.product_code || '',
    qs: Number(sale.quantity_sold || 1),
    usp: Number(sale.unit_sale_price || 0),
    dsc: Number(sale.discount || 0),
    sf: Number(sale.seller_freight || 0),
    ose: Number(sale.other_sale_expenses || 0),
    pt: sale.payment_type || (normalizedInstallments.length > 0 ? 'PARCELADO' : 'A_VISTA'),
    dp: Number(sale.down_payment || 0),
    dpm: sale.down_payment_method || null,
    ic: Number(sale.installments_count || normalizedInstallments.length || 1),
    ir: Number(sale.interest_rate || 0),
    per: sale.periodicity || 'MENSAL',
    cn: sale.client_name || 'Cliente',
    cp: sale.client_phone || null,
    tr: Number(sale.total_revenue || sale.unit_sale_price || 0),
    prc: Number(sale.proportional_cost || 0),
    gp: Number(sale.gross_profit || 0),
    np: Number(sale.net_profit || 0),
    st: sale.status || 'CONCLUIDA',
    inst: normalizedInstallments,
  };
  const token = `${BRIQUE_SALE_META_TAG}${JSON.stringify(meta)}]`;
  return cleanUserNotes ? `${cleanUserNotes}\n${token}` : token;
};

const decodeBriqueNotesMeta = (
  rawNotes: unknown
): { cleanNotes: string | undefined; meta: EncodedBriqueSaleMeta | null } => {
  if (typeof rawNotes !== 'string' || !rawNotes) {
    return { cleanNotes: undefined, meta: null };
  }
  const idx = rawNotes.indexOf(BRIQUE_SALE_META_TAG);
  if (idx === -1) {
    return { cleanNotes: rawNotes, meta: null };
  }
  const afterTag = rawNotes.slice(idx + BRIQUE_SALE_META_TAG.length);
  const endIdx = afterTag.lastIndexOf('}]');
  if (endIdx === -1) {
    return { cleanNotes: rawNotes, meta: null };
  }
  const jsonCandidate = afterTag.slice(0, endIdx + 1);
  let parsed: EncodedBriqueSaleMeta | null = null;
  try {
    parsed = JSON.parse(jsonCandidate);
  } catch {
    parsed = null;
  }
  const cleaned = (rawNotes.slice(0, idx) + afterTag.slice(endIdx + 2)).trim();
  return {
    cleanNotes: cleaned || undefined,
    meta: parsed,
  };
};

/**
 * Resolve o identificador de registros do Brique preservando IDs TEXT legados já persistidos
 * no banco (quando a coluna remota é TEXT) e convertendo para UUID v4 determinístico quando
 * se trata de registro novo ou coluna UUID (P-05).
 */
async function resolveBriqueRecordId(
  table: 'brique_products' | 'brique_sales',
  rawId?: string | null
): Promise<{ resolvedId: string; existingRow: { id: string; user_id?: string | null } | null }> {
  const trimmed = typeof rawId === 'string' ? rawId.trim() : '';
  const uuidCandidate = ensureUuid(trimmed);

  if (trimmed && !STRICT_UUID_REGEX.test(trimmed)) {
    try {
      const { data: literalRow, error: literalErr } = await supabase
        .from(table)
        .select('id, user_id')
        .eq('id', trimmed)
        .maybeSingle();

      if (!literalErr && literalRow && String(literalRow.id) === trimmed) {
        return { resolvedId: trimmed, existingRow: literalRow as any };
      }
    } catch {
      // Coluna UUID rejeita literal TEXT (22P02); segue com uuidCandidate determinístico
    }
  }

  try {
    const { data: uuidRow } = await supabase
      .from(table)
      .select('id, user_id')
      .eq('id', uuidCandidate)
      .maybeSingle();

    return { resolvedId: uuidCandidate, existingRow: (uuidRow as any) || null };
  } catch {
    return { resolvedId: uuidCandidate, existingRow: null };
  }
}

/**
 * Converte IDs legados (ex: prod_123, brq_sale_123) em UUID v4 determinístico RFC-4122,
 * preservando integridade referencial entre criação, atualização, exclusão e FKs.
 * Quando nenhum ID é informado, gera um novo UUID v4 aleatório.
 */
export const ensureUuid = (id?: string): string => {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const trimmed = typeof id === 'string' ? id.trim() : '';
  if (trimmed && uuidRegex.test(trimmed)) return trimmed.toLowerCase();

  if (trimmed) {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    let h3 = 0x9e3779b9;
    let h4 = 0x85ebca6b;
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ ((ch << 5) | (ch >>> 3)), 0x85ebca6b) >>> 0;
      h3 = Math.imul(h3 ^ ((ch << 11) | (ch >>> 5)), 0xc2b2ae35) >>> 0;
      h4 = Math.imul(h4 ^ (ch + i * 31), 0x27d4eb2f) >>> 0;
    }
    const hex = (
      h1.toString(16).padStart(8, '0') +
      h2.toString(16).padStart(8, '0') +
      h3.toString(16).padStart(8, '0') +
      h4.toString(16).padStart(8, '0')
    ).toLowerCase();
    const variantNibble = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variantNibble}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

/**
 * Mantida apenas por compatibilidade de assinatura; jamais persiste ID global em variável ou localStorage.
 */
export const setActiveUserId = (_uid: string | null) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('alfajuros_active_user_id');
    }
  } catch {}
};

/**
 * Obtém o ID do usuário EXCLUSIVAMENTE da sessão autenticada confiável do Supabase Auth.
 * Nunca reutiliza variáveis globais nem valores antigos em localStorage.
 */
export const getAuthUserId = async (): Promise<string | null> => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user?.id && isValidTenantUserId(session.user.id)) {
      return session.user.id.trim();
    }
    const { data: { user } } = await supabase.auth.getUser();
    if (user?.id && isValidTenantUserId(user.id)) {
      return user.id.trim();
    }
  } catch {}
  return null;
};

/**
 * Resolve o ID autenticado na sessão e bloqueia qualquer operação caso haja divergência
 * entre o ID esperado pela chamada e a sessão autenticada real.
 */
export const resolveVerifiedAuthUserId = async (expectedUserId?: string | null): Promise<string | null> => {
  const sessionUid = await getAuthUserId();
  if (!sessionUid) {
    return null;
  }
  if (expectedUserId !== undefined && expectedUserId !== null && expectedUserId !== '') {
    if (!isValidTenantUserId(expectedUserId) || expectedUserId.trim() !== sessionUid) {
      console.warn(
        `[TENANT-GUARD] Bloqueada operação com userId divergente da sessão autenticada (esperado=${expectedUserId}, sessao=${sessionUid}).`
      );
      return null;
    }
  }
  return sessionUid;
};

export const fetchCloudData = async (currentUserId?: string) => {
  if (!checkIsSupabaseConfigured()) return null;

  try {
    const authUserId = await resolveVerifiedAuthUserId(currentUserId);
    if (!authUserId) {
      console.warn('[SUPABASE-SYNC] Sessão ausente ou divergente. Leitura remota bloqueada.');
      return null;
    }

    const clientsQ = supabase
      .from('clients')
      .select('*')
      .eq('user_id', authUserId)
      .order('created_at', { ascending: false });
    const loansQ = supabase
      .from('loans')
      .select('*')
      .eq('user_id', authUserId)
      .order('created_at', { ascending: false });
    const instQ = supabase
      .from('loan_installments')
      .select('*')
      .eq('user_id', authUserId);
    const cashQ = supabase
      .from('cash_transactions')
      .select('*')
      .eq('user_id', authUserId)
      .order('date', { ascending: false });
    const collQ = supabase
      .from('collections')
      .select('*')
      .eq('user_id', authUserId)
      .order('created_at', { ascending: false });
    const auditQ = supabase
      .from('audit_logs')
      .select('*')
      .eq('user_id', authUserId)
      .order('created_at', { ascending: false });
    const settingsQ = supabase
      .from('settings')
      .select('*')
      .eq('user_id', authUserId);
    const briqueProdQ = supabase
      .from('brique_products')
      .select('*')
      .eq('user_id', authUserId);
    const briqueSalesQ = supabase
      .from('brique_sales')
      .select('*')
      .eq('user_id', authUserId);

    const [
      { data: initialClients, error: initialClientsErr },
      { data: initialLoans, error: initialLoansErr },
      { data: remoteInstallments },
      { data: initialCash, error: initialCashErr },
      { data: remoteCollections, error: collErr },
      { data: remoteAudit, error: auditErr },
      { data: remoteSettingsRows },
      { data: remoteBriqueProducts, error: briqueProductsErr },
      { data: remoteBriqueSales, error: briqueSalesErr },
    ] = await Promise.all([
      clientsQ,
      loansQ,
      instQ,
      cashQ,
      collQ,
      auditQ,
      settingsQ,
      briqueProdQ,
      briqueSalesQ,
    ]);

    const isMissingColumnErr = (err: any) =>
      Boolean(
        err &&
          (err.code === '42703' ||
            err.code === 'PGRST204' ||
            /column .* does not exist|Could not find the .* column/i.test(String(err.message || '')))
      );

    let remoteClients = initialClients;
    let clientsErr = initialClientsErr;
    if (isMissingColumnErr(clientsErr)) {
      const retry = await supabase.from('clients').select('*').eq('user_id', authUserId);
      remoteClients = retry.data;
      clientsErr = retry.error;
    }

    let remoteLoans = initialLoans;
    let loansErr = initialLoansErr;
    if (isMissingColumnErr(loansErr)) {
      const retry = await supabase.from('loans').select('*').eq('user_id', authUserId);
      remoteLoans = retry.data;
      loansErr = retry.error;
    }

    let remoteCash = initialCash;
    let cashErr = initialCashErr;
    if (isMissingColumnErr(cashErr)) {
      const retry = await supabase.from('cash_transactions').select('*').eq('user_id', authUserId);
      remoteCash = retry.data;
      cashErr = retry.error;
    }

    if (clientsErr && loansErr) {
      console.warn(
        '[SUPABASE-SYNC] Erro de rede ou permissão ao buscar tabelas principais:',
        clientsErr.message,
        loansErr.message
      );
      return null;
    }

    // Defesa em profundidade: mesmo que RLS no banco esteja desatualizado,
    // descarta imediatamente qualquer linha sem user_id, pertencente a outra conta ou marcada com soft delete!
    const excludeDeleted = <T extends Record<string, any>>(rows: T[]): T[] =>
      rows.filter((r) => !r?.deleted_at);

    const ownedClients = excludeDeleted(
      filterRecordsForOwner(remoteClients as any[], authUserId, { requireExplicitOwner: true })
    );
    const ownedLoans = excludeDeleted(
      filterRecordsForOwner(remoteLoans as any[], authUserId, { requireExplicitOwner: true })
    );
    const ownedInstallments = excludeDeleted(
      filterRecordsForOwner(remoteInstallments as any[], authUserId, { requireExplicitOwner: true })
    );
    const ownedCash = excludeDeleted(
      filterRecordsForOwner(remoteCash as any[], authUserId, { requireExplicitOwner: true })
    );
    const ownedCollections = excludeDeleted(
      filterRecordsForOwner(remoteCollections as any[], authUserId, { requireExplicitOwner: true })
    );
    const ownedAudit = filterRecordsForOwner(remoteAudit as any[], authUserId, { requireExplicitOwner: true });
    const ownedSettingsRows = filterRecordsForOwner(
      Array.isArray(remoteSettingsRows) ? remoteSettingsRows : remoteSettingsRows ? [remoteSettingsRows] : [],
      authUserId,
      { requireExplicitOwner: true }
    );
    const ownedBriqueProducts = filterRecordsForOwner(remoteBriqueProducts as any[], authUserId, { requireExplicitOwner: true });
    const ownedBriqueSales = filterRecordsForOwner(remoteBriqueSales as any[], authUserId, { requireExplicitOwner: true });

    // Configuração estritamente da conta autenticada (jamais usa 'fortecred_config' global!)
    const remoteSettings: any =
      ownedSettingsRows.find((s: any) => s.id === `settings_${authUserId}` && s.user_id === authUserId) ||
      ownedSettingsRows.find((s: any) => s.user_id === authUserId) ||
      null;

    let loansMap: Loan[] | undefined = undefined;
    if (!loansErr && remoteLoans !== null) {
      loansMap = ownedLoans.map((l: any) => {
        const rawInsts = ownedInstallments.filter((i: any) => i.loan_id === l.id && i.user_id === authUserId);

        const hasReneg = rawInsts.some((i: any) => i.id && String(i.id).includes('inst_reneg_'));
        let filteredInsts = rawInsts;
        if (hasReneg) {
          filteredInsts = rawInsts.filter((i: any) => i.status === 'PAGA' || String(i.id).includes('inst_reneg_'));
        }

        const seenNumbers = new Map<number, any>();
        const sanitizedInsts: any[] = [];

        for (const inst of filteredInsts) {
          if (inst.status === 'PAGA') {
            sanitizedInsts.push(inst);
          } else {
            const existing = seenNumbers.get(inst.number);
            if (!existing) {
              seenNumbers.set(inst.number, inst);
            } else if (!String(existing.id).includes('inst_reneg_') && String(inst.id).includes('inst_reneg_')) {
              seenNumbers.set(inst.number, inst);
            }
          }
        }
        for (const inst of seenNumbers.values()) {
          sanitizedInsts.push(inst);
        }

        const insts = sanitizedInsts
          .sort((a: any, b: any) => a.number - b.number)
          .map((i: any) => ({
            ...i,
            user_id: authUserId,
            amount: Number(i.amount || 0),
            paid_amount: Number(i.paid_amount || 0),
            fine_paid_amount: Number(i.fine_paid_amount || 0),
            fine_paid_days: Number(i.fine_paid_days || 0),
            fine_waived_days: Number(i.fine_waived_days || 0),
            fine_waived_amount: Number(i.fine_waived_amount || 0),
            fine_waived_at: i.fine_waived_at || undefined,
            interest_paid_amount: Number(i.interest_paid_amount || 0),
            last_fine_paid_date: i.last_fine_paid_date || undefined,
          }));

        const isLoss =
          l.status === 'PERDA' ||
          (l.status === 'CANCELADO' &&
            (l.loss_reason || l.loss_date || (l.observations && String(l.observations).includes('PERDA'))));

        const isRenegotiated =
          !isLoss &&
          (l.status === 'RENEGOCIADO' ||
            (l.status === 'CANCELADO' &&
              (l.renegotiated_to_loan_id || (l.observations && String(l.observations).includes('[RENEGOCIADO]')))));

        const activeInsts = insts.filter((i: any) => i.status !== 'CANCELADA');
        const calculatedMonths = activeInsts.length > 0 ? activeInsts.length : Number(l.months || 1);
        const calculatedMonthlyPayment =
          activeInsts.length > 0
            ? Number(activeInsts[activeInsts.length - 1].amount || activeInsts[0].amount || 0)
            : Number(l.monthly_payment || 0);

        const { cleanObservations, meta: agreementMeta } = decodeLoanObservationsMeta(l.observations);
        const isAgreementLoan = Boolean(
          l.is_agreement ||
            agreementMeta !== null ||
            (typeof l.contract_number === 'string' && l.contract_number.startsWith('ACD-'))
        );

        return {
          ...l,
          user_id: authUserId,
          observations: cleanObservations,
          is_agreement: isAgreementLoan || undefined,
          original_loan_id: l.original_loan_id || agreementMeta?.orig || undefined,
          original_contract_number: l.original_contract_number || agreementMeta?.orig_ctr || undefined,
          capital_in_circulation:
            l.capital_in_circulation !== undefined && l.capital_in_circulation !== null
              ? Number(l.capital_in_circulation)
              : agreementMeta?.cap !== undefined
                ? Number(agreementMeta.cap)
                : undefined,
          agreement_date: l.agreement_date || agreementMeta?.dt || undefined,
          agreement_total_amount:
            l.agreement_total_amount !== undefined && l.agreement_total_amount !== null
              ? Number(l.agreement_total_amount)
              : agreementMeta?.tot !== undefined
                ? Number(agreementMeta.tot)
                : undefined,
          agreement_down_payment:
            l.agreement_down_payment !== undefined && l.agreement_down_payment !== null
              ? Number(l.agreement_down_payment)
              : agreementMeta?.down !== undefined
                ? Number(agreementMeta.down)
                : undefined,
          agreement_installments_count:
            l.agreement_installments_count !== undefined && l.agreement_installments_count !== null
              ? Number(l.agreement_installments_count)
              : agreementMeta?.cnt !== undefined
                ? Number(agreementMeta.cnt)
                : undefined,
          requested_amount: Number(l.requested_amount || 0),
          released_amount: Number(l.released_amount || 0),
          total_payable: Number(l.total_payable || 0),
          status: isLoss ? 'PERDA' : isRenegotiated ? 'RENEGOCIADO' : l.status,
          months: calculatedMonths,
          monthly_payment: calculatedMonthlyPayment,
          installments: insts,
        };
      });
    }

    let parsedCash: CashTransaction[] | undefined = undefined;
    if (!cashErr && remoteCash !== null) {
      parsedCash = ownedCash.map((c: any) => ({
        id: c.id,
        user_id: authUserId,
        type: c.type,
        category: c.category,
        amount: Number(c.amount),
        description: c.description,
        date: c.date || c.created_at || new Date().toISOString(),
        operator_email: c.operator_email,
        origin: c.origin,
        loan_id: c.loan_id || undefined,
        client_name: c.client_name,
        payment_method: c.payment_method,
      }));
    }

    let companySettings: CompanySettings | null = null;
    let overdueSettings: OverdueSettings | null = null;

    if (remoteSettings) {
      const cachedComp = readTenantObjectCache<CompanySettings | null>('company_settings', authUserId, null);
      const cachedOverdue = readTenantObjectCache<OverdueSettings | null>('overdue_settings', authUserId, null);

      overdueSettings = {
        daily_fine: Number(remoteSettings.daily_fine ?? 10),
        monthly_interest: Number(remoteSettings.monthly_interest ?? 35),
        days_per_month: Number(remoteSettings.days_per_month ?? 30),
        apply_daily_fine: Boolean(remoteSettings.apply_daily_fine ?? true),
        apply_monthly_interest: Boolean(remoteSettings.apply_monthly_interest ?? true),
        grace_period_days:
          remoteSettings.grace_period_days !== undefined && remoteSettings.grace_period_days !== null
            ? Number(remoteSettings.grace_period_days)
            : cachedOverdue?.grace_period_days,
        interest_calculation_base:
          remoteSettings.interest_calculation_base === 'UPDATED' ||
          remoteSettings.interest_calculation_base === 'ORIGINAL'
            ? remoteSettings.interest_calculation_base
            : cachedOverdue?.interest_calculation_base || 'ORIGINAL',
      };

      const parsedTemplates =
        remoteSettings.whatsapp_templates && typeof remoteSettings.whatsapp_templates === 'object'
          ? remoteSettings.whatsapp_templates
          : typeof remoteSettings.whatsapp_templates === 'string'
            ? (() => {
                try {
                  return JSON.parse(remoteSettings.whatsapp_templates);
                } catch {
                  return undefined;
                }
              })()
            : cachedComp?.whatsapp_templates;

      companySettings = {
        company_name: remoteSettings.company_name || 'AlfaJuros Gestão de Empréstimos',
        cnpj: remoteSettings.cnpj || '00.000.000/0001-90',
        address: remoteSettings.address || '',
        phone: remoteSettings.phone || '',
        whatsapp: remoteSettings.whatsapp || '',
        email: remoteSettings.email || '',
        pix_key: remoteSettings.pix_key ?? cachedComp?.pix_key ?? parsedTemplates?.pix_key ?? undefined,
        whatsapp_templates: parsedTemplates,
        overdue: overdueSettings,
      };
    }

    let parsedClients: ClientProfile[] | undefined = undefined;
    if (!clientsErr && remoteClients !== null) {
      parsedClients = ownedClients.map((c: any) => ({
        ...c,
        user_id: authUserId,
        cpf: c.cpf && String(c.cpf).startsWith('S-CPF-') ? '' : (c.cpf || ''),
        phone: c.phone || '',
        monthly_income: Number(c.monthly_income || 0),
        credit_limit: Number(c.credit_limit || 10000),
        internal_score: Number(c.internal_score || 750),
        risk_class: c.risk_class || 'BAIXO_RISCO',
        status: c.status || 'ATIVO',
        references: c.references || [],
        documents: c.documents || [],
      }));
    }

    let parsedBriqueProducts: BriqueProduct[] | undefined = undefined;
    if (!briqueProductsErr && remoteBriqueProducts !== null) {
      parsedBriqueProducts = ownedBriqueProducts
        .map((p: any) => ({
          id: String(p.id),
          user_id: authUserId,
          code: String(p.code || `BRQ-${String(p.id).slice(-4)}`),
          name: String(p.name || ''),
          category: p.category || 'OUTROS',
          quantity: Number(p.quantity ?? p.stock_quantity ?? 1),
          stock_quantity: Number(p.stock_quantity ?? 1),
          sold_quantity: Number(p.sold_quantity || 0),
          purchase_date: p.purchase_date || p.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
          unit_purchase_price: Number(p.unit_purchase_price ?? p.purchase_price ?? 0),
          freight_cost: Number(p.freight_cost || 0),
          other_expenses: Number(p.other_expenses || 0),
          total_cost: Number(p.total_cost ?? (p.purchase_price ? p.purchase_price * (p.quantity ?? p.stock_quantity ?? 1) : 0)),
          unit_real_cost: Number(p.unit_real_cost ?? p.unit_purchase_price ?? p.purchase_price ?? 0),
          target_unit_sale_price: Number(p.target_unit_sale_price ?? p.sale_price ?? 0),
          expected_profit: Number(p.expected_profit ?? 0),
          profit_margin_percent: Number(p.profit_margin_percent ?? 0),
          supplier: p.supplier || undefined,
          notes: p.notes || p.description || undefined,
          image_url: p.image_url || undefined,
          status: p.status || 'EM_ESTOQUE',
          created_at: p.created_at || new Date().toISOString(),
          updated_at: p.updated_at || undefined,
        }))
        .sort((a: any, b: any) => (b.created_at || b.purchase_date || '').localeCompare(a.created_at || a.purchase_date || ''));
    }

    let parsedBriqueSales: BriqueSale[] | undefined = undefined;
    if (!briqueSalesErr && remoteBriqueSales !== null) {
      parsedBriqueSales = ownedBriqueSales
        .map((s: any) => {
          const { cleanNotes, meta: brqMeta } = decodeBriqueNotesMeta(s.notes);
          const nativeInsts = Array.isArray(s.installments)
            ? s.installments
            : typeof s.installments === 'string'
              ? (() => {
                  try {
                    const arr = JSON.parse(s.installments);
                    return Array.isArray(arr) ? arr : [];
                  } catch {
                    return [];
                  }
                })()
              : [];
          const parsedInsts =
            nativeInsts.length > 0
              ? nativeInsts
              : Array.isArray(brqMeta?.inst)
                ? brqMeta!.inst
                : [];
          const qtySold = Number(s.quantity_sold ?? s.quantity ?? brqMeta?.qs ?? 1);
          const unitPrice = Number(s.unit_sale_price ?? brqMeta?.usp ?? s.sale_price ?? 0);
          return {
            id: String(s.id),
            user_id: authUserId,
            product_id: String(s.product_id),
            product_name: String(s.product_name || brqMeta?.pn || 'Produto Brique'),
            product_code: String(s.product_code ?? brqMeta?.pc ?? ''),
            quantity_sold: qtySold,
            sale_date: s.sale_date || s.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
            unit_sale_price: unitPrice,
            discount: Number(s.discount ?? brqMeta?.dsc ?? 0),
            seller_freight: Number(s.seller_freight ?? brqMeta?.sf ?? 0),
            other_sale_expenses: Number(s.other_sale_expenses ?? brqMeta?.ose ?? 0),
            payment_method: s.payment_method || 'PIX',
            payment_type: s.payment_type || brqMeta?.pt || (parsedInsts.length > 0 ? 'PARCELADO' : 'A_VISTA'),
            down_payment: Number(s.down_payment ?? s.entry_amount ?? brqMeta?.dp ?? 0),
            down_payment_method: s.down_payment_method ?? brqMeta?.dpm ?? undefined,
            installments_count: Number(s.installments_count || brqMeta?.ic || parsedInsts.length || 1),
            interest_rate: Number(s.interest_rate ?? brqMeta?.ir ?? 0),
            periodicity: (s.periodicity || brqMeta?.per || 'MENSAL') as any,
            client_id: s.client_id || undefined,
            client_name: String(s.client_name || brqMeta?.cn || 'Cliente'),
            client_phone: s.client_phone ?? brqMeta?.cp ?? undefined,
            installments: parsedInsts,
            notes: cleanNotes,
            total_revenue: Number(s.total_revenue ?? brqMeta?.tr ?? s.sale_price ?? unitPrice * qtySold),
            proportional_cost: Number(s.proportional_cost ?? brqMeta?.prc ?? 0),
            gross_profit: Number(s.gross_profit ?? brqMeta?.gp ?? 0),
            net_profit: Number(s.net_profit ?? brqMeta?.np ?? 0),
            status: (s.status || brqMeta?.st || 'CONCLUIDA') as any,
            created_at: s.created_at || new Date().toISOString(),
          };
        })
        .sort((a: any, b: any) => (b.created_at || b.sale_date || '').localeCompare(a.created_at || a.sale_date || ''));
    }

    return {
      verifiedUserId: authUserId,
      clients: parsedClients,
      loans: loansMap,
      cashTransactions: parsedCash,
      collectionLogs: !collErr && remoteCollections !== null ? (ownedCollections as CollectionLog[]) : undefined,
      auditLogs: !auditErr && remoteAudit !== null ? (ownedAudit as AuditLog[]) : undefined,
      briqueProducts: parsedBriqueProducts,
      briqueSales: parsedBriqueSales,
      companySettings,
      overdueSettings,
    };
  } catch (err) {
    console.warn('Erro ao carregar dados do Supabase:', err);
    return null;
  }
};

export const subscribeToCloudChanges = (onChange: () => void, currentUserId?: string) => {
  if (!checkIsSupabaseConfigured() || !isValidTenantUserId(currentUserId)) return () => {};
  const tenantFilter = `user_id=eq.${currentUserId.trim()}`;

  let isDisposed = false;
  let retryTimeout: any = null;
  let currentChannel: ReturnType<typeof supabase.channel> | null = null;

  const connectChannel = () => {
    if (isDisposed) return;
    try {
      const channelName = `fortecred-cloud-changes-${currentUserId.trim()}-${Date.now()}`;
      const channel = supabase
        .channel(channelName)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'clients', filter: tenantFilter }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'loans', filter: tenantFilter }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'loan_installments', filter: tenantFilter }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payments', filter: tenantFilter }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cash_transactions', filter: tenantFilter }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'collections', filter: tenantFilter }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'settings', filter: tenantFilter }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'brique_products', filter: tenantFilter }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'brique_sales', filter: tenantFilter }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'audit_logs', filter: tenantFilter }, onChange)
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            console.log('[SUPABASE-REALTIME] Sincronização instantânea ativa para o tenant autenticado');
          } else if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && !isDisposed) {
            if (retryTimeout) clearTimeout(retryTimeout);
            retryTimeout = setTimeout(() => {
              if (!isDisposed) {
                if (currentChannel) {
                  try {
                    supabase.removeChannel(currentChannel);
                  } catch {}
                }
                connectChannel();
                onChange();
              }
            }, 2500);
          }
        });

      currentChannel = channel;
    } catch (err) {
      console.warn('Erro ao assinar mudanças em tempo real:', err);
    }
  };

  connectChannel();

  return () => {
    isDisposed = true;
    if (retryTimeout) clearTimeout(retryTimeout);
    if (currentChannel) {
      try {
        supabase.removeChannel(currentChannel);
      } catch {}
    }
  };
};

export const syncClientToCloud = async (
  client: ClientProfile,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente do proprietário.' };
    }
    if ((client as any)?.user_id && (client as any).user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: cliente pertence a outra conta.' };
    }

    const { data: existingClientRow } = await supabase
      .from('clients')
      .select('id, user_id')
      .eq('id', client.id)
      .maybeSingle();
    if (existingClientRow && existingClientRow.user_id && existingClientRow.user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: não é permitido alterar cliente de outra conta.' };
    }

    const rawCpf = client.cpf?.trim();
    const cleanId = String(client.id || '').replace(/[^a-zA-Z0-9]/g, '');
    const fallbackCpf = `S-CPF-${cleanId.slice(-6) || 'CL'}-${Math.floor(1000 + Math.random() * 9000)}`;
    const initialCpf = rawCpf && rawCpf.length > 0 && rawCpf !== '00000000000' ? rawCpf : fallbackCpf;

    const cleanClient: any = {
      id: client.id,
      cpf: initialCpf,
      name: client.name?.trim() || 'Cliente sem nome',
      phone: client.phone?.trim() || '0000000000',
      email: client.email?.trim() || null,
      monthly_income: Number(client.monthly_income || 0),
      credit_limit: Number(client.credit_limit || 10000),
      internal_score: Number(client.internal_score || 750),
      risk_class: client.risk_class || 'BAIXO_RISCO',
      status: client.status || 'ATIVO',
      observations: client.observations || null,
      notes: client.observations || null,
      created_at: client.created_at || new Date().toISOString().split('T')[0],
      updated_at: new Date().toISOString(),
      user_id: authUserId,
    };

    if (client.rg) cleanClient.rg = client.rg;
    if (client.birth_date) cleanClient.birth_date = client.birth_date;
    if (client.gender) cleanClient.gender = client.gender;
    if (client.marital_status) cleanClient.marital_status = client.marital_status;
    if (client.profession) cleanClient.profession = client.profession;
    if (client.mother_name) cleanClient.mother_name = client.mother_name;
    if (client.father_name) cleanClient.father_name = client.father_name;
    if (client.whatsapp) cleanClient.whatsapp = client.whatsapp;
    if (client.cep) cleanClient.cep = client.cep;
    if (client.street) cleanClient.street = client.street;
    if (client.number) cleanClient.number = client.number;
    if (client.complement) cleanClient.complement = client.complement;
    if (client.neighborhood) cleanClient.neighborhood = client.neighborhood;
    if (client.city) cleanClient.city = client.city;
    if (client.state) cleanClient.state = client.state;
    if (client.bank) cleanClient.bank = client.bank;
    if (client.agency) cleanClient.agency = client.agency;
    if (client.account) cleanClient.account = client.account;
    if (client.pix_key) cleanClient.pix_key = client.pix_key;
    if (client.references) cleanClient.references = client.references;
    if (client.documents) cleanClient.documents = client.documents;

    let { error: fullErr } = await supabase.from('clients').upsert(cleanClient, { onConflict: 'id' });
    if (!fullErr) {
      return { success: true };
    }

    if (isMissingColumnError(fullErr)) {
      const coreClient: any = {
        id: client.id,
        cpf: initialCpf,
        name: client.name?.trim() || 'Cliente sem nome',
        phone: client.phone?.trim() || '0000000000',
        email: client.email?.trim() || null,
        monthly_income: Number(client.monthly_income || 0),
        credit_limit: Number(client.credit_limit || 10000),
        internal_score: Number(client.internal_score || 750),
        risk_class: client.risk_class || 'BAIXO_RISCO',
        status: client.status || 'ATIVO',
        user_id: authUserId,
      };
      const retryCore = await supabase.from('clients').upsert(coreClient, { onConflict: 'id' });
      if (!retryCore.error) {
        return { success: true };
      }
      if (isMissingColumnError(retryCore.error)) {
        const minimalClient: any = {
          id: client.id,
          cpf: initialCpf,
          name: client.name?.trim() || 'Cliente sem nome',
          phone: client.phone?.trim() || '0000000000',
          email: client.email?.trim() || null,
          user_id: authUserId,
        };
        const retryMinimal = await supabase.from('clients').upsert(minimalClient, { onConflict: 'id' });
        if (!retryMinimal.error) {
          return { success: true };
        }
        fullErr = retryMinimal.error;
      } else {
        fullErr = retryCore.error;
      }
    }

    if (fullErr.code === '23505' || fullErr.message?.includes('clients_cpf_key')) {
      const safeCpf = `S-CPF-${cleanId.slice(-6) || 'CL'}-${Date.now().toString(36).toUpperCase()}`;
      const { error: safeCpfErr } = await supabase
        .from('clients')
        .upsert({ ...cleanClient, cpf: safeCpf }, { onConflict: 'id' });
      if (!safeCpfErr) {
        return { success: true };
      }
      fullErr = safeCpfErr;
    }

    console.error('[SUPABASE-SYNC] Erro ao salvar cliente na nuvem:', fullErr?.message);
    return { success: false, error: fullErr?.message };
  } catch (err: any) {
    console.error('[SUPABASE-SYNC] Falha crítica no salvamento de cliente:', err);
    return { success: false, error: err?.message || 'Falha de comunicação com o banco' };
  }
};

export const deleteClientFromCloud = async (
  clientId: string,
  targetUserId?: string
): Promise<{ success: boolean; error?: string; softDeleted?: boolean }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }

    const { data: existingClient } = await supabase
      .from('clients')
      .select('id, user_id')
      .eq('id', clientId)
      .maybeSingle();
    if (!existingClient || existingClient.user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: cliente não encontrado nesta conta ou pertence a outra conta.' };
    }

    const { data: clientLoans } = await supabase
      .from('loans')
      .select('id, status')
      .eq('client_id', clientId)
      .eq('user_id', authUserId);

    if (clientLoans && clientLoans.length > 0) {
      const { error: updErr } = await supabase
        .from('clients')
        .update({
          status: 'INATIVO',
          updated_at: new Date().toISOString(),
          observations: `Cliente arquivado em ${new Date().toLocaleDateString('pt-BR')} com histórico financeiro preservado.`,
        })
        .eq('id', clientId)
        .eq('user_id', authUserId);

      if (updErr) return { success: false, error: updErr.message };
      return { success: true, softDeleted: true };
    }

    await supabase.from('collections').delete().eq('client_id', clientId).eq('user_id', authUserId);
    const { error } = await supabase.from('clients').delete().eq('id', clientId).eq('user_id', authUserId);
    if (error) return { success: false, error: error.message };
    return { success: true, softDeleted: false };
  } catch (err: any) {
    console.warn('Erro ao remover cliente da nuvem:', err);
    return { success: false, error: err?.message };
  }
};

export const syncSingleInstallmentToCloud = async (
  installment: Installment,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }
    if ((installment as any)?.user_id && (installment as any).user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: parcela pertence a outra conta.' };
    }

    const { data: existingInst } = await supabase
      .from('loan_installments')
      .select('id, user_id')
      .eq('id', installment.id)
      .maybeSingle();
    if (!existingInst || existingInst.user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: parcela não encontrada nesta conta ou pertence a outra conta.' };
    }

    const validStatus = ['EM_ABERTO', 'PAGA', 'PARCIAL', 'ATRASADA', 'CANCELADA'].includes(installment.status)
      ? installment.status
      : 'EM_ABERTO';

    const basePayload: any = {
      due_date: installment.due_date,
      amount: Number(installment.amount || 0),
      paid_amount: Number(installment.paid_amount || 0),
      fine_paid_amount: Number(installment.fine_paid_amount || 0),
      fine_paid_days: Number(installment.fine_paid_days || 0),
      interest_paid_amount: Number(installment.interest_paid_amount || 0),
      last_fine_paid_date: installment.last_fine_paid_date || null,
      status: validStatus,
      paid_at: installment.paid_at || null,
      updated_at: new Date().toISOString(),
    };

    const extendedPayload: any = {
      ...basePayload,
      fine_waived_days: Number(installment.fine_waived_days || 0),
      fine_waived_amount: Number(installment.fine_waived_amount || 0),
      fine_waived_at: installment.fine_waived_at || null,
    };

    let { error } = await supabase
      .from('loan_installments')
      .update(extendedPayload)
      .eq('id', installment.id)
      .eq('user_id', authUserId);

    if (error && (error.code === '42703' || error.code === 'PGRST204' || /fine_waived/i.test(error.message || ''))) {
      const fallbackRes = await supabase
        .from('loan_installments')
        .update(basePayload)
        .eq('id', installment.id)
        .eq('user_id', authUserId);
      error = fallbackRes.error;
    }

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
};

export const syncLoanToCloud = async (
  loan: Loan,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }
    if ((loan as any)?.user_id && (loan as any).user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: empréstimo pertence a outra conta.' };
    }

    const { data: existingLoanRow } = await supabase
      .from('loans')
      .select('id, user_id')
      .eq('id', loan.id)
      .maybeSingle();
    if (existingLoanRow && existingLoanRow.user_id && existingLoanRow.user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: não é permitido alterar empréstimo de outra conta.' };
    }

    const installments = loan.installments || [];

    if (loan.client_id) {
      try {
        const { data: existingClient } = await supabase
          .from('clients')
          .select('id, user_id')
          .eq('id', loan.client_id)
          .eq('user_id', authUserId)
          .maybeSingle();

        if (!existingClient) {
          const scopedClients = readTenantArrayCache<ClientProfile>('clients', authUserId);
          const localClientData = scopedClients.find((c) => c.id === loan.client_id);

          if (localClientData) {
            await syncClientToCloud(localClientData, authUserId);
          } else {
            const rawCpf = loan.client_cpf?.trim();
            const cleanId = String(loan.client_id || '').replace(/[^a-zA-Z0-9]/g, '');
            const safeCpf =
              rawCpf && rawCpf.length > 0 && rawCpf !== '00000000000'
                ? rawCpf
                : `S-CPF-${cleanId.slice(-6) || 'CL'}-${Math.floor(1000 + Math.random() * 9000)}`;

            const parentClientPayload = {
              id: loan.client_id,
              name: loan.client_name || 'Cliente',
              cpf: safeCpf,
              phone: loan.client_phone || '0000000000',
              email: loan.client_email || null,
              status: 'ATIVO',
              user_id: authUserId,
            };

            const { error: parentErr } = await supabase.from('clients').upsert(parentClientPayload, { onConflict: 'id' });
            if (parentErr && (parentErr.code === '23505' || parentErr.message?.includes('clients_cpf_key'))) {
              await supabase.from('clients').upsert(
                {
                  ...parentClientPayload,
                  cpf: `S-CPF-${cleanId.slice(-6)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
                },
                { onConflict: 'id' }
              );
            }
          }
        }
      } catch (clientEnsureErr) {
        console.warn('[SUPABASE-SYNC] Aviso ao assegurar cliente pai:', clientEnsureErr);
      }
    }

    const mapLoanStatusForDb = (st: string | undefined): string => {
      if (!st) return 'APROVADO';
      if (['APROVADO', 'QUITADO', 'EM_ANALISE', 'CANCELADO'].includes(st)) return st;
      if (['PERDA', 'RENEGOCIADO', 'REJEITADO', 'CANCELADA'].includes(st)) return 'CANCELADO';
      return 'APROVADO';
    };

    const cleanLoanData: any = {
      id: loan.id,
      client_id: loan.client_id,
      client_name: loan.client_name || 'Cliente',
      client_cpf: loan.client_cpf && loan.client_cpf.trim() ? loan.client_cpf.trim() : '00000000000',
      client_email: loan.client_email || null,
      client_phone: loan.client_phone || null,
      contract_number: loan.contract_number,
      requested_amount: Number(loan.requested_amount || loan.released_amount || 0),
      released_amount: Number(loan.released_amount || loan.requested_amount || 0),
      amount: Number(loan.released_amount || loan.requested_amount || 0),
      interest_rate: Number(loan.interest_rate || 0),
      months: Number(loan.months || loan.installments?.length || 1),
      periodicity: loan.periodicity || 'MENSAL',
      interest_type: loan.interest_type || 'PRICE',
      total_payable: Number(loan.total_payable || 0),
      total_amount: Number(loan.total_payable || 0),
      monthly_payment: Number(loan.monthly_payment || 0),
      status: mapLoanStatusForDb(loan.status),
      purpose: loan.purpose || 'Empréstimo Pessoal',
      operator_email: loan.operator_email || 'operador@alfajuros.com.br',
      overdue_daily_fine: Number(loan.overdue_daily_fine || 10),
      overdue_monthly_interest: Number(loan.overdue_monthly_interest || 35),
      created_at: loan.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
      user_id: authUserId,
    };

    const encodedObservations = encodeLoanObservationsWithMeta(loan);

    const observationsLoanData: any = {
      ...cleanLoanData,
      observations: encodedObservations,
    };

    const fullLoanData: any = loan.is_agreement
      ? {
          ...observationsLoanData,
          is_agreement: true,
          original_loan_id: loan.original_loan_id || null,
          original_contract_number: loan.original_contract_number || null,
          capital_in_circulation:
            loan.capital_in_circulation !== undefined ? Number(loan.capital_in_circulation) : null,
          agreement_date: loan.agreement_date || null,
          agreement_total_amount:
            loan.agreement_total_amount !== undefined ? Number(loan.agreement_total_amount) : null,
          agreement_down_payment:
            loan.agreement_down_payment !== undefined ? Number(loan.agreement_down_payment) : null,
          agreement_installments_count:
            loan.agreement_installments_count !== undefined ? Number(loan.agreement_installments_count) : null,
        }
      : observationsLoanData;

    const { error: loanErr } = await supabase.from('loans').upsert(fullLoanData, { onConflict: 'id' });
    if (loanErr) {
      const obsFallback = loan.is_agreement
        ? await supabase.from('loans').upsert(observationsLoanData, { onConflict: 'id' })
        : { error: loanErr };
      if (obsFallback.error) {
        const fallbackLoan = await supabase.from('loans').upsert(cleanLoanData, { onConflict: 'id' });
        if (fallbackLoan.error) {
          console.error('[SUPABASE-SYNC] Erro no upsert do empréstimo na nuvem:', fallbackLoan.error.message);
          return { success: false, error: fallbackLoan.error.message };
        }
      }
    }

    if (installments && installments.length > 0) {
      try {
        const { data: existingDbInsts } = await supabase
          .from('loan_installments')
          .select('id')
          .eq('loan_id', loan.id)
          .eq('user_id', authUserId);

        if (existingDbInsts && existingDbInsts.length > 0) {
          const validIds = new Set(installments.map((i) => i.id));
          const obsoleteIds = existingDbInsts
            .map((i: any) => i.id)
            .filter((id: any) => id && !validIds.has(id));

          if (obsoleteIds.length > 0) {
            await supabase
              .from('loan_installments')
              .delete()
              .in('id', obsoleteIds)
              .eq('user_id', authUserId);
          }
        }
      } catch (delErr) {
        console.warn('Aviso ao remover parcelas obsoletas na nuvem:', delErr);
      }

      const mapInstallmentStatus = (st: string): string => {
        if (['EM_ABERTO', 'PAGA', 'PARCIAL', 'ATRASADA', 'CANCELADA'].includes(st)) return st;
        return 'EM_ABERTO';
      };

      const instDataWithWaiver = installments.map((inst) => ({
        id: inst.id,
        loan_id: loan.id,
        client_id: loan.client_id,
        installment_number: Number(inst.number || 1),
        number: Number(inst.number || 1),
        due_date: inst.due_date,
        amount: Number(inst.amount || 0),
        paid_amount: Number(inst.paid_amount || 0),
        status: mapInstallmentStatus(inst.status),
        paid_at: inst.paid_at || null,
        fine_paid_amount: Number(inst.fine_paid_amount || 0),
        interest_paid_amount: Number(inst.interest_paid_amount || 0),
        last_fine_paid_date: inst.last_fine_paid_date || null,
        fine_paid_days: Number(inst.fine_paid_days || 0),
        fine_waived_days: Number(inst.fine_waived_days || 0),
        fine_waived_amount: Number(inst.fine_waived_amount || 0),
        fine_waived_at: inst.fine_waived_at || null,
        updated_at: new Date().toISOString(),
        user_id: authUserId,
      }));

      let { error: instErr1 } = await supabase.from('loan_installments').upsert(instDataWithWaiver, { onConflict: 'id' });
      if (instErr1 && (instErr1.code === '42703' || instErr1.code === 'PGRST204' || /fine_waived/i.test(instErr1.message || ''))) {
        const instDataLegacyFine = instDataWithWaiver.map(({ fine_waived_days, fine_waived_amount, fine_waived_at, ...rest }) => rest);
        const retryRes = await supabase.from('loan_installments').upsert(instDataLegacyFine, { onConflict: 'id' });
        instErr1 = retryRes.error;
      }

      if (instErr1) {
        const basicFallback = installments.map((inst) => ({
          id: inst.id,
          loan_id: loan.id,
          number: Number(inst.number || 1),
          due_date: inst.due_date,
          amount: Number(inst.amount || 0),
          paid_amount: Number(inst.paid_amount || 0),
          status: mapInstallmentStatus(inst.status),
          paid_at: inst.paid_at || null,
          user_id: authUserId,
        }));
        const { error: instErr2 } = await supabase.from('loan_installments').upsert(basicFallback, { onConflict: 'id' });
        if (instErr2) {
          console.error('[SUPABASE-SYNC] Erro ao salvar parcelas na nuvem:', instErr2.message);
          return { success: false, error: instErr2.message };
        }
      }
    }

    return { success: true };
  } catch (err: any) {
    console.error('[SUPABASE-SYNC] Erro ao salvar empréstimo na nuvem:', err);
    return { success: false, error: err?.message || 'Falha ao salvar empréstimo' };
  }
};

export const isCashTransactionLinkedToLoan = (
  tx: CashTransaction,
  loan: Pick<Loan, 'id' | 'contract_number' | 'client_name'>,
  paymentIds: string[] = []
): boolean => {
  if (!tx || !loan) return false;
  if (tx.loan_id && String(tx.loan_id) === String(loan.id)) {
    return true;
  }

  if (paymentIds.length > 0) {
    const txIdStr = String(tx.id || '');
    for (const pid of paymentIds) {
      if (!pid) continue;
      const rawCashId = `tx_${pid}`;
      if (txIdStr === rawCashId || txIdStr === ensureUuid(rawCashId)) {
        return true;
      }
    }
  }

  if (!tx.loan_id && (!tx.origin || tx.origin === 'EMPRESTIMO')) {
    const contractNum = String(loan.contract_number || '').trim();
    const desc = String(tx.description || '');
    if (contractNum && desc) {
      const escapedContract = contractNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const contractRegex = new RegExp(`Contrato #${escapedContract}(?![0-9A-Za-z_-])`);
      if (contractRegex.test(desc)) {
        const txClient = String(tx.client_name || '').trim().toLowerCase();
        const loanClient = String(loan.client_name || '').trim().toLowerCase();
        if (!txClient || !loanClient || txClient === loanClient) {
          return true;
        }
      }
    }
  }

  return false;
};

export const deleteLoanFromCloud = async (
  loanId: string,
  targetUserId?: string,
  options?: {
    reason?: string;
    operatorEmail?: string;
    loanSnapshot?: Pick<Loan, 'id' | 'contract_number' | 'client_name' | 'is_agreement' | 'original_loan_id'>;
  }
): Promise<{
  success: boolean;
  error?: string;
  softDeleted?: boolean;
  auditRecordedByRpc?: boolean;
  deletedCashTransactionIds?: string[];
  deletedPaymentIds?: string[];
}> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }

    const { data: existingLoan, error: fetchErr } = await supabase
      .from('loans')
      .select('*')
      .eq('id', loanId)
      .maybeSingle();
    if (fetchErr) {
      return { success: false, error: fetchErr.message || 'Erro ao validar empréstimo no banco.' };
    }
    if (!existingLoan || existingLoan.user_id !== authUserId) {
      return {
        success: false,
        error: 'Acesso negado: empréstimo não encontrado nesta conta ou pertence a outra conta.',
      };
    }
    if (existingLoan.deleted_at) {
      return { success: false, error: 'Este empréstimo já foi excluído anteriormente.' };
    }

    const cleanReason = options?.reason?.trim() || null;

    // 1. Caminho prioritário: RPC transacional atômica no PostgreSQL (soft delete + caixa + parcelas + pagamentos + notificações + auditoria)
    const { data: rpcData, error: rpcErr } = await supabase.rpc('delete_loan_safely', {
      p_loan_id: loanId,
      p_reason: cleanReason,
      p_operator_email: options?.operatorEmail || null,
    });

    if (!rpcErr && rpcData) {
      if ((rpcData as any).success === false) {
        return {
          success: false,
          error: (rpcData as any).error || 'Falha ao executar exclusão atômica do empréstimo.',
        };
      }
      return {
        success: true,
        softDeleted: Boolean((rpcData as any).soft_deleted ?? true),
        auditRecordedByRpc: true,
        deletedCashTransactionIds: Array.isArray((rpcData as any).cash_transaction_ids)
          ? (rpcData as any).cash_transaction_ids.map(String)
          : [],
      };
    }

    if (rpcErr) {
      const msg = String(rpcErr.message || '');
      const isMissingRpc =
        rpcErr.code === 'PGRST202' ||
        rpcErr.code === '42883' ||
        /Could not find the function|function .* does not exist|not mocked|not found/i.test(msg);
      if (!isMissingRpc) {
        return {
          success: false,
          error: msg || 'Erro na transação atômica de exclusão de empréstimo.',
        };
      }
    }

    // 2. Fallback transacional com rollback automático (quando a RPC ainda não existe no banco/sandbox)
    const undoActions: Array<() => Promise<void>> = [];
    const rollbackAll = async () => {
      for (let i = undoActions.length - 1; i >= 0; i--) {
        try {
          await undoActions[i]();
        } catch (undoErr) {
          console.warn('[ROLLBACK] Falha parcial ao restaurar tabela:', undoErr);
        }
      }
    };

    const nowIso = new Date().toISOString();
    const loanMeta: Pick<Loan, 'id' | 'contract_number' | 'client_name'> = {
      id: loanId,
      contract_number: existingLoan.contract_number || options?.loanSnapshot?.contract_number || '',
      client_name: existingLoan.client_name || options?.loanSnapshot?.client_name || '',
    };

    const { data: rawPayments, error: payReadErr } = await supabase
      .from('payments')
      .select('*')
      .eq('loan_id', loanId)
      .eq('user_id', authUserId);
    if (payReadErr) {
      return { success: false, error: payReadErr.message || 'Erro ao consultar pagamentos do contrato.' };
    }
    const loanPayments = ((rawPayments as any[]) || []).filter((p) => !p?.deleted_at);
    const paymentIds = loanPayments.map((p) => String(p.id)).filter(Boolean);

    const { data: rawInstallments, error: instReadErr } = await supabase
      .from('loan_installments')
      .select('*')
      .eq('loan_id', loanId)
      .eq('user_id', authUserId);
    if (instReadErr) {
      return { success: false, error: instReadErr.message || 'Erro ao consultar parcelas do contrato.' };
    }
    const loanInstallments = ((rawInstallments as any[]) || []).filter((i) => !i?.deleted_at);
    const instIds = new Set(loanInstallments.map((i) => String(i.id)).filter(Boolean));

    const { data: rawCollections, error: collReadErr } = await supabase
      .from('collections')
      .select('*')
      .eq('loan_id', loanId)
      .eq('user_id', authUserId);
    if (collReadErr) {
      return { success: false, error: collReadErr.message || 'Erro ao consultar cobranças do contrato.' };
    }
    const loanCollections = ((rawCollections as any[]) || []).filter((c) => !c?.deleted_at);

    const { data: rawCashRows, error: cashReadErr } = await supabase
      .from('cash_transactions')
      .select('*')
      .eq('user_id', authUserId);
    if (cashReadErr) {
      return { success: false, error: cashReadErr.message || 'Erro ao consultar caixa do contrato.' };
    }
    const linkedCashRows = ((rawCashRows as any[]) || []).filter(
      (c) => !c?.deleted_at && isCashTransactionLinkedToLoan(c as CashTransaction, loanMeta, paymentIds)
    );
    const deletedCashTransactionIds = linkedCashRows.map((c) => String(c.id));

    let softDeletedUsed = true;

    const removeOrSoftDeleteRows = async (
      table: string,
      rows: any[],
      extraUpdateFields?: Record<string, any>
    ): Promise<{ error?: string }> => {
      if (!rows || rows.length === 0) return {};
      const ids = rows.map((r) => r.id);

      const softPayload: Record<string, any> = {
        deleted_at: nowIso,
        deleted_by: authUserId,
        deletion_reason: cleanReason,
        ...(extraUpdateFields || {}),
      };

      let { error: softErr } = await supabase
        .from(table)
        .update(softPayload)
        .in('id', ids)
        .eq('user_id', authUserId);

      if (!softErr) {
        undoActions.push(async () => {
          await supabase
            .from(table)
            .update({ deleted_at: null, deleted_by: null, deletion_reason: null })
            .in('id', ids)
            .eq('user_id', authUserId);
        });
        return {};
      }

      if (isMissingColumnError(softErr)) {
        softDeletedUsed = false;
        const { error: hardErr } = await supabase
          .from(table)
          .delete()
          .in('id', ids)
          .eq('user_id', authUserId);
        if (hardErr) {
          return { error: hardErr.message };
        }
        undoActions.push(async () => {
          await supabase.from(table).upsert(rows, { onConflict: 'id' });
        });
        return {};
      }

      return { error: softErr.message };
    };

    const payStep = await removeOrSoftDeleteRows('payments', loanPayments);
    if (payStep.error) {
      await rollbackAll();
      return { success: false, error: payStep.error };
    }

    const instStep = await removeOrSoftDeleteRows('loan_installments', loanInstallments, { updated_at: nowIso });
    if (instStep.error) {
      await rollbackAll();
      return { success: false, error: instStep.error };
    }

    const collStep = await removeOrSoftDeleteRows('collections', loanCollections);
    if (collStep.error) {
      await rollbackAll();
      return { success: false, error: collStep.error };
    }

    const cashStep = await removeOrSoftDeleteRows('cash_transactions', linkedCashRows);
    if (cashStep.error) {
      await rollbackAll();
      return { success: false, error: cashStep.error };
    }

    // Limpa notificações vinculadas ao empréstimo ou às suas parcelas (best-effort transacional)
    try {
      const { data: rawNotifs } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', authUserId);
      const linkedNotifs = ((rawNotifs as any[]) || []).filter(
        (n) =>
          !n?.deleted_at &&
          (String(n.entity_id || '') === loanId ||
            instIds.has(String(n.entity_id || '')) ||
            String(n?.metadata?.loan_id || '') === loanId)
      );
      if (linkedNotifs.length > 0) {
        const notifStep = await removeOrSoftDeleteRows('notifications', linkedNotifs);
        if (notifStep.error) {
          await rollbackAll();
          return { success: false, error: notifStep.error };
        }
      }
    } catch (notifErr) {
      console.warn('Aviso ao limpar notificações do empréstimo:', notifErr);
    }

    // Atualiza ou remove registro principal do empréstimo
    const loanStep = await removeOrSoftDeleteRows('loans', [existingLoan], { updated_at: nowIso });
    if (loanStep.error) {
      await rollbackAll();
      return { success: false, error: loanStep.error };
    }

    return {
      success: true,
      softDeleted: softDeletedUsed,
      auditRecordedByRpc: false,
      deletedCashTransactionIds,
      deletedPaymentIds: paymentIds,
    };
  } catch (err: any) {
    console.warn('Erro ao remover empréstimo da nuvem:', err);
    return { success: false, error: err?.message || 'Erro inesperado ao excluir empréstimo.' };
  }
};

export const syncPaymentToCloud = async (
  payment: PaymentRecord,
  idempotencyKey?: string,
  targetUserId?: string
): Promise<{
  success: boolean;
  error?: string;
  idempotent?: boolean;
  handledAtomicallyByRpc?: boolean;
  cashTransactionId?: string;
}> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }
    if ((payment as any)?.user_id && (payment as any).user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: pagamento pertence a outra conta.' };
    }
    if (!payment.loan_id) {
      return { success: false, error: 'Integridade referencial: loan_id é obrigatório para registrar pagamento.' };
    }

    const { data: loanOwnerRow } = await supabase
      .from('loans')
      .select('id, user_id')
      .eq('id', payment.loan_id)
      .maybeSingle();
    if (!loanOwnerRow || loanOwnerRow.user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: empréstimo não encontrado nesta conta ou pertence a outra conta.' };
    }

    if (payment.installment_id) {
      const { data: instOwnerRow } = await supabase
        .from('loan_installments')
        .select('id, loan_id, user_id')
        .eq('id', payment.installment_id)
        .maybeSingle();
      if (!instOwnerRow || instOwnerRow.user_id !== authUserId || instOwnerRow.loan_id !== payment.loan_id) {
        return {
          success: false,
          error: 'Acesso negado: parcela inválida, pertencente a outra conta ou divergente do contrato.',
        };
      }
    }

    const validMethod = ['PIX', 'DINHEIRO', 'TRANSFERENCIA', 'DEBITO', 'CREDITO'].includes(payment.payment_method)
      ? payment.payment_method
      : 'PIX';

    const safeAmountPaid = Number(payment.amount_paid ?? payment.amount ?? 0);
    const safeFinePaid = Number(payment.fine_paid ?? 0);
    const safeInterestPaid = Number(payment.interest_paid ?? 0);
    const safePrincipalPaid =
      payment.principal_paid !== undefined && payment.principal_paid !== null
        ? Number(payment.principal_paid)
        : Math.max(0, Math.round((safeAmountPaid - safeFinePaid - safeInterestPaid) * 100) / 100);
    const paymentId = payment.id || generateCollisionSafeId('pay');
    const key = idempotencyKey || (payment.installment_id ? `pay_${payment.installment_id}_${safeAmountPaid}` : undefined);

    if (payment.loan_id && payment.installment_id) {
      const baseRpcArgs = {
        p_idempotency_key: key || null,
        p_payment_id: paymentId,
        p_loan_id: payment.loan_id,
        p_installment_id: payment.installment_id,
        p_amount_paid: safeAmountPaid,
        p_principal_paid: safePrincipalPaid,
        p_fine_paid: safeFinePaid,
        p_interest_paid: safeInterestPaid,
        p_payment_method: validMethod,
        p_client_name: payment.client_name || 'Cliente',
        p_operator_email: payment.operator_email || 'operador@alfajuros.com.br',
        p_notes: payment.notes || null,
      };

      const extendedRpcArgs = {
        ...baseRpcArgs,
        p_payment_type: payment.payment_type || null,
        p_mark_as_paid: Boolean((payment as any).mark_as_paid),
        p_next_due_date: (payment as any).next_due_date || null,
        p_fine_paid_days_delta: Number(payment.fine_days_cleared || 0),
        p_receipt_number: payment.receipt_number || null,
      };

      let { data: rpcData, error: rpcErr } = await supabase.rpc('register_loan_payment', extendedRpcArgs);

      if (
        rpcErr &&
        (rpcErr.code === 'PGRST202' ||
          rpcErr.code === '42883' ||
          /p_payment_type|p_mark_as_paid|p_next_due_date|p_fine_paid_days_delta|p_receipt_number/i.test(
            String(rpcErr.message || '')
          ))
      ) {
        const legacyCall = await supabase.rpc('register_loan_payment', baseRpcArgs);
        rpcData = legacyCall.data;
        rpcErr = legacyCall.error;
      }

      if (!rpcErr && rpcData) {
        if ((rpcData as any).success === false) {
          return {
            success: false,
            error: (rpcData as any).error || 'Falha ao executar register_loan_payment.',
          };
        }
        return {
          success: true,
          idempotent: Boolean((rpcData as any).idempotent),
          handledAtomicallyByRpc: true,
          cashTransactionId: (rpcData as any).cash_transaction_id || `tx_${paymentId}`,
        };
      }

      if (rpcErr) {
        const msg = String(rpcErr.message || '');
        const isMissingRpc =
          rpcErr.code === 'PGRST202' ||
          rpcErr.code === '42883' ||
          /Could not find the function|function .* does not exist|not mocked|not found/i.test(msg);
        if (!isMissingRpc) {
          return { success: false, error: msg || 'Erro na transação atômica de pagamento.' };
        }
      }
    }

    const cleanPayment: any = {
      id: paymentId,
      loan_id: payment.loan_id,
      installment_id: payment.installment_id || null,
      installment_number: Number(payment.installment_number || 1),
      client_name: payment.client_name || 'Cliente',
      amount: safeAmountPaid,
      amount_paid: safeAmountPaid,
      principal_paid: safePrincipalPaid,
      fine_paid: safeFinePaid,
      interest_paid: safeInterestPaid,
      payment_method: validMethod,
      operator_email: payment.operator_email || 'operador@alfajuros.com.br',
      payment_date: payment.payment_date || new Date().toISOString(),
      notes: payment.notes || null,
      user_id: authUserId,
    };

    let { error } = await supabase.from('payments').upsert(cleanPayment, { onConflict: 'id' });

    if (isMissingColumnError(error)) {
      const corePayment: any = {
        id: paymentId,
        loan_id: payment.loan_id,
        installment_id: payment.installment_id || null,
        installment_number: Number(payment.installment_number || 1),
        client_name: payment.client_name || 'Cliente',
        amount: safeAmountPaid,
        payment_method: validMethod,
        operator_email: payment.operator_email || 'operador@alfajuros.com.br',
        payment_date: payment.payment_date || new Date().toISOString(),
        notes: payment.notes || null,
        user_id: authUserId,
      };
      const retry = await supabase.from('payments').upsert(corePayment, { onConflict: 'id' });
      error = retry.error;

      if (isMissingColumnError(error)) {
        const minimalPayment: any = {
          id: paymentId,
          loan_id: payment.loan_id,
          installment_id: payment.installment_id || null,
          amount: safeAmountPaid,
          payment_method: validMethod,
          payment_date: payment.payment_date || new Date().toISOString(),
          user_id: authUserId,
        };
        const minRetry = await supabase.from('payments').upsert(minimalPayment, { onConflict: 'id' });
        error = minRetry.error;
      }
    }

    if (error) {
      console.error('[SUPABASE-SYNC] Erro ao persistir pagamento na nuvem:', error.message);
      return { success: false, error: error.message };
    }
    return { success: true, handledAtomicallyByRpc: false };
  } catch (err: any) {
    console.error('[SUPABASE-SYNC] Falha ao sincronizar pagamento:', err);
    return { success: false, error: err?.message || 'Falha ao sincronizar pagamento' };
  }
};

export const syncCashTransactionToCloud = async (
  tx: CashTransaction,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }
    if ((tx as any)?.user_id && (tx as any).user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: movimentação pertence a outra conta.' };
    }

    const resolvedProdId = tx.product_id
      ? (await resolveBriqueRecordId('brique_products', tx.product_id)).resolvedId
      : null;
    const resolvedSaleId = tx.sale_id
      ? (await resolveBriqueRecordId('brique_sales', tx.sale_id)).resolvedId
      : null;

    const origin = (tx as any).origin || (tx.category === 'BRIQUE' ? 'BRIQUE' : 'EMPRESTIMO');
    const cleanTx: any = {
      id: tx.id || generateCollisionSafeId('tx'),
      type: tx.type,
      category: tx.category,
      amount: Number(tx.amount || 0),
      description: tx.description,
      date: tx.date,
      origin,
      loan_id: tx.loan_id || null,
      operator_email: tx.operator_email || 'operador@fortecred.com.br',
      client_name: tx.client_name || null,
      payment_method: tx.payment_method || null,
      product_id: resolvedProdId,
      sale_id: resolvedSaleId,
      user_id: authUserId,
    };

    let { error } = await supabase.from('cash_transactions').upsert(cleanTx, { onConflict: 'id' });
    if (isMissingColumnError(error)) {
      const coreTx: any = {
        id: cleanTx.id,
        type: cleanTx.type,
        category: cleanTx.category,
        amount: cleanTx.amount,
        description: cleanTx.description,
        date: cleanTx.date,
        operator_email: cleanTx.operator_email,
        user_id: authUserId,
      };
      const retry = await supabase.from('cash_transactions').upsert(coreTx, { onConflict: 'id' });
      error = retry.error;
    }
    if (error) {
      console.error('[SUPABASE-SYNC] Erro ao salvar movimentação de caixa:', error.message);
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    console.error('[SUPABASE-SYNC] Erro ao salvar transação de caixa:', err);
    return { success: false, error: err?.message || 'Falha ao salvar caixa' };
  }
};

export const syncCollectionLogToCloud = async (
  log: CollectionLog,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }
    if ((log as any)?.user_id && (log as any).user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: cobrança pertence a outra conta.' };
    }

    const cleanLog: any = {
      id: log.id || generateCollisionSafeId('col'),
      client_id: log.client_id || null,
      client_name: log.client_name || 'Cliente',
      contact_type: log.contact_type || (log as any).type || 'WHATSAPP',
      type: log.contact_type || (log as any).type || 'WHATSAPP',
      status: log.status || 'ENVIADA',
      notes: log.notes || log.message_sent || null,
      description: log.notes || log.message_sent || null,
      operator_email: (log as any).operator_email || log.agent_email || 'operador@alfajuros.com.br',
      created_at: (log as any).created_at || (log as any).date || new Date().toISOString(),
      installment_number: log.installment_number || 1,
      payment_promise_date: log.promised_payment_date || null,
      user_id: authUserId,
    };
    if (log.loan_id) {
      cleanLog.loan_id = log.loan_id;
    }

    let { error } = await supabase.from('collections').upsert(cleanLog, { onConflict: 'id' });
    if (error) {
      delete cleanLog.loan_id;
      const res2 = await supabase.from('collections').upsert(cleanLog, { onConflict: 'id' });
      error = res2.error;
      if (error) return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    console.warn('Erro ao salvar cobrança na nuvem:', err);
    return { success: false, error: err?.message };
  }
};

export const syncAuditLogToCloud = async (
  log: AuditLog,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }
    if ((log as any)?.user_id && (log as any).user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: log de auditoria pertence a outra conta.' };
    }

    const validLogId = ensureUuid(log.id);
    const fullAuditPayload: any = {
      id: validLogId,
      user_email: log.user_email,
      action: log.action,
      target_id: log.target_id || null,
      details: log.details,
      created_at: new Date().toISOString(),
      user_id: authUserId,
    };

    const { error } = await supabase.from('audit_logs').upsert(fullAuditPayload, { onConflict: 'id' });
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    console.warn('Erro ao salvar log de auditoria na nuvem:', err);
    return { success: false, error: err?.message };
  }
};

export const syncSettingsToCloud = async (
  companySettings: CompanySettings,
  overdueSettings: OverdueSettings,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }
    if ((companySettings as any)?.user_id && (companySettings as any).user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: configurações pertencem a outra conta.' };
    }

    const basePayload: any = {
      id: `settings_${authUserId}`,
      company_name: companySettings.company_name,
      cnpj: companySettings.cnpj,
      address: companySettings.address,
      phone: companySettings.phone,
      whatsapp: companySettings.whatsapp,
      email: companySettings.email,
      daily_fine: overdueSettings.daily_fine,
      monthly_interest: overdueSettings.monthly_interest,
      days_per_month: overdueSettings.days_per_month,
      apply_daily_fine: overdueSettings.apply_daily_fine,
      apply_monthly_interest: overdueSettings.apply_monthly_interest,
      updated_at: new Date().toISOString(),
      user_id: authUserId,
    };

    const extendedPayload: any = {
      ...basePayload,
      pix_key: companySettings.pix_key || companySettings.whatsapp_templates?.pix_key || null,
      whatsapp_templates: companySettings.whatsapp_templates || null,
      grace_period_days:
        overdueSettings.grace_period_days !== undefined ? Number(overdueSettings.grace_period_days) : 0,
      interest_calculation_base: overdueSettings.interest_calculation_base || 'ORIGINAL',
    };

    let { error } = await supabase.from('settings').upsert(extendedPayload, { onConflict: 'id' });
    if (isMissingColumnError(error)) {
      const fallbackRes = await supabase.from('settings').upsert(basePayload, { onConflict: 'id' });
      error = fallbackRes.error;
    }

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    console.warn('Erro ao salvar configurações na nuvem:', err);
    return { success: false, error: err?.message };
  }
};

export const syncBriqueProductToCloud = async (
  product: BriqueProduct,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }
    if ((product as any)?.user_id && (product as any).user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: produto pertence a outra conta.' };
    }

    const { resolvedId: validId, existingRow: existingProd } = await resolveBriqueRecordId(
      'brique_products',
      product.id
    );
    if (existingProd && existingProd.user_id && existingProd.user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: produto já pertence a outra conta.' };
    }

    const legacyMinimalProduct: any = {
      id: validId,
      name: String(product.name || '').trim(),
      category: product.category || 'OUTROS',
      description: product.notes ? String(product.notes).trim() : null,
      purchase_price: Number(product.unit_purchase_price || product.unit_real_cost || 0),
      stock_quantity: Number(product.stock_quantity ?? product.quantity ?? 1),
      status: product.status || 'EM_ESTOQUE',
      created_at: product.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
      user_id: authUserId,
    };

    const fullProduct: any = {
      ...legacyMinimalProduct,
      code: product.code || `BRQ-${validId.slice(0, 6).toUpperCase()}`,
      quantity: Number(product.quantity ?? product.stock_quantity ?? 1),
      sold_quantity: Number(product.sold_quantity ?? 0),
      purchase_date: product.purchase_date || new Date().toISOString().slice(0, 10),
      unit_purchase_price: Number(product.unit_purchase_price || 0),
      freight_cost: Number(product.freight_cost || 0),
      other_expenses: Number(product.other_expenses || 0),
      total_cost: Number(product.total_cost || 0),
      unit_real_cost: Number(product.unit_real_cost || 0),
      target_unit_sale_price: Number(product.target_unit_sale_price || 0),
      expected_profit: Number(product.expected_profit || 0),
      profit_margin_percent: Number(product.profit_margin_percent || 0),
      supplier: product.supplier || null,
      notes: product.notes ? String(product.notes).trim() : null,
      image_url: product.image_url || null,
    };

    let { error } = await supabase.from('brique_products').upsert(fullProduct, { onConflict: 'id' });
    if (isMissingColumnError(error)) {
      const fallbackRes = await supabase.from('brique_products').upsert(legacyMinimalProduct, { onConflict: 'id' });
      error = fallbackRes.error;
    }

    if (error) {
      console.warn('Erro ao salvar produto brique na nuvem:', error.message);
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    console.warn('Erro ao sincronizar produto brique na nuvem:', err);
    return { success: false, error: err?.message };
  }
};

export const deleteBriqueProductFromCloud = async (
  productId: string,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }

    const { resolvedId: validId, existingRow: existingProd } = await resolveBriqueRecordId(
      'brique_products',
      productId
    );
    if (!existingProd || existingProd.user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: produto não encontrado nesta conta ou pertence a outra conta.' };
    }

    const { error } = await supabase
      .from('brique_products')
      .delete()
      .eq('id', validId)
      .eq('user_id', authUserId);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    console.warn('Erro ao excluir produto brique na nuvem:', err);
    return { success: false, error: err?.message };
  }
};

export const deleteBriqueSaleFromCloud = async (
  saleId: string,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }

    const { resolvedId: validId, existingRow: existingSale } = await resolveBriqueRecordId(
      'brique_sales',
      saleId
    );
    if (!existingSale || existingSale.user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: venda não encontrada nesta conta ou pertence a outra conta.' };
    }

    const { error } = await supabase
      .from('brique_sales')
      .delete()
      .eq('id', validId)
      .eq('user_id', authUserId);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    console.warn('Erro ao excluir venda brique na nuvem:', err);
    return { success: false, error: err?.message };
  }
};

export const deleteCashTransactionFromCloud = async (
  txId: string,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }

    const { data: existingTx } = await supabase
      .from('cash_transactions')
      .select('id, user_id')
      .eq('id', txId)
      .maybeSingle();
    if (!existingTx || existingTx.user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: transação não encontrada nesta conta ou pertence a outra conta.' };
    }

    const { error } = await supabase
      .from('cash_transactions')
      .delete()
      .eq('id', txId)
      .eq('user_id', authUserId);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    console.warn('Erro ao excluir transação de caixa na nuvem:', err);
    return { success: false, error: err?.message };
  }
};

export const syncBriqueSaleToCloud = async (
  sale: BriqueSale,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }
    if ((sale as any)?.user_id && (sale as any).user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: venda pertence a outra conta.' };
    }

    const { resolvedId: validSaleId, existingRow: existingSale } = await resolveBriqueRecordId(
      'brique_sales',
      sale.id
    );
    const { resolvedId: validProductId, existingRow: prodRow } = await resolveBriqueRecordId(
      'brique_products',
      sale.product_id
    );

    if (existingSale && existingSale.user_id && existingSale.user_id !== authUserId) {
      return { success: false, error: 'Acesso negado: venda pertence a outra conta.' };
    }

    if (!prodRow || prodRow.user_id !== authUserId) {
      return {
        success: false,
        error: 'Acesso negado: produto vinculado à venda não encontrado nesta conta ou pertence a outra conta.',
      };
    }

    if (sale.client_id) {
      const { data: clientRow } = await supabase
        .from('clients')
        .select('id, user_id')
        .eq('id', sale.client_id)
        .maybeSingle();
      if (!clientRow || clientRow.user_id !== authUserId) {
        return {
          success: false,
          error: 'Acesso negado: cliente vinculado à venda pertence a outra conta.',
        };
      }
    }

    const normalizedInstallments = Array.isArray(sale.installments)
      ? sale.installments.map((inst, idx) => ({
          ...inst,
          id: inst.id || `${validSaleId}_inst_${idx + 1}`,
          sale_id: validSaleId,
        }))
      : [];

    const downPaymentVal = Number(sale.down_payment || 0);
    const totalRevenueVal = Number(sale.total_revenue || sale.unit_sale_price || 0);
    const installmentsTotalVal = normalizedInstallments.reduce((acc, i) => acc + Number(i.amount || 0), 0);

    const cleanUserNotes = (sale.notes || '').replace(/\[BRIQUE_META:\{[\s\S]*?\}\]/g, '').trim() || null;

    const legacyMinimalSale: any = {
      id: validSaleId,
      product_id: validProductId,
      sale_date: sale.sale_date || new Date().toISOString().slice(0, 10),
      sale_price: Number(sale.total_revenue || sale.unit_sale_price || 0),
      payment_method: sale.payment_method || 'PIX',
      client_id: sale.client_id || null,
      notes: encodeBriqueNotesWithMeta(sale, normalizedInstallments),
      created_at: sale.created_at || new Date().toISOString(),
      user_id: authUserId,
    };

    const fullSale: any = {
      ...legacyMinimalSale,
      notes: cleanUserNotes,
      product_name: sale.product_name || 'Produto Brique',
      product_code: sale.product_code || '',
      quantity_sold: Number(sale.quantity_sold || 1),
      unit_sale_price: Number(sale.unit_sale_price || 0),
      discount: Number(sale.discount || 0),
      seller_freight: Number(sale.seller_freight || 0),
      other_sale_expenses: Number(sale.other_sale_expenses || 0),
      payment_type: sale.payment_type || (normalizedInstallments.length > 0 ? 'PARCELADO' : 'A_VISTA'),
      down_payment: downPaymentVal,
      entry_amount: downPaymentVal,
      down_payment_method: sale.down_payment_method || null,
      financed_amount: Math.max(0, totalRevenueVal - downPaymentVal),
      installments_count: Number(sale.installments_count || normalizedInstallments.length || 1),
      installment_value: normalizedInstallments[0] ? Number(normalizedInstallments[0].amount || 0) : totalRevenueVal,
      total_installments_amount: installmentsTotalVal,
      first_due_date: normalizedInstallments[0]?.due_date || null,
      interest_rate: Number(sale.interest_rate || 0),
      periodicity: sale.periodicity || 'MENSAL',
      client_name: sale.client_name || 'Cliente',
      client_phone: sale.client_phone || null,
      installments: normalizedInstallments,
      total_revenue: totalRevenueVal,
      proportional_cost: Number(sale.proportional_cost || 0),
      gross_profit: Number(sale.gross_profit || 0),
      net_profit: Number(sale.net_profit || 0),
      status: sale.status || 'CONCLUIDA',
      updated_at: new Date().toISOString(),
    };

    let { error } = await supabase.from('brique_sales').upsert(fullSale, { onConflict: 'id' });
    if (isMissingColumnError(error)) {
      const fallbackRes = await supabase.from('brique_sales').upsert(legacyMinimalSale, { onConflict: 'id' });
      error = fallbackRes.error;
    }

    if (error) {
      console.warn('Erro ao salvar venda brique na nuvem:', error.message);
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    console.warn('Erro ao sincronizar venda brique na nuvem:', err);
    return { success: false, error: err?.message };
  }
};

export const syncAllDataToCloud = async (
  data: {
    clients: ClientProfile[];
    loans: Loan[];
    cashTransactions?: CashTransaction[];
    collectionLogs?: CollectionLog[];
    briqueProducts?: BriqueProduct[];
    briqueSales?: BriqueSale[];
    companySettings?: CompanySettings;
    overdueSettings?: OverdueSettings;
  },
  targetUserId?: string
): Promise<{ success: boolean; error?: string; count: { clients: number; loans: number } }> => {
  if (!checkIsSupabaseConfigured()) {
    return { success: false, error: 'Supabase não configurado', count: { clients: 0, loans: 0 } };
  }
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Sessão não autenticada', count: { clients: 0, loans: 0 } };
    }

    let syncedClients = 0;
    let syncedLoans = 0;

    if (data.companySettings && data.overdueSettings) {
      await syncSettingsToCloud(data.companySettings, data.overdueSettings, authUserId);
    }

    for (const client of data.clients || []) {
      if (isNotDemoRecord(client)) {
        const res = await syncClientToCloud(client, authUserId);
        if (res.success) syncedClients++;
      }
    }

    for (const loan of data.loans || []) {
      if (isNotDemoRecord(loan)) {
        const res = await syncLoanToCloud(loan, authUserId);
        if (res.success) syncedLoans++;
      }
    }

    for (const tx of data.cashTransactions || []) {
      if (isNotDemoRecord(tx)) {
        await syncCashTransactionToCloud(tx, authUserId);
      }
    }

    for (const coll of data.collectionLogs || []) {
      if (isNotDemoRecord(coll)) {
        await syncCollectionLogToCloud(coll, authUserId);
      }
    }

    for (const prod of data.briqueProducts || []) {
      if (isNotDemoRecord(prod)) {
        await syncBriqueProductToCloud(prod, authUserId);
      }
    }

    for (const sale of data.briqueSales || []) {
      if (isNotDemoRecord(sale)) {
        await syncBriqueSaleToCloud(sale, authUserId);
      }
    }

    return { success: true, count: { clients: syncedClients, loans: syncedLoans } };
  } catch (err: any) {
    console.error('[SUPABASE-SYNC] Erro na sincronização em lote:', err);
    return { success: false, error: err?.message, count: { clients: 0, loans: 0 } };
  }
};

export const resetCloudData = async (targetUserId?: string): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: true };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Sessão não autenticada ou divergente.' };
    }

    const { data: userLoans } = await supabase.from('loans').select('id').eq('user_id', authUserId);
    const loanIds = (userLoans || []).map((l: any) => l.id).filter(Boolean);

    if (loanIds.length > 0) {
      await supabase.from('payments').delete().in('loan_id', loanIds).eq('user_id', authUserId);
      await supabase.from('loan_installments').delete().in('loan_id', loanIds).eq('user_id', authUserId);
    }
    await supabase.from('payments').delete().eq('user_id', authUserId);
    await supabase.from('loan_installments').delete().eq('user_id', authUserId);
    await supabase.from('loans').delete().eq('user_id', authUserId);
    await supabase.from('clients').delete().eq('user_id', authUserId);
    await supabase.from('cash_transactions').delete().eq('user_id', authUserId);
    await supabase.from('collections').delete().eq('user_id', authUserId);
    await supabase.from('brique_sales').delete().eq('user_id', authUserId);
    await supabase.from('brique_products').delete().eq('user_id', authUserId);
    await supabase.from('audit_logs').delete().eq('user_id', authUserId);
    await supabase.from('collection_templates').delete().eq('user_id', authUserId);
    await supabase.from('collection_automation_settings').delete().eq('user_id', authUserId);
    await supabase.from('settings').delete().eq('id', `settings_${authUserId}`).eq('user_id', authUserId);

    return { success: true };
  } catch (err: any) {
    console.error('Erro ao zerar dados na nuvem:', err);
    return { success: false, error: err?.message || 'Erro inesperado ao zerar dados na nuvem.' };
  }
};

/**
 * Sincroniza modelos de cobrança (collection_templates) no Supabase usando PK escopado por user_id,
 * impedindo colisão de IDs fixos ('tpl_before_7d', etc.) entre contas distintas (P-05).
 */
export const syncCollectionTemplatesToCloud = async (
  templates: CollectionTemplate[],
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }

    const nowIso = new Date().toISOString();
    const rows = (templates || []).map((tpl) => {
      const scopedId = toCloudTemplateId(tpl.id, authUserId);
      return {
        id: scopedId,
        user_id: authUserId,
        name: tpl.name || tpl.title || getTemplateTitle(tpl),
        category: tpl.category || 'CUSTOM',
        days_offset: tpl.days_offset ?? null,
        description: tpl.description || null,
        message: tpl.message || '',
        is_active: tpl.is_active !== undefined ? Boolean(tpl.is_active) : Boolean(tpl.active ?? true),
        is_automatic: Boolean(tpl.is_automatic),
        channel: tpl.channel || 'WHATSAPP',
        created_at: tpl.created_at || nowIso,
        updated_at: nowIso,
      };
    });

    if (rows.length > 0) {
      const { error } = await supabase.from('collection_templates').upsert(rows, { onConflict: 'id' });
      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205') {
          return { success: true };
        }
        return { success: false, error: error.message };
      }
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao sincronizar modelos de cobrança' };
  }
};

export const deleteCollectionTemplateFromCloud = async (
  templateId: string,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }
    const scopedId = toCloudTemplateId(templateId, authUserId);
    const { error } = await supabase
      .from('collection_templates')
      .delete()
      .eq('id', scopedId)
      .eq('user_id', authUserId);
    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return { success: true };
      }
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao remover modelo de cobrança' };
  }
};

/**
 * Sincroniza configurações de automação de cobrança (collection_automation_settings) no Supabase
 * usando PK escopado por user_id ('automation__u_<uuid>') (P-05).
 */
export const syncCollectionAutomationToCloud = async (
  settings: CollectionAutomationSettings,
  targetUserId?: string
): Promise<{ success: boolean; error?: string }> => {
  if (!checkIsSupabaseConfigured()) return { success: false, error: 'Supabase não configurado' };
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) {
      return { success: false, error: 'Acesso negado: sessão não autenticada ou divergente.' };
    }

    const payload = {
      id: toCloudAutomationSettingsId(authUserId),
      user_id: authUserId,
      is_active: Boolean(settings.is_active),
      send_start_time: settings.send_start_time || '08:00',
      send_end_time: settings.send_end_time || '18:00',
      allowed_weekdays: Array.isArray(settings.allowed_weekdays) ? settings.allowed_weekdays : [1, 2, 3, 4, 5],
      skip_if_paid: Boolean(settings.skip_if_paid),
      prevent_duplicate_days: Number(settings.prevent_duplicate_days ?? 1),
      auto_signature: Boolean(settings.auto_signature),
      signature_text: settings.signature_text ?? null,
      include_pix_details: Boolean(settings.include_pix_details),
      include_pix_copy_paste: Boolean(settings.include_pix_copy_paste),
      rules: Array.isArray(settings.rules) ? settings.rules : [],
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from('collection_automation_settings')
      .upsert(payload, { onConflict: 'id' });
    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return { success: true };
      }
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao sincronizar automação de cobrança' };
  }
};

/**
 * Busca templates e automação da Central de Cobranças no Supabase estritamente da conta autenticada,
 * normalizando os IDs escopados ('tpl_before_7d__u_<uuid>') de volta para os IDs canônicos locais.
 */
export const fetchCollectionConfigFromCloud = async (
  targetUserId?: string
): Promise<{
  templates?: CollectionTemplate[];
  automationSettings?: Partial<CollectionAutomationSettings> | null;
} | null> => {
  if (!checkIsSupabaseConfigured()) return null;
  try {
    const authUserId = await resolveVerifiedAuthUserId(targetUserId);
    if (!authUserId) return null;

    const [{ data: remoteTpls, error: tplErr }, { data: remoteAutoRows, error: autoErr }] = await Promise.all([
      supabase.from('collection_templates').select('*').eq('user_id', authUserId),
      supabase.from('collection_automation_settings').select('*').eq('user_id', authUserId),
    ]);

    const ownedTpls = !tplErr
      ? filterRecordsForOwner(remoteTpls as any[], authUserId, { requireExplicitOwner: true })
      : [];
    const ownedAuto = !autoErr
      ? filterRecordsForOwner(remoteAutoRows as any[], authUserId, { requireExplicitOwner: true })
      : [];

    const templates: CollectionTemplate[] | undefined =
      ownedTpls.length > 0
        ? ownedTpls.map((row: any) => {
            const canonicalId = fromCloudTemplateId(row.id) || String(row.id);
            const title = row.title || row.name || getTemplateTitle({ ...row, id: canonicalId });
            return {
              id: canonicalId,
              name: row.name || title,
              title,
              category: row.category || 'CUSTOM',
              days_offset: row.days_offset ?? undefined,
              description: row.description || undefined,
              message: row.message || '',
              is_active: Boolean(row.is_active ?? true),
              active: Boolean(row.is_active ?? true),
              is_automatic: Boolean(row.is_automatic ?? false),
              channel: row.channel || 'WHATSAPP',
              created_at: row.created_at || new Date().toISOString(),
            };
          })
        : undefined;

    const autoRow = ownedAuto[0] || null;
    const automationSettings: Partial<CollectionAutomationSettings> | null = autoRow
      ? {
          is_active: Boolean(autoRow.is_active ?? true),
          send_start_time: autoRow.send_start_time || '08:00',
          send_end_time: autoRow.send_end_time || '18:00',
          allowed_weekdays: Array.isArray(autoRow.allowed_weekdays) ? autoRow.allowed_weekdays : [1, 2, 3, 4, 5],
          skip_if_paid: Boolean(autoRow.skip_if_paid ?? true),
          prevent_duplicate_days: Number(autoRow.prevent_duplicate_days ?? 1),
          auto_signature: Boolean(autoRow.auto_signature ?? true),
          signature_text: autoRow.signature_text ?? '',
          include_pix_details: Boolean(autoRow.include_pix_details ?? true),
          include_pix_copy_paste: Boolean(autoRow.include_pix_copy_paste ?? false),
          rules: Array.isArray(autoRow.rules) ? autoRow.rules : undefined,
        }
      : null;

    return { templates, automationSettings };
  } catch {
    return null;
  }
};
