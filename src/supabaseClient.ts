import { createClient, SupabaseClient } from '@supabase/supabase-js';

const PLACEHOLDER_URL = 'https://placeholder-unconfigured.invalid';
const PLACEHOLDER_KEY = 'placeholder-unconfigured-anon-key';

const stripQuotes = (raw: string): string =>
  raw.trim().replace(/^['"]+|['"]+$/g, '').trim();

const safeGetLocalStorage = (key: string): string => {
  try {
    if (typeof localStorage !== 'undefined') {
      return stripQuotes(localStorage.getItem(key) || '');
    }
  } catch {
    // Ambiente sem localStorage (SSR / testes Node)
  }
  return '';
};

const metaEnv = ((import.meta as any).env || {}) as Record<string, string | undefined>;

const envUrl = stripQuotes(
  metaEnv.VITE_SUPABASE_URL ||
    metaEnv.SUPABASE_URL ||
    metaEnv.NEXT_PUBLIC_SUPABASE_URL ||
    ''
);

const envAnonKey = stripQuotes(
  metaEnv.VITE_SUPABASE_ANON_KEY ||
    metaEnv.SUPABASE_ANON_KEY ||
    metaEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
);

export const normalizeSupabaseUrl = (rawUrl: string): string =>
  stripQuotes(rawUrl)
    .replace(/\/(rest|auth)\/v1\/?$/i, '')
    .replace(/\/+$/, '');

const isPlaceholderCredential = (value: string): boolean => {
  const lower = stripQuotes(value).toLowerCase();
  return (
    !lower ||
    lower.includes('placeholder-unconfigured') ||
    lower.includes('sua-url-aqui') ||
    lower.includes('seu-projeto.') ||
    lower.includes('your-project.') ||
    lower.includes('sua_chave_publica') ||
    lower.includes('demokeyplaceholder') ||
    lower.includes('xyzcompany')
  );
};

export const supabaseUrl = normalizeSupabaseUrl(envUrl);
export const supabaseAnonKey = envAnonKey;

const getActiveUrl = (): string => {
  const saved = normalizeSupabaseUrl(safeGetLocalStorage('supabase_url'));
  const validSaved = saved && !isPlaceholderCredential(saved) && /^https?:\/\//i.test(saved) ? saved : '';
  const validEnv = supabaseUrl && !isPlaceholderCredential(supabaseUrl) && /^https?:\/\//i.test(supabaseUrl) ? supabaseUrl : '';
  return validSaved || validEnv || PLACEHOLDER_URL;
};

const getActiveKey = (): string => {
  const saved = safeGetLocalStorage('supabase_anon_key');
  const validSaved = saved && !isPlaceholderCredential(saved) ? saved : '';
  const validEnv = supabaseAnonKey && !isPlaceholderCredential(supabaseAnonKey) ? supabaseAnonKey : '';
  return validSaved || validEnv || PLACEHOLDER_KEY;
};

const buildClient = (): SupabaseClient =>
  createClient(getActiveUrl(), getActiveKey(), {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

let activeClient: SupabaseClient = buildClient();

export const reinitializeSupabaseClient = (): SupabaseClient => {
  activeClient = buildClient();
  return activeClient;
};

export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const value = (activeClient as any)[prop];
    return typeof value === 'function' ? value.bind(activeClient) : value;
  },
});
