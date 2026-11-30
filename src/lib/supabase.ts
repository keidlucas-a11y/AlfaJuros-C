import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './banco.tipos';

/**
 * Cliente Supabase ÚNICO da aplicação. A configuração vem exclusivamente das
 * variáveis de ambiente de build (VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY);
 * não existe mais configuração pela interface nem pelo localStorage.
 *
 * Tipado com o banco (src/lib/banco.tipos.ts, gerado por `npm run tipos`).
 */

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const chaveAnon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigurado = Boolean(url && chaveAnon);

export type ClienteBanco = SupabaseClient<Database>;

let cliente: ClienteBanco | null = null;

export function getSupabase(): ClienteBanco {
  if (!url || !chaveAnon) {
    throw new Error(
      'Supabase não configurado: defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no arquivo .env (veja .env.example).',
    );
  }
  cliente ??= createClient<Database>(url, chaveAnon, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return cliente;
}
