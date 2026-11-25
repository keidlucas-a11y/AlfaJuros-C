export type RoleType = 'ADMIN' | 'GERENTE' | 'OPERADOR' | 'COBRADOR';

export type LoanStatus = 'EM_ANALISE' | 'APROVADO' | 'QUITADO' | 'REJEITADO' | 'CANCELADO' | 'PERDA' | 'RENEGOCIADO';

export type InstallmentStatus = 'EM_ABERTO' | 'PAGA' | 'PARCIAL' | 'ATRASADA' | 'CANCELADA';

export type RiskClass = 'BAIXO_RISCO' | 'MEDIO_RISCO' | 'ALTO_RISCO';

export interface AuditLog {
  id: string;
  user_email: string;
  user_name?: string;
  action: string;
  category?: 'CLIENTES' | 'EMPRESTIMOS' | 'PAGAMENTOS' | 'CAIXA' | 'BRIQUE' | 'COBRANCA' | 'SISTEMA';
  target_id?: string;
  target_name?: string;
  details: string;
  created_at: string;
}

export interface ClientDocument {
  id: string;
  name: string;
  type: string;
  url: string;
  created_at: string;
}

export interface PersonalReference {
  id: string;
  name: string;
  relationship: string;
  phone: string;
}

export type ClientStatus = 'ATIVO' | 'INATIVO' | 'BLOQUEADO';

export interface ClientProfile {
  id: string;
  name: string;
  cpf: string;
  rg?: string;
  birth_date?: string;
  gender?: string;
  marital_status?: string;
  profession?: string;
  monthly_income: number;
  mother_name?: string;
  father_name?: string;
  // Contato
  phone: string;
  whatsapp?: string;
  email: string;
  // Endereço
  cep?: string;
  street?: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  // Financeiro
  bank?: string;
  agency?: string;
  account?: string;
  pix_key?: string;
  credit_limit: number;
  internal_score: number; // 0 a 1000
  risk_class: RiskClass;
  status?: ClientStatus;
  observations?: string;
  commercial_reference?: string;
  personal_reference_text?: string;
  references?: PersonalReference[];
  documents?: ClientDocument[];
  created_at: string;
}

export interface OverdueSettings {
  daily_fine: number; // ex: R$ 10,00 por dia
  daily_fine_amount?: number; // compatibilidade
  monthly_interest: number; // ex: 35% ao mês
  monthly_interest_rate?: number; // compatibilidade
  days_per_month: number; // ex: 30 dias
  grace_period_days?: number;
  apply_daily_fine: boolean;
  apply_monthly_interest: boolean;
  interest_calculation_base: 'ORIGINAL' | 'BALANCE' | 'RESTANTE';
}

export interface WhatsAppMessageTemplates {
  pix_key?: string;
  due_reminder_template?: string;
  overdue_friendly_template?: string;
  overdue_notice_template?: string;
  receipt_template?: string;
}

export interface CompanySettings {
  company_name: string;
  cnpj: string;
  address: string;
  phone: string;
  whatsapp: string;
  email: string;
  logo_url?: string;
  pix_key?: string;
  whatsapp_templates?: WhatsAppMessageTemplates;
  overdue: OverdueSettings;
}

export type PaymentOptionType =
  | 'TOTAL'
  | 'APENAS_JUROS'
  | 'APENAS_MULTA'
  | 'MULTA_E_JUROS'
  | 'PARCIAL'
  | 'QUITACAO_ANTECIPADA';

export type PaymentMethod = 'PIX' | 'DINHEIRO' | 'TRANSFERENCIA' | 'DEBITO' | 'CREDITO' | string;

export interface Installment {
  id: string;
  loan_id: string;
  number: number;
  installment_number?: number;
  due_date: string; // YYYY-MM-DD
  amount: number; // Valor original da parcela
  paid_amount: number; // Quanto já foi pago do principal
  status: InstallmentStatus;
  paid_at?: string;
  payment_method?: PaymentMethod;
  last_fine_paid_date?: string; // Data em que a multa por atraso foi zerada/paga (YYYY-MM-DD)
  fine_paid_amount?: number; // Total acumulado de multa diária efetivamente paga
  fine_paid_days?: number; // Quantidade de dias de multa efetivamente pagos
  fine_waived_days?: number; // Quantidade de dias de multa isentados (sem entrada financeira)
  fine_waived_amount?: number; // Valor total de multa isentada (apenas registro/auditoria, não entra no lucro)
  fine_waived_at?: string; // Data/hora da última isenção de multa
  interest_paid_amount?: number; // Total acumulado de juros de rolagem/renovação quitados
  // Memória de cálculo calculada dinamicamente
  computed_days_overdue?: number;
  computed_daily_fine?: number;
  computed_monthly_interest?: number;
  computed_total_due?: number;
  deleted_at?: string;
  deleted_by?: string;
  deletion_reason?: string;
}

export interface PaymentRecord {
  id: string;
  receipt_number?: string;
  contract_number?: string;
  loan_id?: string;
  installment_id?: string;
  installment_number?: number;
  client_name: string;
  client_cpf?: string;
  client_phone?: string;
  amount?: number; // Compatibilidade com recibos
  amount_paid?: number;
  principal_paid?: number;
  fine_paid?: number;
  interest_paid?: number;
  fine_days_cleared?: number;
  daily_fine_rate?: number;
  payment_type?: PaymentOptionType;
  payment_method: PaymentMethod;
  payment_date: string;
  operator_email?: string;
  notes?: string;
  is_reversed?: boolean;
  reversal_reason?: string;
  reversed_at?: string;
  deleted_at?: string;
  deleted_by?: string;
  deletion_reason?: string;
}

export interface CollectionAttempt {
  id: string;
  client_id: string;
  client_name: string;
  loan_id: string;
  installment_number: number;
  contact_type: 'WHATSAPP' | 'LIGACAO' | 'VISITA' | 'EMAIL';
  result: string;
  payment_promise_date?: string;
  notes: string;
  operator_email: string;
  created_at: string;
}

export interface CollectionLog {
  id: string;
  user_id?: string;
  client_id?: string;
  client_name: string;
  client_phone?: string;
  contract_number?: string;
  loan_id?: string;
  installment_id?: string;
  installment_number?: number;
  template_id?: string;
  template_name?: string;
  template_category?: string;
  message_template?: string;
  channel?: string;
  contact_type: 'WHATSAPP' | 'LIGACAO' | 'VISITA' | 'EMAIL' | 'SMS';
  status?: 'ENVIADA' | 'PENDENTE' | 'FALHOU' | 'CANCELADA';
  agent_email: string;
  message_sent?: string;
  notes: string;
  error_message?: string;
  total_due_at_send?: number;
  days_overdue_at_send?: number;
  promised_payment_date?: string;
  created_at: string;
  deleted_at?: string;
  deleted_by?: string;
  deletion_reason?: string;
}

export interface Loan {
  id: string;
  contract_number: string;
  client_id: string;
  client_name: string;
  client_cpf: string;
  client_document?: string;
  client_email?: string;
  client_phone: string;
  requested_amount: number;
  released_amount: number;
  amount?: number;
  total_amount?: number;
  interest_rate: number; // % ao mês
  months: number;
  total_installments?: number;
  periodicity: 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL';
  payment_frequency?: 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL' | string;
  interest_type?: 'PRICE' | 'SIMPLES' | 'COMPOSTO' | 'SAC';
  total_payable: number;
  monthly_payment: number;
  status: LoanStatus;
  purpose: string;
  created_at: string;
  updated_at?: string;
  issue_date?: string;
  operator_email?: string;
  // Encargos específicos do contrato
  overdue_daily_fine?: number;
  overdue_monthly_interest?: number;
  installments?: Installment[];
  observations?: string;
  loss_reason?: string;
  loss_date?: string;
  start_date?: string;
  // Campos de Acordo / Renegociação de Dívidas
  is_agreement?: boolean; // Verdadeiro se este contrato for um acordo de renegociação
  original_loan_id?: string; // ID do empréstimo original renegociado
  original_contract_number?: string; // Número do contrato original renegociado
  agreement_date?: string; // Data da celebração do acordo
  agreement_total_amount?: number;
  agreement_down_payment?: number;
  agreement_installments_count?: number;
  original_debt_amount?: number; // Dívida total anterior atualizada na data do acordo
  capital_in_circulation?: number; // Capital principal próprio na rua definido para o acordo (alimenta o indicador Capital Girando)
  agreement_notes?: string; // Observações específicas do acordo
  renegotiated_at?: string; // Data em que o contrato original foi substituído por acordo
  renegotiated_to_agreement_id?: string; // ID do contrato de acordo gerado
  renegotiated_to_loan_id?: string; // Compatibilidade com renegociação legada
  renegotiated_to_contract_number?: string; // Número do contrato de acordo gerado
  deleted_at?: string;
  deleted_by?: string;
  deletion_reason?: string;
}

export interface CashTransaction {
  id: string;
  type: 'ENTRADA' | 'SAIDA';
  category: 'PAGAMENTO_PARCELA' | 'EMPRESTIMO_LIBERADO' | 'DESPESA' | 'APORTE' | 'COMPRA_ESTOQUE_BRIQUE' | 'VENDA_PRODUTO_BRIQUE' | 'OUTROS' | string;
  amount: number;
  description: string;
  date: string;
  operator_email: string;
  origin?: 'EMPRESTIMO' | 'BRIQUE';
  loan_id?: string;
  product_id?: string;
  sale_id?: string;
  client_id?: string;
  client_name?: string;
  payment_method?: string;
  deleted_at?: string;
  deleted_by?: string;
  deletion_reason?: string;
}

export type BriqueProductStatus = 'EM_ESTOQUE' | 'VENDIDO' | 'PARCIALMENTE_VENDIDO' | 'RESERVADO' | 'CANCELADO';

export interface BriqueProduct {
  id: string;
  code: string; // ex: BRQ-001
  name: string;
  category: string;
  quantity: number; // Quantidade original comprada
  stock_quantity: number; // Quantidade atual em estoque
  sold_quantity: number; // Quantidade vendida
  purchase_date: string; // YYYY-MM-DD
  unit_purchase_price: number; // Valor de compra unitário
  freight_cost: number; // Frete total da compra
  other_expenses: number; // Outras despesas da compra
  total_cost: number; // (unit_purchase_price * quantity) + freight_cost + other_expenses
  unit_real_cost: number; // total_cost / quantity
  target_unit_sale_price: number; // Valor de venda unitário desejado
  expected_profit: number; // (target_unit_sale_price * quantity) - total_cost
  profit_margin_percent: number; // (expected_profit / total_cost) * 100
  supplier?: string;
  notes?: string;
  image_url?: string;
  status: BriqueProductStatus;
  created_at: string;
  updated_at?: string;
}

export interface BriqueSaleInstallment {
  id: string;
  sale_id: string;
  number: number;
  due_date: string; // YYYY-MM-DD
  amount: number; // Valor da parcela
  paid_amount: number; // Valor já pago
  status: 'EM_ABERTO' | 'PAGA' | 'PARCIAL' | 'ATRASADA' | 'CANCELADA';
  paid_at?: string;
  payment_method?: string;
  notes?: string;
}

export interface BriqueSale {
  id: string;
  product_id: string;
  product_name: string;
  product_code: string;
  quantity_sold: number;
  sale_date: string; // YYYY-MM-DD
  unit_sale_price: number;
  discount: number;
  seller_freight: number; // Frete pago pelo vendedor na venda
  other_sale_expenses: number; // Outras despesas da venda
  payment_method: string;
  payment_type?: 'A_VISTA' | 'PARCELADO'; // À vista ou parcelado
  down_payment?: number; // Valor da entrada
  down_payment_method?: string; // Forma de pagamento da entrada
  installments_count?: number; // Qtd de parcelas
  interest_rate?: number; // Taxa de acréscimo / juros (%)
  periodicity?: 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL';
  client_id?: string;
  client_name: string;
  client_phone?: string;
  installments?: BriqueSaleInstallment[];
  notes?: string;
  total_revenue: number; // (quantity_sold * unit_sale_price) - discount + juros parcelamento se houver
  proportional_cost: number; // quantity_sold * unit_real_cost
  gross_profit: number; // total_revenue - proportional_cost
  net_profit: number; // gross_profit - seller_freight - other_sale_expenses
  status: 'CONCLUIDA' | 'CANCELADA';
  created_at: string;
}

export type NotificationType =
  | 'DUE_REMINDER'
  | 'DUE_TODAY'
  | 'PAYMENT_CONFIRMATION'
  | 'INSTALLMENT_OVERDUE'
  | 'INSTALLMENT_OVERDUE_REPEAT'
  | 'PROPOSAL_NEW'
  | 'PROPOSAL_PENDING'
  | 'PROPOSAL_APPROVED'
  | 'PROPOSAL_REJECTED'
  | 'LOAN_NEW'
  | 'LOAN_APPROVED'
  | 'LOAN_CREATED'
  | 'LOAN_NEAR_DUE'
  | 'LOAN_OVERDUE'
  | 'PAYMENT_RECEIVED'
  | 'PAYMENT_PARTIAL'
  | 'PAYMENT_OVERDUE'
  | 'FINE_GENERATED'
  | 'INTEREST_GENERATED'
  | 'SYSTEM';

export type NotificationCategory = 'PARCELAS' | 'PAGAMENTOS' | 'ATRASOS' | 'PROPOSTAS' | 'SISTEMA';

export interface AppNotification {
  id: string;
  user_id?: string;
  type: NotificationType;
  category: NotificationCategory;
  title: string;
  message: string;
  entity_type?: 'LOAN' | 'INSTALLMENT' | 'CLIENT' | 'PAYMENT' | 'PROPOSAL';
  entity_id?: string;
  is_read: boolean;
  dedup_key: string;
  created_at: string;
  read_at?: string;
  metadata?: Record<string, any>;
}

export interface NotificationSettings {
  id?: string;
  user_id?: string;
  // Parcelas
  due_reminder_enabled: boolean;
  due_reminder_days_before: number;
  due_today_enabled: boolean;
  payment_confirmation_enabled: boolean;
  installment_overdue_enabled: boolean;
  installment_overdue_repeat_enabled: boolean;
  installment_overdue_repeat_every_days: number;

  // Propostas
  proposal_new_enabled: boolean;
  proposal_pending_enabled: boolean;
  proposal_pending_first_days: number;
  proposal_pending_repeat_every_days: number;
  proposal_approved_enabled: boolean;
  proposal_rejected_enabled: boolean;

  // Empréstimos
  loan_new_enabled: boolean;
  loan_approved_enabled: boolean;
  loan_created_enabled: boolean;
  loan_near_due_enabled: boolean;
  loan_overdue_enabled: boolean;

  // Financeiras
  payment_received_enabled: boolean;
  payment_partial_enabled: boolean;
  payment_overdue_enabled: boolean;
  fine_generated_enabled: boolean;
  interest_generated_enabled: boolean;

  // Programação e Regras
  start_time: string; // "08:00"
  end_time: string; // "20:00"
  weekend_enabled: boolean;
  retention_days: number; // ex: 30 dias

  created_at?: string;
  updated_at?: string;
}

