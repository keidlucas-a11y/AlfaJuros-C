import React, { useState } from 'react';
import {
  DollarSign,
  Plus,
  FileText,
  Calculator,
  CheckCircle2,
  XCircle,
  ClipboardList,
  Search,
  MoreVertical,
  ChevronDown,
  ChevronUp,
  Calendar,
  Eye,
  Edit3,
  AlertTriangle,
  Trash2,
  X,
  MessageSquare,
  RotateCcw,
  UserX,
  Check,
  Phone,
  RefreshCw,
  Handshake,
  ShieldCheck,
} from 'lucide-react';
import { Loan, Installment, OverdueSettings, RoleType, CompanySettings } from '../types/fortecred';
import { calculateInstallmentOverdue, formatDateBR, safeNumber } from '../lib/fortecredCalculations';
import { FortecredLoanAgreementModal } from './FortecredLoanAgreementModal';
import { FortecredDeleteLoanModal, DeleteLoanActionResult } from './FortecredDeleteLoanModal';

interface FortecredLoansViewProps {
  loans: Loan[];
  role: RoleType;
  settings: OverdueSettings;
  companySettings?: CompanySettings;
  operatorEmail?: string;
  onOpenNewLoanModal: () => void;
  onOpenContractModal: (loan: Loan) => void;
  onOpenOverdueBreakdown: (inst: Installment, loan: Loan) => void;
  onOpenPaymentModal: (inst: Installment, loan: Loan) => void;
  onApproveLoan: (loanId: string) => void;
  onRejectLoan: (loanId: string) => void;
  onDeleteLoan?: (loanId: string, reason?: string) => Promise<DeleteLoanActionResult | void>;
  onQuitLoan?: (loanId: string, discount: number, paymentMethod: string) => void;
  onLossLoan?: (loanId: string, reason: string) => void;
  onReactivateLoan?: (loanId: string) => void;
  onUpdateLoan?: (loan: Loan) => void;
  onRenegotiateLoan?: (
    loanId: string,
    newAmount: number,
    newMonths: number,
    newRate: number,
    firstDueDate: string,
    periodicity: 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL',
    downPayment: number,
    downPaymentMethod: string,
    notes: string
  ) => void;
  onConfirmAgreement?: (agreementData: {
    originalLoan: Loan;
    newAgreementAmount: number;
    capitalInCirculation: number;
    installmentsCount: number;
    periodicity: 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL';
    firstDueDate: string;
    downPayment: number;
    downPaymentMethod: string;
    customInstallments: { number: number; dueDate: string; amount: number }[];
    notes: string;
  }) => void;
  onOpenWhatsAppModal?: (data: { clientPhone: string; clientName: string; message: string }) => void;
}

export const FortecredLoansView: React.FC<FortecredLoansViewProps> = ({
  loans,
  role,
  settings,
  companySettings,
  operatorEmail,
  onOpenNewLoanModal,
  onOpenContractModal,
  onOpenOverdueBreakdown,
  onOpenPaymentModal,
  onApproveLoan,
  onRejectLoan,
  onDeleteLoan,
  onQuitLoan,
  onLossLoan,
  onReactivateLoan,
  onUpdateLoan,
  onRenegotiateLoan,
  onConfirmAgreement,
  onOpenWhatsAppModal,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'EM_ABERTO' | 'QUITADO' | 'ATRASADO' | 'PERDA' | 'RENEGOCIADO' | 'ACORDOS'>('TODOS');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [expandedLoanId, setExpandedLoanId] = useState<string | null>(null);
  const [actionMenuOpenId, setActionMenuOpenId] = useState<string | null>(null);

  // Modais
  const [detailsModalLoan, setDetailsModalLoan] = useState<Loan | null>(null);
  const [lossModalLoan, setLossModalLoan] = useState<Loan | null>(null);
  const [lossReasonText, setLossReasonText] = useState('');
  const [agreementModalLoan, setAgreementModalLoan] = useState<Loan | null>(null);
  
  const [editModalLoan, setEditModalLoan] = useState<Loan | null>(null);
  const [editForm, setEditForm] = useState<{
    client_name: string;
    client_cpf: string;
    released_amount: number | string;
    interest_rate: number | string;
    months: number | string;
    periodicity: Loan['periodicity'];
    interest_type: 'PRICE' | 'SAC' | 'SIMPLES';
    first_due_date: string;
    overdue_daily_fine: number | string;
    overdue_monthly_interest: number | string;
    status: Loan['status'];
    purpose: string;
    observations: string;
    recalculate_installments: boolean;
  }>({
    client_name: '',
    client_cpf: '',
    released_amount: 0,
    interest_rate: 35,
    months: 1,
    periodicity: 'MENSAL' as Loan['periodicity'],
    interest_type: 'SIMPLES' as 'PRICE' | 'SAC' | 'SIMPLES',
    first_due_date: new Date().toISOString().split('T')[0],
    overdue_daily_fine: 10,
    overdue_monthly_interest: 35,
    status: 'APROVADO' as Loan['status'],
    purpose: 'Empréstimo Pessoal',
    observations: '',
    recalculate_installments: true,
  });

  const [quitModalLoan, setQuitModalLoan] = useState<Loan | null>(null);
  const [quitDiscount, setQuitDiscount] = useState<number | string>(0);
  const [quitPaymentMethod, setQuitPaymentMethod] = useState<string>('PIX');

  const [renegotiateModalLoan, setRenegotiateModalLoan] = useState<Loan | null>(null);
  const [renegForm, setRenegForm] = useState<{
    newAmount: number | string;
    newRate: number | string;
    newMonths: number | string;
    periodicity: 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL';
    downPayment: number | string;
    downPaymentMethod: string;
    firstDueDate: string;
    notes: string;
  }>({
    newAmount: 0,
    newRate: 0,
    newMonths: 1,
    periodicity: 'MENSAL' as 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL',
    downPayment: 0,
    downPaymentMethod: 'PIX',
    firstDueDate: new Date().toISOString().split('T')[0],
    notes: '',
  });

  // Simulação em tempo real para edição do empréstimo
  const editSimResult = React.useMemo(() => {
    const amount = Number(editForm.released_amount) || 0;
    const rate = Number(editForm.interest_rate) || 0;
    const months = Math.max(1, Number(editForm.months) || 1);
    const type = editForm.interest_type || 'SIMPLES';

    if (amount <= 0) {
      return { totalPayable: 0, installmentValue: 0, totalInterest: 0 };
    }

    let totalPayable = 0;
    let installmentValue = 0;

    if (type === 'SIMPLES') {
      const totalInterest = amount * (rate / 100);
      totalPayable = amount + totalInterest;
      installmentValue = totalPayable / months;
      return { totalPayable, installmentValue, totalInterest };
    } else if (type === 'PRICE') {
      const r = rate / 100;
      if (r === 0) {
        totalPayable = amount;
        installmentValue = amount / months;
      } else {
        installmentValue = (amount * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
        totalPayable = installmentValue * months;
      }
      return { totalPayable, installmentValue, totalInterest: Math.max(0, totalPayable - amount) };
    } else {
      // SAC
      const amort = amount / months;
      const firstInst = amort + amount * (rate / 100);
      const lastInst = amort + amort * (rate / 100);
      const avgInst = (firstInst + lastInst) / 2;
      totalPayable = avgInst * months;
      installmentValue = avgInst;
      return { totalPayable, installmentValue, totalInterest: Math.max(0, totalPayable - amount) };
    }
  }, [editForm.released_amount, editForm.interest_rate, editForm.months, editForm.interest_type]);

  // Abrir Modal de Edição com dados preenchidos
  const handleOpenEditLoan = (loan: Loan) => {
    const firstInst = (loan.installments || [])[0];
    const initialDueDate =
      firstInst?.due_date ||
      loan.start_date ||
      (loan.created_at ? loan.created_at.split('T')[0] : new Date().toISOString().split('T')[0]);

    setEditModalLoan(loan);
    setEditForm({
      client_name: loan.client_name || '',
      client_cpf: loan.client_cpf || '',
      released_amount: loan.released_amount || loan.requested_amount || 0,
      interest_rate: loan.interest_rate ?? 35,
      months: loan.months || (loan.installments && loan.installments.length > 0 ? loan.installments.length : 1),
      periodicity: (loan.periodicity as Loan['periodicity']) || 'MENSAL',
      interest_type: (loan.interest_type as 'PRICE' | 'SAC' | 'SIMPLES') || 'SIMPLES',
      first_due_date: initialDueDate,
      overdue_daily_fine: loan.overdue_daily_fine ?? 10,
      overdue_monthly_interest: loan.overdue_monthly_interest ?? 35,
      status: loan.status || 'APROVADO',
      purpose: loan.purpose || 'Empréstimo Pessoal',
      observations: loan.observations || '',
      recalculate_installments: true,
    });
    setActionMenuOpenId(null);
  };

  // Helper para abrir Modal de Renegociação preenchendo automaticamente o Saldo Devedor em Aberto
  const handleOpenRenegotiationModal = (loan: Loan) => {
    const openInsts = (loan.installments || []).filter((i) => i.status !== 'PAGA' && i.status !== 'CANCELADA');
    const openBalanceSum = openInsts.reduce((acc, i) => acc + (i.amount || 0), 0);
    const initialAmount = openBalanceSum > 0 ? openBalanceSum : (loan.released_amount || 0);
    const initialMonths = openInsts.length > 0 ? openInsts.length : (loan.months || 1);

    setRenegotiateModalLoan(loan);
    setRenegForm({
      newAmount: initialAmount,
      newRate: loan.interest_rate || 0,
      newMonths: initialMonths,
      periodicity: loan.periodicity || 'MENSAL',
      downPayment: 0,
      downPaymentMethod: 'PIX',
      firstDueDate: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setActionMenuOpenId(null);
  };

  const [deleteConfirmLoan, setDeleteConfirmLoan] = useState<Loan | null>(null);
  const [editingNotesInline, setEditingNotesInline] = useState(false);
  const [inlineNotesText, setInlineNotesText] = useState('');

  const canDeleteLoan =
    Boolean(onDeleteLoan) && (role === 'ADMIN' || role === 'GERENTE' || role === 'OPERADOR');

  // Helper para identificar se um empréstimo possui alguma parcela em atraso
  const isLoanOverdue = (loan: Loan): boolean => {
    if (loan.status !== 'APROVADO') return false;
    if (!loan.installments || loan.installments.length === 0) return false;
    return loan.installments.some((inst) => {
      if (inst.status === 'PAGA' || inst.status === 'CANCELADA') return false;
      const calc = calculateInstallmentOverdue(inst, settings, undefined, loan);
      return calc.daysOverdue > 0;
    });
  };

  // Métricas para os Cards KPI
  const totalLoansCount = loans.length;
  const totalAmountSum = loans.reduce((acc, l) => acc + (l.released_amount || l.requested_amount || 0), 0);
  const openLoansCount = loans.filter((l) => l.status === 'APROVADO' || l.status === 'EM_ANALISE').length;
  const overdueLoansCount = loans.filter((l) => l.status !== 'QUITADO' && l.status !== 'PERDA' && isLoanOverdue(l)).length;

  // Filtragem
  const filteredLoans = loans.filter((loan) => {
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchName = loan.client_name?.toLowerCase().includes(term);
      const matchCpf = loan.client_cpf?.includes(term);
      const matchContract = loan.contract_number?.toLowerCase().includes(term);
      if (!matchName && !matchCpf && !matchContract) return false;
    }

    if (statusFilter === 'EM_ABERTO') {
      if (loan.status !== 'APROVADO' && loan.status !== 'EM_ANALISE') return false;
    } else if (statusFilter === 'QUITADO') {
      if (loan.status !== 'QUITADO') return false;
    } else if (statusFilter === 'ATRASADO') {
      if (loan.status === 'QUITADO' || loan.status === 'PERDA' || loan.status === 'RENEGOCIADO' || !isLoanOverdue(loan)) return false;
    } else if (statusFilter === 'PERDA') {
      if (loan.status !== 'PERDA') return false;
    } else if (statusFilter === 'RENEGOCIADO') {
      if (loan.status !== 'RENEGOCIADO') return false;
    } else if (statusFilter === 'ACORDOS') {
      if (!loan.is_agreement) return false;
    }

    if (startDate) {
      const loanDate = loan.start_date || loan.created_at || '';
      if (loanDate && loanDate.substring(0, 10) < startDate) return false;
    }
    if (endDate) {
      const loanDate = loan.start_date || loan.created_at || '';
      if (loanDate && loanDate.substring(0, 10) > endDate) return false;
    }

    return true;
  });

  // Abrir Modal de Detalhes
  const handleOpenDetailsModal = (loan: Loan) => {
    setDetailsModalLoan(loan);
    setEditingNotesInline(false);
    setInlineNotesText(loan.observations || '');
    setActionMenuOpenId(null);
  };

  // Abrir Baixa por Perda Modal
  const handleOpenLossModal = (loan: Loan) => {
    setLossModalLoan(loan);
    setLossReasonText(loan.loss_reason || '');
  };

  // Confirmar Baixa por Perda
  const handleConfirmLoss = () => {
    if (lossModalLoan && onLossLoan) {
      onLossLoan(lossModalLoan.id, lossReasonText);
      setLossModalLoan(null);
      if (detailsModalLoan?.id === lossModalLoan.id) {
        setDetailsModalLoan({
          ...detailsModalLoan,
          status: 'PERDA',
          loss_reason: lossReasonText,
          observations: lossReasonText ? `Baixa por perda: ${lossReasonText}` : detailsModalLoan.observations,
        });
      }
    }
  };

  // Salvar Edição de Empréstimo
  const handleSaveEditLoan = () => {
    if (!editModalLoan || !onUpdateLoan) return;

    const numAmount = Number(editForm.released_amount) || 0;
    const numRate = Number(editForm.interest_rate) || 0;
    const numMonths = Math.max(1, Number(editForm.months) || 1);

    if (numAmount <= 0) {
      alert('Por favor, informe um valor principal válido maior que zero.');
      return;
    }

    let updatedInstallments = editModalLoan.installments || [];

    if (editForm.recalculate_installments) {
      const [startYear, startMonth, startDay] = (editForm.first_due_date || new Date().toISOString().split('T')[0])
        .split('-')
        .map(Number);

      const paidInstallments = updatedInstallments.filter((i) => i.status === 'PAGA');
      const paidCount = paidInstallments.length;

      const remainingMonths = Math.max(1, numMonths - paidCount);
      const paidTotalAmount = paidInstallments.reduce((acc, p) => acc + (p.paid_amount || p.amount || 0), 0);
      const remainingTotal = Math.max(0, editSimResult.totalPayable - paidTotalAmount);
      const remainingInstallmentValue = remainingMonths > 0 ? remainingTotal / remainingMonths : editSimResult.installmentValue;

      const newGenerated: Installment[] = [];

      // Preserva parcelas que já foram pagas anteriormente
      paidInstallments.forEach((p) => newGenerated.push(p));

      // Gera/recalcula as parcelas em aberto
      for (let i = 0; i < (paidCount > 0 ? remainingMonths : numMonths); i++) {
        const parcelNumber = paidCount + i + 1;
        const dueDate = new Date(startYear, startMonth - 1, startDay);

        if (editForm.periodicity === 'DIARIO') {
          dueDate.setDate(dueDate.getDate() + (paidCount + i));
        } else if (editForm.periodicity === 'SEMANAL') {
          dueDate.setDate(dueDate.getDate() + (paidCount + i) * 7);
        } else if (editForm.periodicity === 'QUINZENAL') {
          dueDate.setDate(dueDate.getDate() + (paidCount + i) * 15);
        } else {
          dueDate.setMonth(dueDate.getMonth() + (paidCount + i));
        }

        const yyyy = dueDate.getFullYear();
        const mm = String(dueDate.getMonth() + 1).padStart(2, '0');
        const dd = String(dueDate.getDate()).padStart(2, '0');
        const formattedDueDate = `${yyyy}-${mm}-${dd}`;

        newGenerated.push({
          id: `inst_${Date.now()}_${parcelNumber}_${Math.floor(Math.random() * 1000)}`,
          loan_id: editModalLoan.id,
          number: parcelNumber,
          due_date: formattedDueDate,
          amount: paidCount > 0 ? remainingInstallmentValue : editSimResult.installmentValue,
          paid_amount: 0,
          status: 'EM_ABERTO',
        });
      }

      updatedInstallments = newGenerated;
    }

    const updated: Loan = {
      ...editModalLoan,
      client_name: editForm.client_name || editModalLoan.client_name,
      client_cpf: editForm.client_cpf ?? editModalLoan.client_cpf,
      released_amount: numAmount,
      requested_amount: numAmount,
      interest_rate: numRate,
      months: numMonths,
      periodicity: editForm.periodicity,
      interest_type: editForm.interest_type,
      total_payable: editSimResult.totalPayable,
      monthly_payment: editSimResult.installmentValue,
      status: editForm.status,
      purpose: editForm.purpose || editModalLoan.purpose,
      overdue_daily_fine: Number(editForm.overdue_daily_fine) || 0,
      overdue_monthly_interest: Number(editForm.overdue_monthly_interest) || 0,
      observations: editForm.observations,
      installments: updatedInstallments,
    };

    onUpdateLoan(updated);
    setEditModalLoan(null);
    if (detailsModalLoan?.id === updated.id) {
      setDetailsModalLoan(updated);
    }
  };

  // Confirmar Quitação Total
  const handleConfirmQuit = () => {
    if (quitModalLoan && onQuitLoan) {
      const numDiscount = quitDiscount === '' ? 0 : Number(quitDiscount);
      onQuitLoan(quitModalLoan.id, numDiscount, quitPaymentMethod);
      setQuitModalLoan(null);
      if (detailsModalLoan?.id === quitModalLoan.id) {
        setDetailsModalLoan({ ...detailsModalLoan, status: 'QUITADO' });
      }
    }
  };

  // Confirmar Renegociação
  const handleConfirmRenegotiate = () => {
    if (renegotiateModalLoan && onRenegotiateLoan) {
      const numNewAmount = renegForm.newAmount === '' ? 0 : Number(renegForm.newAmount);
      const numNewMonths = Math.max(1, renegForm.newMonths === '' ? 1 : Number(renegForm.newMonths));
      const numNewRate = renegForm.newRate === '' ? 0 : Number(renegForm.newRate);
      const numDownPayment = renegForm.downPayment === '' ? 0 : Number(renegForm.downPayment);

      onRenegotiateLoan(
        renegotiateModalLoan.id,
        numNewAmount,
        numNewMonths,
        numNewRate,
        renegForm.firstDueDate,
        renegForm.periodicity,
        numDownPayment,
        renegForm.downPaymentMethod,
        renegForm.notes
      );
      setRenegotiateModalLoan(null);
      setDetailsModalLoan(null);
    }
  };

  // Salvar Notas Inline
  const handleSaveInlineNotes = () => {
    if (detailsModalLoan && onUpdateLoan) {
      const updated = { ...detailsModalLoan, observations: inlineNotesText };
      onUpdateLoan(updated);
      setDetailsModalLoan(updated);
      setEditingNotesInline(false);
    }
  };

  // Enviar Situação via WhatsApp
  const handleSendSituationWhatsApp = (loan: Loan) => {
    if (!onOpenWhatsAppModal) return;
    const openInsts = (loan.installments || []).filter((i) => i.status !== 'PAGA');
    const msg = `Olá *${loan.client_name}*, referente ao seu Contrato *#${loan.contract_number}* na AlfaJuros:\n` +
      `• Valor Contratado: R$ ${loan.released_amount.toFixed(2)}\n` +
      `• Parcelas Restantes: ${openInsts.length} de ${loan.installments?.length || 0}\n` +
      `• Status: ${loan.status}\n\n` +
      `Qualquer dúvida entre em contato conosco!`;

    onOpenWhatsAppModal({
      clientPhone: loan.client_phone || '',
      clientName: loan.client_name,
      message: msg,
    });
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* 1. Header do Módulo */}
      <div className="space-y-1">
        <h1 className="text-2xl font-black text-white tracking-tight">Empréstimos</h1>
        <p className="text-xs text-slate-400 font-medium">
          {totalLoansCount} {totalLoansCount === 1 ? 'empréstimo' : 'empréstimos'} ·{' '}
          <span className="font-mono text-slate-300 font-bold">
            {totalAmountSum.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} total
          </span>
        </p>
      </div>

      {/* 2. Botão de Ação "Novo Empréstimo" */}
      {(role === 'ADMIN' || role === 'GERENTE' || role === 'OPERADOR') && (
        <button
          onClick={onOpenNewLoanModal}
          className="w-full py-3.5 bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black rounded-2xl text-sm transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer active:scale-[0.99]"
        >
          <Plus className="w-5 h-5 stroke-[3]" />
          <span>Novo Empréstimo</span>
        </button>
      )}

      {/* 3. Cards KPI de Resumo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg">
          <div className="space-y-1">
            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
              TOTAL DE EMPRÉSTIMOS
            </span>
            <span className="text-2xl font-black text-white font-mono">{totalLoansCount}</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <ClipboardList className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg">
          <div className="space-y-1">
            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
              EMPRÉSTIMOS ABERTOS
            </span>
            <span className="text-2xl font-black text-white font-mono">{openLoansCount}</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <ClipboardList className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg">
          <div className="space-y-1">
            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
              EMPRÉSTIMOS ATRASADOS
            </span>
            <span className="text-2xl font-black text-rose-400 font-mono">{overdueLoansCount}</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 4. Barra de Busca e Filtros */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 bg-[#0f1422] p-3 rounded-2xl border border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[180px] sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por cliente, CPF ou contrato..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto py-1">
            <button
              onClick={() => setStatusFilter('TODOS')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                statusFilter === 'TODOS'
                  ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                  : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
              }`}
            >
              Todos
            </button>

            <button
              onClick={() => setStatusFilter('EM_ABERTO')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                statusFilter === 'EM_ABERTO'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                  : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-blue-400"></span>
              Em Aberto
            </button>

            <button
              onClick={() => setStatusFilter('QUITADO')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                statusFilter === 'QUITADO'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-500/20'
                  : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
              Quitados
            </button>

            <button
              onClick={() => setStatusFilter('ATRASADO')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                statusFilter === 'ATRASADO'
                  ? 'bg-rose-600 text-white shadow-md shadow-rose-500/20'
                  : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-rose-400"></span>
              Atrasados
            </button>

            <button
              onClick={() => setStatusFilter('ACORDOS')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                statusFilter === 'ACORDOS'
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20 font-black'
                  : 'bg-slate-950 text-amber-400/80 border border-amber-500/30 hover:text-amber-300'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-amber-400"></span>
              Acordos / Renegociações
            </button>

            <button
              onClick={() => setStatusFilter('RENEGOCIADO')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                statusFilter === 'RENEGOCIADO'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-500/20'
                  : 'bg-slate-950 text-purple-300/80 border border-purple-500/30 hover:text-purple-200'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-purple-400"></span>
              Substituídos
            </button>

            <button
              onClick={() => setStatusFilter('PERDA')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                statusFilter === 'PERDA'
                  ? 'bg-rose-900 text-rose-200 border border-rose-600 shadow-md shadow-rose-950/50'
                  : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-rose-500"></span>
              Baixa por Perda
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 text-xs text-slate-400 font-medium border-t lg:border-t-0 pt-2 lg:pt-0 border-slate-800">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
          />
          <span>até</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
          />
        </div>
      </div>

      {/* 5. Tabela de Empréstimos */}
      <div className="bg-[#0f1422] border border-slate-800/90 rounded-2xl shadow-xl overflow-hidden">
        <div className="grid grid-cols-12 px-5 py-3.5 border-b border-slate-800/80 text-xs font-bold text-slate-400 uppercase tracking-wider bg-slate-950/50">
          <div className="col-span-5 sm:col-span-5">Cliente</div>
          <div className="col-span-3 sm:col-span-3 text-left sm:text-center">Valor</div>
          <div className="col-span-2 sm:col-span-2 text-center">Status</div>
          <div className="col-span-2 text-right">Ações</div>
        </div>

        <div className="divide-y divide-slate-800/60">
          {filteredLoans.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-xs italic">
              Nenhum empréstimo encontrado para os filtros selecionados.
            </div>
          ) : (
            filteredLoans.map((loan) => {
              const isExpanded = expandedLoanId === loan.id;
              const isMenuOpen = actionMenuOpenId === loan.id;
              const isOverdue = isLoanOverdue(loan);
              const isRenegotiated =
                loan.observations?.toLowerCase().includes('renegociad') ||
                loan.installments?.some((i) => i.id?.includes('inst_reneg_'));

              let statusBadgeText = 'ABERTO';
              let statusBadgeStyle = 'bg-blue-500/20 text-blue-300 border-blue-500/30';

              if (loan.status === 'QUITADO') {
                statusBadgeText = 'QUITADO';
                statusBadgeStyle = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
              } else if (loan.status === 'RENEGOCIADO') {
                statusBadgeText = 'RENEGOCIADO';
                statusBadgeStyle = 'bg-purple-500/20 text-purple-300 border-purple-500/40';
              } else if (loan.status === 'PERDA') {
                statusBadgeText = 'BAIXA POR PERDA';
                statusBadgeStyle = 'bg-rose-900/40 text-rose-400 border-rose-700/50';
              } else if (loan.status === 'REJEITADO') {
                statusBadgeText = 'REJEITADO';
                statusBadgeStyle = 'bg-rose-500/20 text-rose-300 border-rose-500/30';
              } else if (loan.status === 'EM_ANALISE') {
                statusBadgeText = 'EM ANÁLISE';
                statusBadgeStyle = 'bg-amber-500/20 text-amber-300 border-amber-500/30';
              } else if (isOverdue) {
                statusBadgeText = 'ATRASADO';
                statusBadgeStyle = 'bg-rose-500/20 text-rose-300 border-rose-500/30';
              }

              return (
                <React.Fragment key={loan.id}>
                  <div className="grid grid-cols-12 px-5 py-4 items-center text-xs hover:bg-slate-900/50 transition-colors">
                    {/* Cliente */}
                    <div className="col-span-5 sm:col-span-5 flex items-center gap-2">
                      <button
                        onClick={() => setExpandedLoanId(isExpanded ? null : loan.id)}
                        className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white transition-colors cursor-pointer"
                        title="Expandir parcelas"
                      >
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                      <div
                        className="cursor-pointer group"
                        onClick={() => handleOpenDetailsModal(loan)}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-extrabold text-white text-sm group-hover:text-emerald-400 transition-colors">
                            {loan.client_name}
                          </p>
                          {loan.is_agreement && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/40 uppercase tracking-wider flex items-center gap-1">
                              <Handshake className="w-2.5 h-2.5 text-amber-400" />
                              ACORDO
                            </span>
                          )}
                          {loan.status === 'RENEGOCIADO' && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-purple-500/20 text-purple-300 border border-purple-500/40 uppercase tracking-wider flex items-center gap-1">
                              <RefreshCw className="w-2.5 h-2.5 text-purple-400" />
                              SUBSTITUÍDO
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                          {loan.contract_number} • CPF: {loan.client_cpf}
                          {loan.original_contract_number && (
                            <span className="text-amber-400 ml-1">
                              (Ref: #{loan.original_contract_number})
                            </span>
                          )}
                          {loan.renegotiated_to_contract_number && (
                            <span className="text-purple-400 ml-1">
                              (Acordo: #{loan.renegotiated_to_contract_number})
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Valor */}
                    <div className="col-span-3 sm:col-span-3 text-left sm:text-center">
                      <span className="font-mono font-black text-white text-sm">
                        {(loan.total_payable || loan.released_amount || loan.requested_amount || 0).toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })}
                      </span>
                      <p className="text-[10px] text-slate-400 font-mono">
                        {loan.months}x de R$ {(loan.monthly_payment || 0).toFixed(2)}
                      </p>
                    </div>

                    {/* Status */}
                    <div className="col-span-2 sm:col-span-2 flex justify-center">
                      <span
                        className={`px-3 py-1 rounded-full text-[10px] font-extrabold border ${statusBadgeStyle} uppercase tracking-wider`}
                      >
                        {statusBadgeText}
                      </span>
                    </div>

                    {/* Ações (Lixeira discreta + Menu ...) */}
                    <div className="col-span-2 text-right relative flex items-center justify-end gap-1.5">
                      {canDeleteLoan && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActionMenuOpenId(null);
                            setDeleteConfirmLoan(loan);
                          }}
                          className="p-2 bg-slate-900/90 hover:bg-rose-950/70 text-slate-400 hover:text-rose-400 rounded-xl border border-slate-800 hover:border-rose-500/40 transition-colors cursor-pointer"
                          title="Excluir empréstimo"
                          aria-label={`Excluir empréstimo ${loan.contract_number || loan.client_name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setActionMenuOpenId(isMenuOpen ? null : loan.id)}
                        className="p-2 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white rounded-xl border border-slate-800 transition-colors cursor-pointer"
                        title="Opções do Contrato"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {/* Dropdown conforme imagem enviada */}
                      {isMenuOpen && (
                        <div className="absolute right-0 top-10 z-30 w-56 bg-[#0d121f] border border-slate-800/90 rounded-2xl shadow-2xl p-1.5 space-y-1 text-xs animate-in fade-in zoom-in-95 duration-150">
                          <button
                            onClick={() => handleOpenDetailsModal(loan)}
                            className="w-full text-left px-3 py-2 text-slate-100 hover:bg-slate-800/80 rounded-xl flex items-center gap-2 cursor-pointer font-extrabold"
                          >
                            <Eye className="w-4 h-4 text-emerald-400" />
                            <span>Ver detalhes</span>
                          </button>

                          <button
                            onClick={() => {
                              handleOpenEditLoan(loan);
                            }}
                            className="w-full text-left px-3 py-2 text-slate-100 hover:bg-slate-800/80 rounded-xl flex items-center gap-2 cursor-pointer font-extrabold"
                          >
                            <Edit3 className="w-4 h-4 text-emerald-400" />
                            <span>Editar empréstimo</span>
                          </button>

                          {loan.status !== 'QUITADO' && loan.status !== 'RENEGOCIADO' && (
                            <button
                              onClick={() => {
                                setAgreementModalLoan(loan);
                                setActionMenuOpenId(null);
                              }}
                              className="w-full text-left px-3 py-2 text-amber-400 hover:bg-amber-950/40 rounded-xl flex items-center gap-2 cursor-pointer font-black"
                            >
                              <Handshake className="w-4 h-4 text-amber-400" />
                              <span>Fazer Acordo / Renegociar</span>
                            </button>
                          )}

                          {loan.status !== 'PERDA' && loan.status !== 'QUITADO' && loan.status !== 'RENEGOCIADO' && onQuitLoan && (
                            <button
                              onClick={() => {
                                setQuitModalLoan(loan);
                                setActionMenuOpenId(null);
                              }}
                              className="w-full text-left px-3 py-2 text-emerald-400 hover:bg-emerald-950/40 rounded-xl flex items-center gap-2 cursor-pointer font-extrabold"
                            >
                              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                              <span>Quitar empréstimo</span>
                            </button>
                          )}

                          {loan.status !== 'PERDA' && loan.status !== 'QUITADO' && loan.status !== 'RENEGOCIADO' && onLossLoan && (
                            <button
                              onClick={() => {
                                handleOpenLossModal(loan);
                                setActionMenuOpenId(null);
                              }}
                              className="w-full text-left px-3 py-2 text-rose-400 hover:bg-rose-950/40 rounded-xl flex items-center gap-2 cursor-pointer font-extrabold"
                            >
                              <AlertTriangle className="w-4 h-4 text-rose-400" />
                              <span>Dar baixa por perda</span>
                            </button>
                          )}

                          {loan.status === 'PERDA' && onReactivateLoan && (
                            <button
                              onClick={() => {
                                onReactivateLoan(loan.id);
                                setActionMenuOpenId(null);
                              }}
                              className="w-full text-left px-3 py-2 text-cyan-400 hover:bg-cyan-950/40 rounded-xl flex items-center gap-2 cursor-pointer font-extrabold"
                            >
                              <RefreshCw className="w-4 h-4 text-cyan-400" />
                              <span>Reativar empréstimo</span>
                            </button>
                          )}

                          {canDeleteLoan && (
                            <button
                              onClick={() => {
                                setDeleteConfirmLoan(loan);
                                setActionMenuOpenId(null);
                              }}
                              className="w-full text-left px-3 py-2 text-rose-500 hover:bg-rose-950/40 rounded-xl flex items-center gap-2 cursor-pointer font-extrabold border-t border-slate-800/80 pt-1.5"
                            >
                              <Trash2 className="w-4 h-4 text-rose-500" />
                              <span>Excluir</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Parcelas Expandidas */}
                  {isExpanded && (
                    <div className="bg-slate-950/90 px-6 py-4 border-t border-b border-slate-800/80 space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-black text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" /> Cronograma de Amortização
                        </h4>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {loan.installments?.filter((i) => i.status === 'PAGA').length || 0} de{' '}
                          {loan.installments?.length || 0} parcelas pagas
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
                        {loan.installments?.map((inst) => {
                          const overdueCalc = calculateInstallmentOverdue(inst, settings, undefined, loan);
                          const isInstOverdue = overdueCalc.daysOverdue > 0 && inst.status !== 'PAGA';

                          return (
                            <div
                              key={inst.id}
                              className={`p-3 rounded-xl border text-xs flex flex-col justify-between space-y-2 ${
                                inst.status === 'PAGA'
                                  ? 'bg-emerald-950/20 border-emerald-500/30'
                                  : isInstOverdue
                                  ? 'bg-rose-950/20 border-rose-500/40'
                                  : 'bg-slate-900 border-slate-800'
                              }`}
                            >
                              <div className="flex justify-between items-start">
                                <div>
                                  <span className="font-bold text-white">Parcela #{inst.number}</span>
                                  <p className="text-[10px] text-slate-400 font-mono">
                                    Venc: {formatDateBR(inst.due_date)}
                                  </p>
                                </div>

                                <span
                                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                                    inst.status === 'PAGA'
                                      ? 'bg-emerald-500/20 text-emerald-400'
                                      : isInstOverdue
                                      ? 'bg-rose-500/20 text-rose-400'
                                      : 'bg-cyan-500/20 text-cyan-300'
                                  }`}
                                >
                                  {inst.status === 'PAGA'
                                    ? 'PAGA'
                                    : isInstOverdue
                                    ? `${overdueCalc.daysOverdue}d ATRASO`
                                    : 'ABERTA'}
                                </span>
                              </div>

                              <div className="flex justify-between items-end pt-1 border-t border-slate-800/80">
                                <div>
                                  <span className="text-[10px] text-slate-500 block">Total a Pagar</span>
                                  <span
                                    className={`font-mono font-bold ${
                                      isInstOverdue ? 'text-rose-400' : 'text-cyan-400'
                                    }`}
                                  >
                                    {overdueCalc.totalDue.toLocaleString('pt-BR', {
                                      style: 'currency',
                                      currency: 'BRL',
                                    })}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1">
                                  {isInstOverdue && (
                                    <button
                                      onClick={() => onOpenOverdueBreakdown(inst, loan)}
                                      className="p-1 text-cyan-400 hover:text-white cursor-pointer"
                                      title="Ver Memória do Atraso"
                                    >
                                      <Calculator className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  {inst.status !== 'PAGA' && (
                                    <button
                                      onClick={() => onOpenPaymentModal(inst, loan)}
                                      className="px-2.5 py-1 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold rounded-lg text-[10px] cursor-pointer"
                                    >
                                      Receber
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-5 py-3 bg-slate-950/80 border-t border-slate-800/80 text-center text-xs text-slate-500 font-medium">
          {filteredLoans.length} {filteredLoans.length === 1 ? 'empréstimo' : 'empréstimos'}
        </div>
      </div>

      {/* ========================================================= */}
      {/* MODAL 1: DETALHES DO EMPRÉSTIMO (COMO NA IMAGEM ENVIADA)  */}
      {/* ========================================================= */}
      {detailsModalLoan && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-[#0b0f19] border border-slate-800 rounded-3xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl space-y-4 p-5 sm:p-6 text-slate-200">
            {/* Header do Modal */}
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                  <Eye className="w-4 h-4" />
                </div>
                <h3 className="text-lg font-black text-white">Detalhes do Empréstimo</h3>
              </div>
              <button
                onClick={() => setDetailsModalLoan(null)}
                className="p-1.5 rounded-full bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Card do Cliente */}
            <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between cursor-pointer hover:border-slate-700 transition-colors">
              <div>
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  CLIENTE
                </span>
                <span className="text-base font-black text-white">{detailsModalLoan.client_name}</span>
                <p className="text-xs text-slate-400 font-mono">CPF: {detailsModalLoan.client_cpf}</p>
              </div>
              <span className="text-slate-500 font-black text-lg">›</span>
            </div>

            {/* Grid de Informações Financeiras */}
            <div className="grid grid-cols-2 gap-2.5">
              {/* Valor Principal */}
              <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-3.5 space-y-1">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  VALOR PRINCIPAL
                </span>
                <span className="text-base font-black text-white font-mono">
                  {(detailsModalLoan.released_amount || detailsModalLoan.requested_amount || 0).toLocaleString(
                    'pt-BR',
                    { style: 'currency', currency: 'BRL' }
                  )}
                </span>
              </div>

              {/* Frequência */}
              <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-3.5 space-y-1">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  FREQUÊNCIA
                </span>
                <span className="text-base font-black text-white capitalize">
                  {detailsModalLoan.periodicity ? detailsModalLoan.periodicity.toLowerCase() : 'Mensal'}
                </span>
              </div>

              {/* Juros */}
              <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-3.5 space-y-1">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  JUROS
                </span>
                <span className="text-base font-black text-white font-mono">
                  {detailsModalLoan.interest_rate}% ({detailsModalLoan.interest_type ? detailsModalLoan.interest_type.toLowerCase() : 'simples'})
                </span>
              </div>

              {/* Parcelas */}
              <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-3.5 space-y-1">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  PARCELAS
                </span>
                <span className="text-base font-black text-white font-mono">{detailsModalLoan.months}x</span>
              </div>

              {/* Status */}
              <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-3.5 space-y-1">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  STATUS
                </span>
                <div>
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                      detailsModalLoan.status === 'QUITADO'
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : detailsModalLoan.status === 'PERDA'
                        ? 'bg-rose-900/40 text-rose-400 border border-rose-700/50'
                        : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                    }`}
                  >
                    {detailsModalLoan.status === 'PERDA' ? 'PERDA' : detailsModalLoan.status}
                  </span>
                </div>
              </div>

              {/* Início */}
              <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-3.5 space-y-1">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  INÍCIO
                </span>
                <span className="text-base font-black text-white font-mono">
                  {formatDateBR(detailsModalLoan.start_date || detailsModalLoan.created_at)}
                </span>
              </div>
            </div>

            {/* Mora */}
            <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-3.5 space-y-1">
              <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                MORA
              </span>
              <span className="text-sm font-extrabold text-white">
                {isLoanOverdue(detailsModalLoan) ? 'Em atraso sujeita a encargos' : 'Sem mora'}
              </span>
            </div>

            {/* Botões de Ação Principais (Conforme a imagem) */}
            <div className="space-y-2.5 pt-2">
              {/* Botão 1: Editar empréstimo */}
              <button
                onClick={() => {
                  handleOpenEditLoan(detailsModalLoan);
                }}
                className="w-full py-3 bg-[#0d121f] hover:bg-slate-800 text-white font-bold rounded-2xl text-xs border border-slate-700 flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-md"
              >
                <Edit3 className="w-4 h-4 text-emerald-400" />
                <span>Editar empréstimo</span>
              </button>

              {/* Botão 2: Quitar empréstimo */}
              {detailsModalLoan.status !== 'QUITADO' && (
                <button
                  onClick={() => {
                    setQuitModalLoan(detailsModalLoan);
                    setQuitDiscount(0);
                  }}
                  className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-2xl text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-500/20 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Quitar empréstimo</span>
                </button>
              )}

              {/* Botão 3: Excluir empréstimo */}
              {canDeleteLoan && (
                <button
                  onClick={() => {
                    setDeleteConfirmLoan(detailsModalLoan);
                  }}
                  className="w-full py-3 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 hover:text-white font-bold rounded-2xl text-xs border border-rose-800/60 flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-rose-950/30"
                >
                  <Trash2 className="w-4 h-4 text-rose-400" />
                  <span>Excluir empréstimo</span>
                </button>
              )}

              {/* Links de Renegociação e Perda */}
              <div className="text-center space-y-2 pt-1">
                {detailsModalLoan.status !== 'QUITADO' && (
                  <p className="text-xs text-slate-400">
                    Não consegue pagar?{' '}
                    <button
                      onClick={() => handleOpenRenegotiationModal(detailsModalLoan)}
                      className="text-emerald-400 font-extrabold underline hover:text-emerald-300 transition-colors cursor-pointer"
                    >
                      → Renegociar dívida
                    </button>
                  </p>
                )}

                {detailsModalLoan.status === 'PERDA' ? (
                  <p className="text-xs text-slate-400">
                    Cliente reapareceu?{' '}
                    <button
                      onClick={() => {
                        if (onReactivateLoan) {
                          onReactivateLoan(detailsModalLoan.id);
                          setDetailsModalLoan({ ...detailsModalLoan, status: 'APROVADO' });
                        }
                      }}
                      className="text-emerald-400 font-extrabold underline hover:text-emerald-300 transition-colors cursor-pointer"
                    >
                      → Reativar empréstimo
                    </button>
                  </p>
                ) : (
                  detailsModalLoan.status !== 'QUITADO' && (
                    <p className="text-xs text-slate-400">
                      Cliente sumiu?{' '}
                      <button
                        onClick={() => handleOpenLossModal(detailsModalLoan)}
                        className="text-rose-400 font-extrabold underline hover:text-rose-300 transition-colors cursor-pointer"
                      >
                        → Dar baixa por perda
                      </button>
                    </p>
                  )
                )}
              </div>
            </div>

            {/* Observações */}
            <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                  OBSERVAÇÕES
                </span>
                <button
                  onClick={() => setEditingNotesInline(!editingNotesInline)}
                  className="text-xs font-bold text-white hover:text-emerald-400 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{editingNotesInline ? 'Cancelar' : 'Adicionar'}</span>
                </button>
              </div>

              {editingNotesInline ? (
                <div className="space-y-2 pt-1">
                  <textarea
                    value={inlineNotesText}
                    onChange={(e) => setInlineNotesText(e.target.value)}
                    placeholder="Digite observações sobre o empréstimo..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                    rows={3}
                  />
                  <button
                    onClick={handleSaveInlineNotes}
                    className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl text-xs cursor-pointer"
                  >
                    Salvar Observação
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">
                  {detailsModalLoan.observations || 'Sem observações'}
                </p>
              )}
            </div>

            {/* Cronograma de Parcelas */}
            <div className="space-y-2">
              <h4 className="text-xs font-black text-white flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-emerald-400" />
                <span>Parcelas ({detailsModalLoan.installments?.length || 0})</span>
              </h4>

              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {detailsModalLoan.installments?.map((inst) => {
                  const overdueCalc = calculateInstallmentOverdue(inst, settings, undefined, detailsModalLoan);
                  const isInstOverdue = overdueCalc.daysOverdue > 0 && inst.status !== 'PAGA';

                  return (
                    <div
                      key={inst.id}
                      className="bg-[#0f1422] border border-slate-800/80 rounded-xl p-3 flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-white font-mono">#{inst.number}</span>
                        <div>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {formatDateBR(inst.due_date)}
                          </p>
                          <span className="font-mono font-bold text-white">
                            R$ {inst.amount.toFixed(2)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                            inst.status === 'PAGA'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : isInstOverdue
                              ? 'bg-rose-500/20 text-rose-400'
                              : 'bg-blue-500/20 text-blue-300'
                          }`}
                        >
                          {inst.status === 'PAGA'
                            ? 'PAGA'
                            : isInstOverdue
                            ? `${overdueCalc.daysOverdue}d ATRASO`
                            : 'PENDENTE'}
                        </span>

                        {inst.status !== 'PAGA' && (
                          <button
                            onClick={() => {
                              onOpenPaymentModal(inst, detailsModalLoan);
                              setDetailsModalLoan(null);
                            }}
                            className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold rounded-lg text-[10px] cursor-pointer"
                          >
                            $ Receber
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer com botões extras de Gerar Contrato, Situação e Fazer Acordo */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-800/80">
              <button
                onClick={() => {
                  onOpenContractModal(detailsModalLoan);
                  setDetailsModalLoan(null);
                }}
                className="py-2.5 bg-[#0f1422] hover:bg-slate-800 text-white font-bold rounded-xl text-xs border border-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-4 h-4 text-emerald-400" />
                <span>Gerar Contrato</span>
              </button>

              <button
                onClick={() => handleSendSituationWhatsApp(detailsModalLoan)}
                className="py-2.5 bg-[#0f1422] hover:bg-slate-800 text-white font-bold rounded-xl text-xs border border-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <MessageSquare className="w-4 h-4 text-cyan-400" />
                <span>Situação</span>
              </button>

              {detailsModalLoan.status !== 'QUITADO' && detailsModalLoan.status !== 'RENEGOCIADO' && (
                <button
                  onClick={() => {
                    setAgreementModalLoan(detailsModalLoan);
                    setDetailsModalLoan(null);
                  }}
                  className="col-span-2 sm:col-span-1 py-2.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 font-extrabold rounded-xl text-xs border border-amber-500/30 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Handshake className="w-4 h-4 text-amber-400" />
                  <span>Fazer Acordo</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 2: DAR BAIXA POR PERDA (IDENTICO A IMAGEM ENVIADA)  */}
      {/* ========================================================= */}
      {lossModalLoan && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-[#0b0f19] border border-slate-800 rounded-3xl w-full max-w-md shadow-2xl p-5 sm:p-6 space-y-5 text-slate-200">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <div className="flex items-center gap-2">
                <UserX className="w-5 h-5 text-rose-500" />
                <h3 className="text-lg font-black text-white">Dar baixa por perda</h3>
              </div>
              <button
                onClick={() => setLossModalLoan(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Resumo do Capital e Perda */}
            <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-4 space-y-2">
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-400 font-medium">Capital emprestado</span>
                <span className="font-black text-white font-mono text-sm">
                  {(lossModalLoan.released_amount || lossModalLoan.requested_amount || 0).toLocaleString(
                    'pt-BR',
                    { style: 'currency', currency: 'BRL' }
                  )}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs border-t border-slate-800/80 pt-2">
                <span className="font-extrabold text-white">Perda (capital não recuperado)</span>
                <span className="font-black text-rose-500 font-mono text-base">
                  {(lossModalLoan.released_amount || lossModalLoan.requested_amount || 0).toLocaleString(
                    'pt-BR',
                    { style: 'currency', currency: 'BRL' }
                  )}
                </span>
              </div>
            </div>

            {/* Caixa Vermelha de Aviso (Texto Idêntico ao da imagem) */}
            <div className="bg-rose-950/20 border border-rose-800/40 rounded-2xl p-4 flex gap-3 text-xs text-rose-300 leading-relaxed">
              <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <p>
                  As parcelas em aberto serão canceladas e o empréstimo sai das cobranças, da rota e do previsto a receber.
                </p>
                <p>A perda abate o lucro deste mês nos relatórios.</p>
                <p>
                  Se o cliente reaparecer, você pode reativar o empréstimo — tudo volta como estava.
                </p>
              </div>
            </div>

            {/* Campo Motivo (opcional) */}
            <div className="space-y-1.5">
              <label className="text-xs font-extrabold text-white">Motivo (opcional)</label>
              <textarea
                value={lossReasonText}
                onChange={(e) => setLossReasonText(e.target.value)}
                placeholder="Ex.: cliente mudou de cidade, telefone não atende..."
                className="w-full bg-[#0b0f19] border-2 border-emerald-500 rounded-2xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none"
                rows={3}
              />
            </div>

            {/* Botoes de Ação */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setLossModalLoan(null)}
                className="px-4 py-2.5 text-xs font-bold text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmLoss}
                className="px-5 py-2.5 bg-rose-500 hover:bg-rose-600 text-white font-extrabold rounded-2xl text-xs transition-all cursor-pointer shadow-lg shadow-rose-500/20"
              >
                Confirmar baixa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 3: EDITAR EMPRÉSTIMO                                */}
      {/* ========================================================= */}
      {editModalLoan && (
        <div className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-[#0b0f19] border border-slate-800 rounded-3xl w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl p-5 sm:p-6 space-y-5 text-slate-200 my-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                    Editar Empréstimo
                    <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono font-normal">
                      #{editModalLoan.contract_number}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Cliente: <strong className="text-white">{editModalLoan.client_name}</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setEditModalLoan(null)}
                className="p-2 text-slate-400 hover:text-white rounded-xl bg-slate-900 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Painel de Simulação em Tempo Real */}
            <div className="bg-gradient-to-br from-[#0f1422] to-slate-900 border border-emerald-500/20 rounded-2xl p-4 grid grid-cols-3 gap-3 text-center">
              <div>
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  VALOR POR PARCELA
                </span>
                <span className="text-base font-black text-emerald-400 font-mono">
                  {editSimResult.installmentValue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </span>
                <span className="text-[10px] text-slate-500 block font-mono">
                  {editForm.months}x ({editForm.periodicity.toLowerCase()})
                </span>
              </div>
              <div className="border-x border-slate-800">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  TOTAL A PAGAR
                </span>
                <span className="text-base font-black text-white font-mono">
                  {editSimResult.totalPayable.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </span>
                <span className="text-[10px] text-slate-500 block font-mono">
                  Principal + Juros
                </span>
              </div>
              <div>
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  TOTAL DE JUROS
                </span>
                <span className="text-base font-black text-amber-400 font-mono">
                  {editSimResult.totalInterest.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </span>
                <span className="text-[10px] text-slate-500 block font-mono">
                  {editForm.interest_rate}% {editForm.interest_type.toLowerCase()}
                </span>
              </div>
            </div>

            {/* Formulário em Grid */}
            <div className="space-y-4 text-xs">
              {/* Linha 1: Cliente e CPF */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 font-extrabold block mb-1">Nome do Tomador / Cliente</label>
                  <input
                    type="text"
                    value={editForm.client_name}
                    onChange={(e) => setEditForm({ ...editForm, client_name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white font-semibold focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>
                <div>
                  <label className="text-slate-400 font-extrabold block mb-1">CPF do Cliente</label>
                  <input
                    type="text"
                    value={editForm.client_cpf}
                    onChange={(e) => setEditForm({ ...editForm, client_cpf: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white font-mono focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>
              </div>

              {/* Linha 2: Valor Principal, Taxa de Juros e Tipo */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-400 font-extrabold block mb-1">Valor Principal (R$)</label>
                  <input
                    type="number"
                    step="any"
                    value={editForm.released_amount}
                    onChange={(e) => setEditForm({ ...editForm, released_amount: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white font-mono font-bold text-sm focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>

                <div>
                  <label className="text-slate-400 font-extrabold block mb-1">Taxa de Juros (%)</label>
                  <input
                    type="number"
                    step="any"
                    value={editForm.interest_rate}
                    onChange={(e) => setEditForm({ ...editForm, interest_rate: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white font-mono font-bold text-sm focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>

                <div>
                  <label className="text-slate-400 font-extrabold block mb-1">Cálculo de Juros</label>
                  <select
                    value={editForm.interest_type}
                    onChange={(e) => setEditForm({ ...editForm, interest_type: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
                  >
                    <option value="SIMPLES">Juros Simples (Padrão)</option>
                    <option value="PRICE">Tabela Price (Compostos)</option>
                    <option value="SAC">SAC (Amortização Constante)</option>
                  </select>
                </div>
              </div>

              {/* Linha 3: Parcelas, Periodicidade e 1º Vencimento */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-400 font-extrabold block mb-1">Nº de Parcelas (x)</label>
                  <input
                    type="number"
                    min="1"
                    value={editForm.months}
                    onChange={(e) => setEditForm({ ...editForm, months: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white font-mono font-bold text-sm focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>

                <div>
                  <label className="text-slate-400 font-extrabold block mb-1">Periodicidade</label>
                  <select
                    value={editForm.periodicity}
                    onChange={(e) => setEditForm({ ...editForm, periodicity: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
                  >
                    <option value="MENSAL">Mensal (a cada 30 dias)</option>
                    <option value="QUINZENAL">Quinzenal (a cada 15 dias)</option>
                    <option value="SEMANAL">Semanal (a cada 7 dias)</option>
                    <option value="DIARIO">Diário (todos os dias)</option>
                  </select>
                </div>

                <div>
                  <label className="text-slate-400 font-extrabold block mb-1">1º Vencimento</label>
                  <input
                    type="date"
                    value={editForm.first_due_date}
                    onChange={(e) => setEditForm({ ...editForm, first_due_date: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white font-mono focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>
              </div>

              {/* Linha 4: Encargos por atraso e Status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-400 font-extrabold block mb-1">Multa Diária (R$/dia)</label>
                  <input
                    type="number"
                    step="any"
                    value={editForm.overdue_daily_fine}
                    onChange={(e) => setEditForm({ ...editForm, overdue_daily_fine: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white font-mono focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>

                <div>
                  <label className="text-slate-400 font-extrabold block mb-1">Juros Mora Mensal (%)</label>
                  <input
                    type="number"
                    step="any"
                    value={editForm.overdue_monthly_interest}
                    onChange={(e) => setEditForm({ ...editForm, overdue_monthly_interest: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white font-mono focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>

                <div>
                  <label className="text-slate-400 font-extrabold block mb-1">Status do Contrato</label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
                  >
                    <option value="APROVADO">Aprovado / Ativo</option>
                    <option value="EM_ANALISE">Em Análise</option>
                    <option value="QUITADO">Quitado</option>
                    <option value="PERDA">Baixa por Perda</option>
                  </select>
                </div>
              </div>

              {/* Linha 5: Finalidade e Observações */}
              <div>
                <label className="text-slate-400 font-extrabold block mb-1">Finalidade / Motivo</label>
                <input
                  type="text"
                  value={editForm.purpose}
                  onChange={(e) => setEditForm({ ...editForm, purpose: e.target.value })}
                  placeholder="Ex.: Empréstimo Pessoal, Capital de Giro..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-500 transition-colors"
                />
              </div>

              <div>
                <label className="text-slate-400 font-extrabold block mb-1">Observações Internas</label>
                <textarea
                  value={editForm.observations}
                  onChange={(e) => setEditForm({ ...editForm, observations: e.target.value })}
                  placeholder="Notas e condições especiais..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-emerald-500 transition-colors"
                  rows={2}
                />
              </div>

              {/* Opção de Recálculo de Parcelas */}
              <div className="bg-slate-950/80 border border-slate-800/90 rounded-xl p-3 flex items-start gap-2.5">
                <input
                  type="checkbox"
                  id="recalculate_installments"
                  checked={editForm.recalculate_installments}
                  onChange={(e) => setEditForm({ ...editForm, recalculate_installments: e.target.checked })}
                  className="mt-0.5 rounded border-slate-700 text-emerald-500 focus:ring-emerald-500 cursor-pointer"
                />
                <label htmlFor="recalculate_installments" className="cursor-pointer">
                  <span className="font-extrabold text-white block">
                    Atualizar e recalcular cronograma de parcelas
                  </span>
                  <span className="text-[11px] text-slate-400 block">
                    Gera novamente as parcelas em aberto com os novos valores, datas e periodicidade definidos acima (parcelas já quitadas são preservadas no histórico).
                  </span>
                </label>
              </div>
            </div>

            {/* Footer com botão de Excluir e Ações */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-800/80">
              {canDeleteLoan ? (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteConfirmLoan(editModalLoan);
                  }}
                  className="w-full sm:w-auto px-4 py-2.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 border border-rose-500/30 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Excluir este empréstimo</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center justify-end gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setEditModalLoan(null)}
                  className="px-4 py-2.5 text-xs font-bold text-slate-400 hover:text-white bg-slate-900 hover:bg-slate-800 rounded-xl border border-slate-800 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveEditLoan}
                  className="px-6 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-500/20 transition-all"
                >
                  <Check className="w-4 h-4" />
                  <span>Salvar Alterações</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 4: QUITAR EMPRÉSTIMO                                */}
      {/* ========================================================= */}
      {quitModalLoan && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-[#0b0f19] border border-slate-800 rounded-3xl w-full max-w-md shadow-2xl p-5 sm:p-6 space-y-4 text-slate-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-black text-white flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                Quitar Empréstimo Totalmente
              </h3>
              <button onClick={() => setQuitModalLoan(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#0f1422] border border-slate-800/80 rounded-2xl p-4 space-y-2 text-xs">
              <p className="text-slate-400 font-medium">Cliente: <strong className="text-white">{quitModalLoan.client_name}</strong></p>
              <p className="text-slate-400 font-medium">Contrato: <strong className="text-white font-mono">{quitModalLoan.contract_number}</strong></p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-slate-400 font-extrabold block mb-1">Desconto para quitação (R$)</label>
                <input
                  type="number"
                  value={quitDiscount}
                  onChange={(e) => setQuitDiscount(e.target.value)}
                  placeholder="0,00"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-slate-400 font-extrabold block mb-1">Forma de Pagamento</label>
                <select
                  value={quitPaymentMethod}
                  onChange={(e) => setQuitPaymentMethod(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="PIX">PIX</option>
                  <option value="DINHEIRO">Dinheiro</option>
                  <option value="TRANSFERENCIA">Transferência Bancária</option>
                  <option value="DEBITO">Cartão de Débito</option>
                  <option value="CREDITO">Cartão de Crédito</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setQuitModalLoan(null)}
                className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmQuit}
                className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-xl text-xs cursor-pointer shadow-lg shadow-emerald-500/20"
              >
                Confirmar Quitação
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 5: FAZER ACORDO / RENEGOCIAÇÃO DE DÍVIDAS           */}
      {/* ========================================================= */}
      {agreementModalLoan && (
        <FortecredLoanAgreementModal
          loan={agreementModalLoan}
          settings={settings}
          companySettings={companySettings}
          operatorEmail={operatorEmail}
          onClose={() => setAgreementModalLoan(null)}
          onConfirmAgreement={(data) => {
            if (onConfirmAgreement) {
              onConfirmAgreement(data);
            }
            setAgreementModalLoan(null);
            if (detailsModalLoan?.id === agreementModalLoan.id) {
              setDetailsModalLoan(null);
            }
          }}
          onOpenWhatsAppModal={onOpenWhatsAppModal}
        />
      )}

      {/* ========================================================= */}
      {/* MODAL 6: CONFIRMAÇÃO DE EXCLUSÃO DE EMPRÉSTIMO            */}
      {/* ========================================================= */}
      {deleteConfirmLoan && canDeleteLoan && (
        <FortecredDeleteLoanModal
          loan={deleteConfirmLoan}
          onClose={() => setDeleteConfirmLoan(null)}
          onConfirmDelete={async (loanId, reason) => {
            if (!onDeleteLoan) {
              return { success: false, error: 'Ação de exclusão indisponível.' };
            }
            const res = await onDeleteLoan(loanId, reason);
            if (!res || res.success !== false) {
              if (detailsModalLoan?.id === loanId) {
                setDetailsModalLoan(null);
              }
              if (editModalLoan?.id === loanId) {
                setEditModalLoan(null);
              }
            }
            return res;
          }}
        />
      )}
    </div>
  );
};
