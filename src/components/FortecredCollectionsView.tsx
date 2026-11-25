import React, { useState, useMemo } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  Search,
  Filter,
  Phone,
  Send,
  Download,
  CalendarDays,
  Flame,
  ArrowRight,
  TrendingUp,
  Zap,
  Info,
  Layers,
  ChevronDown,
  ExternalLink,
  MessageSquare,
  Bell,
  Check,
} from 'lucide-react';
import { Loan, Installment, OverdueSettings, CollectionLog, CompanySettings } from '../types/fortecred';
import {
  calculateInstallmentOverdue,
  formatCurrencyBRL,
  formatDateBR,
  safeNumber,
} from '../lib/fortecredCalculations';
import { openWhatsAppWeb } from '../lib/fortecredWhatsapp';

interface Props {
  loans: Loan[];
  settings: OverdueSettings;
  company: CompanySettings;
  collectionLogs: CollectionLog[];
  userEmail?: string;
  onAddCollectionLog?: (log: Omit<CollectionLog, 'id' | 'created_at'>) => void;
  onOpenOverdueBreakdown?: (inst: Installment, loan: Loan) => void;
  onOpenPaymentModal?: (inst: Installment, loan: Loan) => void;
  onOpenWhatsAppModal?: (data: any) => void;
  onSaveCompanySettings?: (updated: CompanySettings) => void;
  onNavigateToAutomation?: () => void;
}

export interface CollectionItem {
  inst: Installment;
  loan: Loan;
  calc: ReturnType<typeof calculateInstallmentOverdue>;
  dueDateKey: string; // YYYY-MM-DD
  paidDateKey: string; // YYYY-MM-DD
  isOverdue: boolean;
  isDueToday: boolean;
  isDueSoon: boolean;
  isPaid: boolean;
  interestPortion: number;
}

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

export const FortecredCollectionsView: React.FC<Props> = ({
  loans,
  settings,
  company,
  collectionLogs,
  userEmail,
  onAddCollectionLog,
  onOpenOverdueBreakdown,
  onOpenPaymentModal,
  onOpenWhatsAppModal,
  onNavigateToAutomation,
}) => {
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  // Estado do Mês e Data Selecionada no Calendário
  const [currentYear, setCurrentYear] = useState<number>(now.getFullYear());
  const [currentMonth, setCurrentMonth] = useState<number>(now.getMonth()); // 0-11
  const [selectedCalendarDateKey, setSelectedCalendarDateKey] = useState<string>(todayKey);

  // Filtros de Busca & Status na Lista
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OVERDUE' | 'TODAY' | 'PENDING' | 'PAID'>('ALL');

  // 1. Processar todas as parcelas com cálculos financeiros
  const allItems: CollectionItem[] = useMemo(() => {
    const list: CollectionItem[] = [];
    loans.forEach((loan) => {
      if (loan.status === 'PERDA' || loan.status === 'REJEITADO' || loan.status === 'CANCELADO' || loan.status === 'RENEGOCIADO') return;

      const originalLoanAmount = safeNumber(loan.requested_amount) || safeNumber(loan.released_amount) || 1;
      const totalPayable = safeNumber(loan.total_payable) || originalLoanAmount;
      const totalLoanInterest = Math.max(0, totalPayable - originalLoanAmount);
      const totalInstCount = loan.installments?.length || loan.months || 1;
      const avgInterestPerInst = totalLoanInterest / Math.max(1, totalInstCount);

      loan.installments?.forEach((inst) => {
        if (inst.status === 'CANCELADA') return;

        const calc = calculateInstallmentOverdue(inst, settings, undefined, loan);
        const dueKey = (inst.due_date || '').slice(0, 10);
        const paidKey = (inst.paid_at || '').slice(0, 10);

        const isPaid = inst.status === 'PAGA';
        const isOverdue = !isPaid && calc.daysOverdue > 0;
        const isDueToday = !isPaid && dueKey === todayKey;
        const isDueSoon = !isPaid && !isOverdue && !isDueToday && dueKey > todayKey;

        list.push({
          inst,
          loan,
          calc,
          dueDateKey: dueKey,
          paidDateKey: paidKey,
          isOverdue,
          isDueToday,
          isDueSoon,
          isPaid,
          interestPortion: avgInterestPerInst,
        });
      });
    });
    return list;
  }, [loans, settings, todayKey]);

  // 2. Cobranças de Hoje para o Card Superior (🔔 Hoje)
  const todayItems = useMemo(() => {
    return allItems.filter((i) => !i.isPaid && (i.isDueToday || i.isOverdue));
  }, [allItems]);

  // 3. Totais e Métricas do Mês Selecionado
  const monthStats = useMemo(() => {
    const monthPrefix = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
    
    // Parcelas com vencimento no mês
    const dueInMonth = allItems.filter((i) => i.dueDateKey.startsWith(monthPrefix));
    // Parcelas com pagamento efetuado no mês
    const paidInMonth = allItems.filter((i) => i.paidDateKey.startsWith(monthPrefix) && i.isPaid);

    // Previsto p/ vencer no mês (soma do total devido das pendentes com vencimento neste mês)
    const previstoVencerMes = dueInMonth
      .filter((i) => !i.isPaid)
      .reduce((acc, i) => acc + i.calc.totalDue, 0);

    // Recebido no mês (pagamentos efetivados dentro deste mês)
    const recebidoNoMes = paidInMonth.reduce(
      (acc, i) => acc + (safeNumber(i.inst.paid_amount) || safeNumber(i.inst.amount)),
      0
    );

    return {
      previstoVencerMes,
      recebidoNoMes,
      dueInMonthCount: dueInMonth.length,
      paidInMonthCount: paidInMonth.length,
    };
  }, [allItems, currentYear, currentMonth]);

  // 4. Métricas do Dia Selecionado
  const dayStats = useMemo(() => {
    const targetDate = selectedCalendarDateKey || todayKey;

    // Recebido no dia (pagamentos efetuados nesta data)
    const recebidoNoDia = allItems
      .filter((i) => i.paidDateKey === targetDate && i.isPaid)
      .reduce((acc, i) => acc + (safeNumber(i.inst.paid_amount) || safeNumber(i.inst.amount)), 0);

    // Emprestado no dia (novos empréstimos liberados nesta data)
    const emprestadoNoDia = loans
      .filter((l) => {
        if (l.status === 'PERDA' || l.status === 'REJEITADO' || l.status === 'CANCELADO') return false;
        const createdKey = (l.created_at || l.issue_date || '').slice(0, 10);
        return createdKey === targetDate;
      })
      .reduce((acc, l) => acc + (safeNumber(l.released_amount) || safeNumber(l.requested_amount) || 0), 0);

    const paidCountToday = allItems.filter((i) => i.paidDateKey === targetDate && i.isPaid).length;

    return {
      recebidoNoDia,
      emprestadoNoDia,
      targetDate,
      paidCountToday,
    };
  }, [allItems, loans, selectedCalendarDateKey, todayKey]);

  // 5. Mapeamento dos Dados por Dia para Marcação dos Pontos no Calendário
  const dateDotsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        hasQuitado: boolean;
        hasHoje: boolean;
        hasAtrasado: boolean;
        hasFuturo: boolean;
        hasLembrete: boolean;
        itemsDue: CollectionItem[];
        itemsPaid: CollectionItem[];
      }
    >();

    allItems.forEach((item) => {
      // Ponto de vencimento
      const dueKey = item.dueDateKey;
      if (dueKey) {
        const cur = map.get(dueKey) || {
          hasQuitado: false,
          hasHoje: false,
          hasAtrasado: false,
          hasFuturo: false,
          hasLembrete: false,
          itemsDue: [],
          itemsPaid: [],
        };

        cur.itemsDue.push(item);

        if (item.isPaid) {
          cur.hasQuitado = true;
        } else if (item.isDueToday) {
          cur.hasHoje = true;
        } else if (item.isOverdue) {
          cur.hasAtrasado = true;
        } else if (item.isDueSoon) {
          cur.hasFuturo = true;
        }

        map.set(dueKey, cur);
      }

      // Ponto de recebimento na data efetiva
      if (item.isPaid && item.paidDateKey) {
        const cur = map.get(item.paidDateKey) || {
          hasQuitado: false,
          hasHoje: false,
          hasAtrasado: false,
          hasFuturo: false,
          hasLembrete: false,
          itemsDue: [],
          itemsPaid: [],
        };
        cur.hasQuitado = true;
        cur.itemsPaid.push(item);
        map.set(item.paidDateKey, cur);
      }
    });

    return map;
  }, [allItems]);

  // 6. Grid do Calendário
  const calendarDays = useMemo(() => {
    const firstDayOfWeek = new Date(currentYear, currentMonth, 1).getDay(); // 0 = Dom, 1 = Seg...
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

    const cells: Array<{
      dayNumber: number | null;
      dateKey: string | null;
      isToday: boolean;
      isSelected: boolean;
      dots?: {
        hasQuitado: boolean;
        hasHoje: boolean;
        hasAtrasado: boolean;
        hasFuturo: boolean;
        hasLembrete: boolean;
      };
    }> = [];

    // Offset antes do dia 1
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({
        dayNumber: null,
        dateKey: null,
        isToday: false,
        isSelected: false,
      });
    }

    // Dias do mês
    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dotsData = dateDotsMap.get(dateKey);

      cells.push({
        dayNumber: day,
        dateKey,
        isToday: dateKey === todayKey,
        isSelected: dateKey === selectedCalendarDateKey,
        dots: dotsData,
      });
    }

    return cells;
  }, [currentYear, currentMonth, todayKey, selectedCalendarDateKey, dateDotsMap]);

  // Navegação
  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const handleGoToCurrentMonth = () => {
    setCurrentYear(now.getFullYear());
    setCurrentMonth(now.getMonth());
    setSelectedCalendarDateKey(todayKey);
  };

  // Itens exibidos na lista inferior
  const displayedItems = useMemo(() => {
    let list = allItems;

    if (selectedCalendarDateKey) {
      list = allItems.filter(
        (i) => i.dueDateKey === selectedCalendarDateKey || (i.isPaid && i.paidDateKey === selectedCalendarDateKey)
      );
    } else {
      const monthPrefix = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
      list = allItems.filter(
        (i) => i.dueDateKey.startsWith(monthPrefix) || (i.isPaid && i.paidDateKey.startsWith(monthPrefix))
      );
    }

    if (statusFilter === 'OVERDUE') {
      list = list.filter((i) => i.isOverdue);
    } else if (statusFilter === 'TODAY') {
      list = list.filter((i) => i.isDueToday);
    } else if (statusFilter === 'PENDING') {
      list = list.filter((i) => !i.isPaid);
    } else if (statusFilter === 'PAID') {
      list = list.filter((i) => i.isPaid);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (i) =>
          (i.loan.client_name || '').toLowerCase().includes(q) ||
          (i.loan.client_phone || '').includes(q) ||
          (i.loan.client_document || '').includes(q) ||
          (i.loan.contract_number || '').toLowerCase().includes(q)
      );
    }

    return list;
  }, [allItems, selectedCalendarDateKey, currentYear, currentMonth, statusFilter, searchQuery]);

  // Ação WhatsApp
  const handleQuickCobrar = (item: CollectionItem) => {
    const instNum = item.inst.number ?? item.inst.installment_number ?? 1;
    if (onOpenWhatsAppModal) {
      onOpenWhatsAppModal({
        clientPhone: item.loan.client_phone || '',
        clientName: item.loan.client_name || '',
        loan: item.loan,
        installment: item.inst,
      });
    } else {
      const clientName = item.loan.client_name || 'Cliente';
      const valor = formatCurrencyBRL(item.calc.totalDue);
      const dataVenc = formatDateBR(item.inst.due_date);
      const msg = item.isOverdue
        ? `Olá, ${clientName}! Notamos que a parcela nº ${instNum} de ${valor} venceu em ${dataVenc}. Poderia confirmar a previsão de pagamento? - ${company.company_name || 'AlfaJuros'}`
        : `Olá, ${clientName}! Lembramos que sua parcela nº ${instNum} de ${valor} vence em ${dataVenc}. - ${company.company_name || 'AlfaJuros'}`;

      openWhatsAppWeb(item.loan.client_phone || '', msg);
    }
  };

  // Exportar CSV
  const handleExportCSV = () => {
    if (displayedItems.length === 0) return;
    const headers = ['Cliente', 'Telefone', 'Contrato', 'Parcela', 'Vencimento', 'Status', 'Valor Original', 'Juros', 'Multa', 'Total'];
    const rows = displayedItems.map((i) => {
      const instNum = i.inst.number ?? i.inst.installment_number ?? 1;
      return [
        `"${i.loan.client_name || ''}"`,
        `"${i.loan.client_phone || ''}"`,
        `"${i.loan.contract_number || i.loan.id}"`,
        `"${instNum}/${i.loan.total_installments || i.loan.months || 1}"`,
        `"${formatDateBR(i.inst.due_date)}"`,
        `"${i.isPaid ? 'Paga' : i.isOverdue ? `${i.calc.daysOverdue}d Atraso` : 'No Prazo'}"`,
        `"${formatCurrencyBRL(i.calc.originalAmount)}"`,
        `"${formatCurrencyBRL(i.calc.monthlyInterestTotal)}"`,
        `"${formatCurrencyBRL(i.calc.dailyFineTotal)}"`,
        `"${formatCurrencyBRL(i.calc.totalDue)}"`,
      ];
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `calendario_cobrancas_${selectedCalendarDateKey || `${currentYear}-${currentMonth + 1}`}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-28">
      {/* 1. SEÇÃO SUPERIOR: 🔔 Hoje */}
      <div className="bg-[#0f172a]/95 border border-slate-800/90 rounded-2xl p-5 sm:p-6 shadow-xl relative">
        <div className="flex items-center gap-2 mb-4">
          <Bell className="w-4 h-4 text-amber-400 fill-amber-400/20" />
          <h2 className="text-base font-bold text-white tracking-wide">Hoje</h2>
        </div>

        {todayItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-6 text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-3">
              <Check className="w-6 h-6 text-emerald-400 stroke-[3]" />
            </div>
            <p className="text-base font-bold text-white flex items-center gap-1.5 justify-center">
              <span>Tudo em dia!</span>
              <span>🎉</span>
            </p>
            <p className="text-xs text-slate-400 mt-1">Nenhuma cobrança para hoje</p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="text-xs text-amber-300 font-bold mb-2 flex items-center gap-1.5">
              <span>⚠️ {todayItems.length} cobrança(s) pendente(s) requerem atenção hoje:</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {todayItems.slice(0, 4).map((item) => {
                const instNum = item.inst.number ?? item.inst.installment_number ?? 1;
                return (
                  <div
                    key={`${item.loan.id}_${item.inst.id || instNum}`}
                    className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{item.loan.client_name || 'Cliente'}</p>
                      <p className="text-[11px] text-slate-400">
                        Parc. {instNum} • Venc. {formatDateBR(item.inst.due_date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-mono font-black text-rose-400">
                        {formatCurrencyBRL(item.calc.totalDue)}
                      </span>
                      <button
                        onClick={() => handleQuickCobrar(item)}
                        className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-all"
                        title="Enviar WhatsApp"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 2. SEÇÃO PRINCIPAL: CALENDÁRIO MENSAL */}
      <div className="bg-[#0f172a]/95 border border-slate-800/90 rounded-2xl p-5 sm:p-6 shadow-xl space-y-4">
        {/* Cabeçalho do Calendário e Controles */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            {/* Título com Mês e Ano */}
            <div className="flex items-center gap-2 mb-2">
              <CalendarIcon className="w-5 h-5 text-emerald-400" />
              <h1 className="text-xl sm:text-2xl font-bold text-white">
                {MONTH_NAMES[currentMonth]} {currentYear}
              </h1>
            </div>

            {/* Linha 1 de Totais: Previsto p/ vencer e Recebido no mês */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span>Previsto p/ vencer:</span>
                <strong className="text-white font-mono">{formatCurrencyBRL(monthStats.previstoVencerMes)}</strong>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span>Recebido no mês:</span>
                <strong className="text-emerald-400 font-mono">{formatCurrencyBRL(monthStats.recebidoNoMes)}</strong>
              </div>
            </div>

            {/* Linha 2 de Totais: Recebido no dia e Emprestado no dia */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300 mt-1.5">
              <div className="flex items-center gap-1.5 text-emerald-400">
                <span className="font-bold">$</span>
                <span className="text-slate-300">Recebido no dia:</span>
                <strong className="text-emerald-400 font-mono">{formatCurrencyBRL(dayStats.recebidoNoDia)}</strong>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-cyan-400 font-bold">↗</span>
                <span className="text-slate-300">Emprestado no dia:</span>
                <strong className="text-white font-mono">{formatCurrencyBRL(dayStats.emprestadoNoDia)}</strong>
              </div>
            </div>
          </div>

          {/* Controles de Navegação do Mês (Direita) */}
          <div className="flex flex-col items-start lg:items-end gap-1.5">
            <div className="flex items-center gap-1 bg-slate-900/90 border border-slate-800 rounded-xl p-1">
              <button
                onClick={handlePrevMonth}
                className="w-8 h-8 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-all cursor-pointer"
                title="Mês Anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <button
                onClick={handleGoToCurrentMonth}
                className="px-3 py-1.5 rounded-lg hover:bg-slate-800 text-xs font-bold text-slate-200 hover:text-white transition-all cursor-pointer"
              >
                Mês atual
              </button>

              <button
                onClick={handleNextMonth}
                className="w-8 h-8 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-all cursor-pointer"
                title="Próximo Mês"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Sub-label de data ativa */}
            <span className="text-[11px] text-slate-500 font-mono italic">
              {formatDateBR(selectedCalendarDateKey)} {dayStats.paidCountToday > 0 ? 'pago nesta data' : 'selecionado'}
            </span>
          </div>
        </div>

        {/* Linha dos Dias da Semana (D, S, T, Q, Q, S, S) */}
        <div className="grid grid-cols-7 gap-2 pt-4 border-t border-slate-800/80">
          {WEEKDAYS.map((w, idx) => (
            <div
              key={`weekday_${idx}`}
              className="text-center text-xs font-bold text-slate-400 py-1"
            >
              {w}
            </div>
          ))}
        </div>

        {/* Grid dos Dias do Mês */}
        <div className="grid grid-cols-7 gap-2">
          {calendarDays.map((cell, idx) => {
            if (cell.dayNumber === null) {
              return (
                <div
                  key={`empty_${idx}`}
                  className="min-h-[70px] sm:min-h-[85px] rounded-xl border border-transparent pointer-events-none opacity-0"
                />
              );
            }

            const isSelected = cell.isSelected;
            const isToday = cell.isToday;
            const dots = cell.dots;

            return (
              <div
                key={cell.dateKey || idx}
                onClick={() => {
                  if (cell.dateKey) {
                    setSelectedCalendarDateKey(cell.dateKey);
                  }
                }}
                className={`min-h-[70px] sm:min-h-[85px] p-2 rounded-xl transition-all cursor-pointer flex flex-col justify-between group ${
                  isSelected
                    ? 'border border-emerald-500/80 bg-emerald-950/20 shadow-md shadow-emerald-950/40'
                    : isToday
                    ? 'border border-emerald-500/40 bg-slate-900/60'
                    : 'border border-slate-800/50 hover:border-slate-700 bg-[#070d18]/60 hover:bg-slate-900/40'
                }`}
              >
                {/* Número do Dia (Canto Superior Esquerdo) */}
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-bold ${
                      isToday
                        ? 'text-emerald-400 font-extrabold'
                        : isSelected
                        ? 'text-emerald-300 font-extrabold'
                        : 'text-slate-300 group-hover:text-white'
                    }`}
                  >
                    {cell.dayNumber}
                  </span>
                </div>

                {/* Pontos de Status do Dia */}
                <div className="flex items-center justify-center gap-1 flex-wrap py-1">
                  {dots?.hasQuitado && (
                    <span className="w-2 h-2 rounded-full bg-[#10b981]" title="Quitado" />
                  )}
                  {dots?.hasHoje && (
                    <span className="w-2 h-2 rounded-full bg-[#eab308]" title="Hoje" />
                  )}
                  {dots?.hasAtrasado && (
                    <span className="w-2 h-2 rounded-full bg-[#ef4444]" title="Atrasado" />
                  )}
                  {dots?.hasFuturo && (
                    <span className="w-2 h-2 rounded-full bg-[#3b82f6]" title="Futuro" />
                  )}
                  {dots?.hasLembrete && (
                    <span className="w-2 h-2 rounded-full bg-[#f59e0b]" title="Lembrete" />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Legenda de Cores dos Pontos (Abaixo do Calendário) */}
        <div className="pt-4 border-t border-slate-800/80 space-y-1.5">
          <div className="flex items-center justify-center gap-4 sm:gap-6 flex-wrap text-xs text-slate-400">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]" />
              <span>Quitado</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#eab308]" />
              <span>Hoje</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]" />
              <span>Atrasado</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#3b82f6]" />
              <span>Futuro</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]" />
              <span>Lembrete</span>
            </div>
          </div>

          <p className="text-[11px] text-center text-slate-500 italic">
            Pontos = data de vencimento · Recebimentos = data efetiva do pagamento
          </p>
        </div>
      </div>

      {/* 3. LISTA DE PARCELAS / VENCIMENTOS DA DATA SELECIONADA */}
      <div className="bg-[#0f172a]/95 border border-slate-800/90 rounded-2xl p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-emerald-400" />
              <span>
                {selectedCalendarDateKey
                  ? `Vencimentos de ${formatDateBR(selectedCalendarDateKey)}`
                  : `Vencimentos de ${MONTH_NAMES[currentMonth]} ${currentYear}`}
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {displayedItems.length} parcela(s) encontrada(s)
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCSV}
              disabled={displayedItems.length === 0}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>Exportar CSV</span>
            </button>
          </div>
        </div>

        {/* Filtros e Busca */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              { id: 'ALL', label: 'Todas' },
              { id: 'TODAY', label: 'Hoje' },
              { id: 'OVERDUE', label: 'Atrasadas' },
              { id: 'PENDING', label: 'Pendentes' },
              { id: 'PAID', label: 'Pagas' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id as any)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-emerald-500 text-slate-950 font-extrabold'
                    : 'bg-slate-900/90 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Buscar cliente ou contrato..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Lista */}
        {displayedItems.length === 0 ? (
          <div className="text-center py-10 text-slate-500 space-y-1.5 bg-slate-950/40 rounded-xl border border-slate-800/60">
            <CalendarIcon className="w-8 h-8 mx-auto opacity-40 text-slate-400" />
            <p className="text-xs font-bold text-slate-400">Nenhuma parcela para esta data ou filtro.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {displayedItems.map((item) => {
              const clientName = item.loan.client_name || 'Cliente';
              const clientPhone = item.loan.client_phone || 'Sem telefone';
              const daysOverdue = item.calc.daysOverdue;
              const instNum = item.inst.number ?? item.inst.installment_number ?? 1;

              return (
                <div
                  key={`${item.loan.id}_${item.inst.id || instNum}`}
                  className="bg-[#070d18] hover:bg-slate-900/80 border border-slate-800/80 hover:border-slate-700 rounded-xl p-3.5 transition-all flex flex-col md:flex-row md:items-center justify-between gap-3 group"
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 font-mono font-black text-xs ${
                        item.isPaid
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                          : item.isOverdue
                          ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                          : item.isDueToday
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                          : 'bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      {item.isPaid ? '✓' : item.isOverdue ? `${daysOverdue}d` : `${instNum}ª`}
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-extrabold text-white group-hover:text-emerald-300 transition-colors">
                          {clientName}
                        </h4>

                        {item.isPaid ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                            PAGA
                          </span>
                        ) : item.isOverdue ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-rose-500/20 text-rose-300 border border-rose-500/40">
                            {daysOverdue}d atraso
                          </span>
                        ) : item.isDueToday ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
                            Hoje
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300">
                            No Prazo
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2 mt-0.5">
                        <span>Parc. {instNum}/{item.loan.total_installments || item.loan.months || 1}</span>
                        <span>•</span>
                        <span>Venc: {formatDateBR(item.inst.due_date)}</span>
                        <span>•</span>
                        <span>{clientPhone}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-3 border-t md:border-t-0 border-slate-800/80 pt-2.5 md:pt-0">
                    <div className="text-left md:text-right">
                      <p
                        className={`text-sm font-black font-mono ${
                          item.isPaid ? 'text-emerald-400' : item.isOverdue ? 'text-rose-400' : 'text-white'
                        }`}
                      >
                        {formatCurrencyBRL(item.calc.totalDue)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {onOpenOverdueBreakdown && item.isOverdue && (
                        <button
                          onClick={() => onOpenOverdueBreakdown(item.inst, item.loan)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors cursor-pointer"
                          title="Ver Encargos"
                        >
                          Encargos
                        </button>
                      )}

                      {onOpenPaymentModal && !item.isPaid && (
                        <button
                          onClick={() => onOpenPaymentModal(item.inst, item.loan)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-bold transition-colors cursor-pointer"
                          title="Registrar Pagamento"
                        >
                          Baixar
                        </button>
                      )}

                      {!item.isPaid && (
                        <button
                          onClick={() => handleQuickCobrar(item)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>WhatsApp</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
