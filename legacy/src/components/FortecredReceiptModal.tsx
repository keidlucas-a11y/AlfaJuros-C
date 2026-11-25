import React from 'react';
import { X, Printer, Send, CheckCircle2, Shield, FileText } from 'lucide-react';
import { PaymentRecord, CompanySettings } from '../types/fortecred';
import { DEFAULT_WHATSAPP_TEMPLATES, formatWhatsAppMessage, openWhatsAppWeb } from '../lib/fortecredWhatsapp';
import { AlfaJurosLogoIcon } from './AlfaJurosLogo';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  payment: PaymentRecord | null;
  company: CompanySettings;
}

export const FortecredReceiptModal: React.FC<Props> = ({
  isOpen,
  onClose,
  payment,
  company,
}) => {
  if (!isOpen || !payment) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleSendWhatsApp = () => {
    const rawTemplate = company.whatsapp_templates?.receipt_template || DEFAULT_WHATSAPP_TEMPLATES.receipt_template;
    const text = formatWhatsAppMessage(rawTemplate, {
      clientName: payment.client_name,
      contractNumber: payment.contract_number,
      amountPaid: payment.amount,
      paymentDate: payment.payment_date,
      companyName: company.company_name,
      pixKey: company.pix_key || company.whatsapp_templates?.pix_key,
    });

    openWhatsAppWeb(payment.client_phone || '', text);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-cyan-500/30 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="bg-slate-950 p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-black text-white">Recibo de Pagamento Emitido</h2>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-white rounded-xl bg-slate-900">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Recibo Imprimível */}
        <div className="p-6 bg-white text-slate-900 space-y-4 font-mono text-xs select-text">
          <div className="text-center border-b border-dashed border-slate-400 pb-3">
            <div className="flex justify-center mb-2">
              <AlfaJurosLogoIcon className="w-12 h-12" />
            </div>
            <h1 className="font-extrabold font-sans text-sm tracking-wider uppercase text-slate-900">
              {company.company_name}
            </h1>
            <p className="text-[10px] text-slate-600">CNPJ: {company.cnpj}</p>
            <p className="text-[10px] text-slate-600">{company.phone}</p>
            <p className="font-bold text-slate-800 mt-2 uppercase font-sans">
              RECIBO OFICIAL DE PAGAMENTO
            </p>
          </div>

          <div className="space-y-1.5">
            <p><strong>Nº do Recibo:</strong> {payment.receipt_number}</p>
            <p><strong>Contrato:</strong> {payment.contract_number}</p>
            <p><strong>Cliente:</strong> {payment.client_name}</p>
            <p><strong>CPF:</strong> {payment.client_cpf}</p>
            <p><strong>Data/Hora:</strong> {payment.payment_date}</p>
            <p><strong>Forma de Pagamento:</strong> {payment.payment_method}</p>
          </div>

          <div className="bg-slate-100 p-3 rounded-lg border border-slate-300 text-center font-bold text-sm text-emerald-800">
            VALOR RECEBIDO: {Number(payment.amount_paid ?? payment.amount ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
          </div>

          {payment.notes && (
            <p className="text-[10px] text-slate-600 italic">
              Obs: {payment.notes}
            </p>
          )}

          <div className="text-center text-[9px] text-slate-500 pt-3 border-t border-dashed border-slate-400 font-sans">
            DOCUMENTO GERADO DIGITALMENTE PELO SISTEMA AlfaJuros
          </div>
        </div>

        {/* Ações */}
        <div className="p-4 bg-slate-950 flex gap-2">
          <button
            onClick={handlePrint}
            className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
          >
            <Printer className="w-4 h-4 text-cyan-400" /> Imprimir
          </button>
          <button
            onClick={handleSendWhatsApp}
            className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
          >
            <Send className="w-4 h-4" /> Enviar WhatsApp
          </button>
        </div>
      </div>
    </div>
  );
};
