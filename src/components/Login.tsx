import React, { useState, useEffect } from 'react';
import { Mail, Lock, Eye, EyeOff, LogIn, UserPlus, AlertCircle, Info, KeyRound, CheckCircle2, Database } from 'lucide-react';
import { supabase, checkIsSupabaseConfigured, subscribeSupabaseConfigChange } from '../lib/supabase';
import { AlfaJurosLogoIcon } from './AlfaJurosLogo';
import { purgeLegacyUnscopedStorage } from '../lib/tenantIsolation';

interface Props {
  onSwitchToRegister: () => void;
  onLoginSuccess: (userEmail: string, userName?: string, userId?: string) => void;
  onOpenConfig: () => void;
}

export const Login: React.FC<Props> = ({ onSwitchToRegister, onLoginSuccess, onOpenConfig }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isConfigError, setIsConfigError] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isConfigured, setIsConfigured] = useState<boolean>(() => checkIsSupabaseConfigured());
  const [isForgotPasswordOpen, setIsForgotPasswordOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);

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
        setForgotError((prev) =>
          prev && prev.includes('Servidor de autenticação não configurado') ? null : prev
        );
      }
    });
  }, []);

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotMessage(null);
    const cleanEmail = forgotEmail.trim();
    if (!cleanEmail) {
      setForgotError('Por favor, informe seu e-mail.');
      return;
    }

    setForgotLoading(true);
    try {
      if (!checkIsSupabaseConfigured()) {
        if (!isOfflineDemoAllowed) {
          onOpenConfig();
          throw new Error(
            'Servidor de autenticação não configurado. Conecte a URL e a Chave Anon do seu Supabase.'
          );
        }
        await new Promise((r) => setTimeout(r, 600));
        setForgotMessage('E-mail de recuperação enviado com sucesso (modo demonstração local)!');
        return;
      }

      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: window.location.origin,
      });

      if (resetErr) {
        throw resetErr;
      }

      setForgotMessage('Instruções para redefinição de senha enviadas para o seu e-mail!');
    } catch (err: any) {
      setForgotError(err?.message || 'Falha ao solicitar recuperação de senha.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsConfigError(false);
    setSuccessMessage(null);

    if (!email.trim() || !password.trim()) {
      setError('Por favor, preencha o e-mail e a senha.');
      return;
    }

    setLoading(true);

    try {
      if (!checkIsSupabaseConfigured()) {
        if (!isOfflineDemoAllowed) {
          setIsConfigError(true);
          onOpenConfig();
          throw new Error(
            'Servidor de autenticação não configurado. Conecte a URL e a Chave Anon do seu Supabase (ou defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nos Secrets) antes de acessar.'
          );
        }
        // Modo demonstração permitido exclusivamente em desenvolvimento local explícito
        await new Promise((resolve) => setTimeout(resolve, 800));
        if (password.length < 6) {
          throw new Error('A senha deve conter no mínimo 6 caracteres.');
        }
        setSuccessMessage('Login efetuado com sucesso (Modo Desenvolvimento Offline)!');
        setTimeout(() => {
          onLoginSuccess(email);
        }, 600);
        return;
      }

      // Higieniza chaves legadas sem escopo antes de autenticar nova sessão
      purgeLegacyUnscopedStorage();

      // Autenticação oficial com Supabase Auth
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: password,
      });

      if (authError) {
        if (authError.message.includes('Invalid login credentials')) {
          throw new Error('E-mail ou senha incorretos.');
        } else if (authError.message.includes('Email not confirmed')) {
          throw new Error('Por favor, confirme o seu e-mail antes de fazer login.');
        } else {
          throw new Error(authError.message);
        }
      }

      if (data.user) {
        const metadataName = data.user.user_metadata?.full_name || data.user.user_metadata?.name || '';
        setSuccessMessage('Login realizado com sucesso!');
        setTimeout(() => {
          onLoginSuccess(data.user?.email || email, metadataName, data.user?.id);
        }, 500);
      }
    } catch (err: any) {
      setError(err.message || 'Ocorreu um erro ao tentar entrar.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = () => {
    setEmail('usuario.demo@exemplo.com');
    setPassword('123456');
    setError(null);
  };

  return (
    <div className="w-full max-w-md mx-auto bg-slate-900/90 border border-slate-800 rounded-3xl p-8 shadow-2xl shadow-slate-950/60 backdrop-blur-md relative overflow-hidden transition-all">
      {/* Decorative ambient gradient */}
      <div className="absolute -top-24 -right-24 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Header */}
      <div className="text-center mb-8">
        <div className="flex justify-center mb-4">
          <AlfaJurosLogoIcon className="w-20 h-20 sm:w-24 sm:h-24 shadow-2xl shadow-cyan-500/30 hover:scale-105 transition-transform" />
        </div>
        <h1 className="text-2xl font-bold text-slate-100 tracking-tight">Acessar Conta</h1>
        <p className="text-sm text-slate-400 mt-1">Informe seus dados para entrar na plataforma AlfaJuros</p>
      </div>

      {/* Supabase Connection Status / Demo Banner */}
      {!isConfigured && (
        isOfflineDemoAllowed ? (
          <div className="mb-6 p-3.5 bg-cyan-500/10 border border-cyan-500/20 rounded-2xl text-xs text-cyan-200/90 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">
              <span className="font-semibold text-cyan-300">Modo Demonstração Local:</span> Você pode testar em modo offline ou conectar seu projeto Supabase.
              <button
                onClick={onOpenConfig}
                type="button"
                className="block mt-1 text-emerald-400 font-medium underline hover:text-emerald-300 transition-colors"
              >
                ⚙️ Configurar Supabase real
              </button>
            </div>
          </div>
        ) : (
          <div className="mb-6 p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-xs text-amber-100/90 flex items-start gap-3">
            <Database className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">
              <p className="font-bold text-amber-300">Conexão com o Supabase necessária</p>
              <p className="mt-0.5 text-amber-200/80">
                Conecte a URL e a Chave Anon do seu projeto Supabase para acessar ou cadastrar contas.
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
        <div className="mb-6 p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl text-emerald-300 text-sm flex items-center gap-3 animate-in fade-in duration-200">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400" />
          <span className="flex-1">{successMessage}</span>
        </div>
      )}

      {/* Login Form */}
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Email Field */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
            Endereço de E-mail
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
              <Mail className="w-5 h-5" />
            </div>
            <input
              type="email"
              required
              placeholder="seu@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-slate-950/80 border border-slate-800 rounded-xl pl-11 pr-4 py-3 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
            />
          </div>
        </div>

        {/* Password Field */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
            Senha de Acesso
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
              <Lock className="w-5 h-5" />
            </div>
            <input
              type={showPassword ? 'text' : 'password'}
              required
              placeholder="••••••••"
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
          <div className="mt-1.5 text-right">
            <button
              type="button"
              onClick={() => {
                setForgotEmail(email);
                setForgotError(null);
                setForgotMessage(null);
                setIsForgotPasswordOpen(true);
              }}
              className="text-xs text-slate-400 hover:text-emerald-400 transition-colors"
            >
              Esqueci minha senha
            </button>
          </div>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={loading}
          className="w-full bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-medium py-3.5 px-4 rounded-xl shadow-lg shadow-emerald-950/50 hover:shadow-emerald-900/60 transition-all flex items-center justify-center gap-2 group disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {loading ? (
            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          ) : (
            <>
              <LogIn className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
              <span>Entrar</span>
            </>
          )}
        </button>

        {/* Fill Demo Data Helper — exibido apenas em ambiente de desenvolvimento offline explícito */}
        {!isConfigured && isOfflineDemoAllowed && (
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={handleDemoLogin}
              className="text-xs text-slate-400 hover:text-emerald-400 transition-colors inline-flex items-center gap-1"
            >
              <KeyRound className="w-3.5 h-3.5 text-cyan-400" /> Preencher dados de teste
            </button>
          </div>
        )}
      </form>

      {/* Switch to Register */}
      <div className="mt-8 pt-6 border-t border-slate-800/80 text-center">
        <p className="text-sm text-slate-400">
          Ainda não tem uma conta?{' '}
          <button
            onClick={onSwitchToRegister}
            type="button"
            className="text-emerald-400 font-semibold hover:text-emerald-300 hover:underline inline-flex items-center gap-1 transition-colors ml-1"
          >
            <UserPlus className="w-4 h-4" /> Cadastrar
          </button>
        </p>
      </div>

      {/* Forgot Password Modal */}
      {isForgotPasswordOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl shadow-slate-950/90 relative">
            <h3 className="text-lg font-bold text-white mb-1">Recuperar Senha</h3>
            <p className="text-xs text-slate-400 mb-4">
              Informe seu e-mail cadastrado para receber o link de redefinição de senha.
            </p>

            {forgotError && (
              <div className="mb-4 p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{forgotError}</span>
              </div>
            )}

            {forgotMessage && (
              <div className="mb-4 p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{forgotMessage}</span>
              </div>
            )}

            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  E-mail
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    type="email"
                    required
                    placeholder="seu@email.com"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsForgotPasswordOpen(false)}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={forgotLoading}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {forgotLoading ? (
                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <span>Enviar Link</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
