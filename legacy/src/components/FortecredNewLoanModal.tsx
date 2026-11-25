import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  DollarSign,
  Save,
  Search,
  User,
  Phone,
  CreditCard,
  Check,
  ChevronDown,
  UserCheck,
  AlertCircle,
} from 'lucide-react';
import { ClientProfile, Loan, OverdueSettings } from '../types/fortecred';
import { calculateLoanSimulation } from '../lib/fortecredCalculations';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  clients: ClientProfile[];
  onSaveLoan: (loanData: Omit<Loan, 'id' | 'created_at'>) => void;
  preSelectedClientId?: string;
  settings?: OverdueSettings;
}

export const FortecredNewLoanModal: React.FC<Props> = ({
  isOpen,
  onClose,
  clients,
  onSaveLoan,
  preSelectedClientId,
  settings,
}) => {
  if (!isOpen) return null;

  const defaultFine = settings?.daily_fine ?? settings?.daily_fine_amount ?? 10.0;
  const defaultLateInterest = settings?.monthly_interest ?? settings?.monthly_interest_rate ?? 35.0;
  const defaultApplyFine = settings?.apply_daily_fine ?? true;
  const defaultApplyLateInterest = settings?.apply_monthly_interest ?? true;

  // Busca e Seleção de Cliente
  const [selectedClientId, setSelectedClientId] = useState<string>(preSelectedClientId || '');
  const [clientSearch, setClientSearch] = useState<string>('');
  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);
  const searchDropdownRef = useRef<HTMLDivElement>(null);

  const [requestedAmount, setRequestedAmount] = useState<string>('');
  const [interestRate, setInterestRate] = useState<number | string>(35.0);
  const [months, setMonths] = useState<number | string>(1);
  const [periodicity, setPeriodicity] = useState<'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL'>('MENSAL');
  const [interestType, setInterestType] = useState<'PRICE' | 'SIMPLES' | 'COMPOSTO'>('SIMPLES');
  const [purpose, setPurpose] = useState<string>('Capital de Giro');
  const [firstDueDate, setFirstDueDate] = useState<string>(
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  );

  // Parâmetros de atraso específicos do contrato (Padrão: Multa Diária R$ 10 e Juros Mora 35%)
  const [overdueDailyFine, setOverdueDailyFine] = useState<number | string>(defaultFine);
  const [overdueMonthlyInterest, setOverdueMonthlyInterest] = useState<number | string>(defaultLateInterest);
  const [applyDailyFine, setApplyDailyFine] = useState<boolean>(defaultApplyFine);
  const [applyMonthlyInterest, setApplyMonthlyInterest] = useState<boolean>(defaultApplyLateInterest);
  const [validationError, setValidationError] = useState<string | null>(null);

  const wasOpenRef = useRef<boolean>(false);

  // Fechar dropdown se clicar fora
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchDropdownRef.current && !searchDropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen) {
      if (!wasOpenRef.current) {
        // Apenas reseta e inicializa ao ABRIR o modal pela primeira vez
        setRequestedAmount('');
        setOverdueDailyFine(settings?.daily_fine ?? settings?.daily_fine_amount ?? 10.0);
        setOverdueMonthlyInterest(settings?.monthly_interest ?? settings?.monthly_interest_rate ?? 35.0);
        setApplyDailyFine(settings?.apply_daily_fine ?? true);
        setApplyMonthlyInterest(settings?.apply_monthly_interest ?? true);
        setValidationError(null);

        if (preSelectedClientId) {
          setSelectedClientId(preSelectedClientId);
          const found = clients.find((c) => c.id === preSelectedClientId);
          if (found) {
            setClientSearch(found.name);
          }
        } else {
          setSelectedClientId('');
          setClientSearch('');
        }
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, settings, preSelectedClientId, clients]);

  const selectedClient = useMemo(() => {
    return clients.find((c) => c.id === selectedClientId) || null;
  }, [clients, selectedClientId]);

  // Filtrar clientes conforme digitação
  const filteredClients = useMemo(() => {
    const query = clientSearch.trim().toLowerCase();
    if (!query) return clients;

    return clients.filter((c) => {
      const cleanDigits = query.replace(/\D/g, '');
      const nameMatch = (c.name || '').toLowerCase().includes(query);
      const cpfMatch = (cleanDigits.length > 0 && (c.cpf || '').replace(/\D/g, '').includes(cleanDigits)) || (Boolean(c.cpf) && (c.cpf || '').toLowerCase().includes(query));
      const phoneMatch = cleanDigits.length > 0 && (c.phone || '').replace(/\D/g, '').includes(cleanDigits);
      const emailMatch = Boolean(c.email) && (c.email || '').toLowerCase().includes(query);
      return Boolean(nameMatch || cpfMatch || phoneMatch || emailMatch);
    });
  }, [clients, clientSearch]);

  const numericAmount = Number(requestedAmount) || 0;
  const numericInterestRate = interestRate === '' ? 0 : Number(interestRate);
  const numericMonths = Math.max(1, months === '' ? 1 : Number(months));
  const simResult = calculateLoanSimulation(numericAmount, numericInterestRate, numericMonths, interestType, periodicity);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!selectedClient) {
      setValidationError('Por favor, selecione um cliente tomador para o empréstimo.');
      return;
    }

    if (!numericAmount || numericAmount <= 0) {
      setValidationError('Por favor, informe o valor solicitado para o empréstimo.');
      return;
    }

    const contractNum = `FC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    // Gerar cronograma inicial de parcelas de acordo com a periodicidade sem desvio de fuso horário
    const [startYear, startMonth, startDay] = (firstDueDate || new Date().toISOString().split('T')[0])
      .split('-')
      .map(Number);

    const installments = Array.from({ length: numericMonths }, (_, i) => {
      const monthNum = i + 1;
      const dueDate = new Date(startYear, startMonth - 1, startDay);

      if (periodicity === 'DIARIO') {
        dueDate.setDate(dueDate.getDate() + i);
      } else if (periodicity === 'SEMANAL') {
        dueDate.setDate(dueDate.getDate() + i * 7);
      } else if (periodicity === 'QUINZENAL') {
        dueDate.setDate(dueDate.getDate() + i * 15);
      } else {
        dueDate.setMonth(dueDate.getMonth() + i);
      }

      const yyyy = dueDate.getFullYear();
      const mm = String(dueDate.getMonth() + 1).padStart(2, '0');
      const dd = String(dueDate.getDate()).padStart(2, '0');
      const formattedDueDate = `${yyyy}-${mm}-${dd}`;

      return {
        id: `inst_${Date.now()}_${monthNum}`,
        loan_id: '',
        number: monthNum,
        due_date: formattedDueDate,
        amount: simResult.installmentValue,
        paid_amount: 0,
        status: 'EM_ABERTO' as const,
      };
    });

    onSaveLoan({
      contract_number: contractNum,
      client_id: selectedClient.id,
      client_name: selectedClient.name,
      client_cpf: selectedClient.cpf || '',
      client_email: selectedClient.email || '',
      client_phone: selectedClient.phone || '',
      requested_amount: numericAmount,
      released_amount: numericAmount,
      interest_rate: numericInterestRate,
      months: numericMonths,
      periodicity,
      interest_type: interestType,
      total_payable: simResult.totalPayable,
      monthly_payment: simResult.installmentValue,
      status: 'APROVADO',
      purpose: purpose.trim() || 'Empréstimo Pessoal',
      operator_email: 'operador@alfajuros.com.br',
      overdue_daily_fine: applyDailyFine ? (overdueDailyFine === '' ? 0 : Number(overdueDailyFine)) : 0,
      overdue_monthly_interest: applyMonthlyInterest ? (overdueMonthlyInterest === '' ? 0 : Number(overdueMonthlyInterest)) : 0,
      installments,
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-cyan-500/30 rounded-3xl w-full max-w-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 my-auto">
        <div className="bg-slate-950 p-5 sm:p-6 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <DollarSign className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white">Novo Empréstimo AlfaJuros</h2>
              <p className="text-xs text-slate-400">
                Digite o nome do cliente, valores, prazo e encargos do contrato.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl bg-slate-900 hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[78vh] overflow-y-auto">
          {validationError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl flex items-center gap-2 text-xs text-rose-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Campo Autocomplete de Busca do Cliente por Digitação */}
          <div className="relative" ref={searchDropdownRef}>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">
              Cliente Tomador do Empréstimo <span className="text-cyan-400">*</span>
            </label>

            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <Search className="w-4 h-4 text-cyan-400" />
              </div>

              <input
                type="text"
                value={clientSearch}
                onFocus={() => setIsDropdownOpen(true)}
                onChange={(e) => {
                  setClientSearch(e.target.value);
                  setIsDropdownOpen(true);
                  // Se o texto digitado mudar, desmarca o selecionado até confirmar um clique
                  if (selectedClient && e.target.value !== selectedClient.name) {
                    setSelectedClientId('');
                  }
                }}
                placeholder="Digite o nome, CPF ou telefone do cliente..."
                className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl pl-10 pr-10 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all font-medium"
              />

              {selectedClient && (
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center gap-1.5">
                  <span className="flex items-center gap-1 text-[11px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-md font-bold">
                    <Check className="w-3 h-3 stroke-[3]" /> Selecionado
                  </span>
                </div>
              )}
            </div>

            {/* Dropdown com resultados filtrados em tempo real */}
            {isDropdownOpen && (
              <div className="absolute z-30 left-0 right-0 mt-1.5 bg-slate-950 border border-cyan-500/30 rounded-2xl shadow-2xl max-h-60 overflow-y-auto divide-y divide-slate-850 animate-in fade-in-50 duration-150">
                {filteredClients.length > 0 ? (
                  filteredClients.map((client) => {
                    const isSelected = client.id === selectedClientId;
                    return (
                      <button
                        key={client.id}
                        type="button"
                        onClick={() => {
                          setSelectedClientId(client.id);
                          setClientSearch(client.name);
                          setIsDropdownOpen(false);
                          setValidationError(null);
                        }}
                        className={`w-full text-left p-3 flex items-center justify-between transition-colors hover:bg-slate-900 cursor-pointer ${
                          isSelected ? 'bg-cyan-950/40 border-l-4 border-cyan-400' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-center text-cyan-400 font-bold text-xs shrink-0">
                            {client.name?.charAt(0).toUpperCase() || 'C'}
                          </div>
                          <div>
                            <p className="text-xs sm:text-sm font-bold text-white leading-tight">
                              {client.name}
                            </p>
                            <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                              {client.phone && <span>{client.phone}</span>}
                              {client.cpf && (
                                <span>
                                  {client.phone ? '• ' : ''}CPF: {client.cpf}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        {isSelected && (
                          <div className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-400 flex items-center justify-center">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </div>
                        )}
                      </button>
                    );
                  })
                ) : (
                  <div className="p-4 text-center text-xs text-slate-400">
                    Nenhum cliente encontrado para "{clientSearch}".
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-300 font-bold mb-1">Valor Solicitado (R$)</label>
              <input
                type="number"
                step="any"
                min="1"
                placeholder="0,00"
                value={requestedAmount}
                onChange={(e) => setRequestedAmount(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-cyan-400 font-extrabold font-mono placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">Taxa de Juros Mensal (%)</label>
              <input
                type="number"
                step="0.1"
                value={interestRate}
                onChange={(e) => setInterestRate(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-white font-mono focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-slate-300 font-bold mb-1">Número de Parcelas</label>
              <input
                type="number"
                min="1"
                max="60"
                value={months}
                onChange={(e) => setMonths(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-white font-mono focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">Periodicidade</label>
              <select
                value={periodicity}
                onChange={(e) => {
                  const newPeriodicity = e.target.value as 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL';
                  setPeriodicity(newPeriodicity);
                  const d = new Date();
                  if (newPeriodicity === 'DIARIO') {
                    d.setDate(d.getDate() + 1);
                  } else if (newPeriodicity === 'SEMANAL') {
                    d.setDate(d.getDate() + 7);
                  } else if (newPeriodicity === 'QUINZENAL') {
                    d.setDate(d.getDate() + 15);
                  } else {
                    d.setDate(d.getDate() + 30);
                  }
                  const yyyy = d.getFullYear();
                  const mm = String(d.getMonth() + 1).padStart(2, '0');
                  const dd = String(d.getDate()).padStart(2, '0');
                  setFirstDueDate(`${yyyy}-${mm}-${dd}`);
                }}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="MENSAL">Mensal</option>
                <option value="QUINZENAL">Quinzenal</option>
                <option value="SEMANAL">Semanal</option>
                <option value="DIARIO">Diário</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">Primeiro Vencimento</label>
              <input
                type="date"
                value={firstDueDate}
                onChange={(e) => setFirstDueDate(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-300 font-bold mb-1">Tabela de Amortização</label>
              <select
                value={interestType}
                onChange={(e) => setInterestType(e.target.value as any)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="PRICE">Tabela Price (Parcelas Fixas)</option>
                <option value="SIMPLES">Juros Simples</option>
                <option value="COMPOSTO">Juros Compostos</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">Finalidade / Motivo</label>
              <input
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="Ex: Capital de giro, reforma..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          {/* Configuração de Encargos por Atraso Preservados no Contrato */}
          <div className="bg-slate-950 p-4 rounded-2xl border border-cyan-500/20 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <p className="font-bold text-cyan-400">Encargos de Atraso para este Contrato</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 font-bold mb-1">Multa Diária (R$/dia)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={overdueDailyFine}
                  onChange={(e) => setOverdueDailyFine(e.target.value)}
                  disabled={!applyDailyFine}
                  className={`w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-white font-mono font-bold focus:outline-none focus:border-cyan-500 ${
                    !applyDailyFine ? 'opacity-40 cursor-not-allowed' : ''
                  }`}
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Juros Mensal por Atraso (%)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={overdueMonthlyInterest}
                  onChange={(e) => setOverdueMonthlyInterest(e.target.value)}
                  disabled={!applyMonthlyInterest}
                  className={`w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-white font-mono font-bold focus:outline-none focus:border-cyan-500 ${
                    !applyMonthlyInterest ? 'opacity-40 cursor-not-allowed' : ''
                  }`}
                />
              </div>
            </div>

            <div className="flex items-center gap-4 pt-1">
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={applyDailyFine}
                  onChange={(e) => setApplyDailyFine(e.target.checked)}
                  className="rounded border-slate-800 bg-slate-900 text-cyan-500 focus:ring-cyan-500 w-4 h-4"
                />
                <span className="text-xs font-medium">Ativar Multa Diária</span>
              </label>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={applyMonthlyInterest}
                  onChange={(e) => setApplyMonthlyInterest(e.target.checked)}
                  className="rounded border-slate-800 bg-slate-900 text-cyan-500 focus:ring-cyan-500 w-4 h-4"
                />
                <span className="text-xs font-medium">Ativar Juros Mensais</span>
              </label>
            </div>
          </div>

          {/* Resumo da Cálculo */}
          <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-2 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Valor de cada Parcela ({months}x):</span>
              <span className="font-mono font-black text-cyan-400 text-sm">
                {simResult.installmentValue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
              </span>
            </div>

            <div className="flex justify-between items-center border-t border-slate-800 pt-1">
              <span className="text-slate-400">Total a Pagar no Contrato:</span>
              <span className="font-mono font-black text-emerald-400 text-sm">
                {simResult.totalPayable.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl text-xs font-bold hover:bg-slate-700 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-black rounded-xl text-xs font-extrabold flex items-center gap-2 shadow-lg shadow-cyan-500/20 active:scale-[0.98] transition-transform"
            >
              <Save className="w-4 h-4" />
              <span>Salvar</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
