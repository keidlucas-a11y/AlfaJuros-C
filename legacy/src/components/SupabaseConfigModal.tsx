import React, { useState, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Database, Check, AlertCircle, RefreshCw, Key, Globe, Trash2 } from 'lucide-react';
import { getSupabaseConfig, updateSupabaseCredentials, clearSupabaseCredentials } from '../lib/supabase';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const sanitizeUrlInput = (raw: string): string =>
  raw
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim()
    .replace(/\/(rest|auth)\/v1\/?$/i, '')
    .replace(/\/+$/, '');

const sanitizeKeyInput = (raw: string): string =>
  raw.trim().replace(/^['"]+|['"]+$/g, '').trim();

const isSecretOrServiceRoleKey = (key: string): boolean => {
  const clean = sanitizeKeyInput(key);
  if (/^sb_secret_/i.test(clean)) return true;
  const parts = clean.split('.');
  if (parts.length === 3) {
    try {
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
      const payload = JSON.parse(atob(padded));
      if (payload?.role === 'service_role') return true;
    } catch {
      // Não é JWT padrão ou payload opaco
    }
  }
  return false;
};

export const SupabaseConfigModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const config = getSupabaseConfig();
  const getInitialUrl = () =>
    config.url.includes('xyzcompany') ||
    config.url.includes('placeholder-unconfigured') ||
    config.url.includes('seu-projeto.supabase.co')
      ? ''
      : config.url;
  const getInitialKey = () =>
    config.anonKey.includes('demoKeyPlaceholder') ||
    config.anonKey.includes('placeholder-unconfigured') ||
    config.anonKey.includes('sua_chave_publica')
      ? ''
      : config.anonKey;

  const [url, setUrl] = useState(getInitialUrl);
  const [anonKey, setAnonKey] = useState(getInitialKey);
  const [error, setError] = useState('');
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const latest = getSupabaseConfig();
      setUrl(
        latest.url.includes('xyzcompany') ||
          latest.url.includes('placeholder-unconfigured') ||
          latest.url.includes('seu-projeto.supabase.co')
          ? ''
          : latest.url
      );
      setAnonKey(
        latest.anonKey.includes('demoKeyPlaceholder') ||
          latest.anonKey.includes('placeholder-unconfigured') ||
          latest.anonKey.includes('sua_chave_publica')
          ? ''
          : latest.anonKey
      );
      setError('');
      setTestResult(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    setError('');
    try {
      const cleanUrl = sanitizeUrlInput(url);
      const cleanKey = sanitizeKeyInput(anonKey);

      if (!cleanUrl || !cleanKey) {
        throw new Error('Informe a URL do projeto e a Chave Anon antes de testar.');
      }
      if (!cleanUrl.startsWith('https://')) {
        throw new Error('A URL do projeto deve começar com https://');
      }
      if (isSecretOrServiceRoleKey(cleanKey)) {
        throw new Error(
          'Por segurança, nunca utilize a chave service_role / secret no navegador. Use apenas a chave pública (anon / public).'
        );
      }

      const testClient = createClient(cleanUrl, cleanKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });

      // 1. Testar serviço de autenticação com a chave informada
      const { error: authErr } = await testClient.auth.getSession();
      if (authErr) throw new Error(`Falha no Supabase Auth: ${authErr.message}`);

      // 2. Testar conectividade REST e existência das tabelas principais
      const { error: tableErr } = await testClient
        .from('profiles')
        .select('id')
        .limit(1);

      if (tableErr) {
        const msg = String(tableErr.message || '');
        const code = String(tableErr.code || '');
        if (msg.toLowerCase().includes('invalid api key') || code === 'PGRST301') {
          throw new Error('Chave Anon inválida para este projeto Supabase. Confira em Project Settings > API.');
        }
        if (msg.includes('relation "public.profiles" does not exist') || code === '42P01' || code === 'PGRST205') {
          setTestResult({
            success: true,
            message:
              'Supabase Auth conectado com sucesso! (Aviso: tabela "public.profiles" não localizada ou ainda não exposta; o cadastro continuará operando com fallback seguro.)',
          });
          return;
        }
        // Código 42501 para papel anônimo indica que a tabela existe e está protegida por RLS/REVOKE
        if (code !== '42501') {
          throw new Error(`Erro ao consultar public.profiles: ${msg}`);
        }
      }

      setTestResult({
        success: true,
        message: 'Conexão estabelecida com sucesso! Supabase Auth e banco de dados respondendo normalmente.',
      });
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err.message || 'Erro ao conectar ao Supabase.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = sanitizeUrlInput(url);
    const cleanKey = sanitizeKeyInput(anonKey);

    if (!cleanUrl || !cleanKey) {
      setError('Por favor, preencha a URL do projeto e a Chave Anon.');
      return;
    }
    if (!cleanUrl.startsWith('https://')) {
      setError('A URL deve começar com https://');
      return;
    }
    if (isSecretOrServiceRoleKey(cleanKey)) {
      setError(
        'Chave service_role detectada! Por segurança, cole apenas a chave pública (anon / public) encontrada em Project Settings > API.'
      );
      return;
    }
    updateSupabaseCredentials(cleanUrl, cleanKey);
    onClose();
  };

  const handleReset = () => {
    clearSupabaseCredentials();
    setUrl('');
    setAnonKey('');
    setTestResult(null);
    setError('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-lg w-full shadow-2xl relative text-left">
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-emerald-400" />
            <h3 className="text-lg font-semibold text-slate-100">Configuração do Supabase</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 text-sm font-medium transition-colors"
          >
            Fechar ✕
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 mt-4">
          <div className="text-xs text-slate-400 leading-relaxed space-y-1.5">
            <p>
              Conecte seu projeto Supabase copiando a <strong className="text-slate-200">Project URL</strong> e a chave pública{' '}
              <strong className="text-slate-200">anon / public</strong> em{' '}
              <span className="text-emerald-400 font-mono">Project Settings &gt; API</span> no painel do Supabase.
            </p>
            <p className="text-[11px] text-slate-500">
              Dica: para fixar permanentemente no ambiente, você também pode salvar{' '}
              <span className="font-mono text-slate-300">VITE_SUPABASE_URL</span> e{' '}
              <span className="font-mono text-slate-300">VITE_SUPABASE_ANON_KEY</span> no painel <strong>Secrets</strong> do AI Studio.
            </p>
          </div>

          {error && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1">
              <Globe className="w-3.5 h-3.5 text-slate-400" /> URL do Projeto Supabase
            </label>
            <input
              type="url"
              placeholder="https://your-project.supabase.co"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setError('');
              }}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1">
              <Key className="w-3.5 h-3.5 text-slate-400" /> Chave Anon / Public Key
            </label>
            <textarea
              rows={3}
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
              value={anonKey}
              onChange={(e) => {
                setAnonKey(e.target.value);
                setError('');
              }}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-mono resize-none"
            />
          </div>

          {testResult && (
            <div
              className={`p-3.5 rounded-xl text-xs flex items-start gap-2.5 ${
                testResult.success
                  ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'
              }`}
            >
              {testResult.success ? (
                <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <span className="flex-1 leading-relaxed">{testResult.message}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testing}
                className="text-xs text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-1.5 transition-colors bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1.5 rounded-lg border border-emerald-500/20 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                <span>{testing ? 'Testando...' : 'Testar Conexão'}</span>
              </button>

              {config.hasCustomCredentials && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="text-xs text-slate-400 hover:text-rose-300 font-medium flex items-center gap-1 transition-colors px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-rose-500/30"
                  title="Remover credenciais salvas neste navegador"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Limpar</span>
                </button>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-medium transition-colors flex items-center gap-1.5 shadow-lg shadow-emerald-950/40"
              >
                <Check className="w-3.5 h-3.5" /> Salvar e Conectar
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
