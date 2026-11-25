import { Installment, Loan, OverdueSettings, ClientProfile, BriqueSale } from '../types/fortecred';

export interface OverdueCalculationResult {
  daysOverdue: number; // Dias de multa pendentes
  generalDaysOverdue: number; // Total de dias de atraso desde o vencimento original
  finePaidDays: number; // Dias de multa já quitados
  finePaidAmount: number; // Valor de multa já quitado
  originalAmount: number;
  paidAmount: number;
  remainingPrincipal: number;
  dailyFineUnit: number;
  dailyFineTotal: number; // Multa pendente
  monthlyInterestRate: number;
  monthlyPeriods: number;
  monthlyInterestTotal: number;
  totalFineAndInterest: number;
  totalDue: number; // Principal Restante + Multa Pendente + Juros
}

/**
 * Converte qualquer valor com segurança para número válido
 */
export function safeNumber(val: any, fallback: number = 0): number {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'number') return isNaN(val) ? fallback : val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/\./g, '').replace(',', '.').trim();
    const num = parseFloat(cleaned);
    if (!isNaN(num)) return num;
    const directNum = parseFloat(val.replace(',', '.'));
    return isNaN(directNum) ? fallback : directNum;
  }
  return fallback;
}

/**
 * Trata datas com segurança
 */
export function parseDateSafely(dateStr: any): Date | null {
  if (!dateStr) return null;
  const str = String(dateStr).trim();
  if (!str) return null;

  // Formato brasileiro DD/MM/YYYY
  if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(str)) {
    const parts = str.split('/');
    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const year = parseInt(parts[2].slice(0, 4), 10);
    const d = new Date(year, month, day, 0, 0, 0, 0);
    if (!isNaN(d.getTime())) return d;
  }

  // Formato YYYY-MM-DD ou YYYY-MM-DDTHH:mm:ss
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const clean = str.split('T')[0].split(' ')[0];
    const parts = clean.split('-');
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    const d = new Date(year, month, day, 0, 0, 0, 0);
    if (!isNaN(d.getTime())) return d;
  }

  let d = new Date(str);
  if (!isNaN(d.getTime())) {
    d.setHours(0, 0, 0, 0);
    return d;
  }

  return null;
}

/**
 * Adiciona 1 mês a uma data (no formato YYYY-MM-DD ou DD/MM/YYYY).
 * Se a data original estiver no passado (atrasada), ajusta a nova data para o mês seguinte a partir de HOJE,
 * garantindo que o novo vencimento fique no futuro e zere os dias de atraso.
 */
export function addOneMonthToDateStr(dateStr?: string): string {
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const cleanStr = dateStr ? String(dateStr).trim() : '';
  const isBRFormat = cleanStr.includes('/');
  const parsed = parseDateSafely(cleanStr);

  let targetYear = now.getFullYear();
  let targetMonth = now.getMonth();
  let targetDay = now.getDate();

  if (parsed) {
    if (parsed.getTime() > now.getTime()) {
      // Se a data de vencimento atual já estiver no futuro, avança 1 mês a partir dela
      const nextDate = new Date(parsed);
      nextDate.setMonth(nextDate.getMonth() + 1);
      targetYear = nextDate.getFullYear();
      targetMonth = nextDate.getMonth();
      targetDay = nextDate.getDate();
    } else {
      // Se a data atual estiver no passado (atrasada), define o novo vencimento para o PRÓXIMO MÊS a partir de hoje,
      // preservando o dia do mês original se possível
      targetDay = parsed.getDate();
      targetMonth = now.getMonth() + 1;
      targetYear = now.getFullYear();

      if (targetMonth > 11) {
        targetMonth = 0;
        targetYear += 1;
      }

      // Valida estouro de dias no mês (ex: 31/02)
      const testDate = new Date(targetYear, targetMonth, targetDay, 0, 0, 0, 0);
      if (testDate.getMonth() !== targetMonth) {
        testDate.setDate(0); // Ajusta para o último dia válido do mês
      }

      // Se ainda assim a data for <= hoje, força +1 mês a partir de hoje
      if (testDate.getTime() <= now.getTime()) {
        const fallbackDate = new Date(now);
        fallbackDate.setMonth(fallbackDate.getMonth() + 1);
        targetYear = fallbackDate.getFullYear();
        targetMonth = fallbackDate.getMonth();
        targetDay = fallbackDate.getDate();
      } else {
        targetYear = testDate.getFullYear();
        targetMonth = testDate.getMonth();
        targetDay = testDate.getDate();
      }
    }
  } else {
    // Caso não haja data válida, define +1 mês a partir de hoje
    const fallbackDate = new Date(now);
    fallbackDate.setMonth(fallbackDate.getMonth() + 1);
    targetYear = fallbackDate.getFullYear();
    targetMonth = fallbackDate.getMonth();
    targetDay = fallbackDate.getDate();
  }

  const yyyy = targetYear;
  const mm = String(targetMonth + 1).padStart(2, '0');
  const dd = String(targetDay).padStart(2, '0');

  if (isBRFormat) {
    return `${dd}/${mm}/${yyyy}`;
  }
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Calcula os encargos de atraso detalhados para uma parcela.
 */
export function calculateInstallmentOverdue(
  installment: Installment,
  settings?: OverdueSettings,
  targetDateStr?: string,
  loan?: Loan | null
): OverdueCalculationResult {
  const defaultDailyFine = loan?.overdue_daily_fine !== undefined && loan.overdue_daily_fine >= 0
    ? loan.overdue_daily_fine 
    : (settings?.daily_fine ?? settings?.daily_fine_amount ?? 10);

  const defaultMonthlyInterest = loan?.overdue_monthly_interest !== undefined && loan.overdue_monthly_interest >= 0
    ? loan.overdue_monthly_interest
    : (settings?.monthly_interest ?? settings?.monthly_interest_rate ?? 35);

  const safeSettings: OverdueSettings = {
    daily_fine: Number(defaultDailyFine),
    monthly_interest: Number(defaultMonthlyInterest),
    apply_daily_fine: settings?.apply_daily_fine ?? (defaultDailyFine > 0),
    apply_monthly_interest: settings?.apply_monthly_interest ?? (defaultMonthlyInterest > 0),
    days_per_month: safeNumber(settings?.days_per_month, 30) || 30,
    interest_calculation_base: settings?.interest_calculation_base || 'RESTANTE',
  };

  const originalAmount = safeNumber(installment?.amount, 0);
  const paidAmount = safeNumber(installment?.paid_amount, 0);
  const remainingPrincipal = Math.max(0, originalAmount - paidAmount);

  const existingFinePaidAmount = safeNumber(installment?.fine_paid_amount, 0);
  const explicitFinePaidDays = safeNumber(installment?.fine_paid_days, 0);
  const explicitFineWaivedDays = safeNumber(installment?.fine_waived_days, 0);

  if (!installment || installment.status === 'PAGA') {
    return {
      daysOverdue: 0,
      generalDaysOverdue: 0,
      finePaidDays: explicitFinePaidDays,
      finePaidAmount: existingFinePaidAmount,
      originalAmount,
      paidAmount,
      remainingPrincipal: 0,
      dailyFineUnit: safeSettings.daily_fine,
      dailyFineTotal: 0,
      monthlyInterestRate: safeSettings.monthly_interest,
      monthlyPeriods: 0,
      monthlyInterestTotal: 0,
      totalFineAndInterest: 0,
      totalDue: 0,
    };
  }

  const dueDate = parseDateSafely(installment.due_date);
  const finePaidDate = parseDateSafely(installment.last_fine_paid_date);
  const currentDate = targetDateStr ? (parseDateSafely(targetDateStr) || new Date()) : new Date();
  currentDate.setHours(0, 0, 0, 0);

  if (!dueDate) {
    return {
      daysOverdue: 0,
      generalDaysOverdue: 0,
      finePaidDays: explicitFinePaidDays,
      finePaidAmount: existingFinePaidAmount,
      originalAmount,
      paidAmount,
      remainingPrincipal,
      dailyFineUnit: safeSettings.daily_fine,
      dailyFineTotal: 0,
      monthlyInterestRate: safeSettings.monthly_interest,
      monthlyPeriods: 0,
      monthlyInterestTotal: 0,
      totalFineAndInterest: 0,
      totalDue: remainingPrincipal,
    };
  }

  // 1. Total de dias decorridos desde o vencimento original até a data atual
  const diffTimeGeneral = currentDate.getTime() - dueDate.getTime();
  const diffDaysGeneral = Math.floor(diffTimeGeneral / (1000 * 3600 * 24));
  const safeGeneralDays = Math.max(0, isNaN(diffDaysGeneral) ? 0 : diffDaysGeneral);

  if (safeGeneralDays <= 0) {
    return {
      daysOverdue: 0,
      generalDaysOverdue: 0,
      finePaidDays: 0,
      finePaidAmount: existingFinePaidAmount,
      originalAmount,
      paidAmount,
      remainingPrincipal,
      dailyFineUnit: safeSettings.daily_fine,
      dailyFineTotal: 0,
      monthlyInterestRate: safeSettings.monthly_interest,
      monthlyPeriods: 0,
      monthlyInterestTotal: 0,
      totalFineAndInterest: 0,
      totalDue: remainingPrincipal,
    };
  }

  // 2. Dias de multa já quitados ou isentados:
  // - Dias efetivamente pagos nunca são inflados por isenção
  // - Dias isentados abatem os dias pendentes sem gerar lucro fictício
  let clearedDaysFromDate = 0;
  if (finePaidDate && finePaidDate.getTime() >= dueDate.getTime()) {
    const diffTimePaid = finePaidDate.getTime() - dueDate.getTime();
    clearedDaysFromDate = Math.max(0, Math.floor(diffTimePaid / (1000 * 3600 * 24)));
  }

  let paidDaysFromAmount = 0;
  if (existingFinePaidAmount > 0 && safeSettings.daily_fine > 0) {
    paidDaysFromAmount = Math.floor(existingFinePaidAmount / safeSettings.daily_fine);
  }

  const finePaidDays =
    explicitFineWaivedDays > 0
      ? Math.min(safeGeneralDays, Math.max(explicitFinePaidDays, paidDaysFromAmount))
      : Math.min(safeGeneralDays, Math.max(explicitFinePaidDays, clearedDaysFromDate, paidDaysFromAmount));

  const totalClearedFineDays = Math.min(
    safeGeneralDays,
    Math.max(finePaidDays + explicitFineWaivedDays, clearedDaysFromDate)
  );

  // 3. Dias de multa pendentes = MAX(0, diasDeAtraso - diasQuitadosOuIsentados)
  const pendingFineDays = Math.max(0, safeGeneralDays - totalClearedFineDays);

  // 4. Valor da multa diária pendente = diasDeMultaPendentes × valorDaMultaDiaria
  const dailyFineTotal = safeSettings.apply_daily_fine ? pendingFineDays * safeSettings.daily_fine : 0;

  // Juros mensais (a cada 30 dias de atraso completos)
  const daysPerMonth = safeSettings.days_per_month || 30;
  const monthlyPeriods = Math.floor(safeGeneralDays / daysPerMonth);

  const baseForInterest =
    safeSettings.interest_calculation_base === 'ORIGINAL' ? originalAmount : remainingPrincipal;

  const monthlyInterestTotal =
    safeSettings.apply_monthly_interest && monthlyPeriods > 0
      ? monthlyPeriods * (safeSettings.monthly_interest / 100) * baseForInterest
      : 0;

  const safeDailyFineTotal = isNaN(dailyFineTotal) ? 0 : dailyFineTotal;
  const safeMonthlyInterestTotal = isNaN(monthlyInterestTotal) ? 0 : monthlyInterestTotal;

  const totalFineAndInterest = safeDailyFineTotal + safeMonthlyInterestTotal;
  const totalDue = remainingPrincipal + totalFineAndInterest;
  const finalTotalDue = isNaN(totalDue) ? remainingPrincipal : totalDue;

  // Apenas valores efetivamente pagos contam como multa paga
  const calculatedFinePaidAmount = existingFinePaidAmount;

  return {
    daysOverdue: pendingFineDays, // Dias de multa pendentes
    generalDaysOverdue: safeGeneralDays, // Total de dias de atraso
    finePaidDays, // Dias de multa efetivamente quitados
    finePaidAmount: calculatedFinePaidAmount, // Valor acumulado de multa efetivamente paga
    originalAmount,
    paidAmount,
    remainingPrincipal,
    dailyFineUnit: safeSettings.daily_fine,
    dailyFineTotal: safeDailyFineTotal,
    monthlyInterestRate: safeSettings.monthly_interest,
    monthlyPeriods: isNaN(monthlyPeriods) ? 0 : monthlyPeriods,
    monthlyInterestTotal: safeMonthlyInterestTotal,
    totalFineAndInterest: isNaN(totalFineAndInterest) ? 0 : totalFineAndInterest,
    totalDue: finalTotalDue,
  };
}

/**
 * Calcula a simulação de empréstimo (Tabela Price, Juros Simples ou Composto).
 */
export function calculateLoanSimulation(
  amount: number,
  monthlyRate: number,
  installmentsCount: number,
  interestType: 'PRICE' | 'SIMPLES' | 'COMPOSTO' = 'SIMPLES',
  periodicity: 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL' = 'MENSAL'
) {
  if (amount <= 0 || installmentsCount <= 0) {
    return {
      installmentValue: 0,
      totalPayable: 0,
      totalInterest: 0,
    };
  }

  // Converte a taxa mensal informada para a taxa proporcional por período
  let ratePerPeriod = monthlyRate / 100;
  if (periodicity === 'DIARIO') {
    ratePerPeriod = (monthlyRate / 30) / 100;
  } else if (periodicity === 'SEMANAL') {
    ratePerPeriod = (monthlyRate / 4) / 100;
  } else if (periodicity === 'QUINZENAL') {
    ratePerPeriod = (monthlyRate / 2) / 100;
  }

  let totalPayable = 0;
  let installmentValue = 0;

  if (interestType === 'SIMPLES') {
    // Em Juros Simples (Taxa Fixa do Contrato):
    // A taxa informada (%) é aplicada sobre o valor do empréstimo para determinar os juros totais.
    // Exemplo: R$ 1.000 com taxa de 35% -> Juros: R$ 350 -> Total: R$ 1.350 -> 10 parcelas de R$ 135,00.
    const totalInterest = amount * (monthlyRate / 100);
    totalPayable = amount + totalInterest;
    installmentValue = totalPayable / installmentsCount;
  } else if (interestType === 'PRICE') {
    if (ratePerPeriod === 0) {
      installmentValue = amount / installmentsCount;
      totalPayable = amount;
    } else {
      // Tabela Price com taxa ajustada para o período (diário, semanal, quinzenal ou mensal)
      installmentValue =
        (amount * (ratePerPeriod * Math.pow(1 + ratePerPeriod, installmentsCount))) /
        (Math.pow(1 + ratePerPeriod, installmentsCount) - 1);
      totalPayable = installmentValue * installmentsCount;
    }
  } else {
    // COMPOSTO
    totalPayable = amount * Math.pow(1 + ratePerPeriod, installmentsCount);
    installmentValue = totalPayable / installmentsCount;
  }

  const totalInterest = Math.max(0, totalPayable - amount);

  return {
    installmentValue: Math.round(installmentValue * 100) / 100,
    totalPayable: Math.round(totalPayable * 100) / 100,
    totalInterest: Math.round(totalInterest * 100) / 100,
  };
}

/**
 * Calcula valor com desconto para quitação antecipada.
 */
export function calculateEarlySettlement(loan: Loan, discountRatePercentage: number = 5) {
  if (!loan.installments) {
    return { remainingPrincipal: 0, discount: 0, finalAmount: 0 };
  }

  const unpaidInstallments = loan.installments.filter((i) => i.status !== 'PAGA');
  const sumRemaining = unpaidInstallments.reduce((acc, i) => acc + (i.amount - (i.paid_amount || 0)), 0);

  const discount = Math.round(sumRemaining * (discountRatePercentage / 100) * 100) / 100;
  const finalAmount = Math.max(0, sumRemaining - discount);

  return {
    unpaidCount: unpaidInstallments.length,
    remainingPrincipal: sumRemaining,
    discount,
    finalAmount,
  };
}

/**
 * Formata strings de data (ex: YYYY-MM-DD ou ISO) para o padrão brasileiro DD/MM/YYYY.
 */
export function formatDateBR(dateStr?: string): string {
  if (!dateStr) return '';
  const cleanStr = dateStr.trim();
  if (cleanStr.includes('/')) return cleanStr;
  const parts = cleanStr.split('T')[0].split('-');
  if (parts.length === 3) {
    const [year, month, day] = parts;
    if (year.length === 4) {
      return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
    }
  }
  return cleanStr;
}

/**
 * Formata valores numéricos para a moeda brasileira (BRL - R$ X.XXX,XX)
 */
export function formatCurrencyBRL(val: any): string {
  const num = safeNumber(val, 0);
  return num.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Normaliza qualquer formato de role para o tipo aceito no sistema: ADMIN | GERENTE | OPERADOR | COBRADOR
 * A fonte oficial de autorização é o campo role da tabela profiles no Supabase.
 */
export function normalizeRole(rawRole?: string | null): 'ADMIN' | 'GERENTE' | 'OPERADOR' | 'COBRADOR' {
  if (!rawRole) return 'OPERADOR';
  const clean = String(rawRole).trim().toUpperCase();
  
  if (
    clean === 'ADMIN' ||
    clean === 'ADMINISTRADOR' ||
    clean === 'ADMINISTRATOR' ||
    clean === 'ADM' ||
    clean === 'MASTER' ||
    clean === 'SUPERADMIN' ||
    clean === 'SUPER_ADMIN' ||
    clean === 'OWNER'
  ) {
    return 'ADMIN';
  }

  if (clean === 'GERENTE' || clean === 'MANAGER' || clean === 'GERENCIA') {
    return 'GERENTE';
  }

  if (clean === 'COBRADOR' || clean === 'COLLECTOR' || clean === 'COBRANCA') {
    return 'COBRADOR';
  }

  if (
    clean === 'OPERADOR' ||
    clean === 'OPERATOR' ||
    clean === 'USER' ||
    clean === 'USUARIO' ||
    clean === 'USUÁRIO' ||
    clean === 'MEMBER' ||
    clean === 'CLIENT' ||
    clean === 'STANDARD'
  ) {
    return 'OPERADOR';
  }

  return 'OPERADOR';
}

/**
 * Interface do resumo detalhado de dívida de um empréstimo original
 */
export interface OriginalDebtSummary {
  loanId: string;
  contractNumber: string;
  clientName: string;
  originalReleasedAmount: number;
  originalTotalPayable: number;
  totalPaidAmount: number;
  principalPaidAmount: number;
  estimatedCapitalInCirculation: number;
  totalInstallmentsCount: number;
  paidInstallmentsCount: number;
  unpaidInstallmentsCount: number;
  overdueInstallmentsCount: number;
  remainingInstallmentBalance: number;
  pendingDailyFines: number;
  pendingMonthlyInterest: number;
  totalOverdueCharges: number;
  maxDaysOverdue: number;
  totalUpdatedDebt: number; // Saldo em aberto + multas + juros acumulados
}

/**
 * Calcula o resumo financeiro atualizado da dívida de um empréstimo original.
 * Não exige que o usuário digite novamente valores que já existem no sistema.
 */
export function calculateOriginalLoanDebtSummary(
  loan: Loan,
  settings?: OverdueSettings
): OriginalDebtSummary {
  const insts = loan.installments || [];
  const numInstallments = Math.max(1, insts.length || loan.months || 1);
  const releasedAmount = safeNumber(loan.released_amount || loan.requested_amount, 0);
  const totalPayable = safeNumber(loan.total_payable, releasedAmount);
  const principalPerInst = releasedAmount / numInstallments;
  const contractInterestPerInst = Math.max(0, (totalPayable - releasedAmount) / numInstallments);

  let totalPaidAmount = 0;
  let principalPaidAmount = 0;
  let remainingInstallmentBalance = 0;
  let pendingDailyFines = 0;
  let pendingMonthlyInterest = 0;
  let maxDaysOverdue = 0;
  let paidInstallmentsCount = 0;
  let unpaidInstallmentsCount = 0;
  let overdueInstallmentsCount = 0;
  let totalUpdatedDebt = 0;

  insts.forEach((inst) => {
    const calc = calculateInstallmentOverdue(inst, settings, undefined, loan);
    const amountVal = safeNumber(inst.amount, 0);
    const paidVal = inst.status === 'PAGA'
      ? (inst.paid_amount && inst.paid_amount > 0 ? inst.paid_amount : amountVal)
      : safeNumber(inst.paid_amount, 0);
    const finePaidVal = safeNumber(inst.fine_paid_amount, 0);
    const interestPaidVal = safeNumber(inst.interest_paid_amount, 0);

    totalPaidAmount += paidVal + finePaidVal + interestPaidVal;

    if (inst.status === 'PAGA') {
      paidInstallmentsCount++;
      principalPaidAmount += principalPerInst;
    } else {
      unpaidInstallmentsCount++;
      const instRemainingNominal = Math.max(0, amountVal - paidVal);
      remainingInstallmentBalance += instRemainingNominal;

      if (paidVal > 0) {
        const principalAmortized = Math.min(principalPerInst, paidVal);
        principalPaidAmount += principalAmortized;
      }

      if (calc.daysOverdue > 0 || calc.generalDaysOverdue > 0 || inst.status === 'ATRASADA') {
        overdueInstallmentsCount++;
        if (calc.daysOverdue > maxDaysOverdue) {
          maxDaysOverdue = calc.daysOverdue;
        } else if (calc.generalDaysOverdue > maxDaysOverdue) {
          maxDaysOverdue = calc.generalDaysOverdue;
        }
      }

      pendingDailyFines += calc.dailyFineTotal;
      pendingMonthlyInterest += calc.monthlyInterestTotal;
      totalUpdatedDebt += calc.totalDue;
    }
  });

  const estimatedCapitalInCirculation = Math.max(0, releasedAmount - principalPaidAmount);

  // Se não houver parcelas cadastradas, usa os dados do contrato
  if (insts.length === 0) {
    totalUpdatedDebt = totalPayable;
    remainingInstallmentBalance = totalPayable;
  }

  return {
    loanId: loan.id,
    contractNumber: loan.contract_number,
    clientName: loan.client_name,
    originalReleasedAmount: releasedAmount,
    originalTotalPayable: totalPayable,
    totalPaidAmount,
    principalPaidAmount,
    estimatedCapitalInCirculation,
    totalInstallmentsCount: numInstallments,
    paidInstallmentsCount,
    unpaidInstallmentsCount,
    overdueInstallmentsCount,
    remainingInstallmentBalance,
    pendingDailyFines,
    pendingMonthlyInterest,
    totalOverdueCharges: pendingDailyFines + pendingMonthlyInterest,
    maxDaysOverdue,
    totalUpdatedDebt: Math.round(totalUpdatedDebt * 100) / 100,
  };
}

/**
 * Interface da simulação de parcelas do acordo
 */
export interface AgreementSimulationResult {
  newAgreementAmount: number;
  capitalInCirculation: number;
  expectedProfit: number;
  downPayment: number;
  amountToFinance: number;
  installmentsCount: number;
  periodicity: 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL';
  installmentAmount: number;
  installments: {
    number: number;
    dueDate: string;
    amount: number;
  }[];
}

/**
 * Gera a simulação e memória de cálculo do acordo de renegociação
 */
export function generateAgreementInstallments(
  newTotalAmount: number,
  installmentsCount: number,
  firstDueDateStr: string,
  periodicity: 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL' = 'MENSAL',
  downPayment: number = 0,
  capitalInCirculation: number = 0
): AgreementSimulationResult {
  const safeTotal = Math.max(0, safeNumber(newTotalAmount, 0));
  const safeCount = Math.max(1, Math.floor(safeNumber(installmentsCount, 1)));
  const safeDown = Math.max(0, safeNumber(downPayment, 0));
  const safeCapital = Math.max(0, safeNumber(capitalInCirculation, 0));

  const amountToFinance = Math.max(0, safeTotal - safeDown);
  const rawInstAmount = safeCount > 0 ? amountToFinance / safeCount : amountToFinance;
  const roundedInstAmount = Math.round(rawInstAmount * 100) / 100;

  const [startYear, startMonth, startDay] = (firstDueDateStr || new Date().toISOString().split('T')[0])
    .split('-')
    .map(Number);

  const installments: { number: number; dueDate: string; amount: number }[] = [];
  let allocatedSum = 0;

  for (let i = 0; i < safeCount; i++) {
    const dueDate = new Date(startYear, startMonth - 1, startDay);

    if (periodicity === 'DIARIO') {
      dueDate.setDate(dueDate.getDate() + i);
    } else if (periodicity === 'SEMANAL') {
      dueDate.setDate(dueDate.getDate() + (i * 7));
    } else if (periodicity === 'QUINZENAL') {
      dueDate.setDate(dueDate.getDate() + (i * 15));
    } else {
      // MENSAL
      dueDate.setMonth(dueDate.getMonth() + i);
    }

    const yyyy = dueDate.getFullYear();
    const mm = String(dueDate.getMonth() + 1).padStart(2, '0');
    const dd = String(dueDate.getDate()).padStart(2, '0');

    // Na última parcela, ajusta eventuais dízimas para fechar o total exato
    const isLast = i === safeCount - 1;
    const currentInstAmount = isLast ? Math.max(0, Math.round((amountToFinance - allocatedSum) * 100) / 100) : roundedInstAmount;
    allocatedSum += currentInstAmount;

    installments.push({
      number: i + 1,
      dueDate: `${yyyy}-${mm}-${dd}`,
      amount: currentInstAmount,
    });
  }

  const expectedProfit = Math.max(0, safeTotal - safeCapital);

  return {
    newAgreementAmount: safeTotal,
    capitalInCirculation: safeCapital,
    expectedProfit,
    downPayment: safeDown,
    amountToFinance,
    installmentsCount: safeCount,
    periodicity,
    installmentAmount: roundedInstAmount,
    installments,
  };
}

/**
 * Interface dos Indicadores Consolidados da Carteira Financeira
 */
export interface ConsolidatedIndicators {
  capitalGirando: number; // Dinheiro principal próprio na rua (sem juros/acréscimos)
  totalAReceber: number; // Total de parcelas futuras em aberto (contratos e acordos ativos)
  totalEmAtrasoComEncargos: number; // Total em atraso com multas e juros (apenas ativos)
  countAtrasadas: number; // Quantidade de parcelas em atraso
  meuLucroRealizado: number; // Lucro efetivamente embolsado em caixa
  lucroPrevistoTotal: number; // Lucro contratado/projetado a receber
  totalRecebido: number; // Total de entradas financeiras recebidas
  totalEmprestadoBruto: number; // Total bruto liberado histórico
  totalContratadoBruto: number; // Total contratado histórico
}

/**
 * Calcula com rigor contábil todos os indicadores consolidados do AlfaJuros.
 * Evita rigorosamente a dupla contagem entre dívidas originais e acordos.
 */
export function calculateConsolidatedIndicators(
  loans: Loan[],
  settings?: OverdueSettings,
  referenceDateStr?: string
): ConsolidatedIndicators {
  let capitalGirando = 0;
  let totalAReceber = 0;
  let totalEmAtrasoComEncargos = 0;
  let countAtrasadas = 0;
  let meuLucroRealizado = 0;
  let lucroPrevistoTotal = 0;
  let totalRecebido = 0;
  let totalEmprestadoBruto = 0;
  let totalContratadoBruto = 0;

  loans.forEach((loan) => {
    const isAgreement = Boolean(loan.is_agreement);
    const isActive = loan.status === 'APROVADO';

    // 1. Total Emprestado e Contratado Bruto Histórico
    if (loan.status === 'APROVADO' || loan.status === 'QUITADO' || loan.status === 'RENEGOCIADO') {
      if (!isAgreement) {
        totalEmprestadoBruto += safeNumber(loan.released_amount || loan.requested_amount, 0);
        totalContratadoBruto += safeNumber(loan.total_payable, 0);
      }
    }

    // 2. CAPITAL GIRANDO (Apenas contratos ATIVOS)
    if (isActive) {
      if (isAgreement) {
        // ACORDO: O capital girando é o capital principal próprio em circulação definido na renegociação
        const capitalInicial = safeNumber(loan.capital_in_circulation || loan.released_amount || loan.requested_amount, 0);
        const totalAcordo = safeNumber(loan.total_payable, capitalInicial);
        const insts = loan.installments || [];

        if (insts.length === 0 || totalAcordo <= 0) {
          capitalGirando += capitalInicial;
        } else {
          // Proporção de recuperação de principal a cada real pago do acordo
          const principalRatio = Math.min(1, capitalInicial / totalAcordo);
          let principalRecuperado = 0;

          insts.forEach((inst) => {
            const amountVal = safeNumber(inst.amount, 0);
            const paidVal = inst.status === 'PAGA'
              ? (inst.paid_amount && inst.paid_amount > 0 ? inst.paid_amount : amountVal)
              : safeNumber(inst.paid_amount, 0);

            if (paidVal > 0) {
              principalRecuperado += paidVal * principalRatio;
            }
          });

          const capitalRestante = Math.max(0, capitalInicial - principalRecuperado);
          capitalGirando += capitalRestante;
        }
      } else {
        // EMPRÉSTIMO NORMAL: Amortização do principal liberado
        const releasedAmount = safeNumber(loan.released_amount || loan.requested_amount, 0);
        const insts = loan.installments || [];

        if (insts.length === 0) {
          capitalGirando += releasedAmount;
        } else {
          const numInstallments = Math.max(1, insts.length || loan.months || 1);
          const totalPayable = safeNumber(loan.total_payable, releasedAmount);
          const principalPerInst = releasedAmount / numInstallments;
          const contractInterestPerInst = Math.max(0, (totalPayable - releasedAmount) / numInstallments);

          let loanPrincipalPaid = 0;
          insts.forEach((inst) => {
            const amountVal = safeNumber(inst.amount, 0);
            const paidVal = inst.status === 'PAGA'
              ? (inst.paid_amount && inst.paid_amount > 0 ? inst.paid_amount : amountVal)
              : safeNumber(inst.paid_amount, 0);

            if (inst.status === 'PAGA') {
              loanPrincipalPaid += principalPerInst;
            } else if (paidVal > 0) {
              const principalRepaid = Math.min(principalPerInst, paidVal);
              loanPrincipalPaid += principalRepaid;
            }
          });

          const remainingPrincipal = Math.max(0, releasedAmount - loanPrincipalPaid);
          capitalGirando += remainingPrincipal;
        }
      }
    }

    // 3. LUCRO PREVISTO (Apenas contratos ATIVOS)
    if (isActive) {
      if (isAgreement) {
        const capital = safeNumber(loan.capital_in_circulation || loan.released_amount, 0);
        const total = safeNumber(loan.total_payable, 0);
        lucroPrevistoTotal += Math.max(0, total - capital);
      } else {
        const released = safeNumber(loan.released_amount || loan.requested_amount, 0);
        const total = safeNumber(loan.total_payable, 0);
        lucroPrevistoTotal += Math.max(0, total - released);
      }
    }

    // 4. VARREDURA DE PARCELAS: Total a Receber, Atrasos e Lucro Realizado
    const insts = loan.installments || [];
    if (insts.length === 0) return;

    if (isAgreement) {
      const capitalInicial = safeNumber(loan.capital_in_circulation || loan.released_amount, 0);
      const totalAcordo = safeNumber(loan.total_payable, capitalInicial);
      const profitRatio = totalAcordo > 0 ? Math.max(0, (totalAcordo - capitalInicial) / totalAcordo) : 0;

      insts.forEach((inst) => {
        const calc = calculateInstallmentOverdue(inst, settings, referenceDateStr, loan);
        const amountVal = safeNumber(inst.amount, 0);
        const paidVal = inst.status === 'PAGA'
          ? (inst.paid_amount && inst.paid_amount > 0 ? inst.paid_amount : amountVal)
          : safeNumber(inst.paid_amount, 0);
        const finePaidVal = safeNumber(inst.fine_paid_amount, 0);
        const interestPaidVal = safeNumber(inst.interest_paid_amount, 0);

        totalRecebido += paidVal + finePaidVal + interestPaidVal;

        // Lucro realizado no acordo: multas + juros de mora + parcela proporcional de lucro da parcela
        let profitFromInst = finePaidVal + interestPaidVal;
        if (paidVal > 0) {
          profitFromInst += paidVal * profitRatio;
        }
        meuLucroRealizado += profitFromInst;

        // Total a Receber e Em Atraso: apenas se o Acordo estiver ATIVO
        if (isActive) {
          if (inst.status !== 'PAGA' && inst.status !== 'CANCELADA') {
            totalAReceber += Math.max(0, amountVal - paidVal);

            if (calc.generalDaysOverdue > 0 || calc.daysOverdue > 0 || inst.status === 'ATRASADA') {
              countAtrasadas++;
              const safeDue = safeNumber(calc.totalDue, amountVal - paidVal);
              totalEmAtrasoComEncargos += safeDue;
            }
          }
        }
      });
    } else {
      // EMPRÉSTIMO COMUM
      const numInstallments = Math.max(1, insts.length || loan.months || 1);
      const releasedAmount = safeNumber(loan.released_amount || loan.requested_amount, 0);
      const totalPayable = safeNumber(loan.total_payable, releasedAmount);
      const principalPerInst = releasedAmount / numInstallments;
      const contractInterestPerInst = Math.max(0, (totalPayable - releasedAmount) / numInstallments);

      insts.forEach((inst) => {
        const calc = calculateInstallmentOverdue(inst, settings, referenceDateStr, loan);
        const amountVal = safeNumber(inst.amount, 0);
        const paidVal = inst.status === 'PAGA'
          ? (inst.paid_amount !== undefined && inst.paid_amount !== null && inst.paid_amount > 0 ? inst.paid_amount : amountVal)
          : safeNumber(inst.paid_amount, 0);
        const finePaidVal = safeNumber(inst.fine_paid_amount, 0);
        const interestPaidVal = safeNumber(inst.interest_paid_amount, 0);

        totalRecebido += paidVal + finePaidVal + interestPaidVal;

        let profitFromInst = finePaidVal + interestPaidVal;
        if (paidVal > 0) {
          // Lucro Realizado = tudo recebido acima do capital principal investido proporcionalmente nesta parcela
          const contractProfit = Math.max(0, paidVal - principalPerInst);
          profitFromInst += contractProfit;
        }
        meuLucroRealizado += profitFromInst;

        // Total a Receber e Em Atraso: apenas se o Empréstimo estiver ATIVO (não renegociado, não quitado, não cancelado)
        if (isActive) {
          if (inst.status !== 'PAGA' && inst.status !== 'CANCELADA') {
            totalAReceber += Math.max(0, amountVal - paidVal);

            if (calc.generalDaysOverdue > 0 || calc.daysOverdue > 0 || inst.status === 'ATRASADA') {
              countAtrasadas++;
              const safeDue = safeNumber(calc.totalDue, amountVal - paidVal);
              totalEmAtrasoComEncargos += safeDue;
            }
          }
        }
      });
    }
  });

  return {
    capitalGirando: Math.round(capitalGirando * 100) / 100,
    totalAReceber: Math.round(totalAReceber * 100) / 100,
    totalEmAtrasoComEncargos: Math.round(totalEmAtrasoComEncargos * 100) / 100,
    countAtrasadas,
    meuLucroRealizado: Math.round(meuLucroRealizado * 100) / 100,
    lucroPrevistoTotal: Math.round(lucroPrevistoTotal * 100) / 100,
    totalRecebido: Math.round(totalRecebido * 100) / 100,
    totalEmprestadoBruto: Math.round(totalEmprestadoBruto * 100) / 100,
    totalContratadoBruto: Math.round(totalContratadoBruto * 100) / 100,
  };
}

export interface DashboardFinancialSummary {
  meuLucroMes: number;
  lucroAcumulado: number;
  monthlyProfitMap: Record<string, number>;
  capitalGirando: number;
  totalAReceber: number;
  emAtraso: number;
  activeLoansCount: number;
  overdueLoansCount: number;
  overdueInstallmentsCount: number;
  clientsCount: number;
  pendingCollectionsCount: number;
}

/**
 * Calcula todos os indicadores exibidos no Dashboard Financeiro exclusivamente
 * a partir dos registros da conta autenticada, iniciando 100% zerado quando vazio.
 */
export function computeDashboardFinancialSummary(params: {
  loans: Loan[];
  clients: ClientProfile[];
  briqueSales?: BriqueSale[];
  settings?: OverdueSettings;
  referenceDate?: string;
}): DashboardFinancialSummary {
  const loans = Array.isArray(params.loans) ? params.loans : [];
  const clients = Array.isArray(params.clients) ? params.clients : [];
  const briqueSales = Array.isArray(params.briqueSales) ? params.briqueSales : [];
  const settings = params.settings;

  const today = params.referenceDate ? (parseDateSafely(params.referenceDate) || new Date()) : new Date();
  today.setHours(0, 0, 0, 0);
  const currentMonthKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;

  const activeLoans = loans.filter((l) => l.status === 'APROVADO');
  let capitalGirando = 0;
  let totalAReceber = 0;
  let emAtraso = 0;
  let lucroAcumulado = 0;
  let overdueInstallmentsCount = 0;
  let pendingCollectionsCount = 0;
  const overdueLoanIds = new Set<string>();
  const monthlyProfitMap: Record<string, number> = {};

  loans.forEach((loan) => {
    const isAgreement = Boolean(loan.is_agreement);
    const isActiveLoan = loan.status === 'APROVADO';
    const releasedAmount = isAgreement
      ? safeNumber(loan.capital_in_circulation || loan.released_amount || loan.requested_amount, 0)
      : safeNumber(loan.released_amount || loan.requested_amount, 0);
    const totalPayable = safeNumber(loan.total_payable, releasedAmount);
    const insts = Array.isArray(loan.installments) ? loan.installments : [];
    const numInstallments = Math.max(1, insts.length || loan.months || 1);
    const principalPerInst = releasedAmount / numInstallments;
    const agreementPrincipalRatio = totalPayable > 0 ? Math.min(1, releasedAmount / totalPayable) : 1;
    const agreementProfitRatio = totalPayable > 0 ? Math.max(0, (totalPayable - releasedAmount) / totalPayable) : 0;

    let loanPrincipalPaid = 0;

    if (isActiveLoan && insts.length === 0) {
      capitalGirando += releasedAmount;
    }

    insts.forEach((inst) => {
      const calc = calculateInstallmentOverdue(inst, settings, params.referenceDate, loan);
      const amountVal = safeNumber(inst.amount, 0);
      const paidVal =
        inst.status === 'PAGA'
          ? inst.paid_amount !== undefined && inst.paid_amount !== null && inst.paid_amount > 0
            ? safeNumber(inst.paid_amount, 0)
            : amountVal
          : safeNumber(inst.paid_amount, 0);
      const finePaidVal = safeNumber(inst.fine_paid_amount, 0);
      const interestPaidVal = safeNumber(inst.interest_paid_amount, 0);

      if (isAgreement) {
        if (paidVal > 0) {
          loanPrincipalPaid += paidVal * agreementPrincipalRatio;
        }
      } else if (inst.status === 'PAGA') {
        loanPrincipalPaid += principalPerInst;
      } else if (paidVal > 0) {
        loanPrincipalPaid += Math.min(principalPerInst, paidVal);
      }

      let profitFromInst = finePaidVal + interestPaidVal;
      if (paidVal > 0) {
        profitFromInst += isAgreement
          ? paidVal * agreementProfitRatio
          : Math.max(0, paidVal - principalPerInst);
      }

      if (profitFromInst > 0) {
        lucroAcumulado += profitFromInst;
        const rawReceiptDate = inst.paid_at || inst.last_fine_paid_date || inst.due_date || '';
        const parsedReceipt = parseDateSafely(rawReceiptDate);
        const pMonthKey = parsedReceipt
          ? `${parsedReceipt.getFullYear()}-${String(parsedReceipt.getMonth() + 1).padStart(2, '0')}`
          : currentMonthKey;
        monthlyProfitMap[pMonthKey] = Math.round(((monthlyProfitMap[pMonthKey] || 0) + profitFromInst) * 100) / 100;
      }

      if (isActiveLoan && inst.status !== 'PAGA' && inst.status !== 'CANCELADA') {
        totalAReceber += Math.max(0, amountVal - paidVal);
        if (inst.due_date) {
          pendingCollectionsCount++;
        }
        if (calc.generalDaysOverdue > 0 || calc.daysOverdue > 0 || inst.status === 'ATRASADA') {
          overdueInstallmentsCount++;
          overdueLoanIds.add(loan.id);
          emAtraso += safeNumber(calc.totalDue, Math.max(0, amountVal - paidVal));
        }
      }
    });

    if (isActiveLoan && insts.length > 0) {
      capitalGirando += Math.max(0, releasedAmount - loanPrincipalPaid);
    }

    if (loan.status === 'PERDA') {
      const lossCapital = Math.max(0, releasedAmount - loanPrincipalPaid);
      if (lossCapital > 0) {
        lucroAcumulado -= lossCapital;
        const rawLossDate = loan.loss_date || (loan as any).updated_at || '';
        const parsedLoss = parseDateSafely(rawLossDate);
        const lMonthKey = parsedLoss
          ? `${parsedLoss.getFullYear()}-${String(parsedLoss.getMonth() + 1).padStart(2, '0')}`
          : currentMonthKey;
        monthlyProfitMap[lMonthKey] = Math.round(((monthlyProfitMap[lMonthKey] || 0) - lossCapital) * 100) / 100;
      }
    }
  });

  briqueSales.forEach((sale) => {
    if (sale.status === 'CANCELADA' || !Array.isArray(sale.installments)) return;
    sale.installments.forEach((bInst) => {
      const isPaid = bInst.status === 'PAGA' || (bInst.paid_amount && bInst.paid_amount >= bInst.amount);
      if (!isPaid && bInst.status !== 'CANCELADA' && bInst.due_date) {
        pendingCollectionsCount++;
      }
    });
  });

  const meuLucroMes = Math.round((monthlyProfitMap[currentMonthKey] || 0) * 100) / 100;

  return {
    meuLucroMes,
    lucroAcumulado: Math.round(lucroAcumulado * 100) / 100,
    monthlyProfitMap,
    capitalGirando: Math.round(capitalGirando * 100) / 100,
    totalAReceber: Math.round(totalAReceber * 100) / 100,
    emAtraso: Math.round(emAtraso * 100) / 100,
    activeLoansCount: activeLoans.length,
    overdueLoansCount: overdueLoanIds.size,
    overdueInstallmentsCount,
    clientsCount: clients.length,
    pendingCollectionsCount,
  };
}

