import React, { useState, useMemo } from 'react';
import {
  ArrowLeft,
  User,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  Building,
  Briefcase,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  Plus,
  Send,
  MessageCircle,
  Edit,
  Trash2,
  UserX,
  UserCheck,
  Clock,
  FileText,
  Copy,
  TrendingDown,
  TrendingUp,
  PieChart,
  History,
  Shield,
  FileCheck,
  Save,
  Check,
  CalendarDays,
  ExternalLink,
  ChevronRight,
  Handshake,
  ChevronDown,
  ChevronUp,
  Layers,
  Filter,
} from 'lucide-react';
import {
  ClientProfile,
  ClientStatus,
  Loan,
  Installment,
  OverdueSettings,
  CompanySettings,
  CashTransaction,
  AuditLog,
  RoleType,
} from '../types/fortecred';
import {
  calculateInstallmentOverdue,
  formatCurrencyBRL,
  formatDateBR,
  safeNumber,
  parseDateSafely,
} from '../lib/fortecredCalculations';
import { FortecredDeleteLoanModal, DeleteLoanActionResult } from './FortecredDeleteLoanModal';

interface Props {
  client: ClientProfile;
  loans: Loan[];
  cashTransactions?: CashTransaction[];
  auditLogs?: AuditLog[];
  settings: OverdueSettings;
  companySettings?: CompanySettings;
  role: RoleType;
  initialTab?: 'visao_geral' | 'emprestimos' | 'parcelas' | 'pagamentos' | 'historico' | 'observacoes';
  onBack: () => void;
  onEditClient: (client: ClientProfile) => void;
  onToggleClientStatus?: (clientId: string, newStatus: ClientStatus) => void;
  onNewLoanForClient: (clientId: string) => void;
  onOpenPaymentModal?: (inst: Installment, loan: Loan) => void;
  onOpenWhatsAppModal?: (client: ClientProfile, text: string) => void;
  onSaveObservations?: (clientId: string, notes: string) => void;
  onSelectLoan?: (loan: Loan) => void;
  onOpenAgreementModal?: (loan: Loan) => void;
  onDeleteLoan?: (loanId: string, reason?: string) => Promise<DeleteLoanActionResult | void>;
}

export const FortecredClientDetails: React.FC<Props> = ({
  client,
  loans,
  cashTransactions = [],
  auditLogs = [],
  settings,
  companySettings,
  role,
  initialTab = 'visao_geral',
  onBack,
  onEditClient,
  onToggleClientStatus,
  onNewLoanForClient,
  onOpenPaymentModal,
  onOpenWhatsAppModal,
  onSaveObservations,
  onSelectLoan,
  onOpenAgreementModal,
  onDeleteLoan,
}) => {
  const [activeTab, setActiveTab] = useState<
    'visao_geral' | 'emprestimos' | 'parcelas' | 'pagamentos' | 'historico' | 'observacoes'
  >(initialTab);

  const [notes, setNotes] = useState(client.observations || '');
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [notesSavedSuccess, setNotesSavedSuccess] = useState(false);
  const [selectedLoanFilter, setSelectedLoanFilter] = useState<string>('TODOS');
  const [parcelaStatusFilter, setParcelaStatusFilter] = useState<'TODAS' | 'PENDENTES' | 'ATRASADAS' | 'PAGAS'>('TODAS');
  const [parcelasViewMode, setParcelasViewMode] = useState<'SEPARADO' | 'UNIFICADO'>('SEPARADO');
  const [collapsedLoans, setCollapsedLoans] = useState<Record<string, boolean>>({});
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [deleteConfirmLoan, setDeleteConfirmLoan] = useState<Loan | null>(null);

  const canDeleteLoan =
    Boolean(onDeleteLoan) && (role === 'ADMIN' || role === 'GERENTE' || role === 'OPERADOR');

  const toggleLoanCollapse = (loanId: string) => {
    setCollapsedLoans((prev) => ({
      ...prev,
      [loanId]: !prev[loanId],
    }));
  };

  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const todayStr = useMemo(() => {
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, [today]);

  // Empréstimos pertencentes ao cliente
  const clientLoans = useMemo(() => {
    return loans.filter(
      (l) => l.client_id === client.id || (l.client_cpf && client.cpf && l.client_cpf.replace(/\D/g, '') === client.cpf.replace(/\D/g, ''))
    );
  }, [loans, client]);

  // Todas as parcelas consolidadas
  const allInstallments = useMemo(() => {
    const list: { inst: Installment; loan: Loan; overdueCalc: any }[] = [];
    clientLoans.forEach((loan) => {
      (loan.installments || []).forEach((inst) => {
        const overdueCalc = calculateInstallmentOverdue(inst, settings, undefined, loan);
        list.push({ inst, loan, overdueCalc });
      });
    });
    // Ordenar por vencimento
    return list.sort((a, b) => {
      const da = parseDateSafely(a.inst.due_date);
      const db = parseDateSafely(b.inst.due_date);
      if (!da) return 1;
      if (!db) return -1;
      return da.getTime() - db.getTime();
    });
  }, [clientLoans, settings]);

  // Parcelas agrupadas e organizadas separadamente por contrato/empréstimo
  const loansWithInstallments = useMemo(() => {
    return clientLoans.map((loan) => {
      const insts = (loan.installments || []).map((inst) => {
        const overdueCalc = calculateInstallmentOverdue(inst, settings, undefined, loan);
        return { inst, loan, overdueCalc };
      });

      // Ordenar de 1 a N
      insts.sort((a, b) => {
        const numA = a.inst.number ?? a.inst.installment_number ?? 0;
        const numB = b.inst.number ?? b.inst.installment_number ?? 0;
        if (numA !== numB) return numA - numB;
        const da = parseDateSafely(a.inst.due_date)?.getTime() || 0;
        const db = parseDateSafely(b.inst.due_date)?.getTime() || 0;
        return da - db;
      });

      const totalInsts = insts.length;
      const paidInsts = insts.filter((i) => i.inst.status === 'PAGA');
      const overdueInsts = insts.filter((i) => i.overdueCalc.daysOverdue > 0 && i.inst.status !== 'PAGA');
      const pendingInsts = insts.filter((i) => i.inst.status !== 'PAGA');

      const totalPaid = paidInsts.reduce((sum, i) => sum + safeNumber(i.inst.paid_amount, 0), 0);
      const totalDueRemaining = pendingInsts.reduce((sum, i) => sum + i.overdueCalc.totalDue, 0);
      const totalOverdueAmount = overdueInsts.reduce((sum, i) => sum + i.overdueCalc.totalDue, 0);
      const originalTotal = safeNumber(loan.total_payable, (loan.monthly_payment || 0) * (loan.months || 1));
      const progressPercent = totalInsts > 0 ? Math.round((paidInsts.length / totalInsts) * 100) : 0;

      // Filtragem por status da parcela
      const filteredLoanInsts = insts.filter((item) => {
        if (parcelaStatusFilter === 'PENDENTES') return item.inst.status !== 'PAGA';
        if (parcelaStatusFilter === 'PAGAS') return item.inst.status === 'PAGA';
        if (parcelaStatusFilter === 'ATRASADAS') return item.overdueCalc.daysOverdue > 0 && item.inst.status !== 'PAGA';
        return true;
      });

      return {
        loan,
        allLoanInstallments: insts,
        filteredInstallments: filteredLoanInsts,
        totalInsts,
        paidCount: paidInsts.length,
        overdueCount: overdueInsts.length,
        pendingCount: pendingInsts.length,
        totalPaid,
        totalDueRemaining,
        totalOverdueAmount,
        originalTotal,
        totalAmount: originalTotal,
        progressPercent,
      };
    });
  }, [clientLoans, settings, parcelaStatusFilter]);

  // Lista de grupos de empréstimos a serem exibidos de acordo com o filtro selecionado
  const displayedLoanGroups = useMemo(() => {
    if (selectedLoanFilter === 'TODOS') return loansWithInstallments;
    return loansWithInstallments.filter((item) => item.loan.id === selectedLoanFilter);
  }, [loansWithInstallments, selectedLoanFilter]);

  // Parcelas filtradas na visão cronológica unificada
  const filteredInstallments = useMemo(() => {
    let list = selectedLoanFilter === 'TODOS' ? allInstallments : allInstallments.filter((item) => item.loan.id === selectedLoanFilter);
    if (parcelaStatusFilter === 'PENDENTES') return list.filter((item) => item.inst.status !== 'PAGA');
    if (parcelaStatusFilter === 'PAGAS') return list.filter((item) => item.inst.status === 'PAGA');
    if (parcelaStatusFilter === 'ATRASADAS') return list.filter((item) => item.overdueCalc.daysOverdue > 0 && item.inst.status !== 'PAGA');
    return list;
  }, [allInstallments, selectedLoanFilter, parcelaStatusFilter]);

  // Histórico de pagamentos recebidos deste cliente
  const clientPayments = useMemo(() => {
    const payments: {
      id: string;
      date: string;
      amount: number;
      method: string;
      description: string;
      loanNumber?: string;
      installmentNumber?: number;
    }[] = [];

    // Pagamentos a partir das parcelas
    allInstallments.forEach(({ inst, loan }) => {
      if (inst.paid_amount && inst.paid_amount > 0 && inst.paid_at) {
        const instNum = inst.number ?? inst.installment_number ?? 1;
        payments.push({
          id: `inst-${inst.id}`,
          date: inst.paid_at,
          amount: inst.paid_amount,
          method: inst.payment_method || 'PIX',
          description: `Parcela ${instNum}/${loan.months}`,
          loanNumber: loan.contract_number,
          installmentNumber: instNum,
        });
      }
    });

    // Pagamentos a partir do fluxo de caixa
    cashTransactions.forEach((tx) => {
      if (
        tx.type === 'ENTRADA' &&
        (tx.client_id === client.id ||
          tx.client_name?.toLowerCase().includes(client.name.toLowerCase()) ||
          (tx.description && tx.description.toLowerCase().includes(client.name.toLowerCase())))
      ) {
        if (!payments.some((p) => p.date === tx.date && Math.abs(p.amount - tx.amount) < 0.01)) {
          payments.push({
            id: tx.id,
            date: tx.date,
            amount: tx.amount,
            method: tx.payment_method || 'PIX',
            description: tx.description || 'Recebimento de Empréstimo',
          });
        }
      }
    });

    return payments.sort((a, b) => b.date.localeCompare(a.date));
  }, [allInstallments, cashTransactions, client]);

  // Cálculos Consolidados de Indicadores Chave
  const metrics = useMemo(() => {
    let totalEmprestado = 0;
    let totalPago = 0;
    let totalEmAberto = 0;
    let totalAtrasado = 0;
    let maxDaysOverdue = 0;
    let nextDueDate: string | null = null;
    let nextDueAmount = 0;
    let overdueCount = 0;
    let dueTodayCount = 0;
    let firstPendingInstallment: Installment | undefined;
    let firstPendingLoan: Loan | undefined;

    clientLoans.forEach((loan) => {
      totalEmprestado += safeNumber(loan.released_amount || loan.requested_amount, 0);
    });

    const pending = allInstallments.filter((i) => i.inst.status !== 'PAGA' && i.inst.status !== 'CANCELADA');

    pending.forEach(({ inst, loan, overdueCalc }) => {
      totalEmAberto += overdueCalc.totalDue;
      if (overdueCalc.daysOverdue > 0) {
        overdueCount++;
        totalAtrasado += overdueCalc.totalDue;
        if (overdueCalc.daysOverdue > maxDaysOverdue) {
          maxDaysOverdue = overdueCalc.daysOverdue;
        }
      }
      if (inst.due_date === todayStr) {
        dueTodayCount++;
      }
    });

    allInstallments.forEach(({ inst }) => {
      totalPago += safeNumber(inst.paid_amount, 0);
    });

    if (pending.length > 0) {
      nextDueDate = pending[0].inst.due_date;
      nextDueAmount = pending[0].overdueCalc.totalDue;
      firstPendingInstallment = pending[0].inst;
      firstPendingLoan = pending[0].loan;
    }

    const grandTotal = totalPago + totalEmAberto;
    const paidPercentage = grandTotal > 0 ? Math.round((totalPago / grandTotal) * 100) : 0;
    const openPercentage = grandTotal > 0 ? Math.round(((totalEmAberto - totalAtrasado) / grandTotal) * 100) : 0;
    const overduePercentage = grandTotal > 0 ? Math.round((totalAtrasado / grandTotal) * 100) : 0;

    return {
      totalEmprestado,
      totalPago,
      totalEmAberto,
      totalAtrasado,
      maxDaysOverdue,
      overdueCount,
      dueTodayCount,
      nextDueDate,
      nextDueAmount,
      firstPendingInstallment,
      firstPendingLoan,
      paidPercentage,
      openPercentage,
      overduePercentage,
      activeLoansCount: clientLoans.filter((l) => l.status === 'APROVADO' || l.status === 'EM_ANALISE').length,
    };
  }, [clientLoans, allInstallments, todayStr]);

  // Linha do tempo de eventos reais
  const timelineEvents = useMemo(() => {
    const events: {
      id: string;
      title: string;
      description: string;
      date: string;
      type: 'CREATION' | 'LOAN' | 'PAYMENT' | 'OVERDUE' | 'AUDIT';
    }[] = [];

    // 1. Criação do cliente
    if (client.created_at) {
      events.push({
        id: 'client-created',
        title: 'Cadastro do Cliente Criado',
        description: `Cliente registrado no sistema com limite de ${formatCurrencyBRL(client.credit_limit || 0)}.`,
        date: client.created_at,
        type: 'CREATION',
      });
    }

    // 2. Empréstimos criados
    clientLoans.forEach((loan) => {
      events.push({
        id: `loan-${loan.id}`,
        title: `Novo Empréstimo Contratado (${loan.contract_number})`,
        description: `Valor liberado de ${formatCurrencyBRL(loan.released_amount || loan.requested_amount)} em ${loan.months} parcelas.`,
        date: loan.created_at,
        type: 'LOAN',
      });
    });

    // 3. Pagamentos realizados
    clientPayments.forEach((pmt) => {
      events.push({
        id: `pmt-${pmt.id}`,
        title: `Pagamento Recebido: ${formatCurrencyBRL(pmt.amount)}`,
        description: `${pmt.description} via ${pmt.method}.`,
        date: pmt.date,
        type: 'PAYMENT',
      });
    });

    // 4. Auditoria relacionada
    auditLogs
      .filter(
        (log) =>
          log.target_id === client.id ||
          (log as any).entity_id === client.id ||
          log.target_name === client.name ||
          (log.details && log.details.toLowerCase().includes(client.name.toLowerCase()))
      )
      .forEach((log) => {
        events.push({
          id: `audit-${log.id}`,
          title: log.action,
          description: log.details || 'Ação registrada no sistema.',
          date: log.created_at,
          type: 'AUDIT',
        });
      });

    return events.sort((a, b) => b.date.localeCompare(a.date));
  }, [client, clientLoans, clientPayments, auditLogs]);

  // Enviar Cobrança WhatsApp
  const handleSendCollectionWhatsApp = () => {
    const cleanPhone = (client.whatsapp || client.phone || '').replace(/\D/g, '');
    const phoneWithCountry = cleanPhone.length <= 11 ? `55${cleanPhone}` : cleanPhone;

    let message = '';
    if (metrics.totalAtrasado > 0) {
      message = `Olá, ${client.name.split(' ')[0]}! Tudo bem?\n\nIdentificamos uma pendência em seu cadastro referente a ${metrics.maxDaysOverdue} dias de atraso no valor total de ${formatCurrencyBRL(metrics.totalAtrasado)}.\n\nPor favor, entre em contato para regularizarmos seu contrato e evitarmos novos encargos. Estamos à disposição!`;
    } else if (metrics.dueTodayCount > 0) {
      message = `Olá, ${client.name.split(' ')[0]}! Tudo bem?\n\nPassando para lembrar que você possui uma parcela no valor de ${formatCurrencyBRL(metrics.nextDueAmount)} com vencimento HOJE (${formatDateBR(metrics.nextDueDate || undefined)}).\n\nQualquer dúvida, estou à disposição!`;
    } else if (metrics.nextDueDate) {
      message = `Olá, ${client.name.split(' ')[0]}! Tudo bem?\n\nPassando para lembrar que sua próxima parcela no valor de ${formatCurrencyBRL(metrics.nextDueAmount)} tem vencimento previsto para ${formatDateBR(metrics.nextDueDate)}.\n\nQualquer dúvida, estou à disposição!`;
    } else {
      message = `Olá, ${client.name.split(' ')[0]}! Tudo bem? Entrando em contato através da ${companySettings?.company_name || 'AlfaJuros'}. Como posso te ajudar hoje?`;
    }

    if (onOpenWhatsAppModal) {
      onOpenWhatsAppModal(client, message);
    } else {
      const url = `https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(message)}`;
      window.open(url, '_blank');
    }
  };

  const handleCopy = (text: string, label: string) => {
    if (navigator.clipboard && text) {
      navigator.clipboard.writeText(text);
      setCopiedText(label);
      setTimeout(() => setCopiedText(null), 2000);
    }
  };

  const handleSaveNotes = () => {
    setIsSavingNotes(true);
    if (onSaveObservations) {
      onSaveObservations(client.id, notes);
    }
    setTimeout(() => {
      setIsSavingNotes(false);
      setNotesSavedSuccess(true);
      setTimeout(() => setNotesSavedSuccess(false), 3000);
    }, 400);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. TOPO: BOTÃO VOLTAR E CABEÇALHO DO PERFIL */}
      <div className="space-y-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-400 hover:text-white transition-colors bg-slate-900/60 hover:bg-slate-900 px-3.5 py-2 rounded-xl border border-slate-800"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar para Clientes</span>
        </button>

        <div className="bg-[#111622] border border-slate-800/90 rounded-3xl p-5 sm:p-6 shadow-xl relative overflow-hidden">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            {/* Identificação do Cliente */}
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-slate-950 border-2 border-slate-700/80 flex items-center justify-center text-white font-black text-2xl sm:text-3xl shrink-0 shadow-2xl relative">
                {client.name.charAt(0).toUpperCase()}
                <span
                  className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border-2 border-[#111622] ${
                    client.status === 'INATIVO'
                      ? 'bg-amber-500'
                      : client.status === 'BLOQUEADO'
                      ? 'bg-rose-500'
                      : 'bg-[#00D26A]'
                  }`}
                />
              </div>

              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight truncate">{client.name}</h1>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                      client.status === 'INATIVO'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        : client.status === 'BLOQUEADO'
                        ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    }`}
                  >
                    {client.status || 'ATIVO'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-xs text-slate-400">
                  <span className="font-mono">CPF: {client.cpf || 'Não informado'}</span>
                  <span>•</span>
                  <div className="flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-slate-500" />
                    <span className="font-mono">{client.phone || client.whatsapp || 'Sem telefone'}</span>
                  </div>
                  {client.email && (
                    <>
                      <span>•</span>
                      <div className="flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5 text-slate-500" />
                        <span>{client.email}</span>
                      </div>
                    </>
                  )}
                  {client.city && (
                    <>
                      <span>•</span>
                      <div className="flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-500" />
                        <span>
                          {client.city}/{client.state || ''}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Ações Rápidas de Topo */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                onClick={handleSendCollectionWhatsApp}
                className="px-4 py-2.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-xl text-xs font-bold transition-all flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Cobrança WhatsApp</span>
              </button>

              <button
                onClick={() => onNewLoanForClient(client.id)}
                className="px-4 py-2.5 bg-[#00D26A] hover:bg-[#00B85C] text-slate-950 font-black rounded-xl text-xs transition-all flex items-center gap-2 shadow-lg shadow-[#00D26A]/20"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>Novo Empréstimo</span>
              </button>

              <button
                onClick={() => onEditClient(client)}
                className="p-2.5 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 rounded-xl transition-all"
                title="Editar dados cadastrais"
              >
                <Edit className="w-4 h-4" />
              </button>

              {onToggleClientStatus && (
                <button
                  onClick={() => {
                    const next = client.status === 'INATIVO' ? 'ATIVO' : 'INATIVO';
                    onToggleClientStatus(client.id, next);
                  }}
                  className="p-2.5 bg-slate-900 hover:bg-slate-800 text-amber-400 border border-slate-800 rounded-xl transition-all"
                  title={client.status === 'INATIVO' ? 'Reativar cliente' : 'Desativar cliente'}
                >
                  {client.status === 'INATIVO' ? <UserCheck className="w-4 h-4" /> : <UserX className="w-4 h-4" />}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. CARDS DE INDICADORES CHAVE DO CLIENTE */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {/* Dívida Atual */}
        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-4 space-y-1 shadow-lg">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Dívida Atual (Saldo)</p>
          <p className="text-xl sm:text-2xl font-black text-cyan-400 font-mono">
            {formatCurrencyBRL(metrics.totalEmAberto)}
          </p>
          <p className="text-[10px] text-slate-500">Valor em aberto atualizado</p>
        </div>

        {/* Em Atraso */}
        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-4 space-y-1 shadow-lg">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Em Atraso</p>
          <p className={`text-xl sm:text-2xl font-black font-mono ${metrics.totalAtrasado > 0 ? 'text-rose-400' : 'text-slate-400'}`}>
            {formatCurrencyBRL(metrics.totalAtrasado)}
          </p>
          <p className="text-[10px] text-slate-500">
            {metrics.overdueCount > 0 ? `${metrics.overdueCount} parcela(s) • máx ${metrics.maxDaysOverdue} dias` : 'Nenhum atraso'}
          </p>
        </div>

        {/* Total Emprestado */}
        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-4 space-y-1 shadow-lg">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Emprestado</p>
          <p className="text-xl sm:text-2xl font-black text-white font-mono">
            {formatCurrencyBRL(metrics.totalEmprestado)}
          </p>
          <p className="text-[10px] text-slate-500">{clientLoans.length} contrato(s) no histórico</p>
        </div>

        {/* Total Pago */}
        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-4 space-y-1 shadow-lg">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Pago</p>
          <p className="text-xl sm:text-2xl font-black text-emerald-400 font-mono">
            {formatCurrencyBRL(metrics.totalPago)}
          </p>
          <p className="text-[10px] text-slate-500">{clientPayments.length} pagamento(s) recebidos</p>
        </div>

        {/* Próximo Vencimento */}
        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-4 space-y-1 shadow-lg">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Próximo Vencimento</p>
          <p className="text-base sm:text-lg font-black text-white font-mono">
            {metrics.nextDueDate ? formatDateBR(metrics.nextDueDate) : 'Nenhum'}
          </p>
          <p className="text-[10px] text-cyan-300 font-mono font-bold">
            {metrics.nextDueDate ? formatCurrencyBRL(metrics.nextDueAmount) : 'Contratos em dia'}
          </p>
        </div>
      </div>

      {/* 3. ABAS DO PERFIL */}
      <div className="border-b border-slate-800 flex gap-2 overflow-x-auto scrollbar-none pb-px">
        {[
          { id: 'visao_geral', label: 'Visão Geral', icon: PieChart },
          { id: 'emprestimos', label: `Empréstimos (${clientLoans.length})`, icon: FileText },
          { id: 'parcelas', label: `Parcelas (${allInstallments.length})`, icon: Calendar },
          { id: 'pagamentos', label: `Pagamentos (${clientPayments.length})`, icon: DollarSign },
          { id: 'historico', label: 'Histórico & Linha do Tempo', icon: History },
          { id: 'observacoes', label: 'Observações / Anotações', icon: FileCheck },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`py-3 px-4 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
                isActive
                  ? 'bg-[#00D26A]/15 text-[#00D26A] border border-[#00D26A]/30 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 4. CONTEÚDO DAS ABAS */}
      <div className="space-y-6">
        {/* ABA 1: VISÃO GERAL */}
        {activeTab === 'visao_geral' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* Gráfico de Composição Financeira & Alertas */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Composição Financeira */}
              <div className="lg:col-span-2 bg-[#111622] border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl">
                <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <PieChart className="w-4 h-4 text-[#00D26A]" /> Composição Financeira do Cliente
                </h3>

                {/* Barra de Progresso Segmentada */}
                <div className="space-y-2">
                  <div className="h-4 w-full bg-slate-950 rounded-full overflow-hidden flex border border-slate-800">
                    <div
                      style={{ width: `${metrics.paidPercentage}%` }}
                      className="bg-emerald-500 transition-all duration-500"
                      title={`Pago: ${metrics.paidPercentage}%`}
                    />
                    <div
                      style={{ width: `${metrics.openPercentage}%` }}
                      className="bg-cyan-500 transition-all duration-500"
                      title={`Em Aberto: ${metrics.openPercentage}%`}
                    />
                    <div
                      style={{ width: `${metrics.overduePercentage}%` }}
                      className="bg-rose-500 transition-all duration-500"
                      title={`Atrasado: ${metrics.overduePercentage}%`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between text-xs pt-1 gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-emerald-500" />
                      <span className="text-slate-400">
                        Total Pago: <strong className="text-emerald-400 font-mono">{formatCurrencyBRL(metrics.totalPago)}</strong> ({metrics.paidPercentage}%)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-cyan-500" />
                      <span className="text-slate-400">
                        Em Aberto: <strong className="text-cyan-400 font-mono">{formatCurrencyBRL(metrics.totalEmAberto - metrics.totalAtrasado)}</strong> ({metrics.openPercentage}%)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-rose-500" />
                      <span className="text-slate-400">
                        Atrasado: <strong className="text-rose-400 font-mono">{formatCurrencyBRL(metrics.totalAtrasado)}</strong> ({metrics.overduePercentage}%)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Score e Limite */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
                  <div className="bg-slate-950/60 p-3.5 rounded-2xl border border-slate-800">
                    <span className="text-[11px] font-bold text-slate-400 block">Limite de Crédito</span>
                    <span className="text-base font-black text-white font-mono">
                      {formatCurrencyBRL(client.credit_limit || 10000)}
                    </span>
                  </div>
                  <div className="bg-slate-950/60 p-3.5 rounded-2xl border border-slate-800">
                    <span className="text-[11px] font-bold text-slate-400 block">Score Interno & Risco</span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-base font-black text-emerald-400 font-mono">
                        {client.internal_score || 750} pts
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 bg-slate-900 border border-slate-700 rounded-full text-slate-300">
                        {client.risk_class || 'BAIXO_RISCO'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Alertas e Pendências */}
              <div className="bg-[#111622] border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-3 shadow-xl">
                <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" /> Situação & Alertas
                </h3>

                <div className="space-y-2.5 text-xs">
                  {metrics.totalAtrasado > 0 ? (
                    <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-2xl text-rose-300 space-y-1">
                      <p className="font-bold flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        {metrics.overdueCount} Parcela(s) em Atraso
                      </p>
                      <p className="text-[11px] text-rose-200/80">
                        Total atrasado de {formatCurrencyBRL(metrics.totalAtrasado)} com atraso máximo de {metrics.maxDaysOverdue} dias.
                      </p>
                    </div>
                  ) : (
                    <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl text-emerald-300 space-y-1">
                      <p className="font-bold flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        Nenhum Atraso Registrado
                      </p>
                      <p className="text-[11px] text-emerald-200/80">
                        O cliente está com todas as parcelas e contratos em dia.
                      </p>
                    </div>
                  )}

                  {metrics.dueTodayCount > 0 && (
                    <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-amber-300 space-y-1">
                      <p className="font-bold flex items-center gap-1.5">
                        <CalendarDays className="w-4 h-4 shrink-0" />
                        Parcela Vencendo HOJE
                      </p>
                      <p className="text-[11px] text-amber-200/80">
                        Valor de {formatCurrencyBRL(metrics.nextDueAmount)}. Envie um lembrete amigável via WhatsApp.
                      </p>
                    </div>
                  )}

                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-2xl text-slate-300 space-y-1">
                    <p className="font-bold text-white flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5 text-cyan-400" />
                      Resumo da Carteira
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {metrics.activeLoansCount} empréstimo(s) em andamento de um total de {clientLoans.length} contratados.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Dados Cadastrais Detalhados */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {/* Dados Pessoais */}
              <div className="bg-[#111622] border border-slate-800 rounded-3xl p-5 space-y-3 shadow-lg">
                <h4 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-800 pb-2">
                  <User className="w-3.5 h-3.5 text-[#00D26A]" /> Dados Pessoais
                </h4>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">CPF:</span>
                    <span className="font-mono text-white">{client.cpf || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">RG:</span>
                    <span className="text-white">{client.rg || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Nascimento:</span>
                    <span className="text-white">{client.birth_date ? formatDateBR(client.birth_date) : '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Estado Civil:</span>
                    <span className="text-white">{client.marital_status || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Profissão:</span>
                    <span className="text-white">{client.profession || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Renda Mensal:</span>
                    <span className="font-mono text-white font-bold">{formatCurrencyBRL(client.monthly_income || 0)}</span>
                  </div>
                </div>
              </div>

              {/* Endereço & Contato */}
              <div className="bg-[#111622] border border-slate-800 rounded-3xl p-5 space-y-3 shadow-lg">
                <h4 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-800 pb-2">
                  <MapPin className="w-3.5 h-3.5 text-[#00D26A]" /> Endereço & Contato
                </h4>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Telefone:</span>
                    <span className="font-mono text-white">{client.phone || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">WhatsApp:</span>
                    <span className="font-mono text-emerald-400">{client.whatsapp || client.phone || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">E-mail:</span>
                    <span className="text-white truncate max-w-[180px]">{client.email || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Logradouro:</span>
                    <span className="text-white truncate max-w-[180px]">
                      {client.street ? `${client.street}, ${client.number || 'S/N'}` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Bairro / Cidade:</span>
                    <span className="text-white">
                      {client.neighborhood || ''} {client.city ? `(${client.city}/${client.state || ''})` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">CEP:</span>
                    <span className="font-mono text-white">{client.cep || '—'}</span>
                  </div>
                </div>
              </div>

              {/* Dados Financeiros & Referências */}
              <div className="bg-[#111622] border border-slate-800 rounded-3xl p-5 space-y-3 shadow-lg">
                <h4 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-800 pb-2">
                  <CreditCard className="w-3.5 h-3.5 text-[#00D26A]" /> Financeiro & Referências
                </h4>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Chave PIX:</span>
                    <div className="flex items-center gap-1">
                      <span className="font-mono text-cyan-300 truncate max-w-[140px]">{client.pix_key || '—'}</span>
                      {client.pix_key && (
                        <button
                          onClick={() => handleCopy(client.pix_key!, 'pix')}
                          className="text-slate-400 hover:text-white"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Banco:</span>
                    <span className="text-white">{client.bank || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Ref. Pessoal:</span>
                    <span className="text-white truncate max-w-[180px]">{client.personal_reference_text || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Ref. Comercial:</span>
                    <span className="text-white truncate max-w-[180px]">{client.commercial_reference || '—'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ABA 2: EMPRÉSTIMOS */}
        {activeTab === 'emprestimos' && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white uppercase tracking-wider">
                Contratos de Empréstimo ({clientLoans.length})
              </h3>
              <button
                onClick={() => onNewLoanForClient(client.id)}
                className="px-4 py-2 bg-[#00D26A] hover:bg-[#00B85C] text-slate-950 font-black rounded-xl text-xs transition-all flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>Novo Empréstimo</span>
              </button>
            </div>

            {clientLoans.length === 0 ? (
              <div className="bg-[#111622] border border-slate-800 rounded-3xl p-8 text-center space-y-3">
                <FileText className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-sm font-bold text-white">Nenhum empréstimo registrado para este cliente</p>
                <p className="text-xs text-slate-400">Emita um novo empréstimo para começar a movimentar a carteira.</p>
                <button
                  onClick={() => onNewLoanForClient(client.id)}
                  className="px-4 py-2 bg-[#00D26A] text-slate-950 font-black rounded-xl text-xs"
                >
                  Criar Empréstimo Agora
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {clientLoans.map((loan) => {
                  const insts = loan.installments || [];
                  const paidCount = insts.filter((i) => i.status === 'PAGA').length;
                  const totalLoanAmount = safeNumber(loan.total_amount || loan.requested_amount, 0);
                  const paidAmount = insts.reduce((acc, i) => acc + safeNumber(i.paid_amount, 0), 0);
                  const balance = Math.max(0, totalLoanAmount - paidAmount);

                  return (
                    <div
                      key={loan.id}
                      className="bg-[#111622] border border-slate-800 rounded-2xl p-5 space-y-4 shadow-lg hover:border-slate-700 transition-all"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-black tracking-wider text-slate-400 uppercase">
                              Contrato {loan.contract_number}
                            </span>
                            {loan.is_agreement && (
                              <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                                <Handshake className="w-2.5 h-2.5" />
                                <span>Acordo</span>
                              </span>
                            )}
                            {loan.status === 'RENEGOCIADO' && (
                              <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-purple-500/20 text-purple-300 border border-purple-500/30">
                                Renegociado
                              </span>
                            )}
                          </div>
                          <h4 className="text-lg font-black text-white font-mono mt-0.5">
                            {formatCurrencyBRL(loan.released_amount || loan.requested_amount)}
                          </h4>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            loan.status === 'QUITADO'
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                              : loan.status === 'APROVADO'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : loan.status === 'RENEGOCIADO'
                              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {loan.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-950/60 p-3 rounded-xl border border-slate-800 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 block">Total a Pagar</span>
                          <span className="font-mono font-bold text-white">{formatCurrencyBRL(totalLoanAmount)}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Já Pago</span>
                          <span className="font-mono font-bold text-emerald-400">{formatCurrencyBRL(paidAmount)}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Saldo Restante</span>
                          <span className="font-mono font-bold text-cyan-300">{formatCurrencyBRL(balance)}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
                        <span>
                          {paidCount} de {loan.months} parcelas quitadas
                        </span>
                        <span>{loan.payment_frequency || 'MENSAL'}</span>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        {onSelectLoan && (
                          <button
                            onClick={() => onSelectLoan(loan)}
                            className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <span>Ver Detalhes</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onOpenAgreementModal && loan.status !== 'QUITADO' && loan.status !== 'RENEGOCIADO' && (
                          <button
                            onClick={() => onOpenAgreementModal(loan)}
                            className="flex-1 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 rounded-xl text-xs font-extrabold border border-amber-500/30 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Handshake className="w-3.5 h-3.5 text-amber-400" />
                            <span>Fazer Acordo</span>
                          </button>
                        )}
                        {canDeleteLoan && (
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmLoan(loan)}
                            title="Excluir empréstimo"
                            aria-label={`Excluir empréstimo ${loan.contract_number}`}
                            className="p-2 bg-rose-950/30 hover:bg-rose-900/50 text-rose-400 hover:text-rose-200 rounded-xl border border-rose-500/30 transition-all cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ABA 3: PARCELAS SEPARADAS POR EMPRÉSTIMO */}
        {activeTab === 'parcelas' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* Barra de Filtros e Controles de Parcelas */}
            <div className="bg-[#111622] border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4 shadow-xl">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                    <Calendar className="w-5 h-5 text-[#00D26A]" />
                    Parcelas do Cliente ({allInstallments.length})
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {clientLoans.length > 1
                      ? `Este cliente possui ${clientLoans.length} empréstimos ativos/registrados. Veja as parcelas de cada um separadamente abaixo.`
                      : 'Cronograma completo de parcelas e status de pagamento.'}
                  </p>
                </div>

                {/* Alternador de Modo de Exibição (Separado vs Unificado) */}
                {clientLoans.length > 1 && (
                  <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-2xl border border-slate-800 shrink-0">
                    <button
                      onClick={() => setParcelasViewMode('SEPARADO')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                        parcelasViewMode === 'SEPARADO'
                          ? 'bg-[#00D26A] text-slate-950 shadow-md shadow-[#00D26A]/20'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Separado por Empréstimo</span>
                    </button>
                    <button
                      onClick={() => setParcelasViewMode('UNIFICADO')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                        parcelasViewMode === 'UNIFICADO'
                          ? 'bg-[#00D26A] text-slate-950 shadow-md shadow-[#00D26A]/20'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <CalendarDays className="w-3.5 h-3.5" />
                      <span>Lista Cronológica</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Filtros em Pílulas: Contratos e Status */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                {/* Pílulas de Contratos */}
                <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1">
                    <Filter className="w-3 h-3 text-[#00D26A]" /> Contrato:
                  </span>
                  <button
                    onClick={() => setSelectedLoanFilter('TODOS')}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                      selectedLoanFilter === 'TODOS'
                        ? 'bg-[#00D26A]/20 text-[#00D26A] border border-[#00D26A]/40'
                        : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    Todos os Empréstimos ({clientLoans.length})
                  </button>
                  {clientLoans.map((l) => {
                    const isSelected = selectedLoanFilter === l.id;
                    const instCount = l.installments?.length || l.months || 0;
                    return (
                      <button
                        key={l.id}
                        onClick={() => setSelectedLoanFilter(l.id)}
                        className={`px-3 py-1 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                          isSelected
                            ? 'bg-[#00D26A]/20 text-[#00D26A] border border-[#00D26A]/40'
                            : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                        }`}
                      >
                        <FileText className="w-3 h-3" />
                        <span>#{l.contract_number} ({instCount} parc.)</span>
                      </button>
                    );
                  })}
                </div>

                {/* Filtro por Status da Parcela */}
                <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto scrollbar-none">
                  {(['TODAS', 'PENDENTES', 'ATRASADAS', 'PAGAS'] as const).map((st) => {
                    const isActive = parcelaStatusFilter === st;
                    const label =
                      st === 'TODAS'
                        ? 'Todas'
                        : st === 'PENDENTES'
                        ? 'Em Aberto'
                        : st === 'ATRASADAS'
                        ? 'Atrasadas'
                        : 'Pagas';

                    return (
                      <button
                        key={st}
                        onClick={() => setParcelaStatusFilter(st)}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all ${
                          isActive
                            ? 'bg-white text-slate-950 font-black shadow-sm'
                            : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* MODO 1: SEPARADO POR EMPRÉSTIMO (PADRÃO) */}
            {parcelasViewMode === 'SEPARADO' && (
              <div className="space-y-6">
                {displayedLoanGroups.length === 0 ? (
                  <div className="bg-[#111622] border border-slate-800 rounded-3xl p-8 text-center text-xs text-slate-400">
                    Nenhum empréstimo encontrado para os filtros selecionados.
                  </div>
                ) : (
                  displayedLoanGroups.map(
                    ({
                      loan,
                      filteredInstallments: loanInsts,
                      totalInsts,
                      paidCount,
                      pendingCount,
                      overdueCount,
                      totalPaid,
                      totalDueRemaining,
                      totalAmount,
                      progressPercent,
                    }) => {
                      const isCollapsed = !!collapsedLoans[loan.id];

                      return (
                        <div
                          key={loan.id}
                          className="bg-[#111622] border border-slate-800 rounded-3xl overflow-hidden shadow-xl transition-all"
                        >
                          {/* Cabeçalho do Bloco do Empréstimo */}
                          <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/40 space-y-3">
                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                              {/* Identificação do Contrato */}
                              <div className="flex items-center gap-3">
                                <div className="p-2.5 bg-[#00D26A]/10 text-[#00D26A] border border-[#00D26A]/20 rounded-2xl shrink-0">
                                  <FileText className="w-5 h-5" />
                                </div>
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h4 className="text-base font-black text-white font-mono">
                                      Contrato #{loan.contract_number}
                                    </h4>
                                    <span
                                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                        loan.status === 'QUITADO'
                                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                                          : loan.status === 'APROVADO'
                                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                          : loan.status === 'RENEGOCIADO'
                                          ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                          : 'bg-slate-800 text-slate-300 border border-slate-700'
                                      }`}
                                    >
                                      {loan.status || 'ATIVO'}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-400 mt-0.5">
                                    {loan.created_at ? `Emissão: ${formatDateBR(loan.created_at)} • ` : ''}
                                    Frequência: <strong className="text-slate-200">{loan.payment_frequency || 'MENSAL'}</strong> • Total: <strong className="text-slate-200">{loan.months || totalInsts} parcelas</strong>
                                  </p>
                                </div>
                              </div>

                              {/* Ações do Contrato */}
                              <div className="flex items-center gap-2 shrink-0 self-end lg:self-auto">
                                {onSelectLoan && (
                                  <button
                                    onClick={() => onSelectLoan(loan)}
                                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border border-slate-800"
                                    title="Ver todos os detalhes do contrato"
                                  >
                                    <span>Ver Contrato</span>
                                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                                  </button>
                                )}
                                {onOpenAgreementModal && loan.status !== 'QUITADO' && loan.status !== 'RENEGOCIADO' && (
                                  <button
                                    onClick={() => onOpenAgreementModal(loan)}
                                    className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
                                  >
                                    <Handshake className="w-3.5 h-3.5 text-amber-400" />
                                    <span>Acordo</span>
                                  </button>
                                )}
                                <button
                                  onClick={() => toggleLoanCollapse(loan.id)}
                                  className="p-1.5 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white rounded-xl text-xs transition-all border border-slate-800"
                                  title={isCollapsed ? 'Expandir tabela de parcelas' : 'Recolher tabela de parcelas'}
                                >
                                  {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                                </button>
                              </div>
                            </div>

                            {/* Resumo Financeiro deste Contrato */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                              <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/80">
                                <span className="text-[10px] font-bold text-slate-400 block uppercase">Valor Liberado</span>
                                <span className="font-mono font-bold text-white text-xs sm:text-sm">
                                  {formatCurrencyBRL(loan.released_amount || loan.requested_amount)}
                                </span>
                              </div>
                              <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/80">
                                <span className="text-[10px] font-bold text-slate-400 block uppercase">Total Contrato</span>
                                <span className="font-mono font-bold text-white text-xs sm:text-sm">
                                  {formatCurrencyBRL(totalAmount)}
                                </span>
                              </div>
                              <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/80">
                                <span className="text-[10px] font-bold text-slate-400 block uppercase">Já Pago ({paidCount}/{totalInsts})</span>
                                <span className="font-mono font-bold text-emerald-400 text-xs sm:text-sm">
                                  {formatCurrencyBRL(totalPaid)}
                                </span>
                              </div>
                              <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/80">
                                <span className="text-[10px] font-bold text-slate-400 block uppercase">Saldo Restante</span>
                                <span className="font-mono font-bold text-cyan-300 text-xs sm:text-sm">
                                  {formatCurrencyBRL(totalDueRemaining)}
                                </span>
                              </div>
                            </div>

                            {/* Barra de Progresso e Badges de Status das Parcelas */}
                            <div className="space-y-1.5 pt-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-slate-400 text-[11px] font-medium">
                                  Progresso de Quitação deste Empréstimo
                                </span>
                                <span className="font-mono font-bold text-white text-[11px]">
                                  {paidCount} de {totalInsts} parcelas ({progressPercent}%)
                                </span>
                              </div>
                              <div className="h-2 w-full bg-slate-950 rounded-full overflow-hidden flex border border-slate-800">
                                <div
                                  style={{ width: `${progressPercent}%` }}
                                  className="bg-emerald-500 transition-all duration-500"
                                  title={`Pago: ${progressPercent}%`}
                                />
                              </div>
                              <div className="flex items-center gap-2 pt-1 flex-wrap text-[11px]">
                                <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 font-mono">
                                  ✓ {paidCount} Paga(s)
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 font-mono">
                                  ⏳ {pendingCount - overdueCount} Em Aberto
                                </span>
                                {overdueCount > 0 && (
                                  <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 font-mono font-bold">
                                    ⚠ {overdueCount} em Atraso
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Tabela de Parcelas exclusiva deste Empréstimo */}
                          {!isCollapsed && (
                            <div className="overflow-x-auto">
                              {loanInsts.length === 0 ? (
                                <div className="p-6 text-center text-xs text-slate-400">
                                  Nenhuma parcela com o status selecionado neste contrato.
                                </div>
                              ) : (
                                <table className="w-full text-left border-collapse">
                                  <thead>
                                    <tr className="border-b border-slate-800 bg-slate-950/40 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                                      <th className="py-3 px-4">Nº Parcela</th>
                                      <th className="py-3 px-4">Vencimento</th>
                                      <th className="py-3 px-4">Valor Nominal</th>
                                      <th className="py-3 px-4">Pago</th>
                                      <th className="py-3 px-4">Atraso / Encargos</th>
                                      <th className="py-3 px-4">Total Devido</th>
                                      <th className="py-3 px-4 text-center">Status</th>
                                      <th className="py-3 px-4 text-right">Ação</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-800/60 text-xs">
                                    {loanInsts.map(({ inst, overdueCalc }) => {
                                      const isOverdue = overdueCalc.daysOverdue > 0;
                                      const isPaid = inst.status === 'PAGA' || (inst.paid_amount || 0) >= inst.amount;
                                      const isPartial = !isPaid && (inst.paid_amount || 0) > 0;
                                      const instNum = inst.number ?? inst.installment_number ?? 1;

                                      return (
                                        <tr key={inst.id} className="hover:bg-slate-900/60 transition-colors">
                                          <td className="py-3 px-4 font-mono font-bold text-white">
                                            <span className="bg-slate-900 px-2 py-1 rounded-lg border border-slate-800 text-slate-200">
                                              Parc. {instNum}/{loan.months || totalInsts}
                                            </span>
                                          </td>

                                          <td className="py-3 px-4 font-mono">
                                            <span className="text-slate-200 font-bold">{formatDateBR(inst.due_date)}</span>
                                            {inst.due_date === todayStr && !isPaid && (
                                              <span className="text-[10px] text-amber-400 font-bold block">HOJE</span>
                                            )}
                                          </td>

                                          <td className="py-3 px-4 font-mono font-bold text-white">
                                            {formatCurrencyBRL(inst.amount)}
                                          </td>

                                          <td className="py-3 px-4 font-mono text-emerald-400">
                                            {inst.paid_amount && inst.paid_amount > 0 ? (
                                              <div>
                                                <span className="font-bold">{formatCurrencyBRL(inst.paid_amount)}</span>
                                                {inst.paid_at && (
                                                  <span className="text-[10px] text-slate-500 block">
                                                    em {formatDateBR(inst.paid_at)}
                                                  </span>
                                                )}
                                              </div>
                                            ) : (
                                              '—'
                                            )}
                                          </td>

                                          <td className="py-3 px-4 font-mono">
                                            {isOverdue ? (
                                              <span className="text-rose-400 font-bold block">
                                                +{formatCurrencyBRL(overdueCalc.totalFineAndInterest)} ({overdueCalc.daysOverdue}d)
                                              </span>
                                            ) : (
                                              <span className="text-slate-500">—</span>
                                            )}
                                          </td>

                                          <td className="py-3 px-4 font-mono font-bold text-cyan-300">
                                            {isPaid ? 'R$ 0,00' : formatCurrencyBRL(overdueCalc.totalDue)}
                                          </td>

                                          <td className="py-3 px-4 text-center">
                                            <span
                                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                                isPaid
                                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                                  : isPartial
                                                  ? 'bg-teal-500/20 text-teal-300 border border-teal-500/30'
                                                  : isOverdue
                                                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                                                  : 'bg-slate-800 text-slate-300 border border-slate-700'
                                              }`}
                                            >
                                              {isPaid ? 'Paga' : isPartial ? 'Parcial' : isOverdue ? 'Em Atraso' : 'Pendente'}
                                            </span>
                                          </td>

                                          <td className="py-3 px-4 text-right">
                                            {!isPaid && onOpenPaymentModal && (
                                              <button
                                                onClick={() => onOpenPaymentModal(inst, loan)}
                                                className="px-3.5 py-1.5 bg-[#00D26A] hover:bg-[#00B85C] text-slate-950 font-black rounded-xl text-xs transition-all shadow-sm flex items-center gap-1 ml-auto"
                                              >
                                                <DollarSign className="w-3.5 h-3.5 stroke-[3]" />
                                                <span>Pagar</span>
                                              </button>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    }
                  )
                )}
              </div>
            )}

            {/* MODO 2: LISTA CRONOLÓGICA UNIFICADA (ALTERNATIVA OPCIONAL) */}
            {parcelasViewMode === 'UNIFICADO' && (
              <div className="bg-[#111622] border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
                <div className="p-4 border-b border-slate-800 bg-slate-950/40">
                  <p className="text-xs font-bold text-slate-300">
                    Exibindo todas as parcelas ordenadas pela data de vencimento ({filteredInstallments.length})
                  </p>
                </div>
                {filteredInstallments.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    Nenhuma parcela encontrada para exibição.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-950/40 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                          <th className="py-3.5 px-4">Contrato / Parc.</th>
                          <th className="py-3.5 px-4">Vencimento</th>
                          <th className="py-3.5 px-4">Valor Nominal</th>
                          <th className="py-3.5 px-4">Pago</th>
                          <th className="py-3.5 px-4">Atraso / Encargos</th>
                          <th className="py-3.5 px-4">Total Atual</th>
                          <th className="py-3.5 px-4 text-center">Status</th>
                          <th className="py-3.5 px-4 text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 text-xs">
                        {filteredInstallments.map(({ inst, loan, overdueCalc }) => {
                          const isOverdue = overdueCalc.daysOverdue > 0;
                          const isPaid = inst.status === 'PAGA' || (inst.paid_amount || 0) >= inst.amount;
                          const isPartial = !isPaid && (inst.paid_amount || 0) > 0;
                          const instNum = inst.number ?? inst.installment_number ?? 1;

                          return (
                            <tr key={inst.id} className="hover:bg-slate-900/60 transition-colors">
                              <td className="py-3 px-4 font-mono">
                                <span className="text-white font-bold block">Contrato #{loan.contract_number}</span>
                                <span className="text-slate-500 text-[11px]">
                                  Parc. {instNum}/{loan.months}
                                </span>
                              </td>

                              <td className="py-3 px-4 font-mono">
                                <span className="text-slate-200 font-bold">{formatDateBR(inst.due_date)}</span>
                                {inst.due_date === todayStr && !isPaid && (
                                  <span className="text-[10px] text-amber-400 font-bold block">HOJE</span>
                                )}
                              </td>

                              <td className="py-3 px-4 font-mono font-bold text-white">
                                {formatCurrencyBRL(inst.amount)}
                              </td>

                              <td className="py-3 px-4 font-mono text-emerald-400">
                                {inst.paid_amount && inst.paid_amount > 0 ? formatCurrencyBRL(inst.paid_amount) : '—'}
                              </td>

                              <td className="py-3 px-4 font-mono">
                                {isOverdue ? (
                                  <span className="text-rose-400 font-bold block">
                                    +{formatCurrencyBRL(overdueCalc.totalFineAndInterest)} ({overdueCalc.daysOverdue}d)
                                  </span>
                                ) : (
                                  <span className="text-slate-500">—</span>
                                )}
                              </td>

                              <td className="py-3 px-4 font-mono font-bold text-cyan-300">
                                {isPaid ? 'R$ 0,00' : formatCurrencyBRL(overdueCalc.totalDue)}
                              </td>

                              <td className="py-3 px-4 text-center">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                    isPaid
                                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                      : isPartial
                                      ? 'bg-teal-500/20 text-teal-300 border border-teal-500/30'
                                      : isOverdue
                                      ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                                      : 'bg-slate-800 text-slate-300 border border-slate-700'
                                  }`}
                                >
                                  {isPaid ? 'Paga' : isPartial ? 'Parcial' : isOverdue ? 'Em Atraso' : 'Pendente'}
                                </span>
                              </td>

                              <td className="py-3 px-4 text-right">
                                {!isPaid && onOpenPaymentModal && (
                                  <button
                                    onClick={() => onOpenPaymentModal(inst, loan)}
                                    className="px-3.5 py-1.5 bg-[#00D26A] hover:bg-[#00B85C] text-slate-950 font-black rounded-xl text-xs transition-all shadow-sm ml-auto"
                                  >
                                    Pagar
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ABA 4: HISTÓRICO DE PAGAMENTOS */}
        {activeTab === 'pagamentos' && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <h3 className="text-sm font-black text-white uppercase tracking-wider">
              Histórico de Pagamentos Recebidos ({clientPayments.length})
            </h3>

            {clientPayments.length === 0 ? (
              <div className="bg-[#111622] border border-slate-800 rounded-3xl p-8 text-center text-xs text-slate-400">
                Nenhum pagamento registrado até o momento.
              </div>
            ) : (
              <div className="bg-[#111622] border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 bg-slate-950/40 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                        <th className="py-3.5 px-4">Data do Recebimento</th>
                        <th className="py-3.5 px-4">Descrição / Referência</th>
                        <th className="py-3.5 px-4">Forma de Pagamento</th>
                        <th className="py-3.5 px-4 text-right">Valor Recebido</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-xs">
                      {clientPayments.map((pmt) => (
                        <tr key={pmt.id} className="hover:bg-slate-900/60 transition-colors">
                          <td className="py-3 px-4 font-mono text-slate-300">{formatDateBR(pmt.date)}</td>
                          <td className="py-3 px-4">
                            <span className="font-bold text-white block">{pmt.description}</span>
                            {pmt.loanNumber && (
                              <span className="text-[11px] text-slate-400 font-mono">
                                Contrato {pmt.loanNumber}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-slate-300 font-mono text-[11px] border border-slate-800">
                              {pmt.method}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-black text-emerald-400 text-sm">
                            +{formatCurrencyBRL(pmt.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ABA 5: LINHA DO TEMPO */}
        {activeTab === 'historico' && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <h3 className="text-sm font-black text-white uppercase tracking-wider">
              Linha do Tempo de Atividades
            </h3>

            <div className="bg-[#111622] border border-slate-800 rounded-3xl p-6 space-y-6 shadow-xl relative">
              <div className="absolute left-9 top-8 bottom-8 w-px bg-slate-800" />

              {timelineEvents.map((evt) => (
                <div key={evt.id} className="flex items-start gap-4 relative z-10">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border ${
                      evt.type === 'CREATION'
                        ? 'bg-blue-500/20 border-blue-500 text-blue-400'
                        : evt.type === 'LOAN'
                        ? 'bg-purple-500/20 border-purple-500 text-purple-400'
                        : evt.type === 'PAYMENT'
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                        : 'bg-slate-800 border-slate-700 text-slate-400'
                    }`}
                  >
                    {evt.type === 'CREATION' && <User className="w-3.5 h-3.5" />}
                    {evt.type === 'LOAN' && <FileText className="w-3.5 h-3.5" />}
                    {evt.type === 'PAYMENT' && <DollarSign className="w-3.5 h-3.5" />}
                    {evt.type === 'AUDIT' && <Clock className="w-3.5 h-3.5" />}
                  </div>

                  <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-3.5 flex-1 space-y-1">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <h4 className="text-xs font-black text-white">{evt.title}</h4>
                      <span className="text-[10px] text-slate-500 font-mono">{formatDateBR(evt.date)}</span>
                    </div>
                    <p className="text-xs text-slate-400">{evt.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ABA 6: OBSERVAÇÕES / ANOTAÇÕES */}
        {activeTab === 'observacoes' && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <div className="bg-[#111622] border border-slate-800 rounded-3xl p-6 space-y-4 shadow-xl">
              <div>
                <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <FileCheck className="w-4 h-4 text-[#00D26A]" /> Anotações Internas do Cliente
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Registre informações confidenciais sobre este cliente, acordos de pagamento ou histórico de contatos.
                </p>
              </div>

              <textarea
                rows={8}
                placeholder="Escreva aqui suas observações sobre o cliente..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-2xl p-4 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all resize-none leading-relaxed"
              />

              <div className="flex items-center justify-between pt-2">
                {notesSavedSuccess && (
                  <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5 animate-in fade-in">
                    <CheckCircle2 className="w-4 h-4" /> Anotações salvas com sucesso!
                  </span>
                )}
                {!notesSavedSuccess && <div />}

                <button
                  onClick={handleSaveNotes}
                  disabled={isSavingNotes}
                  className="px-5 py-2.5 bg-[#00D26A] hover:bg-[#00B85C] text-slate-950 font-black rounded-xl text-xs sm:text-sm transition-all flex items-center gap-2 shadow-lg shadow-[#00D26A]/20 disabled:opacity-50"
                >
                  <Save className="w-4 h-4 stroke-[2.5]" />
                  <span>{isSavingNotes ? 'Salvando...' : 'Salvar Anotações'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {deleteConfirmLoan && canDeleteLoan && onDeleteLoan && (
        <FortecredDeleteLoanModal
          loan={deleteConfirmLoan}
          onClose={() => setDeleteConfirmLoan(null)}
          onConfirmDelete={(loanId, reason) => onDeleteLoan(loanId, reason)}
        />
      )}
    </div>
  );
};
