import React, { useState } from 'react';
import { Calculator, DollarSign, Calendar, Percent, CheckCircle2, ArrowRight, ShieldAlert, Sliders, FileText } from 'lucide-react';
import { Loan } from '../types/loan';

interface Props {
  userEmail: string;
  onRequestLoan: (newLoan: Omit<Loan, 'id' | 'created_at'>) => void;
}

export const LoanSimulator: React.FC<Props> = ({ userEmail, onRequestLoan }) => {
  const [amount, setAmount] = useState<number | string>(1000);
  const [interestRate, setInterestRate] = useState<number | string>(35.0); // % a.m.
  const [months, setMonths] = useState<number>(1);
  const [clientName, setClientName] = useState<string>('');
  const [clientCpf, setClientCpf] = useState<string>('');
  const [purpose, setPurpose] = useState<string>('Capital de Giro');
  const [successMsg, setSuccessMsg] = useState<string>('');

  const numAmount = amount === '' ? 0 : Number(amount);
  const numRate = interestRate === '' ? 0 : Number(interestRate);

  // Cálculo de Juros Compostos (Tabela Price)
  const monthlyRateDecimal = numRate / 100;
  const pmt =
    monthlyRateDecimal > 0
      ? (numAmount * (monthlyRateDecimal * Math.pow(1 + monthlyRateDecimal, months))) /
        (Math.pow(1 + monthlyRateDecimal, months) - 1)
      : numAmount / months;

  const totalPayable = pmt * months;
  const totalInterest = totalPayable - numAmount;

  const handleCalculateAndSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!numAmount || numAmount <= 0) return;

    const newLoanData: Omit<Loan, 'id' | 'created_at'> = {
      client_name: clientName.trim() || userEmail.split('@')[0],
      client_cpf: clientCpf.trim() || '123.456.789-00',
      client_email: userEmail,
      amount: numAmount,
      interest_rate: numRate,
      months,
      total_payable: Number(totalPayable.toFixed(2)),
      monthly_payment: Number(pmt.toFixed(2)),
      status: 'EM_ANALISE',
      purpose,
    };

    onRequestLoan(newLoanData);
    setSuccessMsg('Solicitação de empréstimo enviada com sucesso! Ela está em análise.');
    setTimeout(() => {
      setSuccessMsg('');
      setClientName('');
      setClientCpf('');
    }, 4000);
  };

  return (
    <div className="space-y-6">
      {/* Banner Superior */}
      <div className="bg-gradient-to-r from-emerald-950/80 via-slate-900 to-slate-900 border border-emerald-500/30 rounded-3xl p-6 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Calculator className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-bold text-slate-100">Simulador de Empréstimo Pessoal & Empresarial</h2>
        </div>
        <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
          Ajuste o valor desejado, a taxa de juros e o prazo para calcular na hora o valor das parcelas e o total acumulado. Envie para aprovação no sistema.
        </p>
      </div>

      {/* Grid Principal: Form + Resultado em Tempo Real */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Formulário de Parâmetros */}
        <form onSubmit={handleCalculateAndSubmit} className="lg:col-span-7 bg-slate-900/80 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-5">
          <h3 className="text-sm font-bold text-slate-200 border-b border-slate-800 pb-3 flex items-center gap-2">
            <Sliders className="w-4 h-4 text-emerald-400" /> Parâmetros da Simulação
          </h3>

          {/* Valor do Empréstimo */}
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-xs font-semibold text-slate-300">Valor Solicitado (R$)</label>
              <span className="text-sm font-extrabold text-emerald-400 font-mono">
                {numAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
              </span>
            </div>
            <div className="relative">
              <span className="absolute left-3.5 top-3 text-slate-500 text-xs font-semibold">R$</span>
              <input
                type="number"
                min={500}
                max={500000}
                step={500}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2.5 text-xs text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>
            <input
              type="range"
              min={1000}
              max={100000}
              step={1000}
              value={Math.min(100000, numAmount)}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full mt-2 accent-emerald-500 cursor-pointer h-1.5 bg-slate-950 rounded-lg"
            />
          </div>

          {/* Taxa de Juros e Prazo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">Taxa de Juros Mensal (%)</label>
              <div className="relative">
                <Percent className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                <input
                  type="number"
                  step={0.1}
                  min={0.5}
                  max={20}
                  value={interestRate}
                  onChange={(e) => setInterestRate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-xs text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">Prazo de Pagamento (Meses)</label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                <select
                  value={months}
                  onChange={(e) => setMonths(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value={3}>3x parcelas mensais</option>
                  <option value={6}>6x parcelas mensais</option>
                  <option value={12}>12x parcelas mensais (1 ano)</option>
                  <option value={24}>24x parcelas mensais (2 anos)</option>
                  <option value={36}>36x parcelas mensais (3 anos)</option>
                  <option value={48}>48x parcelas mensais (4 anos)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Dados do Solicitante */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">Nome do Titular/Mutuário</label>
              <input
                type="text"
                placeholder="Ex: João Silva"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">CPF ou CNPJ</label>
              <input
                type="text"
                placeholder="000.000.000-00"
                value={clientCpf}
                onChange={(e) => setClientCpf(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">Finalidade do Crédito</label>
            <select
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
            >
              <option value="Capital de Giro">Capital de Giro / Negócios</option>
              <option value="Investimento Pessoal">Investimento Pessoal</option>
              <option value="Quitação de Dívidas">Quitação de Dívidas</option>
              <option value="Reforma & Imóveis">Reforma & Imóveis</option>
              <option value="Outros">Outros Fins</option>
            </select>
          </div>

          {successMsg && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 p-3.5 rounded-2xl text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="submit"
            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-2xl text-xs transition-all shadow-lg shadow-emerald-950/60 flex items-center justify-center gap-2"
          >
            <span>Solicitar Empréstimo Agora</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Card de Resumo de Cálculos Financeiros */}
        <div className="lg:col-span-5 bg-slate-900/80 border border-slate-800 rounded-3xl p-6 shadow-xl flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-slate-200 border-b border-slate-800 pb-3 flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-400" /> Resumo do Cálculo
            </h3>

            {/* Valor da Parcela Destaque */}
            <div className="bg-gradient-to-br from-slate-950 to-slate-900 border border-slate-800 rounded-2xl p-4 text-center shadow-inner">
              <p className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">Valor Estimado da Parcela</p>
              <p className="text-2xl font-extrabold text-emerald-400 font-mono mt-1">
                {pmt.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                <span className="text-xs text-slate-400 font-normal"> /mês</span>
              </p>
              <p className="text-[10px] text-slate-500 mt-1">
                Calculado em {months} parcelas fixas
              </p>
            </div>

            {/* Detalhes Financeiros */}
            <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-4 space-y-3 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Valor Principal:</span>
                <span className="font-semibold text-slate-200 font-mono">
                  {amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-400">Taxa do Contrato:</span>
                <span className="font-semibold text-emerald-400 font-mono">{interestRate}% a.m.</span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-400">Total de Juros Estimados:</span>
                <span className="font-semibold text-cyan-400 font-mono">
                  {totalInterest.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </span>
              </div>

              <div className="pt-2 border-t border-slate-800/80 flex justify-between items-center">
                <span className="font-bold text-slate-200">Total Geral A Pagar:</span>
                <span className="font-extrabold text-slate-100 font-mono text-sm">
                  {totalPayable.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </span>
              </div>
            </div>
          </div>

          {/* Aviso Legal / Dica */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3.5 text-[11px] text-slate-400 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Após o envio da solicitação, o administrador do sistema avaliará o perfil e o contrato será ativado com o cronograma de parcelas.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
