export type SubscriptionStatus =
  | 'pending'
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'expired'
  | 'unpaid';

export type PlanType = 'monthly' | 'annual' | 'lifetime';
export type BillingCycle = 'monthly' | 'yearly' | 'once';
export type AccessType = 'subscription' | 'lifetime';
export type SubscriptionProvider = 'cakto';

export interface UserSubscription {
  id?: string;
  user_id: string;
  provider?: SubscriptionProvider;
  plan_id?: string | null;
  plan_type?: 'mensal' | 'anual' | 'vitalicio' | string;
  cakto_customer_id?: string | null;
  expires_at?: string | null;
  provider_customer_id?: string | null;
  provider_subscription_id?: string | null;
  provider_payment_id?: string | null;
  provider_order_id?: string | null;
  provider_transaction_id?: string | null;
  provider_customer_email?: string | null;
  plan?: PlanType;
  billing_cycle?: BillingCycle;
  access_type?: AccessType;
  status: SubscriptionStatus;
  amount?: number;
  currency?: string;
  current_period_start?: string | null;
  current_period_end?: string | null;
  cancel_at_period_end: boolean;
  canceled_at?: string | null;
  trial_started_at?: string | null;
  trial_ends_at?: string | null;
  trial_used?: boolean;
  payment_url?: string | null;
  bank_slip_url?: string | null;
  pix_qrcode?: string | null;
  pix_payload?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AccessValidationResult {
  hasAccess: boolean;
  reason:
    | 'verifying'
    | 'trial_active'
    | 'subscription_active'
    | 'lifetime_active'
    | 'subscription_canceled_in_grace'
    | 'trial_expired'
    | 'past_due'
    | 'unpaid'
    | 'canceled'
    | 'expired'
    | 'no_subscription';
  status?: SubscriptionStatus | 'no_subscription' | 'verifying';
  accessType?: AccessType;
  plan?: PlanType;
  trialDaysRemaining: number;
  trialHoursRemaining: number;
  subscriptionDaysRemaining?: number;
  trialEndsAt?: string | null;
  currentPeriodEnd?: string | null;
  serverTime?: string | null;
}

export interface WebhookEventLog {
  id: string;
  provider: SubscriptionProvider;
  event_id: string;
  event_type: string;
  payload: Record<string, any>;
  processed: boolean;
  processed_at?: string | null;
  created_at: string;
}

export interface PlanDetails {
  id: PlanType;
  name: string;
  price: number;
  priceFormatted: string;
  intervalText: string;
  billingCycle: BillingCycle;
  accessType: AccessType;
  badge?: string;
  highlighted?: boolean;
  savingsBadge?: string;
  savingsPercentage?: string;
  equivalentMonthlyPrice?: string;
  description: string;
  features: string[];
}

export const SAAS_PLANS: Record<PlanType, PlanDetails> = {
  monthly: {
    id: 'monthly',
    name: 'Mensal',
    price: 29.90,
    priceFormatted: 'R$ 29,90',
    intervalText: '/mês',
    billingCycle: 'monthly',
    accessType: 'subscription',
    description: 'Assinatura com cobrança recorrente mensal via Cakto.',
    features: [
      'Acesso ao sistema',
      'Gestão de clientes',
      'Controle de empréstimos',
      'Controle de parcelas',
      'Registro de pagamentos',
      'Dashboard e relatórios',
      'Histórico completo',
    ],
  },
  annual: {
    id: 'annual',
    name: 'Anual',
    price: 299.90,
    priceFormatted: 'R$ 299,90',
    intervalText: '/ano',
    billingCycle: 'yearly',
    accessType: 'subscription',
    badge: 'MAIS ECONÔMICO',
    highlighted: true,
    savingsBadge: 'ECONOMIZE R$ 58,90',
    savingsPercentage: '16,4% de economia',
    equivalentMonthlyPrice: 'Equivale a R$ 24,99/mês',
    description: 'Custo equivalente a R$ 358,80 no mensal. Economize R$ 58,90 no ano (16,4% de economia).',
    features: [
      'Acesso ao sistema',
      'Gestão de clientes',
      'Controle de empréstimos',
      'Controle de parcelas',
      'Registro de pagamentos',
      'Dashboard e relatórios',
      'Histórico completo',
    ],
  },
  lifetime: {
    id: 'lifetime',
    name: 'Vitalício',
    price: 599.90,
    priceFormatted: 'R$ 599,90',
    intervalText: 'pagamento único',
    billingCycle: 'once',
    accessType: 'lifetime',
    badge: 'ACESSO VITALÍCIO',
    description: 'Pagamento único. Sem mensalidade e sem renovação.',
    features: [
      'Acesso vitalício',
      'Gestão de clientes',
      'Controle de empréstimos',
      'Controle de parcelas',
      'Registro de pagamentos',
      'Dashboard e relatórios',
      'Histórico completo',
    ],
  },
};

export const SAAS_PLAN_CONFIG = SAAS_PLANS.annual;
