import { supabase, checkIsSupabaseConfigured } from './supabase';
import {
  UserSubscription,
  SubscriptionStatus,
  PlanType,
  SAAS_PLANS,
  SAAS_PLAN_CONFIG,
  AccessValidationResult,
} from '../types/subscription';
import { buildCaktoCheckoutUrl } from './caktoConfig';
import {
  isValidTenantUserId,
  readTenantObjectCache,
  writeTenantObjectCache,
} from './tenantIsolation';

/**
 * Função centralizada e determinística de autorização do sistema.
 * 
 * Regra:
 * A) Se o período gratuito (trial de 5 dias) ainda não expirou -> ACESSO LIBERADO
 * B) Se plano vitalício confirmado e ativo -> ACESSO LIBERADO PERMANENTE
 * C) Se assinatura (mensal ou anual) ativa e válida -> ACESSO LIBERADO
 * D) Se cancelada com período pago vigente -> ACESSO LIBERADO
 * Caso contrário -> ACESSO BLOQUEADO (redirecionar para "Escolha seu plano")
 */
export const canAccessApplication = (
  sub: UserSubscription | null,
  serverTime?: string | number | Date | null
): AccessValidationResult => {
  if (!sub) {
    return {
      hasAccess: false,
      reason: 'no_subscription',
      status: 'no_subscription',
      trialDaysRemaining: 0,
      trialHoursRemaining: 0,
      trialEndsAt: null,
      serverTime: serverTime ? new Date(serverTime).toISOString() : null,
    };
  }

  // Usa o horário fornecido pelo servidor; se não houver, usa Date.now() como fallback seguro
  const now = serverTime ? new Date(serverTime).getTime() : Date.now();

  const isLifetime =
    sub.access_type === 'lifetime' ||
    sub.plan === 'lifetime' ||
    sub.plan_type === 'vitalicio' ||
    sub.plan_id === 'vitalicio' ||
    (typeof sub.plan_id === 'string' &&
      (sub.plan_id.includes('t6dv94b') || sub.plan_id.includes('1132551')));

  const isMensal =
    !isLifetime &&
    (sub.plan_type === 'mensal' ||
      sub.plan === 'monthly' ||
      sub.plan_id === 'mensal' ||
      (typeof sub.plan_id === 'string' &&
        (sub.plan_id.includes('m2xgmyr') || sub.plan_id.includes('1132544'))));

  const normalizedPlan: PlanType = isLifetime
    ? 'lifetime'
    : isMensal
    ? 'monthly'
    : 'annual';

  const effectivePeriodEnd = sub.expires_at || sub.current_period_end || null;

  let subscriptionDaysRemaining = 0;
  if (effectivePeriodEnd && !isLifetime) {
    const endMs = new Date(effectivePeriodEnd).getTime();
    if (endMs > now) {
      subscriptionDaysRemaining = Math.max(1, Math.ceil((endMs - now) / (1000 * 60 * 60 * 24)));
    }
  }

  // 1. PLANO VITALÍCIO ATIVO -> ACESSO PERMANENTE
  if (isLifetime && sub.status === 'active') {
    return {
      hasAccess: true,
      reason: 'lifetime_active',
      status: 'active',
      accessType: 'lifetime',
      plan: 'lifetime',
      trialDaysRemaining: 0,
      trialHoursRemaining: 0,
      subscriptionDaysRemaining: 99999,
      trialEndsAt: sub.trial_ends_at,
      currentPeriodEnd: null,
      serverTime: serverTime ? new Date(serverTime).toISOString() : null,
    };
  }

  // 2. ASSINATURA ATIVA (MENSAL OU ANUAL)
  if (sub.status === 'active') {
    if (!effectivePeriodEnd || new Date(effectivePeriodEnd).getTime() >= now) {
      return {
        hasAccess: true,
        reason: 'subscription_active',
        status: 'active',
        accessType: isLifetime ? 'lifetime' : (sub.access_type || 'subscription'),
        plan: normalizedPlan,
        trialDaysRemaining: 0,
        trialHoursRemaining: 0,
        subscriptionDaysRemaining,
        trialEndsAt: sub.trial_ends_at,
        currentPeriodEnd: effectivePeriodEnd,
        serverTime: serverTime ? new Date(serverTime).toISOString() : null,
      };
    } else {
      return {
        hasAccess: false,
        reason: 'expired',
        status: 'expired',
        accessType: sub.access_type || 'subscription',
        plan: normalizedPlan,
        trialDaysRemaining: 0,
        trialHoursRemaining: 0,
        subscriptionDaysRemaining: 0,
        trialEndsAt: sub.trial_ends_at,
        currentPeriodEnd: effectivePeriodEnd,
        serverTime: serverTime ? new Date(serverTime).toISOString() : null,
      };
    }
  }

  // 3. ASSINATURA CANCELADA, MAS DENTRO DO PERÍODO PAGO (CARÊNCIA CONTRATADA)
  if (sub.status === 'canceled' && effectivePeriodEnd) {
    const periodEnd = new Date(effectivePeriodEnd).getTime();
    if (periodEnd >= now) {
      return {
        hasAccess: true,
        reason: 'subscription_canceled_in_grace',
        status: 'canceled',
        accessType: sub.access_type || 'subscription',
        plan: normalizedPlan,
        trialDaysRemaining: 0,
        trialHoursRemaining: 0,
        subscriptionDaysRemaining,
        trialEndsAt: sub.trial_ends_at,
        currentPeriodEnd: effectivePeriodEnd,
        serverTime: serverTime ? new Date(serverTime).toISOString() : null,
      };
    } else {
      return {
        hasAccess: false,
        reason: 'canceled',
        status: 'canceled',
        accessType: sub.access_type || 'subscription',
        plan: normalizedPlan,
        trialDaysRemaining: 0,
        trialHoursRemaining: 0,
        subscriptionDaysRemaining: 0,
        trialEndsAt: sub.trial_ends_at,
        currentPeriodEnd: effectivePeriodEnd,
        serverTime: serverTime ? new Date(serverTime).toISOString() : null,
      };
    }
  }

  // 4. TRIAL DE 5 DIAS (TRIALING ou PENDING COM TRIAL DEFINIDO)
  const hasTrialEnd = Boolean(sub.trial_ends_at);
  const trialEndTime = sub.trial_ends_at ? new Date(sub.trial_ends_at).getTime() : 0;
  const isTrialValid = hasTrialEnd && trialEndTime > now;

  if ((sub.status === 'trialing' || sub.status === 'pending') && isTrialValid) {
    const diffMs = Math.max(0, trialEndTime - now);
    const daysRemaining = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const hoursRemaining = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

    return {
      hasAccess: true,
      reason: 'trial_active',
      status: 'trialing',
      accessType: 'subscription',
      plan: sub.plan,
      trialDaysRemaining: daysRemaining,
      trialHoursRemaining: hoursRemaining,
      trialEndsAt: sub.trial_ends_at,
      currentPeriodEnd: sub.current_period_end,
      serverTime: serverTime ? new Date(serverTime).toISOString() : null,
    };
  }

  // 5. CASO EM QUE O TRIAL EXPIROU E NÃO HÁ ASSINATURA PAGA
  if (hasTrialEnd && !isTrialValid && (sub.status === 'trialing' || sub.status === 'pending')) {
    return {
      hasAccess: false,
      reason: 'trial_expired',
      status: 'expired',
      accessType: sub.access_type || 'subscription',
      plan: sub.plan,
      trialDaysRemaining: 0,
      trialHoursRemaining: 0,
      trialEndsAt: sub.trial_ends_at,
      currentPeriodEnd: sub.current_period_end,
      serverTime: serverTime ? new Date(serverTime).toISOString() : null,
    };
  }

  // 6. INADIMPLENTE OU BLOQUEADO (past_due, unpaid, expired, canceled sem carência)
  return {
    hasAccess: false,
    reason: (sub.status as any) || 'no_subscription',
    status: sub.status,
    accessType: sub.access_type || 'subscription',
    plan: sub.plan,
    trialDaysRemaining: 0,
    trialHoursRemaining: 0,
    trialEndsAt: sub.trial_ends_at,
    currentPeriodEnd: sub.current_period_end,
    serverTime: serverTime ? new Date(serverTime).toISOString() : null,
  };
};

export const hasActiveSubscription = (sub: UserSubscription | null): boolean => {
  return canAccessApplication(sub).hasAccess;
};

export interface SubscriptionFetchResult {
  subscription: UserSubscription | null;
  access: AccessValidationResult;
  serverTime: string;
}

export const fetchUserSubscription = async (userId: string): Promise<UserSubscription | null> => {
  const result = await fetchUserSubscriptionAndAccess(userId);
  return result.subscription;
};

export const fetchUserSubscriptionAndAccess = async (userId: string): Promise<SubscriptionFetchResult> => {
  const fallbackServerTime = new Date().toISOString();

  if (!isValidTenantUserId(userId)) {
    return {
      subscription: null,
      access: canAccessApplication(null, fallbackServerTime),
      serverTime: fallbackServerTime,
    };
  }

  const cleanUserId = userId.trim();

  if (!checkIsSupabaseConfigured()) {
    const isOfflineDemoAllowed = Boolean(
      (import.meta as any).env?.DEV && (import.meta as any).env?.VITE_ALLOW_OFFLINE_PREVIEW === 'true'
    );
    if (!isOfflineDemoAllowed) {
      return {
        subscription: null,
        access: canAccessApplication(null, fallbackServerTime),
        serverTime: fallbackServerTime,
      };
    }

    // Modo de demonstração local explícito de desenvolvimento (escopado estritamente por cleanUserId)
    let sub = readTenantObjectCache<UserSubscription | null>('subscription', cleanUserId, null);

    if (!sub) {
      const now = new Date();
      const trialEnd = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);
      sub = {
        id: 'demo-sub-' + cleanUserId,
        user_id: cleanUserId,
        provider: 'cakto',
        plan: 'annual',
        billing_cycle: 'yearly',
        access_type: 'subscription',
        status: 'trialing',
        amount: 299.90,
        currency: 'BRL',
        trial_started_at: now.toISOString(),
        trial_ends_at: trialEnd.toISOString(),
        trial_used: true,
        cancel_at_period_end: false,
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      };
      writeTenantObjectCache('subscription', cleanUserId, sub);
    }

    const access = canAccessApplication(sub, fallbackServerTime);
    writeTenantObjectCache('access_validation', cleanUserId, access);
    return {
      subscription: sub,
      access,
      serverTime: fallbackServerTime,
    };
  }

  try {
    // Confirma que o userId solicitado corresponde à sessão autenticada ativa
    const { data: { session } } = await supabase.auth.getSession();
    const sessionUid = session?.user?.id;
    if (!sessionUid || sessionUid !== cleanUserId) {
      return {
        subscription: null,
        access: canAccessApplication(null, fallbackServerTime),
        serverTime: fallbackServerTime,
      };
    }

    // 1. Buscar o registro completo de assinatura exclusivamente do usuário autenticado
    let { data: subData, error } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('user_id', cleanUserId)
      .maybeSingle();

    if (subData && subData.user_id && subData.user_id !== cleanUserId) {
      subData = null;
    }

    // Se não há assinatura ainda, aciona ensureUserTrialOnSignup passando o e-mail autenticado
    if (!subData && !error) {
      try {
        subData = await ensureUserTrialOnSignup(cleanUserId, session?.user?.email || undefined);
      } catch (e) {
        // Fallback tratado internamente
      }
    }

    // 2. Obter verificação autoritativa de acesso no servidor (Postgres RPC check_user_access)
    let serverRpcResult: any = null;
    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc('check_user_access', {
        p_user_id: cleanUserId,
      });
      if (!rpcErr && rpcData) {
        serverRpcResult = rpcData;
      }
    } catch (e) {
      // RPC pode não estar disponível em ambiente legado
    }

    const currentServerTime = serverRpcResult?.server_time || serverRpcResult?.serverTime || new Date().toISOString();
    const userSub = subData && (!subData.user_id || subData.user_id === cleanUserId)
      ? (subData as UserSubscription)
      : null;

    const localEval = canAccessApplication(userSub, currentServerTime);
    let accessResult: AccessValidationResult;

    const rpcHasAccess =
      serverRpcResult && typeof serverRpcResult.has_access === 'boolean'
        ? serverRpcResult.has_access
        : serverRpcResult && typeof serverRpcResult.hasAccess === 'boolean'
        ? serverRpcResult.hasAccess
        : null;

    if (typeof rpcHasAccess === 'boolean') {
      const rpcPlan = serverRpcResult.plan;
      accessResult = {
        hasAccess: rpcHasAccess,
        reason: serverRpcResult.reason || localEval.reason,
        status: serverRpcResult.status || userSub?.status || localEval.status,
        accessType: serverRpcResult.access_type || localEval.accessType || userSub?.access_type || 'subscription',
        plan:
          rpcPlan === 'lifetime' || rpcPlan === 'monthly' || rpcPlan === 'annual'
            ? rpcPlan
            : localEval.plan || 'annual',
        trialDaysRemaining:
          serverRpcResult.trial_days_remaining ?? serverRpcResult.trialDaysRemaining ?? localEval.trialDaysRemaining ?? 0,
        trialHoursRemaining:
          serverRpcResult.trial_hours_remaining ?? serverRpcResult.trialHoursRemaining ?? localEval.trialHoursRemaining ?? 0,
        subscriptionDaysRemaining: localEval.subscriptionDaysRemaining ?? 0,
        trialEndsAt: serverRpcResult.trial_ends_at || userSub?.trial_ends_at || null,
        currentPeriodEnd:
          serverRpcResult.current_period_end || userSub?.current_period_end || userSub?.expires_at || null,
        serverTime: currentServerTime,
      };
    } else {
      accessResult = localEval;
    }

    if (userSub) {
      writeTenantObjectCache('subscription', cleanUserId, userSub);
    }
    writeTenantObjectCache('access_validation', cleanUserId, accessResult);

    return {
      subscription: userSub,
      access: accessResult,
      serverTime: currentServerTime,
    };
  } catch (err) {
    console.error('[SUBSCRIPTION] Erro de conexão ao buscar assinatura:', err);
    // Recupera estritamente do cache escopado desta conta (nunca de outra sessão)
    const cachedSub = readTenantObjectCache<UserSubscription | null>('subscription', cleanUserId, null);
    const cachedAccess = readTenantObjectCache<AccessValidationResult | null>('access_validation', cleanUserId, null);
    if (cachedAccess && typeof cachedAccess.hasAccess === 'boolean') {
      return {
        subscription: cachedSub,
        access: cachedAccess,
        serverTime: fallbackServerTime,
      };
    }
    return {
      subscription: null,
      access: {
        hasAccess: false,
        reason: 'no_subscription',
        status: 'no_subscription',
        trialDaysRemaining: 0,
        trialHoursRemaining: 0,
        trialEndsAt: null,
        serverTime: fallbackServerTime,
      },
      serverTime: fallbackServerTime,
    };
  }
};

/**
 * Garante o registro do período de teste gratuito de 5 dias logo após o cadastro do usuário.
 */
export const ensureUserTrialOnSignup = async (userId: string, userEmail?: string): Promise<UserSubscription | null> => {
  if (!isValidTenantUserId(userId)) return null;
  const cleanUserId = userId.trim();

  if (!checkIsSupabaseConfigured()) {
    const isOfflineDemoAllowed = Boolean(
      (import.meta as any).env?.DEV && (import.meta as any).env?.VITE_ALLOW_OFFLINE_PREVIEW === 'true'
    );
    if (!isOfflineDemoAllowed) return null;

    const now = new Date();
    const trialEnd = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);
    const demoSub: UserSubscription = {
      id: 'demo-sub-' + cleanUserId,
      user_id: cleanUserId,
      provider: 'cakto',
      plan: 'annual',
      billing_cycle: 'yearly',
      access_type: 'subscription',
      status: 'trialing',
      amount: 299.90,
      currency: 'BRL',
      trial_started_at: now.toISOString(),
      trial_ends_at: trialEnd.toISOString(),
      trial_used: true,
      cancel_at_period_end: false,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    };
    writeTenantObjectCache('subscription', cleanUserId, demoSub);
    return demoSub;
  }

  try {
    const { data: { session } } = await supabase.auth.getSession();
    const sessionUid = session?.user?.id;
    if (!sessionUid || sessionUid !== cleanUserId) {
      return null;
    }

    const effectiveEmail = (userEmail || session?.user?.email || '').trim() || null;

    // 1. Aciona a RPC segura ensure_user_trial({ p_user_id, p_email })
    const { data: rpcSub, error: rpcErr } = await supabase.rpc('ensure_user_trial', {
      p_user_id: cleanUserId,
      p_email: effectiveEmail,
    });
    if (!rpcErr && rpcSub) {
      return rpcSub as UserSubscription;
    }

    // 2. Fallback compatível com assinatura de 1 argumento se migração canônica ainda não foi aplicada
    if (rpcErr && (rpcErr.code === 'PGRST202' || rpcErr.code === '42883')) {
      const { data: legacyRpcSub, error: legacyErr } = await supabase.rpc('ensure_user_trial', {
        p_user_id: cleanUserId,
      });
      if (!legacyErr && legacyRpcSub) {
        return legacyRpcSub as UserSubscription;
      }
    } else if (rpcErr) {
      console.error(
        `[SUBSCRIPTION] Falha na RPC ensure_user_trial (code=${rpcErr.code || 'unknown'}): ${rpcErr.message}`
      );
      // Caso ensure_user_trial falhe no banco (ex: coluna email ausente na migração 20261025),
      // tenta conciliar eventual compra prévia aprovada na Cakto para não bloquear assinantes pagos.
      if (effectiveEmail && session?.user?.email_confirmed_at) {
        try {
          const { data: reconciled } = await supabase.rpc('reconcile_pending_cakto_purchase', {
            p_user_id: cleanUserId,
            p_email: effectiveEmail,
          });
          if (reconciled && (reconciled as any).reconciled) {
            const { data: recSub } = await supabase
              .from('subscriptions')
              .select('*')
              .eq('user_id', cleanUserId)
              .maybeSingle();
            if (recSub && recSub.user_id === cleanUserId) {
              return recSub as UserSubscription;
            }
          }
        } catch {
          // RPC reconcile_pending_cakto_purchase opcional no banco
        }
      }
    }

    // Nota de segurança: NUNCA fazemos upsert direto na tabela subscriptions pelo cliente,
    // pois clientes comuns não devem ter permissão INSERT/UPDATE em subscriptions.
    const { data: existingSub } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('user_id', cleanUserId)
      .maybeSingle();

    if (existingSub && existingSub.user_id === cleanUserId) {
      return existingSub as UserSubscription;
    }
  } catch (err) {
    console.warn('[SUBSCRIPTION] Aviso ao registrar trial inicial:', err);
  }
  return null;
};

export interface StartSubscriptionParams {
  plan: PlanType;
  name?: string;
  email?: string;
  phone?: string;
}

/**
 * Retorna o link oficial de checkout da Cakto para o plano escolhido.
 * Os pagamentos são processados pela Cakto e confirmados no Supabase via cakto-webhook.
 */
export const getCaktoCheckoutLink = (
  plan: PlanType,
  userData?: { email?: string; name?: string; phone?: string; userId?: string }
): string => {
  return buildCaktoCheckoutUrl(plan, userData);
};

/**
 * Solicita o cancelamento da renovação da assinatura.
 */
export const cancelUserSubscription = async (): Promise<{ success: boolean; message?: string; error?: string }> => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || !session.user) {
      return { success: false, error: 'Usuário não autenticado.' };
    }

    const { data: rpcRes, error: rpcErr } = await supabase.rpc('request_subscription_cancellation');
    if (rpcErr) {
      return {
        success: false,
        error: rpcErr.message || 'Não foi possível registrar o cancelamento no servidor.',
      };
    }

    if (rpcRes && (rpcRes as any).success === false) {
      return {
        success: false,
        error: (rpcRes as any).error || 'Assinatura não encontrada para cancelamento.',
      };
    }

    return {
      success: true,
      message: 'Solicitação registrada. Seu acesso permanecerá liberado até o término do período contratado.',
    };
  } catch (err: any) {
    console.error('[SUBSCRIPTION] Erro ao solicitar cancelamento:', err);
    return { success: false, error: err.message || 'Erro ao registrar cancelamento da assinatura.' };
  }
};
