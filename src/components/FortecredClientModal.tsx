import React, { useState, useEffect } from 'react';
import {
  X,
  UserPlus,
  Save,
  ShieldAlert,
  CheckCircle2,
  User,
  Phone,
  MapPin,
  CreditCard,
  FileText,
  Plus,
  Trash2,
  AlertCircle,
  Building,
  Briefcase,
  Calendar,
  Search,
} from 'lucide-react';
import { ClientProfile, RiskClass, PersonalReference, ClientStatus } from '../types/fortecred';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSaveClient: (clientData: Omit<ClientProfile, 'id' | 'created_at'>) => void;
  clientToEdit?: ClientProfile | null;
  existingClients?: ClientProfile[];
}

export const FortecredClientModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSaveClient,
  clientToEdit,
  existingClients = [],
}) => {
  if (!isOpen) return null;

  const [activeTab, setActiveTab] = useState<'pessoal' | 'contato' | 'endereco' | 'informacoes'>('pessoal');

  // Form State - Dados Pessoais
  const [name, setName] = useState(clientToEdit?.name || '');
  const [cpf, setCpf] = useState(clientToEdit?.cpf || '');
  const [rg, setRg] = useState(clientToEdit?.rg || '');
  const [birthDate, setBirthDate] = useState(clientToEdit?.birth_date || '');
  const [gender, setGender] = useState(clientToEdit?.gender || 'Masculino');
  const [maritalStatus, setMaritalStatus] = useState(clientToEdit?.marital_status || 'Solteiro(a)');
  const [profession, setProfession] = useState(clientToEdit?.profession || '');
  const [monthlyIncome, setMonthlyIncome] = useState<number | string>(clientToEdit?.monthly_income ?? 3000);
  const [motherName, setMotherName] = useState(clientToEdit?.mother_name || '');
  const [fatherName, setFatherName] = useState(clientToEdit?.father_name || '');

  // Contato
  const [phone, setPhone] = useState(clientToEdit?.phone || '');
  const [whatsapp, setWhatsapp] = useState(clientToEdit?.whatsapp || '');
  const [email, setEmail] = useState(clientToEdit?.email || '');

  // Endereço
  const [cep, setCep] = useState(clientToEdit?.cep || '');
  const [street, setStreet] = useState(clientToEdit?.street || '');
  const [number, setNumber] = useState(clientToEdit?.number || '');
  const [complement, setComplement] = useState(clientToEdit?.complement || '');
  const [neighborhood, setNeighborhood] = useState(clientToEdit?.neighborhood || '');
  const [city, setCity] = useState(clientToEdit?.city || '');
  const [state, setState] = useState(clientToEdit?.state || 'SP');
  const [isLoadingCep, setIsLoadingCep] = useState(false);

  // Informações Adicionais & Referências
  const [status, setStatus] = useState<ClientStatus>(clientToEdit?.status || 'ATIVO');
  const [observations, setObservations] = useState(clientToEdit?.observations || '');
  const [personalReference, setPersonalReference] = useState(clientToEdit?.personal_reference_text || '');
  const [commercialReference, setCommercialReference] = useState(clientToEdit?.commercial_reference || '');
  const [bank, setBank] = useState(clientToEdit?.bank || 'Banco do Brasil');
  const [agency, setAgency] = useState(clientToEdit?.agency || '');
  const [account, setAccount] = useState(clientToEdit?.account || '');
  const [pixKey, setPixKey] = useState(clientToEdit?.pix_key || '');
  const [creditLimit, setCreditLimit] = useState<number | string>(clientToEdit?.credit_limit ?? 10000);
  const [internalScore, setInternalScore] = useState<number | string>(clientToEdit?.internal_score ?? 750);
  const [riskClass, setRiskClass] = useState<RiskClass>(clientToEdit?.risk_class || 'BAIXO_RISCO');

  const [formError, setFormError] = useState<string | null>(null);

  // Auto-preenchimento de CEP via ViaCEP
  const handleCepBlur = async () => {
    const cleanCep = cep.replace(/\D/g, '');
    if (cleanCep.length === 8) {
      setIsLoadingCep(true);
      try {
        const res = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`);
        const data = await res.json();
        if (!data.erro) {
          setStreet(data.logradouro || '');
          setNeighborhood(data.bairro || '');
          setCity(data.localidade || '');
          setState(data.uf || 'SP');
        }
      } catch (err) {
        console.warn('Erro ao consultar CEP:', err);
      } finally {
        setIsLoadingCep(false);
      }
    }
  };

  // Formatação de CPF ao digitar
  const handleCpfChange = (val: string) => {
    const raw = val.replace(/\D/g, '').slice(0, 11);
    let formatted = raw;
    if (raw.length > 9) {
      formatted = `${raw.slice(0, 3)}.${raw.slice(3, 6)}.${raw.slice(6, 9)}-${raw.slice(9)}`;
    } else if (raw.length > 6) {
      formatted = `${raw.slice(0, 3)}.${raw.slice(3, 6)}.${raw.slice(6)}`;
    } else if (raw.length > 3) {
      formatted = `${raw.slice(0, 3)}.${raw.slice(3)}`;
    }
    setCpf(formatted);
  };

  // Formatação de Telefone
  const handlePhoneChange = (val: string, setter: (v: string) => void) => {
    const raw = val.replace(/\D/g, '').slice(0, 11);
    let formatted = raw;
    if (raw.length > 10) {
      formatted = `(${raw.slice(0, 2)}) ${raw.slice(2, 7)}-${raw.slice(7)}`;
    } else if (raw.length > 6) {
      formatted = `(${raw.slice(0, 2)}) ${raw.slice(2, 6)}-${raw.slice(6)}`;
    } else if (raw.length > 2) {
      formatted = `(${raw.slice(0, 2)}) ${raw.slice(2)}`;
    }
    setter(formatted);
  };

  // Validação e Envio
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    // Validação obrigatória de Nome
    if (!name.trim()) {
      setFormError('Por favor, informe o Nome Completo do cliente.');
      setActiveTab('pessoal');
      return;
    }

    // Validação obrigatória de Telefone
    if (!phone.trim()) {
      setFormError('Por favor, informe pelo menos um Telefone de contato.');
      setActiveTab('contato');
      return;
    }

    // Validação de duplicidade de CPF (apenas se informado)
    const cleanCpf = cpf.replace(/\D/g, '');
    if (cleanCpf) {
      const duplicate = existingClients.find(
        (c) =>
          c.id !== clientToEdit?.id &&
          c.cpf &&
          c.cpf.replace(/\D/g, '') === cleanCpf
      );

      if (duplicate) {
        setFormError(`Já existe um cliente cadastrado com este CPF (${duplicate.name}).`);
        setActiveTab('pessoal');
        return;
      }
    }

    // Enviar dados consolidados
    try {
      onSaveClient({
        name: name.trim(),
        cpf: cpf.trim(),
        rg: rg.trim(),
        birth_date: birthDate,
        gender,
        marital_status: maritalStatus,
        profession: profession.trim(),
        monthly_income: Number(monthlyIncome) || 0,
        mother_name: motherName.trim(),
        father_name: fatherName.trim(),
        phone: phone.trim(),
        whatsapp: whatsapp.trim() || phone.trim(),
        email: email.trim(),
        cep: cep.trim(),
        street: street.trim(),
        number: number.trim(),
        complement: complement.trim(),
        neighborhood: neighborhood.trim(),
        city: city.trim(),
        state,
        status,
        observations: observations.trim(),
        personal_reference_text: personalReference.trim(),
        commercial_reference: commercialReference.trim(),
        bank: bank.trim(),
        agency: agency.trim(),
        account: account.trim(),
        pix_key: pixKey.trim() || phone.trim() || cpf.trim(),
        credit_limit: Number(creditLimit) || 10000,
        internal_score: Number(internalScore) || 750,
        risk_class: riskClass,
        references: clientToEdit?.references || [],
        documents: clientToEdit?.documents || [],
      });

      onClose();
    } catch (err: any) {
      setFormError('Não foi possível salvar o cliente. Verifique as informações e tente novamente.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-[#111622] border border-slate-800 rounded-3xl w-full max-w-3xl shadow-2xl overflow-hidden my-auto animate-in zoom-in-95 duration-200 flex flex-col max-h-[92vh]">
        {/* Header do Modal */}
        <div className="bg-slate-950/80 p-5 sm:p-6 border-b border-slate-800/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#00D26A]/10 border border-[#00D26A]/20 flex items-center justify-center text-[#00D26A] shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white">
                {clientToEdit ? 'Editar Cadastro do Cliente' : 'Cadastrar Novo Cliente'}
              </h2>
              <p className="text-xs text-slate-400">
                Preencha os dados cadastrais, informações de contato e endereço.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-900 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Abas de Navegação */}
        <div className="flex border-b border-slate-800 bg-slate-950/40 px-4 sm:px-6 gap-2 overflow-x-auto scrollbar-none shrink-0">
          {[
            { id: 'pessoal', label: '1. Dados Pessoais', icon: User },
            { id: 'contato', label: '2. Contato', icon: Phone },
            { id: 'endereco', label: '3. Endereço', icon: MapPin },
            { id: 'informacoes', label: '4. Informações Adicionais', icon: FileText },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`py-3.5 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
                  isActive
                    ? 'border-[#00D26A] text-[#00D26A]'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Conteúdo do Formulário com Scroll */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1">
            {formError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-2xl flex items-center gap-2.5 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* ABA 1: DADOS PESSOAIS */}
            {activeTab === 'pessoal' && (
              <div className="space-y-4 animate-in fade-in duration-150">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">
                      Nome Completo <span className="text-[#00D26A]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: João da Silva Souza"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">
                      CPF <span className="text-slate-500 font-normal text-[11px]">(Opcional)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="000.000.000-00"
                      value={cpf}
                      onChange={(e) => handleCpfChange(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white font-mono placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">RG</label>
                    <input
                      type="text"
                      placeholder="Ex: 12.345.678-9"
                      value={rg}
                      onChange={(e) => setRg(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Data de Nascimento</label>
                    <input
                      type="date"
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Sexo</label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none transition-all"
                    >
                      <option value="Masculino">Masculino</option>
                      <option value="Feminino">Feminino</option>
                      <option value="Outro">Outro</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Estado Civil</label>
                    <select
                      value={maritalStatus}
                      onChange={(e) => setMaritalStatus(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none transition-all"
                    >
                      <option value="Solteiro(a)">Solteiro(a)</option>
                      <option value="Casado(a)">Casado(a)</option>
                      <option value="União Estável">União Estável</option>
                      <option value="Divorciado(a)">Divorciado(a)</option>
                      <option value="Viúvo(a)">Viúvo(a)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Profissão / Ocupação</label>
                    <input
                      type="text"
                      placeholder="Ex: Comerciante, Autônomo"
                      value={profession}
                      onChange={(e) => setProfession(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Renda Mensal (R$)</label>
                    <input
                      type="number"
                      step="100"
                      value={monthlyIncome}
                      onChange={(e) => setMonthlyIncome(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white font-mono focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Nome da Mãe</label>
                    <input
                      type="text"
                      placeholder="Nome da mãe completo"
                      value={motherName}
                      onChange={(e) => setMotherName(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Nome do Pai</label>
                    <input
                      type="text"
                      placeholder="Nome do pai completo"
                      value={fatherName}
                      onChange={(e) => setFatherName(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ABA 2: CONTATO */}
            {activeTab === 'contato' && (
              <div className="space-y-4 animate-in fade-in duration-150">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">
                      Telefone Principal <span className="text-[#00D26A]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="(11) 99999-9999"
                      value={phone}
                      onChange={(e) => handlePhoneChange(e.target.value, setPhone)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white font-mono placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">WhatsApp</label>
                    <input
                      type="text"
                      placeholder="(11) 99999-9999"
                      value={whatsapp}
                      onChange={(e) => handlePhoneChange(e.target.value, setWhatsapp)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white font-mono placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">E-mail</label>
                    <input
                      type="email"
                      placeholder="cliente@exemplo.com.br"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ABA 3: ENDEREÇO */}
            {activeTab === 'endereco' && (
              <div className="space-y-4 animate-in fade-in duration-150">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5 flex items-center justify-between">
                      <span>CEP</span>
                      {isLoadingCep && <span className="text-[10px] text-[#00D26A]">Consultando...</span>}
                    </label>
                    <input
                      type="text"
                      placeholder="00000-000"
                      value={cep}
                      onChange={(e) => setCep(e.target.value)}
                      onBlur={handleCepBlur}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white font-mono placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Rua / Logradouro</label>
                    <input
                      type="text"
                      placeholder="Ex: Av. Paulista"
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Número</label>
                    <input
                      type="text"
                      placeholder="Ex: 1000"
                      value={number}
                      onChange={(e) => setNumber(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Complemento</label>
                    <input
                      type="text"
                      placeholder="Apto 42, Bloco B"
                      value={complement}
                      onChange={(e) => setComplement(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Bairro</label>
                    <input
                      type="text"
                      placeholder="Bairro"
                      value={neighborhood}
                      onChange={(e) => setNeighborhood(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Cidade</label>
                    <input
                      type="text"
                      placeholder="Cidade"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Estado / UF</label>
                    <input
                      type="text"
                      maxLength={2}
                      placeholder="UF"
                      value={state}
                      onChange={(e) => setState(e.target.value.toUpperCase())}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white uppercase placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ABA 4: INFORMAÇÕES ADICIONAIS & REFERÊNCIAS */}
            {activeTab === 'informacoes' && (
              <div className="space-y-4 animate-in fade-in duration-150">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Status Cadastral</label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as ClientStatus)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none transition-all"
                    >
                      <option value="ATIVO">Ativo</option>
                      <option value="INATIVO">Inativo</option>
                      <option value="BLOQUEADO">Bloqueado</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Classe de Risco</label>
                    <select
                      value={riskClass}
                      onChange={(e) => setRiskClass(e.target.value as RiskClass)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none transition-all"
                    >
                      <option value="BAIXO_RISCO">🟢 Baixo Risco (Score 750+)</option>
                      <option value="MEDIO_RISCO">🟡 Médio Risco (Score 500-749)</option>
                      <option value="ALTO_RISCO">🔴 Alto Risco (Score &lt; 500)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Limite de Crédito Pré-Aprovado (R$)</label>
                    <input
                      type="number"
                      step="500"
                      value={creditLimit}
                      onChange={(e) => setCreditLimit(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white font-mono focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Chave PIX do Cliente</label>
                    <input
                      type="text"
                      placeholder="CPF, Telefone, E-mail ou Aleatória"
                      value={pixKey}
                      onChange={(e) => setPixKey(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Referência Pessoal (Nome e Contato)</label>
                    <input
                      type="text"
                      placeholder="Ex: Maria Souza (Irmã) - (11) 98888-7777"
                      value={personalReference}
                      onChange={(e) => setPersonalReference(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Referência Comercial / Local de Trabalho</label>
                    <input
                      type="text"
                      placeholder="Ex: Mercado Central - Gerente Carlos (11) 3333-2222"
                      value={commercialReference}
                      onChange={(e) => setCommercialReference(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-slate-300 block mb-1.5">Observações Internas</label>
                    <textarea
                      rows={3}
                      placeholder="Anotações gerais sobre o cliente, perfil de pagamento, garantias..."
                      value={observations}
                      onChange={(e) => setObservations(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#00D26A] rounded-xl p-3 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-all resize-none"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer com Ações */}
          <div className="bg-slate-950/80 p-4 sm:p-5 border-t border-slate-800 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              {activeTab !== 'pessoal' && (
                <button
                  type="button"
                  onClick={() => {
                    if (activeTab === 'informacoes') setActiveTab('endereco');
                    else if (activeTab === 'endereco') setActiveTab('contato');
                    else if (activeTab === 'contato') setActiveTab('pessoal');
                  }}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl text-xs font-bold transition-all"
                >
                  Voltar
                </button>
              )}

              {activeTab !== 'informacoes' && (
                <button
                  type="button"
                  onClick={() => {
                    if (activeTab === 'pessoal') setActiveTab('contato');
                    else if (activeTab === 'contato') setActiveTab('endereco');
                    else if (activeTab === 'endereco') setActiveTab('informacoes');
                  }}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition-all"
                >
                  Avançar
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl text-xs font-bold transition-all"
              >
                Cancelar
              </button>

              <button
                type="submit"
                className="px-5 py-2.5 bg-[#00D26A] hover:bg-[#00B85C] text-slate-950 font-black rounded-xl text-xs sm:text-sm transition-all flex items-center gap-2 shadow-lg shadow-[#00D26A]/20"
              >
                <Save className="w-4 h-4 stroke-[2.5]" />
                <span>Salvar Cliente</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
