// Edge Function do Supabase (Deno). Recebe os eventos da Cakto.
// Secrets necessários: CAKTO_WEBHOOK_SECRET (o mesmo cadastrado na Cakto).
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda Edge Function.
// Publicar com "Verify JWT" DESLIGADO (a Cakto não envia login do Supabase).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { tratarWebhookCakto } from './processar.ts';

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
