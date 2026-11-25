import React from 'react';
import { X, Calculator, Calendar, DollarSign, AlertTriangle, ShieldAlert } from 'lucide-react';
import { Installment, Loan, OverdueSettings } from '../types/fortecred';
import { calculateInstallmentOverdue, formatDateBR } from '../lib/fortecredCalculations';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  installment: Installment | null;
  loan: Loan | null;
  settings: OverdueSettings;
}

export const FortecredOverdueBreakdownModal: React.FC<Props> = ({
  isOpen,
  onClose,
  installment,
  loan,
  settings,
}) => {
  if (!isOpen || !installment) return null;

  const result = calculateInstallmentOverdue(installment, settings, undefined, loan);
  const todayStr = new Date().toLocaleDateString('pt-BR');

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-cyan-500/30 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="bg-slate-950 p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-white">Memória de Cálculo do Atraso</h2>
              <p className="text-xs text-slate-400">
                Detalhamento dos encargos de multa diária e juros mensais.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-white rounded-xl bg-slate-900">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          {/* Informações da Parcela */}
          <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Parcela:</span>
              <span className="font-bold text-white">#{installment.number} de {loan?.months || 12}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Data de Vencimento:</span>
              <span className="font-mono text-cyan-400 font-bold">{formatDateBR(installment.due_date)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Data do Cálculo:</span>
              <span className="font-mono text-slate-300">{todayStr}</span>
            </div>
            <div className="flex justify-between items-center border-t border-slate-800 pt-1">
              <span className="text-slate-400">Total de Dias de Atraso:</span>
              <span className="font-mono font-black text-rose-400 text-sm">
                {result.generalDaysOverdue} dias
              </span>
            </div>
            {result.finePaidDays > 0 && (
              <div className="flex justify-between items-center border-t border-slate-800/60 pt-1">
                <span className="text-emerald-400 font-bold">Multa Diária Já Quitada:</span>
                <span className="font-mono font-bold text-emerald-400 text-xs">
                  {result.finePaidDays} dia(s) = {result.finePaidAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </span>
              </div>
            )}
          </div>

          {/* Discriminação dos Encargos */}
          <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-3">
            <h3 className="font-bold text-cyan-400 uppercase text-[11px] tracking-wider">
              Composição Discriminada do Valor
            </h3>

            <div className="flex justify-between items-center">
              <span className="text-slate-300">1. Valor Original / Restante da Parcela:</span>
              <span className="font-mono font-bold text-white">
                {result.remainingPrincipal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
              </span>
            </div>

            <div className="flex justify-between items-center border-t border-slate-900 pt-2">
              <div>
                <span className="text-slate-300 block">2. Multa Diária Pendente:</span>
                <span className="text-[10px] text-slate-500">
                  {result.daysOverdue} dias pendentes × R$ {result.dailyFineUnit.toFixed(2)} / dia
                </span>
              </div>
              <span className="font-mono font-bold text-cyan-400">
                + {result.dailyFineTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
              </span>
            </div>

            <div className="flex justify-between items-center border-t border-slate-900 pt-2">
              <div>
                <span className="text-slate-300 block">3. Juros Mensais por Período de Atraso:</span>
                <span className="text-[10px] text-slate-500">
                  {result.monthlyPeriods} período(s) de 30 dias × {result.monthlyInterestRate}% / mês
                </span>
              </div>
              <span className="font-mono font-bold text-cyan-400">
                + {result.monthlyInterestTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
              </span>
            </div>

            {/* Total Atualizado */}
            <div className="bg-slate-900 border border-cyan-500/40 p-3.5 rounded-xl flex justify-between items-center mt-3">
              <span className="font-extrabold text-white text-xs">Total Atualizado para Cobrança:</span>
              <span className="font-mono font-black text-cyan-300 text-base">
                {result.totalDue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
              </span>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              onClick={onClose}
              className="w-full py-2 bg-cyan-500 text-slate-950 font-extrabold rounded-xl text-xs"
            >
              Fechar Memória de Cálculo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
