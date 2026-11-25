import React, { useState, useEffect } from 'react';
import {
  MessageSquare,
  Send,
  X,
  Copy,
  CheckCircle2,
  Save,
  Phone,
  User,
  Clock,
  ShieldAlert,
  FileCheck,
  HelpCircle,
} from 'lucide-react';
import { CompanySettings, WhatsAppMessageTemplates } from '../types/fortecred';
import {
  DEFAULT_WHATSAPP_TEMPLATES,
  formatWhatsAppMessage,
  openWhatsAppWeb,
} from '../lib/fortecredWhatsapp';

type TemplateType = 'DUE_REMINDER' | 'OVERDUE_FRIENDLY' | 'OVERDUE_NOTICE' | 'RECEIPT';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  company: CompanySettings;
  clientName: string;
  clientPhone: string;
  contractNumber?: string;
  installmentNumber?: number;
  dueDate?: string;
  installmentAmount?: number;
  totalDue?: number;
  daysOverdue?: number;
  dailyFine?: number;
  monthlyInterest?: number;
  amountPaid?: number;
  paymentDate?: string;
  initialTemplateType?: TemplateType;
  onAddCollectionLog?: (log: {
    client_id?: string;
    client_name: string;
    contract_number?: string;
    contact_type: 'WHATSAPP';
    agent_email: string;
    notes: string;
  }) => void;
  onSaveCompanyTemplates?: (updatedTemplates: WhatsAppMessageTemplates) => void;
}

export const FortecredWhatsAppModal: React.FC<Props> = ({
  isOpen,
  onClose,
  company,
  clientName,
  clientPhone,
  contractNumber,
  installmentNumber,
  dueDate,
  installmentAmount,
  totalDue,
  daysOverdue = 0,
  dailyFine = 0,
  monthlyInterest = 0,
  amountPaid,
  paymentDate,
  initialTemplateType = 'OVERDUE_FRIENDLY',
  onAddCollectionLog,
  onSaveCompanyTemplates,
}) => {
  const [activeTemplate, setActiveTemplate] = useState<TemplateType>(initialTemplateType);
  const [recipientPhone, setRecipientPhone] = useState(clientPhone || '');
  const [rawText, setRawText] = useState('');
  const [copied, setCopied] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Carrega os templates configurados ou padrão
  const savedTemplates = company.whatsapp_templates || {};
  const currentPixKey = company.pix_key || savedTemplates.pix_key || DEFAULT_WHATSAPP_TEMPLATES.pix_key;

  // Atualiza o tipo inicial quando abre o modal
  useEffect(() => {
    if (isOpen) {
      setRecipientPhone(clientPhone || '');

      let initialType = initialTemplateType;
      if (!initialTemplateType) {
        if (daysOverdue > 15) initialType = 'OVERDUE_NOTICE';
        else if (daysOverdue > 0) initialType = 'OVERDUE_FRIENDLY';
        else if (amountPaid && amountPaid > 0) initialType = 'RECEIPT';
        else initialType = 'DUE_REMINDER';
      }
      setActiveTemplate(initialType);
    }
  }, [isOpen, clientPhone, daysOverdue, amountPaid, initialTemplateType]);

  // Atualiza o rawText quando o tipo de template muda
  useEffect(() => {
    let templateStr = '';

    switch (activeTemplate) {
      case 'DUE_REMINDER':
        templateStr = savedTemplates.due_reminder_template || DEFAULT_WHATSAPP_TEMPLATES.due_reminder_template;
        break;
      case 'OVERDUE_FRIENDLY':
        templateStr = savedTemplates.overdue_friendly_template || DEFAULT_WHATSAPP_TEMPLATES.overdue_friendly_template;
        break;
      case 'OVERDUE_NOTICE':
        templateStr = savedTemplates.overdue_notice_template || DEFAULT_WHATSAPP_TEMPLATES.overdue_notice_template;
        break;
      case 'RECEIPT':
        templateStr = savedTemplates.receipt_template || DEFAULT_WHATSAPP_TEMPLATES.receipt_template;
        break;
    }

    setRawText(templateStr);
  }, [activeTemplate, company]);

  if (!isOpen) return null;

  // Processa as variáveis para visualização do resultado final
  const processedText = formatWhatsAppMessage(rawText, {
    clientName,
    contractNumber,
    installmentNumber,
    dueDate,
    installmentAmount,
    totalDue: totalDue || installmentAmount,
    daysOverdue,
    dailyFine,
    monthlyInterest,
    pixKey: currentPixKey,
    companyName: company.company_name || 'AlfaJuros',
    amountPaid,
    paymentDate,
  });

  const handleInsertTag = (tag: string) => {
    setRawText((prev) => prev + ` ${tag} `);
  };

  const handleSendWhatsApp = () => {
    const success = openWhatsAppWeb(recipientPhone, processedText);
    if (success) {
      if (onAddCollectionLog) {
        onAddCollectionLog({
          client_name: clientName,
          contract_number: contractNumber,
          contact_type: 'WHATSAPP',
          agent_email: 'operador@alfajuros.com.br',
          notes: `Disparo WhatsApp enviado (${activeTemplate}): ${daysOverdue > 0 ? `${daysOverdue}d atraso` : 'Lembrete/Recibo'}`,
        });
      }
      onClose();
    }
  };

  const handleCopyText = () => {
    navigator.clipboard.writeText(processedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveAsDefault = () => {
    if (!onSaveCompanyTemplates) return;

    const newTemplates: WhatsAppMessageTemplates = {
      ...savedTemplates,
      pix_key: currentPixKey,
    };

    if (activeTemplate === 'DUE_REMINDER') newTemplates.due_reminder_template = rawText;
    if (activeTemplate === 'OVERDUE_FRIENDLY') newTemplates.overdue_friendly_template = rawText;
    if (activeTemplate === 'OVERDUE_NOTICE') newTemplates.overdue_notice_template = rawText;
    if (activeTemplate === 'RECEIPT') newTemplates.receipt_template = rawText;

    onSaveCompanyTemplates(newTemplates);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2000);
  };

  const tagsList = [
    { label: 'Nome Cliente', tag: '{NOME_CLIENTE}' },
    { label: 'Valor Parcela', tag: '{VALOR_PARCELA}' },
    { label: 'Total com Juros', tag: '{VALOR_TOTAL_ATUALIZADO}' },
    { label: 'Dias Atraso', tag: '{DIAS_ATRASO}' },
    { label: 'Valor Multa', tag: '{VALOR_MULTA}' },
    { label: 'Valor Juros', tag: '{VALOR_JUROS}' },
    { label: 'Chave PIX', tag: '{CHAVE_PIX}' },
    { label: 'Data Vencimento', tag: '{DATA_VENCIMENTO}' },
    { label: 'Nº Contrato', tag: '{NUMERO_CONTRATO}' },
    { label: 'Nº Parcela', tag: '{NUMERO_PARCELA}' },
    { label: 'Empresa', tag: '{NOME_EMPRESA}' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 md:p-6 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Cabeçalho */}
        <div className="bg-slate-950 p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                Central de Mensagens WhatsApp
                <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Ao Vivo
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Personalize o modelo, insira dados calculados dinamicamente e envie em 1 clique.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-xl bg-slate-900 border border-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-xs max-h-[80vh] overflow-y-auto">
          {/* Dados do Destinatário */}
          <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-cyan-400" />
              <div>
                <p className="font-extrabold text-white text-xs">{clientName}</p>
                <p className="text-[11px] text-slate-400 font-mono">
                  {contractNumber ? `Contrato #${contractNumber}` : ''} {installmentNumber ? `• Parcela #${installmentNumber}` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Phone className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                value={recipientPhone}
                onChange={(e) => setRecipientPhone(e.target.value)}
                placeholder="(00) 00000-0000"
                className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-white font-mono font-bold text-xs w-40 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Seleção do Tipo de Modelo */}
          <div className="space-y-1.5">
            <label className="block text-slate-300 font-bold uppercase text-[10px] tracking-wider">
              Escolha o Modelo de Notificação
            </label>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setActiveTemplate('DUE_REMINDER')}
                className={`p-2.5 rounded-2xl border font-bold text-left transition-all flex flex-col justify-between ${
                  activeTemplate === 'DUE_REMINDER'
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50 shadow-lg shadow-cyan-500/10'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Clock className="w-4 h-4 text-cyan-400" />
                  <span className="text-[9px] font-mono opacity-80">Prévia/Dia</span>
                </div>
                <span className="text-xs font-black mt-1">Lembrete Vencimento</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTemplate('OVERDUE_FRIENDLY')}
                className={`p-2.5 rounded-2xl border font-bold text-left transition-all flex flex-col justify-between ${
                  activeTemplate === 'OVERDUE_FRIENDLY'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-lg shadow-amber-500/10'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <MessageSquare className="w-4 h-4 text-amber-400" />
                  <span className="text-[9px] font-mono opacity-80">1 a 15 Dias</span>
                </div>
                <span className="text-xs font-black mt-1">Cobrança Amigável</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTemplate('OVERDUE_NOTICE')}
                className={`p-2.5 rounded-2xl border font-bold text-left transition-all flex flex-col justify-between ${
                  activeTemplate === 'OVERDUE_NOTICE'
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/50 shadow-lg shadow-rose-500/10'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                  <span className="text-[9px] font-mono opacity-80">+15 Dias</span>
                </div>
                <span className="text-xs font-black mt-1">Notificação Extrajudicial</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTemplate('RECEIPT')}
                className={`p-2.5 rounded-2xl border font-bold text-left transition-all flex flex-col justify-between ${
                  activeTemplate === 'RECEIPT'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-lg shadow-emerald-500/10'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <FileCheck className="w-4 h-4 text-emerald-400" />
                  <span className="text-[9px] font-mono opacity-80">Pago</span>
                </div>
                <span className="text-xs font-black mt-1">Recibo / Confirmação</span>
              </button>
            </div>
          </div>

          {/* Editor do Template */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-slate-300 font-bold uppercase text-[10px] tracking-wider">
                Editar Mensagem (Formato WhatsApp)
              </label>
              {onSaveCompanyTemplates && (
                <button
                  type="button"
                  onClick={handleSaveAsDefault}
                  className="text-[10px] text-cyan-400 hover:text-cyan-300 font-bold flex items-center gap-1"
                >
                  <Save className="w-3 h-3" />
                  <span>{savedSuccess ? 'Salvo nas Configurações!' : 'Salvar como Modelo Padrão'}</span>
                </button>
              )}
            </div>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={6}
              className="w-full bg-slate-950 border border-slate-800 rounded-2xl p-3 text-white font-mono text-xs focus:outline-none focus:border-emerald-500 resize-none leading-relaxed"
            />
          </div>

          {/* Pré-visualização com dados reais */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-slate-300 font-bold uppercase text-[10px] tracking-wider text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> Prévia Real da Mensagem que o Cliente Receberá:
              </label>
              <button
                type="button"
                onClick={handleCopyText}
                className="text-[10px] text-slate-400 hover:text-white flex items-center gap-1"
              >
                <Copy className="w-3 h-3" /> {copied ? 'Copiado!' : 'Copiar Texto'}
              </button>
            </div>
            <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-2xl p-4 text-xs font-sans text-slate-100 whitespace-pre-wrap leading-relaxed relative">
              {processedText}
            </div>
          </div>
        </div>

        {/* Rodapé do Modal */}
        <div className="bg-slate-950 p-4 border-t border-slate-800 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 font-bold rounded-xl text-xs"
          >
            Cancelar
          </button>

          <button
            type="button"
            onClick={handleSendWhatsApp}
            className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-emerald-600/20 transition-all"
          >
            <Send className="w-4 h-4" />
            <span>Disparar no WhatsApp do Cliente</span>
          </button>
        </div>
      </div>
    </div>
  );
};
