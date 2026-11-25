import React, { useState } from 'react';
import { Shield, Calculator, CheckCircle2, AlertTriangle, XCircle, Users, DollarSign } from 'lucide-react';
import { ClientProfile } from '../types/fortecred';

interface Props {
  clients: ClientProfile[];
  onOpenNewLoanWithSuggestedLimit: (client: ClientProfile, suggestedLimit: number) => void;
}

export const FortecredCreditAnalysis: React.FC<Props> = ({
  clients,
  onOpenNewLoanWithSuggestedLimit,
}) => {
  const [selectedClientId, setSelectedClientId] = useState<string>(clients[0]?.id || '');
  const [requestedAmount, setRequestedAmount] = useState<number | string>(5000);
  const [months, setMonths] = useState<number | string>(12);
  const [declaredDebts, setDeclaredDebts] = useState<number | string>(0);

  const selectedClient = clients.find((c) => c.id === selectedClientId) || clients[0];

  const numAmount = requestedAmount === '' ? 0 : Number(requestedAmount);
  const numMonths = Math.max(1, months === '' ? 1 : Number(months));
  const numDebts = declaredDebts === '' ? 0 : Number(declaredDebts);

  const income = selectedClient?.monthly_income || 0;
  const maxInstallmentAllowed = income * 0.3; // Regra dos 30% da renda

  // Estimativa rápida de parcela mensal
  const estimatedRate = selectedClient?.risk_class === 'BAIXO_RISCO' ? 2.5 : selectedClient?.risk_class === 'MEDIO_RISCO' ? 3.5 : 5.0;
  const totalInterest = numAmount * (estimatedRate / 100) * numMonths;
  const totalPayable = numAmount + totalInterest;
  const estimatedInstallment = numMonths > 0 ? totalPayable / numMonths : 0;

  const isApprovedByRule = estimatedInstallment <= maxInstallmentAllowed && (income - numDebts) > estimatedInstallment;

  // Sugestão de limite máximo seguro
  const suggestedMaxLimit = Math.max(1000, Math.floor((maxInstallmentAllowed * numMonths) / (1 + (estimatedRate / 100) * numMonths)));

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-6 animate-in fade-in duration-200">
      <div className="border-b border-slate-800 pb-4">
        <h2 className="text-lg font-black text-white flex items-center gap-2">
          <Shield className="w-5 h-5 text-cyan-400" /> Módulo de Análise de Crédito & Riscos
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Simule a capacidade de pagamento do cliente com base na regra de comprometimento de até 30% da renda líquida.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Formulário da Análise */}
        <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-4">
          <h3 className="text-xs font-bold text-cyan-400 uppercase tracking-wider">Parâmetros de Análise</h3>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">Selecionar Cliente Mutuário</label>
            <select
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - CPF: {c.cpf} (Renda: R$ {c.monthly_income.toFixed(2)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-300 font-bold mb-1">Valor Solicitado (R$)</label>
              <input
                type="number"
                step="500"
                value={requestedAmount}
                onChange={(e) => setRequestedAmount(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-cyan-400 font-extrabold font-mono focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">Prazo (Meses)</label>
              <input
                type="number"
                min="1"
                max="48"
                value={months}
                onChange={(e) => setMonths(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-white font-mono focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">Outras Dívidas Mensais Informadas (R$)</label>
            <input
              type="number"
              step="100"
              value={declaredDebts}
              onChange={(e) => setDeclaredDebts(e.target.value)}
              placeholder="Ex: Aluguel, outros empréstimos..."
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {/* Resultado & Diagnóstico de Risco */}
        {selectedClient && (
          <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-bold text-slate-300">Diagnóstico de Capacidade Financeira</span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  Risco: {selectedClient.risk_class}
                </span>
              </div>

              <div className="space-y-3 mt-4 text-xs">
                <div className="flex justify-between items-center bg-slate-900 p-2.5 rounded-xl">
                  <span className="text-slate-400">Renda Mensal Declarada:</span>
                  <span className="font-extrabold text-white font-mono">
                    {income.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  </span>
                </div>

                <div className="flex justify-between items-center bg-slate-900 p-2.5 rounded-xl">
                  <span className="text-slate-400">Parcela Máxima Permitida (30% da Renda):</span>
                  <span className="font-extrabold text-cyan-400 font-mono">
                    {maxInstallmentAllowed.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  </span>
                </div>

                <div className="flex justify-between items-center bg-slate-900 p-2.5 rounded-xl">
                  <span className="text-slate-400">Parcela Estimada deste Empréstimo:</span>
                  <span className={`font-extrabold font-mono ${isApprovedByRule ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {estimatedInstallment.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  </span>
                </div>

                <div className="flex justify-between items-center bg-slate-900 p-2.5 rounded-xl border border-cyan-500/30">
                  <span className="text-slate-300 font-bold">Valor Máximo Recomendado:</span>
                  <span className="font-extrabold text-cyan-300 font-mono">
                    {suggestedMaxLimit.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  </span>
                </div>
              </div>

              {/* Status do Parecer de Crédito */}
              <div className="mt-4">
                {isApprovedByRule ? (
                  <div className="bg-emerald-950/40 border border-emerald-500/30 p-3 rounded-xl text-emerald-300 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    <span>
                      <strong>Aprovação Recomendada:</strong> A parcela estimada ({estimatedInstallment.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}) está dentro da margem de 30% da renda.
                    </span>
                  </div>
                ) : (
                  <div className="bg-rose-950/40 border border-rose-500/30 p-3 rounded-xl text-rose-300 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
                    <span>
                      <strong>Atenção - Risco Alto:</strong> A parcela estimada excede a margem máxima permitida de 30% da renda mensal.
                    </span>
                  </div>
                )}
              </div>
            </div>

            <button
              onClick={() => onOpenNewLoanWithSuggestedLimit(selectedClient, suggestedMaxLimit)}
              className="w-full mt-4 py-2.5 bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 text-black font-extrabold rounded-xl text-xs transition-all flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20"
            >
              <DollarSign className="w-4 h-4 stroke-[2.5]" />
              <span>Gerar Contrato de Empréstimo para {selectedClient.name}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
