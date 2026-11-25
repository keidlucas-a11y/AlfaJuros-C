import {
  CollectionTemplate,
  CollectionAutomationSettings,
  DynamicVariableDefinition,
  CollectionCategory,
  CollectionLogRecord,
} from '../types/fortecredCollections';
import { Loan, Installment, OverdueSettings, CompanySettings } from '../types/fortecred';
import {
  calculateInstallmentOverdue,
  formatDateBR,
  formatCurrencyBRL,
  safeNumber,
} from './fortecredCalculations';
import { generatePixCopyAndPaste } from './fortecredPix';
import {
  getTenantStorageKey,
  isValidTenantUserId,
  readTenantObjectCache,
  writeTenantObjectCache,
  TenantCacheEntity,
} from './tenantIsolation';

/**
 * 1. Lista Completa de Variáveis Dinâmicas Suportadas
 */
export const DYNAMIC_VARIABLES: DynamicVariableDefinition[] = [
  // CLIENTE
  {
    tag: '{NOME_CLIENTE}',
    name: 'Nome Completo',
    description: 'Nome completo cadastrado do cliente.',
    example: 'João da Silva',
    category: 'CLIENTE',
  },
  {
    tag: '{PRIMEIRO_NOME}',
    name: 'Primeiro Nome',
    description: 'Apenas o primeiro nome para uma abordagem mais informal.',
    example: 'João',
    category: 'CLIENTE',
  },
  {
    tag: '{CPF_CLIENTE}',
    name: 'CPF do Cliente',
    description: 'Número do CPF cadastrado.',
    example: '123.456.789-00',
    category: 'CLIENTE',
  },
  {
    tag: '{TELEFONE_CLIENTE}',
    name: 'Telefone do Cliente',
    description: 'Número de telefone do cliente.',
    example: '(11) 98765-4321',
    category: 'CLIENTE',
  },

  // PARCELA & CONTRATO
  {
    tag: '{NUMERO_CONTRATO}',
    name: 'Nº do Contrato',
    description: 'Código ou identificador do contrato.',
    example: 'CTR-2026-0042',
    category: 'PARCELA',
  },
  {
    tag: '{NUMERO_PARCELA}',
    name: 'Nº da Parcela',
    description: 'Número ordinal da parcela.',
    example: '3',
    category: 'PARCELA',
  },
  {
    tag: '{TOTAL_PARCELAS}',
    name: 'Total de Parcelas',
    description: 'Quantidade total de parcelas do empréstimo.',
    example: '12',
    category: 'PARCELA',
  },
  {
    tag: '{VALOR_PARCELA}',
    name: 'Valor Original da Parcela',
    description: 'Valor base nominal da parcela sem encargos.',
    example: 'R$ 350,00',
    category: 'PARCELA',
  },
  {
    tag: '{DATA_VENCIMENTO}',
    name: 'Data de Vencimento',
    description: 'Data limite de vencimento formatada.',
    example: '20/08/2026',
    category: 'PARCELA',
  },
  {
    tag: '{DATA_ATUAL}',
    name: 'Data Atual',
    description: 'Data de hoje.',
    example: formatDateBR(new Date().toISOString()),
    category: 'PARCELA',
  },

  // ENCARGOS & TOTAIS (Cálculos Reais do Sistema)
  {
    tag: '{VALOR_TOTAL_ATUALIZADO}',
    name: 'Valor Total Atualizado',
    description: 'Valor total a pagar incluindo multa e juros de mora.',
    example: 'R$ 417,50',
    category: 'ENCARGOS',
  },
  {
    tag: '{DIAS_ATRASO}',
    name: 'Dias em Atraso',
    description: 'Quantidade de dias corridos desde o vencimento.',
    example: '5',
    category: 'ENCARGOS',
  },
  {
    tag: '{VALOR_MULTA}',
    name: 'Valor da Multa',
    description: 'Multa diária por atraso calculada pelo sistema.',
    example: 'R$ 50,00',
    category: 'ENCARGOS',
  },
  {
    tag: '{VALOR_JUROS}',
    name: 'Valor dos Juros',
    description: 'Juros moratórios acumulados.',
    example: 'R$ 17,50',
    category: 'ENCARGOS',
  },

  // PAGAMENTO PARCIAL & QUITAÇÃO
  {
    tag: '{VALOR_PAGO}',
    name: 'Valor Já Pago',
    description: 'Total amortizado ou pago nesta parcela.',
    example: 'R$ 200,00',
    category: 'PAGAMENTO',
  },
  {
    tag: '{SALDO_RESTANTE}',
    name: 'Saldo Devedor Restante',
    description: 'Valor restante em aberto da parcela ou contrato.',
    example: 'R$ 150,00',
    category: 'PAGAMENTO',
  },
  {
    tag: '{DATA_PAGAMENTO}',
    name: 'Data do Pagamento',
    description: 'Data em que o pagamento foi registrado.',
    example: formatDateBR(new Date().toISOString()),
    category: 'PAGAMENTO',
  },

  // PIX
  {
    tag: '{CHAVE_PIX}',
    name: 'Chave PIX da Empresa',
    description: 'Chave PIX configurada para recebimento.',
    example: 'financeiro@fortecred.com.br',
    category: 'PIX',
  },
  {
    tag: '{PIX_COPIA_E_COLA}',
    name: 'Código PIX Copia e Cola',
    description: 'Código EMV BR Code gerado dinamicamente com o valor.',
    example: '00020126580014br.gov.bcb.pix...',
    category: 'PIX',
  },
  {
    tag: '{LINK_PAGAMENTO}',
    name: 'Link de Pagamento / PIX',
    description: 'Link direto ou instrução de pagamento.',
    example: 'https://fortecred.com.br/pagamento',
    category: 'PIX',
  },

  // EMPRESA
  {
    tag: '{NOME_EMPRESA}',
    name: 'Nome da Empresa',
    description: 'Nome fantasia ou razão social da empresa.',
    example: 'AlfaJuros',
    category: 'EMPRESA',
  },
  {
    tag: '{TELEFONE_EMPRESA}',
    name: 'Telefone da Empresa',
    description: 'Telefone / WhatsApp de atendimento.',
    example: '(11) 3000-0000',
    category: 'EMPRESA',
  },
];

/**
 * Helpers para Tradução de Categorias e Títulos de Mensagens
 */
export function getCategoryBadgeLabel(category: string): string {
  switch (category) {
    case 'BEFORE_DUE':
    case 'PRE_DUE':
      return 'Antes do Vencimento';
    case 'DUE_TODAY':
      return 'Vence Hoje';
    case 'AFTER_DUE':
    case 'POST_DUE_LIGHT':
      return 'Cobrança de Atraso';
    case 'ADVANCED':
    case 'POST_DUE_CRITICAL':
    case 'EXTRAJUDICIAL':
      return 'Notificação Extrajudicial';
    case 'PAYMENT':
    case 'PAYMENT_CONFIRMATION':
      return 'Pagamento & Quitação';
    case 'CUSTOM':
      return 'Personalizado';
    default:
      return category || 'Cobrança';
  }
}

export function getCategoryBadgeStyle(category: string): { bg: string; text: string; border: string } {
  switch (category) {
    case 'BEFORE_DUE':
    case 'PRE_DUE':
      return {
        bg: 'bg-cyan-500/10',
        text: 'text-cyan-400',
        border: 'border-cyan-500/30',
      };
    case 'DUE_TODAY':
      return {
        bg: 'bg-emerald-500/10',
        text: 'text-emerald-400',
        border: 'border-emerald-500/30',
      };
    case 'AFTER_DUE':
    case 'POST_DUE_LIGHT':
      return {
        bg: 'bg-amber-500/10',
        text: 'text-amber-400',
        border: 'border-amber-500/30',
      };
    case 'ADVANCED':
    case 'POST_DUE_CRITICAL':
    case 'EXTRAJUDICIAL':
      return {
        bg: 'bg-rose-500/10',
        text: 'text-rose-400',
        border: 'border-rose-500/30',
      };
    case 'PAYMENT':
    case 'PAYMENT_CONFIRMATION':
      return {
        bg: 'bg-purple-500/10',
        text: 'text-purple-400',
        border: 'border-purple-500/30',
      };
    case 'CUSTOM':
    default:
      return {
        bg: 'bg-slate-800/80',
        text: 'text-slate-300',
        border: 'border-slate-700',
      };
  }
}

/**
 * Helpers para escopo multi-tenant de IDs primários no Supabase (collection_templates e collection_automation_settings),
 * impedindo colisão de PKs fixos ('tpl_before_7d', 'default', etc.) entre contas distintas (P-05).
 */
export function fromCloudTemplateId(cloudId?: string | null): string {
  const raw = String(cloudId || '').trim();
  if (!raw) return '';
  return raw.replace(/__u_[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i, '');
}

export function toCloudTemplateId(templateId: string, userId: string): string {
  const cleanUser = String(userId || '').trim().toLowerCase();
  if (!isValidTenantUserId(cleanUser)) {
    throw new Error('userId inválido para escopo de template de cobrança.');
  }
  const baseId = fromCloudTemplateId(templateId) || `tpl_custom_${Date.now()}`;
  return `${baseId}__u_${cleanUser}`;
}

export function toCloudAutomationSettingsId(userId: string): string {
  const cleanUser = String(userId || '').trim().toLowerCase();
  if (!isValidTenantUserId(cleanUser)) {
    throw new Error('userId inválido para escopo de automação de cobrança.');
  }
  return `automation__u_${cleanUser}`;
}

export function getTemplateTitle(tpl: Partial<CollectionTemplate>): string {
  if (tpl.title && tpl.title.trim()) return tpl.title;
  if (tpl.name && tpl.name.trim()) return tpl.name;

  const baseId = fromCloudTemplateId(tpl.id);
  if (baseId === 'tpl_before_7d') return 'Lembrete Preventivo (7 Dias Antes)';
  if (baseId === 'tpl_before_3d') return 'Lembrete de Vencimento (3 Dias Antes)';
  if (baseId === 'tpl_before_1d') return 'Vence Amanhã (1 Dia Antes)';
  if (baseId === 'tpl_due_today') return 'Vencimento Hoje (Cobrança Pontual)';
  if (baseId === 'tpl_after_1d') return '1º Dia de Atraso (Cobrança Amigável)';
  if (baseId === 'tpl_after_3d') return '3 Dias de Atraso (Demonstrativo Atualizado)';
  if (baseId === 'tpl_after_7d') return '7 Dias de Atraso (Aviso de Pendência)';
  if (baseId === 'tpl_after_15d') return '15 Dias de Atraso (Aviso Importante)';
  if (baseId === 'tpl_adv_30d') return '30+ Dias de Atraso (Notificação Extrajudicial)';
  if (baseId === 'tpl_pay_received') return 'Confirmação de Pagamento Recebido';
  if (baseId === 'tpl_pay_partial') return 'Comprovante de Pagamento Parcial';
  if (baseId === 'tpl_pay_settlement') return 'Termo de Quitação Total de Contrato';

  return 'Modelo de Cobrança';
}

/**
 * 2. Modelos Padrão Profissionais Iniciais
 */
export const DEFAULT_COLLECTION_TEMPLATES: CollectionTemplate[] = [
  // 🟢 ANTES DO VENCIMENTO
  {
    id: 'tpl_before_7d',
    name: 'Lembrete Preventivo (7 Dias Antes)',
    title: 'Lembrete Preventivo (7 Dias Antes)',
    category: 'BEFORE_DUE',
    days_offset: -7,
    description: 'Lembrete amigável com antecedência de 7 dias com dados de pagamento.',
    message: `Olá, {PRIMEIRO_NOME}! Tudo bem? 👋

Passando para lembrar que sua parcela *#{NUMERO_PARCELA}* no valor de *{VALOR_PARCELA}* vencerá em *{DATA_VENCIMENTO}*.

💳 *Dados para Pagamento:*
• Valor: *{VALOR_PARCELA}*
• Vencimento: *{DATA_VENCIMENTO}*
• Chave PIX: *{CHAVE_PIX}* ({NOME_EMPRESA})

Se precisar de qualquer suporte ou de 2ª via, estou à disposição!`,
    is_active: true,
    active: true,
    is_automatic: true,
    channel: 'WHATSAPP',
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl_before_3d',
    name: 'Lembrete de Vencimento (3 Dias Antes)',
    title: 'Lembrete de Vencimento (3 Dias Antes)',
    category: 'BEFORE_DUE',
    days_offset: -3,
    description: 'Lembrete preventivo com 3 dias de antecedência e chave PIX.',
    message: `Olá, {NOME_CLIENTE}! 👋

Sua parcela *#{NUMERO_PARCELA}* do Contrato *{NUMERO_CONTRATO}* vencerá em breve, no dia *{DATA_VENCIMENTO}*.

📌 *Resumo do Vencimento:*
• Valor: *{VALOR_PARCELA}*
• Data: *{DATA_VENCIMENTO}*
• Chave PIX: *{CHAVE_PIX}*

Após efetuar o pagamento, favor enviar o comprovante por aqui. Obrigado!`,
    is_active: true,
    active: true,
    is_automatic: true,
    channel: 'WHATSAPP',
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl_before_1d',
    name: 'Vence Amanhã (1 Dia Antes)',
    title: 'Vence Amanhã (1 Dia Antes)',
    category: 'BEFORE_DUE',
    days_offset: -1,
    description: 'Lembrete para a véspera do vencimento para evitar encargos.',
    message: `Olá, {PRIMEIRO_NOME}! Tudo bem? ⏳

Lembramos que a sua parcela *#{NUMERO_PARCELA}* vence *AMANHÃ ({DATA_VENCIMENTO})*.

💰 *Valor:* *{VALOR_PARCELA}*
🔑 *Chave PIX:* *{CHAVE_PIX}* ({NOME_EMPRESA})

Evite encargos e multas realizando o pagamento até o vencimento. Agradecemos a preferência!`,
    is_active: true,
    active: true,
    is_automatic: true,
    channel: 'WHATSAPP',
    created_at: '2026-01-01T00:00:00.000Z',
  },

  // 🔵 DIA DO VENCIMENTO
  {
    id: 'tpl_due_today',
    name: 'Vencimento Hoje (Cobrança Pontual)',
    title: 'Vencimento Hoje (Cobrança Pontual)',
    category: 'DUE_TODAY',
    days_offset: 0,
    description: 'Cobrança pontual no dia exato do vencimento da parcela.',
    message: `Olá, {NOME_CLIENTE}! 📅

Hoje (*{DATA_VENCIMENTO}*) é o dia do vencimento da sua parcela *#{NUMERO_PARCELA}* (Contrato *{NUMERO_CONTRATO}*).

📌 *Detalhes para Pagamento:*
• Valor: *{VALOR_PARCELA}*
• Chave PIX: *{CHAVE_PIX}*
• Favorecido: *{NOME_EMPRESA}*

Assim que realizar o pagamento, nos envie o comprovante para confirmação imediata. Tenha um ótimo dia!`,
    is_active: true,
    active: true,
    is_automatic: true,
    channel: 'WHATSAPP',
    created_at: '2026-01-01T00:00:00.000Z',
  },

  // 🟡 PÓS-VENCIMENTO (ATRASO INICIAL)
  {
    id: 'tpl_after_1d',
    name: '1º Dia de Atraso (Cobrança Amigável)',
    title: '1º Dia de Atraso (Cobrança Amigável)',
    category: 'AFTER_DUE',
    days_offset: 1,
    description: 'Contato amigável de primeiro dia de atraso para identificar imprevisto.',
    message: `Olá, {PRIMEIRO_NOME}! Tudo bem? ⚠️

Identificamos que a parcela *#{NUMERO_PARCELA}* que venceu ontem (*{DATA_VENCIMENTO}*) ainda consta em aberto em nosso sistema.

📊 *Valor:* *{VALOR_TOTAL_ATUALIZADO}*
🔑 *Chave PIX:* *{CHAVE_PIX}* ({NOME_EMPRESA})

Houve algum imprevisto? Por favor, efetue a regularização e envie o comprovante. Caso já tenha pago, desconsidere esta mensagem!`,
    is_active: true,
    active: true,
    is_automatic: true,
    channel: 'WHATSAPP',
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl_after_3d',
    name: '3 Dias de Atraso (Demonstrativo Atualizado)',
    title: '3 Dias de Atraso (Demonstrativo Atualizado)',
    category: 'AFTER_DUE',
    days_offset: 3,
    description: 'Cobrança após 3 dias com demonstrativo de juros e multa.',
    message: `Olá, {NOME_CLIENTE}! ⚠️

Constatamos uma pendência de *{DIAS_ATRASO} dias de atraso* na parcela *#{NUMERO_PARCELA}* (Contrato *{NUMERO_CONTRATO}*), vencida em *{DATA_VENCIMENTO}*.

📊 *Demonstrativo Atualizado:*
• Valor Original: {VALOR_PARCELA}
• Multa / Juros: {VALOR_MULTA} + {VALOR_JUROS}
• *Total Atualizado:* *{VALOR_TOTAL_ATUALIZADO}*

📌 *Chave PIX:* *{CHAVE_PIX}* ({NOME_EMPRESA})

Solicitamos a quitação para evitar o acúmulo de encargos diários. Aguardo seu comprovante!`,
    is_active: true,
    active: true,
    is_automatic: true,
    channel: 'WHATSAPP',
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl_after_7d',
    name: '7 Dias de Atraso (Aviso de Pendência)',
    title: '7 Dias de Atraso (Aviso de Pendência)',
    category: 'AFTER_DUE',
    days_offset: 7,
    description: 'Cobrança firme com 1 semana de atraso e valor consolidado.',
    message: `Prezado(a) {NOME_CLIENTE}, ⚠️

Sua parcela *#{NUMERO_PARCELA}* referente ao Contrato *{NUMERO_CONTRATO}* acumula *{DIAS_ATRASO} dias em atraso*.

💰 *Valor Total com Encargos:* *{VALOR_TOTAL_ATUALIZADO}*
🔑 *Chave PIX:* *{CHAVE_PIX}*

Pedimos que regularize seu débito hoje mesmo para manter seu crédito ativo e evitar novas taxas. Entre em contato para alinharmos!`,
    is_active: true,
    active: true,
    is_automatic: true,
    channel: 'WHATSAPP',
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl_after_15d',
    name: '15 Dias de Atraso (Aviso Importante)',
    title: '15 Dias de Atraso (Aviso Importante)',
    category: 'AFTER_DUE',
    days_offset: 15,
    description: 'Aviso importante sobre 15 dias de atraso antes de análise restritiva.',
    message: `🚨 *AVISO DE REGULARIZAÇÃO FINANCEIRA*

Prezado(a) {NOME_CLIENTE},

Seu contrato *{NUMERO_CONTRATO}* está com a parcela *#{NUMERO_PARCELA}* pendente há *{DIAS_ATRASO} dias*.

• Vencimento Original: {DATA_VENCIMENTO}
• Valor Total Atualizado: *{VALOR_TOTAL_ATUALIZADO}*
• Chave PIX: *{CHAVE_PIX}* ({NOME_EMPRESA})

Solicitamos contato imediato para formalizarmos a quitação ou negociação antes de encaminharmos o cadastro para análise restritiva.`,
    is_active: true,
    active: true,
    is_automatic: true,
    channel: 'WHATSAPP',
    created_at: '2026-01-01T00:00:00.000Z',
  },

  // 🔴 COBRANÇA AVANÇADA / EXTRAJUDICIAL
  {
    id: 'tpl_adv_30d',
    name: '30+ Dias de Atraso (Notificação Extrajudicial)',
    title: '30+ Dias de Atraso (Notificação Extrajudicial)',
    category: 'ADVANCED',
    days_offset: 30,
    description: 'Notificação extrajudicial formal para atrasos de 30+ dias.',
    message: `⚖️ *NOTIFICAÇÃO EXTRAJUDICIAL DE COBRANÇA*

NOTIFICADO(A): {NOME_CLIENTE} (CPF: {CPF_CLIENTE})
CONTRATO: {NUMERO_CONTRATO} | PARCELA: #{NUMERO_PARCELA}
DIAS EM MORA: *{DIAS_ATRASO} DIAS*

Informamos que, esgotadas as tentativas amigáveis, o débito no montante de *{VALOR_TOTAL_ATUALIZADO}* encontra-se em fase de cobrança extrajudicial.

📌 *DADOS PARA QUITAÇÃO IMEDIATA:*
• Chave PIX: *{CHAVE_PIX}*
• Favorecido: *{NOME_EMPRESA}*

Para evitar medidas judiciais cabíveis e negativação cadastral, realize o pagamento ou responda a esta notificação no prazo impreterível de 24 horas.`,
    is_active: true,
    active: true,
    is_automatic: false,
    channel: 'WHATSAPP',
    created_at: '2026-01-01T00:00:00.000Z',
  },

  // 🧾 PAGAMENTO, RECIBO & QUITAÇÃO
  {
    id: 'tpl_pay_received',
    name: 'Confirmação de Pagamento Recebido',
    title: 'Confirmação de Pagamento Recebido',
    category: 'PAYMENT',
    description: 'Confirmação e agradecimento por pagamento integral da parcela.',
    message: `✅ *PAGAMENTO CONFIRMADO - {NOME_EMPRESA}*

Olá, {NOME_CLIENTE}! Recebemos o seu pagamento referente à parcela *#{NUMERO_PARCELA}* do Contrato *{NUMERO_CONTRATO}*.

• Valor Pago: *{VALOR_PAGO}*
• Data: *{DATA_PAGAMENTO}*

Sua parcela já foi baixada com sucesso. Muito obrigado pela pontualidade e confiança!`,
    is_active: true,
    active: true,
    is_automatic: true,
    channel: 'WHATSAPP',
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl_pay_partial',
    name: 'Comprovante de Pagamento Parcial',
    title: 'Comprovante de Pagamento Parcial',
    category: 'PAYMENT',
    description: 'Comprovante de pagamento parcial com saldo devedor restante.',
    message: `📄 *COMPROVANTE DE PAGAMENTO PARCIAL*

Olá, {NOME_CLIENTE}! Confirmamos a entrada do seu pagamento parcial na parcela *#{NUMERO_PARCELA}*.

• Valor Original: {VALOR_PARCELA}
• Valor Pago: *{VALOR_PAGO}*
• *Saldo Restante:* *{SALDO_RESTANTE}*

Agradecemos o pagamento. O saldo restante segue registrado e poderá ser quitado na chave PIX: *{CHAVE_PIX}*.`,
    is_active: true,
    active: true,
    is_automatic: true,
    channel: 'WHATSAPP',
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl_pay_settlement',
    name: 'Termo de Quitação Total de Contrato',
    title: 'Termo de Quitação Total de Contrato',
    category: 'PAYMENT',
    description: 'Declaração formal de quitação total de todas as parcelas do empréstimo.',
    message: `🎉 *TERMO DE QUITAÇÃO DE CONTRATO*

Prezado(a) {NOME_CLIENTE},

Temos a satisfação de informar que o seu Contrato *{NUMERO_CONTRATO}* foi *TOTALMENTE QUITADO* em *{DATA_PAGAMENTO}*.

Não constam mais pendências financeiras vinculadas a este contrato junto à *{NOME_EMPRESA}*.

Agradecemos imensamente pela parceria e pontualidade. Seu limite de crédito continua aprovado para futuras operações! 🤝`,
    is_active: true,
    active: true,
    is_automatic: false,
    channel: 'WHATSAPP',
    created_at: '2026-01-01T00:00:00.000Z',
  },
];

/**
 * 3. Configurações Padrão de Automação
 */
export const DEFAULT_AUTOMATION_SETTINGS: CollectionAutomationSettings = {
  is_active: true,
  send_start_time: '08:00',
  send_end_time: '18:00',
  allowed_weekdays: [1, 2, 3, 4, 5], // Seg a Sex
  skip_if_paid: true,
  prevent_duplicate_days: 1,
  auto_signature: true,
  signature_text: `\n\nAtenciosamente,\n*{NOME_EMPRESA}*`,
  include_pix_details: true,
  include_pix_copy_paste: false,
  rules: [
    { id: 'r_before_7d', days_offset: -7, label: '7 dias antes', category: 'BEFORE_DUE', enabled: true, template_id: 'tpl_before_7d' },
    { id: 'r_before_3d', days_offset: -3, label: '3 dias antes', category: 'BEFORE_DUE', enabled: true, template_id: 'tpl_before_3d' },
    { id: 'r_before_1d', days_offset: -1, label: '1 dia antes', category: 'BEFORE_DUE', enabled: true, template_id: 'tpl_before_1d' },
    { id: 'r_due_today', days_offset: 0, label: 'No vencimento', category: 'DUE_TODAY', enabled: true, template_id: 'tpl_due_today' },
    { id: 'r_after_1d', days_offset: 1, label: '1 dia depois', category: 'AFTER_DUE', enabled: true, template_id: 'tpl_after_1d' },
    { id: 'r_after_3d', days_offset: 3, label: '3 dias depois', category: 'AFTER_DUE', enabled: true, template_id: 'tpl_after_3d' },
    { id: 'r_after_5d', days_offset: 5, label: '5 dias depois', category: 'AFTER_DUE', enabled: false, template_id: 'tpl_after_3d' },
    { id: 'r_after_7d', days_offset: 7, label: '7 dias depois', category: 'AFTER_DUE', enabled: true, template_id: 'tpl_after_7d' },
    { id: 'r_after_15d', days_offset: 15, label: '15 dias depois', category: 'AFTER_DUE', enabled: true, template_id: 'tpl_after_15d' },
    { id: 'r_after_30d', days_offset: 30, label: '30 dias depois', category: 'ADVANCED', enabled: true, template_id: 'tpl_adv_30d' },
  ],
};

/**
 * 4. Contexto de Substituição de Variáveis com Dados Reais
 */
export interface VariableReplacementContext {
  clientName?: string;
  clientCpf?: string;
  clientPhone?: string;
  contractNumber?: string;
  installmentNumber?: number;
  totalInstallments?: number;
  dueDate?: string;
  installmentAmount?: number;
  totalDue?: number;
  daysOverdue?: number;
  dailyFine?: number;
  monthlyInterest?: number;
  amountPaid?: number;
  remainingBalance?: number;
  paymentDate?: string;
  pixKey?: string;
  pixKeyType?: string;
  pixMerchantName?: string;
  pixMerchantCity?: string;
  companyName?: string;
  companyPhone?: string;
  paymentLink?: string;
  includeSignature?: boolean;
  signatureText?: string;
}

/**
 * Extrai o contexto real a partir das entidades do sistema
 */
export function buildVariableContext(
  inst?: Installment | null,
  loan?: Loan | null,
  overdueSettings?: OverdueSettings,
  company?: CompanySettings,
  client?: any
): VariableReplacementContext {
  const cName = loan?.client_name || client?.name || 'Cliente';
  const cPhone = loan?.client_phone || client?.phone || client?.whatsapp || '';
  const cCpf = loan?.client_cpf || client?.cpf || '';

  const totalInsts = loan?.installments?.length || loan?.months || 1;
  const instNum = inst?.number || 1;
  const dueDate = inst?.due_date || '';

  const baseAmount = safeNumber(inst?.amount || loan?.monthly_payment || 0);
  const paidAmount = safeNumber(inst?.paid_amount || 0);

  // Utiliza os cálculos reais do sistema
  let daysOverdue = 0;
  let fineAmount = 0;
  let interestAmount = 0;
  let totalDue = baseAmount;

  if (inst && overdueSettings && loan) {
    const calc = calculateInstallmentOverdue(inst, overdueSettings, undefined, loan);
    daysOverdue = calc.daysOverdue;
    fineAmount = calc.dailyFineTotal;
    interestAmount = calc.monthlyInterestTotal;
    totalDue = calc.totalDue;
  } else if (inst?.computed_total_due) {
    totalDue = inst.computed_total_due;
    daysOverdue = inst.computed_days_overdue || 0;
    fineAmount = inst.computed_daily_fine || 0;
    interestAmount = inst.computed_monthly_interest || 0;
  }

  const remainingBalance = Math.max(0, totalDue - paidAmount);

  const pixKey = company?.pix_key || company?.whatsapp_templates?.pix_key || 'financeiro@alfajuros.com.br';
  const companyName = company?.company_name || 'AlfaJuros';
  const companyPhone = company?.whatsapp || company?.phone || '(11) 99999-9999';

  return {
    clientName: cName,
    clientCpf: cCpf,
    clientPhone: cPhone,
    contractNumber: loan?.contract_number || 'CTR-0001',
    installmentNumber: instNum,
    totalInstallments: totalInsts,
    dueDate: dueDate ? formatDateBR(dueDate) : formatDateBR(new Date().toISOString()),
    installmentAmount: baseAmount,
    totalDue: totalDue,
    daysOverdue: daysOverdue,
    dailyFine: fineAmount,
    monthlyInterest: interestAmount,
    amountPaid: paidAmount,
    remainingBalance: remainingBalance,
    paymentDate: inst?.paid_at ? formatDateBR(inst.paid_at) : formatDateBR(new Date().toISOString()),
    pixKey: pixKey,
    pixMerchantName: companyName,
    pixMerchantCity: company?.address?.split('-')[0]?.trim() || 'BRASILIA',
    companyName: companyName,
    companyPhone: companyPhone,
  };
}

/**
 * 5. Substituição de Variáveis no Texto da Mensagem
 */
export function replaceDynamicVariables(
  templateText: string,
  context: VariableReplacementContext
): string {
  if (!templateText) return '';

  let text = templateText;

  const clientName = (context.clientName || 'Cliente').trim();
  const firstName = clientName.split(' ')[0] || clientName;

  // Gerar PIX Copia e Cola sob demanda se houver a tag
  let pixCopyPaste = '';
  if (text.includes('{PIX_COPIA_E_COLA}') && context.pixKey) {
    try {
      pixCopyPaste = generatePixCopyAndPaste({
        pixKey: context.pixKey,
        merchantName: context.pixMerchantName || context.companyName,
        merchantCity: context.pixMerchantCity,
        amount: context.totalDue && context.totalDue > 0 ? context.totalDue : undefined,
        txId: context.contractNumber?.replace(/[^a-zA-Z0-9]/g, '').substring(0, 20) || 'COBRANCA',
        description: `Parcela ${context.installmentNumber}`,
      });
    } catch {
      pixCopyPaste = context.pixKey;
    }
  }

  // Substituições Dinâmicas
  text = text.replace(/\{NOME_CLIENTE\}/g, clientName);
  text = text.replace(/\{PRIMEIRO_NOME\}/g, firstName);
  text = text.replace(/\{CPF_CLIENTE\}/g, context.clientCpf || '---');
  text = text.replace(/\{TELEFONE_CLIENTE\}/g, context.clientPhone || '---');

  text = text.replace(/\{NUMERO_CONTRATO\}/g, context.contractNumber || '---');
  text = text.replace(/\{NUMERO_PARCELA\}/g, String(context.installmentNumber || '1'));
  text = text.replace(/\{TOTAL_PARCELAS\}/g, String(context.totalInstallments || '1'));
  text = text.replace(/\{DATA_VENCIMENTO\}/g, context.dueDate || '---');
  text = text.replace(/\{DATA_ATUAL\}/g, formatDateBR(new Date().toISOString()));

  text = text.replace(/\{VALOR_PARCELA\}/g, formatCurrencyBRL(context.installmentAmount || 0));
  text = text.replace(/\{VALOR_TOTAL_ATUALIZADO\}/g, formatCurrencyBRL(context.totalDue || 0));
  text = text.replace(/\{DIAS_ATRASO\}/g, String(context.daysOverdue || 0));
  text = text.replace(/\{VALOR_MULTA\}/g, formatCurrencyBRL(context.dailyFine || 0));
  text = text.replace(/\{VALOR_JUROS\}/g, formatCurrencyBRL(context.monthlyInterest || 0));

  text = text.replace(/\{VALOR_PAGO\}/g, formatCurrencyBRL(context.amountPaid || 0));
  text = text.replace(/\{SALDO_RESTANTE\}/g, formatCurrencyBRL(context.remainingBalance || 0));
  text = text.replace(/\{DATA_PAGAMENTO\}/g, context.paymentDate || formatDateBR(new Date().toISOString()));

  text = text.replace(/\{CHAVE_PIX\}/g, context.pixKey || '00.000.000/0001-00');
  text = text.replace(/\{PIX_COPIA_E_COLA\}/g, pixCopyPaste || context.pixKey || '');
  text = text.replace(/\{LINK_PAGAMENTO\}/g, context.paymentLink || '---');

  text = text.replace(/\{NOME_EMPRESA\}/g, context.companyName || 'AlfaJuros');
  text = text.replace(/\{TELEFONE_EMPRESA\}/g, context.companyPhone || '---');

  // Assinatura Automática
  if (context.includeSignature && context.signatureText) {
    const signature = replaceDynamicVariables(context.signatureText, {
      ...context,
      includeSignature: false,
    });
    text += signature;
  }

  return text;
}

/**
 * 6. Validação de Mensagem e Variáveis
 */
export function validateTemplateMessage(message: string): {
  isValid: boolean;
  unknownVariables: string[];
  errorMessage?: string;
} {
  if (!message || !message.trim()) {
    return { isValid: false, unknownVariables: [], errorMessage: 'A mensagem não pode ficar vazia.' };
  }

  const validTags = new Set(DYNAMIC_VARIABLES.map((v) => v.tag));
  const foundTags = message.match(/\{[A-Z0-9_]+\}/g) || [];
  const unknownVariables: string[] = [];

  foundTags.forEach((tag) => {
    if (!validTags.has(tag)) {
      unknownVariables.push(tag);
    }
  });

  if (unknownVariables.length > 0) {
    return {
      isValid: false,
      unknownVariables,
      errorMessage: `Variável(is) não reconhecida(s): ${unknownVariables.join(', ')}. Use apenas variáveis disponíveis no painel.`,
    };
  }

  return { isValid: true, unknownVariables: [] };
}

/**
 * 7. Armazenamento Local Isolado por userId (UUID autenticado) para Central de Cobranças
 */
export const COLLECTION_STORAGE_KEYS = {
  TEMPLATES: 'fortecred_collection_templates',
  AUTOMATION: 'fortecred_collection_automation',
  PIX: 'fortecred_collection_pix',
};

const COLLECTION_ENTITY_MAP: Record<string, TenantCacheEntity> = {
  fortecred_collection_templates: 'collection_templates',
  fortecred_collection_automation: 'collection_automation',
  fortecred_collection_pix: 'collection_pix',
};

export function getScopedKey(baseKey: string, userId?: string | null): string | null {
  if (!isValidTenantUserId(userId)) return null;
  const entity = COLLECTION_ENTITY_MAP[baseKey];
  if (!entity) return null;
  return getTenantStorageKey(entity, userId);
}

export function loadStoredTemplates(userId?: string | null): CollectionTemplate[] {
  if (!isValidTenantUserId(userId)) {
    return DEFAULT_COLLECTION_TEMPLATES;
  }
  try {
    const parsed = readTenantObjectCache<any[]>('collection_templates', userId, []);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((t: any) => {
        const canonicalId = fromCloudTemplateId(t.id) || t.id;
        const defaultMatch = DEFAULT_COLLECTION_TEMPLATES.find((dt) => dt.id === canonicalId);
        const title = t.title || t.name || defaultMatch?.title || defaultMatch?.name || getTemplateTitle(t);
        const name = t.name || t.title || title;
        return {
          ...defaultMatch,
          ...t,
          id: canonicalId,
          title,
          name,
          active: t.active !== undefined ? t.active : (t.is_active !== undefined ? t.is_active : true),
          is_active: t.is_active !== undefined ? t.is_active : (t.active !== undefined ? t.active : true),
        };
      });
    }
  } catch (e) {
    console.warn('Erro ao carregar templates do localStorage:', e);
  }
  return DEFAULT_COLLECTION_TEMPLATES;
}

export function saveStoredTemplates(templates: CollectionTemplate[], userId?: string | null): void {
  if (!isValidTenantUserId(userId)) return;
  try {
    writeTenantObjectCache('collection_templates', userId, templates);
  } catch (e) {
    console.warn('Erro ao salvar templates no localStorage:', e);
  }
}

export function loadStoredAutomationSettings(userId?: string | null): CollectionAutomationSettings {
  if (!isValidTenantUserId(userId)) {
    return DEFAULT_AUTOMATION_SETTINGS;
  }
  try {
    const parsed = readTenantObjectCache<Partial<CollectionAutomationSettings> | null>(
      'collection_automation',
      userId,
      null
    );
    if (parsed && typeof parsed === 'object') {
      return {
        ...DEFAULT_AUTOMATION_SETTINGS,
        ...parsed,
        rules: parsed.rules || DEFAULT_AUTOMATION_SETTINGS.rules,
      };
    }
  } catch (e) {
    console.warn('Erro ao carregar automações do localStorage:', e);
  }
  return DEFAULT_AUTOMATION_SETTINGS;
}

export function saveStoredAutomationSettings(
  settings: CollectionAutomationSettings,
  userId?: string | null
): void {
  if (!isValidTenantUserId(userId)) return;
  try {
    writeTenantObjectCache('collection_automation', userId, settings);
  } catch (e) {
    console.warn('Erro ao salvar automações no localStorage:', e);
  }
}
