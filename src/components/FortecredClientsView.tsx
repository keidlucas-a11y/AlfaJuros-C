import React, { useState, useMemo } from 'react';
import {
  Users,
  UserPlus,
  Search,
  Phone,
  Mail,
  CreditCard,
  Shield,
  Trash2,
  Eye,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  DollarSign,
  Filter,
  ArrowUpDown,
  MoreVertical,
  Edit,
  Plus,
  Send,
  MessageCircle,
  Copy,
  UserX,
  UserCheck,
  Download,
  X,
  ChevronLeft,
  ChevronRight,
  TrendingDown,
  Clock,
  Ban,
  Building2,
  CalendarDays,
} from 'lucide-react';
import {
  ClientProfile,
  ClientStatus,
  Loan,
  Installment,
  OverdueSettings,
  CompanySettings,
  RoleType,
} from '../types/fortecred';
import {
  calculateInstallmentOverdue,
  formatCurrencyBRL,
  formatDateBR,
  safeNumber,
  parseDateSafely,
} from '../lib/fortecredCalculations';

interface Props {
  clients: ClientProfile[];
  loans: Loan[];
  settings: OverdueSettings;
  companySettings?: CompanySettings;
  role: RoleType;
  onOpenNewClientModal: () => void;
  onSelectClient: (client: ClientProfile) => void;
  onEditClient: (client: ClientProfile) => void;
  onDeleteClient: (id: string) => void;
  onToggleClientStatus?: (clientId: string, newStatus: ClientStatus) => void;
  onNewLoanForClient: (clientId: string) => void;
  onOpenPaymentModal?: (inst: Installment, loan: Loan) => void;
  onOpenWhatsAppModal?: (client: ClientProfile, text: string) => void;
  onSelectClientWithTab?: (client: ClientProfile, targetTab: 'visao_geral' | 'emprestimos' | 'parcelas' | 'pagamentos' | 'historico' | 'observacoes') => void;
}

export type ClientFinancialStatus = 'EM_DIA' | 'EM_ATRASO' | 'COBRANCA_HOJE' | 'SEM_EMPRESTIMO' | 'QUITADO';

interface ClientAggregatedData {
  client: ClientProfile;
  totalEmprestado: number;
  totalPago: number;
  totalEmAberto: number;
  totalAtrasado: number;
  activeLoansCount: number;
  totalLoansCount: number;
  hasOverdue: boolean;
  hasDueToday: boolean;
  maxDaysOverdue: number;
  nextDueDate: string | null;
  nextDueAmount: number;
  financialStatus: ClientFinancialStatus;
  firstPendingInstallment?: Installment;
  firstPendingLoan?: Loan;
  lastPaymentDate?: string;
}

export const FortecredClientsView: React.FC<Props> = ({
  clients,
  loans,
  settings,
  companySettings,
  role,
  onOpenNewClientModal,
  onSelectClient,
  onEditClient,
  onDeleteClient,
  onToggleClientStatus,
  onNewLoanForClient,
  onOpenPaymentModal,
  onOpenWhatsAppModal,
  onSelectClientWithTab,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isSortOpen, setIsSortOpen] = useState(false);
  const [actionMenuClientId, setActionMenuClientId] = useState<string | null>(null);
  const [deleteConfirmClient, setDeleteConfirmClient] = useState<{ client: ClientProfile; hasHistory: boolean } | null>(null);
  const [copiedPhoneId, setCopiedPhoneId] = useState<string | null>(null);

  // Filtros
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'ATIVO' | 'INATIVO' | 'BLOQUEADO'>('TODOS');
  const [financialFilter, setFinancialFilter] = useState<'TODOS' | 'EM_DIA' | 'EM_ATRASO' | 'SEM_EMPRESTIMO' | 'QUITADO'>('TODOS');
  const [dueFilter, setDueFilter] = useState<'TODOS' | 'HOJE' | 'AMANHA' | '7_DIAS' | '30_DIAS'>('TODOS');
  const [debtFilter, setDebtFilter] = useState<'TODOS' | 'SEM_DIVIDA' | 'ATE_500' | '500_1000' | '1000_5000' | 'ACIMA_5000'>('TODOS');

  // Ordenação
  const [sortBy, setSortBy] = useState<
    'NOME_ASC' | 'NOME_DESC' | 'RECENTES' | 'ANTIGOS' | 'MAIOR_DIVIDA' | 'MENOR_DIVIDA' | 'MAIS_ATRASADOS' | 'PROXIMO_VENCIMENTO' | 'ULTIMO_PAGAMENTO'
  >('RECENTES');

  // Paginação
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(15);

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

  const tomorrowStr = useMemo(() => {
    const tom = new Date(today);
    tom.setDate(tom.getDate() + 1);
    const yyyy = tom.getFullYear();
    const mm = String(tom.getMonth() + 1).padStart(2, '0');
    const dd = String(tom.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, [today]);

  // Processamento Agregado e Idempotente de Cada Cliente
  const clientsData = useMemo<ClientAggregatedData[]>(() => {
    return clients.map((client) => {
      const cleanClientCpf = (client.cpf || '').replace(/\D/g, '');
      const clientLoans = loans.filter(
        (l) =>
          l.client_id === client.id ||
          (cleanClientCpf.length > 0 &&
            l.client_cpf &&
            l.client_cpf.replace(/\D/g, '') === cleanClientCpf)
      );

      let totalEmprestado = 0;
      let totalPago = 0;
      let totalEmAberto = 0;
      let totalAtrasado = 0;
      let hasOverdue = false;
      let hasDueToday = false;
      let maxDaysOverdue = 0;
      let activeLoansCount = 0;
      let nextDueDate: string | null = null;
      let nextDueAmount = 0;
      let firstPendingInstallment: Installment | undefined;
      let firstPendingLoan: Loan | undefined;
      let lastPaymentDate: string | undefined;

      const pendingInstallments: { inst: Installment; loan: Loan; dueDateObj: Date; overdueCalc: any }[] = [];

      clientLoans.forEach((loan) => {
        if (loan.status === 'APROVADO' || loan.status === 'EM_ANALISE') {
          activeLoansCount++;
        }
        totalEmprestado += safeNumber(loan.released_amount || loan.requested_amount, 0);

        (loan.installments || []).forEach((inst) => {
          if (inst.paid_at && (!lastPaymentDate || inst.paid_at > lastPaymentDate)) {
            lastPaymentDate = inst.paid_at;
          }

          totalPago += safeNumber(inst.paid_amount, 0);

          if (inst.status !== 'PAGA' && inst.status !== 'CANCELADA') {
            const overdueCalc = calculateInstallmentOverdue(inst, settings, undefined, loan);
            const remaining = overdueCalc.totalDue;
            totalEmAberto += remaining;

            const instDueDate = parseDateSafely(inst.due_date);

            if (overdueCalc.daysOverdue > 0) {
              hasOverdue = true;
              totalAtrasado += overdueCalc.totalDue;
              if (overdueCalc.daysOverdue > maxDaysOverdue) {
                maxDaysOverdue = overdueCalc.daysOverdue;
              }
            }

            if (inst.due_date === todayStr) {
              hasDueToday = true;
            }

            if (instDueDate) {
              pendingInstallments.push({
                inst,
                loan,
                dueDateObj: instDueDate,
                overdueCalc,
              });
            }
          }
        });
      });

      // Determinar próximo vencimento
      if (pendingInstallments.length > 0) {
        pendingInstallments.sort((a, b) => a.dueDateObj.getTime() - b.dueDateObj.getTime());
        const closest = pendingInstallments[0];
        nextDueDate = closest.inst.due_date;
        nextDueAmount = closest.overdueCalc.totalDue;
        firstPendingInstallment = closest.inst;
        firstPendingLoan = closest.loan;
      }

      // Determinar Status Financeiro Automático
      let financialStatus: ClientFinancialStatus = 'SEM_EMPRESTIMO';
      if (clientLoans.length === 0) {
        financialStatus = 'SEM_EMPRESTIMO';
      } else if (hasOverdue) {
        financialStatus = 'EM_ATRASO';
      } else if (hasDueToday) {
        financialStatus = 'COBRANCA_HOJE';
      } else if (totalEmAberto <= 0.01 && clientLoans.some((l) => l.status === 'QUITADO' || totalPago > 0)) {
        financialStatus = 'QUITADO';
      } else {
        financialStatus = 'EM_DIA';
      }

      return {
        client,
        totalEmprestado,
        totalPago,
        totalEmAberto,
        totalAtrasado,
        activeLoansCount,
        totalLoansCount: clientLoans.length,
        hasOverdue,
        hasDueToday,
        maxDaysOverdue,
        nextDueDate,
        nextDueAmount,
        financialStatus,
        firstPendingInstallment,
        firstPendingLoan,
        lastPaymentDate,
      };
    });
  }, [clients, loans, settings, todayStr]);

  // Métricas Globais dos Cards de Resumo (Calculados dos dados reais)
  const summaryMetrics = useMemo(() => {
    const totalClients = clients.length;
    // Clientes únicos em atraso
    const clientsOverdue = clientsData.filter((c) => c.hasOverdue).length;
    // Clientes únicos com vencimento hoje
    const clientsDueToday = clientsData.filter((c) => c.hasDueToday && !c.hasOverdue).length;
    // Total em aberto e total em atraso
    const totalEmAberto = clientsData.reduce((acc, c) => acc + c.totalEmAberto, 0);
    const totalEmAtraso = clientsData.reduce((acc, c) => acc + c.totalAtrasado, 0);
    // Clientes ativos
    const activeClients = clients.filter((c) => (c.status || 'ATIVO') === 'ATIVO').length;

    return {
      totalClients,
      clientsOverdue,
      clientsDueToday,
      totalEmAberto,
      totalEmAtraso,
      activeClients,
    };
  }, [clients, clientsData]);

  // Filtros aplicados
  const filteredClients = useMemo(() => {
    return clientsData.filter((item) => {
      const c = item.client;
      const term = searchTerm.toLowerCase().trim();

      // Busca por nome, cpf, telefone, whatsapp, email
      if (term) {
        const cleanDigits = term.replace(/\D/g, '');
        const matchesName = (c.name || '').toLowerCase().includes(term);
        const matchesCpf = cleanDigits.length > 0 && (c.cpf || '').replace(/\D/g, '').includes(cleanDigits);
        const matchesPhone = cleanDigits.length > 0 && (c.phone || '').replace(/\D/g, '').includes(cleanDigits);
        const matchesWhatsapp = cleanDigits.length > 0 && (c.whatsapp || '').replace(/\D/g, '').includes(cleanDigits);
        const matchesEmail = (c.email || '').toLowerCase().includes(term);

        if (!matchesName && !matchesCpf && !matchesPhone && !matchesWhatsapp && !matchesEmail) {
          return false;
        }
      }

      // Filtro de Status Cadastral
      const currentClientStatus = c.status || 'ATIVO';
      if (statusFilter !== 'TODOS' && currentClientStatus !== statusFilter) {
        return false;
      }

      // Filtro de Situação Financeira
      if (financialFilter !== 'TODOS') {
        if (financialFilter === 'EM_DIA' && item.financialStatus !== 'EM_DIA' && item.financialStatus !== 'COBRANCA_HOJE') return false;
        if (financialFilter === 'EM_ATRASO' && item.financialStatus !== 'EM_ATRASO') return false;
        if (financialFilter === 'SEM_EMPRESTIMO' && item.financialStatus !== 'SEM_EMPRESTIMO') return false;
        if (financialFilter === 'QUITADO' && item.financialStatus !== 'QUITADO') return false;
      }

      // Filtro de Vencimento
      if (dueFilter !== 'TODOS') {
        if (!item.nextDueDate) return false;
        const nextDate = parseDateSafely(item.nextDueDate);
        if (!nextDate) return false;

        const diffTime = nextDate.getTime() - today.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 3600 * 24));

        if (dueFilter === 'HOJE' && item.nextDueDate !== todayStr) return false;
        if (dueFilter === 'AMANHA' && item.nextDueDate !== tomorrowStr) return false;
        if (dueFilter === '7_DIAS' && (diffDays < 0 || diffDays > 7)) return false;
        if (dueFilter === '30_DIAS' && (diffDays < 0 || diffDays > 30)) return false;
      }

      // Filtro de Faixa de Dívida
      if (debtFilter !== 'TODOS') {
        const debt = item.totalEmAberto;
        if (debtFilter === 'SEM_DIVIDA' && debt > 0.01) return false;
        if (debtFilter === 'ATE_500' && (debt <= 0.01 || debt > 500)) return false;
        if (debtFilter === '500_1000' && (debt <= 500 || debt > 1000)) return false;
        if (debtFilter === '1000_5000' && (debt <= 1000 || debt > 5000)) return false;
        if (debtFilter === 'ACIMA_5000' && debt <= 5000) return false;
      }

      return true;
    });
  }, [clientsData, searchTerm, statusFilter, financialFilter, dueFilter, debtFilter, today, todayStr, tomorrowStr]);

  // Ordenação
  const sortedClients = useMemo(() => {
    const list = [...filteredClients];

    switch (sortBy) {
      case 'NOME_ASC':
        return list.sort((a, b) => a.client.name.localeCompare(b.client.name));
      case 'NOME_DESC':
        return list.sort((a, b) => b.client.name.localeCompare(a.client.name));
      case 'RECENTES':
        return list.sort((a, b) => (b.client.created_at || '').localeCompare(a.client.created_at || ''));
      case 'ANTIGOS':
        return list.sort((a, b) => (a.client.created_at || '').localeCompare(b.client.created_at || ''));
      case 'MAIOR_DIVIDA':
        return list.sort((a, b) => b.totalEmAberto - a.totalEmAberto);
      case 'MENOR_DIVIDA':
        return list.sort((a, b) => a.totalEmAberto - b.totalEmAberto);
      case 'MAIS_ATRASADOS':
        return list.sort((a, b) => b.maxDaysOverdue - a.maxDaysOverdue || b.totalAtrasado - a.totalAtrasado);
      case 'PROXIMO_VENCIMENTO':
        return list.sort((a, b) => {
          if (!a.nextDueDate) return 1;
          if (!b.nextDueDate) return -1;
          return a.nextDueDate.localeCompare(b.nextDueDate);
        });
      case 'ULTIMO_PAGAMENTO':
        return list.sort((a, b) => {
          if (!a.lastPaymentDate) return 1;
          if (!b.lastPaymentDate) return -1;
          return b.lastPaymentDate.localeCompare(a.lastPaymentDate);
        });
      default:
        return list;
    }
  }, [filteredClients, sortBy]);

  // Paginação
  const totalPages = Math.max(1, Math.ceil(sortedClients.length / itemsPerPage));
  const paginatedClients = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return sortedClients.slice(start, start + itemsPerPage);
  }, [sortedClients, currentPage, itemsPerPage]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (statusFilter !== 'TODOS') count++;
    if (financialFilter !== 'TODOS') count++;
    if (dueFilter !== 'TODOS') count++;
    if (debtFilter !== 'TODOS') count++;
    return count;
  }, [statusFilter, financialFilter, dueFilter, debtFilter]);

  const handleClearFilters = () => {
    setStatusFilter('TODOS');
    setFinancialFilter('TODOS');
    setDueFilter('TODOS');
    setDebtFilter('TODOS');
    setSearchTerm('');
  };

  // Enviar Cobrança via WhatsApp
  const handleSendCollectionWhatsApp = (item: ClientAggregatedData) => {
    const client = item.client;
    const cleanPhone = (client.whatsapp || client.phone || '').replace(/\D/g, '');
    const phoneWithCountry = cleanPhone.length <= 11 ? `55${cleanPhone}` : cleanPhone;

    let message = '';
    if (item.hasOverdue) {
      message = `Olá, ${client.name.split(' ')[0]}! Tudo bem?\n\nIdentificamos uma pendência em seu cadastro referente a ${item.maxDaysOverdue} dias de atraso no valor total de ${formatCurrencyBRL(item.totalAtrasado)}.\n\nPor favor, entre em contato para regularizarmos seu contrato e evitarmos novos encargos. Estamos à disposição!`;
    } else if (item.hasDueToday) {
      message = `Olá, ${client.name.split(' ')[0]}! Tudo bem?\n\nPassando para lembrar que você possui uma parcela no valor de ${formatCurrencyBRL(item.nextDueAmount)} com vencimento HOJE (${formatDateBR(item.nextDueDate || undefined)}).\n\nQualquer dúvida, estou à disposição!`;
    } else if (item.nextDueDate) {
      message = `Olá, ${client.name.split(' ')[0]}! Tudo bem?\n\nPassando para lembrar que sua próxima parcela no valor de ${formatCurrencyBRL(item.nextDueAmount)} tem vencimento previsto para ${formatDateBR(item.nextDueDate)}.\n\nQualquer dúvida, estou à disposição!`;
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

  // Copiar telefone
  const handleCopyPhone = (client: ClientProfile) => {
    const text = client.phone || client.whatsapp || '';
    if (navigator.clipboard && text) {
      navigator.clipboard.writeText(text);
      setCopiedPhoneId(client.id);
      setTimeout(() => setCopiedPhoneId(null), 2000);
    }
  };

  // Exportar Clientes CSV respeitando filtros
  const handleExportCSV = () => {
    if (sortedClients.length === 0) {
      alert('Nenhum cliente para exportar.');
      return;
    }

    const headers = [
      'ID',
      'Nome Completo',
      'CPF',
      'Telefone',
      'WhatsApp',
      'E-mail',
      'Status Cadastral',
      'Status Financeiro',
      'Limite Crédito',
      'Total Emprestado',
      'Total Pago',
      'Total em Aberto',
      'Total em Atraso',
      'Dias de Atraso',
      'Próximo Vencimento',
      'Cidade',
      'UF',
    ];

    const rows = sortedClients.map((item) => {
      const c = item.client;
      return [
        c.id,
        `"${c.name.replace(/"/g, '""')}"`,
        `"${c.cpf}"`,
        `"${c.phone}"`,
        `"${c.whatsapp || ''}"`,
        `"${c.email || ''}"`,
        c.status || 'ATIVO',
        item.financialStatus,
        c.credit_limit || 0,
        item.totalEmprestado.toFixed(2),
        item.totalPago.toFixed(2),
        item.totalEmAberto.toFixed(2),
        item.totalAtrasado.toFixed(2),
        item.maxDaysOverdue,
        item.nextDueDate || '',
        `"${c.city || ''}"`,
        c.state || '',
      ].join(';');
    });

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `clientes_alfajuros_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Badge de Status Financeiro
  const renderFinancialStatusBadge = (status: ClientFinancialStatus, maxDays?: number) => {
    switch (status) {
      case 'EM_ATRASO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-rose-500/20 text-rose-400 border border-rose-500/30">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
            ATRASADO {maxDays && maxDays > 0 ? `(${maxDays}d)` : ''}
          </span>
        );
      case 'COBRANCA_HOJE':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            VENCE HOJE
          </span>
        );
      case 'EM_DIA':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            EM DIA
          </span>
        );
      case 'QUITADO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
            <CheckCircle2 className="w-3 h-3" />
            QUITADO
          </span>
        );
      case 'SEM_EMPRESTIMO':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-800 text-slate-400 border border-slate-700">
            SEM EMPRÉSTIMO
          </span>
        );
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200" onClick={() => setActionMenuClientId(null)}>
      {/* 1. CABEÇALHO */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">Clientes</h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Gerencie seus clientes, informações de contato e histórico financeiro.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleExportCSV}
            title="Exportar clientes filtrados para CSV"
            className="px-3.5 py-2.5 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 hover:border-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">Exportar</span>
          </button>

          {(role === 'ADMIN' || role === 'GERENTE' || role === 'OPERADOR') && (
            <button
              onClick={onOpenNewClientModal}
              className="px-5 py-2.5 bg-[#00D26A] hover:bg-[#00B85C] text-slate-950 font-black rounded-xl text-xs sm:text-sm transition-all flex items-center gap-2 shrink-0 shadow-lg shadow-[#00D26A]/20 hover:scale-[1.02] active:scale-[0.98]"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Novo Cliente</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. CARDS DE RESUMO (Base visual da imagem de referência) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
        {/* Total de Clientes */}
        <div className="bg-[#111622] border border-slate-800/80 rounded-2xl p-4 sm:p-5 flex items-center justify-between shadow-lg">
          <div>
            <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">TOTAL DE CLIENTES</p>
            <p className="text-2xl sm:text-3xl font-black text-white mt-1 font-mono">{summaryMetrics.totalClients}</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
            <Users className="w-6 h-6 translate-x-0.5" />
          </div>
        </div>

        {/* Em Atraso (Clientes Únicos) */}
        <div className="bg-[#111622] border border-slate-800/80 rounded-2xl p-4 sm:p-5 flex items-center justify-between shadow-lg">
          <div>
            <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">EM ATRASO</p>
            <p className="text-2xl sm:text-3xl font-black text-rose-500 mt-1 font-mono">{summaryMetrics.clientsOverdue}</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-500 shrink-0">
            <AlertTriangle className="w-6 h-6 -translate-y-0.5" />
          </div>
        </div>

        {/* Cobrança Hoje (Clientes Únicos) */}
        <div className="bg-[#111622] border border-slate-800/80 rounded-2xl p-4 sm:p-5 flex items-center justify-between shadow-lg">
          <div>
            <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">COBRANÇA HOJE</p>
            <p className="text-2xl sm:text-3xl font-black text-amber-400 mt-1 font-mono">{summaryMetrics.clientsDueToday}</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
            <CalendarDays className="w-6 h-6" />
          </div>
        </div>

        {/* Total em Aberto */}
        <div className="bg-[#111622] border border-slate-800/80 rounded-2xl p-4 sm:p-5 flex items-center justify-between shadow-lg">
          <div>
            <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">TOTAL EM ABERTO</p>
            <p className="text-lg sm:text-xl font-black text-cyan-400 mt-1 font-mono">
              {formatCurrencyBRL(summaryMetrics.totalEmAberto)}
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 shrink-0">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>

        {/* Total em Atraso */}
        <div className="bg-[#111622] border border-slate-800/80 rounded-2xl p-4 sm:p-5 flex items-center justify-between shadow-lg">
          <div>
            <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">TOTAL EM ATRASO</p>
            <p className="text-lg sm:text-xl font-black text-rose-400 mt-1 font-mono">
              {formatCurrencyBRL(summaryMetrics.totalEmAtraso)}
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400 shrink-0">
            <TrendingDown className="w-6 h-6 -translate-x-0.5 -translate-y-0.5 scale-110" />
          </div>
        </div>

        {/* Clientes Ativos */}
        <div className="bg-[#111622] border border-slate-800/80 rounded-2xl p-4 sm:p-5 flex items-center justify-between shadow-lg">
          <div>
            <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">CLIENTES ATIVOS</p>
            <p className="text-2xl sm:text-3xl font-black text-emerald-400 mt-1 font-mono">{summaryMetrics.activeClients}</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
            <UserCheck className="w-6 h-6 translate-x-0.5 -translate-y-[0.5px]" />
          </div>
        </div>
      </div>

      {/* 3. BARRA DE BUSCA, FILTROS E ORDENAÇÃO */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Input de Busca em Tempo Real */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar por nome, CPF ou telefone..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full bg-[#111622] border border-slate-800 focus:border-[#00D26A] rounded-xl pl-10 pr-10 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Botões de Filtro e Ordenação */}
        <div className="flex items-center gap-2 relative">
          {/* Botão Filtrar */}
          <div className="relative">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setIsFilterOpen(!isFilterOpen);
                setIsSortOpen(false);
              }}
              className={`px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-2 transition-all ${
                activeFiltersCount > 0
                  ? 'bg-[#00D26A]/10 border-[#00D26A] text-[#00D26A]'
                  : 'bg-[#111622] border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              <Filter className="w-4 h-4" />
              <span>{activeFiltersCount > 0 ? `Filtros (${activeFiltersCount})` : 'Todos'}</span>
            </button>

            {/* Menu Popover de Filtros */}
            {isFilterOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-full mt-2 w-72 sm:w-80 bg-slate-900 border border-slate-700 rounded-2xl p-4 shadow-2xl z-40 space-y-3 animate-in fade-in zoom-in-95 duration-150"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <h3 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5">
                    <Filter className="w-3.5 h-3.5 text-[#00D26A]" /> Filtrar Clientes
                  </h3>
                  {activeFiltersCount > 0 && (
                    <button
                      onClick={handleClearFilters}
                      className="text-[11px] text-[#00D26A] hover:underline font-bold"
                    >
                      Limpar
                    </button>
                  )}
                </div>

                {/* Status Cadastral */}
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">Status Cadastral</label>
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as any);
                      setCurrentPage(1);
                    }}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#00D26A]"
                  >
                    <option value="TODOS">Todos os status</option>
                    <option value="ATIVO">Ativos</option>
                    <option value="INATIVO">Inativos</option>
                    <option value="BLOQUEADO">Bloqueados</option>
                  </select>
                </div>

                {/* Situação Financeira */}
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">Situação Financeira</label>
                  <select
                    value={financialFilter}
                    onChange={(e) => {
                      setFinancialFilter(e.target.value as any);
                      setCurrentPage(1);
                    }}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#00D26A]"
                  >
                    <option value="TODOS">Todas as situações</option>
                    <option value="EM_DIA">Em dia</option>
                    <option value="EM_ATRASO">Em atraso</option>
                    <option value="SEM_EMPRESTIMO">Sem empréstimo</option>
                    <option value="QUITADO">Quitados</option>
                  </select>
                </div>

                {/* Vencimento */}
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">Vencimento da Parcela</label>
                  <select
                    value={dueFilter}
                    onChange={(e) => {
                      setDueFilter(e.target.value as any);
                      setCurrentPage(1);
                    }}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#00D26A]"
                  >
                    <option value="TODOS">Qualquer data</option>
                    <option value="HOJE">Vence hoje</option>
                    <option value="AMANHA">Vence amanhã</option>
                    <option value="7_DIAS">Próximos 7 dias</option>
                    <option value="30_DIAS">Próximos 30 dias</option>
                  </select>
                </div>

                {/* Faixa de Dívida */}
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">Faixa de Dívida</label>
                  <select
                    value={debtFilter}
                    onChange={(e) => {
                      setDebtFilter(e.target.value as any);
                      setCurrentPage(1);
                    }}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#00D26A]"
                  >
                    <option value="TODOS">Todas as faixas</option>
                    <option value="SEM_DIVIDA">Sem dívida (R$ 0,00)</option>
                    <option value="ATE_500">Até R$ 500,00</option>
                    <option value="500_1000">R$ 500 a R$ 1.000,00</option>
                    <option value="1000_5000">R$ 1.000 a R$ 5.000,00</option>
                    <option value="ACIMA_5000">Acima de R$ 5.000,00</option>
                  </select>
                </div>

                <div className="pt-2 border-t border-slate-800 flex justify-end">
                  <button
                    onClick={() => setIsFilterOpen(false)}
                    className="px-3.5 py-1.5 bg-[#00D26A] text-slate-950 font-black rounded-lg text-xs"
                  >
                    Aplicar Filtros
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Botão Ordenar */}
          <div className="relative">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setIsSortOpen(!isSortOpen);
                setIsFilterOpen(false);
              }}
              className="px-4 py-2.5 bg-[#111622] hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all"
            >
              <ArrowUpDown className="w-4 h-4" />
              <span>Ordenar</span>
            </button>

            {/* Menu Popover de Ordenação */}
            {isSortOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-full mt-2 w-56 bg-slate-900 border border-slate-700 rounded-2xl p-2 shadow-2xl z-40 space-y-1 animate-in fade-in zoom-in-95 duration-150"
              >
                <div className="px-3 py-1.5 text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  Critério de Ordenação
                </div>
                {[
                  { id: 'RECENTES', label: 'Mais recentes' },
                  { id: 'ANTIGOS', label: 'Mais antigos' },
                  { id: 'NOME_ASC', label: 'Nome A → Z' },
                  { id: 'NOME_DESC', label: 'Nome Z → A' },
                  { id: 'MAIOR_DIVIDA', label: 'Maior dívida' },
                  { id: 'MENOR_DIVIDA', label: 'Menor dívida' },
                  { id: 'MAIS_ATRASADOS', label: 'Mais atrasados' },
                  { id: 'PROXIMO_VENCIMENTO', label: 'Próximo vencimento' },
                  { id: 'ULTIMO_PAGAMENTO', label: 'Último pagamento' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => {
                      setSortBy(opt.id as any);
                      setIsSortOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-between ${
                      sortBy === opt.id
                        ? 'bg-[#00D26A]/15 text-[#00D26A]'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {sortBy === opt.id && <CheckCircle2 className="w-3.5 h-3.5 text-[#00D26A]" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. LISTAGEM DE CLIENTES */}
      {sortedClients.length === 0 ? (
        <div className="bg-[#111622] border border-slate-800 rounded-3xl p-12 text-center space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-500 mx-auto">
            <Users className="w-8 h-8 translate-x-0.5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">
              {clients.length === 0
                ? 'Você ainda não possui clientes cadastrados'
                : 'Nenhum cliente encontrado com os filtros selecionados'}
            </h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto mt-1">
              {clients.length === 0
                ? 'Cadastre seu primeiro cliente para começar a emitir empréstimos e gerenciar contratos.'
                : 'Tente alterar os termos da busca ou limpar os filtros para visualizar os clientes.'}
            </p>
          </div>
          {clients.length === 0 ? (
            <button
              onClick={onOpenNewClientModal}
              className="px-5 py-2.5 bg-[#00D26A] text-slate-950 font-black rounded-xl text-xs inline-flex items-center gap-2 hover:bg-[#00B85C] transition-all"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Novo Cliente</span>
            </button>
          ) : (
            <button
              onClick={handleClearFilters}
              className="px-4 py-2 bg-slate-800 text-slate-200 hover:text-white font-bold rounded-xl text-xs inline-flex items-center gap-1.5 transition-all"
            >
              <span>Limpar filtros de busca</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* TABELA NO DESKTOP */}
          <div className="hidden md:block bg-[#111622] border border-slate-800/80 rounded-3xl overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/40 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    <th className="py-4 px-5">Cliente</th>
                    <th className="py-4 px-4">Telefone</th>
                    <th className="py-4 px-4">CPF</th>
                    <th className="py-4 px-4 text-center">Empréstimos</th>
                    <th className="py-4 px-4">Em Aberto</th>
                    <th className="py-4 px-4">Em Atraso</th>
                    <th className="py-4 px-4">Próx. Vencimento</th>
                    <th className="py-4 px-4 text-center">Status</th>
                    <th className="py-4 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs">
                  {paginatedClients.map((item) => {
                    const c = item.client;
                    const isMenuOpen = actionMenuClientId === c.id;

                    return (
                      <tr
                        key={c.id}
                        className="hover:bg-slate-900/60 transition-colors group cursor-pointer"
                        onClick={() => onSelectClient(c)}
                      >
                        {/* Cliente */}
                        <td className="py-4 px-5">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-slate-900 border border-slate-700/80 flex items-center justify-center text-white font-black text-sm shrink-0 shadow-inner group-hover:border-[#00D26A]/50 transition-colors">
                              {c.name.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-sm text-white group-hover:text-[#00D26A] transition-colors truncate max-w-[180px]">
                                {c.name}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate max-w-[180px]">
                                {c.email || (c.city ? `${c.city}/${c.state || ''}` : 'Sem e-mail')}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Telefone */}
                        <td className="py-4 px-4" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-1.5 text-slate-300">
                            <Phone className="w-3.5 h-3.5 text-slate-500" />
                            <span className="font-mono">{c.phone || c.whatsapp || '—'}</span>
                            {c.whatsapp && (
                              <button
                                onClick={() => handleSendCollectionWhatsApp(item)}
                                title="Enviar mensagem via WhatsApp"
                                className="p-1 text-emerald-400 hover:bg-emerald-500/10 rounded-md transition-colors"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>

                        {/* CPF */}
                        <td className="py-4 px-4 font-mono text-slate-300">{c.cpf || '—'}</td>

                        {/* Empréstimos */}
                        <td className="py-4 px-4 text-center">
                          <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-lg bg-slate-900 text-slate-300 font-mono text-[11px] font-bold border border-slate-800">
                            {item.totalLoansCount} ({item.activeLoansCount} atv.)
                          </span>
                        </td>

                        {/* Em Aberto */}
                        <td className="py-4 px-4 font-mono font-bold text-cyan-300">
                          {item.totalEmAberto > 0 ? formatCurrencyBRL(item.totalEmAberto) : 'R$ 0,00'}
                        </td>

                        {/* Em Atraso */}
                        <td className="py-4 px-4 font-mono">
                          {item.totalAtrasado > 0 ? (
                            <span className="font-bold text-rose-400">
                              {formatCurrencyBRL(item.totalAtrasado)}
                            </span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>

                        {/* Próximo Vencimento */}
                        <td className="py-4 px-4 text-slate-300">
                          {item.nextDueDate ? (
                            <div>
                              <p className="font-mono font-bold text-xs">{formatDateBR(item.nextDueDate)}</p>
                              <p className="text-[10px] text-slate-400 font-mono">
                                {formatCurrencyBRL(item.nextDueAmount)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>

                        {/* Status Financeiro & Cadastral */}
                        <td className="py-4 px-4 text-center">
                          <div className="flex flex-col items-center gap-1">
                            {renderFinancialStatusBadge(item.financialStatus, item.maxDaysOverdue)}
                            {(c.status === 'INATIVO' || c.status === 'BLOQUEADO') && (
                              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">
                                {c.status}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Menu de Ações */}
                        <td className="py-4 px-4 text-right relative" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => setActionMenuClientId(isMenuOpen ? null : c.id)}
                            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {/* Dropdown de Ações */}
                          {isMenuOpen && (
                            <div className="absolute right-4 top-10 w-52 bg-slate-900 border border-slate-700 rounded-2xl p-1.5 shadow-2xl z-50 space-y-0.5 text-left animate-in fade-in zoom-in-95 duration-100">
                              <button
                                onClick={() => {
                                  setActionMenuClientId(null);
                                  onSelectClient(c);
                                }}
                                className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white flex items-center gap-2 transition-all"
                              >
                                <Eye className="w-4 h-4 text-cyan-400" />
                                <span>Ver cliente</span>
                              </button>

                              <button
                                onClick={() => {
                                  setActionMenuClientId(null);
                                  onEditClient(c);
                                }}
                                className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white flex items-center gap-2 transition-all"
                              >
                                <Edit className="w-4 h-4 text-amber-400" />
                                <span>Editar</span>
                              </button>

                              <button
                                onClick={() => {
                                  setActionMenuClientId(null);
                                  onNewLoanForClient(c.id);
                                }}
                                className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white flex items-center gap-2 transition-all"
                              >
                                <Plus className="w-4 h-4 text-[#00D26A]" />
                                <span>Novo empréstimo</span>
                              </button>

                              <button
                                onClick={() => {
                                  setActionMenuClientId(null);
                                  if (onSelectClientWithTab) {
                                    onSelectClientWithTab(c, 'emprestimos');
                                  } else {
                                    onSelectClient(c);
                                  }
                                }}
                                className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white flex items-center gap-2 transition-all"
                              >
                                <FileText className="w-4 h-4 text-blue-400" />
                                <span>Ver empréstimos</span>
                              </button>

                              <button
                                onClick={() => {
                                  setActionMenuClientId(null);
                                  if (onSelectClientWithTab) {
                                    onSelectClientWithTab(c, 'parcelas');
                                  } else {
                                    onSelectClient(c);
                                  }
                                }}
                                className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white flex items-center gap-2 transition-all"
                              >
                                <Calendar className="w-4 h-4 text-purple-400" />
                                <span>Ver parcelas</span>
                              </button>

                              {item.firstPendingInstallment && item.firstPendingLoan && onOpenPaymentModal && (
                                <button
                                  onClick={() => {
                                    setActionMenuClientId(null);
                                    onOpenPaymentModal(item.firstPendingInstallment!, item.firstPendingLoan!);
                                  }}
                                  className="w-full px-3 py-2 rounded-xl text-xs font-bold text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-2 transition-all"
                                >
                                  <DollarSign className="w-4 h-4" />
                                  <span>Registrar pagamento</span>
                                </button>
                              )}

                              <button
                                onClick={() => {
                                  setActionMenuClientId(null);
                                  handleSendCollectionWhatsApp(item);
                                }}
                                className="w-full px-3 py-2 rounded-xl text-xs font-bold text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-2 transition-all"
                              >
                                <Send className="w-4 h-4" />
                                <span>Enviar cobrança</span>
                              </button>

                              <button
                                onClick={() => {
                                  setActionMenuClientId(null);
                                  if (onSelectClientWithTab) {
                                    onSelectClientWithTab(c, 'historico');
                                  } else {
                                    onSelectClient(c);
                                  }
                                }}
                                className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white flex items-center gap-2 transition-all"
                              >
                                <Clock className="w-4 h-4 text-slate-400" />
                                <span>Ver histórico</span>
                              </button>

                              <div className="h-px bg-slate-800 my-1" />

                              <button
                                onClick={() => {
                                  handleCopyPhone(c);
                                  setActionMenuClientId(null);
                                }}
                                className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-300 hover:bg-slate-800 flex items-center gap-2 transition-all"
                              >
                                <Copy className="w-4 h-4 text-slate-400" />
                                <span>{copiedPhoneId === c.id ? 'Telefone copiado!' : 'Copiar telefone'}</span>
                              </button>

                              <button
                                onClick={() => {
                                  setActionMenuClientId(null);
                                  const clean = (c.whatsapp || c.phone || '').replace(/\D/g, '');
                                  const url = `https://wa.me/55${clean}`;
                                  window.open(url, '_blank');
                                }}
                                className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-300 hover:bg-slate-800 flex items-center gap-2 transition-all"
                              >
                                <MessageCircle className="w-4 h-4 text-emerald-400" />
                                <span>Abrir WhatsApp</span>
                              </button>

                              {onToggleClientStatus && (
                                <button
                                  onClick={() => {
                                    setActionMenuClientId(null);
                                    const next = c.status === 'INATIVO' ? 'ATIVO' : 'INATIVO';
                                    onToggleClientStatus(c.id, next);
                                  }}
                                  className="w-full px-3 py-2 rounded-xl text-xs font-bold text-amber-400 hover:bg-amber-500/10 flex items-center gap-2 transition-all"
                                >
                                  {c.status === 'INATIVO' ? (
                                    <>
                                      <UserCheck className="w-4 h-4" />
                                      <span>Reativar cliente</span>
                                    </>
                                  ) : (
                                    <>
                                      <UserX className="w-4 h-4" />
                                      <span>Desativar cliente</span>
                                    </>
                                  )}
                                </button>
                              )}

                              {role === 'ADMIN' && (
                                <button
                                  onClick={() => {
                                    setActionMenuClientId(null);
                                    setDeleteConfirmClient({
                                      client: c,
                                      hasHistory: item.totalLoansCount > 0,
                                    });
                                  }}
                                  className="w-full px-3 py-2 rounded-xl text-xs font-bold text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 transition-all"
                                >
                                  <Trash2 className="w-4 h-4" />
                                  <span>Excluir cliente</span>
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* CARDS NO MOBILE (Conforme especificação da Seção 25) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 md:hidden">
            {paginatedClients.map((item) => {
              const c = item.client;
              const isMenuOpen = actionMenuClientId === c.id;

              return (
                <div
                  key={c.id}
                  className="bg-[#111622] border border-slate-800/80 rounded-2xl p-4 space-y-3 shadow-lg relative"
                >
                  {/* Topo do Card: Avatar, Nome e Menu */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center text-white font-black text-base shrink-0 shadow-inner">
                        {c.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-sm text-white truncate">{c.name}</h3>
                        <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-0.5">
                          <Phone className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span className="font-mono">{c.phone || c.whatsapp || 'Sem telefone'}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setActionMenuClientId(isMenuOpen ? null : c.id);
                      }}
                      className="p-1.5 text-slate-400 hover:text-white rounded-lg bg-slate-900/60"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Resumo de Valores */}
                  <div className="grid grid-cols-2 gap-2 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/60 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Em aberto</span>
                      <span className="font-mono font-bold text-cyan-300 text-xs">
                        {item.totalEmAberto > 0 ? formatCurrencyBRL(item.totalEmAberto) : 'R$ 0,00'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Atrasado</span>
                      <span className={`font-mono font-bold text-xs ${item.totalAtrasado > 0 ? 'text-rose-400' : 'text-slate-500'}`}>
                        {item.totalAtrasado > 0 ? formatCurrencyBRL(item.totalAtrasado) : 'R$ 0,00'}
                      </span>
                    </div>
                  </div>

                  {/* Badges e Ação Principal */}
                  <div className="flex items-center justify-between pt-1">
                    <div>{renderFinancialStatusBadge(item.financialStatus, item.maxDaysOverdue)}</div>

                    <button
                      onClick={() => onSelectClient(c)}
                      className="px-3.5 py-1.5 bg-slate-800 hover:bg-[#00D26A] hover:text-slate-950 text-slate-200 font-bold rounded-xl text-xs transition-colors flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver cliente</span>
                    </button>
                  </div>

                  {/* Dropdown Mobile */}
                  {isMenuOpen && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-4 top-12 w-48 bg-slate-900 border border-slate-700 rounded-2xl p-1.5 shadow-2xl z-50 space-y-0.5 text-left animate-in fade-in zoom-in-95 duration-100"
                    >
                      <button
                        onClick={() => {
                          setActionMenuClientId(null);
                          onEditClient(c);
                        }}
                        className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-200 hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Edit className="w-4 h-4 text-amber-400" />
                        <span>Editar</span>
                      </button>

                      <button
                        onClick={() => {
                          setActionMenuClientId(null);
                          onNewLoanForClient(c.id);
                        }}
                        className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-200 hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Plus className="w-4 h-4 text-[#00D26A]" />
                        <span>Novo empréstimo</span>
                      </button>

                      <button
                        onClick={() => {
                          setActionMenuClientId(null);
                          handleSendCollectionWhatsApp(item);
                        }}
                        className="w-full px-3 py-2 rounded-xl text-xs font-bold text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-2"
                      >
                        <Send className="w-4 h-4" />
                        <span>Enviar cobrança</span>
                      </button>

                      <button
                        onClick={() => {
                          handleCopyPhone(c);
                          setActionMenuClientId(null);
                        }}
                        className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-300 hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Copy className="w-4 h-4 text-slate-400" />
                        <span>Copiar telefone</span>
                      </button>

                      {role === 'ADMIN' && (
                        <button
                          onClick={() => {
                            setActionMenuClientId(null);
                            setDeleteConfirmClient({
                              client: c,
                              hasHistory: item.totalLoansCount > 0,
                            });
                          }}
                          className="w-full px-3 py-2 rounded-xl text-xs font-bold text-rose-400 hover:bg-rose-500/10 flex items-center gap-2"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Excluir cliente</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* PAGINAÇÃO */}
          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
              <div className="text-xs text-slate-400">
                Mostrando <span className="font-bold text-white">{(currentPage - 1) * itemsPerPage + 1}</span> a{' '}
                <span className="font-bold text-white">
                  {Math.min(currentPage * itemsPerPage, sortedClients.length)}
                </span>{' '}
                de <span className="font-bold text-white">{sortedClients.length}</span> clientes
              </div>

              <div className="flex items-center gap-2">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="p-2 rounded-xl bg-[#111622] border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, i) => i + 1)
                    .filter((p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
                    .map((p, idx, arr) => (
                      <React.Fragment key={p}>
                        {idx > 0 && arr[idx - 1] !== p - 1 && <span className="text-slate-600 px-1">...</span>}
                        <button
                          onClick={() => setCurrentPage(p)}
                          className={`w-8 h-8 rounded-xl text-xs font-bold transition-all ${
                            currentPage === p
                              ? 'bg-[#00D26A] text-slate-950 font-black'
                              : 'bg-[#111622] border border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          {p}
                        </button>
                      </React.Fragment>
                    ))}
                </div>

                <button
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="p-2 rounded-xl bg-[#111622] border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO DE EXCLUSÃO INTELIGENTE (Seção 20) */}
      {deleteConfirmClient && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-500 mx-auto">
              <AlertTriangle className="w-6 h-6 -translate-y-0.5" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-base font-black text-white">Excluir Cliente</h3>
              <p className="text-xs text-slate-400">
                Tem certeza que deseja remover o cadastro de <strong className="text-white">{deleteConfirmClient.client.name}</strong>?
              </p>
            </div>

            {deleteConfirmClient.hasHistory ? (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-xs text-amber-300 space-y-1 leading-relaxed">
                <p className="font-extrabold flex items-center gap-1">
                  ⚠️ Histórico Financeiro Detectado
                </p>
                <p className="text-[11px] text-amber-200/90">
                  Este cliente possui contratos, parcelas ou pagamentos registrados. Recomendamos <strong>desativá-lo</strong> para preservar todo o histórico financeiro e relatórios de auditoria.
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center">
                Esta ação apagará os dados cadastrais deste cliente permanentemente.
              </p>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                onClick={() => setDeleteConfirmClient(null)}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all"
              >
                Cancelar
              </button>

              {deleteConfirmClient.hasHistory && onToggleClientStatus && (
                <button
                  onClick={() => {
                    onToggleClientStatus(deleteConfirmClient.client.id, 'INATIVO');
                    setDeleteConfirmClient(null);
                  }}
                  className="flex-1 py-2.5 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-amber-600/20"
                >
                  <UserX className="w-4 h-4" />
                  <span>Desativar Cliente</span>
                </button>
              )}

              <button
                onClick={() => {
                  onDeleteClient(deleteConfirmClient.client.id);
                  setDeleteConfirmClient(null);
                }}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-rose-600/20"
              >
                <Trash2 className="w-4 h-4" />
                <span>Excluir Definitivo</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
