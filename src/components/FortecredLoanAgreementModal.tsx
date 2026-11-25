import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  FileCheck2,
  AlertCircle,
  Calendar,
  DollarSign,
  TrendingUp,
  ShieldCheck,
  CheckCircle2,
  RefreshCw,
  Edit2,
  ArrowRight,
  Info,
  Clock,
  Sparkles,
  Layers,
  MessageSquare,
  Copy,
  Check,
} from 'lucide-react';
import { Loan, OverdueSettings, Installment } from '../types/fortecred';
import {
  calculateOriginalLoanDebtSummary,
  generateAgreementInstallments,
  formatCurrencyBRL,
  formatDateBR,
  safeNumber,
} from '../lib/fortecredCalculations';

interface FortecredLoanAgreementModalProps {
  isOpen?: boolean;
  onClose: () => void;
  loan: Loan | null;
  settings?: OverdueSettings;
  overdueSettings?: OverdueSettings;
  companySettings?: any;
  operatorEmail?: string;
  onConfirmAgreement: (agreementData: {
    originalLoan: Loan;
    newAgreementAmount: number;
    capitalInCirculation: number;
    installmentsCount: number;
    periodicity: 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL';
    firstDueDate: string;
    downPayment: number;
    downPaymentMethod: string;
    customInstallments: { number: number; dueDate: string; amount: number }[];
    notes: string;
  }) => void;
  onOpenWhatsAppModal?: (data: { clientPhone: string; clientName: string; message: string }) => void;
  onOpenWhatsApp?: (phone: string, text: string) => void;
}

export const FortecredLoanAgreementModal: React.FC<FortecredLoanAgreementModalProps> = ({
  isOpen = true,
  onClose,
  loan,
  settings,
  overdueSettings,
  companySettings,
  operatorEmail,
  onConfirmAgreement,
  onOpenWhatsAppModal,
  onOpenWhatsApp,
}) => {
  if (isOpen === false || !loan) return null;

  const effectiveSettings = overdueSettings || settings;

  // 1. Resumo da Dívida Original
  const debtSummary = useMemo(() => {
    return calculateOriginalLoanDebtSummary(loan, effectiveSettings);
  }, [loan, effectiveSettings]);

  // 2. Estados do Formulário de Acordo
  const [newAgreementAmount, setNewAgreementAmount] = useState<number | string>(debtSummary.totalUpdatedDebt);
  const [capitalInCirculation, setCapitalInCirculation] = useState<number | string>(debtSummary.estimatedCapitalInCirculation);
  const [installmentsCount, setInstallmentsCount] = useState<number | string>(
    Math.max(1, loan.months || 3)
  );
  const [periodicity, setPeriodicity] = useState<'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL'>(
    loan.periodicity || 'MENSAL'
  );
  const [firstDueDate, setFirstDueDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().split('T')[0];
  });
  const [downPayment, setDownPayment] = useState<number | string>(0);
  const [downPaymentMethod, setDownPaymentMethod] = useState<string>('PIX');
  const [notes, setNotes] = useState<string>('');

  // Tabela customizada de parcelas
  const [customInstallments, setCustomInstallments] = useState<
    { number: number; dueDate: string; amount: number }[]
  >([]);
  const [isCustomizingInstallments, setIsCustomizingInstallments] = useState(false);
  const [isConfirmStepOpen, setIsConfirmStepOpen] = useState(false);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);

  // Inicializar valores ao abrir para o empréstimo
  useEffect(() => {
    if (loan) {
      const summary = calculateOriginalLoanDebtSummary(loan, effectiveSettings);
      setNewAgreementAmount(summary.totalUpdatedDebt > 0 ? summary.totalUpdatedDebt : summary.originalTotalPayable);
      setCapitalInCirculation(summary.estimatedCapitalInCirculation > 0 ? summary.estimatedCapitalInCirculation : summary.originalReleasedAmount);
      setInstallmentsCount(Math.max(1, loan.months || 3));
      setPeriodicity(loan.periodicity || 'MENSAL');
      setDownPayment(0);
      setDownPaymentMethod('PIX');
      setNotes(`Acordo de renegociação do contrato #${loan.contract_number} firmado em ${formatDateBR(new Date().toISOString().split('T')[0])}.`);
      setIsCustomizingInstallments(false);
      setIsConfirmStepOpen(false);

      const d = new Date();
      d.setDate(d.getDate() + 30);
      setFirstDueDate(d.toISOString().split('T')[0]);
    }
  }, [loan, effectiveSettings]);

  // Simulação padrão das parcelas
  const simulation = useMemo(() => {
    return generateAgreementInstallments(
      Number(newAgreementAmount) || 0,
      Number(installmentsCount) || 1,
      firstDueDate,
      periodicity,
      Number(downPayment) || 0,
      Number(capitalInCirculation) || 0
    );
  }, [newAgreementAmount, installmentsCount, firstDueDate, periodicity, downPayment, capitalInCirculation]);

  // Manter customInstallments sincronizado quando não estiver no modo de edição manual
  useEffect(() => {
    if (!isCustomizingInstallments) {
      setCustomInstallments(simulation.installments);
    }
  }, [simulation.installments, isCustomizingInstallments]);

  // Soma das parcelas customizadas
  const totalCustomInstallmentsAmount = useMemo(() => {
    return customInstallments.reduce((acc, inst) => acc + safeNumber(inst.amount, 0), 0);
  }, [customInstallments]);

  const amountToFinance = Math.max(0, (Number(newAgreementAmount) || 0) - (Number(downPayment) || 0));
  const installmentDiff = Math.abs(totalCustomInstallmentsAmount - amountToFinance);
  const isInstallmentsBalanced = installmentDiff < 0.05;

  // Atualizar parcela individual
  const handleUpdateInstallment = (index: number, field: 'dueDate' | 'amount', value: any) => {
    setIsCustomizingInstallments(true);
    setCustomInstallments((prev) => {
      const next = [...prev];
      if (next[index]) {
        next[index] = {
          ...next[index],
          [field]: field === 'amount' ? safeNumber(value, 0) : value,
        };
      }
      return next;
    });
  };

  // Reequilibrar parcelas igualmente
  const handleResetInstallmentsEqual = () => {
    setIsCustomizingInstallments(false);
    setCustomInstallments(simulation.installments);
  };

  // Submissão do Acordo
  const handleFinalSubmit = () => {
    if (Number(newAgreementAmount) <= 0) {
      alert('Por favor, informe um valor válido para o novo acordo.');
      return;
    }

    if (!isInstallmentsBalanced) {
      alert(`A soma das parcelas (${formatCurrencyBRL(totalCustomInstallmentsAmount)}) não coincide com o valor financiado do acordo (${formatCurrencyBRL(amountToFinance)}). Ajuste as parcelas ou clique em "Distribuir Igualmente".`);
      return;
    }

    onConfirmAgreement({
      originalLoan: loan,
      newAgreementAmount: Number(newAgreementAmount) || 0,
      capitalInCirculation: Number(capitalInCirculation) || 0,
      installmentsCount: Number(installmentsCount) || 1,
      periodicity,
      firstDueDate,
      downPayment: Number(downPayment) || 0,
      downPaymentMethod,
      customInstallments: customInstallments.length > 0 ? customInstallments : simulation.installments,
      notes,
    });

    onClose();
  };

  // Mensagem WhatsApp formatada
  const whatsAppMessage = useMemo(() => {
    const clientName = loan.client_name || 'Cliente';
    const numInsts = customInstallments.length || simulation.installments.length;
    const instListText = (customInstallments.length > 0 ? customInstallments : simulation.installments)
      .map((i) => `📌 *${i.number}ª Parcela:* ${formatCurrencyBRL(i.amount)} - Vencimento: ${formatDateBR(i.dueDate)}`)
      .join('\n');

    return `🤝 *TERMO DE ACORDO / RENEGOCIAÇÃO DE DÍVIDA*\n\nOlá, *${clientName}*!\n\nConfirmamos a celebração do acordo de renegociação referente ao seu contrato *#${loan.contract_number}*.\n\n📊 *Resumo do Acordo:*\n• *Valor Total Acordado:* ${formatCurrencyBRL(Number(newAgreementAmount) || 0)}\n${Number(downPayment) > 0 ? `• *Entrada Paga:* ${formatCurrencyBRL(Number(downPayment))} (${downPaymentMethod})\n` : ''}• *Plano de Pagamento:* ${numInsts}x de ${formatCurrencyBRL(simulation.installmentAmount)} (${periodicity})\n• *Primeiro Vencimento:* ${formatDateBR(firstDueDate)}\n\n📅 *Cronograma de Parcelas:*\n${instListText}\n\nQualquer dúvida estamos à disposição!`;
  }, [loan, newAgreementAmount, downPayment, downPaymentMethod, customInstallments, simulation, periodicity, firstDueDate]);

  const handleCopyWhatsApp = () => {
    navigator.clipboard.writeText(whatsAppMessage);
    setCopiedWhatsApp(true);
    setTimeout(() => setCopiedWhatsApp(false), 2500);
  };

  const handleSendWhatsApp = () => {
    if (onOpenWhatsAppModal && loan.client_phone) {
      onOpenWhatsAppModal({
        clientPhone: loan.client_phone,
        clientName: loan.client_name || 'Cliente',
        message: whatsAppMessage,
      });
    } else if (onOpenWhatsApp && loan.client_phone) {
      onOpenWhatsApp(loan.client_phone, whatsAppMessage);
    } else if (loan.client_phone) {
      const cleanPhone = loan.client_phone.replace(/\D/g, '');
      window.open(`https://wa.me/55${cleanPhone}?text=${encodeURIComponent(whatsAppMessage)}`, '_blank');
    } else {
      handleCopyWhatsApp();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
      <div className="bg-[#0f172a] border border-slate-700/80 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-slate-200 animate-in fade-in zoom-in-95 duration-200">
        
        {/* CABEÇALHO */}
        <div className="p-4 sm:p-6 bg-gradient-to-r from-slate-900 via-[#131d36] to-slate-900 border-b border-slate-800 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <FileCheck2 className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black tracking-wider uppercase px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Renegociação de Dívida
                </span>
                <span className="text-xs text-slate-400 font-mono">
                  Original #{loan.contract_number}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-white mt-0.5">
                Fazer Acordo com {loan.client_name}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white bg-slate-800/50 hover:bg-slate-800 rounded-xl transition-all"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CORPO MODAL (SCROLL) */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-6 flex-grow">
          
          {/* SEÇÃO 1: DIAGNÓSTICO DA DÍVIDA ATUAL */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-rose-400" />
                <h3 className="text-xs font-black text-slate-200 uppercase tracking-wider">
                  Dívida Atual Calculada pelo Sistema
                </h3>
              </div>
              <span className="text-[11px] text-slate-400 font-mono">
                {debtSummary.overdueInstallmentsCount > 0 ? (
                  <span className="text-rose-400 font-bold">
                    {debtSummary.overdueInstallmentsCount} parcela(s) em atraso (até {debtSummary.maxDaysOverdue} dias)
                  </span>
                ) : (
                  <span className="text-emerald-400 font-bold">Em dia / Sem atrasos graves</span>
                )}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800/80">
                <span className="text-[10px] text-slate-400 block font-bold uppercase">Valor Liberado Original</span>
                <span className="text-sm sm:text-base font-black text-white font-mono">
                  {formatCurrencyBRL(debtSummary.originalReleasedAmount)}
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  Total original: {formatCurrencyBRL(debtSummary.originalTotalPayable)}
                </span>
              </div>

              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800/80">
                <span className="text-[10px] text-slate-400 block font-bold uppercase">Total Já Pago</span>
                <span className="text-sm sm:text-base font-black text-emerald-400 font-mono">
                  {formatCurrencyBRL(debtSummary.totalPaidAmount)}
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  {debtSummary.paidInstallmentsCount} de {debtSummary.totalInstallmentsCount} parcelas pagas
                </span>
              </div>

              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800/80">
                <span className="text-[10px] text-slate-400 block font-bold uppercase">Multas + Juros de Mora</span>
                <span className="text-sm sm:text-base font-black text-amber-400 font-mono">
                  {formatCurrencyBRL(debtSummary.totalOverdueCharges)}
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  Multa: {formatCurrencyBRL(debtSummary.pendingDailyFines)} | Juros: {formatCurrencyBRL(debtSummary.pendingMonthlyInterest)}
                </span>
              </div>

              <div className="bg-rose-950/30 p-3 rounded-xl border border-rose-800/40">
                <span className="text-[10px] text-rose-300 block font-bold uppercase">Dívida Total Atualizada</span>
                <span className="text-base sm:text-lg font-black text-rose-400 font-mono">
                  {formatCurrencyBRL(debtSummary.totalUpdatedDebt)}
                </span>
                <span className="text-[10px] text-rose-300/70 block mt-0.5">
                  Saldo nominal + encargos
                </span>
              </div>
            </div>
          </div>

          {/* SEÇÃO 2: DEFINIÇÃO DO NOVO ACORDO */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-black text-slate-200 uppercase tracking-wider">
                Condições do Novo Acordo / Renegociação
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              
              {/* CAMPO 1: NOVO VALOR TOTAL DO ACORDO */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <DollarSign className="w-3.5 h-3.5 text-cyan-400" />
                    Valor Total do Novo Acordo (R$)
                  </label>
                  {Number(newAgreementAmount) > debtSummary.totalUpdatedDebt && (
                    <span className="text-[10px] font-bold text-amber-400">
                      + {formatCurrencyBRL(Number(newAgreementAmount) - debtSummary.totalUpdatedDebt)} de acréscimo
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newAgreementAmount}
                    onChange={(e) => setNewAgreementAmount(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white font-mono text-base font-bold focus:outline-none focus:border-cyan-500"
                    placeholder="0,00"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Total que o cliente passará a dever e que será dividido nas novas parcelas.
                </p>
              </div>

              {/* CAMPO 2: CAPITAL MEU ATUALMENTE NA MÃO DO CLIENTE */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Capital Meu na Mão do Cliente (Capital Girando) (R$)
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Sugestão: {formatCurrencyBRL(debtSummary.estimatedCapitalInCirculation)}
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={capitalInCirculation}
                    onChange={(e) => setCapitalInCirculation(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-emerald-400 font-mono text-base font-bold focus:outline-none focus:border-emerald-500"
                    placeholder="0,00"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Dinheiro principal seu ainda retido. Alimenta o indicador <strong>CAPITAL GIRANDO</strong>.
                </p>
              </div>
            </div>

            {/* ENTRADA EM DINHEIRO (OPCIONAL) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300">Valor de Entrada (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={downPayment}
                  onChange={(e) => setDownPayment(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-sm font-bold focus:outline-none focus:border-cyan-500"
                  placeholder="0,00"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300">Forma da Entrada</label>
                <select
                  value={downPaymentMethod}
                  onChange={(e) => setDownPaymentMethod(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm font-medium focus:outline-none focus:border-cyan-500"
                >
                  <option value="PIX">PIX</option>
                  <option value="DINHEIRO">Dinheiro (Espécie)</option>
                  <option value="TRANSFERENCIA">Transferência / TED</option>
                  <option value="DEBITO">Cartão de Débito</option>
                  <option value="CREDITO">Cartão de Crédito</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300">Saldo a Parcelar</label>
                <div className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-cyan-300 font-mono text-sm font-bold flex items-center justify-between">
                  <span>{formatCurrencyBRL(amountToFinance)}</span>
                  <span className="text-[10px] text-slate-500">após entrada</span>
                </div>
              </div>
            </div>

            {/* CONFIGURAÇÃO DE PARCELAMENTO */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300">Quantidade de Parcelas</label>
                <input
                  type="number"
                  min="1"
                  max="48"
                  value={installmentsCount}
                  onChange={(e) => {
                    setInstallmentsCount(e.target.value);
                    setIsCustomizingInstallments(false);
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-sm font-bold focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300">Periodicidade</label>
                <select
                  value={periodicity}
                  onChange={(e: any) => {
                    setPeriodicity(e.target.value);
                    setIsCustomizingInstallments(false);
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm font-medium focus:outline-none focus:border-cyan-500"
                >
                  <option value="MENSAL">Mensal (a cada 30 dias)</option>
                  <option value="QUINZENAL">Quinzenal (a cada 15 dias)</option>
                  <option value="SEMANAL">Semanal (a cada 7 dias)</option>
                  <option value="DIARIO">Diário / Personalizado</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300">1º Vencimento</label>
                <input
                  type="date"
                  value={firstDueDate}
                  onChange={(e) => {
                    setFirstDueDate(e.target.value);
                    setIsCustomizingInstallments(false);
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm font-medium focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            {/* QUADRO DE INDICADORES RESULTANTES DO ACORDO */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-gradient-to-br from-slate-950 to-slate-900 p-4 rounded-xl border border-slate-800">
              <div>
                <span className="text-[10px] text-slate-400 block font-bold uppercase">Capital Girando</span>
                <span className="text-base font-black text-emerald-400 font-mono">
                  {formatCurrencyBRL(Number(capitalInCirculation) || 0)}
                </span>
                <span className="text-[9px] text-slate-500 block">seu principal em jogo</span>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 block font-bold uppercase">Total a Receber</span>
                <span className="text-base font-black text-cyan-300 font-mono">
                  {formatCurrencyBRL(Number(newAgreementAmount) || 0)}
                </span>
                <span className="text-[9px] text-slate-500 block">novo montante total</span>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 block font-bold uppercase">Lucro Previsto</span>
                <span className="text-base font-black text-amber-400 font-mono">
                  {formatCurrencyBRL(simulation.expectedProfit)}
                </span>
                <span className="text-[9px] text-slate-500 block">acréscimo no acordo</span>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 block font-bold uppercase">Valor da Parcela</span>
                <span className="text-base font-black text-white font-mono">
                  {Number(installmentsCount)}x de {formatCurrencyBRL(simulation.installmentAmount)}
                </span>
                <span className="text-[9px] text-slate-500 block">{periodicity.toLowerCase()}</span>
              </div>
            </div>
          </div>

          {/* SEÇÃO 3: CRONOGRAMA INTERATIVO DE PARCELAS */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-400" />
                <h3 className="text-xs font-black text-slate-200 uppercase tracking-wider">
                  Cronograma de Parcelas do Acordo ({customInstallments.length})
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {isCustomizingInstallments && (
                  <button
                    onClick={handleResetInstallmentsEqual}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-bold transition-all flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Distribuir Igualmente</span>
                  </button>
                )}
                <span
                  className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded ${
                    isInstallmentsBalanced
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                      : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                  }`}
                >
                  Soma: {formatCurrencyBRL(totalCustomInstallmentsAmount)} / {formatCurrencyBRL(amountToFinance)}
                </span>
              </div>
            </div>

            {!isInstallmentsBalanced && (
              <div className="p-2.5 bg-rose-950/40 border border-rose-800/50 rounded-xl text-xs text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
                <span>
                  A soma das parcelas difere do total financiado em {formatCurrencyBRL(installmentDiff)}. Ajuste os valores ou clique em "Distribuir Igualmente".
                </span>
              </div>
            )}

            <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 divide-y divide-slate-800/80">
              {customInstallments.map((inst, index) => (
                <div
                  key={index}
                  className="p-2.5 sm:px-4 flex items-center justify-between gap-3 text-xs hover:bg-slate-900/50 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-slate-800 text-slate-300 font-bold font-mono flex items-center justify-center text-[10px]">
                      {inst.number}
                    </span>
                    <span className="font-bold text-slate-200">Parcela {inst.number}</span>
                  </div>

                  <div className="flex items-center gap-2 sm:gap-3">
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] text-slate-500 hidden sm:inline">Venc:</span>
                      <input
                        type="date"
                        value={inst.dueDate}
                        onChange={(e) => handleUpdateInstallment(index, 'dueDate', e.target.value)}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-xs focus:outline-none focus:border-cyan-500"
                      />
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[10px] text-slate-500 hidden sm:inline">Valor:</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={inst.amount}
                        onChange={(e) => handleUpdateInstallment(index, 'amount', e.target.value)}
                        className="w-24 sm:w-28 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono font-bold text-xs focus:outline-none focus:border-cyan-500 text-right"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* SEÇÃO 4: OBSERVAÇÕES E NOTAS */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-300">Observações e Motivo do Acordo</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Cliente solicitou parcelamento devido a imprevisto familiar. Acordo formalizado via telefone..."
              className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
            />
          </div>

          {/* SEÇÃO 5: WHATSAPP E COMUNICAÇÃO RÁPIDA */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-emerald-400" />
                Resumo do Acordo para o Cliente
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Envie o termo formal do acordo com as datas e valores diretamente no WhatsApp do cliente.
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                onClick={handleCopyWhatsApp}
                className="flex-1 sm:flex-none px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5"
              >
                {copiedWhatsApp ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedWhatsApp ? 'Copiado!' : 'Copiar Texto'}</span>
              </button>
              {loan.client_phone && (
                <button
                  onClick={handleSendWhatsApp}
                  className="flex-1 sm:flex-none px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-950/40"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Enviar WhatsApp</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* RODAPÉ E BOTÕES DE AÇÃO */}
        <div className="p-4 sm:p-5 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-3 flex-shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all"
          >
            Cancelar
          </button>

          <button
            onClick={() => setIsConfirmStepOpen(true)}
            disabled={!isInstallmentsBalanced || Number(newAgreementAmount) <= 0}
            className="px-6 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 disabled:opacity-50 text-slate-950 font-black rounded-xl text-xs uppercase tracking-wider transition-all shadow-lg shadow-amber-500/20 flex items-center gap-2"
          >
            <span>Prosseguir e Confirmar Acordo</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* MODAL DE CONFIRMAÇÃO PASSO A PASSO */}
        {isConfirmStepOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="bg-[#111827] border border-amber-500/40 rounded-2xl p-6 max-w-lg w-full space-y-5 shadow-2xl">
              <div className="flex items-center gap-3 text-amber-400">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Confirmar Celebração do Acordo?</h3>
                  <p className="text-xs text-slate-400">Esta ação atualizará a contabilidade do cliente.</p>
                </div>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span>Empréstimo Original:</span>
                  <span className="font-mono font-bold text-amber-400">#{loan.contract_number} (Ficará RENEGOCIADO)</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Novo Valor do Acordo:</span>
                  <span className="font-mono font-bold text-white">{formatCurrencyBRL(Number(newAgreementAmount) || 0)}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Capital na Rua (Capital Girando):</span>
                  <span className="font-mono font-bold text-emerald-400">{formatCurrencyBRL(Number(capitalInCirculation) || 0)}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Plano de Pagamento:</span>
                  <span className="font-mono font-bold text-white">{installmentsCount}x de {formatCurrencyBRL(simulation.installmentAmount)}</span>
                </div>
                {Number(downPayment) > 0 && (
                  <div className="flex justify-between text-emerald-400 font-bold">
                    <span>Entrada Imediata no Caixa:</span>
                    <span className="font-mono">{formatCurrencyBRL(Number(downPayment))} ({downPaymentMethod})</span>
                  </div>
                )}
              </div>

              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-[11px] text-amber-300 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  Garantia de Integridade Financeira:
                </p>
                <p className="text-slate-300">
                  • O empréstimo original <strong>não será apagado</strong> e manterá todo o histórico de pagamentos passados.<br />
                  • O indicador <strong>Capital Girando</strong> computará exatamente os <strong>{formatCurrencyBRL(Number(capitalInCirculation) || 0)}</strong> de principal.<br />
                  • Não haverá <strong>dupla contagem</strong> no painel de indicadores.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  onClick={() => setIsConfirmStepOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all"
                >
                  Voltar e Revisar
                </button>
                <button
                  onClick={handleFinalSubmit}
                  className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-xs uppercase tracking-wider transition-all shadow-lg shadow-amber-500/30 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirmar e Salvar Acordo</span>
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
