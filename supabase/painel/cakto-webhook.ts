// ARQUIVO GERADO por scripts/gerar-webhook-painel.ts: não edite aqui.
// Cole TUDO no editor do Supabase (função "cakto-webhook", Verify JWT desligado).

// Edge Function do Supabase (Deno). Recebe os eventos da Cakto.
// Secrets necessários: CAKTO_WEBHOOK_SECRET (o mesmo cadastrado na Cakto).
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda Edge Function.
// Publicar com "Verify JWT" DESLIGADO (a Cakto não envia login do Supabase).
import { createClient } from 'npm:@supabase/supabase-js@2';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((req) =>
  tratarWebhookCakto(req, {
    segredo: Deno.env.get('CAKTO_WEBHOOK_SECRET'),
    processar: async (payload) => {
      const { data, error } = await supabase.rpc('processar_evento_cakto', { p_payload: payload });
      if (error) throw error;
      return data;
    },
    registrarErro: (mensagem, detalhe) => console.error(`[cakto-webhook] ${mensagem}`, detalhe ?? ''),
  }),
);

/**
 * Lógica do webhook da Cakto, sem dependência do Deno (testada com Vitest em
 * src/test/webhook.test.ts). Toda a regra de assinatura fica no banco, na RPC
 * processar_evento_cakto; aqui só se valida a origem e se repassa o evento.
 *
 * Respostas:
 *   200  processado, repetido, ignorado ou guardado até o comprador criar a conta
 *   400  corpo inválido
 *   401  segredo ausente ou errado
 *   405  método diferente de POST
 *   422  evento recebido mas não aplicável (ex.: plano desconhecido): fica guardado com o erro;
 *        depois de corrigir o cadastro do plano, use "Reenviar evento" no painel da Cakto
 *   500  falha do servidor
 * A Cakto só reenvia sozinha em erro de rede/tempo esgotado (8 s); resposta não-2xx
 * aparece como falha no histórico do webhook e pode ser reenviada à mão.
 */

export interface DependenciasWebhook {
  /** Segredo configurado na Cakto e nos secrets da função (CAKTO_WEBHOOK_SECRET). */
  segredo: string | undefined;
  /** Chama public.processar_evento_cakto com service_role. */
  processar: (payload: Record<string, unknown>) => Promise<unknown>;
  registrarErro?: (mensagem: string, detalhe?: unknown) => void;
}

const CABECALHOS = { 'Content-Type': 'application/json; charset=utf-8' };

function resposta(status: number, corpo: Record<string, unknown>): Response {
  return new Response(JSON.stringify(corpo), { status, headers: CABECALHOS });
}

/** Comparação em tempo constante (não revela, pelo tempo de resposta, quantos caracteres acertaram). */
export function segredosIguais(a: string, b: string): boolean {
  const codificador = new TextEncoder();
  const x = codificador.encode(a);
  const y = codificador.encode(b);
  let diferenca = x.length ^ y.length;
  const tamanho = Math.max(x.length, y.length);
  for (let i = 0; i < tamanho; i++) diferenca |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diferenca === 0 && x.length > 0;
}

export async function tratarWebhookCakto(req: Request, deps: DependenciasWebhook): Promise<Response> {
  const registrarErro = deps.registrarErro ?? (() => undefined);

  if (req.method !== 'POST') return resposta(405, { erro: 'Use POST.' });

  const segredo = deps.segredo?.trim();
  if (!segredo) {
    registrarErro('CAKTO_WEBHOOK_SECRET não configurado: recusando todos os eventos.');
    return resposta(500, { erro: 'Webhook não configurado.' });
  }

  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return resposta(400, { erro: 'JSON inválido.' });
  }
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
    return resposta(400, { erro: 'Evento inválido.' });
  }
  const payload = corpo as Record<string, unknown>;

  // A Cakto envia o segredo no corpo ("secret"); aceitamos também no cabeçalho.
  const recebido = String(payload.secret ?? req.headers.get('x-cakto-secret') ?? '').trim();
  if (!segredosIguais(recebido, segredo)) {
    return resposta(401, { erro: 'Não autorizado.' });
  }

  const { secret: _removido, ...semSegredo } = payload;
  let resultado: unknown;
  try {
    resultado = await deps.processar(semSegredo);
  } catch (erro) {
    registrarErro('Falha ao processar evento da Cakto.', erro);
    const mensagem = (erro as { message?: string })?.message ?? '';
    if (/EVENTO_INVALIDO|Evento (inválido|sem identificação)/.test(mensagem)) {
      return resposta(400, { erro: mensagem });
    }
    return resposta(500, { erro: 'Falha ao processar o evento.' });
  }

  const r = (resultado ?? {}) as { ok?: boolean; erro?: string };
  if (r.ok === false) {
    registrarErro('Evento da Cakto não aplicado.', r.erro);
    return resposta(422, { ...r });
  }
  return resposta(200, { ...r });
}
