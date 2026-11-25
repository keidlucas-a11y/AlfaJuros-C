import React, { useState, useMemo } from 'react';
import {
  History,
  Search,
  Filter,
  Download,
  Printer,
  Users,
  DollarSign,
  Wallet,
  ShoppingBag,
  MessageSquare,
  Settings,
  User,
  Clock,
  Calendar,
  CheckCircle2,
  Copy,
  Check,
  ChevronRight,
  ShieldCheck,
  AlertCircle,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { AuditLog, RoleType } from '../types/fortecred';

interface Props {
  auditLogs: AuditLog[];
  role: RoleType;
  userEmail: string;
  onRefreshData?: () => void;
}

export const FortecredAuditView: React.FC<Props> = ({
  auditLogs,
  role,
  userEmail,
  onRefreshData,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedOperator, setSelectedOperator] = useState<string>('ALL');
  const [selectedPeriod, setSelectedPeriod] = useState<'ALL' | 'TODAY' | '7DAYS' | '30DAYS'>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Lista de operadores únicos presentes nos logs
  const operators = useMemo(() => {
    const map = new Map<string, string>();
    auditLogs.forEach((log) => {
      const email = log.user_email || 'sistema@alfajuros.com.br';
      const name = log.user_name || email.split('@')[0];
      if (!map.has(email)) {
        map.set(email, name);
      }
    });
    return Array.from(map.entries()).map(([email, name]) => ({ email, name }));
  }, [auditLogs]);

  // Filtragem dos logs
  const filteredLogs = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;
    const thirtyDaysAgo = startOfToday - 30 * 24 * 60 * 60 * 1000;

    return auditLogs.filter((log) => {
      // 1. Filtro de Categoria
      if (selectedCategory !== 'ALL') {
        const cat = log.category || 'SISTEMA';
        if (cat !== selectedCategory) return false;
      }

      // 2. Filtro de Operador
      if (selectedOperator !== 'ALL') {
        if (log.user_email !== selectedOperator) return false;
      }

      // 3. Filtro de Período
      if (selectedPeriod !== 'ALL') {
        // Tentar converter created_at
        let logTime = 0;
        if (log.created_at.includes('/')) {
          // Formato pt-BR: DD/MM/AAAA, HH:MM:SS ou DD/MM/AAAA HH:MM:SS
          const parts = log.created_at.split(' ');
          const dateParts = parts[0].replace(',', '').split('/');
          if (dateParts.length === 3) {
            logTime = new Date(Number(dateParts[2]), Number(dateParts[1]) - 1, Number(dateParts[0])).getTime();
          }
        } else {
          logTime = new Date(log.created_at).getTime();
        }

        if (logTime > 0) {
          if (selectedPeriod === 'TODAY' && logTime < startOfToday) return false;
          if (selectedPeriod === '7DAYS' && logTime < sevenDaysAgo) return false;
          if (selectedPeriod === '30DAYS' && logTime < thirtyDaysAgo) return false;
        }
      }

      // 4. Busca por texto
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matchAction = log.action?.toLowerCase().includes(term);
        const matchDetails = log.details?.toLowerCase().includes(term);
        const matchEmail = log.user_email?.toLowerCase().includes(term);
        const matchName = log.user_name?.toLowerCase().includes(term);
        const matchTarget = log.target_name?.toLowerCase().includes(term) || log.target_id?.toLowerCase().includes(term);
        return matchAction || matchDetails || matchEmail || matchName || matchTarget;
      }

      return true;
    });
  }, [auditLogs, selectedCategory, selectedOperator, selectedPeriod, searchTerm]);

  // Contadores para métricas no topo
  const metrics = useMemo(() => {
    const total = auditLogs.length;
    let clientsCount = 0;
    let loansCount = 0;
    let cashCount = 0;
    let paymentsCount = 0;

    auditLogs.forEach((l) => {
      const cat = l.category;
      if (cat === 'CLIENTES' || l.action.includes('CLIENTE')) clientsCount++;
      else if (cat === 'EMPRESTIMOS' || l.action.includes('EMPRESTIMO') || l.action.includes('CONTRATO')) loansCount++;
      else if (cat === 'CAIXA' || l.action.includes('CAIXA')) cashCount++;
      else if (cat === 'PAGAMENTOS' || l.action.includes('PAGAMENTO') || l.action.includes('PARCELA')) paymentsCount++;
    });

    return { total, clientsCount, loansCount, cashCount, paymentsCount };
  }, [auditLogs]);

  // Copiar detalhes do log
  const handleCopyDetails = (log: AuditLog) => {
    const text = `[${log.created_at}] ${log.action}\nOperador: ${log.user_name || log.user_email}\nDetalhes: ${log.details}`;
    navigator.clipboard.writeText(text);
    setCopiedId(log.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Exportar para CSV
  const handleExportCSV = () => {
    if (filteredLogs.length === 0) return;

    const headers = ['ID', 'Data/Hora', 'Operador', 'E-mail', 'Categoria', 'Ação', 'Alvo', 'Detalhes'];
    const rows = filteredLogs.map((l) => [
      l.id,
      `"${l.created_at}"`,
      `"${l.user_name || ''}"`,
      `"${l.user_email || ''}"`,
      `"${l.category || 'SISTEMA'}"`,
      `"${l.action}"`,
      `"${l.target_name || l.target_id || ''}"`,
      `"${(l.details || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `auditoria_alfajuros_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Imprimir relatório
  const handlePrint = () => {
    window.print();
  };

  // Cores e Ícones por Categoria
  const getCategoryConfig = (category?: string, action?: string) => {
    const act = action || '';
    const cat = category || '';

    if (cat === 'CLIENTES' || act.includes('CLIENTE')) {
      return {
        label: 'Clientes',
        color: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
        badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
        icon: Users,
      };
    }
    if (cat === 'EMPRESTIMOS' || act.includes('EMPRESTIMO') || act.includes('CONTRATO') || act.includes('ACORDO')) {
      return {
        label: 'Empréstimos',
        color: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
        badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
        icon: DollarSign,
      };
    }
    if (cat === 'PAGAMENTOS' || act.includes('PAGAMENTO') || act.includes('PARCELA') || act.includes('QUITACAO')) {
      return {
        label: 'Pagamentos',
        color: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        icon: CheckCircle2,
      };
    }
    if (cat === 'CAIXA' || act.includes('CAIXA') || act.includes('LANCAMENTO')) {
      return {
        label: 'Caixa',
        color: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
        badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        icon: Wallet,
      };
    }
    if (cat === 'BRIQUE' || act.includes('BRIQUE') || act.includes('PRODUTO')) {
      return {
        label: 'Brique',
        color: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
        badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
        icon: ShoppingBag,
      };
    }
    if (cat === 'COBRANCA' || act.includes('COBRANCA') || act.includes('WHATSAPP')) {
      return {
        label: 'Cobrança',
        color: 'bg-teal-500/15 text-teal-400 border-teal-500/30',
        badgeColor: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
        icon: MessageSquare,
      };
    }
    return {
      label: 'Sistema',
      color: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
      badgeColor: 'bg-slate-800 text-slate-300 border-slate-700',
      icon: Settings,
    };
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. TOPO: TÍTULO, SUBTÍTULO E AÇÕES */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#0d121d] border border-slate-800/80 rounded-3xl p-5 sm:p-6 shadow-xl">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shadow-inner">
            <History className="w-6 h-6 stroke-[2.2]" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
              Histórico & Auditoria
              <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                {filteredLogs.length} {filteredLogs.length === 1 ? 'registro' : 'registros'}
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Rastreamento em tempo real de cadastros, empréstimos, recebimentos, movimentações de caixa e alterações.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-start md:self-auto">
          {onRefreshData && (
            <button
              onClick={onRefreshData}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
              title="Recarregar dados"
            >
              <RefreshCw className="w-4 h-4 text-cyan-400" />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
          )}

          <button
            onClick={handleExportCSV}
            disabled={filteredLogs.length === 0}
            className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-slate-200 hover:text-cyan-300 text-xs font-bold flex items-center gap-2 transition-all cursor-pointer shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            title="Exportar para arquivo CSV / Excel"
          >
            <Download className="w-4 h-4 text-cyan-400" />
            <span>Exportar CSV</span>
          </button>

          <button
            onClick={handlePrint}
            className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black flex items-center gap-2 transition-all cursor-pointer shadow-lg shadow-cyan-500/20"
            title="Imprimir relatório da auditoria"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir</span>
          </button>
        </div>
      </div>

      {/* 2. CARDS DE RESUMO / MÉTRICAS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#111622] border border-slate-800/80 rounded-2xl p-4 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total de Eventos</p>
            <h3 className="text-xl sm:text-2xl font-black text-white mt-1">{metrics.total}</h3>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-center text-cyan-400">
            <ShieldCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[#111622] border border-slate-800/80 rounded-2xl p-4 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Ações em Clientes</p>
            <h3 className="text-xl sm:text-2xl font-black text-blue-400 mt-1">{metrics.clientsCount}</h3>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
            <Users className="w-5 h-5 translate-x-0.5" />
          </div>
        </div>

        <div className="bg-[#111622] border border-slate-800/80 rounded-2xl p-4 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Contratos & Empréstimos</p>
            <h3 className="text-xl sm:text-2xl font-black text-purple-400 mt-1">{metrics.loansCount}</h3>
          </div>
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[#111622] border border-slate-800/80 rounded-2xl p-4 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Lançamentos no Caixa</p>
            <h3 className="text-xl sm:text-2xl font-black text-amber-400 mt-1">{metrics.cashCount}</h3>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <Wallet className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 3. BARRA DE FILTROS E BUSCA */}
      <div className="bg-[#0f1420] border border-slate-800 rounded-2xl p-4 space-y-3 shadow-md">
        <div className="flex flex-col md:flex-row items-center gap-3">
          {/* Busca livre */}
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Pesquisar por ação, cliente, contrato, operador, detalhes..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-all"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white text-xs"
              >
                Limpar
              </button>
            )}
          </div>

          {/* Filtro de Operador */}
          <div className="w-full md:w-56">
            <select
              value={selectedOperator}
              onChange={(e) => setSelectedOperator(e.target.value)}
              aria-label="Filtrar por Operador ou Usuário"
              className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3 py-2.5 text-xs text-slate-300 focus:outline-none transition-all cursor-pointer"
            >
              <option value="ALL">Todos os Operadores</option>
              {operators.map((op) => (
                <option key={op.email} value={op.email}>
                  {op.name} ({op.email})
                </option>
              ))}
            </select>
          </div>

          {/* Filtro de Período */}
          <div className="w-full md:w-44">
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value as any)}
              aria-label="Filtrar por Período de tempo"
              className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3 py-2.5 text-xs text-slate-300 focus:outline-none transition-all cursor-pointer"
            >
              <option value="ALL">Todo o Histórico</option>
              <option value="TODAY">Apenas Hoje</option>
              <option value="7DAYS">Últimos 7 Dias</option>
              <option value="30DAYS">Últimos 30 Dias</option>
            </select>
          </div>
        </div>

        {/* Abas de Categorias rápidas */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar pt-1 border-t border-slate-800/80">
          {[
            { id: 'ALL', label: 'Todas as Ações', icon: Filter },
            { id: 'CLIENTES', label: 'Clientes', icon: Users },
            { id: 'EMPRESTIMOS', label: 'Empréstimos & Contratos', icon: DollarSign },
            { id: 'PAGAMENTOS', label: 'Pagamentos & Baixas', icon: CheckCircle2 },
            { id: 'CAIXA', label: 'Caixa & Financeiro', icon: Wallet },
            { id: 'BRIQUE', label: 'Vendas (Brique)', icon: ShoppingBag },
            { id: 'COBRANCA', label: 'Cobrança & WhatsApp', icon: MessageSquare },
            { id: 'SISTEMA', label: 'Configurações & Sistema', icon: Settings },
          ].map((cat) => {
            const Icon = cat.icon;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                  isSelected
                    ? 'bg-cyan-500 text-slate-950 font-black shadow-md shadow-cyan-500/20'
                    : 'bg-slate-900/90 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-800/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. LISTA DE LOGS COM DESIGN DE LINHA DO TEMPO */}
      {filteredLogs.length === 0 ? (
        <div className="bg-[#0f1420] border border-slate-800 rounded-3xl p-12 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-500 mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-white">Nenhum registro encontrado</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Não foram encontradas atividades correspondentes aos filtros selecionados. Tente alterar os critérios de busca ou redefinir os filtros.
          </p>
          {(searchTerm || selectedCategory !== 'ALL' || selectedOperator !== 'ALL' || selectedPeriod !== 'ALL') && (
            <button
              onClick={() => {
                setSearchTerm('');
                setSelectedCategory('ALL');
                setSelectedOperator('ALL');
                setSelectedPeriod('ALL');
              }}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-400 text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-2"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Limpar todos os filtros
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredLogs.map((log) => {
            const catConfig = getCategoryConfig(log.category, log.action);
            const CatIcon = catConfig.icon;
            const isCopied = copiedId === log.id;

            return (
              <div
                key={log.id}
                className="bg-[#111622] hover:bg-[#141b2b] border border-slate-800/80 hover:border-slate-700/80 rounded-2xl p-4 sm:p-5 transition-all shadow-sm group"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  {/* Lado Esquerdo: Ícone + Título + Detalhes */}
                  <div className="flex items-start gap-3.5 flex-1 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${catConfig.color}`}
                    >
                      <CatIcon className="w-5 h-5" />
                    </div>

                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${catConfig.badgeColor}`}
                        >
                          {catConfig.label}
                        </span>

                        <span className="text-xs font-black text-white tracking-wide">
                          {log.action}
                        </span>

                        {log.target_name && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-800/80 text-cyan-300 border border-slate-700/50">
                            {log.target_name}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed font-normal break-words">
                        {log.details}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-400">
                        <div className="flex items-center gap-1 text-slate-400">
                          <User className="w-3.5 h-3.5 text-slate-500" />
                          <span className="font-bold text-slate-300">
                            {log.user_name || log.user_email?.split('@')[0] || 'Operador'}
                          </span>
                          <span className="text-slate-500 text-[10px]">({log.user_email})</span>
                        </div>

                        <div className="flex items-center gap-1 font-mono text-slate-400">
                          <Clock className="w-3 h-3 text-slate-500" />
                          <span>{log.created_at}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Lado Direito: Ações rápidas */}
                  <div className="flex items-center gap-2 self-end sm:self-start shrink-0">
                    <button
                      onClick={() => handleCopyDetails(log)}
                      className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-white text-xs flex items-center gap-1 transition-all cursor-pointer"
                      title="Copiar informações do registro"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-[10px] text-emerald-400 font-bold">Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span className="text-[10px] hidden sm:inline">Copiar</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
