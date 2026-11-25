import React, { useState } from 'react';
import {
  DollarSign,
  Search,
  Filter,
  CheckCircle,
  XCircle,
  Clock,
  ChevronDown,
  ChevronUp,
  User,
  Calendar,
  CreditCard,
  Crown,
  ShieldAlert,
  Check,
  Ban
} from 'lucide-react';
import { Loan, LoanStatus, RoleType } from '../types/loan';
import { formatDateBR } from '../lib/fortecredCalculations';

interface Props {
  loans: Loan[];
  role: RoleType;
  onUpdateStatus: (loanId: string, newStatus: LoanStatus) => void;
  onToggleInstallment: (loanId: string, installmentId: string) => void;
}

export const LoanList: React.FC<Props> = ({ loans, role, onUpdateStatus, onToggleInstallment }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('TODOS');
  const [expandedLoanId, setExpandedLoanId] = useState<string | null>(null);

  const filteredLoans = loans.filter((loan) => {
    const matchesSearch =
      loan.client_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      loan.client_cpf.includes(searchTerm) ||
      loan.purpose.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === 'TODOS' || loan.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const getStatusBadge = (status: LoanStatus) => {
    switch (status) {
      case 'EM_ANALISE':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
            <Clock className="w-3 h-3 text-cyan-400" /> Em Análise
          </span>
        );
      case 'APROVADO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            <CheckCircle className="w-3 h-3 text-emerald-400" /> Ativo / Aprovado
          </span>
        );
      case 'QUITADO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-500/15 text-blue-300 border border-blue-500/30">
            <CheckCircle className="w-3 h-3 text-blue-400" /> Quitado
          </span>
        );
      case 'REJEITADO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30">
            <XCircle className="w-3 h-3 text-rose-400" /> Rejeitado
          </span>
        );
    }
  };

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-emerald-400" /> Gestão de Empréstimos Cadastrados
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Acompanhe o status das solicitações, cronogramas de parcelas e liquidações.
          </p>
        </div>

        {/* Search & Filter Inputs */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Buscar cliente, CPF ou finalidade..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="relative">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
            >
              <option value="TODOS">Todos os Status</option>
              <option value="EM_ANALISE">Em Análise</option>
              <option value="APROVADO">Aprovados</option>
              <option value="QUITADO">Quitados</option>
              <option value="REJEITADO">Rejeitados</option>
            </select>
          </div>
        </div>
      </div>

      {/* Lista de Empréstimos */}
      <div className="space-y-4">
        {filteredLoans.length === 0 ? (
          <div className="text-center py-12 text-slate-500 text-xs italic bg-slate-950/40 rounded-2xl border border-slate-800/60">
            Nenhum empréstimo encontrado com os filtros selecionados.
          </div>
        ) : (
          filteredLoans.map((loan) => {
            const isExpanded = expandedLoanId === loan.id;
            const paidCount = loan.installments?.filter((i) => i.status === 'PAGA').length || 0;
            const totalCount = loan.installments?.length || loan.months;

            return (
              <div
                key={loan.id}
                className="bg-slate-950/70 border border-slate-800/80 rounded-2xl overflow-hidden transition-all hover:border-slate-700/80"
              >
                {/* Header Resumido do Card */}
                <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700/60 flex items-center justify-center text-slate-300 font-bold font-mono text-sm shrink-0">
                      R$
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-200">{loan.client_name}</span>
                        <span className="text-[11px] font-mono text-slate-500">({loan.client_cpf})</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        <span className="text-emerald-400 font-semibold">{loan.purpose}</span> • {loan.months}x de{' '}
                        <strong className="text-slate-200">
                          {loan.monthly_payment.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                        </strong>
                      </p>
                    </div>
                  </div>

                  {/* Detalhes de Valores & Ações */}
                  <div className="flex flex-wrap items-center justify-between md:justify-end gap-3">
                    <div className="text-left md:text-right">
                      <p className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">Total Contratado</p>
                      <p className="text-sm font-extrabold text-slate-100 font-mono">
                        {loan.total_payable.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                      </p>
                    </div>

                    <div>{getStatusBadge(loan.status)}</div>

                    {/* Botões de Ação Admin */}
                    {role === 'ADMIN' && loan.status === 'EM_ANALISE' && (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => onUpdateStatus(loan.id, 'APROVADO')}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 shadow-sm"
                          title="Aprovar Empréstimo"
                        >
                          <Check className="w-3.5 h-3.5" /> Aprovar
                        </button>
                        <button
                          onClick={() => onUpdateStatus(loan.id, 'REJEITADO')}
                          className="px-2.5 py-1 bg-rose-600/80 hover:bg-rose-600 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1"
                          title="Rejeitar Solicitação"
                        >
                          <Ban className="w-3.5 h-3.5" /> Rejeitar
                        </button>
                      </div>
                    )}

                    {role === 'ADMIN' && loan.status === 'APROVADO' && (
                      <button
                        onClick={() => onUpdateStatus(loan.id, 'QUITADO')}
                        className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1"
                      >
                        <CheckCircle className="w-3.5 h-3.5" /> Marcar Quitado
                      </button>
                    )}

                    {/* Botão para Expandir Cronograma de Parcelas */}
                    <button
                      onClick={() => setExpandedLoanId(isExpanded ? null : loan.id)}
                      className="p-2 text-slate-400 hover:text-slate-100 transition-colors bg-slate-900 border border-slate-800 rounded-xl"
                      title="Ver Parcelas"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Seção Expandida com Tabela de Parcelas */}
                {isExpanded && (
                  <div className="bg-slate-950/90 border-t border-slate-800 p-4 space-y-3 animate-in fade-in duration-200">
                    <div className="flex items-center justify-between text-xs text-slate-400 border-b border-slate-800/80 pb-2">
                      <span className="font-semibold text-slate-300">Cronograma e Baixa de Parcelas</span>
                      <span>
                        Progresso: <strong className="text-emerald-400">{paidCount}/{totalCount}</strong> parcelas pagas
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {loan.installments?.map((inst) => (
                        <div
                          key={inst.id}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs transition-all ${
                            inst.status === 'PAGA'
                              ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300'
                              : 'bg-slate-900/90 border-slate-800 text-slate-300'
                          }`}
                        >
                          <div>
                            <p className="font-bold">Parcela #{inst.number}</p>
                            <p className="text-[10px] text-slate-400">Vencimento: {formatDateBR(inst.due_date)}</p>
                            <p className="font-mono text-xs font-semibold mt-0.5">
                              {inst.amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                            </p>
                          </div>

                          <button
                            onClick={() => onToggleInstallment(loan.id, inst.id)}
                            className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] transition-colors ${
                              inst.status === 'PAGA'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
                                : 'bg-slate-800 hover:bg-emerald-600 text-slate-300 hover:text-white border border-slate-700'
                            }`}
                          >
                            {inst.status === 'PAGA' ? 'Paga ✓' : 'Marcar Paga'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
