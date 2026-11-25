import React, { useState, useMemo, useEffect } from 'react';
import {
  Send,
  MessageSquare,
  Search,
  Plus,
  Edit3,
  Copy,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Calendar,
  DollarSign,
  TrendingUp,
  Sliders,
  QrCode,
  Layers,
  History,
  Settings as SettingsIcon,
  Phone,
  User,
  ShieldCheck,
  Check,
  X,
  FileText,
  HelpCircle,
  ExternalLink,
  RefreshCw,
  Eye,
  Zap,
  Play,
  Pause,
  Download,
  Filter,
  Flame,
  ArrowRight,
  Info,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';
import { Loan, Installment, OverdueSettings, CollectionLog, CompanySettings } from '../types/fortecred';
import {
  CollectionTemplate,
  CollectionCategory,
  CollectionAutomationSettings,
  CollectionAutomationRule,
  DynamicVariableDefinition,
  PixConfiguration,
} from '../types/fortecredCollections';
import {
  DYNAMIC_VARIABLES,
  DEFAULT_COLLECTION_TEMPLATES,
  DEFAULT_AUTOMATION_SETTINGS,
  buildVariableContext,
  replaceDynamicVariables,
  validateTemplateMessage,
  loadStoredTemplates,
  saveStoredTemplates,
  loadStoredAutomationSettings,
  saveStoredAutomationSettings,
  getCategoryBadgeLabel,
  getCategoryBadgeStyle,
  getTemplateTitle,
} from '../lib/fortecredCollectionEngine';
import {
  calculateInstallmentOverdue,
  formatCurrencyBRL,
  formatDateBR,
  safeNumber,
} from '../lib/fortecredCalculations';
import { generatePixCopyAndPaste, detectPixKeyType, validatePixKey } from '../lib/fortecredPix';
import { openWhatsAppWeb } from '../lib/fortecredWhatsapp';
import {
  fetchCollectionConfigFromCloud,
  syncCollectionTemplatesToCloud,
  syncCollectionAutomationToCloud,
  deleteCollectionTemplateFromCloud,
  generateCollisionSafeId,
} from '../lib/fortecredCloudSync';

interface Props {
  loans: Loan[];
  settings: OverdueSettings;
  company: CompanySettings;
  collectionLogs: CollectionLog[];
  userId?: string | null;
  userEmail?: string;
  onAddCollectionLog: (log: Omit<CollectionLog, 'id' | 'created_at'>) => void;
  onOpenOverdueBreakdown?: (inst: Installment, loan: Loan) => void;
  onOpenPaymentModal?: (inst: Installment, loan: Loan) => void;
  onOpenWhatsAppModal?: (data: any) => void;
  onSaveCompanySettings?: (updated: CompanySettings) => void;
  onNavigateToCollections?: () => void;
}

type TabType =
  | 'overview'
  | 'templates'
  | 'variables'
  | 'automation'
  | 'whatsapp'
  | 'pix'
  | 'history'
  | 'settings';

export const FortecredAutomationView: React.FC<Props> = ({
  loans,
  settings,
  company,
  collectionLogs,
  userId,
  userEmail,
  onAddCollectionLog,
  onOpenOverdueBreakdown,
  onOpenPaymentModal,
  onOpenWhatsAppModal,
  onSaveCompanySettings,
  onNavigateToCollections,
}) => {
  // Navegação Principal por Abas
  const [activeTab, setActiveTab] = useState<TabType>('overview');

  // Estado dos Modelos (Customizáveis e Persistidos estritamente por userId)
  const [templates, setTemplates] = useState<CollectionTemplate[]>(() =>
    loadStoredTemplates(userId)
  );

  // Estado das Configurações de Automação
  const [automationSettings, setAutomationSettings] = useState<CollectionAutomationSettings>(() =>
    loadStoredAutomationSettings(userId)
  );

  // Estado do PIX da Empresa
  const [pixKey, setPixKey] = useState<string>(
    company.pix_key || company.whatsapp_templates?.pix_key || 'financeiro@alfajuros.com.br'
  );
  const [pixMerchantName, setPixMerchantName] = useState<string>(
    company.company_name || 'AlfaJuros'
  );
  const [pixMerchantCity, setPixMerchantCity] = useState<string>(
    company.address?.split('-')[0]?.trim() || 'BRASILIA'
  );
  const [pixKeyType, setPixKeyType] = useState(detectPixKeyType(pixKey));

  // Modais e Estados de Edição
  const [editingTemplate, setEditingTemplate] = useState<CollectionTemplate | null>(null);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [isNewSendModalOpen, setIsNewSendModalOpen] = useState(false);
  const [selectedHistoryItem, setSelectedHistoryItem] = useState<CollectionLog | null>(null);
  const [resendConfirmItem, setResendConfirmItem] = useState<CollectionLog | null>(null);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Filtros de Modelos
  const [templateCategoryFilter, setTemplateCategoryFilter] = useState<string>('ALL');
  const [templateSearchQuery, setTemplateSearchQuery] = useState<string>('');

  // Filtros de Histórico
  const [historySearchQuery, setHistorySearchQuery] = useState<string>('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>('ALL');
  const [historyPeriodFilter, setHistoryPeriodFilter] = useState<'TODAY' | '7DAYS' | '30DAYS' | 'ALL'>('ALL');

  // Seletor de Cliente Real para Teste na Pré-Visualização
  const [testSelectedLoanId, setTestSelectedLoanId] = useState<string>('');
  const [testSelectedInstNumber, setTestSelectedInstNumber] = useState<number>(1);

  // Feedback de Cópia
  const [copiedVariableTag, setCopiedVariableTag] = useState<string | null>(null);
  const [copiedPixCode, setCopiedPixCode] = useState(false);

  // Recarrega modelos e automação quando a conta autenticada (userId) muda (cache escopado + Supabase)
  useEffect(() => {
    let cancelled = false;
    setTemplates(loadStoredTemplates(userId));
    setAutomationSettings(loadStoredAutomationSettings(userId));

    if (userId) {
      fetchCollectionConfigFromCloud(userId).then((cloudCfg) => {
        if (cancelled || !cloudCfg) return;
        if (cloudCfg.templates && cloudCfg.templates.length > 0) {
          setTemplates(cloudCfg.templates);
          saveStoredTemplates(cloudCfg.templates, userId);
        }
        if (cloudCfg.automationSettings) {
          setAutomationSettings((prev) => {
            const merged: CollectionAutomationSettings = {
              ...prev,
              ...cloudCfg.automationSettings,
              rules: Array.isArray(cloudCfg.automationSettings?.rules)
                ? cloudCfg.automationSettings!.rules!
                : prev.rules,
            };
            saveStoredAutomationSettings(merged, userId);
            return merged;
          });
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Sincronização LocalStorage escopada por userId quando templates ou automação mudam
  useEffect(() => {
    saveStoredTemplates(templates, userId);
  }, [templates, userId]);

  useEffect(() => {
    saveStoredAutomationSettings(automationSettings, userId);
  }, [automationSettings, userId]);

  const applyAutomationUpdate = (
    updater: (prev: CollectionAutomationSettings) => CollectionAutomationSettings
  ) => {
    setAutomationSettings((prev) => {
      const next = updater(prev);
      if (userId) {
        syncCollectionAutomationToCloud(next, userId);
      }
      return next;
    });
  };

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 3000);
  };

  // 1. EXTRAÇÃO E CÁLCULO DE TODAS AS PARCELAS REAIS DO SISTEMA
  interface FlatCollectionItem {
    inst: Installment;
    loan: Loan;
    calc: ReturnType<typeof calculateInstallmentOverdue>;
    dueDateKey: string;
    paidDateKey: string;
    isOverdue: boolean;
    isDueToday: boolean;
    isDueSoon: boolean;
  }

  const todayObj = new Date();
  const todayKey = `${todayObj.getFullYear()}-${String(todayObj.getMonth() + 1).padStart(2, '0')}-${String(todayObj.getDate()).padStart(2, '0')}`;

  const allCollectionItems: FlatCollectionItem[] = useMemo(() => {
    const list: FlatCollectionItem[] = [];
    loans.forEach((loan) => {
      if (loan.status === 'PERDA' || loan.status === 'REJEITADO' || loan.status === 'CANCELADO' || loan.status === 'RENEGOCIADO') return;
      loan.installments?.forEach((inst) => {
        if (inst.status === 'CANCELADA') return;
        const calc = calculateInstallmentOverdue(inst, settings, undefined, loan);
        const dueKey = (inst.due_date || '').slice(0, 10);
        const paidKey = (inst.paid_at || '').slice(0, 10);

        const isOverdue = inst.status !== 'PAGA' && calc.daysOverdue > 0;
        const isDueToday = inst.status !== 'PAGA' && dueKey === todayKey;
        const isDueSoon = inst.status !== 'PAGA' && !isOverdue && !isDueToday && dueKey > todayKey;

        list.push({
          inst,
          loan,
          calc,
          dueDateKey: dueKey,
          paidDateKey: paidKey,
          isOverdue,
          isDueToday,
          isDueSoon,
        });
      });
    });
    return list;
  }, [loans, settings, todayKey]);

  // Estatísticas Reais do Dashboard (Nenhum dado simulado)
  const sentTodayCount = useMemo(() => {
    return collectionLogs.filter((log) => {
      const logDate = log.created_at || '';
      return logDate.includes(formatDateBR(new Date().toISOString())) || logDate.startsWith(todayKey);
    }).length;
  }, [collectionLogs, todayKey]);

  const dueSoonItems = useMemo(() => {
    const next7Days = new Date();
    next7Days.setDate(todayObj.getDate() + 7);
    const next7DaysKey = `${next7Days.getFullYear()}-${String(next7Days.getMonth() + 1).padStart(2, '0')}-${String(next7Days.getDate()).padStart(2, '0')}`;

    return allCollectionItems.filter(
      (item) => item.inst.status !== 'PAGA' && item.dueDateKey > todayKey && item.dueDateKey <= next7DaysKey
    );
  }, [allCollectionItems, todayKey, todayObj]);

  const overdueItems = useMemo(() => {
    return allCollectionItems.filter((item) => item.isOverdue);
  }, [allCollectionItems]);

  const paidTodayItems = useMemo(() => {
    return allCollectionItems.filter(
      (item) => item.inst.status === 'PAGA' && (item.paidDateKey === todayKey || item.inst.paid_at?.includes(formatDateBR(new Date().toISOString())))
    );
  }, [allCollectionItems, todayKey]);

  const totalOverdueAmount = useMemo(() => {
    return overdueItems.reduce((acc, item) => acc + item.calc.totalDue, 0);
  }, [overdueItems]);

  // Cliente e Parcela selecionados para o simulador de variáveis
  const testSelection = useMemo(() => {
    if (!loans || loans.length === 0) return null;
    let selectedLoan = loans.find((l) => l.id === testSelectedLoanId);
    if (!selectedLoan) {
      selectedLoan = loans[0];
    }
    const inst = selectedLoan.installments?.find((i) => (i.number ?? i.installment_number) === testSelectedInstNumber) ||
      selectedLoan.installments?.[0];
    return { loan: selectedLoan, inst };
  }, [loans, testSelectedLoanId, testSelectedInstNumber]);

  // PIX Config Object
  const currentPixConfig: PixConfiguration = useMemo(() => ({
    key: pixKey,
    key_type: detectPixKeyType(pixKey),
    merchant_name: pixMerchantName,
    merchant_city: pixMerchantCity,
    default_message: 'PARC',
  }), [pixKey, pixMerchantName, pixMerchantCity]);

  // Manipulação de Variáveis e Envio
  const handleCopyVariable = (variableTag: string) => {
    navigator.clipboard.writeText(variableTag);
    setCopiedVariableTag(variableTag);
    showToast(`Tag ${variableTag} copiada!`);
    setTimeout(() => setCopiedVariableTag(null), 2000);
  };

  // Salvar PIX da Empresa
  const handleSavePixConfig = () => {
    if (!validatePixKey(pixKey, pixKeyType).isValid) {
      showToast('Chave PIX inválida para o tipo selecionado.', 'error');
      return;
    }
    const updatedCompany: CompanySettings = {
      ...company,
      pix_key: pixKey,
      company_name: pixMerchantName,
      address: pixMerchantCity ? `${pixMerchantCity} - Matriz` : company.address,
      whatsapp_templates: {
        ...(company.whatsapp_templates || {}),
        pix_key: pixKey,
      },
    };
    if (onSaveCompanySettings) {
      onSaveCompanySettings(updatedCompany);
    }
    showToast('Configurações do PIX salvas com sucesso!');
  };

  // Salvar Modelo (Novo ou Editado)
  const handleSaveTemplate = (tpl: CollectionTemplate) => {
    const validation = validateTemplateMessage(tpl.message);
    if (!validation.isValid) {
      showToast(`Atenção: Variáveis desconhecidas (${validation.unknownVariables.join(', ')}).`, 'error');
      return;
    }

    if (tpl.id && templates.some((t) => t.id === tpl.id)) {
      const updatedTpl = { ...tpl, updatedAt: new Date().toISOString() };
      setTemplates((prev) => {
        const next = prev.map((t) => (t.id === tpl.id ? updatedTpl : t));
        if (userId) syncCollectionTemplatesToCloud([updatedTpl], userId);
        return next;
      });
      showToast('Modelo atualizado com sucesso!');
    } else {
      const newTpl: CollectionTemplate = {
        ...tpl,
        id: generateCollisionSafeId('tpl'),
        isCustom: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setTemplates((prev) => {
        const next = [newTpl, ...prev];
        if (userId) syncCollectionTemplatesToCloud([newTpl], userId);
        return next;
      });
      showToast('Novo modelo criado com sucesso!');
    }
    setIsTemplateModalOpen(false);
    setEditingTemplate(null);
  };

  // Excluir Modelo
  const handleDeleteTemplate = (templateId: string) => {
    if (confirm('Tem certeza que deseja excluir este modelo de mensagem?')) {
      setTemplates((prev) => prev.filter((t) => t.id !== templateId));
      if (userId) {
        deleteCollectionTemplateFromCloud(templateId, userId);
      }
      showToast('Modelo excluído.');
    }
  };

  // Duplicar Modelo
  const handleDuplicateTemplate = (tpl: CollectionTemplate) => {
    const duplicated: CollectionTemplate = {
      ...tpl,
      id: generateCollisionSafeId('tpl'),
      title: `${tpl.title} (Cópia)`,
      isCustom: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setTemplates((prev) => [duplicated, ...prev]);
    if (userId) {
      syncCollectionTemplatesToCloud([duplicated], userId);
    }
    showToast('Modelo duplicado com sucesso!');
  };

  // Alternar Status do Modelo
  const handleToggleTemplateStatus = (templateId: string) => {
    setTemplates((prev) =>
      prev.map((t) => {
        if (t.id !== templateId) return t;
        const updated = { ...t, active: !t.active, is_active: !(t.is_active ?? t.active) };
        if (userId) syncCollectionTemplatesToCloud([updated], userId);
        return updated;
      })
    );
  };

  // Atualizar Regra de Automação
  const handleUpdateAutomationRule = (ruleId: string, updates: Partial<CollectionAutomationRule>) => {
    applyAutomationUpdate((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === ruleId ? { ...r, ...updates } : r)),
    }));
    showToast('Regra de automação atualizada.');
  };

  // Disparo Rápido para um Item
  const handleQuickSend = (item: FlatCollectionItem, template?: CollectionTemplate) => {
    const tplToUse = template || templates.find((t) => {
      if (item.isOverdue) return t.category === 'AFTER_DUE' || (t.category as any) === 'POST_DUE_LIGHT' || (t.category as any) === 'POST_DUE_CRITICAL';
      if (item.isDueToday) return t.category === 'DUE_TODAY';
      return t.category === 'BEFORE_DUE' || (t.category as any) === 'PRE_DUE';
    }) || templates[0];

    const ctx = buildVariableContext(
      item.inst,
      item.loan,
      settings,
      {
        ...company,
        pix_key: currentPixConfig.key || company.pix_key,
        company_name: currentPixConfig.merchant_name || company.company_name,
      }
    );

    const populatedMsg = replaceDynamicVariables(tplToUse.message, ctx);
    const clientPhone = item.loan.client_phone || '';
    const clientName = item.loan.client_name || 'Cliente';

    // Abrir WhatsApp Web
    openWhatsAppWeb(clientPhone, populatedMsg);

    const instNum = item.inst.number ?? item.inst.installment_number ?? 1;
    const tplTitle = getTemplateTitle(tplToUse);

    // Registrar no Histórico Real de Cobrança
    onAddCollectionLog({
      user_id: userId || undefined,
      client_id: item.loan.client_id || '',
      client_name: clientName,
      client_phone: clientPhone,
      contract_number: item.loan.contract_number,
      loan_id: item.loan.id,
      installment_id: item.inst.id,
      installment_number: instNum,
      template_id: tplToUse.id,
      template_name: tplTitle,
      message_template: tplTitle,
      message_sent: populatedMsg,
      notes: populatedMsg,
      status: 'ENVIADA',
      contact_type: 'WHATSAPP',
      channel: 'WHATSAPP',
      agent_email: userEmail || 'operador@alfajuros.com.br',
      total_due_at_send: item.calc.totalDue,
      days_overdue_at_send: item.calc.daysOverdue,
    });

    showToast(`Cobrança enviada para ${clientName}!`);
  };

  // Reenviar do Histórico
  const handleResendHistory = (log: CollectionLog) => {
    if (!log.client_phone) {
      showToast('Telefone do cliente não encontrado.', 'error');
      return;
    }
    const msgText = log.message_sent || log.notes || '';
    openWhatsAppWeb(log.client_phone, msgText);
    const tplLabel = `${log.template_name || log.message_template || 'Mensagem'} (Reenvio)`;
    onAddCollectionLog({
      user_id: userId || undefined,
      client_id: log.client_id || '',
      client_name: log.client_name,
      client_phone: log.client_phone,
      contract_number: log.contract_number,
      loan_id: log.loan_id,
      installment_id: log.installment_id,
      installment_number: log.installment_number,
      template_id: log.template_id,
      template_name: tplLabel,
      message_template: tplLabel,
      message_sent: msgText,
      notes: msgText,
      status: 'ENVIADA',
      contact_type: 'WHATSAPP',
      channel: 'WHATSAPP',
      agent_email: userEmail || 'operador@alfajuros.com.br',
    });
    setResendConfirmItem(null);
    showToast(`Reenvio efetuado para ${log.client_name}!`);
  };

  // Filtragem dos Modelos
  const filteredTemplates = useMemo(() => {
    return templates.filter((tpl) => {
      const cat = tpl.category;
      let matchCat = templateCategoryFilter === 'ALL';
      if (!matchCat) {
        if (templateCategoryFilter === 'BEFORE_DUE') {
          matchCat = cat === 'BEFORE_DUE' || (cat as any) === 'PRE_DUE';
        } else if (templateCategoryFilter === 'DUE_TODAY') {
          matchCat = cat === 'DUE_TODAY';
        } else if (templateCategoryFilter === 'AFTER_DUE') {
          matchCat = cat === 'AFTER_DUE' || (cat as any) === 'POST_DUE_LIGHT' || (cat as any) === 'POST_DUE_CRITICAL';
        } else if (templateCategoryFilter === 'ADVANCED') {
          matchCat = cat === 'ADVANCED' || (cat as any) === 'EXTRAJUDICIAL';
        } else if (templateCategoryFilter === 'PAYMENT') {
          matchCat = cat === 'PAYMENT' || (cat as any) === 'PAYMENT_CONFIRMATION';
        } else {
          matchCat = cat === templateCategoryFilter;
        }
      }

      const title = getTemplateTitle(tpl);
      const matchQuery =
        templateSearchQuery === '' ||
        title.toLowerCase().includes(templateSearchQuery.toLowerCase()) ||
        (tpl.description && tpl.description.toLowerCase().includes(templateSearchQuery.toLowerCase())) ||
        tpl.message.toLowerCase().includes(templateSearchQuery.toLowerCase());
      return matchCat && matchQuery;
    });
  }, [templates, templateCategoryFilter, templateSearchQuery]);

  // Filtragem do Histórico
  const filteredHistory = useMemo(() => {
    return collectionLogs.filter((log) => {
      const matchStatus = historyStatusFilter === 'ALL' || log.status === historyStatusFilter;
      const matchQuery =
        historySearchQuery === '' ||
        log.client_name?.toLowerCase().includes(historySearchQuery.toLowerCase()) ||
        log.client_phone?.includes(historySearchQuery) ||
        log.message_sent?.toLowerCase().includes(historySearchQuery.toLowerCase());

      let matchPeriod = true;
      if (historyPeriodFilter === 'TODAY') {
        matchPeriod = (log.created_at || '').includes(formatDateBR(new Date().toISOString())) || (log.created_at || '').startsWith(todayKey);
      } else if (historyPeriodFilter === '7DAYS') {
        // Simple period filter
        matchPeriod = true;
      }

      return matchStatus && matchQuery && matchPeriod;
    });
  }, [collectionLogs, historyStatusFilter, historySearchQuery, historyPeriodFilter, todayKey]);

  // Exportar Histórico para CSV
  const handleExportHistoryCSV = () => {
    if (filteredHistory.length === 0) {
      showToast('Nenhum registro para exportar.', 'error');
      return;
    }
    const headers = ['Data', 'Cliente', 'Telefone', 'Status', 'Canal', 'Mensagem'];
    const rows = filteredHistory.map((l) => [
      `"${l.created_at || ''}"`,
      `"${l.client_name || ''}"`,
      `"${l.client_phone || ''}"`,
      `"${l.status || ''}"`,
      `"${l.channel || 'WHATSAPP'}"`,
      `"${(l.message_sent || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `historico_cobrancas_${todayKey}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Histórico exportado com sucesso!');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 border text-sm font-bold animate-in fade-in slide-in-from-bottom-4 duration-300 ${
            toastMessage.type === 'error'
              ? 'bg-rose-950/90 text-rose-200 border-rose-500/50 shadow-rose-950/40'
              : 'bg-emerald-950/90 text-emerald-200 border-emerald-500/50 shadow-emerald-950/40'
          }`}
        >
          {toastMessage.type === 'error' ? (
            <AlertTriangle className="w-5 h-5 text-rose-400" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* 1. CABEÇALHO PRINCIPAL DA CENTRAL DE AUTOMAÇÃO */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-slate-950 border border-slate-800 rounded-3xl p-6 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1.5 shadow-sm shadow-emerald-500/20">
                <Zap className="w-3.5 h-3.5 text-emerald-400" /> Automação Inteligente & WhatsApp
              </span>
              <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
                PIX BACEN Oficial
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight flex items-center gap-3">
              <span>🤖 Automação & Mensagens WhatsApp</span>
            </h1>
            <p className="text-slate-400 text-sm mt-1 max-w-2xl">
              Configure réguas automáticas, modelos personalizados com variáveis dinâmicas, cobrança via WhatsApp e código PIX Copia e Cola.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onNavigateToCollections && (
              <button
                onClick={onNavigateToCollections}
                className="px-4 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 text-xs font-bold transition-all shadow-md flex items-center gap-2 cursor-pointer"
              >
                <Calendar className="w-4 h-4 text-cyan-400" />
                <span>Ver Calendário</span>
              </button>
            )}

            <button
              onClick={() => {
                setEditingTemplate({
                  id: '',
                  name: '',
                  title: '',
                  description: 'Modelo personalizado de cobrança',
                  category: 'AFTER_DUE',
                  message: 'Olá, {PRIMEIRO_NOME}! Notamos que a parcela nº {NUMERO_PARCELA} de {VALOR_PARCELA} venceu em {DATA_VENCIMENTO}. Segue PIX para pagamento: {PIX_COPIA_E_COLA}',
                  is_active: true,
                  active: true,
                  is_automatic: false,
                  channel: 'WHATSAPP',
                  isCustom: true,
                });
                setIsTemplateModalOpen(true);
              }}
              className="px-4 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-emerald-300 hover:text-white border border-emerald-500/30 text-xs font-bold transition-all shadow-md flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-emerald-400" />
              <span>Novo Modelo</span>
            </button>

            <button
              onClick={() => setActiveTab('automation')}
              className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold transition-all shadow-lg shadow-emerald-600/30 flex items-center gap-2 cursor-pointer active:scale-95"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Configurar Automação</span>
            </button>
          </div>
        </div>

        {/* SUB-MENU DE ABAS DA CENTRAL */}
        <div className="flex items-center gap-2 overflow-x-auto pt-6 border-t border-slate-800/80 mt-6 no-scrollbar">
          {[
            { id: 'overview', label: 'Visão Geral', icon: TrendingUp },
            { id: 'templates', label: `Modelos (${templates.length})`, icon: MessageSquare },
            { id: 'variables', label: 'Variáveis Dinâmicas', icon: Layers },
            { id: 'automation', label: 'Automação & Gatilhos', icon: Zap },
            { id: 'pix', label: 'Chave PIX & QR Code', icon: QrCode },
            { id: 'history', label: `Histórico (${collectionLogs.length})`, icon: History },
            { id: 'settings', label: 'Configurações', icon: SettingsIcon },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as TabType)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-emerald-500 text-slate-950 font-black shadow-lg shadow-emerald-500/20'
                    : 'bg-slate-950/60 hover:bg-slate-800/80 text-slate-400 hover:text-white border border-slate-800/80'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-slate-950' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. CONTEÚDO DINÂMICO CONFORME A ABA SELECIONADA */}

      {/* ABA 1: VISÃO GERAL & FILA DE COBRANÇAS */}
      {activeTab === 'overview' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* CARDS DE MÉTRICAS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl relative overflow-hidden group">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Enviadas Hoje</span>
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <Send className="w-5 h-5" />
                </div>
              </div>
              <p className="text-3xl font-black text-white font-mono mt-2">{sentTodayCount}</p>
              <p className="text-xs text-slate-400 mt-1">Disparos de cobrança WhatsApp</p>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl relative overflow-hidden group">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Próximas (7 dias)</span>
                <div className="w-10 h-10 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                  <Clock className="w-5 h-5" />
                </div>
              </div>
              <p className="text-3xl font-black text-cyan-400 font-mono mt-2">{dueSoonItems.length}</p>
              <p className="text-xs text-slate-400 mt-1">Lembretes preventivos</p>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl relative overflow-hidden group">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rose-400 uppercase tracking-wider">Em Atraso</span>
                <div className="w-10 h-10 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
                  <AlertTriangle className="w-5 h-5" />
                </div>
              </div>
              <p className="text-3xl font-black text-rose-400 font-mono mt-2">{overdueItems.length}</p>
              <p className="text-xs text-rose-400/80 font-bold mt-1">Total: {formatCurrencyBRL(totalOverdueAmount)}</p>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl relative overflow-hidden group">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Pagas Hoje</span>
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              </div>
              <p className="text-3xl font-black text-emerald-400 font-mono mt-2">{paidTodayItems.length}</p>
              <p className="text-xs text-emerald-400/80 font-bold mt-1">Recibos confirmados</p>
            </div>
          </div>

          {/* FILA PRIORITÁRIA DE DISPAROS DE HOJE */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-lg font-black text-white flex items-center gap-2">
                  <Flame className="w-5 h-5 text-amber-400" />
                  <span>Fila Prioritária de Cobranças (Hoje & Atrasadas)</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Clientes com parcelas vencendo hoje ou em atraso para envio rápido via WhatsApp.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-400">
                  {overdueItems.length} pendências prioritárias
                </span>
              </div>
            </div>

            {overdueItems.length === 0 ? (
              <div className="text-center py-12 bg-slate-950/50 rounded-2xl border border-slate-800/80 space-y-3">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto opacity-80" />
                <h3 className="text-base font-bold text-white">Nenhuma cobrança em atraso no momento!</h3>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Sua carteira de empréstimos está 100% em dia. Utilize a aba de Modelos para preparar mensagens personalizadas.
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
                {overdueItems.slice(0, 15).map((item) => {
                  const clientName = item.loan.client_name || 'Cliente';
                  const clientPhone = item.loan.client_phone || 'Sem telefone';
                  const daysOverdue = item.calc.daysOverdue;
                  const instNum = item.inst.number ?? item.inst.installment_number ?? 1;

                  return (
                    <div
                      key={`${item.loan.id}_${item.inst.id || instNum}`}
                      className="bg-slate-950/80 hover:bg-slate-800/80 border border-slate-800/90 hover:border-slate-700 rounded-2xl p-4 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="w-11 h-11 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0 mt-0.5 font-mono font-black text-sm">
                          {daysOverdue}d
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-extrabold text-white group-hover:text-emerald-300 transition-colors">
                              {clientName}
                            </h4>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500/20 text-rose-300 border border-rose-500/40">
                              {daysOverdue} dias de atraso
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 flex items-center gap-2 mt-1">
                            <span>Parcela {instNum}/{item.loan.total_installments || item.loan.months || 1}</span>
                            <span>•</span>
                            <span>Venceu: {formatDateBR(item.inst.due_date)}</span>
                            <span>•</span>
                            <span className="text-slate-300">{clientPhone}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="text-right sm:pr-2">
                          <p className="text-sm font-black text-rose-400 font-mono">
                            {formatCurrencyBRL(item.calc.totalDue)}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            Original: {formatCurrencyBRL(item.calc.originalAmount)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          {onOpenPaymentModal && (
                            <button
                              onClick={() => onOpenPaymentModal(item.inst, item.loan)}
                              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 text-xs font-bold transition-all"
                              title="Registrar Pagamento"
                            >
                              Baixar
                            </button>
                          )}

                          <button
                            onClick={() => handleQuickSend(item)}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition-all shadow-md shadow-emerald-600/20 flex items-center gap-1.5 cursor-pointer active:scale-95"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Cobrar WhatsApp</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ABA 2: CENTRAL DE MODELOS DE MENSAGENS */}
      {activeTab === 'templates' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* BARRA DE PESQUISA E FILTROS DE MODELOS */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
              <input
                type="text"
                placeholder="Buscar modelo por título ou conteúdo..."
                value={templateSearchQuery}
                onChange={(e) => setTemplateSearchQuery(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-2xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {[
                { id: 'ALL', label: 'Todos os Modelos' },
                { id: 'BEFORE_DUE', label: 'Antes do Vencimento' },
                { id: 'DUE_TODAY', label: 'Vence Hoje' },
                { id: 'AFTER_DUE', label: 'Cobrança de Atraso' },
                { id: 'ADVANCED', label: 'Notificação Extrajudicial' },
                { id: 'PAYMENT', label: 'Pagamento & Quitação' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setTemplateCategoryFilter(cat.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                    templateCategoryFilter === cat.id
                      ? 'bg-emerald-500 text-slate-950 font-black shadow-md shadow-emerald-500/20'
                      : 'bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* GRID DE MODELOS */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredTemplates.map((tpl) => {
              const badgeStyle = getCategoryBadgeStyle(tpl.category);
              const badgeLabel = getCategoryBadgeLabel(tpl.category);
              const cardTitle = getTemplateTitle(tpl);

              return (
                <div
                  key={tpl.id}
                  className="bg-slate-900/90 border border-slate-800/90 rounded-3xl p-5 shadow-xl flex flex-col justify-between space-y-4 hover:border-slate-700 transition-all group"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${badgeStyle.bg} ${badgeStyle.text} ${badgeStyle.border}`}>
                        {badgeLabel}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleToggleTemplateStatus(tpl.id)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold transition-colors ${
                            tpl.active
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-slate-800 text-slate-500'
                          }`}
                        >
                          {tpl.active ? 'Ativo' : 'Pausado'}
                        </button>
                      </div>
                    </div>

                    <h3 className="text-base font-extrabold text-white mt-3 group-hover:text-emerald-300 transition-colors">
                      {cardTitle}
                    </h3>
                    {tpl.description && (
                      <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                        {tpl.description}
                      </p>
                    )}

                    <div className="bg-slate-950/80 border border-slate-800/80 rounded-2xl p-3.5 mt-3 text-xs text-slate-300 leading-relaxed font-sans font-normal whitespace-pre-wrap max-h-36 overflow-y-auto">
                      {tpl.message}
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-800/80 pt-3">
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => {
                          setEditingTemplate({
                            ...tpl,
                            title: cardTitle,
                          });
                          setIsTemplateModalOpen(true);
                        }}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                        title="Editar Modelo"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDuplicateTemplate({ ...tpl, title: cardTitle })}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                        title="Duplicar Modelo"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      {tpl.isCustom && (
                        <button
                          onClick={() => handleDeleteTemplate(tpl.id)}
                          className="p-2 rounded-xl bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-300 transition-colors"
                          title="Excluir Modelo"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <button
                      onClick={() => {
                        if (testSelection) {
                          const ctx = buildVariableContext(
                            testSelection.inst,
                            testSelection.loan,
                            settings,
                            {
                              ...company,
                              pix_key: currentPixConfig.key || company.pix_key,
                              company_name: currentPixConfig.merchant_name || company.company_name,
                            }
                          );
                          const msg = replaceDynamicVariables(tpl.message, ctx);
                          navigator.clipboard.writeText(msg);
                          showToast('Mensagem de teste copiada!');
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-all flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Testar</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ABA 3: VARIÁVEIS DINÂMICAS */}
      {activeTab === 'variables' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <div>
              <h2 className="text-lg font-black text-white flex items-center gap-2">
                <Layers className="w-5 h-5 text-cyan-400" />
                <span>Catálogo Oficial de Variáveis Dinâmicas</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Clique em qualquer variável para copiar a tag. Ao enviar a mensagem, as variáveis serão substituídas pelos dados reais do cliente e do empréstimo.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {DYNAMIC_VARIABLES.map((v) => (
                <div
                  key={v.tag}
                  onClick={() => handleCopyVariable(v.tag)}
                  className="bg-slate-950/80 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/50 rounded-2xl p-4 transition-all cursor-pointer group flex flex-col justify-between space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-cyan-400 group-hover:text-cyan-300">
                      {v.tag}
                    </span>
                    <span className="p-1 rounded-lg bg-slate-900 group-hover:bg-cyan-500/20 text-slate-400 group-hover:text-cyan-300 transition-colors">
                      {copiedVariableTag === v.tag ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-white">{v.name}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{v.description}</p>
                  </div>
                  <div className="bg-slate-900/60 rounded-xl px-2.5 py-1 text-[10px] text-slate-400 font-mono border border-slate-800/60">
                    Ex: <span className="text-slate-300">{v.example}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ABA 4: AUTOMAÇÃO & GATILHOS INTELIGENTES */}
      {activeTab === 'automation' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-800 pb-6">
              <div>
                <h2 className="text-xl font-black text-white flex items-center gap-2">
                  <Zap className="w-5 h-5 text-emerald-400" />
                  <span>Painel de Controle da Automação de Cobranças</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Defina o comportamento da régua automática, janelas de horário permitidas e proteção contra duplicidade.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-extrabold text-slate-300">
                  {automationSettings.is_active ? 'Automação ATIVADA' : 'Automação PAUSADA'}
                </span>
                <button
                  onClick={() =>
                    applyAutomationUpdate((prev) => ({ ...prev, is_active: !prev.is_active }))
                  }
                  className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors cursor-pointer ${
                    automationSettings.is_active ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                      automationSettings.is_active ? 'translate-x-8' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* CONFIGURAÇÕES GERAIS DE HORÁRIO E DIAS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-2">
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Início dos Disparos</label>
                <input
                  type="time"
                  value={automationSettings.send_start_time}
                  onChange={(e) =>
                    applyAutomationUpdate((prev) => ({ ...prev, send_start_time: e.target.value }))
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-2">
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Fim dos Disparos</label>
                <input
                  type="time"
                  value={automationSettings.send_end_time}
                  onChange={(e) =>
                    applyAutomationUpdate((prev) => ({ ...prev, send_end_time: e.target.value }))
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-2">
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Intervalo Mínimo</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="14"
                    value={automationSettings.prevent_duplicate_days}
                    onChange={(e) =>
                      applyAutomationUpdate((prev) => ({
                        ...prev,
                        prevent_duplicate_days: Number(e.target.value) || 1,
                      }))
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                  <span className="text-xs text-slate-400 font-bold">dias</span>
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-2 flex flex-col justify-center">
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Proteção de Pagos</label>
                <label className="flex items-center gap-2 cursor-pointer mt-1">
                  <input
                    type="checkbox"
                    checked={automationSettings.skip_if_paid}
                    onChange={(e) =>
                      applyAutomationUpdate((prev) => ({ ...prev, skip_if_paid: e.target.checked }))
                    }
                    className="w-4 h-4 rounded text-emerald-500 bg-slate-900 border-slate-700 focus:ring-0"
                  />
                  <span className="text-xs text-slate-300 font-medium">Cancelar se pago</span>
                </label>
              </div>
            </div>

            {/* REGRAS ESPECÍFICAS DA RÉGUA AUTOMÁTICA */}
            <div className="space-y-3 pt-4 border-t border-slate-800">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Sliders className="w-4 h-4 text-emerald-400" />
                <span>Gatilhos da Régua de Cobrança</span>
              </h3>

              <div className="space-y-3">
                {automationSettings.rules.map((rule) => {
                  const tpl = templates.find((t) => t.id === rule.template_id);
                  return (
                    <div
                      key={rule.id}
                      className="bg-slate-950/80 border border-slate-800/80 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={(e) =>
                            handleUpdateAutomationRule(rule.id, { enabled: e.target.checked })
                          }
                          className="w-4 h-4 rounded text-emerald-500 bg-slate-900 border-slate-700 focus:ring-0 cursor-pointer"
                        />
                        <div>
                          <p className="text-sm font-extrabold text-white">
                            {rule.days_offset < 0
                              ? `${Math.abs(rule.days_offset)} dias ANTES do vencimento`
                              : rule.days_offset === 0
                              ? 'No DIA do vencimento'
                              : `${rule.days_offset} dias APÓS o vencimento`}
                          </p>
                          <p className="text-xs text-slate-400">
                            Modelo atual: <span className="text-emerald-400 font-bold">{tpl ? getTemplateTitle(tpl) : 'Modelo Padrão'}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <select
                          value={rule.template_id}
                          onChange={(e) =>
                            handleUpdateAutomationRule(rule.id, { template_id: e.target.value })
                          }
                          className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                        >
                          {templates.map((t) => (
                            <option key={t.id} value={t.id}>
                              {getTemplateTitle(t)} ({getCategoryBadgeLabel(t.category)})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA 5: CHAVE PIX & QR CODE OFICIAL */}
      {activeTab === 'pix' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* CONFIGURAÇÃO DO PIX */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
              <div>
                <h2 className="text-lg font-black text-white flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-emerald-400" />
                  <span>Configuração de Recebimento PIX BACEN</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Estes dados serão utilizados para gerar os códigos reais de PIX Copia e Cola nas mensagens de cobrança.
                </p>
              </div>

              <div className="space-y-3 pt-2">
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Chave PIX Oficial</label>
                  <input
                    type="text"
                    value={pixKey}
                    onChange={(e) => {
                      setPixKey(e.target.value);
                      setPixKeyType(detectPixKeyType(e.target.value));
                    }}
                    placeholder="CPF, CNPJ, E-mail, Celular (+55...) ou Chave Aleatória"
                    className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 mt-1 font-mono"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Tipo detectado: <span className="text-emerald-400 font-bold uppercase">{pixKeyType}</span>
                  </p>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Nome do Titular / Razão Social</label>
                  <input
                    type="text"
                    value={pixMerchantName}
                    onChange={(e) => setPixMerchantName(e.target.value)}
                    placeholder="Ex: ALFAJUROS GESTAO FINANCEIRA"
                    className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 mt-1"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Cidade da Conta</label>
                  <input
                    type="text"
                    value={pixMerchantCity}
                    onChange={(e) => setPixMerchantCity(e.target.value)}
                    placeholder="Ex: BRASILIA"
                    className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 mt-1"
                  />
                </div>

                <button
                  onClick={handleSavePixConfig}
                  className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm transition-all shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 cursor-pointer mt-4"
                >
                  <Check className="w-4 h-4" />
                  <span>Salvar Dados do PIX</span>
                </button>
              </div>
            </div>

            {/* PREVIEW DO PIX GERADO */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-xl flex flex-col justify-between space-y-4">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-cyan-400" />
                  <span>Demonstração do Código PIX EMV</span>
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Exemplo de código gerado dinamicamente com padrão CRC16-CCITT:
                </p>

                {(() => {
                  const samplePayload = generatePixCopyAndPaste({
                    pixKey: pixKey || 'financeiro@alfajuros.com.br',
                    merchantName: pixMerchantName || 'AlfaJuros',
                    merchantCity: pixMerchantCity || 'BRASILIA',
                    amount: 150.0,
                    txId: 'TESTE001',
                  });

                  return (
                    <div className="bg-slate-950 border border-slate-800/90 rounded-2xl p-4 mt-4 space-y-3">
                      <div className="flex items-center justify-between text-xs text-slate-400 border-b border-slate-800 pb-2">
                        <span>Valor de Exemplo: <strong className="text-emerald-400">R$ 150,00</strong></span>
                        <span className="font-mono text-[10px]">BR Code v01</span>
                      </div>
                      <p className="font-mono text-[11px] text-slate-300 break-all leading-relaxed max-h-32 overflow-y-auto">
                        {samplePayload}
                      </p>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(samplePayload);
                          setCopiedPixCode(true);
                          setTimeout(() => setCopiedPixCode(false), 2000);
                          showToast('Código PIX copiado!');
                        }}
                        className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-cyan-300 transition-all flex items-center justify-center gap-1.5"
                      >
                        {copiedPixCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                        <span>{copiedPixCode ? 'Copiado!' : 'Copiar Código PIX Teste'}</span>
                      </button>
                    </div>
                  );
                })()}
              </div>

              <div className="bg-cyan-500/10 border border-cyan-500/20 rounded-2xl p-3.5 text-xs text-cyan-300 flex items-center gap-2">
                <Info className="w-4 h-4 shrink-0" />
                <span>O pagador verá o nome do titular configurado no momento do pagamento no app do banco.</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA 6: HISTÓRICO DE COBRANÇAS */}
      {activeTab === 'history' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
              <input
                type="text"
                placeholder="Buscar histórico por cliente, telefone ou texto..."
                value={historySearchQuery}
                onChange={(e) => setHistorySearchQuery(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-2xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <select
                value={historyStatusFilter}
                onChange={(e) => setHistoryStatusFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
              >
                <option value="ALL">Todos os Status</option>
                <option value="ENVIADA">Enviadas</option>
                <option value="PENDENTE">Pendentes</option>
                <option value="FALHOU">Falhas</option>
              </select>

              <button
                onClick={handleExportHistoryCSV}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 border border-slate-700 transition-all cursor-pointer"
              >
                <Download className="w-4 h-4 text-emerald-400" />
                <span>Exportar CSV</span>
              </button>
            </div>
          </div>

          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <History className="w-5 h-5 text-emerald-400" />
                <span>Registros de Disparos de Cobrança ({filteredHistory.length})</span>
              </h3>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="text-center py-12 text-slate-500 space-y-2">
                <MessageSquare className="w-10 h-10 mx-auto opacity-50" />
                <p className="text-sm font-bold text-slate-400">Nenhum registro de cobrança encontrado.</p>
                <p className="text-xs text-slate-500">Os disparos realizados serão registrados automaticamente aqui.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredHistory.map((log) => (
                  <div
                    key={log.id}
                    className="bg-slate-950/80 hover:bg-slate-800/80 border border-slate-800/80 rounded-2xl p-4 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                        <Send className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-extrabold text-white">{log.client_name}</h4>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                            {log.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {log.client_phone} • {log.created_at || 'Data recente'} • Modelo: {log.message_template || 'Padrão'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setSelectedHistoryItem(log)}
                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition-all flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Ver Mensagem</span>
                      </button>

                      <button
                        onClick={() => handleResendHistory(log)}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 text-xs font-bold transition-all flex items-center gap-1"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Reenviar</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ABA 7: CONFIGURAÇÕES GERAIS */}
      {activeTab === 'settings' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <SettingsIcon className="w-5 h-5 text-emerald-400" />
              <span>Assinatura da Empresa e Mensagens Padrão</span>
            </h2>
            <p className="text-xs text-slate-400">
              Personalize o nome da sua empresa e o rodapé padrão incluído em todas as cobranças emitidas.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Nome da Empresa</label>
                <input
                  type="text"
                  value={company.company_name || ''}
                  onChange={(e) => {
                    if (onSaveCompanySettings) {
                      onSaveCompanySettings({ ...company, company_name: e.target.value });
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Telefone de Suporte / WhatsApp</label>
                <input
                  type="text"
                  value={company.phone || ''}
                  onChange={(e) => {
                    if (onSaveCompanySettings) {
                      onSaveCompanySettings({ ...company, phone: e.target.value });
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 mt-1"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE EDIÇÃO DE MODELO */}
      {isTemplateModalOpen && editingTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl max-w-2xl w-full space-y-4 my-8 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <h3 className="text-lg font-black text-white flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-emerald-400" />
                <span>{editingTemplate.id ? 'Editar Modelo de Cobrança' : 'Novo Modelo de Cobrança'}</span>
              </h3>
              <button
                onClick={() => setIsTemplateModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Título do Modelo</label>
                <input
                  type="text"
                  value={editingTemplate.title}
                  onChange={(e) => setEditingTemplate({ ...editingTemplate, title: e.target.value })}
                  placeholder="Ex: Lembrete Amigável 1 dia antes"
                  className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 mt-1"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Categoria</label>
                  <select
                    value={editingTemplate.category}
                    onChange={(e) =>
                      setEditingTemplate({
                        ...editingTemplate,
                        category: e.target.value as CollectionCategory,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 mt-1"
                  >
                    <option value="BEFORE_DUE">Antes do Vencimento (Preventiva)</option>
                    <option value="DUE_TODAY">No Dia do Vencimento</option>
                    <option value="AFTER_DUE">Cobrança de Atraso (1 a 15 dias)</option>
                    <option value="ADVANCED">Notificação Extrajudicial (30+ dias)</option>
                    <option value="PAYMENT">Pagamento, Recibo & Quitação</option>
                    <option value="CUSTOM">Personalizada</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 pt-6">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingTemplate.active}
                      onChange={(e) =>
                        setEditingTemplate({ ...editingTemplate, active: e.target.checked })
                      }
                      className="w-4 h-4 rounded text-emerald-500 bg-slate-950 border-slate-800 focus:ring-0"
                    />
                    <span className="text-xs text-slate-300 font-bold">Modelo Ativo para Disparo</span>
                  </label>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Texto da Mensagem</label>
                  <span className="text-[10px] text-slate-400">
                    {editingTemplate.message.length} caracteres
                  </span>
                </div>
                <textarea
                  rows={6}
                  value={editingTemplate.message}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, message: e.target.value })
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-2xl p-4 text-xs text-white font-sans focus:outline-none focus:border-emerald-500 mt-1 leading-relaxed"
                />
              </div>

              {/* ATALHOS RÁPIDOS DE TAGS */}
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Inserir Variável Rápida:
                </span>
                <div className="flex flex-wrap gap-1.5 mt-1.5 max-h-24 overflow-y-auto">
                  {DYNAMIC_VARIABLES.slice(0, 10).map((v) => (
                    <button
                      key={v.tag}
                      type="button"
                      onClick={() =>
                        setEditingTemplate({
                          ...editingTemplate,
                          message: `${editingTemplate.message} ${v.tag}`,
                        })
                      }
                      className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-cyan-300 border border-slate-700 cursor-pointer"
                    >
                      {v.tag}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-4">
              <button
                type="button"
                onClick={() => setIsTemplateModalOpen(false)}
                className="px-4 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleSaveTemplate(editingTemplate)}
                className="px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-lg shadow-emerald-600/30"
              >
                Salvar Modelo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE DETALHES DE MENSAGEM DO HISTÓRICO */}
      {selectedHistoryItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl max-w-lg w-full space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-white">{selectedHistoryItem.client_name}</h3>
                <p className="text-xs text-slate-400">{selectedHistoryItem.client_phone}</p>
              </div>
              <button
                onClick={() => setSelectedHistoryItem(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-white bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Conteúdo Enviado:</span>
              <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                {selectedHistoryItem.message_sent}
              </p>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800">
              <span>Status: <strong className="text-emerald-400">{selectedHistoryItem.status}</strong></span>
              <span>Data: {selectedHistoryItem.created_at || 'Recente'}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
