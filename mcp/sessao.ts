/**
 * Sessão do MCP: o servidor fala com o Supabase COMO o dono da conta (mesmas regras,
 * RLS e auditoria da tela). A senha NUNCA é guardada: o login (npm run mcp:login) grava
 * só a sessão (token renovável) em ~/.alfajuros/mcp-sessao.json, legível apenas pelo usuário.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const PASTA_SESSAO = join(homedir(), '.alfajuros');
export const ARQUIVO_SESSAO = join(PASTA_SESSAO, 'mcp-sessao.json');

/** Lê VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY do .env do projeto (ou das variáveis de ambiente). */
export function lerConfig(): { url: string; chaveAnonima: string } {
  const valores: Record<string, string> = {};
  // dist-mcp/servidor.mjs → ../.env ; mcp/*.ts (testes) → ../.env
  const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
  const arquivo = join(raiz, '.env');
  if (existsSync(arquivo)) {
    for (const linha of readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(linha);
      if (m) valores[m[1]!] = m[2]!.replace(/^["']|["']$/g, '');
    }
  }
  const url = process.env.VITE_SUPABASE_URL ?? valores.VITE_SUPABASE_URL;
  const chaveAnonima = process.env.VITE_SUPABASE_ANON_KEY ?? valores.VITE_SUPABASE_ANON_KEY;
  if (!url || !chaveAnonima) throw new Error(`Faltam VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY em ${arquivo}.`);
  return { url, chaveAnonima };
}

/** Armazenamento da sessão em arquivo (o supabase-js chama getItem/setItem ao logar e renovar). */
const armazenamentoArquivo = {
  ler(): Record<string, string> {
    try {
      return JSON.parse(readFileSync(ARQUIVO_SESSAO, 'utf8')) as Record<string, string>;
    } catch {
      return {};
    }
  },
  getItem(chave: string): string | null {
    return this.ler()[chave] ?? null;
  },
  setItem(chave: string, valor: string) {
    mkdirSync(PASTA_SESSAO, { recursive: true, mode: 0o700 });
    writeFileSync(ARQUIVO_SESSAO, JSON.stringify({ ...this.ler(), [chave]: valor }), { mode: 0o600 });
  },
  removeItem(chave: string) {
    const dados = this.ler();
    delete dados[chave];
    if (Object.keys(dados).length === 0) rmSync(ARQUIVO_SESSAO, { force: true });
    else writeFileSync(ARQUIVO_SESSAO, JSON.stringify(dados), { mode: 0o600 });
  },
};

export function criarClienteSupabase(): SupabaseClient {
  const { url, chaveAnonima } = lerConfig();
  return createClient(url, chaveAnonima, {
    auth: {
      storage: armazenamentoArquivo,
      storageKey: 'alfajuros-mcp',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
}
