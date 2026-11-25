import React, { useState } from 'react';
import { Trash2, AlertTriangle, Loader2, X, Calendar, User, DollarSign, Layers, Wallet } from 'lucide-react';
import { Loan } from '../types/fortecred';
import { formatCurrencyBRL, formatDateBR, safeNumber } from '../lib/fortecredCalculations';

export interface DeleteLoanActionResult {
  success: boolean;
  error?: string;
}

interface FortecredDeleteLoanModalProps {
  loan: Loan;
  onClose: () => void;
  onConfirmDelete: (loanId: string, reason?: string) => Promise<DeleteLoanActionResult | void>;
}

export function computeLoanTotalReceived(loan: Loan): number {
  const installments = loan.installments || [];
  const total = installments.reduce((sum, inst) => {
    const paidPrincipal = safeNumber(inst.paid_amount, 0);
    const paidFine = safeNumber(inst.fine_paid_amount, 0);
    const paidInterest = safeNumber(inst.interest_paid_amount, 0);
    return sum + paidPrincipal + paidFine + paidInterest;
  }, 0);
  return Math.round(total * 100) / 100;
}

export const FortecredDeleteLoanModal: React.FC<FortecredDeleteLoanModalProps> = ({
  loan,
  onClose,
  onConfirmDelete,
}) => {
  const [reason, setReason] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const originalAmount = safeNumber(loan.released_amount || loan.requested_amount, 0);
  const registrationDate = formatDateBR(loan.start_date || loan.created_at);
  const installmentCount = loan.installments?.length || loan.months || 0;
  const totalReceived = computeLoanTotalReceived(loan);

  const handleConfirm = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setErrorMessage(null);

    try {
      const result = await onConfirmDelete(loan.id, reason.trim() || undefined);
      if (result && result.success === false) {
        setErrorMessage(
          result.error || 'Não foi possível excluir o empréstimo. Nenhum dado foi alterado.'
        );
        setIsDeleting(false);
        return;
      }
      onClose();
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'Erro inesperado ao excluir empréstimo. Os dados foram preservados.'
      );
      setIsDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200"
      onClick={() => {
        if (!isDeleting) onClose();
      }}
    >
      <div
        className="bg-[#0b0f19] border border-rose-500/35 rounded-3xl w-full max-w-lg p-5 sm:p-6 space-y-4 shadow-2xl shadow-rose-950/60 text-slate-200 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center border border-rose-500/30 shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-white">Excluir Empréstimo</h3>
              <p className="text-[11px] text-slate-400 font-mono">
                Contrato #{loan.contract_number || loan.id}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onClose}
            aria-label="Fechar modal de exclusão"
            className="p-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Pergunta Obrigatória */}
        <p className="text-xs sm:text-sm text-slate-200 font-semibold leading-relaxed">
          Tem certeza de que deseja excluir este empréstimo? Esta ação afetará todas as parcelas, pagamentos e movimentações financeiras vinculadas a ele.
        </p>

        {/* Resumo do Empréstimo */}
        <div className="bg-[#0f1422] border border-slate-800/90 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="flex items-start gap-2.5 sm:col-span-2 pb-2 border-b border-slate-800/70">
            <User className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <div>
              <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                Cliente
              </span>
              <span className="text-sm font-black text-white">{loan.client_name}</span>
            </div>
          </div>

          <div className="flex items-start gap-2">
            <DollarSign className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                Valor Original
              </span>
              <span className="font-mono font-black text-white text-sm">
                {formatCurrencyBRL(originalAmount)}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2">
            <Calendar className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            <div>
              <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                Data do Registro
              </span>
              <span className="font-mono font-bold text-white text-sm">{registrationDate}</span>
            </div>
          </div>

          <div className="flex items-start gap-2">
            <Layers className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <div>
              <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                Quantidade de Parcelas
              </span>
              <span className="font-mono font-bold text-white text-sm">
                {installmentCount} {installmentCount === 1 ? 'parcela' : 'parcelas'}
              </span>
            </div>
          </div>

          {totalReceived > 0 && (
            <div className="flex items-start gap-2">
              <Wallet className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  Total Recebido Até o Momento
                </span>
                <span className="font-mono font-black text-amber-300 text-sm">
                  {formatCurrencyBRL(totalReceived)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Aviso de Impacto Financeiro */}
        <div className="bg-rose-950/30 border border-rose-500/35 rounded-2xl p-3.5 flex items-start gap-3 text-xs text-rose-200 leading-relaxed">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-extrabold text-rose-300">Impacto nos registros financeiros</p>
            <p className="text-[11px] text-rose-200/90">
              Ao confirmar, as parcelas, pagamentos recebidos (totais, parciais, juros e multas), cobranças e lançamentos de caixa vinculados a este contrato serão removidos dos totais, saldo de caixa, dashboard e relatórios.
            </p>
          </div>
        </div>

        {/* Motivo opcional para trilha de auditoria */}
        <div className="space-y-1.5">
          <label
            htmlFor="loan_deletion_reason"
            className="text-[11px] font-extrabold text-slate-300 uppercase tracking-wider block"
          >
            Motivo da exclusão (opcional)
          </label>
          <textarea
            id="loan_deletion_reason"
            value={reason}
            disabled={isDeleting}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ex.: contrato lançado em duplicidade, erro de digitação..."
            rows={2}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-500 disabled:opacity-60"
          />
        </div>

        {/* Mensagem de erro preservando os dados */}
        {errorMessage && (
          <div
            role="alert"
            className="bg-rose-500/15 border border-rose-500/40 rounded-xl p-3 text-xs text-rose-200 font-semibold text-left"
          >
            {errorMessage}
          </div>
        )}

        {/* Botões */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={isDeleting}
            onClick={onClose}
            className="px-4 py-2.5 text-xs font-extrabold text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 rounded-xl border border-slate-800 transition-colors cursor-pointer disabled:opacity-40"
          >
            CANCELAR
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={handleConfirm}
            className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-black rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-rose-600/30 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isDeleting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>EXCLUINDO...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4" />
                <span>CONFIRMAR EXCLUSÃO</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
