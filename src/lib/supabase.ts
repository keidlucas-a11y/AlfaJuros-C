import {
  supabase,
  supabaseUrl,
  supabaseAnonKey,
  normalizeSupabaseUrl,
  reinitializeSupabaseClient,
} from '../supabaseClient';

export { supabase };

type ConfigChangeListener = (isConfigured: boolean) => void;
const configListeners = new Set<ConfigChangeListener>();

export const subscribeSupabaseConfigChange = (listener: ConfigChangeListener): (() => void) => {
  configListeners.add(listener);
  return () => {
    configListeners.delete(listener);
  };
};

const notifySupabaseConfigChange = () => {
  const configured = getSavedCredentials().isConfigured;
  isSupabaseConfigured = configured;
  configListeners.forEach((listener) => {
    try {
      listener(configured);
    } catch {
      // Ignora falha isolada de listener
    }
  });
};

const stripQuotes = (raw: string): string =>
  raw.trim().replace(/^['"]+|['"]+$/g, '').trim();

const isPlaceholderValue = (value: string): boolean => {
  const lower = stripQuotes(value).toLowerCase();
  return (
    !lower ||
    lower.includes('placeholder-unconfigured') ||
    lower.includes('sua-url-aqui') ||
    lower.includes('seu-projeto.supabase.co') ||
    lower.includes('your-project.supabase.co') ||
    lower.includes('sua_chave_publica') ||
    lower.includes('demokeyplaceholder') ||
    lower.includes('xyzcompany')
  );
};

const safeGetStorage = (key: string): string => {
  try {
    if (typeof localStorage !== 'undefined') {
      return stripQuotes(localStorage.getItem(key) || '');
    }
  } catch {
    // SSR / Node test fallback
  }
  return '';
};

const getSavedCredentials = () => {
  const rawCustomUrl = normalizeSupabaseUrl(safeGetStorage('supabase_url'));
  const rawCustomKey = safeGetStorage('supabase_anon_key');
  const customUrl =
    rawCustomUrl && !isPlaceholderValue(rawCustomUrl) && /^https?:\/\//i.test(rawCustomUrl)
      ? rawCustomUrl
      : '';
  const customKey = rawCustomKey && !isPlaceholderValue(rawCustomKey) ? rawCustomKey : '';

  const metaEnv = ((import.meta as any).env || {}) as Record<string, string | undefined>;
  const rawEnvUrl = normalizeSupabaseUrl(
    stripQuotes(
      metaEnv.VITE_SUPABASE_URL ||
        metaEnv.SUPABASE_URL ||
        metaEnv.NEXT_PUBLIC_SUPABASE_URL ||
        supabaseUrl ||
        ''
    )
  );
  const rawEnvKey = stripQuotes(
    metaEnv.VITE_SUPABASE_ANON_KEY ||
      metaEnv.SUPABASE_ANON_KEY ||
      metaEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      supabaseAnonKey ||
      ''
  );
  const envUrl =
    rawEnvUrl && !isPlaceholderValue(rawEnvUrl) && /^https?:\/\//i.test(rawEnvUrl) ? rawEnvUrl : '';
  const envKey = rawEnvKey && !isPlaceholderValue(rawEnvKey) ? rawEnvKey : '';

  const url = customUrl || envUrl;
  const anonKey = customKey || envKey;

  const isConfigured = Boolean(
    url &&
      anonKey &&
      !isPlaceholderValue(url) &&
      !isPlaceholderValue(anonKey) &&
      /^https?:\/\//i.test(url)
  );

  const hasCustomCredentials = Boolean(customUrl && customKey);

  return { url, anonKey, isConfigured, hasCustomCredentials };
};

export const checkIsSupabaseConfigured = (): boolean => getSavedCredentials().isConfigured;

export let isSupabaseConfigured: boolean = getSavedCredentials().isConfigured;

export const getSupabaseConfig = () => getSavedCredentials();

export const updateSupabaseCredentials = (url: string, key: string) => {
  const cleanUrl = normalizeSupabaseUrl(url);
  const cleanKey = stripQuotes(key);
  if (cleanUrl && cleanKey && typeof localStorage !== 'undefined') {
    localStorage.setItem('supabase_url', cleanUrl);
    localStorage.setItem('supabase_anon_key', cleanKey);
    reinitializeSupabaseClient();
    notifySupabaseConfigChange();
  }
};

export const clearSupabaseCredentials = () => {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('supabase_url');
    localStorage.removeItem('supabase_anon_key');
    reinitializeSupabaseClient();
    notifySupabaseConfigChange();
  }
};
