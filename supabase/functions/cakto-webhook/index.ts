import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cakto-token, x-webhook-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Identificadores e Links Oficiais da Cakto
const CAKTO_PLANS = {
  mensal: {
    id: 'm2xgmyr_1132544',
    slugs: ['m2xgmyr', '1132544', 'm2xgmyr_1132544'],
    keywords: ['mensal', 'monthly'],
    defaultAmount: 29.9,
    url: 'https://pay.cakto.com.br/m2xgmyr_1132544',
  },
  anual: {
    id: 'fvrdvxb_1132529',
    slugs: ['fvrdvxb', '1132529', 'fvrdvxb_1132529'],
    keywords: ['anual', 'annual'],
    defaultAmount: 299.9,
    url: 'https://pay.cakto.com.br/fvrdvxb_1132529',
  },
  vitalicio: {
    id: 't6dv94b_1132551',
    slugs: ['t6dv94b', '1132551', 't6dv94b_1132551'],
    keywords: ['vitalicio', 'vitalício', 'lifetime'],
    defaultAmount: 599.9,
    url: 'https://pay.cakto.com.br/t6dv94b_1132551',
  },
};

export interface CaktoWebhookDependencies {
  envGet?: (key: string) => string | undefined;
  createSupabaseClient?: (url: string, key: string) => any;
}

/**
 * Comparação em tempo constante (constant-time) para mitigar ataques de timing no token secreto.
 */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  const maxLen = Math.max(bufA.length, bufB.length);
  if (maxLen === 0) return false;

  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < maxLen; i++) {
    const byteA = i < bufA.length ? bufA[i] : 0;
    const byteB = i < bufB.length ? bufB[i] : 0;
    diff |= byteA ^ byteB;
  }
  return diff === 0;
}

/**
 * Escapa curingas de LIKE/ILIKE (% e _) antes de consultar por e-mail.
 */
function escapeLikeWildcards(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function isMissingColumnError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return code === '42703' || code === 'PGRST204' || /column .* does not exist|Could not find the .* column/i.test(msg);
}

export async function handleCaktoWebhookRequest(
  req: Request,
  deps?: CaktoWebhookDependencies
): Promise<Response> {
  // Tratamento de requisições preflight CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // Permite apenas método POST vindo da Cakto
  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ error: 'Método não permitido. Utilize POST.' }),
      { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  const envGet =
    deps?.envGet ||
    ((key: string): string | undefined => {
      if (typeof Deno !== 'undefined' && Deno?.env?.get) {
        return Deno.env.get(key);
      }
      return undefined;
    });
  const initSupabase = deps?.createSupabaseClient || createClient;

  try {
    // 1. Obter e exigir variáveis críticas de ambiente (Fail-Closed obrigatório — P-02)
    const supabaseUrl = envGet('SUPABASE_URL');
    const supabaseServiceKey = envGet('SUPABASE_SERVICE_ROLE_KEY');
    const configuredWebhookSecret = envGet('CAKTO_WEBHOOK_TOKEN');

    if (!supabaseUrl || !supabaseServiceKey) {
      console.error('[CAKTO-WEBHOOK] SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausentes.');
      return new Response(
        JSON.stringify({ error: 'Configuração do servidor incompleta.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!configuredWebhookSecret || configuredWebhookSecret.trim().length === 0) {
      console.error('[CAKTO-WEBHOOK] ERRO CRÍTICO (FAIL-CLOSED): Secret CAKTO_WEBHOOK_TOKEN não configurado.');
      return new Response(
        JSON.stringify({
          error: 'Configuração de segurança do servidor incompleta: CAKTO_WEBHOOK_TOKEN obrigatório.',
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 2. Extrair dados do corpo da requisição (JSON enviado pela Cakto)
    let body: any = null;
    try {
      body = await req.json();
    } catch {
      return new Response(
        JSON.stringify({ error: 'Payload JSON inválido.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 3. Validação obrigatória de autenticidade do Webhook em TODAS as requisições (P-02)
    const url = new URL(req.url);
    const queryToken = url.searchParams.get('token') || url.searchParams.get('secret');
    const headerToken =
      req.headers.get('x-cakto-token') ||
      req.headers.get('x-webhook-token') ||
      req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const bodyToken =
      typeof body?.token === 'string'
        ? body.token
        : typeof body?.webhook_token === 'string'
          ? body.webhook_token
          : typeof body?.secret === 'string'
            ? body.secret
            : null;

    const receivedToken = String(headerToken || queryToken || bodyToken || '').trim();
    const expectedToken = configuredWebhookSecret.trim();

    if (!receivedToken || !timingSafeEqualStrings(receivedToken, expectedToken)) {
      console.warn('[CAKTO-WEBHOOK] Tentativa de acesso não autorizada: token de webhook inválido ou ausente.');
      return new Response(
        JSON.stringify({ error: 'Não autorizado: Token de webhook inválido ou ausente.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Inicializa o cliente Supabase com service_role (permissão de backend autenticado)
    const supabase = initSupabase(supabaseUrl, supabaseServiceKey);

    // Extrai o objeto de dados da compra
    let data: any = {};
    if (Array.isArray(body?.data) && body.data.length > 0) {
      data = body.data[0];
    } else if (body?.data && typeof body.data === 'object') {
      data = body.data;
    } else if (Array.isArray(body) && body.length > 0) {
      data = body[0];
    } else if (body && typeof body === 'object') {
      data = body;
    }

    // Identificação do ID do pedido e da transação para controle de idempotência e conciliação
    const orderId = String(
      data.order_id ||
      data.id ||
      data.transaction_id ||
      body?.order_id ||
      body?.id ||
      ''
    ).trim();

    const transactionId = String(
      data.transaction_id ||
      data.payment?.transaction_id ||
      data.payment?.id ||
      body?.transaction_id ||
      orderId ||
      ''
    ).trim();

    // Identificação do status do pagamento e tipo do evento
    const rawStatus = String(
      data.status ||
      body?.event ||
      body?.status ||
      data.event ||
      ''
    ).trim().toLowerCase();

    const isReversal =
      rawStatus.includes('refund') ||
      rawStatus.includes('reembols') ||
      rawStatus.includes('chargeback') ||
      rawStatus.includes('cancel');

    const isPending =
      !isReversal &&
      (rawStatus.includes('wait') ||
        rawStatus.includes('pending') ||
        rawStatus.includes('aguardando'));

    // 4. Verificação de Idempotência Persistida na tabela webhook_events (compra e estorno)
    if (orderId) {
      try {
        const { data: existingEvent } = await supabase
          .from('webhook_events')
          .select('id, status')
          .eq('event_id', orderId)
          .maybeSingle();

        if (existingEvent) {
          if (isReversal && existingEvent.status === 'refunded') {
            console.info(`[CAKTO-WEBHOOK] Evento de estorno/cancelamento ${orderId} já processado anteriormente.`);
            return new Response(
              JSON.stringify({
                success: true,
                idempotent: true,
                status: 'canceled',
                message: 'Estorno/cancelamento já processado anteriormente.',
              }),
              { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }

          if (!isReversal && !isPending && existingEvent.status === 'completed') {
            console.info(`[CAKTO-WEBHOOK] Evento de compra ${orderId} já processado anteriormente. Ignorando duplicata.`);
            return new Response(
              JSON.stringify({
                success: true,
                idempotent: true,
                message: 'Evento já processado anteriormente.',
              }),
              { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }

          if (!isReversal && !isPending && existingEvent.status === 'refunded') {
            console.warn(`[CAKTO-WEBHOOK] Pedido ${orderId} já consta como estornado; reativação automática bloqueada.`);
            return new Response(
              JSON.stringify({
                success: true,
                idempotent: true,
                status: 'refunded',
                message: 'Pedido já estornado anteriormente; reativação ignorada.',
              }),
              { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }
        }
      } catch (err) {
        console.warn('[CAKTO-WEBHOOK] Aviso ao consultar webhook_events:', err);
      }
    }

    // 5. Identificação segura do comprador (Validação de UUID, Anti-Spoofing de sck e Paginação de auth.users — P-02 / P-03)
    const rawEmail =
      data.customer?.email ||
      data.buyer?.email ||
      data.client?.email ||
      data.user?.email ||
      data.email ||
      body?.data?.[0]?.customer?.email ||
      body?.data?.[0]?.email ||
      body?.customer?.email ||
      body?.email ||
      '';
    const customerEmail: string = String(rawEmail).trim().toLowerCase();

    const rawCandidateUserId = String(
      data.metadata?.user_id ||
      data.custom_id ||
      data.sck ||
      body?.sck ||
      ''
    ).trim();

    let targetUserId: string | null = null;
    let verifiedAuthEmail: string | null = null;

    if (rawCandidateUserId) {
      if (!UUID_REGEX.test(rawCandidateUserId)) {
        // Campanha/UTM no parâmetro sck (ex: "instagram_ads"): ignora sem lançar erro 22P02 e busca por e-mail
        console.info(
          `[CAKTO-WEBHOOK] Parâmetro sck/custom_id não é UUID (${rawCandidateUserId}); prosseguindo por conciliação de e-mail.`
        );
      } else {
        try {
          const { data: userLookup, error: userLookupErr } = await supabase.auth.admin.getUserById(rawCandidateUserId);
          const candidateUser = userLookup?.user;

          if (!userLookupErr && candidateUser?.id) {
            const candidateAuthEmail = String(candidateUser.email || '').trim().toLowerCase();

            // Proteção contra ativação cruzada: se o payload traz e-mail do comprador e diverge do dono do UUID em sck/metadata,
            // não ativa a conta de terceiro e segue estritamente pelo e-mail do comprador.
            if (customerEmail && candidateAuthEmail && candidateAuthEmail !== customerEmail) {
              console.warn(
                `[CAKTO-WEBHOOK] ALERTA DE SEGURANÇA: user_id candidato (${rawCandidateUserId}) diverge do e-mail do comprador (${customerEmail}). Ignorando sck/metadata.`
              );
            } else {
              targetUserId = candidateUser.id;
              verifiedAuthEmail = candidateAuthEmail || null;
            }
          } else {
            console.warn(
              `[CAKTO-WEBHOOK] UUID candidato (${rawCandidateUserId}) não encontrado em auth.users; prosseguindo por e-mail.`
            );
          }
        } catch (getUserErr) {
          console.warn('[CAKTO-WEBHOOK] Aviso ao validar user_id via getUserById:', getUserErr);
        }
      }
    }

    // Se user_id ainda não foi resolvido, busca por e-mail em public.profiles com comparação exata (sem falso-positivo de curingas)
    if (!targetUserId && customerEmail) {
      try {
        const escapedEmail = escapeLikeWildcards(customerEmail);
        const { data: profileRows } = await supabase
          .from('profiles')
          .select('id, email')
          .ilike('email', escapedEmail)
          .limit(5);

        if (Array.isArray(profileRows)) {
          const exactMatches = profileRows.filter(
            (row: any) =>
              row?.id &&
              UUID_REGEX.test(String(row.id)) &&
              String(row.email || '').trim().toLowerCase() === customerEmail
          );
          if (exactMatches.length === 1) {
            targetUserId = String(exactMatches[0].id);
            verifiedAuthEmail = customerEmail;
          }
        }
      } catch (profErr) {
        console.warn('[CAKTO-WEBHOOK] Aviso ao consultar public.profiles por e-mail:', profErr);
      }
    }

    // Fallback paginado em auth.users (corrige truncamento padrão de 50 usuários — P-03)
    if (!targetUserId && customerEmail) {
      try {
        const perPage = 200;
        const maxPages = 50;
        for (let page = 1; page <= maxPages; page++) {
          const { data: usersData, error: userErr } = await supabase.auth.admin.listUsers({
            page,
            perPage,
          });
          if (userErr || !usersData?.users || usersData.users.length === 0) {
            break;
          }
          const matchedUser = usersData.users.find(
            (u: any) => String(u.email || '').trim().toLowerCase() === customerEmail
          );
          if (matchedUser?.id && UUID_REGEX.test(String(matchedUser.id))) {
            targetUserId = String(matchedUser.id);
            verifiedAuthEmail = customerEmail;
            break;
          }
          if (usersData.users.length < perPage) {
            break;
          }
        }
      } catch (authErr) {
        console.warn('[CAKTO-WEBHOOK] Erro ao paginar auth.users:', authErr);
      }
    }

    const now = new Date();
    const nowIso = now.toISOString();

    // 6. Tratamento de Reembolso, Estorno ou Cancelamento
    if (isReversal) {
      const reversalPatchFull = {
        status: 'canceled',
        cancel_at_period_end: true,
        canceled_at: nowIso,
        updated_at: nowIso,
      };
      const reversalPatchMinimal = {
        status: 'canceled',
        cancel_at_period_end: true,
        updated_at: nowIso,
      };

      if (targetUserId) {
        let { error: revErr } = await supabase
          .from('subscriptions')
          .update(reversalPatchFull)
          .eq('user_id', targetUserId);

        if (isMissingColumnError(revErr)) {
          await supabase
            .from('subscriptions')
            .update(reversalPatchMinimal)
            .eq('user_id', targetUserId);
        }

        console.info(`[CAKTO-WEBHOOK] Assinatura do usuário ${targetUserId} CANCELADA/ESTORNADA via webhook.`);
      } else if (orderId) {
        // Caso o estorno chegue apenas com o ID do pedido original
        try {
          await supabase
            .from('subscriptions')
            .update(reversalPatchMinimal)
            .eq('provider_order_id', orderId);
        } catch {}
      }

      if (orderId) {
        try {
          const refundEventFull = {
            event_id: orderId,
            event_type: rawStatus,
            provider: 'cakto',
            payload: body,
            status: 'refunded',
            processed: true,
            processed_at: nowIso,
          };
          const { error: evtErr } = await supabase
            .from('webhook_events')
            .upsert(refundEventFull, { onConflict: 'event_id' });

          if (isMissingColumnError(evtErr)) {
            const { processed: _omit, ...refundEventMinimal } = refundEventFull;
            await supabase.from('webhook_events').upsert(refundEventMinimal, { onConflict: 'event_id' });
          }
        } catch {}
      }

      return new Response(
        JSON.stringify({
          success: true,
          message: 'Assinatura cancelada/estornada com sucesso.',
          status: 'canceled',
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 7. Tratamento de Pagamento Pendente / Aguardando
    if (isPending) {
      return new Response(
        JSON.stringify({
          success: true,
          message: 'Pagamento pendente. Aguardando compensação financeira.',
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 8. Validação estrita de Pagamento Aprovado
    const isApproved =
      rawStatus === 'paid' ||
      rawStatus === 'approved' ||
      rawStatus === 'completed' ||
      rawStatus.includes('purchase_approved') ||
      rawStatus.includes('compra_aprovada') ||
      rawStatus === 'pago';

    if (!isApproved) {
      console.warn(`[CAKTO-WEBHOOK] Status ignorado (não aprovado): ${rawStatus || '<vazio>'}`);
      return new Response(
        JSON.stringify({
          success: true,
          ignored: true,
          message: `Status ${rawStatus || 'indefinido'} não requer ativação de licença.`,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 9. Identificação do Plano (Mensal, Anual ou Vitalício)
    const envMonthlyId = String(envGet('CAKTO_MONTHLY_PRODUCT_ID') || '').trim().toLowerCase();
    const envAnnualId = String(envGet('CAKTO_ANNUAL_PRODUCT_ID') || '').trim().toLowerCase();
    const envLifetimeId = String(envGet('CAKTO_LIFETIME_PRODUCT_ID') || '').trim().toLowerCase();

    const productId = String(
      data.product?.id ||
      data.product?.short_id ||
      data.productId ||
      data.items?.[0]?.id ||
      body?.productId ||
      ''
    ).trim().toLowerCase();

    const productName = String(
      data.product?.name ||
      data.product?.title ||
      data.product_name ||
      data.items?.[0]?.name ||
      body?.product_name ||
      ''
    ).trim().toLowerCase();

    const offerId = String(
      data.offer?.id ||
      data.offer?.code ||
      data.offerId ||
      data.checkoutId ||
      body?.offerId ||
      ''
    ).trim().toLowerCase();

    const offerName = String(
      data.offer?.name ||
      data.offer?.title ||
      body?.offer_name ||
      ''
    ).trim().toLowerCase();

    const checkoutUrl = String(
      data.checkout_url ||
      data.url ||
      data.link ||
      data.payment_link ||
      body?.checkout_url ||
      body?.url ||
      ''
    ).trim().toLowerCase();

    const itemCodes = Array.isArray(data.items)
      ? data.items
          .map((i: any) => `${i?.id || ''} ${i?.code || ''} ${i?.name || ''}`)
          .join(' ')
          .toLowerCase()
      : '';

    const searchTarget = `${productId} ${productName} ${offerId} ${offerName} ${checkoutUrl} ${itemCodes}`.toLowerCase();

    let detectedPlan: 'mensal' | 'anual' | 'vitalicio' | null = null;
    let matchedPlanId = '';

    const isVitalicioMatch =
      (envLifetimeId !== '' && (productId === envLifetimeId || offerId === envLifetimeId || searchTarget.includes(envLifetimeId))) ||
      CAKTO_PLANS.vitalicio.slugs.some((slug) => searchTarget.includes(slug)) ||
      CAKTO_PLANS.vitalicio.keywords.some((kw) => productName.includes(kw) || offerName.includes(kw) || itemCodes.includes(kw));

    const isAnualMatch =
      !isVitalicioMatch &&
      ((envAnnualId !== '' && (productId === envAnnualId || offerId === envAnnualId || searchTarget.includes(envAnnualId))) ||
        CAKTO_PLANS.anual.slugs.some((slug) => searchTarget.includes(slug)) ||
        CAKTO_PLANS.anual.keywords.some((kw) => productName.includes(kw) || offerName.includes(kw) || itemCodes.includes(kw)));

    const isMensalMatch =
      !isVitalicioMatch &&
      !isAnualMatch &&
      ((envMonthlyId !== '' && (productId === envMonthlyId || offerId === envMonthlyId || searchTarget.includes(envMonthlyId))) ||
        CAKTO_PLANS.mensal.slugs.some((slug) => searchTarget.includes(slug)) ||
        CAKTO_PLANS.mensal.keywords.some((kw) => productName.includes(kw) || offerName.includes(kw) || itemCodes.includes(kw)));

    if (isVitalicioMatch) {
      detectedPlan = 'vitalicio';
      matchedPlanId = envLifetimeId || CAKTO_PLANS.vitalicio.id;
    } else if (isAnualMatch) {
      detectedPlan = 'anual';
      matchedPlanId = envAnnualId || CAKTO_PLANS.anual.id;
    } else if (isMensalMatch) {
      detectedPlan = 'mensal';
      matchedPlanId = envMonthlyId || CAKTO_PLANS.mensal.id;
    }

    if (!detectedPlan) {
      console.error('[CAKTO-WEBHOOK] ERRO: Nenhum plano compatível foi identificado no payload recebido.');
      return new Response(
        JSON.stringify({
          error: 'Plano não identificado no payload da Cakto.',
          details: 'Não foi possível encontrar correspondência para o Mensal, Anual ou Vitalício.',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const planType: 'mensal' | 'anual' | 'vitalicio' = detectedPlan;
    const planId: string = productId || matchedPlanId;
    const canonicalPlan = planType === 'mensal' ? 'monthly' : planType === 'vitalicio' ? 'lifetime' : 'annual';
    const billingCycle = planType === 'mensal' ? 'monthly' : planType === 'vitalicio' ? 'one_time' : 'yearly';
    const accessType = planType === 'vitalicio' ? 'lifetime' : 'subscription';

    const rawAmount =
      data.payment?.amount ??
      data.amount ??
      data.price ??
      data.total_amount ??
      data.total ??
      CAKTO_PLANS[planType].defaultAmount;
    const parsedAmount = Number(rawAmount);
    const paidAmount = Number.isFinite(parsedAmount) && parsedAmount >= 0 ? parsedAmount : CAKTO_PLANS[planType].defaultAmount;

    // 10. Calcular data de expiração (expires_at)
    let expiresAt: string;
    if (planType === 'vitalicio') {
      expiresAt = new Date('9999-12-31T23:59:59.999Z').toISOString();
    } else if (planType === 'mensal') {
      expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    } else {
      expiresAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
    }

    const caktoCustomerId: string = String(
      data.customer?.id ||
      data.buyer?.id ||
      orderId ||
      customerEmail ||
      verifiedAuthEmail ||
      ''
    ).trim();

    // 11. Compra pré-cadastro: persiste payload normalizado de conciliação em webhook_events (P-03)
    if (!targetUserId) {
      if (!customerEmail) {
        return new Response(
          JSON.stringify({
            error: 'Comprador não identificado: nem user_id válido nem e-mail constam no payload.',
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      console.warn(
        `[CAKTO-WEBHOOK] Compra aprovada sem conta cadastrada no momento para ${customerEmail}. Registrando para conciliação segura pós-confirmação de e-mail.`
      );

      const fallbackEventId = orderId || `cakto_pending_${customerEmail}_${now.getTime()}`;
      const enrichedPayload = {
        ...(body && typeof body === 'object' ? body : { raw: body }),
        reconciliation: {
          customer_email: customerEmail,
          plan_id: planId,
          plan_type: planType,
          plan: canonicalPlan,
          billing_cycle: billingCycle,
          access_type: accessType,
          amount: paidAmount,
          currency: 'BRL',
          expires_at: expiresAt,
          provider_order_id: orderId || null,
          provider_transaction_id: transactionId || null,
          provider_customer_id: caktoCustomerId || null,
          recorded_at: nowIso,
        },
      };

      const pendingEventFull = {
        event_id: fallbackEventId,
        event_type: 'purchase_unassigned',
        provider: 'cakto',
        payload: enrichedPayload,
        status: 'pending_user_signup',
        processed: false,
        processed_at: null,
      };

      let { error: pendingErr } = await supabase
        .from('webhook_events')
        .upsert(pendingEventFull, { onConflict: 'event_id' });

      if (isMissingColumnError(pendingErr)) {
        const { processed: _omit, ...pendingEventMinimal } = pendingEventFull;
        const retryRes = await supabase
          .from('webhook_events')
          .upsert(pendingEventMinimal, { onConflict: 'event_id' });
        pendingErr = retryRes.error;
      }

      if (pendingErr) {
        console.error('[CAKTO-WEBHOOK] Falha crítica ao gravar compra pendente em webhook_events:', pendingErr);
        return new Response(
          JSON.stringify({
            error: 'Falha ao registrar compra para conciliação futura.',
            details: pendingErr.message,
          }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          pending_signup: true,
          message:
            'Webhook autenticado e armazenado. A licença será ativada automaticamente quando o comprador criar a conta e confirmar o e-mail.',
          email: customerEmail,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 12. Atualizar ou inserir (upsert) na tabela subscriptions com metadados completos (P-03)
    const effectiveCustomerEmail = customerEmail || verifiedAuthEmail || null;

    const fullSubscriptionData = {
      user_id: targetUserId,
      provider: 'cakto',
      provider_customer_id: caktoCustomerId || null,
      provider_order_id: orderId || null,
      provider_transaction_id: transactionId || null,
      provider_customer_email: effectiveCustomerEmail,
      cakto_customer_id: caktoCustomerId || null,
      plan_id: planId,
      plan_type: planType,
      plan: canonicalPlan,
      billing_cycle: billingCycle,
      access_type: accessType,
      status: 'active',
      amount: paidAmount,
      currency: 'BRL',
      current_period_start: nowIso,
      current_period_end: expiresAt,
      expires_at: expiresAt,
      cancel_at_period_end: false,
      canceled_at: null,
      updated_at: nowIso,
    };

    const minimalSubscriptionData = {
      user_id: targetUserId,
      plan_id: planId,
      plan_type: planType,
      plan: canonicalPlan,
      status: 'active',
      cakto_customer_id: caktoCustomerId || null,
      expires_at: expiresAt,
      current_period_start: nowIso,
      current_period_end: expiresAt,
      cancel_at_period_end: false,
      updated_at: nowIso,
    };

    let { error: upsertError } = await supabase
      .from('subscriptions')
      .upsert(fullSubscriptionData, { onConflict: 'user_id' });

    if (isMissingColumnError(upsertError)) {
      const fallbackSub = await supabase
        .from('subscriptions')
        .upsert(minimalSubscriptionData, { onConflict: 'user_id' });
      upsertError = fallbackSub.error;
    }

    if (upsertError) {
      console.error('[CAKTO-WEBHOOK] Erro ao salvar na tabela subscriptions:', upsertError);
      return new Response(
        JSON.stringify({
          error: 'Erro ao registrar assinatura no banco de dados.',
          details: upsertError.message,
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Registra evento processado na tabela webhook_events
    if (orderId) {
      try {
        const completedEventFull = {
          event_id: orderId,
          event_type: 'order_paid',
          provider: 'cakto',
          payload: body,
          status: 'completed',
          processed: true,
          processed_at: nowIso,
        };
        const { error: evtErr } = await supabase
          .from('webhook_events')
          .upsert(completedEventFull, { onConflict: 'event_id' });

        if (isMissingColumnError(evtErr)) {
          const { processed: _omit, ...completedEventMinimal } = completedEventFull;
          await supabase.from('webhook_events').upsert(completedEventMinimal, { onConflict: 'event_id' });
        }
      } catch (evtErr) {
        console.warn('[CAKTO-WEBHOOK] Aviso ao gravar em webhook_events:', evtErr);
      }
    }

    console.info(
      `[CAKTO-WEBHOOK] Assinatura ATIVADA com sucesso! Usuário: ${targetUserId} | Plano: ${planType} (${canonicalPlan}) | Expira em: ${expiresAt}`
    );

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Venda processada e assinatura ativada com sucesso.',
        user_id: targetUserId,
        plan_id: planId,
        plan_type: planType,
        plan: canonicalPlan,
        expires_at: expiresAt,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error: any) {
    console.error('[CAKTO-WEBHOOK] Erro inesperado ao processar webhook:', error);
    return new Response(
      JSON.stringify({ error: error?.message || 'Erro interno do servidor.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
}

if (typeof Deno !== 'undefined') {
  serve((req: Request) => handleCaktoWebhookRequest(req));
}
