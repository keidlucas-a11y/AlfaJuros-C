/**
 * Junta a Edge Function cakto-webhook (index.ts + processar.ts) num arquivo só,
 * para colar no editor do painel do Supabase (Edge Functions › Deploy via Editor).
 * Uso: node scripts/gerar-webhook-painel.ts  (o teste avisa se ficar desatualizado)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const pasta = `${raiz}supabase/functions/cakto-webhook/`;
export const DESTINO = `${raiz}supabase/painel/cakto-webhook.ts`;

export function montarWebhookPainel(ler: (arquivo: string) => string = (a) => readFileSync(pasta + a, 'utf8')): string {
  const lf = (t: string) => t.replace(/\r\n/g, '\n').trimEnd();
  const processar = lf(ler('processar.ts'));
  const index = lf(ler('index.ts'))
    .split('\n')
    .filter((linha) => !linha.includes("from './processar.ts'"))
    .join('\n');
  return [
    '// ARQUIVO GERADO por scripts/gerar-webhook-painel.ts: não edite aqui.',
    '// Cole TUDO no editor do Supabase (função "cakto-webhook", Verify JWT desligado).',
    '',
    index,
    '',
    processar,
    '',
  ].join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(DESTINO, montarWebhookPainel());
  console.warn(`Gerado ${DESTINO}`);
}
