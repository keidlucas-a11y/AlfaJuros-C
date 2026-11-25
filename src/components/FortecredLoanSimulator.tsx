import React, { useState } from 'react';
import {
  Calculator,
  Printer,
  Share2,
  Calendar,
  DollarSign,
  Percent,
  Layers,
  ArrowRight,
  TrendingUp,
  Clock,
  Copy,
  Check,
  Zap,
  SlidersHorizontal,
  ChevronRight,
  LayoutGrid,
  List,
  ShieldCheck,
  ArrowUpRight,
  BarChart3,
  Wallet,
  Coins,
  BadgePercent,
  CalendarDays,
  FileCheck,
} from 'lucide-react';
import { calculateLoanSimulation, formatCurrencyBRL } from '../lib/fortecredCalculations';

interface Props {
  userEmail: string;
  onNewLoanFromSimulation?: (amount: number, rate: number, months: number) => void;
}

export const FortecredLoanSimulator: React.FC<Props> = ({
  userEmail,
  onNewLoanFromSimulation,
}) => {
  const [amount, setAmount] = useState<number | string>(1000);
  const [rate, setRate] = useState<number | string>(35.0);
  const [months, setMonths] = useState<number | string>(1);
  const [interestType, setInterestType] = useState<'PRICE' | 'SIMPLES' | 'COMPOSTO'>('SIMPLES');
  const [periodicity, setPeriodicity] = useState<'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL'>('MENSAL');
  const [scheduleViewMode, setScheduleViewMode] = useState<'grid' | 'table'>('grid');
  const [copied, setCopied] = useState(false);

  const numAmount = amount === '' ? 0 : Number(amount);
  const numRate = rate === '' ? 0 : Number(rate);
  const numMonths = Math.max(1, months === '' ? 1 : Number(months));

  const result = calculateLoanSimulation(numAmount, numRate, numMonths, interestType, periodicity);

  // Cálculos comparativos rápidos para o card de inteligência financeira
  const simPrice = calculateLoanSimulation(numAmount, numRate, numMonths, 'PRICE', periodicity);
  const simSimples = calculateLoanSimulation(numAmount, numRate, numMonths, 'SIMPLES', periodicity);
  const simComposto = calculateLoanSimulation(numAmount, numRate, numMonths, 'COMPOSTO', periodicity);

  // Geração de Cronograma Simulado de acordo com a periodicidade
  const simulatedSchedule = Array.from({ length: numMonths }, (_, i) => {
    const monthNum = i + 1;
    const date = new Date();
    if (periodicity === 'DIARIO') {
      date.setDate(date.getDate() + monthNum);
    } else if (periodicity === 'SEMANAL') {
      date.setDate(date.getDate() + monthNum * 7);
    } else if (periodicity === 'QUINZENAL') {
      date.setDate(date.getDate() + monthNum * 15);
    } else {
      date.setMonth(date.getMonth() + monthNum);
    }
    const dueDate = date.toLocaleDateString('pt-BR');
    const dayOfWeek = date.toLocaleDateString('pt-BR', { weekday: 'short' });
    const remainingBalance = Math.max(0, result.totalPayable - (result.installmentValue * monthNum));

    return {
      number: monthNum,
      dueDate,
      dayOfWeek,
      amount: result.installmentValue,
      remainingBalance,
    };
  });

  const handlePrint = () => {
    window.print();
  };

  const handleCopyProposal = () => {
    const text = `📊 *PROPOSTA DE CRÉDITO - AlfaJuros*\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `💰 *Valor Solicitado:* ${formatCurrencyBRL(numAmount)}\n` +
      `📅 *Plano:* ${numMonths}x de ${formatCurrencyBRL(result.installmentValue)} (${periodicity.toLowerCase()})\n` +
      `📈 *Taxa:* ${numRate}% ao mês (${interestType === 'PRICE' ? 'Tabela Price' : interestType === 'COMPOSTO' ? 'Juros Compostos' : 'Juros Simples'})\n` +
      `💵 *Juros Totais:* ${formatCurrencyBRL(result.totalInterest)}\n` +
      `🏁 *Total a Pagar:* ${formatCurrencyBRL(result.totalPayable)}\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `Simulação gerada por ${userEmail} via AlfaJuros.`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleShareWhatsApp = () => {
    const text = encodeURIComponent(
      `📊 *SIMULAÇÃO DE CRÉDITO - AlfaJuros*\n\n` +
      `💰 *Valor do Empréstimo:* ${formatCurrencyBRL(numAmount)}\n` +
      `🗓️ *Parcelamento:* ${numMonths}x de ${formatCurrencyBRL(result.installmentValue)} (${periodicity.toLowerCase()})\n` +
      `📈 *Taxa de Juros:* ${numRate}% a.m.\n` +
      `💵 *Total de Juros:* ${formatCurrencyBRL(result.totalInterest)}\n` +
      `✅ *Total Final a Pagar:* ${formatCurrencyBRL(result.totalPayable)}\n\n` +
      `Consulte as condições para contratação imediata via AlfaJuros!`
    );
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  // Porcentagens para a barra visual de principal vs juros
  const principalPercent = result.totalPayable > 0 ? Math.round((numAmount / result.totalPayable) * 100) : 100;
  const interestPercent = Math.max(0, 100 - principalPercent);
  const effectiveAnnualRate = ((Math.pow(1 + numRate / 100, 12) - 1) * 100).toFixed(1);

  const periodicityLabels: Record<string, string> = {
    MENSAL: 'mensal',
    QUINZENAL: 'quinzenal',
    SEMANAL: 'semanal',
    DIARIO: 'diário',
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300 pb-8">
      {/* Top Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900/95 to-slate-950 border border-slate-800/80 p-6 sm:p-8 shadow-2xl shadow-cyan-950/20">
        {/* Glow ambient background elements */}
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5 border-b border-slate-800/70 pb-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-extrabold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 uppercase tracking-wider">
              <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
              Simulador Financeiro Avançado
            </div>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-white tracking-tight flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-gradient-to-tr from-cyan-500 via-cyan-400 to-blue-600 text-slate-950 shadow-lg shadow-cyan-500/30 ring-4 ring-cyan-500/10">
                <Calculator className="w-7 h-7 stroke-[2.5]" />
              </div>
              Simulador de Crédito AlfaJuros
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 max-w-xl leading-relaxed">
              Calcule projeções precisas em tempo real. Alterne facilmente métodos de amortização, prazos flexíveis e periodicidades personalizadas.
            </p>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={handleCopyProposal}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 border cursor-pointer ${
                copied
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-lg shadow-emerald-500/20'
                  : 'bg-slate-900/90 hover:bg-slate-800 text-slate-300 hover:text-white border-slate-700/80 hover:border-cyan-500/50 hover:shadow-md'
              }`}
              title="Copiar texto formatado da proposta"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-cyan-400" />}
              <span>{copied ? 'Copiado com Sucesso!' : 'Copiar Resumo'}</span>
            </button>

            <button
              onClick={handleShareWhatsApp}
              className="px-4 py-2.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 font-bold rounded-xl text-xs transition-all flex items-center gap-2 border border-emerald-500/30 hover:border-emerald-400/60 shadow-sm hover:shadow-emerald-500/20 cursor-pointer"
              title="Compartilhar proposta no WhatsApp"
            >
              <Share2 className="w-4 h-4 text-emerald-400" />
              <span>Enviar WhatsApp</span>
            </button>

            <button
              onClick={handlePrint}
              className="px-4 py-2.5 bg-gradient-to-r from-slate-800 to-slate-850 hover:from-slate-750 hover:to-slate-800 text-slate-100 font-bold rounded-xl text-xs transition-all flex items-center gap-2 border border-slate-700 hover:border-cyan-400/50 shadow-md cursor-pointer"
              title="Imprimir proposta oficial"
            >
              <Printer className="w-4 h-4 text-cyan-400" />
              <span>Imprimir</span>
            </button>
          </div>
        </div>

        {/* Top Mini-KPI Badges */}
        <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
          <div className="bg-slate-950/60 backdrop-blur-md rounded-2xl p-3.5 border border-slate-800/80 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 shrink-0">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Capital Líquido</span>
              <span className="text-sm font-black text-white font-mono">{formatCurrencyBRL(amount)}</span>
            </div>
          </div>

          <div className="bg-slate-950/60 backdrop-blur-md rounded-2xl p-3.5 border border-slate-800/80 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Total em Juros</span>
              <span className="text-sm font-black text-amber-400 font-mono">+{formatCurrencyBRL(result.totalInterest)}</span>
            </div>
          </div>

          <div className="bg-slate-950/60 backdrop-blur-md rounded-2xl p-3.5 border border-slate-800/80 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
              <BadgePercent className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Taxa Mensal</span>
              <span className="text-sm font-black text-cyan-300 font-mono">{rate}% a.m.</span>
            </div>
          </div>

          <div className="bg-slate-950/60 backdrop-blur-md rounded-2xl p-3.5 border border-slate-800/80 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Prazo Selecionado</span>
              <span className="text-sm font-black text-emerald-400 font-mono">{months}x {periodicityLabels[periodicity]}</span>
            </div>
          </div>
        </div>

        {/* Live Simulator Content Grid */}
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6">
          {/* LEFT: Inputs & Controls (7 Cols) */}
          <div className="lg:col-span-7 space-y-5">
            {/* Box 1: Valor do Empréstimo */}
            <div className="bg-slate-950/80 backdrop-blur-md p-5 sm:p-6 rounded-3xl border border-slate-800/90 shadow-xl space-y-4 relative overflow-hidden group">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-cyan-400 uppercase tracking-wider flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-cyan-500/20 flex items-center justify-center text-cyan-400">
                    <DollarSign className="w-4 h-4" />
                  </div>
                  Valor do Empréstimo (Capital Líquido)
                </label>
                <span className="text-xs font-mono font-black text-cyan-300 bg-cyan-950/60 px-3 py-1 rounded-xl border border-cyan-500/30 shadow-inner">
                  {formatCurrencyBRL(amount)}
                </span>
              </div>

              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-xl text-cyan-400 font-mono">
                  R$
                </span>
                <input
                  type="number"
                  step="100"
                  min="50"
                  max="500000"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full bg-slate-900/90 border-2 border-slate-800 hover:border-slate-700 focus:border-cyan-400 rounded-2xl pl-14 pr-4 py-3.5 text-cyan-300 font-black font-mono text-2xl sm:text-3xl focus:outline-none transition-all shadow-inner"
                  placeholder="0,00"
                />
              </div>

              {/* Slider for smooth fluid adjustment */}
              <div className="pt-1 space-y-1">
                <input
                  type="range"
                  min="100"
                  max="50000"
                  step="100"
                  value={Math.min(50000, numAmount)}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  className="w-full h-2.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400 hover:accent-cyan-300 transition-all"
                />
                <div className="flex justify-between text-[11px] text-slate-400 font-mono pt-1">
                  <span>R$ 100</span>
                  <span>R$ 10.000</span>
                  <span>R$ 25.000</span>
                  <span>R$ 50.000+</span>
                </div>
              </div>

              {/* Quick Amount Chips */}
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/60">
                <span className="text-[11px] font-bold text-slate-400 mr-1 flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 text-amber-400" /> Atalhos:
                </span>
                {[
                  { label: '+R$ 500', val: 500, mode: 'add' },
                  { label: '+R$ 1.000', val: 1000, mode: 'add' },
                  { label: '+R$ 2.500', val: 2500, mode: 'add' },
                  { label: '+R$ 5.000', val: 5000, mode: 'add' },
                  { label: 'R$ 1.000', val: 1000, mode: 'set' },
                  { label: 'R$ 5.000', val: 5000, mode: 'set' },
                  { label: 'R$ 10.000', val: 10000, mode: 'set' },
                ].map((chip, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      if (chip.mode === 'add') setAmount((prev) => (prev === '' ? 0 : Number(prev)) + chip.val);
                      else setAmount(chip.val);
                    }}
                    className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-900 hover:bg-cyan-500/20 text-slate-300 hover:text-cyan-200 border border-slate-800 hover:border-cyan-500/40 transition-all cursor-pointer shadow-sm"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Box 2: Taxa & Parcelas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Taxa de Juros */}
              <div className="bg-slate-950/80 backdrop-blur-md p-5 rounded-3xl border border-slate-800/90 shadow-xl space-y-3.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-slate-200 flex items-center gap-1.5">
                    <div className="w-5 h-5 rounded-md bg-cyan-500/15 flex items-center justify-center text-cyan-400">
                      <Percent className="w-3.5 h-3.5" />
                    </div>
                    Taxa de Juros (% a.m.)
                  </label>
                  <span className="text-[11px] font-mono text-slate-400">mensal</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRate((r) => Math.max(0.1, Math.round(((r === '' ? 0 : Number(r)) - 1) * 10) / 10))}
                    className="w-11 h-11 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-slate-300 hover:text-white font-black text-xl flex items-center justify-center transition-all cursor-pointer shadow-sm"
                    title="Diminuir 1%"
                  >
                    -
                  </button>
                  <div className="relative flex-1">
                    <input
                      type="number"
                      step="0.5"
                      min="0.1"
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      className="w-full bg-slate-900 border-2 border-slate-800 hover:border-slate-700 focus:border-cyan-400 rounded-2xl px-3 py-2.5 text-center text-white font-mono font-black text-xl focus:outline-none transition-all shadow-inner"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                      % a.m.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRate((r) => Math.round(((r === '' ? 0 : Number(r)) + 1) * 10) / 10)}
                    className="w-11 h-11 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-slate-300 hover:text-white font-black text-xl flex items-center justify-center transition-all cursor-pointer shadow-sm"
                    title="Aumentar 1%"
                  >
                    +
                  </button>
                </div>

                {/* Taxas pré-definidas */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[10, 15, 20, 25, 30, 35, 40, 50].map((rVal) => (
                    <button
                      key={rVal}
                      type="button"
                      onClick={() => setRate(rVal)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        Number(rate) === rVal
                          ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-black shadow-md shadow-cyan-500/20 scale-105'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      {rVal}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Quantidade de Parcelas */}
              <div className="bg-slate-950/80 backdrop-blur-md p-5 rounded-3xl border border-slate-800/90 shadow-xl space-y-3.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-slate-200 flex items-center gap-1.5">
                    <div className="w-5 h-5 rounded-md bg-blue-500/15 flex items-center justify-center text-blue-400">
                      <Calendar className="w-3.5 h-3.5" />
                    </div>
                    Número de Parcelas
                  </label>
                  <span className="text-[11px] font-mono text-slate-400">prazo</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMonths((m) => Math.max(1, (m === '' ? 1 : Number(m)) - 1))}
                    className="w-11 h-11 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-slate-300 hover:text-white font-black text-xl flex items-center justify-center transition-all cursor-pointer shadow-sm"
                    title="Diminuir 1 parcela"
                  >
                    -
                  </button>
                  <div className="relative flex-1">
                    <input
                      type="number"
                      min="1"
                      max="72"
                      value={months}
                      onChange={(e) => setMonths(e.target.value)}
                      className="w-full bg-slate-900 border-2 border-slate-800 hover:border-slate-700 focus:border-cyan-400 rounded-2xl px-3 py-2.5 text-center text-white font-mono font-black text-xl focus:outline-none transition-all shadow-inner"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                      x
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMonths((m) => Math.min(72, (m === '' ? 1 : Number(m)) + 1))}
                    className="w-11 h-11 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-slate-300 hover:text-white font-black text-xl flex items-center justify-center transition-all cursor-pointer shadow-sm"
                    title="Aumentar 1 parcela"
                  >
                    +
                  </button>
                </div>

                {/* Parcelas pré-definidas */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[1, 2, 3, 4, 6, 8, 10, 12, 24].map((mVal) => (
                    <button
                      key={mVal}
                      type="button"
                      onClick={() => setMonths(mVal)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        Number(months) === mVal
                          ? 'bg-blue-500 text-white border-blue-400 font-black shadow-md shadow-blue-500/20 scale-105'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      {mVal}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Box 3: Método de Cálculo & Periodicidade */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Método de Cálculo */}
              <div className="bg-slate-950/80 backdrop-blur-md p-5 rounded-3xl border border-slate-800/90 shadow-xl space-y-3">
                <label className="text-xs font-black text-slate-200 flex items-center gap-1.5">
                  <div className="w-5 h-5 rounded-md bg-cyan-500/15 flex items-center justify-center text-cyan-400">
                    <Layers className="w-3.5 h-3.5" />
                  </div>
                  Sistema de Amortização
                </label>

                <div className="grid grid-cols-3 gap-1.5 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-800">
                  {[
                    { id: 'SIMPLES', label: 'Simples', tip: 'Juros Simples sobre capital inicial' },
                    { id: 'PRICE', label: 'Price', tip: 'Tabela Price (PMT Fixo Amortizado)' },
                    { id: 'COMPOSTO', label: 'Composto', tip: 'Juros Compostos (Exponencial)' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setInterestType(item.id as any)}
                      className={`py-2.5 px-1 rounded-xl text-xs font-extrabold transition-all text-center cursor-pointer ${
                        interestType === item.id
                          ? 'bg-gradient-to-r from-cyan-500 to-cyan-400 text-slate-950 shadow-md shadow-cyan-500/30 scale-[1.02]'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                      }`}
                      title={item.tip}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 px-1 leading-tight">
                  {interestType === 'PRICE' && '• Tabela Price: parcelas uniformes com juros sobre o saldo devedor amortizado.'}
                  {interestType === 'SIMPLES' && '• Juros Simples: juros lineares e transparentes calculados diretamente sobre o capital inicial.'}
                  {interestType === 'COMPOSTO' && '• Juros Compostos: juros acumulados exponencialmente a cada período financeiro.'}
                </p>
              </div>

              {/* Periodicidade */}
              <div className="bg-slate-950/80 backdrop-blur-md p-5 rounded-3xl border border-slate-800/90 shadow-xl space-y-3">
                <label className="text-xs font-black text-slate-200 flex items-center gap-1.5">
                  <div className="w-5 h-5 rounded-md bg-blue-500/15 flex items-center justify-center text-blue-400">
                    <Clock className="w-3.5 h-3.5" />
                  </div>
                  Periodicidade das Parcelas
                </label>

                <div className="grid grid-cols-4 gap-1.5 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-800">
                  {[
                    { id: 'MENSAL', label: 'Mensal' },
                    { id: 'QUINZENAL', label: 'Quinz.' },
                    { id: 'SEMANAL', label: 'Semanal' },
                    { id: 'DIARIO', label: 'Diário' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPeriodicity(item.id as any)}
                      className={`py-2.5 px-1 rounded-xl text-[11px] font-extrabold transition-all text-center cursor-pointer ${
                        periodicity === item.id
                          ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-slate-950 shadow-md shadow-blue-500/30 scale-[1.02]'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 px-1 leading-tight">
                  Intervalo: vencimentos a cada {periodicity === 'DIARIO' ? '1 dia corrido' : periodicity === 'SEMANAL' ? '7 dias' : periodicity === 'QUINZENAL' ? '15 dias' : '30 dias'}.
                </p>
              </div>
            </div>
          </div>

          {/* RIGHT: Hero Proposta Result Card (5 Cols) */}
          <div className="lg:col-span-5 flex flex-col justify-between space-y-4">
            <div className="relative overflow-hidden bg-gradient-to-b from-slate-900/95 via-slate-950/95 to-slate-950 p-6 sm:p-7 rounded-3xl border-2 border-cyan-500/40 shadow-2xl shadow-cyan-950/40 space-y-5">
              {/* Header inside card */}
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-3.5">
                <span className="text-xs font-black uppercase tracking-wider text-cyan-400 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                  Resultado da Proposta
                </span>
                <span className="text-[10px] font-extrabold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 px-3 py-1 rounded-full uppercase tracking-wider">
                  {interestType} • {periodicity}
                </span>
              </div>

              {/* Main Hero Installment Display */}
              <div className="bg-gradient-to-r from-slate-900 via-cyan-950/30 to-slate-900 p-6 rounded-3xl border border-cyan-500/40 text-center space-y-1.5 relative group shadow-inner">
                <span className="text-xs font-bold text-slate-400 flex items-center justify-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-cyan-400" />
                  Valor de cada Parcela ({months}x):
                </span>
                <div className="text-3xl sm:text-4xl lg:text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-200 via-cyan-400 to-blue-400 font-mono tracking-tight py-1">
                  {formatCurrencyBRL(result.installmentValue)}
                </div>
                <div className="text-xs font-bold text-cyan-400/90 pt-0.5">
                  {months} {months === 1 ? 'parcela' : 'parcelas'} {periodicityLabels[periodicity]} de {formatCurrencyBRL(result.installmentValue)}
                </div>
              </div>

              {/* Visual Split Bar: Principal vs Juros */}
              <div className="space-y-2 bg-slate-950/70 p-4 rounded-2xl border border-slate-800/80">
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-cyan-300 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-sm shadow-cyan-400/50" />
                    Capital ({principalPercent}%)
                  </span>
                  <span className="text-amber-300 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-sm shadow-amber-400/50" />
                    Juros / Retorno ({interestPercent}%)
                  </span>
                </div>
                <div className="w-full h-3.5 bg-slate-900 rounded-full overflow-hidden flex border border-slate-800 p-0.5 gap-1 shadow-inner">
                  <div
                    style={{ width: `${principalPercent}%` }}
                    className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full transition-all duration-300"
                    title={`Capital: ${formatCurrencyBRL(amount)} (${principalPercent}%)`}
                  />
                  <div
                    style={{ width: `${interestPercent}%` }}
                    className="h-full bg-gradient-to-r from-amber-500 to-yellow-400 rounded-full transition-all duration-300"
                    title={`Juros: ${formatCurrencyBRL(result.totalInterest)} (${interestPercent}%)`}
                  />
                </div>
              </div>

              {/* Detailed Financial Matrix */}
              <div className="space-y-3 pt-2 border-t border-slate-800/80">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <DollarSign className="w-4 h-4 text-slate-500" /> Valor Solicitado (Capital):
                  </span>
                  <span className="font-extrabold text-white font-mono text-sm">
                    {formatCurrencyBRL(amount)}
                  </span>
                </div>

                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <Percent className="w-4 h-4 text-slate-500" /> Taxa Aplicada:
                  </span>
                  <span className="font-extrabold text-cyan-300 font-mono">
                    {rate}% a.m.
                  </span>
                </div>

                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-amber-400" /> Total de Juros Projetados:
                  </span>
                  <span className="font-black text-amber-300 font-mono text-sm">
                    + {formatCurrencyBRL(result.totalInterest)}
                  </span>
                </div>

                <div className="flex justify-between items-center text-xs pt-3 border-t border-slate-800/80">
                  <span className="text-slate-200 font-black text-xs uppercase tracking-wide flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    Total Final a Pagar:
                  </span>
                  <span className="font-black text-emerald-400 font-mono text-xl sm:text-2xl">
                    {formatCurrencyBRL(result.totalPayable)}
                  </span>
                </div>
              </div>

              {/* Action Button: Contratar Empréstimo */}
              {onNewLoanFromSimulation && (
                <button
                  type="button"
                  onClick={() => onNewLoanFromSimulation(numAmount, numRate, numMonths)}
                  className="w-full mt-2 py-4 px-5 bg-gradient-to-r from-blue-500 via-cyan-500 to-cyan-400 hover:from-blue-400 hover:to-cyan-300 text-slate-950 font-black rounded-2xl text-sm transition-all flex items-center justify-center gap-2.5 shadow-xl shadow-cyan-500/30 hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                >
                  <DollarSign className="w-5 h-5 stroke-[3]" />
                  <span>Contratar este Empréstimo</span>
                  <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                </button>
              )}
            </div>

            {/* Smart Comparison Snippet Card */}
            <div className="bg-slate-950/70 p-4 rounded-2xl border border-slate-800/80 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-300 border-b border-slate-800 pb-2">
                <span className="flex items-center gap-1.5 text-cyan-400">
                  <BarChart3 className="w-3.5 h-3.5" /> Comparativo entre Métodos
                </span>
                <span className="text-[10px] text-slate-400 font-mono">{months}x</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className={`p-2 rounded-xl border ${interestType === 'SIMPLES' ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-300' : 'bg-slate-900/60 border-slate-800 text-slate-400'}`}>
                  <span className="text-[10px] block font-bold">Simples</span>
                  <span className="font-mono font-black text-xs block">{formatCurrencyBRL(simSimples.installmentValue)}</span>
                </div>
                <div className={`p-2 rounded-xl border ${interestType === 'PRICE' ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-300' : 'bg-slate-900/60 border-slate-800 text-slate-400'}`}>
                  <span className="text-[10px] block font-bold">Price</span>
                  <span className="font-mono font-black text-xs block">{formatCurrencyBRL(simPrice.installmentValue)}</span>
                </div>
                <div className={`p-2 rounded-xl border ${interestType === 'COMPOSTO' ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-300' : 'bg-slate-900/60 border-slate-800 text-slate-400'}`}>
                  <span className="text-[10px] block font-bold">Composto</span>
                  <span className="font-mono font-black text-xs block">{formatCurrencyBRL(simComposto.installmentValue)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom: Cronograma Projetado das Parcelas */}
      <div className="bg-slate-950/90 backdrop-blur-md rounded-3xl border border-slate-800/90 p-6 sm:p-7 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Calendar className="w-5 h-5 text-cyan-400" />
              Cronograma Projetado das Parcelas ({months}x)
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Datas estimadas de vencimento com base na periodicidade {periodicityLabels[periodicity]}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* View Mode Toggle: Grid vs Table */}
            <div className="flex items-center bg-slate-900 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setScheduleViewMode('grid')}
                className={`p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  scheduleViewMode === 'grid'
                    ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Visualização em Cards"
              >
                <LayoutGrid className="w-4 h-4" />
                <span className="hidden sm:inline">Cards</span>
              </button>
              <button
                type="button"
                onClick={() => setScheduleViewMode('table')}
                className={`p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  scheduleViewMode === 'table'
                    ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Visualização em Tabela Detalhada"
              >
                <List className="w-4 h-4" />
                <span className="hidden sm:inline">Tabela</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="text-slate-400">Total Programado:</span>
              <span className="font-black text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 rounded-xl shadow-inner">
                {formatCurrencyBRL(result.totalPayable)}
              </span>
            </div>
          </div>
        </div>

        {scheduleViewMode === 'grid' ? (
          /* Responsive Grid for Installment Cards */
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {simulatedSchedule.map((inst) => (
              <div
                key={inst.number}
                className="bg-slate-900/90 hover:bg-slate-850 p-4 rounded-2xl border border-slate-800 hover:border-cyan-500/40 transition-all flex items-center justify-between group shadow-md hover:shadow-cyan-950/20"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 font-mono font-black text-sm flex items-center justify-center group-hover:scale-110 group-hover:bg-cyan-500 group-hover:text-slate-950 transition-all shadow-inner">
                    #{inst.number}
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-200 block">
                      Parcela #{inst.number}
                    </span>
                    <p className="text-[11px] text-slate-400 flex items-center gap-1 font-mono mt-0.5">
                      <Calendar className="w-3 h-3 text-slate-500" />
                      {inst.dueDate} <span className="text-[10px] text-slate-400 font-semibold">({inst.dayOfWeek})</span>
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <span className="font-mono font-black text-cyan-400 text-sm block">
                    {formatCurrencyBRL(inst.amount)}
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    {periodicityLabels[periodicity]}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* Detailed Table View */
          <div className="overflow-x-auto rounded-2xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-400 font-bold uppercase tracking-wider border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3"># Parcela</th>
                  <th className="px-4 py-3">Vencimento Previsto</th>
                  <th className="px-4 py-3">Dia da Semana</th>
                  <th className="px-4 py-3 text-right">Valor da Parcela</th>
                  <th className="px-4 py-3 text-right">Saldo Restante Estimado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-850">
                {simulatedSchedule.map((inst) => (
                  <tr key={inst.number} className="hover:bg-slate-900/60 transition-colors font-mono">
                    <td className="px-4 py-3 font-bold text-cyan-400">#{inst.number}</td>
                    <td className="px-4 py-3 text-slate-300">{inst.dueDate}</td>
                    <td className="px-4 py-3 text-slate-400 capitalize">{inst.dayOfWeek}</td>
                    <td className="px-4 py-3 text-right font-black text-white">{formatCurrencyBRL(inst.amount)}</td>
                    <td className="px-4 py-3 text-right text-slate-400">{formatCurrencyBRL(inst.remainingBalance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
