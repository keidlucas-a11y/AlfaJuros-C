import React, { useState, useEffect } from 'react';
import {
  Settings,
  Shield,
  Key,
  Database,
  Building2,
  Save,
  FileCode,
  CheckCircle2,
  Copy,
  Trash2,
  AlertTriangle,
  Lock,
  Eye,
  EyeOff,
  RefreshCw,
  MessageSquare,
  Code2,
  QrCode,
  Send,
} from 'lucide-react';
import { OverdueSettings, CompanySettings, AuditLog, WhatsAppMessageTemplates, RoleType } from '../types/fortecred';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { DEFAULT_WHATSAPP_TEMPLATES, formatWhatsAppMessage, openWhatsAppWeb } from '../lib/fortecredWhatsapp';
import { FortecredNotificationSettingsView } from './FortecredNotificationSettingsView';

interface Props {
  settings: OverdueSettings;
  company: CompanySettings;
  auditLogs: AuditLog[];
  userId?: string;
  userEmail?: string;
  role?: RoleType;
  onSaveSettings: (newSettings: OverdueSettings) => Promise<void> | void;
  onSaveCompany: (newCompany: CompanySettings) => Promise<void> | void;
  onResetData: () => Promise<{ success: boolean; error?: string }> | void;
}

export const FortecredSettingsView: React.FC<Props> = ({
  settings,
  company,
  auditLogs,
  userId,
  userEmail,
  role = 'OPERADOR',
  onSaveSettings,
  onSaveCompany,
  onResetData,
}) => {
  const [activeTab, setActiveTab] = useState<'notifications' | 'overdue' | 'company' | 'whatsapp' | 'reset'>('notifications');

  // Local states for settings
  const [dailyFine, setDailyFine] = useState<number | string>(
    settings.daily_fine ?? settings.daily_fine_amount ?? 10.0
  );
  const [monthlyInterest, setMonthlyInterest] = useState<number | string>(
    settings.monthly_interest ?? settings.monthly_interest_rate ?? 35.0
  );
  const [gracePeriodDays, setGracePeriodDays] = useState<number | string>(settings.grace_period_days ?? 0);
  const [applyDailyFine, setApplyDailyFine] = useState(settings.apply_daily_fine ?? true);
  const [applyMonthlyInterest, setApplyMonthlyInterest] = useState(settings.apply_monthly_interest ?? true);

  // Sync state if settings prop changes
  useEffect(() => {
    if (settings) {
      setDailyFine(settings.daily_fine ?? settings.daily_fine_amount ?? 10.0);
      setMonthlyInterest(settings.monthly_interest ?? settings.monthly_interest_rate ?? 35.0);
      setGracePeriodDays(settings.grace_period_days ?? 0);
      setApplyDailyFine(settings.apply_daily_fine ?? true);
      setApplyMonthlyInterest(settings.apply_monthly_interest ?? true);
    }
  }, [settings]);

  // Local states for company
  const [companyName, setCompanyName] = useState(company.company_name);
  const [cnpj, setCnpj] = useState(company.cnpj);
  const [phone, setPhone] = useState(company.phone);
  const [address, setAddress] = useState(company.address);

  // Local states for WhatsApp & PIX
  const savedTemplates = company.whatsapp_templates || {};
  const [pixKey, setPixKey] = useState(company.pix_key || savedTemplates.pix_key || DEFAULT_WHATSAPP_TEMPLATES.pix_key);
  const [dueReminderTemplate, setDueReminderTemplate] = useState(
    savedTemplates.due_reminder_template || DEFAULT_WHATSAPP_TEMPLATES.due_reminder_template
  );
  const [overdueFriendlyTemplate, setOverdueFriendlyTemplate] = useState(
    savedTemplates.overdue_friendly_template || DEFAULT_WHATSAPP_TEMPLATES.overdue_friendly_template
  );
  const [overdueNoticeTemplate, setOverdueNoticeTemplate] = useState(
    savedTemplates.overdue_notice_template || DEFAULT_WHATSAPP_TEMPLATES.overdue_notice_template
  );
  const [receiptTemplate, setReceiptTemplate] = useState(
    savedTemplates.receipt_template || DEFAULT_WHATSAPP_TEMPLATES.receipt_template
  );

  // Sync company fields whenever company prop updates (e.g. account switch or cloud reload)
  useEffect(() => {
    const nextTemplates = company.whatsapp_templates || {};
    setCompanyName(company.company_name);
    setCnpj(company.cnpj);
    setPhone(company.phone);
    setAddress(company.address);
    setPixKey(company.pix_key || nextTemplates.pix_key || DEFAULT_WHATSAPP_TEMPLATES.pix_key);
    setDueReminderTemplate(nextTemplates.due_reminder_template || DEFAULT_WHATSAPP_TEMPLATES.due_reminder_template);
    setOverdueFriendlyTemplate(nextTemplates.overdue_friendly_template || DEFAULT_WHATSAPP_TEMPLATES.overdue_friendly_template);
    setOverdueNoticeTemplate(nextTemplates.overdue_notice_template || DEFAULT_WHATSAPP_TEMPLATES.overdue_notice_template);
    setReceiptTemplate(nextTemplates.receipt_template || DEFAULT_WHATSAPP_TEMPLATES.receipt_template);
  }, [company]);

  const [testPhone, setTestPhone] = useState('');

  // State for Reset Data Confirmation Modal
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccessMessage, setResetSuccessMessage] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  const handleSaveOverdueSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const numDailyFine = dailyFine === '' ? 0 : Number(dailyFine);
    const numMonthlyInterest = monthlyInterest === '' ? 0 : Number(monthlyInterest);
    const numGracePeriod = gracePeriodDays === '' ? 0 : Number(gracePeriodDays);

    await onSaveSettings({
      daily_fine: numDailyFine,
      daily_fine_amount: numDailyFine,
      monthly_interest: numMonthlyInterest,
      monthly_interest_rate: numMonthlyInterest,
      grace_period_days: numGracePeriod,
      apply_daily_fine: applyDailyFine,
      apply_monthly_interest: applyMonthlyInterest,
      days_per_month: 30,
      interest_calculation_base: 'ORIGINAL',
    });
    alert('Regras globais de cobrança por atraso atualizadas com sucesso!');
  };

  const handleSaveCompanySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveCompany({
      ...company,
      company_name: companyName.trim(),
      cnpj: cnpj.trim(),
      phone: phone.trim(),
      address: address.trim(),
      pix_key: pixKey.trim(),
      whatsapp_templates: {
        pix_key: pixKey.trim(),
        due_reminder_template: dueReminderTemplate,
        overdue_friendly_template: overdueFriendlyTemplate,
        overdue_notice_template: overdueNoticeTemplate,
        receipt_template: receiptTemplate,
      },
    });
    alert('Dados da empresa e modelos de WhatsApp salvos com sucesso!');
  };

  const handleSaveWhatsAppTemplates = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveCompany({
      ...company,
      pix_key: pixKey.trim(),
      whatsapp_templates: {
        pix_key: pixKey.trim(),
        due_reminder_template: dueReminderTemplate,
        overdue_friendly_template: overdueFriendlyTemplate,
        overdue_notice_template: overdueNoticeTemplate,
        receipt_template: receiptTemplate,
      },
    });
    alert('Modelos de mensagem WhatsApp e Chave PIX atualizados!');
  };

  const handleTestWhatsAppSend = () => {
    if (!testPhone.trim()) {
      alert('Informe um número de telefone com DDD para testar o envio.');
      return;
    }
    const sampleText = formatWhatsAppMessage(overdueFriendlyTemplate, {
      clientName: 'João da Silva (Exemplo)',
      contractNumber: 'CTR-2026-001',
      installmentNumber: 1,
      dueDate: '10/08/2026',
      installmentAmount: 500,
      totalDue: 535,
      daysOverdue: 5,
      dailyFine: 10,
      monthlyInterest: 25,
      pixKey: pixKey,
      companyName: companyName || 'AlfaJuros',
    });
    openWhatsAppWeb(testPhone, sampleText);
  };

  const handleExecuteReset = async () => {
    setResetError('');
    setResetSuccessMessage('');
    setIsResetting(true);

    try {
      const result = await Promise.resolve(onResetData());
      if (result && typeof result === 'object' && result.success === false) {
        throw new Error(result.error || 'Falha ao zerar dados do sistema.');
      }
      setIsResetting(false);
      setResetSuccessMessage('Todos os dados foram zerados com sucesso.');
      setTimeout(() => {
        setIsResetConfirmOpen(false);
        setResetSuccessMessage('');
      }, 1500);
    } catch (err: any) {
      console.error('[ERRO ETAPA ZERAR DADOS]:', err);
      setIsResetting(false);
      setResetError(err?.message || 'Ocorreu um erro ao tentar zerar os dados. Verifique o console.');
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-6 animate-in fade-in duration-200">
      <div className="border-b border-slate-800 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <Settings className="w-5 h-5 text-cyan-400" /> Configurações do Sistema & Regras de Negócio
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Ajuste as regras de juros diários por atraso, dados da empresa para os contratos e modelos de mensagens.
            </p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-800 gap-2 overflow-x-auto scrollbar-none pb-2">
        <button
          onClick={() => setActiveTab('notifications')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
            activeTab === 'notifications' ? 'bg-cyan-500 text-slate-950 font-extrabold shadow-lg shadow-cyan-500/20' : 'bg-slate-950 text-slate-400'
          }`}
        >
          <span>🔔 Central de Notificações</span>
        </button>

        <button
          onClick={() => setActiveTab('overdue')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'overdue' ? 'bg-cyan-500 text-slate-950 font-extrabold' : 'bg-slate-950 text-slate-400'
          }`}
        >
          Regras de Atraso & Juros
        </button>

        <button
          onClick={() => setActiveTab('company')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'company' ? 'bg-cyan-500 text-slate-950 font-extrabold' : 'bg-slate-950 text-slate-400'
          }`}
        >
          Dados da Empresa (Contratos)
        </button>

        <button
          onClick={() => setActiveTab('whatsapp')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
            activeTab === 'whatsapp' ? 'bg-emerald-500 text-slate-950 font-extrabold shadow-lg shadow-emerald-500/20' : 'bg-slate-950 text-slate-400'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Modelos WhatsApp & PIX</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setResetError('');
            setResetSuccessMessage('');
            setIsResetConfirmOpen(true);
          }}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
            activeTab === 'reset' ? 'bg-rose-500 text-white font-extrabold shadow-lg shadow-rose-500/20' : 'bg-rose-950/30 text-rose-400 border border-rose-900/40 hover:bg-rose-950/60'
          }`}
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Zerar Dados do App</span>
        </button>
      </div>

      {/* Aba Central de Notificações */}
      {activeTab === 'notifications' && (
        <FortecredNotificationSettingsView userId={userId || ''} />
      )}

      {/* Aba Regras de Atraso (Seção 28) */}
      {activeTab === 'overdue' && (
        <form onSubmit={handleSaveOverdueSettings} className="space-y-4 max-w-xl text-xs">
          <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-3">
            <h3 className="font-bold text-cyan-400 uppercase text-[11px]">Parâmetros de Cobrança por Atraso</h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 font-bold mb-1">Multa Diária por Atraso (R$/dia)</label>
                <input
                  type="number"
                  step="1"
                  value={dailyFine}
                  onChange={(e) => setDailyFine(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-white font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Juros Mensais de Mora (%)</label>
                <input
                  type="number"
                  step="1"
                  value={monthlyInterest}
                  onChange={(e) => setMonthlyInterest(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-white font-mono font-bold"
                />
              </div>
            </div>

            <div className="flex items-center gap-4 pt-2">
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyDailyFine}
                  onChange={(e) => setApplyDailyFine(e.target.checked)}
                  className="rounded border-slate-800 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
                />
                <span>Ativar Multa Diária</span>
              </label>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyMonthlyInterest}
                  onChange={(e) => setApplyMonthlyInterest(e.target.checked)}
                  className="rounded border-slate-800 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
                />
                <span>Ativar Juros Mensais</span>
              </label>
            </div>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 text-black font-extrabold rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-cyan-500/20"
          >
            <Save className="w-4 h-4" /> Salvar Regras de Atraso
          </button>
        </form>
      )}

      {/* Aba Empresa */}
      {activeTab === 'company' && (
        <form onSubmit={handleSaveCompanySettings} className="space-y-4 max-w-xl text-xs">
          <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-3">
            <h3 className="font-bold text-cyan-400 uppercase text-[11px]">Informações da Instituição Mutuante</h3>

            <div>
              <label className="block text-slate-300 font-bold mb-1">Razão Social / Nome da Empresa</label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-white font-bold"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 font-bold mb-1">CNPJ</label>
                <input
                  type="text"
                  value={cnpj}
                  onChange={(e) => setCnpj(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Telefone Suporte</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">Endereço Completo da Sede</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 text-black font-extrabold rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-cyan-500/20"
          >
            <Save className="w-4 h-4" /> Salvar Dados da Empresa
          </button>
        </form>
      )}

      {/* Aba Modelos de WhatsApp & PIX */}
      {activeTab === 'whatsapp' && (
        <form onSubmit={handleSaveWhatsAppTemplates} className="space-y-6 text-xs">
          <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="font-extrabold text-white text-sm">Chave PIX Oficial de Recebimento</h3>
                  <p className="text-[11px] text-slate-400">
                    Sua chave PIX será inserida automaticamente na tag <strong>{'{CHAVE_PIX}'}</strong> em todas as mensagens.
                  </p>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">Chave PIX da Empresa *</label>
              <input
                type="text"
                required
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                placeholder="Ex: CNPJ, E-mail, Telefone ou Chave Aleatória"
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white font-mono font-bold focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Seção Legenda das Variáveis */}
          <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-2">
            <h4 className="font-extrabold text-cyan-400 text-xs flex items-center gap-1.5">
              <Code2 className="w-4 h-4" /> Variáveis Dinâmicas Disponíveis nos Modelos:
            </h4>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px]">
              <div className="bg-slate-900 p-2 rounded-xl border border-slate-800">
                <span className="font-mono font-bold text-cyan-300">{'{NOME_CLIENTE}'}</span>
                <p className="text-[10px] text-slate-400">Nome completo do cliente</p>
              </div>
              <div className="bg-slate-900 p-2 rounded-xl border border-slate-800">
                <span className="font-mono font-bold text-cyan-300">{'{VALOR_PARCELA}'}</span>
                <p className="text-[10px] text-slate-400">Valor original da parcela</p>
              </div>
              <div className="bg-slate-900 p-2 rounded-xl border border-slate-800">
                <span className="font-mono font-bold text-emerald-300">{'{VALOR_TOTAL_ATUALIZADO}'}</span>
                <p className="text-[10px] text-slate-400">Valor total com juros/multa</p>
              </div>
              <div className="bg-slate-900 p-2 rounded-xl border border-slate-800">
                <span className="font-mono font-bold text-rose-300">{'{DIAS_ATRASO}'}</span>
                <p className="text-[10px] text-slate-400">Quantidade de dias vencido</p>
              </div>
              <div className="bg-slate-900 p-2 rounded-xl border border-slate-800">
                <span className="font-mono font-bold text-slate-300">{'{CHAVE_PIX}'}</span>
                <p className="text-[10px] text-slate-400">Sua chave PIX configurada</p>
              </div>
              <div className="bg-slate-900 p-2 rounded-xl border border-slate-800">
                <span className="font-mono font-bold text-slate-300">{'{DATA_VENCIMENTO}'}</span>
                <p className="text-[10px] text-slate-400">Data de vencimento da parcela</p>
              </div>
              <div className="bg-slate-900 p-2 rounded-xl border border-slate-800">
                <span className="font-mono font-bold text-slate-300">{'{NUMERO_CONTRATO}'}</span>
                <p className="text-[10px] text-slate-400">Código do contrato</p>
              </div>
              <div className="bg-slate-900 p-2 rounded-xl border border-slate-800">
                <span className="font-mono font-bold text-slate-300">{'{NUMERO_PARCELA}'}</span>
                <p className="text-[10px] text-slate-400">Número da parcela (ex: 1)</p>
              </div>
            </div>
          </div>

          {/* Modelos de Mensagens */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Modelo 1: Lembrete Preventivo */}
            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-2">
              <label className="block font-extrabold text-cyan-400 text-xs">
                📌 Modelo 1: Lembrete de Vencimento (Dia ou Prévia)
              </label>
              <textarea
                value={dueReminderTemplate}
                onChange={(e) => setDueReminderTemplate(e.target.value)}
                rows={7}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-white font-mono text-[11px] focus:outline-none focus:border-emerald-500 resize-none leading-relaxed"
              />
            </div>

            {/* Modelo 2: Cobrança Amigável */}
            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-2">
              <label className="block font-extrabold text-amber-400 text-xs">
                💬 Modelo 2: Cobrança Amigável (Atraso 1 a 15 Dias)
              </label>
              <textarea
                value={overdueFriendlyTemplate}
                onChange={(e) => setOverdueFriendlyTemplate(e.target.value)}
                rows={7}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-white font-mono text-[11px] focus:outline-none focus:border-emerald-500 resize-none leading-relaxed"
              />
            </div>

            {/* Modelo 3: Notificação Notificatória */}
            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-2">
              <label className="block font-extrabold text-rose-400 text-xs">
                🚨 Modelo 3: Notificação Extrajudicial / Cobrança Forte (+15 Dias)
              </label>
              <textarea
                value={overdueNoticeTemplate}
                onChange={(e) => setOverdueNoticeTemplate(e.target.value)}
                rows={7}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-white font-mono text-[11px] focus:outline-none focus:border-emerald-500 resize-none leading-relaxed"
              />
            </div>

            {/* Modelo 4: Recibo de Pagamento */}
            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-2">
              <label className="block font-extrabold text-emerald-400 text-xs">
                📄 Modelo 4: Recibo / Confirmação de Pagamento Recebido
              </label>
              <textarea
                value={receiptTemplate}
                onChange={(e) => setReceiptTemplate(e.target.value)}
                rows={7}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-white font-mono text-[11px] focus:outline-none focus:border-emerald-500 resize-none leading-relaxed"
              />
            </div>
          </div>

          {/* Teste Rápido de Envio */}
          <div className="bg-slate-950 p-4 rounded-2xl border border-emerald-500/30 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Send className="w-4 h-4 text-emerald-400 shrink-0" />
              <div>
                <p className="font-extrabold text-white text-xs">Testar Disparo no seu WhatsApp</p>
                <p className="text-[11px] text-slate-400">Digite seu celular com DDD para receber uma mensagem de teste real.</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="(00) 90000-0000"
                className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-white font-mono text-xs w-40"
              />
              <button
                type="button"
                onClick={handleTestWhatsAppSend}
                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center gap-1 shrink-0"
              >
                Testar Envio
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="px-6 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 text-white font-extrabold rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-emerald-600/20"
          >
            <Save className="w-4 h-4" /> Salvar Todos os Modelos de WhatsApp & Chave PIX
          </button>
        </form>
      )}



      {/* Aba Zerar Dados do Aplicativo */}
      {activeTab === 'reset' && (
        <div className="space-y-4 max-w-xl text-xs">
          <div className="bg-slate-950 p-5 rounded-2xl border border-rose-500/30 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center shrink-0 text-rose-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-rose-400 text-sm">Zona de Perigo - Zerar Sistema</h3>
                <p className="text-slate-300 text-xs mt-1 leading-relaxed">
                  Esta opção apaga permanentemente todos os dados armazenados no aplicativo:
                </p>
                <ul className="list-disc list-inside text-slate-400 text-xs mt-2 space-y-1">
                  <li>Todos os Clientes Cadastrados</li>
                  <li>Todos os Empréstimos e Contratos Ativos/Quitados</li>
                  <li>Todas as Parcelas e Histórico de Pagamentos</li>
                  <li>Todas as Entradas e Saídas do Caixa</li>
                  <li>Históricos de Cobranças e Notificações</li>
                </ul>
                <p className="text-rose-300 font-bold text-xs mt-3 bg-rose-950/40 border border-rose-900/50 p-2.5 rounded-xl">
                  ⚠️ Esta ação é irreversível e apagará todos os dados operacionais criados no aplicativo.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setResetError('');
                setResetSuccessMessage('');
                setIsResetConfirmOpen(true);
              }}
              className="w-full py-3 bg-gradient-to-r from-rose-600 to-red-700 hover:from-rose-500 hover:to-red-600 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-rose-600/20 transition-all"
            >
              <Trash2 className="w-4 h-4" />
              <span>Zerar Dados do App</span>
            </button>
          </div>
        </div>
      )}

      {/* Modal de Confirmação para Zerar Dados */}
      {isResetConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-rose-500/40 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="bg-slate-950 p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white">Zerar Dados do App</h3>
                  <p className="text-[11px] text-rose-400">Ação irreversível de exclusão</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isResetting}
                onClick={() => {
                  if (!isResetting) setIsResetConfirmOpen(false);
                }}
                className="text-slate-400 hover:text-white p-1 rounded-lg bg-slate-900 border border-slate-800 disabled:opacity-50"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="bg-rose-950/30 border border-rose-900/50 p-4 rounded-2xl text-rose-300 space-y-2">
                <p className="font-extrabold text-sm text-rose-400">
                  Tem certeza que deseja zerar todos os dados? Essa ação não poderá ser desfeita.
                </p>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Todos os dados criados no aplicativo serão apagados permanentemente:
                </p>
                <ul className="list-disc list-inside text-[11px] text-slate-400 space-y-1 pl-1">
                  <li>Clientes cadastrados</li>
                  <li>Empréstimos e contratos</li>
                  <li>Parcelas e histórico de pagamentos</li>
                  <li>Movimentações e transações de caixa</li>
                  <li>Histórico de cobranças e notificações</li>
                </ul>
              </div>

              {resetError && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs font-semibold">
                  {resetError}
                </div>
              )}

              {resetSuccessMessage && (
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{resetSuccessMessage}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  disabled={isResetting}
                  onClick={() => setIsResetConfirmOpen(false)}
                  className="px-4 py-2 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 font-bold rounded-xl text-xs transition-all disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isResetting || !!resetSuccessMessage}
                  onClick={handleExecuteReset}
                  className="px-5 py-2 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 text-white font-extrabold rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-rose-600/20 transition-all disabled:opacity-50"
                >
                  {isResetting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  <span>{isResetting ? 'Zerando dados...' : 'Zerar Dados'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
