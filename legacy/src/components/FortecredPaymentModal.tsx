import React, { useState, useEffect } from 'react';
import {
  X,
  DollarSign,
  CheckCircle2,
  Calculator,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  Percent,
  Sparkles,
  ArrowRight,
  TrendingUp,
  RefreshCw,
  Flame,
  Coins,
  Calendar,
  Clock,
  Info,
} from 'lucide-react';
import {
  Installment,
  Loan,
  OverdueSettings,
  PaymentMethod,
  PaymentOptionType,
} from '../types/fortecred';
import {
  calculateInstallmentOverdue,
  safeNumber,
  addOneMonthToDateStr,
  formatDateBR,
} from '../lib/fortecredCalculations';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  installment: Installment | null;
  loan: Loan | null;
  settings: OverdueSettings;
  onRegisterPayment: (paymentData: {
    loanId: string;
    installmentId: string;
    amountPaid: number;
    principalPaid?: number;
    finePaidAmount?: number;
    interestPaidAmount?: number;
    markAsPaid?: boolean;
    paymentMethod: PaymentMethod;
    paymentType: PaymentOptionType;
    discount: number;
    notes: string;
  }) => void;
}

export type PaymentMode =
  | 'QUITAR_TOTAL'
  | 'APENAS_JUROS'
  | 'MULTA_E_JUROS'
  | 'APENAS_MULTA'
  | 'VALOR_SEM_MULTA'
  | 'ACORDO_LIVRE';

export const FortecredPaymentModal: React.FC<Props> = ({
  isOpen,
  onClose,
  installment,
  loan,
  settings,
  onRegisterPayment,
}) => {
  if (!isOpen || !installment || !loan) return null;

  const overdueCalc = calculateInstallmentOverdue(installment, settings, undefined, loan);
  const calculatedFine = overdueCalc.dailyFineTotal;
  const hasOverdue = overdueCalc.daysOverdue > 0 || overdueCalc.generalDaysOverdue > 0;

  // Juros e Principal do Contrato para esta parcela
  const numInstallments = Math.max(1, loan.installments?.length || loan.months || 1);
  const loanPrincipal = safeNumber(loan.released_amount || loan.requested_amount, 0);
  const totalPayable = safeNumber(loan.total_payable, 0);
  const principalPerInst = Math.round((loanPrincipal / numInstallments) * 100) / 100;

  let baseContractInterest = 0;
  if (loanPrincipal > 0 && totalPayable > loanPrincipal) {
    baseContractInterest = (totalPayable - loanPrincipal) / numInstallments;
  } else if (installment.amount > 0 && principalPerInst > 0 && installment.amount > principalPerInst) {
    baseContractInterest = installment.amount - principalPerInst;
  } else if (loan.interest_rate && loan.interest_rate > 0 && principalPerInst > 0) {
    baseContractInterest = (principalPerInst * loan.interest_rate) / 100;
  } else if (installment.amount > 0) {
    baseContractInterest = installment.amount;
  }
  baseContractInterest = Math.round(baseContractInterest * 100) / 100;

  // Valores de referência
  const remainingPrincipal = Math.max(0, safeNumber(installment.amount) - safeNumber(installment.paid_amount, 0));
  const fineAndInterestAmount = Math.round((baseContractInterest + calculatedFine) * 100) / 100;
  const totalWithFineAmount = Math.round((remainingPrincipal + calculatedFine) * 100) / 100;

  // Data do próximo vencimento calculada para rolagens (+1 mês)
  const nextDueDatePreview = addOneMonthToDateStr(installment.due_date);
  const nextDueDateFormatted = formatDateBR(nextDueDatePreview);

  // Estados do Modal
  const isDefaultComMulta = hasOverdue && calculatedFine > 0;

  const [selectedMode, setSelectedMode] = useState<PaymentMode>('QUITAR_TOTAL');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('PIX');
  const [customAmount, setCustomAmount] = useState<number | string>(
    isDefaultComMulta ? totalWithFineAmount : remainingPrincipal
  );
  const [customFineAmount, setCustomFineAmount] = useState<number | string>(
    isDefaultComMulta ? calculatedFine : 0
  );
  const [chargeFine, setChargeFine] = useState<boolean>(isDefaultComMulta);
  const [markAsFullySettled, setMarkAsFullySettled] = useState<boolean>(true);
  const [notes, setNotes] = useState<string>(
    isDefaultComMulta
      ? `Quitação da Parcela com Multa de Atraso (${overdueCalc.daysOverdue} dias)`
      : 'Pagamento Total da Parcela'
  );

  // Inicializar quando abrir
  useEffect(() => {
    if (hasOverdue && calculatedFine > 0) {
      setSelectedMode('QUITAR_TOTAL');
      setChargeFine(true);
      setCustomAmount(totalWithFineAmount);
      setCustomFineAmount(calculatedFine);
      setMarkAsFullySettled(true);
      setNotes(`Quitação da Parcela com Multa de Atraso (${overdueCalc.daysOverdue} dias)`);
    } else {
      setSelectedMode('QUITAR_TOTAL');
      setChargeFine(false);
      setCustomAmount(remainingPrincipal);
      setCustomFineAmount(0);
      setMarkAsFullySettled(true);
      setNotes('Pagamento Total da Parcela');
    }
  }, [installment.id, loan.id, remainingPrincipal, totalWithFineAmount, calculatedFine, overdueCalc.daysOverdue, hasOverdue]);

  // Manipular troca de modalidade
  const handleModeChange = (mode: PaymentMode) => {
    setSelectedMode(mode);

    if (mode === 'QUITAR_TOTAL') {
      const shouldCharge = hasOverdue && calculatedFine > 0 && chargeFine;
      setCustomAmount(shouldCharge ? totalWithFineAmount : remainingPrincipal);
      setMarkAsFullySettled(true);
      setNotes(
        shouldCharge
          ? `Quitação da Parcela com Multa de Atraso (${overdueCalc.daysOverdue} dias)`
          : hasOverdue && calculatedFine > 0
          ? 'Quitação da Parcela (Multa de atraso isenta)'
          : 'Pagamento Total da Parcela'
      );
    } else if (mode === 'APENAS_JUROS') {
      setCustomAmount(baseContractInterest > 0 ? baseContractInterest : remainingPrincipal);
      setChargeFine(false);
      setCustomFineAmount(0);
      setMarkAsFullySettled(false);
      setNotes('Rolagem / Renovação: Pagamento Apenas dos Juros do Mês');
    } else if (mode === 'MULTA_E_JUROS') {
      setCustomAmount(fineAndInterestAmount);
      setChargeFine(true);
      setCustomFineAmount(calculatedFine);
      setMarkAsFullySettled(false);
      setNotes(`Rolagem: Pagamento de Juros e Multa de Atraso (${overdueCalc.daysOverdue} dias)`);
    } else if (mode === 'APENAS_MULTA') {
      const fineVal = calculatedFine > 0 ? calculatedFine : 0;
      setCustomAmount(fineVal);
      setChargeFine(true);
      setCustomFineAmount(fineVal);
      setMarkAsFullySettled(false);
      setNotes(`Recebimento de Multa de Atraso (${overdueCalc.daysOverdue} dias)`);
    } else if (mode === 'VALOR_SEM_MULTA') {
      setCustomAmount(remainingPrincipal);
      setChargeFine(false);
      setCustomFineAmount(0);
      setMarkAsFullySettled(true);
      setNotes(
        hasOverdue && calculatedFine > 0
          ? 'Quitação da Parcela (Isenção total de multa)'
          : 'Pagamento Total da Parcela'
      );
    } else if (mode === 'ACORDO_LIVRE') {
      setCustomAmount(remainingPrincipal > 0 ? remainingPrincipal : installment.amount);
      setChargeFine(false);
      setCustomFineAmount(0);
      setMarkAsFullySettled(true);
      setNotes('Pagamento / Acordo Comercial Negociado');
    }
  };

  // Alternar multa na opção de Quitar Total
  const handleToggleFineInQuitar = (charge: boolean) => {
    if (charge) {
      setSelectedMode('QUITAR_TOTAL');
      setChargeFine(true);
      setCustomAmount(totalWithFineAmount);
      setCustomFineAmount(calculatedFine);
      setNotes(`Quitação da Parcela com Multa de Atraso (${overdueCalc.daysOverdue} dias)`);
    } else {
      setSelectedMode('VALOR_SEM_MULTA');
      setChargeFine(false);
      setCustomAmount(remainingPrincipal);
      setCustomFineAmount(0);
      setNotes('Quitação da Parcela (Isenção total de multa)');
    }
  };

  // Cálculos dinâmicos em tempo real com base no que o usuário digitou
  const currentAmountNum = Math.max(0, customAmount === '' ? 0 : Number(customAmount));
  let effectiveFinePaid = 0;
  let effectivePrincipalPaid = 0;
  let effectiveInterestPaid = 0;

  if (selectedMode === 'APENAS_JUROS') {
    effectiveFinePaid = 0;
    effectiveInterestPaid = currentAmountNum;
    effectivePrincipalPaid = 0;
  } else if (selectedMode === 'APENAS_MULTA') {
    effectiveFinePaid = currentAmountNum;
    effectiveInterestPaid = 0;
    effectivePrincipalPaid = 0;
  } else if (selectedMode === 'MULTA_E_JUROS') {
    effectiveFinePaid = Math.min(currentAmountNum, calculatedFine > 0 ? calculatedFine : 0);
    effectiveInterestPaid = Math.max(0, currentAmountNum - effectiveFinePaid);
    effectivePrincipalPaid = 0;
  } else if (selectedMode === 'VALOR_SEM_MULTA') {
    effectiveFinePaid = 0;
    effectivePrincipalPaid = currentAmountNum;
    effectiveInterestPaid = 0;
  } else if (selectedMode === 'QUITAR_TOTAL') {
    if (chargeFine && calculatedFine > 0) {
      effectiveFinePaid = Math.min(currentAmountNum, calculatedFine);
      effectivePrincipalPaid = Math.max(0, currentAmountNum - effectiveFinePaid);
    } else {
      effectiveFinePaid = 0;
      effectivePrincipalPaid = currentAmountNum;
    }
    effectiveInterestPaid = 0;
  } else {
    // ACORDO_LIVRE
    if (chargeFine) {
      const fineVal = customFineAmount === '' ? 0 : Number(customFineAmount);
      effectiveFinePaid = Math.min(currentAmountNum, fineVal > 0 ? fineVal : calculatedFine);
      effectivePrincipalPaid = Math.max(0, currentAmountNum - effectiveFinePaid);
    } else {
      effectiveFinePaid = 0;
      effectivePrincipalPaid = currentAmountNum;
    }
    effectiveInterestPaid = 0;
  }

  // Lucro gerado nesta operação:
  // 1. Lucro de Contrato = tudo que receber de principal acima do custo do principal proporcional desta parcela
  const contractProfitCalculated = Math.max(0, effectivePrincipalPaid - principalPerInst);
  // 2. Lucro de Multa = efetivamente cobrado de multa
  // 3. Lucro de Rolagem = juros de renovação
  const totalProfitFromThisPayment = contractProfitCalculated + effectiveFinePaid + effectiveInterestPaid;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (currentAmountNum <= 0) {
      alert('Informe um valor de pagamento válido maior que zero.');
      return;
    }

    let paymentType: PaymentOptionType = 'TOTAL';
    let shouldMarkAsPaid = false;

    if (selectedMode === 'APENAS_JUROS') {
      paymentType = 'APENAS_JUROS';
      shouldMarkAsPaid = false;
    } else if (selectedMode === 'APENAS_MULTA') {
      paymentType = 'APENAS_MULTA';
      shouldMarkAsPaid = false;
    } else if (selectedMode === 'MULTA_E_JUROS') {
      paymentType = 'MULTA_E_JUROS';
      shouldMarkAsPaid = false;
    } else if (selectedMode === 'VALOR_SEM_MULTA') {
      paymentType = 'TOTAL';
      shouldMarkAsPaid = true;
    } else if (selectedMode === 'QUITAR_TOTAL') {
      paymentType = 'TOTAL';
      shouldMarkAsPaid = true;
    } else if (selectedMode === 'ACORDO_LIVRE') {
      paymentType = markAsFullySettled ? 'TOTAL' : 'PARCIAL';
      shouldMarkAsPaid = markAsFullySettled || effectivePrincipalPaid >= remainingPrincipal;
    }

    onRegisterPayment({
      loanId: loan.id,
      installmentId: installment.id,
      amountPaid: currentAmountNum,
      principalPaid: effectivePrincipalPaid,
      finePaidAmount: effectiveFinePaid,
      interestPaidAmount: effectiveInterestPaid,
      markAsPaid: shouldMarkAsPaid,
      paymentMethod,
      paymentType,
      discount: Math.max(0, (installment.amount + (chargeFine ? calculatedFine : 0)) - currentAmountNum),
      notes: notes.trim(),
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 my-auto">
        {/* Header */}
        <div className="bg-slate-950 p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <DollarSign className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-white flex items-center gap-2">
                <span>Receber Pagamento: {loan.client_name || 'Cliente'}</span>
              </h2>
              <p className="text-xs text-slate-400">
                Contrato #{loan.contract_number} • Parcela #{installment.number} de {numInstallments}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl bg-slate-900 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 text-xs">
          {/* Card com Detalhes da Parcela & Status */}
          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-2">
            <div className="flex flex-wrap justify-between items-center text-slate-300 gap-2">
              <div>
                <span className="font-medium text-slate-400">Valor Original da Parcela:</span>{' '}
                <span className="font-mono font-bold text-white text-sm ml-1">
                  R$ {safeNumber(installment.amount).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
                {safeNumber(installment.paid_amount, 0) > 0 && (
                  <span className="text-emerald-400 text-[11px] ml-2 font-medium">
                    (Já amortizado: R$ {safeNumber(installment.paid_amount).toFixed(2)} • Saldo: R$ {remainingPrincipal.toFixed(2)})
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-400 flex items-center gap-2">
                <span>Custo Capital: <strong className="text-slate-300 font-mono">R$ {principalPerInst.toFixed(2)}</strong></span>
                <span>•</span>
                <span>Juros Mensais: <strong className="text-purple-400 font-mono">R$ {baseContractInterest.toFixed(2)}</strong></span>
              </div>
            </div>

            {hasOverdue && (
              <div className="flex justify-between items-center text-rose-400 bg-rose-500/10 px-3 py-2 rounded-xl border border-rose-500/20">
                <span className="flex items-center gap-1.5 font-bold">
                  <ShieldAlert className="w-4 h-4" />
                  Multa calculada ({overdueCalc.daysOverdue} dias em atraso):
                </span>
                <span className="font-mono font-black text-sm">
                  + R$ {calculatedFine.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>
            )}
          </div>

          {/* Modalidades de Pagamento: Todas as opções completas */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-slate-200 font-extrabold text-xs flex items-center gap-1.5">
                <span>Escolha a modalidade de recebimento:</span>
              </label>
              <span className="text-[11px] text-slate-400">
                Clique na opção desejada para carregar os valores
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {/* Opção 1: Quitar Parcela Completa */}
              <button
                type="button"
                onClick={() => handleModeChange('QUITAR_TOTAL')}
                className={`p-3 rounded-2xl border text-left transition-all relative cursor-pointer ${
                  selectedMode === 'QUITAR_TOTAL'
                    ? 'bg-emerald-500/15 border-emerald-400 text-white shadow-lg shadow-emerald-500/10 ring-1 ring-emerald-400'
                    : 'bg-slate-950/80 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-black text-xs text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    {hasOverdue && calculatedFine > 0 ? 'Quitar com Multa' : 'Quitar Parcela'}
                  </span>
                  {selectedMode === 'QUITAR_TOTAL' && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  )}
                </div>
                <p className="text-[10px] text-slate-400 line-clamp-1">
                  {hasOverdue && calculatedFine > 0
                    ? chargeFine
                      ? 'Parcela + Multa acumulada'
                      : 'Parcela (Multa isenta)'
                    : 'Quitação total da parcela'}
                </p>
                <p className="font-mono font-black text-emerald-400 text-xs mt-1">
                  R$ {(hasOverdue && chargeFine ? totalWithFineAmount : remainingPrincipal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </p>
              </button>

              {/* Opção 2: Apenas Juros (Rolagem / Renovação) */}
              <button
                type="button"
                onClick={() => handleModeChange('APENAS_JUROS')}
                className={`p-3 rounded-2xl border text-left transition-all relative cursor-pointer ${
                  selectedMode === 'APENAS_JUROS'
                    ? 'bg-purple-500/15 border-purple-400 text-white shadow-lg shadow-purple-500/10 ring-1 ring-purple-400'
                    : 'bg-slate-950/80 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-black text-xs text-purple-300 flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 text-purple-400" />
                    Apenas Juros (Rolagem)
                  </span>
                  {selectedMode === 'APENAS_JUROS' && (
                    <CheckCircle2 className="w-4 h-4 text-purple-400" />
                  )}
                </div>
                <p className="text-[10px] text-purple-300/80 line-clamp-1">Renova por +1 mês mantendo capital</p>
                <p className="font-mono font-black text-purple-300 text-xs mt-1">
                  R$ {baseContractInterest.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </p>
              </button>

              {/* Opção 3: Juros + Multa (Rolagem Total) */}
              <button
                type="button"
                onClick={() => handleModeChange('MULTA_E_JUROS')}
                className={`p-3 rounded-2xl border text-left transition-all relative cursor-pointer ${
                  selectedMode === 'MULTA_E_JUROS'
                    ? 'bg-indigo-500/15 border-indigo-400 text-white shadow-lg shadow-indigo-500/10 ring-1 ring-indigo-400'
                    : 'bg-slate-950/80 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-black text-xs text-indigo-300 flex items-center gap-1.5">
                    <Calculator className="w-3.5 h-3.5 text-indigo-400" />
                    Juros + Multa
                  </span>
                  {selectedMode === 'MULTA_E_JUROS' && (
                    <CheckCircle2 className="w-4 h-4 text-indigo-400" />
                  )}
                </div>
                <p className="text-[10px] text-indigo-300/80 line-clamp-1">
                  {hasOverdue ? 'Juros + Multa de atraso (+30d)' : 'Juros + Encargos (+30d)'}
                </p>
                <p className="font-mono font-black text-indigo-300 text-xs mt-1">
                  R$ {fineAndInterestAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </p>
              </button>

              {/* Opção 4: Apenas Multa de Atraso */}
              <button
                type="button"
                onClick={() => handleModeChange('APENAS_MULTA')}
                className={`p-3 rounded-2xl border text-left transition-all relative cursor-pointer ${
                  selectedMode === 'APENAS_MULTA'
                    ? 'bg-amber-500/15 border-amber-400 text-white shadow-lg shadow-amber-500/10 ring-1 ring-amber-400'
                    : 'bg-slate-950/80 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-black text-xs text-amber-300 flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-amber-400" />
                    Apenas Multa
                  </span>
                  {selectedMode === 'APENAS_MULTA' && (
                    <CheckCircle2 className="w-4 h-4 text-amber-400" />
                  )}
                </div>
                <p className="text-[10px] text-slate-400 line-clamp-1">Recebe multa sem alterar parcela</p>
                <p className="font-mono font-black text-amber-300 text-xs mt-1">
                  R$ {(calculatedFine > 0 ? calculatedFine : 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </p>
              </button>

              {/* Opção 5: Apenas o Valor Sem Multa */}
              <button
                type="button"
                onClick={() => handleModeChange('VALOR_SEM_MULTA')}
                className={`p-3 rounded-2xl border text-left transition-all relative cursor-pointer ${
                  selectedMode === 'VALOR_SEM_MULTA'
                    ? 'bg-teal-500/15 border-teal-400 text-white shadow-lg shadow-teal-500/10 ring-1 ring-teal-400'
                    : 'bg-slate-950/80 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-black text-xs text-teal-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
                    Valor Sem Multa
                  </span>
                  {selectedMode === 'VALOR_SEM_MULTA' && (
                    <CheckCircle2 className="w-4 h-4 text-teal-400" />
                  )}
                </div>
                <p className="text-[10px] text-teal-300/80 line-clamp-1">
                  {hasOverdue && calculatedFine > 0
                    ? 'Quitar isentando a multa de atraso'
                    : 'Quitação com valor original'}
                </p>
                <p className="font-mono font-black text-teal-300 text-xs mt-1">
                  R$ {remainingPrincipal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </p>
              </button>

              {/* Opção 6: Valor Negociado / Acordo Livre */}
              <button
                type="button"
                onClick={() => handleModeChange('ACORDO_LIVRE')}
                className={`p-3 rounded-2xl border text-left transition-all relative cursor-pointer ${
                  selectedMode === 'ACORDO_LIVRE'
                    ? 'bg-cyan-500/15 border-cyan-400 text-white shadow-lg shadow-cyan-500/10 ring-1 ring-cyan-400'
                    : 'bg-slate-950/80 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-black text-xs text-cyan-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                    Valor Negociado / Livre
                  </span>
                  {selectedMode === 'ACORDO_LIVRE' && (
                    <CheckCircle2 className="w-4 h-4 text-cyan-400" />
                  )}
                </div>
                <p className="text-[10px] text-slate-400 line-clamp-1">Acordo comercial ou desconto</p>
                <p className="font-mono font-bold text-cyan-300 text-xs mt-1">Digitação Livre</p>
              </button>
            </div>
          </div>

          {/* Painel Informativo Contextual sobre o Modo Selecionado */}
          <div className="p-3 rounded-2xl bg-slate-950/90 border border-slate-800 text-slate-300 text-xs">
            {selectedMode === 'QUITAR_TOTAL' && (
              <div className="space-y-2">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-emerald-300">Quitação Completa da Parcela:</span>
                    <p className="text-slate-400 text-[11px] mt-0.5">
                      A parcela será totalmente quitada e liquidada no contrato.
                    </p>
                  </div>
                </div>

                {hasOverdue && calculatedFine > 0 && (
                  <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                    <span className="text-[11px] text-slate-300">Multa de atraso (+ R$ {calculatedFine.toFixed(2)}):</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleFineInQuitar(true)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          chargeFine
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
                        }`}
                      >
                        Cobrar Multa (+ R$ {calculatedFine.toFixed(2)})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleFineInQuitar(false)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          !chargeFine
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
                        }`}
                      >
                        Isentar Multa
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {selectedMode === 'APENAS_JUROS' && (
              <div className="flex items-start gap-2">
                <RefreshCw className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-purple-300">Rolagem de Contrato (Apenas Juros do Mês):</span>
                  <p className="text-slate-300 text-[11px] mt-0.5">
                    O cliente paga apenas os juros (<strong className="text-purple-300">R$ {currentAmountNum.toFixed(2)}</strong>).
                    O vencimento será automaticamente estendido para <strong className="text-white">{nextDueDateFormatted}</strong> (+1 mês).
                    O capital principal de <strong className="text-white">R$ {principalPerInst > 0 ? principalPerInst.toFixed(2) : remainingPrincipal.toFixed(2)}</strong> continuará ativo.
                  </p>
                </div>
              </div>
            )}

            {selectedMode === 'MULTA_E_JUROS' && (
              <div className="flex items-start gap-2">
                <Calculator className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-indigo-300">Rolagem Completa (Juros + Multa):</span>
                  <p className="text-slate-300 text-[11px] mt-0.5">
                    Quita os juros do mês e a multa diária de atraso acumulada.
                    O vencimento da parcela será prorrogado para <strong className="text-white">{nextDueDateFormatted}</strong> (+1 mês), mantendo o capital emprestado intacto.
                  </p>
                </div>
              </div>
            )}

            {selectedMode === 'APENAS_MULTA' && (
              <div className="flex items-start gap-2">
                <Flame className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-amber-300">Recebimento Exclusivo de Multa / Encargos:</span>
                  <p className="text-slate-300 text-[11px] mt-0.5">
                    O valor recebido (<strong className="text-amber-300">R$ {currentAmountNum.toFixed(2)}</strong>) será lançado no caixa e baixará a multa de atraso.
                    O valor da parcela (<strong className="text-white">R$ {remainingPrincipal.toFixed(2)}</strong>) permanecerá em aberto no contrato.
                  </p>
                </div>
              </div>
            )}

            {selectedMode === 'VALOR_SEM_MULTA' && (
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-teal-300">Quitação Apenas do Valor (Sem Multa):</span>
                  <p className="text-slate-300 text-[11px] mt-0.5">
                    O cliente paga somente o valor original da parcela (<strong className="text-teal-300">R$ {remainingPrincipal.toFixed(2)}</strong>).
                    {hasOverdue && calculatedFine > 0 ? (
                      <> A multa de atraso calculada de <strong className="text-rose-400">R$ {calculatedFine.toFixed(2)}</strong> é totalmente isentada e a parcela será baixada como <strong className="text-emerald-400 font-bold">PAGA</strong>.</>
                    ) : (
                      <> A parcela será baixada como <strong className="text-emerald-400 font-bold">PAGA</strong> sem acréscimos adicionais.</>
                    )}
                  </p>
                </div>
              </div>
            )}

            {selectedMode === 'ACORDO_LIVRE' && (
              <div className="flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-cyan-300">Valor Negociado / Acordo Comercial:</span>
                  <p className="text-slate-300 text-[11px] mt-0.5">
                    Digite qualquer valor combinado com o cliente. Marque nas opções abaixo se você deseja conceder quitação plena da parcela com desconto ou se o saldo restante continuará em aberto.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Campo de Entrada de Valor e Forma de Pagamento */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-slate-300 font-bold mb-1.5">
                Valor a Receber Agora (R$) *
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-mono font-bold">
                  R$
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-3.5 py-2.5 text-emerald-400 font-black font-mono text-base focus:outline-none focus:border-emerald-500 transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1.5">
                Forma de Recebimento
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white font-medium focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
              >
                <option value="PIX">⚡ PIX Instantâneo</option>
                <option value="DINHEIRO">💵 Dinheiro Espécie</option>
                <option value="TRANSFERENCIA">🏛️ Transferência / TED</option>
                <option value="DEBITO">💳 Cartão de Débito</option>
                <option value="CREDITO">💳 Cartão de Crédito</option>
              </select>
            </div>
          </div>

          {/* Opções Avançadas para Modo Livre/Negociado */}
          {selectedMode === 'ACORDO_LIVRE' && (
            <div className="p-3.5 rounded-2xl bg-cyan-950/20 border border-cyan-500/30 space-y-2.5">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={markAsFullySettled}
                  onChange={(e) => setMarkAsFullySettled(e.target.checked)}
                  className="w-4 h-4 rounded text-cyan-500 bg-slate-950 border-slate-700 focus:ring-0 cursor-pointer"
                />
                <span className="text-slate-200 font-bold text-xs">
                  Dar quitação total da parcela com este valor recebido (conceder desconto comercial)
                </span>
              </label>

              {hasOverdue && (
                <div className="pt-1 border-t border-cyan-500/20">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={chargeFine}
                      onChange={(e) => {
                        setChargeFine(e.target.checked);
                        if (!e.target.checked) setCustomFineAmount(0);
                        else setCustomFineAmount(calculatedFine);
                      }}
                      className="w-4 h-4 rounded text-rose-500 bg-slate-950 border-slate-700 focus:ring-0 cursor-pointer"
                    />
                    <span className="text-slate-300 font-medium text-xs">
                      Cobrar multa de atraso no valor recebido
                    </span>
                  </label>

                  {chargeFine && (
                    <div className="mt-2 pl-6">
                      <label className="text-[11px] text-slate-400 block mb-1">
                        Valor da multa a contabilizar (R$):
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={customFineAmount}
                        onChange={(e) => setCustomFineAmount(e.target.value)}
                        className="w-40 bg-slate-950 border border-rose-500/40 rounded-lg px-2.5 py-1 text-rose-400 font-mono font-bold text-xs focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Painel de Transparência e Cálculo do Lucro em Tempo Real */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 border border-emerald-500/30 space-y-2.5">
            <div className="flex items-center justify-between text-xs pb-1.5 border-b border-slate-800">
              <span className="text-slate-400 flex items-center gap-1.5 font-bold">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                Cálculo do Lucro Realizado:
              </span>
              <span className="text-emerald-400 font-black font-mono text-sm">
                + R$ {totalProfitFromThisPayment.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div>
                <span className="text-slate-400 block">Entrada Caixa:</span>
                <span className="text-white font-bold font-mono">
                  R$ {currentAmountNum.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Amortização Capital:</span>
                <span className="text-slate-200 font-bold font-mono">
                  R$ {effectivePrincipalPaid.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Multa Contabilizada:</span>
                <span className={`font-bold font-mono ${effectiveFinePaid > 0 ? 'text-amber-400' : 'text-slate-500'}`}>
                  {effectiveFinePaid > 0
                    ? `+ R$ ${effectiveFinePaid.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                    : 'R$ 0,00'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Juros Rolagem:</span>
                <span className={`font-bold font-mono ${effectiveInterestPaid > 0 ? 'text-purple-400' : 'text-slate-500'}`}>
                  {effectiveInterestPaid > 0
                    ? `+ R$ ${effectiveInterestPaid.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                    : 'R$ 0,00'}
                </span>
              </div>
            </div>

            <div className="text-[10px] text-slate-400 pt-1.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-1">
              <span>Custo investido nesta parcela: <strong>R$ {principalPerInst.toFixed(2)}</strong></span>
              <span>Lucro de Contrato: <strong className="text-emerald-400 font-mono">R$ {contractProfitCalculated.toFixed(2)}</strong></span>
            </div>
          </div>

          {/* Observações */}
          <div>
            <label className="block text-slate-300 font-bold mb-1">Observações do Recibo</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Recebido por PIX com acordo comercial..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500 transition-colors text-xs"
            />
          </div>

          {/* Botões do Rodapé */}
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-black font-extrabold rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer transition-all active:scale-[0.98]"
            >
              <Receipt className="w-4 h-4 stroke-[2.5]" />
              <span>Confirmar Recebimento (R$ {currentAmountNum.toFixed(2)})</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
