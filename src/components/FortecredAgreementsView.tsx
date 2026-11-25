import React, { useState, useMemo } from 'react';
import {
  Handshake,
  Search,
  Plus,
  Filter,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Clock,
  DollarSign,
  FileText,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  User,
  ArrowRight,
  TrendingUp,
  ShieldCheck,
  RotateCcw,
  Sparkles,
  Phone,
  Eye,
  Check,
} from 'lucide-react';
import { Loan, Installment, OverdueSettings, ClientProfile, CompanySettings } from '../types/fortecred';
import { calculateInstallmentOverdue, formatDateBR, safeNumber, formatCurrencyBRL } from '../lib/fortecredCalculations';
import { FortecredLoanAgreementModal } from './FortecredLoanAgreementModal';

interface Props {
  loans: Loan[];
  clients?: ClientProfile[];
  settings: OverdueSettings;
  companySettings?: CompanySettings;
  operatorEmail?: string;
  onOpenContractModal: (loan: Loan) => void;
  onOpenOverdueBreakdown: (inst: Installment, loan: Loan) => void;
  onOpenPaymentModal: (inst: Installment, loan: Loan) => void;
  onConfirmAgreement: (agreementData: {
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

export const FortecredAgreementsView: React.FC<Props> = ({
  loans,
  clients = [],
  settings,
  companySettings,
  operatorEmail,
  onOpenContractModal,
  onOpenOverdueBreakdown,
  onOpenPaymentModal,
  onConfirmAgreement,
  onOpenWhatsAppModal,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'PAID' | 'OVERDUE' | 'ORIGINALS'>('ALL');
  const [expandedLoanId, setExpandedLoanId] = useState<string | null>(null);

  // Modal para escolher contrato e criar novo acordo
  const [isSelectLoanModalOpen, setIsSelectLoanModalOpen] = useState(false);
  const [loanSearchTerm, setLoanSearchTerm] = useState('');
  const [selectedLoanForAgreement, setSelectedLoanForAgreement] = useState<Loan | null>(null);

  // Filtrar todos os empréstimos de acordo
  const agreementLoans = useMemo(() => {
    return loans.filter((l) => l.is_agreement || l.contract_number.startsWith('ACD-'));
  }, [loans]);

  // Contratos originais que foram renegociados
  const renegotiatedOriginalLoans = useMemo(() => {
    return loans.filter((l) => l.status === 'RENEGOCIADO');
  }, [loans]);

  // Estatísticas e Métricas Gerais de Acordos
  const metrics = useMemo(() => {
    let totalAgreementsCount = agreementLoans.length;
    let totalAgreedVolume = 0;
    let totalDownPayments = 0;
    let totalPaidInInstallments = 0;
    let totalOpenRemaining = 0;
    let activeAgreementsCount = 0;
    let paidAgreementsCount = 0;
    let overdueAgreementsCount = 0;

    agreementLoans.forEach((loan) => {
      const agreedTotal = safeNumber(loan.agreement_total_amount) || safeNumber(loan.total_payable) || safeNumber(loan.released_amount);
      totalAgreedVolume += agreedTotal;
      totalDownPayments += safeNumber(loan.agreement_down_payment);

      let loanPaid = 0;
      let hasOverdue = false;
      let allPaid = true;

      loan.installments?.forEach((inst) => {
        const paidVal = safeNumber(inst.paid_amount);
        loanPaid += paidVal;

        if (inst.status !== 'PAGA') {
          allPaid = false;
          const calc = calculateInstallmentOverdue(inst, settings, undefined, loan);
          if (calc.generalDaysOverdue > 0 || calc.daysOverdue > 0) {
            hasOverdue = true;
          }
        }
      });

      totalPaidInInstallments += loanPaid;

      if (loan.status === 'QUITADO' || (allPaid && loan.installments && loan.installments.length > 0)) {
        paidAgreementsCount++;
      } else {
        activeAgreementsCount++;
        totalOpenRemaining += Math.max(0, agreedTotal - safeNumber(loan.agreement_down_payment) - loanPaid);
        if (hasOverdue) {
          overdueAgreementsCount++;
        }
      }
    });

    const totalRecovered = totalDownPayments + totalPaidInInstallments;
    const recoveryRate = totalAgreedVolume > 0 ? (totalRecovered / totalAgreedVolume) * 100 : 0;

    return {
      totalAgreementsCount,
      totalAgreedVolume,
      totalDownPayments,
      totalPaidInInstallments,
      totalRecovered,
      totalOpenRemaining,
      activeAgreementsCount,
      paidAgreementsCount,
      overdueAgreementsCount,
      recoveryRate,
      renegotiatedCount: renegotiatedOriginalLoans.length,
    };
  }, [agreementLoans, renegotiatedOriginalLoans, settings]);

  // Lista filtrada para exibição
  const filteredList = useMemo(() => {
    if (statusFilter === 'ORIGINALS') {
      return renegotiatedOriginalLoans.filter((loan) => {
        const term = searchTerm.toLowerCase();
        return (
          loan.contract_number.toLowerCase().includes(term) ||
          loan.client_name.toLowerCase().includes(term) ||
          (loan.client_cpf && loan.client_cpf.includes(term))
        );
      });
    }

    return agreementLoans.filter((loan) => {
      const term = searchTerm.toLowerCase();
      const matchSearch =
        loan.contract_number.toLowerCase().includes(term) ||
        loan.client_name.toLowerCase().includes(term) ||
        (loan.client_cpf && loan.client_cpf.includes(term)) ||
        (loan.original_contract_number && loan.original_contract_number.toLowerCase().includes(term));

      if (!matchSearch) return false;

      let isAllPaid = loan.status === 'QUITADO';
      let hasOverdue = false;

      if (loan.installments && loan.installments.length > 0) {
        const pendingInsts = loan.installments.filter((i) => i.status !== 'PAGA' && i.status !== 'CANCELADA');
        if (pendingInsts.length === 0) {
          isAllPaid = true;
        }
        hasOverdue = pendingInsts.some((i) => {
          const c = calculateInstallmentOverdue(i, settings, undefined, loan);
          return c.generalDaysOverdue > 0 || c.daysOverdue > 0;
        });
      }

      if (statusFilter === 'ACTIVE') return !isAllPaid;
      if (statusFilter === 'PAID') return isAllPaid;
      if (statusFilter === 'OVERDUE') return !isAllPaid && hasOverdue;

      return true;
    });
  }, [agreementLoans, renegotiatedOriginalLoans, statusFilter, searchTerm, settings]);

  // Contratos elegíveis para criar novo acordo
  const eligibleLoansForNewAgreement = useMemo(() => {
    return loans.filter((l) => {
      if (l.status === 'QUITADO' || l.status === 'RENEGOCIADO' || l.status === 'REJEITADO' || l.status === 'CANCELADO') {
        return false;
      }
      if (loanSearchTerm.trim()) {
        const term = loanSearchTerm.toLowerCase();
        return (
          l.contract_number.toLowerCase().includes(term) ||
          l.client_name.toLowerCase().includes(term) ||
          (l.client_cpf && l.client_cpf.includes(term))
        );
      }
      return true;
    });
  }, [loans, loanSearchTerm]);

  // Ação de WhatsApp para Acordo
  const handleSendAgreementWhatsApp = (loan: Loan) => {
    const clientPhone = loan.client_phone?.replace(/\D/g, '') || '';
    const clientName = loan.client_name || 'Cliente';
    const agreedAmount = formatCurrencyBRL(
      loan.agreement_total_amount || loan.total_payable || loan.released_amount
    );
    const downPayment = loan.agreement_down_payment ? formatCurrencyBRL(loan.agreement_down_payment) : null;
    const installments = loan.installments || [];
    const openInsts = installments.filter((i) => i.status !== 'PAGA');
    const nextInst = openInsts[0];

    const message =
      `Olá *${clientName}*, tudo bem? 👋\n\n` +
      `Passando para confirmar os dados do seu *Termo de Acordo / Renegociação* na *AlfaJuros*:\n\n` +
      `📋 *Contrato do Acordo:* #${loan.contract_number}\n` +
      (loan.original_contract_number ? `📑 *Ref. Contrato Original:* #${loan.original_contract_number}\n` : '') +
      `💰 *Valor Total do Acordo:* ${agreedAmount}\n` +
      (downPayment ? `💵 *Entrada Paga:* ${downPayment}\n` : '') +
      `🗓️ *Parcelamento:* ${loan.months}x ${loan.periodicity ? loan.periodicity.toLowerCase() : 'mensal'}\n` +
      (nextInst
        ? `\n⏰ *Próxima Parcela:* Parc. ${nextInst.number} no valor de ${formatCurrencyBRL(nextInst.amount)} com vencimento em *${formatDateBR(nextInst.due_date)}*.\n`
        : '\n✅ *Status do Acordo:* Concluído e Quitado.\n') +
      `\nQualquer dúvida estamos à disposição!`;

    if (onOpenWhatsAppModal) {
      onOpenWhatsAppModal({
        clientPhone,
        clientName,
        message,
      });
    } else if (clientPhone) {
      window.open(`https://wa.me/55${clientPhone}?text=${encodeURIComponent(message)}`, '_blank');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* 1. CABEÇALHO DA ABA DE ACORDOS */}
      <div className="bg-gradient-to-r from-slate-900 via-amber-950/20 to-slate-900 border border-amber-500/20 p-6 rounded-2xl shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-amber-400 shadow-inner">
            <Handshake className="w-8 h-8" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-black text-white tracking-tight">Acordos & Renegociações</h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
                {metrics.totalAgreementsCount} Registrados
              </span>
            </div>
            <p className="text-sm text-slate-400 mt-0.5">
              Gestão centralizada de conciliações, renegociação de dívidas e recuperação de crédito.
            </p>
          </div>
        </div>

        {/* Botão de Ação: Criar Novo Acordo */}
        <button
          onClick={() => {
            setLoanSearchTerm('');
            setIsSelectLoanModalOpen(true);
          }}
          className="w-full md:w-auto px-5 py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-sm rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
        >
          <Handshake className="w-5 h-5 text-slate-950" />
          <span>+ Novo Acordo / Renegociar</span>
        </button>
      </div>

      {/* 2. CARDS DE KPIS & MÉTRICAS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Renegociado */}
        <div className="bg-slate-900/90 border border-slate-800 p-5 rounded-2xl shadow-md flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total em Acordos</span>
            <h3 className="text-xl sm:text-2xl font-black text-amber-400 font-mono">
              {formatCurrencyBRL(metrics.totalAgreedVolume)}
            </h3>
            <p className="text-[11px] text-slate-400 flex items-center gap-1">
              <span>{metrics.totalAgreementsCount} acordos formalizados</span>
            </p>
          </div>
          <div className="p-3 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
            <Handshake className="w-6 h-6" />
          </div>
        </div>

        {/* Total Já Recuperado */}
        <div className="bg-slate-900/90 border border-slate-800 p-5 rounded-2xl shadow-md flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Recuperado</span>
            <h3 className="text-xl sm:text-2xl font-black text-emerald-400 font-mono">
              {formatCurrencyBRL(metrics.totalRecovered)}
            </h3>
            <p className="text-[11px] text-emerald-400/80 font-medium">
              Taxa de recuperação: {metrics.recoveryRate.toFixed(1)}%
            </p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <TrendingUp className="w-6 h-6" />
          </div>
        </div>

        {/* Saldo Restante a Receber */}
        <div className="bg-slate-900/90 border border-slate-800 p-5 rounded-2xl shadow-md flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Saldo a Receber</span>
            <h3 className="text-xl sm:text-2xl font-black text-cyan-400 font-mono">
              {formatCurrencyBRL(metrics.totalOpenRemaining)}
            </h3>
            <p className="text-[11px] text-slate-400">
              {metrics.activeAgreementsCount} acordos em andamento
            </p>
          </div>
          <div className="p-3 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>

        {/* Status / Atrasos */}
        <div className="bg-slate-900/90 border border-slate-800 p-5 rounded-2xl shadow-md flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Cumprimento</span>
            <div className="flex items-center gap-2">
              <span className="text-lg font-black text-emerald-400">{metrics.paidAgreementsCount} Quitados</span>
              <span className="text-slate-600">•</span>
              <span className="text-lg font-black text-rose-400">{metrics.overdueAgreementsCount} Atrasados</span>
            </div>
            <p className="text-[11px] text-slate-400">
              {metrics.renegotiatedCount} contratos originais substituídos
            </p>
          </div>
          <div className="p-3 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
            <ShieldCheck className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* 3. BARRA DE BUSCA E FILTROS */}
      <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-2xl flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Campo de Busca */}
        <div className="relative w-full md:w-96">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por cliente, CPF ou contrato (ACD-...)"
            className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition-colors"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500 hover:text-white"
            >
              Limpar
            </button>
          )}
        </div>

        {/* Botões de Filtros Rápidos */}
        <div className="flex items-center gap-1.5 flex-wrap w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
          <button
            onClick={() => setStatusFilter('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              statusFilter === 'ALL'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            Todos ({agreementLoans.length})
          </button>
          <button
            onClick={() => setStatusFilter('ACTIVE')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              statusFilter === 'ACTIVE'
                ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            Em Andamento ({metrics.activeAgreementsCount})
          </button>
          <button
            onClick={() => setStatusFilter('OVERDUE')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              statusFilter === 'OVERDUE'
                ? 'bg-rose-500 text-white shadow-md shadow-rose-500/20'
                : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            Com Atraso ({metrics.overdueAgreementsCount})
          </button>
          <button
            onClick={() => setStatusFilter('PAID')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              statusFilter === 'PAID'
                ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            Quitados ({metrics.paidAgreementsCount})
          </button>
          <button
            onClick={() => setStatusFilter('ORIGINALS')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              statusFilter === 'ORIGINALS'
                ? 'bg-purple-600 text-white shadow-md shadow-purple-600/20'
                : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            Histórico de Originais ({metrics.renegotiatedCount})
          </button>
        </div>
      </div>

      {/* 4. LISTA DE ACORDOS */}
      {filteredList.length === 0 ? (
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-12 text-center">
          <div className="w-16 h-16 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Handshake className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-white mb-1">Nenhum acordo encontrado</h3>
          <p className="text-sm text-slate-400 max-w-md mx-auto mb-6">
            {searchTerm || statusFilter !== 'ALL'
              ? 'Nenhum resultado corresponde aos filtros aplicados. Tente limpar os filtros de busca.'
              : 'Nenhum contrato foi renegociado ainda. Inicie um acordo formal para clientes com dívidas em atraso.'}
          </p>
          <button
            onClick={() => {
              setLoanSearchTerm('');
              setIsSelectLoanModalOpen(true);
            }}
            className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm rounded-xl transition-all inline-flex items-center gap-2 cursor-pointer shadow-lg shadow-amber-500/20"
          >
            <Handshake className="w-4 h-4" />
            <span>Criar Primeiro Acordo</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredList.map((loan) => {
            const isExpanded = expandedLoanId === loan.id;
            const installments = loan.installments || [];
            const paidInsts = installments.filter((i) => i.status === 'PAGA');
            const openInsts = installments.filter((i) => i.status !== 'PAGA' && i.status !== 'CANCELADA');
            const isAllPaid = loan.status === 'QUITADO' || (openInsts.length === 0 && installments.length > 0);

            // Verificar se alguma parcela do acordo está atrasada
            const overdueInsts = openInsts.filter((i) => {
              const c = calculateInstallmentOverdue(i, settings, undefined, loan);
              return c.generalDaysOverdue > 0 || c.daysOverdue > 0;
            });
            const hasOverdue = overdueInsts.length > 0;

            const agreedTotal = safeNumber(loan.agreement_total_amount) || safeNumber(loan.total_payable) || safeNumber(loan.released_amount);
            const downPayment = safeNumber(loan.agreement_down_payment);
            const totalPaid = downPayment + paidInsts.reduce((acc, i) => acc + safeNumber(i.paid_amount), 0);
            const remainingBalance = Math.max(0, agreedTotal - totalPaid);
            const progressPercent = agreedTotal > 0 ? Math.min(100, (totalPaid / agreedTotal) * 100) : 0;

            return (
              <div
                key={loan.id}
                className={`bg-slate-900/90 border rounded-2xl transition-all shadow-md overflow-hidden ${
                  hasOverdue
                    ? 'border-rose-500/40 hover:border-rose-500/60'
                    : isAllPaid
                    ? 'border-emerald-500/30 hover:border-emerald-500/50'
                    : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                {/* Cabeçalho do Card */}
                <div className="p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                  {/* Lado Esquerdo: Identificação do Acordo e Cliente */}
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1.5">
                        <Handshake className="w-3.5 h-3.5 text-amber-400" />
                        <span>Contrato {loan.contract_number}</span>
                      </span>

                      {loan.original_contract_number && (
                        <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-slate-800 text-slate-300 border border-slate-700 flex items-center gap-1">
                          <span>Origem: #{loan.original_contract_number}</span>
                        </span>
                      )}

                      {loan.status === 'RENEGOCIADO' ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-purple-500/20 text-purple-300 border border-purple-500/30">
                          Renegociado / Substituído
                        </span>
                      ) : isAllPaid ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Acordo Quitado</span>
                        </span>
                      ) : hasOverdue ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          <span>{overdueInsts.length} Parcela(s) Atrasada(s)</span>
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>Em Andamento</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline gap-2">
                      <h3 className="text-lg font-black text-white">{loan.client_name}</h3>
                      {loan.client_cpf && (
                        <span className="text-xs text-slate-400 font-mono">CPF: {loan.client_cpf}</span>
                      )}
                    </div>

                    <p className="text-xs text-slate-400 flex items-center gap-2">
                      <span>Data do Acordo: {loan.agreement_date ? formatDateBR(loan.agreement_date) : formatDateBR(loan.created_at)}</span>
                      <span>•</span>
                      <span>{installments.length} parcelas {loan.periodicity ? loan.periodicity.toLowerCase() : 'mensais'}</span>
                    </p>
                  </div>

                  {/* Centro: Valores e Barra de Progresso */}
                  <div className="w-full lg:w-72 bg-slate-950/60 p-3.5 rounded-xl border border-slate-800/80 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Total Acordado:</span>
                      <span className="font-mono font-black text-amber-400">{formatCurrencyBRL(agreedTotal)}</span>
                    </div>

                    {downPayment > 0 && (
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-emerald-400/80">Entrada Recebida:</span>
                        <span className="font-mono font-bold text-emerald-400">{formatCurrencyBRL(downPayment)}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Restante a Pagar:</span>
                      <span className="font-mono font-bold text-white">{formatCurrencyBRL(remainingBalance)}</span>
                    </div>

                    {/* Barra de Progresso */}
                    <div className="space-y-1 pt-1">
                      <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-full transition-all rounded-full ${
                            isAllPaid ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                        <span>{paidInsts.length} de {installments.length} parcelas pagas</span>
                        <span>{progressPercent.toFixed(0)}%</span>
                      </div>
                    </div>
                  </div>

                  {/* Lado Direito: Ações Rápidas */}
                  <div className="flex items-center gap-2 w-full lg:w-auto justify-end flex-wrap">
                    {/* Botão WhatsApp */}
                    <button
                      onClick={() => handleSendAgreementWhatsApp(loan)}
                      className="p-2.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-xl transition-all cursor-pointer"
                      title="Enviar resumo do acordo no WhatsApp"
                    >
                      <MessageSquare className="w-4 h-4" />
                    </button>

                    {/* Ver Contrato / Termo de Acordo */}
                    <button
                      onClick={() => onOpenContractModal(loan)}
                      className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Termo</span>
                    </button>

                    {/* Expandir Parcelas */}
                    <button
                      onClick={() => setExpandedLoanId(isExpanded ? null : loan.id)}
                      className="px-3.5 py-2 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{isExpanded ? 'Ocultar Parcelas' : 'Ver Parcelas'}</span>
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Área Expandida com a Lista de Parcelas */}
                {isExpanded && (
                  <div className="bg-slate-950/90 border-t border-slate-800 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black text-slate-300 uppercase tracking-wider flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-amber-400" />
                        <span>Cronograma de Parcelas do Acordo</span>
                      </h4>
                      {loan.observations && (
                        <p className="text-xs text-slate-400 italic">
                          Obs: {loan.observations}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {installments.map((inst) => {
                        const isPaid = inst.status === 'PAGA';
                        const calc = calculateInstallmentOverdue(inst, settings, undefined, loan);
                        const isOverdue = !isPaid && (calc.generalDaysOverdue > 0 || calc.daysOverdue > 0);

                        return (
                          <div
                            key={inst.id}
                            className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                              isPaid
                                ? 'bg-emerald-950/20 border-emerald-500/30'
                                : isOverdue
                                ? 'bg-rose-950/20 border-rose-500/40'
                                : 'bg-slate-900 border-slate-800'
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-black text-white">Parcela #{inst.number}</span>
                                {isPaid ? (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                    PAGA
                                  </span>
                                ) : isOverdue ? (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-rose-500/20 text-rose-300 border border-rose-500/30">
                                    {calc.generalDaysOverdue || calc.daysOverdue}d ATRASO
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-slate-800 text-slate-400">
                                    EM ABERTO
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-400">
                                Vencimento: <strong className="text-slate-200">{formatDateBR(inst.due_date)}</strong>
                              </p>
                              <p className="text-xs font-mono font-black text-amber-400">
                                {formatCurrencyBRL(inst.amount)}
                              </p>
                            </div>

                            {/* Ações da Parcela */}
                            {!isPaid && (
                              <button
                                onClick={() => onOpenPaymentModal(inst, loan)}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-all shadow-md flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Receber</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 5. MODAL PARA SELEÇÃO DE CONTRATO PARA CRIAR NOVO ACORDO */}
      {isSelectLoanModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            {/* Topo do Modal */}
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded-xl">
                  <Handshake className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Selecionar Contrato para Acordo</h3>
                  <p className="text-xs text-slate-400">
                    Escolha o contrato em aberto ou em atraso que deseja renegociar.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsSelectLoanModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
              >
                ✕
              </button>
            </div>

            {/* Busca de Contratos */}
            <div className="p-4 border-b border-slate-800 bg-slate-900">
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={loanSearchTerm}
                  onChange={(e) => setLoanSearchTerm(e.target.value)}
                  placeholder="Pesquisar por cliente, contrato (#FC-...) ou CPF..."
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  autoFocus
                />
              </div>
            </div>

            {/* Lista de Contratos Elegíveis */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {eligibleLoansForNewAgreement.length === 0 ? (
                <div className="text-center py-10 text-slate-400 text-sm">
                  Nenhum contrato elegível encontrado para renegociação.
                </div>
              ) : (
                eligibleLoansForNewAgreement.map((loan) => {
                  const installments = loan.installments || [];
                  const openInsts = installments.filter((i) => i.status !== 'PAGA' && i.status !== 'CANCELADA');
                  const overdueInsts = openInsts.filter((i) => {
                    const c = calculateInstallmentOverdue(i, settings, undefined, loan);
                    return c.generalDaysOverdue > 0 || c.daysOverdue > 0;
                  });

                  return (
                    <div
                      key={loan.id}
                      className="p-3.5 bg-slate-950/80 hover:bg-slate-950 border border-slate-800 hover:border-amber-500/50 rounded-xl flex items-center justify-between gap-3 transition-all"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono font-black text-amber-400">
                            #{loan.contract_number}
                          </span>
                          <span className="text-sm font-bold text-white truncate">{loan.client_name}</span>
                          {overdueInsts.length > 0 && (
                            <span className="px-2 py-0.2 rounded text-[10px] font-black bg-rose-500/20 text-rose-300 border border-rose-500/30">
                              {overdueInsts.length} parcela(s) vencida(s)
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400">
                          Total Liberado: <strong className="text-slate-200">{formatCurrencyBRL(loan.released_amount || loan.requested_amount)}</strong> • Saldo a Vencer: <strong className="text-white">{formatCurrencyBRL(loan.total_payable)}</strong>
                        </p>
                      </div>

                      <button
                        onClick={() => {
                          setIsSelectLoanModalOpen(false);
                          setSelectedLoanForAgreement(loan);
                        }}
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-md"
                      >
                        <Handshake className="w-3.5 h-3.5" />
                        <span>Fazer Acordo</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 6. MODAL COMPLETO DE ACORDO */}
      {selectedLoanForAgreement && (
        <FortecredLoanAgreementModal
          loan={selectedLoanForAgreement}
          settings={settings}
          companySettings={companySettings}
          operatorEmail={operatorEmail}
          onClose={() => setSelectedLoanForAgreement(null)}
          onConfirmAgreement={(data) => {
            onConfirmAgreement(data);
            setSelectedLoanForAgreement(null);
          }}
          onOpenWhatsAppModal={onOpenWhatsAppModal}
        />
      )}
    </div>
  );
};
