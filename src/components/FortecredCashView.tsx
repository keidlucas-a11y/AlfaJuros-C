import React, { useState } from 'react';
import { Wallet, ArrowDownRight, ArrowUpRight, PlusCircle, Filter, DollarSign, Calendar, FileText, ShoppingBag, Shield } from 'lucide-react';
import { CashTransaction } from '../types/fortecred';

interface Props {
  cashTransactions: CashTransaction[];
  onAddTransaction: (transaction: Omit<CashTransaction, 'id' | 'created_at'>) => void;
}

export const FortecredCashView: React.FC<Props> = ({
  cashTransactions,
  onAddTransaction,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [type, setType] = useState<'ENTRADA' | 'SAIDA'>('ENTRADA');
  const [amount, setAmount] = useState<number | string>(500);
  const [category, setCategory] = useState<string>('APORTE');
  const [description, setDescription] = useState<string>('');
  const [originFilter, setOriginFilter] = useState<'TODOS' | 'EMPRESTIMO' | 'BRIQUE'>('TODOS');

  const filteredTransactions = (cashTransactions || []).filter((tx) => {
    if (originFilter === 'TODOS') return true;
    if (originFilter === 'BRIQUE') return tx.origin === 'BRIQUE' || tx.category.includes('BRIQUE');
    if (originFilter === 'EMPRESTIMO') return !tx.origin || tx.origin === 'EMPRESTIMO';
    return true;
  });

  const totalEntradas = filteredTransactions
    .filter((t) => t.type === 'ENTRADA')
    .reduce((acc, t) => acc + (t.amount || 0), 0);

  const totalSaidas = filteredTransactions
    .filter((t) => t.type === 'SAIDA')
    .reduce((acc, t) => acc + (t.amount || 0), 0);

  const saldoLiquido = totalEntradas - totalSaidas;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = amount === '' ? 0 : Number(amount);
    if (numAmount <= 0 || !description.trim()) {
      alert('Informe um valor e uma descrição válidos.');
      return;
    }

    onAddTransaction({
      type,
      amount: numAmount,
      category,
      description: description.trim(),
      date: new Date().toISOString(),
      operator_email: 'financeiro@alfajuros.com.br',
      origin: category.includes('BRIQUE') ? 'BRIQUE' : 'EMPRESTIMO',
    });

    setAmount(500);
    setDescription('');
    setModalOpen(false);
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-black text-white flex items-center gap-2">
            <Wallet className="w-5 h-5 text-cyan-400" /> Fluxo de Caixa & Tesouraria
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Controle de entradas e saídas integradas (Empréstimos e Brique).
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Filtro de Origem Módulo */}
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
            <button
              onClick={() => setOriginFilter('TODOS')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                originFilter === 'TODOS'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Todos
            </button>
            <button
              onClick={() => setOriginFilter('EMPRESTIMO')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1 ${
                originFilter === 'EMPRESTIMO'
                  ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Shield className="w-3.5 h-3.5" /> Empréstimos
            </button>
            <button
              onClick={() => setOriginFilter('BRIQUE')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1 ${
                originFilter === 'BRIQUE'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" /> Brique
            </button>
          </div>

          <button
            onClick={() => setModalOpen(true)}
            className="px-4 py-2.5 bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 text-white font-extrabold rounded-xl text-xs transition-all flex items-center gap-2 shadow-lg shadow-cyan-500/20 shrink-0 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 stroke-[2.5]" />
            <span>Lançar Transação</span>
          </button>
        </div>
      </div>

      {/* Cards de Saldo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Total Entradas</span>
          <p className="text-xl font-black text-emerald-400 font-mono mt-1">
            + {totalEntradas.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
          </p>
        </div>

        <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Total Saídas</span>
          <p className="text-xl font-black text-rose-400 font-mono mt-1">
            - {totalSaidas.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
          </p>
        </div>

        <div className="bg-slate-950 p-4 rounded-2xl border border-cyan-500/30">
          <span className="text-[11px] font-bold text-cyan-400 uppercase">
            Saldo Líquido ({originFilter === 'TODOS' ? 'Consolidado' : originFilter})
          </span>
          <p className="text-xl font-black text-cyan-300 font-mono mt-1">
            {saldoLiquido.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
          </p>
        </div>
      </div>

      {/* Extrato do Caixa */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold text-slate-300 uppercase">
          Extrato de Movimentações ({filteredTransactions.length})
        </h3>
        {filteredTransactions.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">Nenhuma movimentação encontrada para o filtro selecionado.</p>
        ) : (
          <div className="space-y-2">
            {filteredTransactions.map((tx) => {
              const isBrique = tx.origin === 'BRIQUE' || tx.category.includes('BRIQUE');
              return (
                <div
                  key={tx.id}
                  className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 flex items-center justify-between text-xs hover:border-slate-700 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        tx.type === 'ENTRADA' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'
                      }`}
                    >
                      {tx.type === 'ENTRADA' ? <ArrowDownRight className="w-5 h-5" /> : <ArrowUpRight className="w-5 h-5" />}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-bold text-white">{tx.description}</p>
                        {isBrique ? (
                          <span className="px-1.5 py-0.5 text-[9px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-md uppercase">
                            Brique
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 text-[9px] font-extrabold bg-blue-500/20 text-blue-300 border border-blue-500/30 rounded-md uppercase">
                            Empréstimo
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                        {tx.category} • {tx.date || (tx as any).created_at || 'Data N/D'}
                      </p>
                    </div>
                  </div>

                  <span className={`font-mono font-bold text-sm ${tx.type === 'ENTRADA' ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {tx.type === 'ENTRADA' ? '+' : '-'} {tx.amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal de Nova Transação */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 w-full max-w-md space-y-4">
            <h3 className="font-black text-white text-base">Nova Movimentação de Caixa</h3>

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setType('ENTRADA')}
                  className={`p-2 rounded-xl font-bold ${
                    type === 'ENTRADA' ? 'bg-emerald-600 text-white' : 'bg-slate-950 text-slate-400'
                  }`}
                >
                  🟢 Entrada
                </button>
                <button
                  type="button"
                  onClick={() => setType('SAIDA')}
                  className={`p-2 rounded-xl font-bold ${
                    type === 'SAIDA' ? 'bg-rose-600 text-white' : 'bg-slate-950 text-slate-400'
                  }`}
                >
                  🔴 Saída
                </button>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Valor (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Categoria</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2 text-white"
                >
                  <option value="APORTE">Aporte de Capital (Empréstimos)</option>
                  <option value="PAGAMENTO_PARCELA">Pagamento de Parcela (Empréstimos)</option>
                  <option value="EMPRESTIMO_LIBERADO">Liberação de Empréstimo</option>
                  <option value="DESPESA">Despesa Operacional</option>
                  <option value="COMPRA_ESTOQUE_BRIQUE">Compra de Estoque (Brique)</option>
                  <option value="VENDA_PRODUTO_BRIQUE">Venda de Produto (Brique)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Descrição</label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Aporte do Sócio João..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3 py-1.5 bg-slate-800 text-slate-300 rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-cyan-500 text-slate-950 font-extrabold rounded-xl cursor-pointer"
                >
                  Confirmar Lançamento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
