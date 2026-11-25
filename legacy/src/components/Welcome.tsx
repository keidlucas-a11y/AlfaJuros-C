import React, { useEffect, useState } from 'react';
import { LogOut, UserCheck, Shield, CheckCircle, Mail, Calendar, ShieldAlert, Users, Crown, RefreshCw } from 'lucide-react';
import { supabase, checkIsSupabaseConfigured } from '../lib/supabase';
import { normalizeRole } from '../lib/fortecredCalculations';

interface Props {
  userEmail: string;
  onSignOut: () => void;
}

interface UserProfile {
  id: string;
  email: string;
  role: 'ADMIN' | 'USER';
  created_at: string;
}

export const Welcome: React.FC<Props> = ({ userEmail, onSignOut }) => {
  const [role, setRole] = useState<'ADMIN' | 'USER'>('USER');
  const [loadingRole, setLoadingRole] = useState(true);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  useEffect(() => {
    fetchUserProfile();
  }, [userEmail]);

  const fetchUserProfile = async () => {
    setLoadingRole(true);
    try {
      if (!checkIsSupabaseConfigured()) {
        setRole('USER');
        return;
      }

      // Buscar perfil na tabela public.profiles
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile, error } = await supabase
          .from('profiles')
          .select('role, email')
          .eq('id', user.id)
          .maybeSingle();

        if (profile && profile.role) {
          const normRole = normalizeRole(profile.role) === 'ADMIN' ? 'ADMIN' : 'USER';
          setRole(normRole);
          if (normRole === 'ADMIN') {
            loadAdminUsersList();
          }
        }
      }
    } catch (err) {
      console.error('Erro ao buscar perfil do usuário:', err);
    } finally {
      setLoadingRole(false);
    }
  };

  const loadAdminUsersList = async () => {
    setLoadingUsers(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

      if (data) {
        setAllUsers(data as UserProfile[]);
      }
    } catch (err) {
      console.error('Erro ao carregar lista de usuários:', err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleSignOut = async () => {
    try {
      if (checkIsSupabaseConfigured()) {
        await supabase.auth.signOut();
      }
    } catch (err) {
      console.error('Erro ao sair:', err);
    } finally {
      onSignOut();
    }
  };

  const formattedDate = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="w-full max-w-xl mx-auto bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl shadow-slate-950/60 backdrop-blur-md relative overflow-hidden transition-all text-center">
      {/* Ambient background blur */}
      <div className="absolute -top-20 -right-20 w-56 h-56 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-20 -left-20 w-56 h-56 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Success Badge */}
      <div className="inline-flex items-center justify-center w-20 h-20 rounded-3xl bg-gradient-to-tr from-emerald-500/20 to-teal-500/20 border border-emerald-500/30 text-emerald-400 mb-6 shadow-xl shadow-emerald-950/30 animate-in zoom-in-95 duration-300">
        <UserCheck className="w-10 h-10" />
      </div>

      {/* Greeting Title */}
      <h1 className="text-3xl font-extrabold text-slate-100 tracking-tight">
        Bem-vindo!
      </h1>
      <p className="text-slate-400 text-sm mt-2 max-w-xs mx-auto">
        Você está autenticado e logado com sucesso no sistema.
      </p>

      {/* User Information Card */}
      <div className="mt-8 bg-slate-950/70 border border-slate-800/80 rounded-2xl p-5 text-left space-y-4 shadow-inner">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700/60 flex items-center justify-center text-slate-300 shrink-0">
              <Mail className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="overflow-hidden">
              <p className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">E-mail Cadastrado</p>
              <p className="text-sm font-semibold text-slate-200 truncate">{userEmail}</p>
            </div>
          </div>

          {/* Role Badge */}
          <div className="shrink-0">
            {role === 'ADMIN' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 shadow-sm">
                <Crown className="w-3.5 h-3.5 text-cyan-400" />
                ADMIN
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <Shield className="w-3.5 h-3.5 text-emerald-400" />
                USER
              </span>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-800/60 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-emerald-400" />
            <span>Perfil: <strong className="text-slate-200">{loadingRole ? 'Carregando...' : role}</strong></span>
          </div>
          <div className="flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-slate-500" />
            <span>{formattedDate}</span>
          </div>
        </div>
      </div>

      {/* Admin Panel (Apenas se o usuário for ADMIN) */}
      {role === 'ADMIN' && (
        <div className="mt-6 bg-slate-950/80 border border-cyan-500/30 rounded-2xl p-5 text-left shadow-lg">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-bold text-slate-200">Painel do Administrador (Usuários)</h3>
            </div>
            <button
              onClick={loadAdminUsersList}
              disabled={loadingUsers}
              className="p-1 text-slate-400 hover:text-cyan-400 transition-colors"
              title="Atualizar lista"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin text-cyan-400' : ''}`} />
            </button>
          </div>

          {allUsers.length > 0 ? (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {allUsers.map((u) => (
                <div key={u.id} className="flex items-center justify-between bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 text-xs">
                  <span className="text-slate-300 font-mono truncate max-w-[200px]">{u.email}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${u.role === 'ADMIN' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'bg-slate-800 text-slate-400'}`}>
                    {u.role}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 italic py-2">
              Rode o script SQL no Supabase para visualizar a lista completa de usuários com perfil de ADMIN.
            </p>
          )}
        </div>
      )}

      {/* Status indicator */}
      <div className="mt-6 flex items-center justify-center gap-2 text-xs text-emerald-400/90 bg-emerald-500/10 border border-emerald-500/20 py-2 px-4 rounded-full w-fit mx-auto">
        <CheckCircle className="w-3.5 h-3.5" />
        <span>Autenticação Supabase Integrada</span>
      </div>

      {/* Sign Out Button */}
      <div className="mt-8 pt-2">
        <button
          onClick={handleSignOut}
          type="button"
          className="w-full bg-slate-800 hover:bg-rose-600/90 active:bg-rose-700 text-slate-200 hover:text-white font-medium py-3.5 px-5 rounded-xl border border-slate-700/60 hover:border-rose-500/50 shadow-lg transition-all flex items-center justify-center gap-2.5 group"
        >
          <LogOut className="w-5 h-5 group-hover:-translate-x-1 transition-transform" />
          <span>Sair (Sign Out)</span>
        </button>
      </div>
    </div>
  );
};

