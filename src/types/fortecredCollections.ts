import { Installment, Loan, ClientProfile, OverdueSettings, CompanySettings } from './fortecred';

export type CollectionCategory =
  | 'BEFORE_DUE'
  | 'DUE_TODAY'
  | 'AFTER_DUE'
  | 'ADVANCED'
  | 'PAYMENT'
  | 'CUSTOM';

export type CollectionChannel = 'WHATSAPP' | 'SMS' | 'EMAIL' | 'LIGACAO' | 'VISITA';

export type CollectionStatus = 'ENVIADA' | 'PENDENTE' | 'FALHOU' | 'CANCELADA';

export interface CollectionTemplate {
  id: string;
  user_id?: string;
  name: string;
  title?: string;
  category: CollectionCategory;
  days_offset?: number; // Ex: -7, -3, -1, 0, 1, 3, 7, 15, 30
  description: string;
  message: string;
  is_active: boolean;
  active?: boolean;
  is_automatic: boolean;
  channel: CollectionChannel;
  isCustom?: boolean;
  created_at?: string;
  createdAt?: string;
  updated_at?: string;
  updatedAt?: string;
}

export interface CollectionAutomationRule {
  id: string;
  days_offset: number; // -7, -3, -1, 0, 1, 3, 5, 7, 15, 30
  label: string;
  category: CollectionCategory;
  enabled: boolean;
  template_id: string;
}

export interface CollectionAutomationSettings {
  is_active: boolean;
  send_start_time: string; // ex: "08:00"
  send_end_time: string; // ex: "18:00"
  allowed_weekdays: number[]; // 0=Dom, 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sab
  skip_if_paid: boolean;
  prevent_duplicate_days: number; // 1 = mesmo dia
  auto_signature: boolean;
  signature_text: string;
  include_pix_details: boolean;
  include_pix_copy_paste: boolean;
  rules: CollectionAutomationRule[];
  updated_at?: string;
}

export type PixKeyType = 'CPF' | 'CNPJ' | 'EMAIL' | 'PHONE' | 'RANDOM';

export interface PixConfiguration {
  key: string;
  key_type: PixKeyType;
  merchant_name: string;
  merchant_city: string;
  default_message?: string;
}

export interface CollectionLogRecord {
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
  template_category?: CollectionCategory;
  contact_type: CollectionChannel;
  status: CollectionStatus;
  agent_email: string;
  message_sent?: string;
  notes?: string;
  error_message?: string;
  total_due_at_send?: number;
  days_overdue_at_send?: number;
  promised_payment_date?: string;
  created_at: string;
}

export interface DynamicVariableDefinition {
  tag: string;
  name: string;
  description: string;
  example: string;
  category: 'CLIENTE' | 'PARCELA' | 'ENCARGOS' | 'PIX' | 'EMPRESA' | 'PAGAMENTO';
}
