import { WhatsAppMessageTemplates, Installment, Loan, OverdueSettings } from '../types/fortecred';

export const DEFAULT_WHATSAPP_TEMPLATES: Required<WhatsAppMessageTemplates> = {
  pix_key: '00.000.000/0001-00 (CNPJ) ou financeiro@alfajuros.com.br',
  due_reminder_template: `Olá, {NOME_CLIENTE}! Tudo bem? 

Lembrando que a sua parcela *#{NUMERO_PARCELA}* do contrato *{NUMERO_CONTRATO}* vence no dia *{DATA_VENCIMENTO}*.

📌 *Dados para Pagamento:*
• Valor: *R$ {VALOR_PARCELA}*
• Chave PIX: *{CHAVE_PIX}*
• Favorecido: *{NOME_EMPRESA}*

Após realizar o pagamento, por favor nos envie o comprovante por aqui. Agradecemos a preferência!`,

  overdue_friendly_template: `Olá, {NOME_CLIENTE}! Constamos em nosso sistema que a parcela *#{NUMERO_PARCELA}* (Contrato *{NUMERO_CONTRATO}*) com vencimento em *{DATA_VENCIMENTO}* está em aberto (*{DIAS_ATRASO} dia(s) de atraso*).

📊 *Resumo Atualizado:*
• Valor Original: R$ {VALOR_PARCELA}
• Multa por Atraso: R$ {VALOR_MULTA}
• Juros de Mora: R$ {VALOR_JUROS}
• *Valor Total Atualizado:* *R$ {VALOR_TOTAL_ATUALIZADO}*

📌 *Chave PIX para Quitação:* *{CHAVE_PIX}* ({NOME_EMPRESA})

Por favor, realize a transferência e nos envie o comprovante para atualizar seu cadastro. Caso já tenha efetuado o pagamento, desconsidere esta mensagem!`,

  overdue_notice_template: `🚨 *NOTIFICAÇÃO DE COBRANÇA - DEBITO EM ATRASO*

Prezado(a) {NOME_CLIENTE},

Informamos que seu débito referente ao Contrato *{NUMERO_CONTRATO}* (Parcela *#{NUMERO_PARCELA}*) venceu em *{DATA_VENCIMENTO}* e acumula *{DIAS_ATRASO} dias de atraso*.

💰 *Valor Total com Encargos:* *R$ {VALOR_TOTAL_ATUALIZADO}*
📌 *Chave PIX:* *{CHAVE_PIX}* ({NOME_EMPRESA})

Solicitamos a regularização imediata do pagamento para evitar restrições cadastrais ou cobrança extrajudicial.

Aguardamos o envio do comprovante.`,

  receipt_template: `📄 *RECIBO DE PAGAMENTO - AlfaJuros*

Olá, {NOME_CLIENTE}! 

Confirmamos o recebimento do pagamento referente à parcela *#{NUMERO_PARCELA}* do contrato *{NUMERO_CONTRATO}*.

• Valor Pago: *R$ {VALOR_PAGO}*
• Data do Pagamento: *{DATA_PAGAMENTO}*

Obrigado por manter suas parcelas em dia com a *{NOME_EMPRESA}*!`
};

export interface ReplaceParams {
  clientName?: string;
  contractNumber?: string;
  installmentNumber?: number | string;
  dueDate?: string;
  installmentAmount?: number;
  totalDue?: number;
  daysOverdue?: number;
  dailyFine?: number;
  monthlyInterest?: number;
  pixKey?: string;
  companyName?: string;
  amountPaid?: number;
  paymentDate?: string;
}

export function formatWhatsAppMessage(
  template: string,
  params: ReplaceParams
): string {
  let text = template || '';

  const formatCurrency = (val?: number) => {
    if (val === undefined || val === null) return '0,00';
    return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  text = text.replace(/\{NOME_CLIENTE\}/g, params.clientName || 'Cliente');
  text = text.replace(/\{NUMERO_CONTRATO\}/g, params.contractNumber || '---');
  text = text.replace(/\{NUMERO_PARCELA\}/g, String(params.installmentNumber || '1'));
  text = text.replace(/\{DATA_VENCIMENTO\}/g, params.dueDate || '---');
  text = text.replace(/\{VALOR_PARCELA\}/g, formatCurrency(params.installmentAmount));
  text = text.replace(/\{VALOR_TOTAL_ATUALIZADO\}/g, formatCurrency(params.totalDue));
  text = text.replace(/\{DIAS_ATRASO\}/g, String(params.daysOverdue || 0));
  text = text.replace(/\{VALOR_MULTA\}/g, formatCurrency(params.dailyFine));
  text = text.replace(/\{VALOR_JUROS\}/g, formatCurrency(params.monthlyInterest));
  text = text.replace(/\{CHAVE_PIX\}/g, params.pixKey || DEFAULT_WHATSAPP_TEMPLATES.pix_key);
  text = text.replace(/\{NOME_EMPRESA\}/g, params.companyName || 'AlfaJuros');
  text = text.replace(/\{VALOR_PAGO\}/g, formatCurrency(params.amountPaid));
  text = text.replace(/\{DATA_PAGAMENTO\}/g, params.paymentDate || new Date().toLocaleDateString('pt-BR'));

  return text;
}

export function openWhatsAppWeb(phone: string, text: string): boolean {
  const cleanPhone = phone.replace(/\D/g, '');
  if (!cleanPhone) {
    alert('Telefone do cliente inválido ou não cadastrado.');
    return false;
  }

  // Se o telefone não tiver DDI (ex: 11987654321), adiciona 55 do Brasil
  const fullPhone = cleanPhone.length <= 11 ? `55${cleanPhone}` : cleanPhone;
  const encodedText = encodeURIComponent(text);
  const url = `https://api.whatsapp.com/send?phone=${fullPhone}&text=${encodedText}`;
  window.open(url, '_blank');
  return true;
}
