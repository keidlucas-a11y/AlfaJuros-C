import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Cliente Supabase ÚNICO da aplicação. A configuração vem exclusivamente das
 * variáveis de ambiente de build (VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY);
 * não existe mais configuração pela interface nem pelo localStorage.
 *
 * Os tipos do banco (Database) serão gerados na etapa 3 com `supabase gen types`.
 */

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const chaveAnon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigurado = Boolean(url && chaveAnon);

let cliente: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!url || !chaveAnon) {
    throw new Error(
      'Supabase não configurado: defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no arquivo .env (veja .env.example).',
    );
  }
  cliente ??= createClient(url, chaveAnon, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return cliente;
}
