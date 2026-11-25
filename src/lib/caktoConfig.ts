/**
 * CONFIGURAÇÃO CENTRALIZADA DA CAKTO
 * 
 * Substitua os placeholders abaixo pelas URLs reais de checkout e pelos IDs
 * dos produtos/ofertas criados no seu painel da Cakto.
 * 
 * NENHUMA CHAVE SECRETA DEVE FICAR NESTE ARQUIVO.
 * Chaves secretas e tokens de webhook devem ser configurados exclusivamente
 * nos Secrets das Edge Functions do Supabase (ex: CAKTO_WEBHOOK_TOKEN).
 */

import { PlanType } from '../types/subscription';

export interface CaktoPlanCheckout {
  planId: PlanType;
  name: string;
  price: number;
  checkoutUrl: string;
  productId: string;
  offerId?: string;
}

export const CAKTO_CONFIG = {
  // URLs de Checkout oficiais dos 3 Planos na Cakto
  checkouts: {
    monthly: 'https://pay.cakto.com.br/m2xgmyr_1132544', // Plano Mensal (R$ 29,90)
    annual: 'https://pay.cakto.com.br/fvrdvxb_1132529',   // Plano Anual (R$ 299,90)
    lifetime: 'https://pay.cakto.com.br/t6dv94b_1132551', // Plano Vitalício (R$ 599,90)
  },

  // Identificadores de Produto / Oferta ou códigos da Cakto (usados no Webhook para mapeamento seguro)
  productIds: {
    monthly: 'm2xgmyr_1132544',
    annual: 'fvrdvxb_1132529',
    lifetime: 't6dv94b_1132551',
  },
};

/**
 * Gera o link de checkout da Cakto com pré-preenchimento dos dados do comprador
 * (e-mail, nome, telefone), caso o usuário já esteja autenticado no aplicativo.
 */
export const buildCaktoCheckoutUrl = (
  plan: PlanType,
  userData?: { email?: string; name?: string; phone?: string; userId?: string }
): string => {
  const baseUrl = CAKTO_CONFIG.checkouts[plan] || CAKTO_CONFIG.checkouts.annual;

  try {
    const url = new URL(baseUrl);
    if (userData?.email) {
      url.searchParams.set('email', userData.email.trim().toLowerCase());
    }
    if (userData?.name) {
      url.searchParams.set('name', userData.name.trim());
    }
    if (userData?.phone) {
      url.searchParams.set('phone', userData.phone.replace(/\D/g, ''));
    }
    if (userData?.userId) {
      // Passa o ID do usuário para facilitar a correlação na Cakto
      url.searchParams.set('sck', userData.userId);
      url.searchParams.set('metadata[user_id]', userData.userId);
    }
    return url.toString();
  } catch {
    // Se a URL base for inválida ou placeholder sem protocolo, concatena com fallback seguro
    const params = new URLSearchParams();
    if (userData?.email) params.set('email', userData.email.trim().toLowerCase());
    if (userData?.name) params.set('name', userData.name.trim());
    if (userData?.userId) params.set('sck', userData.userId);

    const separator = baseUrl.includes('?') ? '&' : '?';
    const queryString = params.toString();
    return queryString ? `${baseUrl}${separator}${queryString}` : baseUrl;
  }
};
