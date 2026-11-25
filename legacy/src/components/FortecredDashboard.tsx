import React, { useState } from 'react';
import {
  DollarSign,
  TrendingUp,
  AlertCircle,
  Users,
  CheckCircle2,
  Clock,
  ChevronRight,
  Eye,
  EyeOff,
  BarChart2,
  Calendar,
  Plus,
  MessageCircle,
  ArrowRight,
  ShieldAlert,
  Wallet,
  RefreshCw,
  Award,
  Coins,
  Check,
  X,
  UserPlus,
  PlusCircle,
  ShoppingBag,
  Package,
  Calculator,
  Layers,
  Database,
  Handshake,
  Info,
  HelpCircle,
  Search,
  ArrowUpDown,
  CalendarDays,
  Filter,
} from 'lucide-react';
import { ClientProfile, Loan, CashTransaction, OverdueSettings, Installment, BriqueProduct, BriqueSale, BriqueSaleInstallment } from '../types/fortecred';
import { calculateInstallmentOverdue, safeNumber, formatDateBR, parseDateSafely } from '../lib/fortecredCalculations';
import { calculateBriqueDashboardMetrics, calculateConsolidatedFinancials } from '../lib/fortecredBrique';
import { getAvatarById } from '../lib/fortecredAvatars';
import { FortecredReceiptsChart } from './FortecredReceiptsChart';

export interface DashboardCollectionItem {
  id: string;
  origin: 'EMPRESTIMO' | 'BRIQUE';
  clientName: string;
  clientPhone: string;
  contractOrCode: string;
  productName?: string;
  productCode?: string;
  installmentNumber: number;
  totalInstallmentsCount: number;
  dueDate: string;
  dueDateObj: Date;
  amount: number;
  paidAmount: number;
  totalDue: number;
  diffDaysFromToday: number;
  daysOverdue: number;
  generalDaysOverdue: number;
  isOverdue: boolean;
  isFineOverdue: boolean;
  isToday: boolean;
  loan?: Loan;
  inst?: Installment;
  sale?: BriqueSale;
  briqueInst?: BriqueSaleInstallment;
  calc?: ReturnType<typeof calculateInstallmentOverdue>;
  client?: ClientProfile;
}

interface Props {
  clients: ClientProfile[];
  loans: Loan[];
  cashTransactions: CashTransaction[];
  settings: OverdueSettings;
  companySettings?: any;
  briqueProducts?: BriqueProduct[];
  briqueSales?: BriqueSale[];
  userEmail?: string;
  userName?: string;
  selectedAvatarId?: string;
  onOpenAvatarModal?: () => void;
  onNavigateToTab: (tab: string) => void;
  onNewLoan: () => void;
  onNewClient: () => void;
  onOpenPaymentModal?: (inst: Installment, loan: Loan) => void;
  onPayBriqueInstallment?: (
    saleId: string,
    installmentId: string,
    paymentData: {
      amountPaid: number;
      paymentMethod: string;
      paymentDate: string;
      notes?: string;
    }
  ) => void;
  onOpenWhatsAppModal?: (data: any) => void;
  onWaiveFine?: (loanId: string, installmentId: string) => void;
}

type FilterPeriod = 'hoje' | '7dias' | '15dias' | '30dias' | 'todos';

export interface ProfitTransactionItem {
  id: string;
  timestamp: number;
  date: string;
  time: string | null;
  dateTimeFormatted: string;
  dateStr: string;
  isToday: boolean;
  isYesterday: boolean;
  dateGroupKey: string;
  dateGroupLabel: string;
  clientName: string;
  contractNumber: string;
  installmentNumber: number;
  type: string;
  typeCategory: 'MULTA' | 'JUROS_CONTRATO' | 'ROLAGEM' | 'PERDA';
  amount: number;
  loanId?: string;
  installmentId?: string;
  monthKey: string;
}

interface ReceiptDateTimeInfo {
  timestamp: number;
  dateStr: string;
  displayDate: string;
  displayTime: string | null;
  displayFull: string;
  isToday: boolean;
  isYesterday: boolean;
  monthKey: string;
  dateGroupKey: string;
  dateGroupLabel: string;
}

function resolveReceiptDateTime(
  inst: Installment,
  loan: Loan,
  cashTransactions: CashTransaction[],
  today: Date
): ReceiptDateTimeInfo {
  let rawDate = inst.paid_at || inst.last_fine_paid_date || inst.due_date || '';

  // Se inst.paid_at não contiver hora (não tem 'T' nem ':'),
  // tenta verificar se no caixa há uma transação deste contrato para obter a hora exata do recebimento
  if (!inst.paid_at || (!inst.paid_at.includes('T') && !inst.paid_at.includes(':'))) {
    const searchDatePrefix = (inst.last_fine_paid_date || inst.paid_at || '').slice(0, 10);
    const txMatch = cashTransactions.find((tx) => {
      if (tx.type !== 'ENTRADA') return false;
      const desc = tx.description || '';
      const hasContract = Boolean(loan.contract_number && desc.includes(loan.contract_number));
      if (!hasContract) return false;
      if (searchDatePrefix && tx.date && tx.date.startsWith(searchDatePrefix)) {
        return true;
      }
      const hasInst = desc.includes(`Parc. #${inst.number}`) || desc.includes(`Parcela #${inst.number}`) || desc.includes(`#${inst.number}/`);
      return hasInst;
    });
    if (txMatch?.date && (txMatch.date.includes('T') || txMatch.date.includes(':'))) {
      rawDate = txMatch.date;
    }
  }

  let timestamp = 0;
  let displayDate = '';
  let displayTime: string | null = null;
  let dateStr = '';
  let monthKey = '';

  const parsed = parseDateSafely(rawDate);
  if (rawDate && (rawDate.includes('T') || rawDate.includes(':') || rawDate.includes(' '))) {
    const d = new Date(rawDate);
    if (!isNaN(d.getTime())) {
      timestamp = d.getTime();
      const h = String(d.getHours()).padStart(2, '0');
      const m = String(d.getMinutes()).padStart(2, '0');
      displayTime = `${h}:${m}`;
      const day = String(d.getDate()).padStart(2, '0');
      const mon = String(d.getMonth() + 1).padStart(2, '0');
      const yr = d.getFullYear();
      displayDate = `${day}/${mon}/${yr}`;
      dateStr = `${yr}-${mon}-${day}`;
      monthKey = `${yr}-${mon}`;
    }
  }

  if (!timestamp) {
    if (parsed) {
      const d = new Date(parsed);
      d.setHours(12, 0, 0, 0);
      timestamp = d.getTime();
      const day = String(d.getDate()).padStart(2, '0');
      const mon = String(d.getMonth() + 1).padStart(2, '0');
      const yr = d.getFullYear();
      displayDate = `${day}/${mon}/${yr}`;
      dateStr = `${yr}-${mon}-${day}`;
      monthKey = `${yr}-${mon}`;
    } else {
      timestamp = Date.now();
      displayDate = formatDateBR(rawDate) || 'Data N/D';
      dateStr = rawDate ? rawDate.slice(0, 10) : '';
      monthKey = dateStr.slice(0, 7) || '';
    }
  }

  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const yest = new Date(today);
  yest.setDate(yest.getDate() - 1);
  const yestStr = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;

  const isToday = dateStr === todayStr;
  const isYesterday = dateStr === yestStr;

  let displayFull = displayDate;
  if (displayTime) {
    displayFull = `${displayDate} às ${displayTime}`;
  }

  let dateGroupLabel = displayDate;
  if (isToday) {
    dateGroupLabel = `Hoje • ${displayDate}`;
  } else if (isYesterday) {
    dateGroupLabel = `Ontem • ${displayDate}`;
  }

  return {
    timestamp,
    dateStr,
    displayDate,
    displayTime,
    displayFull,
    isToday,
    isYesterday,
    monthKey,
    dateGroupKey: dateStr || displayDate,
    dateGroupLabel,
  };
}

function resolveLossDateTime(loan: Loan, today: Date): ReceiptDateTimeInfo {
  const rawDate = loan.loss_date || loan.updated_at || '';
  const parsed = parseDateSafely(rawDate);
  let timestamp = 0;
  let displayDate = '';
  let displayTime: string | null = null;
  let dateStr = '';
  let monthKey = '';

  if (rawDate && (rawDate.includes('T') || rawDate.includes(':') || rawDate.includes(' '))) {
    const d = new Date(rawDate);
    if (!isNaN(d.getTime())) {
      timestamp = d.getTime();
      const h = String(d.getHours()).padStart(2, '0');
      const m = String(d.getMinutes()).padStart(2, '0');
      displayTime = `${h}:${m}`;
      const day = String(d.getDate()).padStart(2, '0');
      const mon = String(d.getMonth() + 1).padStart(2, '0');
      const yr = d.getFullYear();
      displayDate = `${day}/${mon}/${yr}`;
      dateStr = `${yr}-${mon}-${day}`;
      monthKey = `${yr}-${mon}`;
    }
  }

  if (!timestamp) {
    if (parsed) {
      const d = new Date(parsed);
      d.setHours(12, 0, 0, 0);
      timestamp = d.getTime();
      const day = String(d.getDate()).padStart(2, '0');
      const mon = String(d.getMonth() + 1).padStart(2, '0');
      const yr = d.getFullYear();
      displayDate = `${day}/${mon}/${yr}`;
      dateStr = `${yr}-${mon}-${day}`;
      monthKey = `${yr}-${mon}`;
    } else {
      timestamp = Date.now();
      displayDate = formatDateBR(rawDate) || 'Data N/D';
      dateStr = rawDate ? rawDate.slice(0, 10) : '';
      monthKey = dateStr.slice(0, 7) || '';
    }
  }

  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const yest = new Date(today);
  yest.setDate(yest.getDate() - 1);
  const yestStr = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;

  const isToday = dateStr === todayStr;
  const isYesterday = dateStr === yestStr;

  let displayFull = displayDate;
  if (displayTime) {
    displayFull = `${displayDate} às ${displayTime}`;
  }

  let dateGroupLabel = displayDate;
  if (isToday) {
    dateGroupLabel = `Hoje • ${displayDate}`;
  } else if (isYesterday) {
    dateGroupLabel = `Ontem • ${displayDate}`;
  }

  return {
    timestamp,
    dateStr,
    displayDate,
    displayTime,
    displayFull,
    isToday,
    isYesterday,
    monthKey,
    dateGroupKey: dateStr || displayDate,
    dateGroupLabel,
  };
}

export const FortecredDashboard: React.FC<Props> = ({
  clients,
  loans,
  cashTransactions,
  settings,
  companySettings,
  briqueProducts = [],
  briqueSales = [],
  userEmail,
  userName,
  selectedAvatarId,
  onOpenAvatarModal,
  onNavigateToTab,
  onNewLoan,
  onNewClient,
  onOpenPaymentModal,
  onPayBriqueInstallment,
  onOpenWhatsAppModal,
  onWaiveFine,
}) => {
  const [showValues, setShowValues] = useState<boolean>(true);
  const [selectedFilter, setSelectedFilter] = useState<FilterPeriod>('7dias');
  const [selectedProfitMonth, setSelectedProfitMonth] = useState<string>('ATUAL');
  const [showProfitModal, setShowProfitModal] = useState<boolean>(false);
  const [profitSearchQuery, setProfitSearchQuery] = useState<string>('');
  const [profitTypeFilter, setProfitTypeFilter] = useState<'TODOS' | 'MULTA' | 'JUROS_CONTRATO' | 'ROLAGEM' | 'PERDA'>('TODOS');
  const [profitSortOrder, setProfitSortOrder] = useState<'DESC' | 'ASC'>('DESC');
  const [profitViewMode, setProfitViewMode] = useState<'AGRUPADO' | 'LISTA'>('AGRUPADO');
  const [openCardInfo, setOpenCardInfo] = useState<'capital' | 'total' | 'atraso' | 'lucro' | null>(null);

  // Estado do Modal de Pagamento de Parcela de Brique no Dashboard
  const [briquePayingInstallment, setBriquePayingInstallment] = useState<{
    sale: BriqueSale;
    installment: BriqueSaleInstallment;
  } | null>(null);
  const [briquePaymentAmount, setBriquePaymentAmount] = useState<string>('');
  const [briquePaymentMethod, setBriquePaymentMethod] = useState<string>('PIX');
  const [briquePaymentDate, setBriquePaymentDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [briquePaymentNotes, setBriquePaymentNotes] = useState<string>('');

  const getFilterLabel = (filter: FilterPeriod) => {
    switch (filter) {
      case 'hoje':
        return 'Hoje';
      case '7dias':
        return '7 dias';
      case '15dias':
        return '15 dias';
      case '30dias':
        return '30 dias';
      case 'todos':
        return 'Todas';
      default:
        return filter;
    }
  };

  const currentAvatar = getAvatarById(selectedAvatarId);
  const [hoveredMonthIndex, setHoveredMonthIndex] = useState<number | null>(null);

  // Nome do usuário para a saudação (Prioriza o nome cadastrado no sistema)
  const displayName =
    userName?.trim() ||
    (userEmail ? userEmail.split('@')[0].replace(/[._-]/g, ' ') : 'Operador');
  const formattedUserName = displayName.charAt(0).toUpperCase() + displayName.slice(1);

  // Filtros de Empréstimos
  const activeLoans = loans.filter((l) => l.status === 'APROVADO');
  const finishedLoans = loans.filter((l) => l.status === 'QUITADO');

  // Total Emprestado (Bruto Histórico — ignora acordos substitutivos para evitar dupla contagem)
  const totalEmprestado = loans
    .filter((l) => !l.is_agreement && (l.status === 'APROVADO' || l.status === 'QUITADO' || l.status === 'RENEGOCIADO'))
    .reduce((acc, l) => acc + safeNumber(l.released_amount || l.requested_amount), 0);

  // Capital Girando (Dinheiro principal em aberto na rua - subtrai automaticamente ao dar baixa)
  let capitalGirando = 0;
  loans.forEach((loan) => {
    if (loan.status !== 'APROVADO') return;
    const isAgreement = Boolean(loan.is_agreement);
    const releasedAmount = isAgreement
      ? safeNumber(loan.capital_in_circulation || loan.released_amount || loan.requested_amount)
      : safeNumber(loan.released_amount || loan.requested_amount);
    if (!loan.installments || loan.installments.length === 0) {
      capitalGirando += releasedAmount;
      return;
    }

    const numInstallments = Math.max(1, loan.installments.length || loan.months || 1);
    const totalPayable = safeNumber(loan.total_payable, releasedAmount);
    const principalPerInst = releasedAmount / numInstallments;
    const agreementPrincipalRatio = totalPayable > 0 ? Math.min(1, releasedAmount / totalPayable) : 1;

    let loanPrincipalPaid = 0;
    loan.installments.forEach((inst) => {
      const paidVal = inst.status === 'PAGA'
        ? (inst.paid_amount && inst.paid_amount > 0 ? inst.paid_amount : inst.amount)
        : safeNumber(inst.paid_amount, 0);

      if (isAgreement) {
        if (paidVal > 0) {
          loanPrincipalPaid += paidVal * agreementPrincipalRatio;
        }
      } else if (inst.status === 'PAGA') {
        loanPrincipalPaid += principalPerInst;
      } else if (paidVal > 0) {
        loanPrincipalPaid += Math.min(principalPerInst, paidVal);
      }
    });

    const remainingPrincipalOnLoan = Math.max(0, releasedAmount - loanPrincipalPaid);
    capitalGirando += remainingPrincipalOnLoan;
  });

  // Total Contratado (com juros — ignora acordos substitutivos para evitar dupla contagem)
  const totalContratadoACompor = loans
    .filter((l) => !l.is_agreement && (l.status === 'APROVADO' || l.status === 'QUITADO' || l.status === 'RENEGOCIADO'))
    .reduce((acc, l) => acc + safeNumber(l.total_payable), 0);

  // Varredura Geral de Parcelas
  let totalRecebido = 0;
  let totalAReceber = 0;
  let totalEmAtrasoComEncargos = 0;
  let countAtrasadas = 0;
  const overdueLoanIds = new Set<string>();
  let meuLucroRealizado = 0;
  const monthlyProfitMap: Record<string, number> = {};

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const currentMonthKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const prevMonthObj = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const previousMonthKey = `${prevMonthObj.getFullYear()}-${String(prevMonthObj.getMonth() + 1).padStart(2, '0')}`;

  // Estrutura para os últimos 6 meses no gráfico
  const monthsData: { monthName: string; shortMonth: string; key: string; total: number; isCurrent: boolean }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const monthName = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
    const capitalizedMonth = monthName.charAt(0).toUpperCase() + monthName.slice(1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthsData.push({
      monthName: capitalizedMonth,
      shortMonth: capitalizedMonth,
      key,
      total: 0,
      isCurrent: i === 0,
    });
  }

  // Lista detalhada de cobranças unificadas (Empréstimos + Brique)
  const allInstallmentItems: DashboardCollectionItem[] = [];

  // Transações de Lucro para o Extrato Modal
  const profitTransactionsList: ProfitTransactionItem[] = [];

  // 1. Processar Parcelas de Empréstimos
  loans.forEach((loan) => {
    if (!loan.installments) return;
    const client = clients.find((c) => 
      (loan.client_id && c.id === loan.client_id) || 
      (loan.client_cpf && c.cpf?.replace(/\D/g, '') === loan.client_cpf?.replace(/\D/g, '')) ||
      (loan.client_name && c.name?.toLowerCase().trim() === loan.client_name?.toLowerCase().trim())
    );
    const resolvedClientName = loan.client_name || client?.name || (client as any)?.full_name || 'Cliente';
    const resolvedClientPhone = loan.client_phone || client?.whatsapp || client?.phone || '';

    const isAgreement = Boolean(loan.is_agreement);
    const numInstallments = Math.max(1, loan.installments.length || loan.months || 1);
    const releasedAmount = isAgreement
      ? safeNumber(loan.capital_in_circulation || loan.released_amount || loan.requested_amount)
      : safeNumber(loan.released_amount || loan.requested_amount);
    const totalPayable = safeNumber(loan.total_payable, releasedAmount);
    const principalPerInst = releasedAmount / numInstallments;
    const agreementPrincipalRatio = totalPayable > 0 ? Math.min(1, releasedAmount / totalPayable) : 1;
    const agreementProfitRatio = totalPayable > 0 ? Math.max(0, (totalPayable - releasedAmount) / totalPayable) : 0;

    let loanPrincipalPaid = 0;

    loan.installments.forEach((inst) => {
      const calc = calculateInstallmentOverdue(inst, settings, undefined, loan);
      const paidVal = inst.status === 'PAGA'
        ? (inst.paid_amount !== undefined && inst.paid_amount !== null && inst.paid_amount > 0 ? inst.paid_amount : inst.amount)
        : safeNumber(inst.paid_amount, 0);
      const finePaidVal = safeNumber(inst.fine_paid_amount, 0);
      const interestPaidVal = safeNumber(inst.interest_paid_amount, 0);
      const amountVal = safeNumber(inst.amount);

      if (isAgreement) {
        if (paidVal > 0) {
          loanPrincipalPaid += paidVal * agreementPrincipalRatio;
        }
      } else if (inst.status === 'PAGA') {
        loanPrincipalPaid += principalPerInst;
      } else if (paidVal > 0) {
        loanPrincipalPaid += Math.min(principalPerInst, paidVal);
      }

      // Total de entradas financeiras nesta parcela
      totalRecebido += paidVal + finePaidVal + interestPaidVal;

      // 1. Multa por Atraso Paga = 100% Lucro (apenas se efetivamente recebida)
      // 2. Juros de Rolagem/Renovação Pagos = 100% Lucro
      let profitFromInst = finePaidVal + interestPaidVal;

      // 3. Juros do Contrato em pagamentos de parcela
      if (paidVal > 0) {
        const contractProfit = isAgreement
          ? paidVal * agreementProfitRatio
          : Math.max(0, paidVal - principalPerInst);
        profitFromInst += contractProfit;
      }

      meuLucroRealizado += profitFromInst;

      if (profitFromInst > 0) {
        const dt = resolveReceiptDateTime(inst, loan, cashTransactions, today);
        const pMonthKey = dt.monthKey || currentMonthKey;
        monthlyProfitMap[pMonthKey] = (monthlyProfitMap[pMonthKey] || 0) + profitFromInst;

        const clientDisplayName = resolvedClientName;

        if (finePaidVal > 0) {
          profitTransactionsList.push({
            id: `${inst.id}_fine_${profitTransactionsList.length}`,
            timestamp: dt.timestamp + (inst.number * 10) + 2,
            date: dt.displayDate,
            time: dt.displayTime,
            dateTimeFormatted: dt.displayFull,
            dateStr: dt.dateStr,
            isToday: dt.isToday,
            isYesterday: dt.isYesterday,
            dateGroupKey: dt.dateGroupKey,
            dateGroupLabel: dt.dateGroupLabel,
            clientName: clientDisplayName,
            contractNumber: loan.contract_number || 'N/A',
            installmentNumber: inst.number,
            type: 'Multa de Atraso',
            typeCategory: 'MULTA',
            amount: finePaidVal,
            loanId: loan.id,
            installmentId: inst.id,
            monthKey: dt.monthKey,
          });
        }

        if (interestPaidVal > 0) {
          profitTransactionsList.push({
            id: `${inst.id}_interest_${profitTransactionsList.length}`,
            timestamp: dt.timestamp + (inst.number * 10) + 1,
            date: dt.displayDate,
            time: dt.displayTime,
            dateTimeFormatted: dt.displayFull,
            dateStr: dt.dateStr,
            isToday: dt.isToday,
            isYesterday: dt.isYesterday,
            dateGroupKey: dt.dateGroupKey,
            dateGroupLabel: dt.dateGroupLabel,
            clientName: clientDisplayName,
            contractNumber: loan.contract_number || 'N/A',
            installmentNumber: inst.number,
            type: 'Juros de Rolagem / Renovação',
            typeCategory: 'ROLAGEM',
            amount: interestPaidVal,
            monthKey: dt.monthKey,
          });
        }

        const contractProfit = Math.max(0, profitFromInst - finePaidVal - interestPaidVal);
        if (contractProfit > 0) {
          profitTransactionsList.push({
            id: `${inst.id}_contract_${profitTransactionsList.length}`,
            timestamp: dt.timestamp + (inst.number * 10),
            date: dt.displayDate,
            time: dt.displayTime,
            dateTimeFormatted: dt.displayFull,
            dateStr: dt.dateStr,
            isToday: dt.isToday,
            isYesterday: dt.isYesterday,
            dateGroupKey: dt.dateGroupKey,
            dateGroupLabel: dt.dateGroupLabel,
            clientName: clientDisplayName,
            contractNumber: loan.contract_number || 'N/A',
            installmentNumber: inst.number,
            type: 'Juros de Contrato',
            typeCategory: 'JUROS_CONTRATO',
            amount: contractProfit,
            monthKey: dt.monthKey,
          });
        }
      }

      if (loan.status === 'APROVADO' && inst.status !== 'PAGA' && inst.status !== 'CANCELADA') {
        totalAReceber += Math.max(0, amountVal - paidVal);
      }

      if (
        loan.status === 'APROVADO' &&
        (calc.generalDaysOverdue > 0 || calc.daysOverdue > 0 || inst.status === 'ATRASADA') &&
        inst.status !== 'PAGA' &&
        inst.status !== 'CANCELADA'
      ) {
        countAtrasadas++;
        overdueLoanIds.add(loan.id);
        const safeDue = safeNumber(calc.totalDue, amountVal - paidVal);
        totalEmAtrasoComEncargos += safeDue;
      }

      // Soma por mês somente parcelas pagas ou parcelas em aberto de contratos ativos
      if (inst.due_date && (inst.status === 'PAGA' || (loan.status === 'APROVADO' && inst.status !== 'CANCELADA'))) {
        const instMonthKey = inst.due_date.slice(0, 7);
        const monthItem = monthsData.find((m) => m.key === instMonthKey);
        if (monthItem) {
          if (inst.status === 'PAGA') {
            monthItem.total += paidVal || amountVal;
          } else {
            monthItem.total += amountVal;
          }
        }
      }

      // Se a parcela não está totalmente paga e pertence a um contrato ativo
      if (loan.status === 'APROVADO' && inst.status !== 'PAGA' && inst.status !== 'CANCELADA' && inst.due_date) {
        const dObj = parseDateSafely(inst.due_date) || new Date();
        const diffMs = dObj.getTime() - today.getTime();
        const diffDays = Math.ceil(diffMs / (1000 * 3600 * 24));
        const isGeneralOverdue = (calc.generalDaysOverdue > 0 || calc.daysOverdue > 0);
        const isFineOverdue = calc.daysOverdue > 0;
        const isToday = diffDays === 0;

        allInstallmentItems.push({
          id: `loan_${loan.id}_inst_${inst.id || inst.number}`,
          origin: 'EMPRESTIMO',
          clientName: resolvedClientName,
          clientPhone: resolvedClientPhone,
          contractOrCode: loan.contract_number,
          installmentNumber: inst.number,
          totalInstallmentsCount: numInstallments,
          dueDate: inst.due_date,
          dueDateObj: dObj,
          amount: amountVal,
          paidAmount: paidVal,
          totalDue: safeNumber(calc.totalDue, Math.max(0, amountVal - paidVal)),
          diffDaysFromToday: diffDays,
          daysOverdue: calc.daysOverdue,
          generalDaysOverdue: calc.generalDaysOverdue,
          isOverdue: isGeneralOverdue,
          isFineOverdue,
          isToday,
          loan,
          inst,
          calc,
          client,
        });
      }
    });

    // Se o empréstimo teve baixa por perda (PERDA), desconta o capital não recuperado do lucro
    if (loan.status === 'PERDA') {
      const lossCapital = Math.max(0, releasedAmount - loanPrincipalPaid);
      if (lossCapital > 0) {
        meuLucroRealizado -= lossCapital;

        const lossDt = resolveLossDateTime(loan, today);
        const lossMonthKey = lossDt.monthKey || currentMonthKey;

        monthlyProfitMap[lossMonthKey] = (monthlyProfitMap[lossMonthKey] || 0) - lossCapital;

        const clientDisplayName = resolvedClientName;

        profitTransactionsList.push({
          id: `${loan.id}_loss_${profitTransactionsList.length}`,
          timestamp: lossDt.timestamp,
          date: lossDt.displayDate,
          time: lossDt.displayTime,
          dateTimeFormatted: lossDt.displayFull,
          dateStr: lossDt.dateStr,
          isToday: lossDt.isToday,
          isYesterday: lossDt.isYesterday,
          dateGroupKey: lossDt.dateGroupKey,
          dateGroupLabel: lossDt.dateGroupLabel,
          clientName: clientDisplayName,
          contractNumber: loan.contract_number || 'N/A',
          installmentNumber: 0,
          type: 'Baixa por Perda (Dedução de Lucro)',
          typeCategory: 'PERDA',
          amount: -lossCapital,
          monthKey: lossDt.monthKey,
        });
      }
    }
  });

  // Ordenar lista de lucro inicialmente pelo timestamp do recebimento (mais recentes primeiro)
  profitTransactionsList.sort((a, b) => b.timestamp - a.timestamp);

  // 2. Processar Parcelas de Vendas do Brique (Produtos Parcelados / Carnê)
  briqueSales.forEach((sale) => {
    if (sale.status === 'CANCELADA' || !sale.installments || sale.installments.length === 0) return;

    const client = clients.find((c) => 
      (sale.client_id && c.id === sale.client_id) || 
      (sale.client_name && c.name?.toLowerCase().trim() === sale.client_name?.toLowerCase().trim())
    );
    const resolvedClientName = sale.client_name || client?.name || 'Cliente Brique';
    const resolvedClientPhone = sale.client_phone || client?.whatsapp || client?.phone || '';
    const totalInsts = sale.installments_count || sale.installments.length || 1;

    sale.installments.forEach((bInst) => {
      const isPaid = bInst.status === 'PAGA' || (bInst.paid_amount && bInst.paid_amount >= bInst.amount);
      if (isPaid || bInst.status === 'CANCELADA' || !bInst.due_date) return;

      const dObj = parseDateSafely(bInst.due_date) || new Date();
      const diffMs = dObj.getTime() - today.getTime();
      const diffDays = Math.ceil(diffMs / (1000 * 3600 * 24));
      const remainingAmount = Math.max(0, safeNumber(bInst.amount) - safeNumber(bInst.paid_amount, 0));
      const daysOverdue = diffDays < 0 ? Math.abs(diffDays) : 0;
      const isOverdue = daysOverdue > 0;
      const isToday = diffDays === 0;

      allInstallmentItems.push({
        id: `brq_inst_${sale.id}_${bInst.id || bInst.number}`,
        origin: 'BRIQUE',
        clientName: resolvedClientName,
        clientPhone: resolvedClientPhone,
        contractOrCode: sale.product_code ? `[${sale.product_code}] ${sale.product_name}` : sale.product_name,
        productName: sale.product_name,
        productCode: sale.product_code,
        installmentNumber: bInst.number,
        totalInstallmentsCount: totalInsts,
        dueDate: bInst.due_date,
        dueDateObj: dObj,
        amount: safeNumber(bInst.amount),
        paidAmount: safeNumber(bInst.paid_amount, 0),
        totalDue: remainingAmount,
        diffDaysFromToday: diffDays,
        daysOverdue,
        generalDaysOverdue: daysOverdue,
        isOverdue,
        isFineOverdue: false,
        isToday,
        sale,
        briqueInst: bInst,
        client,
      });
    });
  });

  // Ordenar todas as cobranças pela data de vencimento (as mais antigas/urgentes primeiro)
  allInstallmentItems.sort((a, b) => a.dueDateObj.getTime() - b.dueDateObj.getTime());

  // Função de formatação para exibir APENAS o nome do mês (sem o ano)
  const formatOnlyMonthName = (key: string) => {
    if (!key || !key.includes('-')) return key;
    const [, mStr] = key.split('-');
    const m = parseInt(mStr, 10) - 1;
    const dObj = new Date(2000, m, 1);
    const monthName = dObj.toLocaleDateString('pt-BR', { month: 'long' });
    return monthName.charAt(0).toUpperCase() + monthName.slice(1);
  };

  const availableProfitMonthsSet = new Set<string>();
  availableProfitMonthsSet.add(currentMonthKey);
  availableProfitMonthsSet.add(previousMonthKey);
  monthsData.forEach((m) => availableProfitMonthsSet.add(m.key));
  Object.keys(monthlyProfitMap).forEach((k) => availableProfitMonthsSet.add(k));

  const sortedProfitMonthKeys = Array.from(availableProfitMonthsSet).sort().reverse();

  let activeProfitKey = selectedProfitMonth;
  if (selectedProfitMonth === 'ATUAL') activeProfitKey = currentMonthKey;
  if (selectedProfitMonth === 'PREVIOUS') activeProfitKey = previousMonthKey;

  let displayedProfit = 0;
  let displayedProfitLabel = '';

  if (selectedProfitMonth === 'TODOS') {
    displayedProfit = meuLucroRealizado;
    displayedProfitLabel = 'Todo o Período';
  } else {
    displayedProfit = monthlyProfitMap[activeProfitKey] || 0;
    displayedProfitLabel = formatOnlyMonthName(activeProfitKey);
  }

  // Lucro total estimado
  const lucroTotalEstimado = Math.max(0, totalContratadoACompor - totalEmprestado);

  // Filtragem das Cobranças a Receber conforme Aba Selecionada
  const filteredInstallments = allInstallmentItems.filter((item) => {
    if (selectedFilter === 'hoje') {
      return item.diffDaysFromToday <= 0;
    } else if (selectedFilter === '7dias') {
      return item.diffDaysFromToday <= 7;
    } else if (selectedFilter === '15dias') {
      return item.diffDaysFromToday <= 15;
    } else if (selectedFilter === '30dias') {
      return item.diffDaysFromToday <= 30;
    }
    return true; // 'todos'
  });

  // Métricas do período selecionado (Unificado Empréstimos + Brique)
  const periodTotalReceber = filteredInstallments.reduce(
    (acc, item) => acc + safeNumber(item.totalDue, item.amount),
    0
  );

  const periodLucroEstimado = filteredInstallments.reduce((acc, item) => {
    if (item.origin === 'BRIQUE' && item.sale) {
      const profitPerInst = safeNumber(item.sale.net_profit || item.sale.gross_profit) / (item.totalInstallmentsCount || 1);
      return acc + profitPerInst;
    }
    if (item.loan && item.inst) {
      const totalLoanPayable = safeNumber(item.loan.total_payable, item.loan.amount);
      const totalReleased = safeNumber(item.loan.released_amount, item.loan.amount);
      const profitRatio = totalLoanPayable > 0 ? (totalLoanPayable - totalReleased) / totalLoanPayable : 0;
      return acc + safeNumber(item.inst.amount) * profitRatio;
    }
    return acc;
  }, 0);

  // Formatação segura de Moeda em Dark Mode
  const formatMoney = (val: number, colorClass: string = 'text-white') => {
    if (!showValues) {
      return <span className={`${colorClass} font-mono tracking-widest`}>R$ •••••</span>;
    }
    return (
      <span className={`${colorClass} font-mono`}>
        {safeNumber(val).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
      </span>
    );
  };

  // Maior valor do gráfico para escala das barras
  const maxMonthTotal = Math.max(...monthsData.map((m) => m.total), 1);

  // Abertura do Modal de Pagamento de Brique
  const handleOpenBriquePayment = (sale: BriqueSale, inst: BriqueSaleInstallment) => {
    const remaining = Math.max(0, safeNumber(inst.amount) - safeNumber(inst.paid_amount, 0));
    setBriquePayingInstallment({ sale, installment: inst });
    setBriquePaymentAmount(String(remaining > 0 ? remaining : inst.amount));
    setBriquePaymentDate(new Date().toISOString().slice(0, 10));
    setBriquePaymentMethod('PIX');
    setBriquePaymentNotes(`Pagamento parcela #${inst.number}/${sale.installments_count || sale.installments?.length || ''} - Brique`);
  };

  // Submissão do Pagamento de Brique
  const handleConfirmBriquePayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!briquePayingInstallment) return;

    const amount = safeNumber(parseFloat(String(briquePaymentAmount) || '0'));
    if (amount <= 0) {
      alert('Informe um valor de pagamento válido maior que zero.');
      return;
    }

    if (onPayBriqueInstallment) {
      onPayBriqueInstallment(briquePayingInstallment.sale.id, briquePayingInstallment.installment.id, {
        amountPaid: amount,
        paymentMethod: briquePaymentMethod,
        paymentDate: briquePaymentDate,
        notes: briquePaymentNotes.trim() || undefined,
      });
    }

    const { sale, installment } = briquePayingInstallment;
    setBriquePayingInstallment(null);

    if (sale.client_phone && confirm('Pagamento da parcela de Brique registrado com sucesso! Deseja enviar o comprovante de quitação para o cliente no WhatsApp?')) {
      const companyName = companySettings?.company_name || 'Alfa Juros / ForteCred';
      const receiptText = `✅ *COMPROVANTE DE PAGAMENTO DE PARCELA — BRIQUE*
🏢 *${companyName}*
----------------------------------------
👤 *Cliente:* ${sale.client_name}
📦 *Produto:* ${sale.product_name}
🔖 *Parcela:* #${installment.number}/${sale.installments_count || sale.installments?.length || ''}
💰 *Valor Pago:* R$ ${amount.toFixed(2)} (${briquePaymentMethod})
📅 *Data do Pagamento:* ${formatDateBR(briquePaymentDate)}
----------------------------------------
Obrigado pelo pagamento! Seu comprovante foi registrado no sistema.`;

      const phone = sale.client_phone.replace(/\D/g, '');
      const url = `https://wa.me/55${phone}?text=${encodeURIComponent(receiptText)}`;
      window.open(url, '_blank');
    }
  };

  // Enviar WhatsApp para devedor/cliente (Suporta Empréstimos e Brique)
  const handleWhatsAppClick = (item: DashboardCollectionItem) => {
    const clientName = item.clientName;
    const clientPhone = item.clientPhone;
    const companyName = companySettings?.company_name || 'Alfa Juros / ForteCred';
    const pixKey = companySettings?.pix_key || '';

    if (item.origin === 'BRIQUE') {
      const phone = clientPhone.replace(/\D/g, '');
      const num = item.installmentNumber;
      const totalNum = item.totalInstallmentsCount;
      const product = item.productName || item.contractOrCode;
      const value = item.totalDue.toFixed(2);
      const date = formatDateBR(item.dueDate);

      let text = '';
      if (item.daysOverdue > 0) {
        text = `⚠️ *LEMBRETE DE PARCELA EM ATRASO — BRIQUE*
🏢 *${companyName}*
----------------------------------------
Olá, *${clientName}*! Tudo bem?
Consta em nosso sistema uma parcela pendente referente à sua compra de *${product}*:

🔖 *Parcela:* #${num}/${totalNum}
📅 *Vencimento:* ${date} (*${item.daysOverdue} dias em atraso*)
💰 *Valor Atual:* R$ ${value}
${pixKey ? `🔑 *Chave PIX:* ${pixKey}\n` : ''}----------------------------------------
Por favor, entre em contato para confirmar a quitação ou nos enviar o comprovante. Obrigado!`;
      } else {
        text = `👋 *LEMBRETE DE VENCIMENTO DE PARCELA — BRIQUE*
🏢 *${companyName}*
----------------------------------------
Olá, *${clientName}*! Tudo bem?
Passando para lembrar da parcela da sua compra de *${product}*:

🔖 *Parcela:* #${num}/${totalNum}
📅 *Vencimento:* ${date}
💰 *Valor:* R$ ${value}
${pixKey ? `🔑 *Chave PIX:* ${pixKey}\n` : ''}----------------------------------------
Podemos enviar os dados da chave PIX para pagamento?`;
      }

      if (phone) {
        window.open(`https://wa.me/55${phone}?text=${encodeURIComponent(text)}`, '_blank');
      } else {
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
      }
      return;
    }

    // Origin === 'EMPRESTIMO'
    if (onOpenWhatsAppModal && item.loan && item.inst && item.calc) {
      onOpenWhatsAppModal({
        clientName,
        clientPhone,
        contractNumber: item.loan.contract_number,
        installmentNumber: item.inst.number,
        dueDate: item.inst.due_date,
        installmentAmount: item.calc.remainingPrincipal,
        totalDue: item.calc.totalDue,
        daysOverdue: item.calc.daysOverdue,
        dailyFine: item.calc.dailyFineTotal,
        monthlyInterest: item.calc.monthlyInterestTotal,
        initialTemplateType: item.calc.daysOverdue > 0 ? (item.calc.daysOverdue > 15 ? 'OVERDUE_NOTICE' : 'OVERDUE_FRIENDLY') : 'DUE_REMINDER',
      });
      return;
    }

    if (item.loan && item.inst && item.calc) {
      const phone = clientPhone.replace(/\D/g, '');
      const name = clientName;
      const num = item.inst.number;
      const contract = item.loan.contract_number;
      const value = item.calc.totalDue.toFixed(2);
      const date = formatDateBR(item.inst.due_date);

      let text = `Olá *${name}*, tudo bem?%0A%0A`;
      if (item.calc.daysOverdue > 0) {
        text += `Identificamos que a parcela #${num} do contrato *${contract}* (vencimento: ${date}) encontra-se em atraso há *${item.calc.daysOverdue} dias*.%0A%0AValor atualizado com encargos: *R$ ${value}*.%0A%0AFavor entrar em contato para regularização. Obrigado!`;
      } else {
        text += `Lembrete da parcela #${num} do seu contrato *${contract}* no valor de *R$ ${value}*, com vencimento em *${date}*.%0A%0APodemos enviar a chave PIX para pagamento?`;
      }

      if (phone) {
        window.open(`https://wa.me/55${phone}?text=${text}`, '_blank');
      } else {
        alert('Telefone do cliente não cadastrado!');
      }
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300 pb-12">
      {/* 1. TOPO: SAUDAÇÃO & AÇÕES (MANTENDO TEMA ESCURO DO APP) */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          {/* Avatar Doido Interativo */}
          <button
            onClick={onOpenAvatarModal}
            className="group relative flex items-center justify-center shrink-0 cursor-pointer transition-transform hover:scale-105 active:scale-95 focus:outline-none"
            title="Clique para trocar seu Avatar Doido!"
          >
            <div className={`w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-tr ${currentAvatar.gradient} border-2 ${currentAvatar.borderColor} flex items-center justify-center text-2xl sm:text-3xl shadow-xl ${currentAvatar.glowColor}`}>
              {currentAvatar.emoji}
            </div>
            <div className="absolute -bottom-1 -right-1 bg-cyan-500 text-slate-950 p-1 rounded-full shadow-lg border border-slate-900 group-hover:bg-yellow-400 transition-colors">
              <RefreshCw className="w-3 h-3 stroke-[2.5]" />
            </div>
          </button>

          <div>
            <p className="text-xs font-semibold text-slate-400">Bem-vindo de volta,</p>
            <h1 className="text-xl font-bold text-white flex items-center gap-1.5 mt-0.5">
              <span>{formattedUserName}</span>
              <span className="text-lg">👋</span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigateToTab('agreements')}
            className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-amber-300 flex items-center justify-center border border-slate-700/80 hover:border-amber-500/40 transition-all cursor-pointer shadow-sm active:scale-95 group"
            title="Acordos & Renegociações"
          >
            <Handshake className="w-5 h-5 text-amber-400 group-hover:scale-110 transition-transform" />
          </button>
          <button
            onClick={() => onNavigateToTab('simulator')}
            className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-cyan-300 flex items-center justify-center border border-slate-700/80 hover:border-cyan-500/40 transition-all cursor-pointer shadow-sm active:scale-95 group"
            title="Simulador de Empréstimos"
          >
            <Calculator className="w-5 h-5 text-cyan-400 group-hover:scale-110 transition-transform" />
          </button>
          <button
            onClick={() => onNavigateToTab('brique')}
            className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-amber-300 flex items-center justify-center border border-slate-700/80 hover:border-amber-500/40 transition-all cursor-pointer shadow-sm active:scale-95 group"
            title="Brique - Gestão de Produtos"
          >
            <ShoppingBag className="w-5 h-5 text-amber-400 group-hover:scale-110 transition-transform" />
          </button>
        </div>
      </div>

      {/* 2. AÇÕES RÁPIDAS: CRIAR CLIENTE E CRIAR EMPRÉSTIMO */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
        <button
          onClick={onNewClient}
          className="group relative bg-slate-900/90 hover:bg-slate-800/90 border border-emerald-500/40 hover:border-emerald-400/80 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl shadow-xl transition-all duration-200 flex items-center justify-center gap-2 sm:gap-3 text-white font-bold text-xs sm:text-base cursor-pointer active:scale-[0.99]"
        >
          <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center justify-center group-hover:scale-105 group-hover:bg-emerald-500/20 transition-all shrink-0">
            <UserPlus className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.2]" />
          </div>
          <span className="truncate">Criar novo cliente</span>
        </button>

        <button
          onClick={onNewLoan}
          className="group relative bg-slate-900/90 hover:bg-slate-800/90 border border-emerald-500/40 hover:border-emerald-400/80 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl shadow-xl transition-all duration-200 flex items-center justify-center gap-2 sm:gap-3 text-white font-bold text-xs sm:text-base cursor-pointer active:scale-[0.99]"
        >
          <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center justify-center group-hover:scale-105 group-hover:bg-emerald-500/20 transition-all shrink-0">
            <PlusCircle className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.2]" />
          </div>
          <span className="truncate">Criar novo empréstimo</span>
        </button>
      </div>

      {/* 3. CARD PRINCIPAL "RESUMO FINANCEIRO" (TEMA ESCURO DA FORTECRED) */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        {/* Topo do Card: Título + Botão de Olho */}
        <div className="flex items-center justify-between border-b border-slate-800/60 pb-3">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
            Resumo Financeiro
          </span>
          <button
            onClick={() => setShowValues(!showValues)}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-all border border-slate-700/50"
            title={showValues ? 'Ocultar valores' : 'Mostrar valores'}
          >
            {showValues ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          </button>
        </div>

        {/* Dashboard com 4 Indicadores */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {/* INDICADOR 1: MEU LUCRO (Visual Limpo e Elegante) */}
          <div className="col-span-2 sm:col-span-3 bg-gradient-to-r from-slate-950 via-slate-950 to-emerald-950/40 border border-emerald-500/30 p-4 sm:p-5 rounded-2xl space-y-4 relative overflow-hidden group">
            <div className="flex flex-wrap items-center justify-between gap-2 relative z-10">
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold text-slate-300 uppercase tracking-wider">
                  MEU LUCRO
                </span>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <button
                  onClick={() => setOpenCardInfo(openCardInfo === 'lucro' ? null : 'lucro')}
                  className="w-4 h-4 rounded-full text-slate-500 hover:text-emerald-400 hover:bg-emerald-500/10 flex items-center justify-center transition-colors cursor-pointer"
                  title="O que significa este indicador?"
                >
                  <Info className="w-3 h-3" />
                </button>
              </div>

              {/* Acumulado Total no canto direito */}
              <div className="flex items-center gap-2 bg-slate-900/90 border border-emerald-500/30 px-3 py-1.5 rounded-xl shadow-sm">
                <span className="text-xs text-slate-400 font-medium">Acumulado Total:</span>
                <span className="text-sm font-black text-emerald-400 font-mono">
                  {showValues ? `R$ ${safeNumber(meuLucroRealizado).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : 'R$ •••'}
                </span>
              </div>
            </div>

            {/* Abinha de Informação Sutil: Meu Lucro */}
            {openCardInfo === 'lucro' && (
              <div className="p-3 rounded-xl bg-slate-900/95 border border-emerald-500/40 text-xs text-emerald-200/90 space-y-1.5 relative z-20 shadow-lg animate-in fade-in slide-in-from-top-1 duration-200">
                <div className="flex items-center justify-between font-bold text-emerald-300 text-[11px] uppercase tracking-wide">
                  <span className="flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-emerald-400" />
                    Como é calculado o Lucro Realizado?
                  </span>
                  <button
                    onClick={() => setOpenCardInfo(null)}
                    className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="leading-relaxed text-slate-300">
                  É o <strong>lucro líquido efetivamente recebido e embolsado em caixa</strong>. Contabiliza o juro recebido de cada parcela após amortizar o principal de custo investido, além de juros de rolagem/renovação e multas de atraso efetivamente cobradas.
                </p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 relative z-10">
              <div>
                <div className="flex flex-wrap items-baseline gap-2">
                  <p className="text-2xl sm:text-3xl font-black text-emerald-400 font-mono tracking-tight">
                    {formatMoney(displayedProfit, 'text-emerald-400')}
                  </p>
                  <span className="text-xs font-extrabold text-emerald-300/90 bg-emerald-500/10 px-2.5 py-0.5 rounded-lg border border-emerald-500/20">
                    {displayedProfitLabel}
                  </span>
                </div>

                <div className="mt-1">
                  <button
                    onClick={() => setShowProfitModal(true)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
                  >
                    <span>Ver extrato</span>
                    <span className="text-sm">→</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Lucro Por Mês: Lista de meses sem o ano */}
            <div className="pt-3 border-t border-emerald-500/10 flex items-center gap-2 overflow-x-auto no-scrollbar relative z-10">
              <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider shrink-0">
                Lucro por Mês:
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {sortedProfitMonthKeys.slice(0, 8).map((mk) => {
                  const mVal = monthlyProfitMap[mk] || 0;
                  const isSelected = activeProfitKey === mk && selectedProfitMonth !== 'TODOS';
                  return (
                    <button
                      key={mk}
                      onClick={() => setSelectedProfitMonth(mk)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all border cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 font-bold shadow-sm'
                          : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-emerald-500/30'
                      }`}
                    >
                      <span className="text-slate-400">{formatOnlyMonthName(mk)}:</span>
                      <span className={mVal > 0 ? 'text-emerald-400 font-bold font-mono' : 'text-slate-500 font-mono'}>
                        {showValues ? `R$ ${safeNumber(mVal).toLocaleString('pt-BR', { minimumFractionDigits: 0 })}` : 'R$ •••'}
                      </span>
                    </button>
                  );
                })}

                <button
                  onClick={() => setSelectedProfitMonth('TODOS')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-all border cursor-pointer ${
                    selectedProfitMonth === 'TODOS'
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 font-bold shadow-sm'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-emerald-500/30'
                  }`}
                >
                  Todos os Meses
                </button>
              </div>
            </div>
          </div>

          {/* INDICADOR 2: CAPITAL GIRANDO */}
          <div className="bg-slate-950/70 border border-slate-800/90 p-3.5 rounded-xl space-y-2 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  CAPITAL GIRANDO
                </span>
                <button
                  onClick={() => setOpenCardInfo(openCardInfo === 'capital' ? null : 'capital')}
                  className="w-4 h-4 rounded-full text-slate-500 hover:text-blue-400 hover:bg-blue-500/10 flex items-center justify-center transition-colors cursor-pointer"
                  title="O que é Capital Girando?"
                >
                  <Info className="w-3 h-3" />
                </button>
              </div>
              <div className="w-6 h-6 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center shrink-0 border border-blue-500/20">
                <Wallet className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Abinha de Informação Sutil: Capital Girando */}
            {openCardInfo === 'capital' && (
              <div className="p-2.5 rounded-lg bg-blue-950/40 border border-blue-500/30 text-[11px] text-blue-200/90 space-y-1 shadow-md animate-in fade-in slide-in-from-top-1 duration-200">
                <div className="flex items-center justify-between font-bold text-blue-300 text-[10px] uppercase">
                  <span>Capital Girando</span>
                  <button onClick={() => setOpenCardInfo(null)} className="text-slate-400 hover:text-white">
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <p className="leading-relaxed text-slate-300">
                  É apenas o seu <strong>dinheiro de custo/bolso</strong> que está na rua sem o lucro (o saldo do principal que ainda falta os clientes devolverem).
                </p>
              </div>
            )}

            <div>
              <p className="text-lg sm:text-xl font-extrabold text-white font-mono leading-snug">
                {formatMoney(capitalGirando, 'text-white')}
              </p>
              <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                (dinheiro principal na rua)
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {activeLoans.length} {activeLoans.length === 1 ? 'empréstimo ativo' : 'empréstimos ativos'}
              </p>
            </div>
          </div>

          {/* INDICADOR 3: TOTAL A RECEBER */}
          <div className="bg-slate-950/70 border border-slate-800/90 p-3.5 rounded-xl space-y-2 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  TOTAL A RECEBER
                </span>
                <button
                  onClick={() => setOpenCardInfo(openCardInfo === 'total' ? null : 'total')}
                  className="w-4 h-4 rounded-full text-slate-500 hover:text-cyan-400 hover:bg-cyan-500/10 flex items-center justify-center transition-colors cursor-pointer"
                  title="O que é Total a Receber?"
                >
                  <Info className="w-3 h-3" />
                </button>
              </div>
              <div className="w-6 h-6 rounded-lg bg-cyan-500/10 text-cyan-400 flex items-center justify-center shrink-0 border border-cyan-500/20">
                <Clock className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Abinha de Informação Sutil: Total a Receber */}
            {openCardInfo === 'total' && (
              <div className="p-2.5 rounded-lg bg-cyan-950/40 border border-cyan-500/30 text-[11px] text-cyan-200/90 space-y-1 shadow-md animate-in fade-in slide-in-from-top-1 duration-200">
                <div className="flex items-center justify-between font-bold text-cyan-300 text-[10px] uppercase">
                  <span>Total a Receber</span>
                  <button onClick={() => setOpenCardInfo(null)} className="text-slate-400 hover:text-white">
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <p className="leading-relaxed text-slate-300">
                  É o <strong>montante total bruto previsto</strong> para entrar no seu caixa se todos pagarem as parcelas pendentes (Capital emprestado + Juros do Contrato).
                </p>
              </div>
            )}

            <div>
              <p className="text-lg sm:text-xl font-extrabold text-cyan-400 font-mono leading-snug">
                {formatMoney(totalAReceber, 'text-cyan-400')}
              </p>
              <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                {activeLoans.length} {activeLoans.length === 1 ? 'empréstimo ativo' : 'empréstimos ativos'}
              </p>
            </div>
          </div>

          {/* INDICADOR 4: EM ATRASO */}
          <div className={`col-span-2 sm:col-span-1 bg-slate-950/70 border p-3.5 rounded-xl space-y-2 flex flex-col justify-between transition-colors ${
            totalEmAtrasoComEncargos > 0 ? 'border-rose-500/40 bg-rose-950/10' : 'border-slate-800/90'
          }`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  EM ATRASO
                </span>
                <button
                  onClick={() => setOpenCardInfo(openCardInfo === 'atraso' ? null : 'atraso')}
                  className="w-4 h-4 rounded-full text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition-colors cursor-pointer"
                  title="O que é Em Atraso?"
                >
                  <Info className="w-3 h-3" />
                </button>
              </div>
              <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border ${
                totalEmAtrasoComEncargos > 0
                  ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                  : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
              }`}>
                {totalEmAtrasoComEncargos > 0 ? (
                  <AlertCircle className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
              </div>
            </div>

            {/* Abinha de Informação Sutil: Em Atraso */}
            {openCardInfo === 'atraso' && (
              <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-500/30 text-[11px] text-rose-200/90 space-y-1 shadow-md animate-in fade-in slide-in-from-top-1 duration-200">
                <div className="flex items-center justify-between font-bold text-rose-300 text-[10px] uppercase">
                  <span>Em Atraso</span>
                  <button onClick={() => setOpenCardInfo(null)} className="text-slate-400 hover:text-white">
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <p className="leading-relaxed text-slate-300">
                  É a <strong>soma das parcelas vencidas somadas às multas diárias acumuladas</strong> de todos os empréstimos em atraso.
                </p>
              </div>
            )}

            <div>
              <p className={`text-lg sm:text-xl font-extrabold font-mono leading-snug ${
                totalEmAtrasoComEncargos > 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}>
                {formatMoney(
                  totalEmAtrasoComEncargos,
                  totalEmAtrasoComEncargos > 0 ? 'text-rose-400' : 'text-emerald-400'
                )}
              </p>
              <p className={`text-[11px] font-medium mt-0.5 ${
                totalEmAtrasoComEncargos > 0 ? 'text-rose-400' : 'text-emerald-400/90'
              }`}>
                {`${overdueLoanIds.size} ${overdueLoanIds.size === 1 ? 'empréstimo atrasado' : 'empréstimos atrasados'}`}
              </p>
            </div>
          </div>
        </div>

        {/* Botão de Ação "Calendário de Cobranças" */}
        <button
          onClick={() => onNavigateToTab('collections')}
          className="w-full bg-slate-900/90 hover:bg-slate-800/90 border border-emerald-500/40 hover:border-emerald-400/80 active:scale-[0.99] text-white rounded-2xl p-4 flex items-center justify-between shadow-xl transition-all duration-200 group cursor-pointer mt-2"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center justify-center group-hover:scale-105 group-hover:bg-emerald-500/20 transition-all shrink-0">
              <Calendar className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div className="text-left">
              <p className="font-extrabold text-sm text-white leading-snug">
                Calendário de Cobranças
              </p>
              <p className="text-xs text-slate-400 font-medium">
                Ver vencimentos diários, pendências e calendário
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400 group-hover:text-emerald-300 transition-colors">
            <span>Acessar</span>
            <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </div>
        </button>
      </div>

      {/* 3. CARD RECEBIMENTOS (GRÁFICO DE LINHA/ÁREA MODERNO INTERATIVO) */}
      <FortecredReceiptsChart loans={loans} settings={settings} showValues={showValues} />

      {/* 4. SEÇÃO "COBRANÇAS A RECEBER" COM FILTROS DE PERÍODO (TEMA ESCURO) */}
      <div className="space-y-3">
        <h2 className="font-extrabold text-white text-lg px-1">
          Cobranças a receber
        </h2>

        {/* Abas de Filtros em Pill Scroll Horizontal */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 px-1">
          <button
            onClick={() => setSelectedFilter('hoje')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 ${
              selectedFilter === 'hoje'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700/80'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Hoje</span>
          </button>

          <button
            onClick={() => setSelectedFilter('7dias')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 ${
              selectedFilter === '7dias'
                ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20 font-black'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700/80'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>7 dias</span>
          </button>

          <button
            onClick={() => setSelectedFilter('15dias')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 ${
              selectedFilter === '15dias'
                ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20 font-black'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700/80'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>15 dias</span>
          </button>

          <button
            onClick={() => setSelectedFilter('30dias')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 ${
              selectedFilter === '30dias'
                ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20 font-black'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700/80'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>30 dias</span>
          </button>

          <button
            onClick={() => setSelectedFilter('todos')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 ${
              selectedFilter === 'todos'
                ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20 font-black'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700/80'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Todas</span>
          </button>
        </div>

        {/* Métricas Rápidas do Período Selecionado */}
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-slate-900/90 rounded-2xl p-4 border border-slate-800 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-slate-400">
                Total a receber · {getFilterLabel(selectedFilter)}
              </p>
              <p className="text-lg font-black text-white mt-0.5 font-mono">
                {formatMoney(periodTotalReceber, 'text-white')}
              </p>
            </div>
            <span className="px-2.5 py-1 bg-cyan-500/10 text-cyan-400 font-bold text-xs rounded-full border border-cyan-500/30">
              {filteredInstallments.length} parc.
            </span>
          </div>

          <div className="bg-slate-900/90 rounded-2xl p-4 border border-slate-800 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-slate-400">
                Lucro · {getFilterLabel(selectedFilter)}
              </p>
              <p className="text-lg font-black text-emerald-400 mt-0.5 font-mono">
                {formatMoney(periodLucroEstimado, 'text-emerald-400')}
              </p>
            </div>
            <div className="w-7 h-7 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center border border-emerald-500/20">
              <Coins className="w-4 h-4" />
            </div>
          </div>
        </div>

        {/* Lista de Cobranças do Período */}
        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="font-extrabold text-white text-sm">
              Cobranças · {getFilterLabel(selectedFilter)}
            </h3>
            <span className="w-6 h-6 rounded-full bg-cyan-500 text-slate-950 text-xs font-extrabold flex items-center justify-center">
              {filteredInstallments.length}
            </span>
          </div>

          {filteredInstallments.length === 0 ? (
            /* Estado Vazio "Tudo em dia!" */
            <div className="py-8 text-center space-y-2">
              <div className="w-16 h-16 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/20">
                <CheckCircle2 className="w-8 h-8 stroke-[2.5]" />
              </div>
              <h4 className="font-extrabold text-white text-base">Tudo em dia!</h4>
              <p className="text-xs text-slate-400 font-medium">
                Nenhuma cobrança pendente para {selectedFilter === 'hoje' ? 'hoje' : selectedFilter === 'todos' ? 'todo o período' : `os próximos ${getFilterLabel(selectedFilter)}`}.
              </p>
            </div>
          ) : (
            /* Lista de Itens de Cobrança */
            <div className="space-y-3">
              {filteredInstallments.map((item, index) => {
                const isBrique = item.origin === 'BRIQUE';
                const isGeneralOverdue = item.isOverdue;
                const isFineOverdue = item.isFineOverdue;
                const isToday = item.isToday;

                return (
                  <div
                    key={item.id || `${item.origin}_${index}`}
                    className={`p-3.5 rounded-xl bg-slate-950/60 hover:bg-slate-800/80 border transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                      isBrique
                        ? 'border-amber-500/30 hover:border-amber-500/50 bg-gradient-to-r from-amber-950/10 via-slate-950/60 to-slate-950/60'
                        : 'border-slate-800/80'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${
                          isBrique
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10'
                            : isGeneralOverdue
                            ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                            : isToday
                            ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                            : 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                        }`}
                        title={isBrique ? `Parcela de Venda Brique #${item.installmentNumber}` : `Parcela de Empréstimo #${item.installmentNumber}`}
                      >
                        {isBrique ? (
                          <div className="flex flex-col items-center">
                            <span className="text-[11px] leading-tight font-black">#{item.installmentNumber}</span>
                          </div>
                        ) : (
                          `#${item.installmentNumber}`
                        )}
                      </div>

                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-bold text-white text-sm leading-snug">
                            {item.clientName}
                          </p>
                          {isBrique && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-black border border-amber-500/40 uppercase tracking-wider">
                              <Package className="w-3 h-3 text-amber-400" /> Brique
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-slate-400 flex items-center gap-1.5 font-medium flex-wrap">
                          {isBrique ? (
                            <>
                              <span className="text-amber-200/90 font-semibold">{item.contractOrCode}</span>
                              <span>•</span>
                              <span>Parc. {item.installmentNumber}/{item.totalInstallmentsCount}</span>
                              <span>•</span>
                              <span>Venc: {formatDateBR(item.dueDate)}</span>
                            </>
                          ) : (
                            <>
                              <span>Contrato: {item.contractOrCode}</span>
                              <span>•</span>
                              <span>Venc: {formatDateBR(item.dueDate)}</span>
                            </>
                          )}
                        </p>

                        {/* Badges de Status */}
                        <div className="pt-0.5 flex items-center gap-1.5 flex-wrap">
                          {isBrique ? (
                            item.daysOverdue > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-400 text-[10px] font-extrabold border border-rose-500/30">
                                <ShieldAlert className="w-3 h-3" /> {item.daysOverdue}d em atraso
                              </span>
                            ) : item.isToday ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-400 text-[10px] font-extrabold border border-blue-500/30">
                                <Clock className="w-3 h-3" /> Vence Hoje
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-400 text-[10px] font-extrabold border border-cyan-500/30">
                                {item.diffDaysFromToday > 0 ? `Em ${item.diffDaysFromToday} dias` : `Vencida`}
                              </span>
                            )
                          ) : (
                            isFineOverdue && item.calc ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-400 text-[10px] font-extrabold border border-rose-500/30">
                                <ShieldAlert className="w-3 h-3" /> {item.calc.daysOverdue}d de multa ({item.calc.generalDaysOverdue}d vencido)
                              </span>
                            ) : (item.inst?.last_fine_paid_date || (item.calc && item.calc.finePaidDays > 0)) ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 text-[10px] font-extrabold border border-emerald-500/30">
                                <CheckCircle2 className="w-3 h-3" /> Multa Quitada ({item.calc?.generalDaysOverdue || 0}d vencido)
                              </span>
                            ) : isGeneralOverdue ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-400 text-[10px] font-extrabold border border-rose-500/30">
                                <ShieldAlert className="w-3 h-3" /> {item.generalDaysOverdue}d em atraso
                              </span>
                            ) : isToday ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-400 text-[10px] font-extrabold border border-blue-500/30">
                                <Clock className="w-3 h-3" /> Vence Hoje
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-400 text-[10px] font-extrabold border border-cyan-500/30">
                                {item.diffDaysFromToday > 0 ? `Em ${item.diffDaysFromToday} dias` : `Vencida (0d atraso)`}
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-2 border-t sm:border-t-0 border-slate-800 pt-2 sm:pt-0">
                      <div className="text-left sm:text-right">
                        <span className="text-[10px] font-medium text-slate-400 block">Valor a cobrar</span>
                        <span className={`text-base font-extrabold font-mono ${isBrique ? 'text-amber-300' : 'text-white'}`}>
                          {formatMoney(item.totalDue, isBrique ? 'text-amber-300' : 'text-white')}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap justify-end">
                        {!isBrique && isFineOverdue && item.calc && item.calc.dailyFineTotal > 0 && onWaiveFine && item.loan && item.inst && (
                          <button
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Deseja isentar a multa pendente de R$ ${safeNumber(item.calc?.dailyFineTotal).toFixed(2)} (${item.calc?.daysOverdue}d) da parcela #${item.installmentNumber} de ${item.clientName}? Pagamentos anteriores serão preservados.`
                                )
                              ) {
                                onWaiveFine(item.loan!.id, item.inst!.id);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30 font-bold text-xs transition-all cursor-pointer"
                            title="Isentar multa pendente desta parcela em atraso"
                          >
                            Isentar Multa
                          </button>
                        )}

                        <button
                          onClick={() => handleWhatsAppClick(item)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1 shadow-sm transition-all cursor-pointer"
                          title={isBrique ? 'Cobrar parcela do Brique via WhatsApp' : 'Cobrar empréstimo via WhatsApp'}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Cobrar</span>
                        </button>

                        {isBrique ? (
                          <button
                            onClick={() => item.sale && item.briqueInst && handleOpenBriquePayment(item.sale, item.briqueInst)}
                            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 active:bg-amber-700 text-white font-bold text-xs flex items-center gap-1 shadow-sm transition-all cursor-pointer"
                            title="Dar Baixa em Parcela do Brique"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                            <span>Pagamento</span>
                          </button>
                        ) : onOpenPaymentModal && item.inst && item.loan ? (
                          <button
                            onClick={() => onOpenPaymentModal(item.inst!, item.loan!)}
                            className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 active:bg-cyan-700 text-white font-bold text-xs flex items-center gap-1 shadow-sm transition-all cursor-pointer"
                            title="Dar Baixa / Receber Pagamento"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                            <span>Pagamento</span>
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* PAINEL CONSOLIDADO: EMPRÉSTIMOS + BRIQUE */}
      <div className="bg-[#0e1320] border border-slate-800/90 rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-black text-white uppercase tracking-wider">
                Resumo Geral Consolidado (Empréstimos + Brique)
              </h3>
              <p className="text-[10px] text-slate-400">
                Sincronia automática entre operação de crédito e revenda de produtos
              </p>
            </div>
          </div>

          <button
            onClick={() => onNavigateToTab('brique')}
            className="px-3 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 font-bold rounded-xl text-xs border border-emerald-500/30 transition-all cursor-pointer flex items-center gap-1.5 self-start sm:self-auto"
          >
            <ShoppingBag className="w-3.5 h-3.5" /> Acessar Módulo Brique
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Card Empréstimos */}
          <div className="bg-slate-950/80 border border-blue-500/30 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-blue-400 font-bold uppercase tracking-wider flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" /> Módulo Empréstimos
              </span>
              <span className="text-[10px] text-slate-500 font-mono">{activeLoans.length} ativos</span>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Capital Girando (na rua):</span>
                <span className="font-mono text-white font-bold">{formatMoney(capitalGirando)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Lucro Realizado Crédito:</span>
                <span className="font-mono text-emerald-400 font-bold">{formatMoney(meuLucroRealizado)}</span>
              </div>
            </div>
          </div>

          {/* Card Brique */}
          <div className="bg-slate-950/80 border border-emerald-500/30 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider flex items-center gap-1">
                <ShoppingBag className="w-3.5 h-3.5" /> Módulo Brique
              </span>
              <span className="text-[10px] text-slate-500 font-mono">{briqueProducts.length} produtos</span>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Capital em Estoque:</span>
                <span className="font-mono text-amber-400 font-bold">{formatMoney(calculateBriqueDashboardMetrics(briqueProducts, briqueSales).totalCapitalInvestedInStock)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Lucro Líquido Vendas:</span>
                <span className="font-mono text-emerald-400 font-bold">{formatMoney(calculateBriqueDashboardMetrics(briqueProducts, briqueSales).totalNetProfit)}</span>
              </div>
            </div>
          </div>

          {/* Card Consolidado Total */}
          <div className="bg-gradient-to-br from-slate-950 to-cyan-950/30 border border-cyan-500/40 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-cyan-300 font-black uppercase tracking-wider flex items-center gap-1">
                <Wallet className="w-3.5 h-3.5" /> Saldo & Lucro Total
              </span>
              <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-cyan-500/20 text-cyan-300">
                Integrado
              </span>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Saldo Geral no Caixa:</span>
                <span className="font-mono text-cyan-300 font-black">
                  {formatMoney(
                    cashTransactions.reduce((sum, t) => sum + (t.type === 'ENTRADA' ? t.amount : -t.amount), 0)
                  )}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Lucro Total Consolidado:</span>
                <span className="font-mono text-emerald-300 font-black">
                  {formatMoney(meuLucroRealizado + calculateBriqueDashboardMetrics(briqueProducts, briqueSales).totalNetProfit)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL DE EXTRATO DE LUCRO */}
      {showProfitModal && (() => {
        // Filtragem e Ordenação das Transações do Extrato de Lucro
        const filteredProfitList = profitTransactionsList
          .filter((item) => {
            if (profitTypeFilter !== 'TODOS' && item.typeCategory !== profitTypeFilter) {
              return false;
            }
            if (profitSearchQuery.trim()) {
              const query = profitSearchQuery.toLowerCase().trim();
              const matchesClient = item.clientName.toLowerCase().includes(query);
              const matchesContract = item.contractNumber.toLowerCase().includes(query);
              const matchesDate = item.dateTimeFormatted.toLowerCase().includes(query) || item.date.toLowerCase().includes(query);
              if (!matchesClient && !matchesContract && !matchesDate) return false;
            }
            return true;
          })
          .sort((a, b) => {
            if (profitSortOrder === 'DESC') {
              return b.timestamp - a.timestamp;
            } else {
              return a.timestamp - b.timestamp;
            }
          });

        const filteredProfitTotal = filteredProfitList.reduce((acc, item) => acc + item.amount, 0);
        const hasFiltersApplied = profitTypeFilter !== 'TODOS' || profitSearchQuery.trim().length > 0;

        // Agrupamento por Data para modo AGRUPADO
        const groupMap: Record<string, { key: string; label: string; date: string; total: number; items: ProfitTransactionItem[] }> = {};
        const groupOrder: string[] = [];

        filteredProfitList.forEach((item) => {
          const gKey = item.dateGroupKey || item.date;
          if (!groupMap[gKey]) {
            groupMap[gKey] = {
              key: gKey,
              label: item.dateGroupLabel || item.date,
              date: item.date,
              total: 0,
              items: [],
            };
            groupOrder.push(gKey);
          }
          groupMap[gKey].total += item.amount;
          groupMap[gKey].items.push(item);
        });

        const groupedProfitByDate = groupOrder.map((k) => groupMap[k]);

        const renderProfitItemCard = (item: ProfitTransactionItem) => (
          <div
            key={item.id}
            className={`p-3.5 rounded-xl bg-slate-950/60 border ${
              item.amount < 0 ? 'border-rose-500/30 bg-rose-950/10' : 'border-slate-800 hover:border-emerald-500/40 hover:bg-slate-900/80'
            } transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
          >
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-white text-sm tracking-tight">{item.clientName}</span>
                <span
                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded border ${
                    item.amount < 0
                      ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                      : item.typeCategory === 'MULTA'
                      ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                      : item.typeCategory === 'ROLAGEM'
                      ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
                      : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                  }`}
                >
                  {item.type}
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-400 flex-wrap font-medium">
                <span>
                  Contrato: <strong className="text-slate-300 font-mono">{item.contractNumber}</strong>
                </span>
                {item.installmentNumber > 0 && (
                  <>
                    <span>•</span>
                    <span>
                      Parc. <strong className="text-slate-300 font-mono">#{item.installmentNumber}</strong>
                    </span>
                  </>
                )}
                <span>•</span>
                {/* Badge de Horário / Data do Recebimento */}
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-mono border ${
                    item.isToday
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 font-bold'
                      : item.isYesterday
                      ? 'bg-amber-500/15 border-amber-500/30 text-amber-300 font-semibold'
                      : 'bg-slate-900 border-slate-700/80 text-slate-300 font-medium'
                  }`}
                  title="Horário e data exata do recebimento da parcela"
                >
                  <Clock className="w-3 h-3 text-[#00D26A] shrink-0" />
                  <span>{item.isToday ? 'Hoje' : item.isYesterday ? 'Ontem' : item.date}</span>
                  {item.time && (
                    <span className="text-[#00D26A] font-bold">às {item.time}</span>
                  )}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800/80">
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block font-semibold uppercase tracking-wider">
                  {item.amount < 0 ? 'Dedução' : 'Lucro Realizado'}
                </span>
                <span
                  className={`text-sm sm:text-base font-black font-mono ${
                    item.amount < 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {item.amount < 0
                    ? `- R$ ${Math.abs(item.amount).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                    : `+ R$ ${safeNumber(item.amount).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                </span>
              </div>
            </div>
          </div>
        );

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
              {/* Cabeçalho do Modal */}
              <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center shadow-inner">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-white">Extrato de Lucro Realizado</h3>
                    <p className="text-xs text-slate-400">
                      Organizado por data e horário de recebimento das parcelas
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowProfitModal(false)}
                  className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Resumo Financeiro do Extrato */}
              <div className="p-4 bg-slate-950/40 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-6 flex-wrap">
                  <div>
                    <span className="text-[11px] text-slate-400 font-medium block">Lucro Realizado Total</span>
                    <span className="text-xl sm:text-2xl font-black text-emerald-400 font-mono">
                      R$ {safeNumber(meuLucroRealizado).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  {hasFiltersApplied && (
                    <div className="border-l border-slate-800 pl-4">
                      <span className="text-[11px] text-emerald-400 font-medium block">Total no Filtro Atual</span>
                      <span className="text-lg font-black text-white font-mono">
                        R$ {safeNumber(filteredProfitTotal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-slate-400 font-medium block">Lançamentos</span>
                  <span className="text-xs font-bold text-slate-200 bg-slate-800 px-2.5 py-1 rounded-md border border-slate-700 inline-block">
                    {filteredProfitList.length} de {profitTransactionsList.length} registro(s)
                  </span>
                </div>
              </div>

              {/* Barra de Busca, Ordenação e Visualização */}
              <div className="p-3 sm:p-4 bg-slate-900/90 border-b border-slate-800 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
                {/* Campo de Busca */}
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={profitSearchQuery}
                    onChange={(e) => setProfitSearchQuery(e.target.value)}
                    placeholder="Buscar por cliente, contrato ou data..."
                    className="w-full bg-slate-950/70 border border-slate-800 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/50"
                  />
                  {profitSearchQuery && (
                    <button
                      onClick={() => setProfitSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs cursor-pointer"
                      title="Limpar busca"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Botões de Ordenação e Modo de Visualização */}
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Botão de Ordenação por Horário / Data */}
                  <button
                    onClick={() => setProfitSortOrder((prev) => (prev === 'DESC' ? 'ASC' : 'DESC'))}
                    className="px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
                    title={profitSortOrder === 'DESC' ? 'Mais recentes no topo' : 'Mais antigos no topo'}
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{profitSortOrder === 'DESC' ? 'Mais recentes 🔽' : 'Mais antigos 🔼'}</span>
                  </button>

                  {/* Alternador de Agrupamento por Data */}
                  <button
                    onClick={() => setProfitViewMode((prev) => (prev === 'AGRUPADO' ? 'LISTA' : 'AGRUPADO'))}
                    className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all border cursor-pointer ${
                      profitViewMode === 'AGRUPADO'
                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 shadow-sm'
                        : 'bg-slate-800/90 border-slate-700/80 text-slate-300 hover:bg-slate-700'
                    }`}
                    title="Alternar entre agrupado por data ou lista corrida"
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>{profitViewMode === 'AGRUPADO' ? 'Agrupado por dia' : 'Lista corrida'}</span>
                  </button>
                </div>
              </div>

              {/* Filtro por Categoria de Lucro */}
              <div className="px-4 py-2.5 bg-slate-950/20 border-b border-slate-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <span className="text-[11px] font-bold text-slate-400 shrink-0 mr-1 flex items-center gap-1">
                  <Filter className="w-3 h-3 text-slate-500" />
                  Tipo:
                </span>
                {[
                  { id: 'TODOS', label: 'Todos' },
                  { id: 'MULTA', label: 'Multas de Atraso' },
                  { id: 'JUROS_CONTRATO', label: 'Juros de Contrato' },
                  { id: 'ROLAGEM', label: 'Rolagem / Renovação' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setProfitTypeFilter(tab.id as any)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer border ${
                      profitTypeFilter === tab.id
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-bold'
                        : 'bg-slate-900/60 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Lista de Transações de Lucro */}
              <div className="p-4 overflow-y-auto space-y-4 flex-1 no-scrollbar">
                {filteredProfitList.length === 0 ? (
                  <div className="py-12 text-center space-y-3">
                    <DollarSign className="w-10 h-10 text-slate-600 mx-auto" />
                    <p className="text-sm text-slate-400 font-medium">
                      {hasFiltersApplied
                        ? 'Nenhum lançamento encontrado para os filtros selecionados.'
                        : 'Nenhum lançamento de lucro registrado até o momento.'}
                    </p>
                    {hasFiltersApplied && (
                      <button
                        onClick={() => {
                          setProfitSearchQuery('');
                          setProfitTypeFilter('TODOS');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-emerald-400 font-bold hover:bg-slate-700 cursor-pointer"
                      >
                        Limpar Filtros
                      </button>
                    )}
                  </div>
                ) : profitViewMode === 'AGRUPADO' ? (
                  /* Visualização Agrupada por Data */
                  groupedProfitByDate.map((group) => (
                    <div key={group.key} className="space-y-2">
                      {/* Cabeçalho do Dia */}
                      <div className="sticky top-0 z-10 py-1.5 px-3 rounded-lg bg-slate-900/95 border border-slate-800 backdrop-blur-md flex items-center justify-between shadow-sm">
                        <div className="flex items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-xs font-black text-white">{group.label}</span>
                          <span className="text-[10px] text-slate-400 bg-slate-800 px-2 py-0.5 rounded-full font-medium">
                            {group.items.length} {group.items.length === 1 ? 'recebimento' : 'recebimentos'}
                          </span>
                        </div>
                        <span className="text-xs font-mono font-bold text-emerald-400">
                          Total Dia: + R$ {safeNumber(group.total).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </span>
                      </div>

                      {/* Lançamentos do Dia */}
                      <div className="space-y-2 pl-1 sm:pl-2">
                        {group.items.map((item) => renderProfitItemCard(item))}
                      </div>
                    </div>
                  ))
                ) : (
                  /* Visualização em Lista Corrida */
                  <div className="space-y-2.5">
                    {filteredProfitList.map((item) => renderProfitItemCard(item))}
                  </div>
                )}
              </div>

              {/* Rodapé do Modal */}
              <div className="p-4 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">
                  Mostrando {filteredProfitList.length} lançamento(s) organizado(s)
                </span>
                <button
                  onClick={() => setShowProfitModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  Fechar Extrato
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal de Dar Baixa em Parcela de Brique */}
      {briquePayingInstallment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-gradient-to-r from-amber-950/30 to-slate-900">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-white text-base">Receber Parcela · Brique</h3>
                  <p className="text-xs text-slate-400 font-medium">Baixa no carnê de venda de produto</p>
                </div>
              </div>
              <button
                onClick={() => setBriquePayingInstallment(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmBriquePayment} className="p-5 space-y-4">
              {/* Card de Resumo da Parcela */}
              <div className="p-3.5 rounded-xl bg-slate-950/60 border border-amber-500/20 space-y-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400 font-medium">Cliente:</span>
                  <span className="text-white font-bold">{briquePayingInstallment.sale.client_name}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400 font-medium">Produto:</span>
                  <span className="text-amber-300 font-semibold">{briquePayingInstallment.sale.product_name}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400 font-medium">Parcela:</span>
                  <span className="text-slate-200 font-bold">
                    #{briquePayingInstallment.installment.number} de {briquePayingInstallment.sale.installments_count || briquePayingInstallment.sale.installments?.length || 1}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400 font-medium">Vencimento:</span>
                  <span className="text-slate-200 font-medium">{formatDateBR(briquePayingInstallment.installment.due_date)}</span>
                </div>
                <div className="flex justify-between items-center text-xs border-t border-slate-800 pt-1.5 mt-1">
                  <span className="text-slate-400 font-medium">Valor da Parcela:</span>
                  <span className="text-emerald-400 font-mono font-black text-sm">
                    R$ {safeNumber(briquePayingInstallment.installment.amount).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {/* Valor Pago */}
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Valor Pago (R$) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm font-mono font-bold">
                    R$
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={briquePaymentAmount}
                    onChange={(e) => setBriquePaymentAmount(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-white font-mono font-bold focus:border-amber-500 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {/* Método de Pagamento */}
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                    Forma de Pagamento
                  </label>
                  <select
                    value={briquePaymentMethod}
                    onChange={(e) => setBriquePaymentMethod(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none transition-colors"
                  >
                    <option value="PIX">PIX</option>
                    <option value="DINHEIRO">Dinheiro</option>
                    <option value="CARTAO_CREDITO">Cartão de Crédito</option>
                    <option value="CARTAO_DEBITO">Cartão de Débito</option>
                    <option value="TRANSFERENCIA">Transferência / TED</option>
                  </select>
                </div>

                {/* Data do Pagamento */}
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                    Data do Recebimento
                  </label>
                  <input
                    type="date"
                    required
                    value={briquePaymentDate}
                    onChange={(e) => setBriquePaymentDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              {/* Observações */}
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Observações / Comprovante (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ex: Pago via PIX pelo comprador"
                  value={briquePaymentNotes}
                  onChange={(e) => setBriquePaymentNotes(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-600 focus:border-amber-500 focus:outline-none transition-colors"
                />
              </div>

              {/* Botões de Ação */}
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setBriquePayingInstallment(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-white font-bold text-xs transition-all shadow-lg shadow-amber-500/20 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Confirmar Recebimento</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
