import React, { useState, useEffect } from 'react';
import { Mail, Lock, Eye, EyeOff, UserPlus, LogIn, AlertCircle, CheckCircle2, ShieldCheck, Info, User, Database } from 'lucide-react';
import { supabase, checkIsSupabaseConfigured, subscribeSupabaseConfigChange } from '../lib/supabase';
import { AlfaJurosLogoIcon } from './AlfaJurosLogo';
import { ensureUserTrialOnSignup } from '../lib/subscriptionService';
import { DEFAULT_AVATAR_ID, setStoredAvatarId } from '../lib/fortecredAvatars';
import {
  purgeLegacyUnscopedStorage,
  writeTenantArrayCache,
  writeTenantObjectCache,
} from '../lib/tenantIsolation';
import { INITIAL_COMPANY_SETTINGS, INITIAL_OVERDUE_SETTINGS } from '../lib/fortecredDemoData';

interface Props {
  onSwitchToLogin: () => void;
  onRegisterSuccess: (userEmail: string, userName?: string, userId?: string) => void;
  onOpenConfig: () => void;
}

export const Register: React.FC<Props> = ({ onSwitchToLogin, onRegisterSuccess, onOpenConfig }) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isConfigError, setIsConfigError] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isConfigured, setIsConfigured] = useState<boolean>(() => checkIsSupabaseConfigured());

  const isOfflineDemoAllowed = Boolean(
    import.meta.env.DEV && import.meta.env.VITE_ALLOW_OFFLINE_PREVIEW === 'true'
  );

  useEffect(() => {
    setIsConfigured(checkIsSupabaseConfigured());
    return subscribeSupabaseConfigChange((configured) => {
      setIsConfigured(configured);
      if (configured) {
        setIsConfigError(false);
        setError((prev) =>
          prev && prev.includes('Servidor de autenticação não configurado') ? null : prev
        );
      }
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsConfigError(false);
    setSuccessMessage(null);

    // 1. Validação de preenchimento dos campos
    if (!fullName.trim()) {
      setError('Por favor, informe seu nome completo para exibição no aplicativo.');
      return;
    }

    if (!email.trim() || !password || !confirmPassword) {
      setError('Por favor, preencha todos os campos obrigatórios.');
      return;
    }

    // 2. Validação do tamanho mínimo da senha
    if (password.length < 6) {
      setError('A senha deve possuir pelo menos 6 caracteres.');
      return;
    }

    // 3. Validação das senhas
    if (password !== confirmPassword) {
      setError('As senhas digitadas não coincidem. Por favor, verifique.');
      return;
    }

    setLoading(true);

    try {
      const cleanName = fullName.trim();
      const cleanEmail = email.trim();

      // Higieniza quaisquer chaves legadas sem escopo antes do cadastro
      purgeLegacyUnscopedStorage();

      if (!checkIsSupabaseConfigured()) {
        if (!isOfflineDemoAllowed) {
          setIsConfigError(true);
          onOpenConfig();
          throw new Error(
            'Servidor de autenticação não configurado. Conecte a URL e a Chave Anon do seu Supabase (ou defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nos Secrets) para criar sua conta.'
          );
        }
        await ensureUserTrialOnSignup('demo-user-' + cleanEmail, cleanEmail);
        await new Promise((resolve) => setTimeout(resolve, 800));
        setSuccessMessage('Conta cadastrada com sucesso! 5 dias de teste grátis ativados.');
        setTimeout(() => {
          onRegisterSuccess(cleanEmail, cleanName);
        }, 700);
        return;
      }

      // Autenticação oficial com Supabase Auth (sem enviar role editável no user_metadata)
      const { data, error: authError } = await supabase.auth.signUp({
        email: cleanEmail,
        password: password,
        options: {
          data: {
            full_name: cleanName,
            name: cleanName,
          },
        },
      });

      if (authError) {
        if (authError.message.includes('User already registered')) {
          throw new Error('Este e-mail já está cadastrado no sistema.');
        } else if (authError.message.includes('Database error saving new user')) {
          throw new Error('Erro no Supabase ao salvar novo usuário (Trigger do Banco de Dados). Atualize a Trigger handle_new_user() no SQL Editor do Supabase.');
        } else {
          throw new Error(authError.message);
        }
      }

      if (data.user) {
        // Tenta gravar na tabela public.profiles com o nome completo informado
        try {
          const { error: profileErr } = await supabase.from('profiles').upsert(
            {
              id: data.user.id,
              email: data.user.email || cleanEmail,
              full_name: cleanName,
            },
            { onConflict: 'id' }
          );

          if (profileErr) {
            console.warn('Aviso no upsert de perfil:', profileErr.message);
            // Fallback apenas com id e email se colunas adicionais falharem por RLS
            await supabase.from('profiles').upsert(
              {
                id: data.user.id,
                email: data.user.email || cleanEmail,
              },
              { onConflict: 'id' }
            );
          }
        } catch (err) {
          console.warn('Falha ao inserir na tabela profiles:', err);
        }

        // Garante a criação do período de teste gratuito de 5 dias no backend
        try {
          await ensureUserTrialOnSignup(data.user.id, data.user.email || cleanEmail);
        } catch (err) {
          console.warn('Aviso ao inicializar período de teste:', err);
        }

        // Inicializa o cache local EXCLUSIVAMENTE no namespace isolado da nova conta (100% zerado)
        const newTenantUid = data.user.id;
        setStoredAvatarId(DEFAULT_AVATAR_ID, newTenantUid);
        writeTenantObjectCache('user_name', newTenantUid, cleanName);
        writeTenantArrayCache('clients', newTenantUid, []);
        writeTenantArrayCache('loans', newTenantUid, []);
        writeTenantArrayCache('cash', newTenantUid, []);
        writeTenantArrayCache('collections', newTenantUid, []);
        writeTenantArrayCache('audit', newTenantUid, []);
        writeTenantArrayCache('brique_products', newTenantUid, []);
        writeTenantArrayCache('brique_sales', newTenantUid, []);
        writeTenantObjectCache('overdue_settings', newTenantUid, INITIAL_OVERDUE_SETTINGS);
        writeTenantObjectCache('company_settings', newTenantUid, INITIAL_COMPANY_SETTINGS);

        if (data.session) {
          // Usuário registrado e já autenticado
          setSuccessMessage('Cadastro criado com sucesso! Seu teste grátis de 5 dias já está liberado.');
          setTimeout(() => {
            onRegisterSuccess(data.user?.email || cleanEmail, cleanName, data.user?.id);
          }, 600);
        } else {
          // Requer confirmação por e-mail ou conta criada
          setSuccessMessage(
            'Conta criada com sucesso! 5 dias de teste grátis liberados. Verifique se seu projeto requer confirmação por e-mail ou faça login.'
          );
        }
      }
    } catch (err: any) {
      setError(err.message || 'Ocorreu um erro ao criar a conta.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto bg-slate-900/90 border border-slate-800 rounded-3xl p-8 shadow-2xl shadow-slate-950/60 backdrop-blur-md relative overflow-hidden transition-all">
      {/* Ambient background glow */}
      <div className="absolute -top-24 -left-24 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Header */}
      <div className="text-center mb-8">
        <div className="flex justify-center mb-4">
          <AlfaJurosLogoIcon className="w-20 h-20 sm:w-24 sm:h-24 shadow-2xl shadow-cyan-500/30 hover:scale-105 transition-transform" />
        </div>
        <h1 className="text-2xl font-bold text-slate-100 tracking-tight">Criar Nova Conta</h1>
        <p className="text-sm text-slate-400 mt-1">Preencha os dados abaixo para se cadastrar na AlfaJuros</p>
        <div className="mt-3.5 inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-slate-950/80 border border-slate-700/60 shadow-lg shadow-black/40 backdrop-blur-md transition-all hover:border-slate-600">
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-[10px] font-mono font-bold tracking-wider text-emerald-400 uppercase">
              5 Dias Grátis
            </span>
          </div>
          <span className="text-[12px] font-medium text-slate-300 pr-0.5 tracking-tight flex items-center gap-1.5">
            <span className="text-slate-600">•</span>
            <span>Sem cartão no cadastro</span>
          </span>
        </div>
      </div>

      {/* Supabase Connection Status / Demo Banner */}
      {!isConfigured && (
        isOfflineDemoAllowed ? (
          <div className="mb-6 p-3.5 bg-cyan-500/10 border border-cyan-500/20 rounded-2xl text-xs text-cyan-200/90 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">
              <span className="font-semibold text-cyan-300">Modo Demonstração Local:</span> O cadastro testará as validações em modo offline.
              <button
                onClick={onOpenConfig}
                type="button"
                className="block mt-1 text-emerald-400 font-medium underline hover:text-emerald-300 transition-colors"
              >
                ⚙️ Conectar ao Supabase real
              </button>
            </div>
          </div>
        ) : (
          <div className="mb-6 p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-xs text-amber-100/90 flex items-start gap-3">
            <Database className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">
              <p className="font-bold text-amber-300">Conexão com o Supabase necessária</p>
              <p className="mt-0.5 text-amber-200/80">
                Conecte a URL e a Chave Anon do seu projeto Supabase para criar sua conta com segurança.
              </p>
              <button
                onClick={onOpenConfig}
                type="button"
                className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-semibold transition-colors"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Configurar Conexão Supabase</span>
              </button>
            </div>
          </div>
        )
      )}

      {/* Error Alert */}
      {error && (
        <div className="mb-6 p-4 bg-rose-500/10 border border-rose-500/20 rounded-2xl text-rose-300 text-sm flex items-start gap-3 animate-in fade-in duration-200">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-400 mt-0.5" />
          <div className="flex-1">
            <span>{error}</span>
            {isConfigError && (
              <button
                type="button"
                onClick={onOpenConfig}
                className="mt-2 block text-xs font-bold text-emerald-400 hover:text-emerald-300 underline"
              >
                Conectar ao Supabase agora →
              </button>
            )}
          </div>
        </div>
      )}

      {/* Success Alert */}
      {successMessage && (
        <div className="mb-6 p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl text-emerald-300 text-sm flex items-start gap-3 animate-in fade-in duration-200">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400 mt-0.5" />
          <span className="flex-1 leading-relaxed">{successMessage}</span>
        </div>
      )}

      {/* Register Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Full Name Field */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
            Seu Nome Completo
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
              <User className="w-5 h-5" />
            </div>
            <input
              type="text"
              required
              placeholder="Ex: Lucas Keid"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full bg-slate-950/80 border border-slate-800 rounded-xl pl-11 pr-4 py-3 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
            />
          </div>
        </div>

        {/* Email Field */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
            Endereço de E-mail
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
              <Mail className="w-5 h-5" />
            </div>
            <input
              type="email"
              required
              placeholder="novo@usuario.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-slate-950/80 border border-slate-800 rounded-xl pl-11 pr-4 py-3 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
            />
          </div>
        </div>

        {/* Password Field */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
            Senha
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
              <Lock className="w-5 h-5" />
            </div>
            <input
              type={showPassword ? 'text' : 'password'}
              required
              placeholder="Mínimo 6 caracteres"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-slate-950/80 border border-slate-800 rounded-xl pl-11 pr-11 py-3 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 transition-colors"
            >
              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Confirm Password Field */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center justify-between">
            <span>Confirmar Senha</span>
            {confirmPassword && password === confirmPassword && (
              <span className="text-emerald-400 font-normal lowercase flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> senhas coincidem
              </span>
            )}
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
              <Lock className="w-5 h-5" />
            </div>
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              required
              placeholder="Repita a senha digitada"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={`w-full bg-slate-950/80 border rounded-xl pl-11 pr-11 py-3 text-sm text-slate-100 placeholder-slate-600 focus:outline-none transition-all ${
                confirmPassword && password !== confirmPassword
                  ? 'border-rose-500/80 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
                  : confirmPassword && password === confirmPassword
                  ? 'border-emerald-500/80 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
                  : 'border-slate-800 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 transition-colors"
            >
              {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
          {confirmPassword && password !== confirmPassword && (
            <p className="text-xs text-rose-400 mt-1 pl-1">As senhas não são iguais.</p>
          )}
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={loading}
          className="w-full bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-medium py-3.5 px-4 rounded-xl shadow-lg shadow-emerald-950/50 hover:shadow-emerald-900/60 transition-all flex items-center justify-center gap-2 group disabled:opacity-60 disabled:cursor-not-allowed mt-2"
        >
          {loading ? (
            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          ) : (
            <>
              <UserPlus className="w-5 h-5 group-hover:scale-105 transition-transform" />
              <span>Cadastrar</span>
            </>
          )}
        </button>
      </form>

      {/* Switch to Login */}
      <div className="mt-8 pt-6 border-t border-slate-800/80 text-center">
        <p className="text-sm text-slate-400">
          Já possui uma conta?{' '}
          <button
            onClick={onSwitchToLogin}
            type="button"
            className="text-emerald-400 font-semibold hover:text-emerald-300 hover:underline inline-flex items-center gap-1 transition-colors ml-1"
          >
            <LogIn className="w-4 h-4" /> Entrar
          </button>
        </p>
      </div>
    </div>
  );
};
