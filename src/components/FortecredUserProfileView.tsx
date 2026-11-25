import React, { useState } from 'react';
import {
  User,
  Shield,
  Crown,
  UserCheck,
  PhoneCall,
  LogOut,
  Key,
  Mail,
  CheckCircle2,
  Lock,
  Activity,
  Edit3,
  Save,
} from 'lucide-react';
import { RoleType, AuditLog } from '../types/fortecred';
import { getAvatarById } from '../lib/fortecredAvatars';
import { supabase, checkIsSupabaseConfigured } from '../lib/supabase';

interface Props {
  userEmail: string;
  userName?: string;
  onUpdateUserName?: (name: string) => void;
  role: RoleType;
  auditLogs: AuditLog[];
  selectedAvatarId?: string;
  onOpenAvatarModal?: () => void;
  onSignOut: () => void;
}

export const FortecredUserProfileView: React.FC<Props> = ({
  userEmail,
  userName = '',
  onUpdateUserName,
  role,
  auditLogs,
  selectedAvatarId,
  onOpenAvatarModal,
  onSignOut,
}) => {
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState(userName || '');
  const [nameSuccessMsg, setNameSuccessMsg] = useState('');

  const currentAvatar = getAvatarById(selectedAvatarId);

  // Filtrar logs de auditoria do usuário logado
  const userLogs = auditLogs.filter(
    (log) => log.user_email.toLowerCase() === userEmail.toLowerCase()
  );

  const getRoleInfo = (r: RoleType) => {
    switch (r) {
      case 'ADMIN':
        return {
          title: 'Administrador do Sistema',
          desc: 'Acesso total irrestrito: gestão de taxas, aprovação de crédito, relatórios, caixa e cadastro de operadores.',
          badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
          icon: Crown,
          color: 'text-cyan-400',
        };
      case 'GERENTE':
        return {
          title: 'Gerente Operacional',
          desc: 'Gestão de contratos, aprovação de propostas de empréstimo, relatórios gerenciais e fluxo de caixa.',
          badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
          icon: UserCheck,
          color: 'text-emerald-400',
        };
      case 'OPERADOR':
        return {
          title: 'Operador de Crédito',
          desc: 'Cadastro de clientes, simulação de empréstimos e emissão de propostas para análise.',
          badgeClass: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
          icon: Shield,
          color: 'text-blue-400',
        };
      case 'COBRADOR':
        return {
          title: 'Agente de Cobrança',
          desc: 'Acompanhamento de inadimplência, registro de contatos de cobrança e recebimento de parcelas.',
          badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
          icon: PhoneCall,
          color: 'text-rose-400',
        };
    }
  };

  const currentRoleInfo = getRoleInfo(role);
  const RoleIcon = currentRoleInfo.icon;

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg('');
    if (!newPassword || newPassword.length < 6) {
      setPasswordMsg('A senha precisa ter no mínimo 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg('As senhas digitadas não coincidem.');
      return;
    }
    if (!checkIsSupabaseConfigured()) {
      setPasswordMsg('Servidor de autenticação não configurado para alterar a senha.');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setPasswordMsg(error.message || 'Não foi possível atualizar a senha no Supabase.');
        return;
      }
      setPasswordMsg('Senha atualizada com sucesso no Supabase Auth!');
      setTimeout(() => {
        setShowPasswordModal(false);
        setNewPassword('');
        setConfirmPassword('');
        setPasswordMsg('');
      }, 1800);
    } catch (err: any) {
      setPasswordMsg(err?.message || 'Erro de conexão ao atualizar a senha.');
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Banner de Apresentação do Perfil */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-blue-950/40 border border-cyan-500/30 rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-64 h-64 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative z-10">
          <div className="flex items-center gap-5">
            <div className="relative group">
              <button
                onClick={onOpenAvatarModal}
                className={`w-20 h-20 rounded-2xl bg-gradient-to-tr ${currentAvatar.gradient} border-2 ${currentAvatar.borderColor} flex items-center justify-center text-4xl shadow-xl ${currentAvatar.glowColor} transition-transform hover:scale-105 cursor-pointer`}
                title="Clique para trocar seu Avatar Doido"
              >
                {currentAvatar.emoji}
              </button>
              <span className="absolute -bottom-1 -right-1 w-6 h-6 bg-emerald-500 border-2 border-slate-900 rounded-full flex items-center justify-center" title="Sessão Ativa">
                <span className="w-2.5 h-2.5 bg-white rounded-full animate-ping" />
              </span>
            </div>

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-wide">
                  {userName || userEmail}
                </h1>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider border shadow-md ${currentRoleInfo.badgeClass}`}>
                  <RoleIcon className="w-3.5 h-3.5" />
                  {role}
                </span>
                <button
                  onClick={onOpenAvatarModal}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 transition-colors cursor-pointer"
                  title="Trocar Avatar Doido"
                >
                  <span>Avatar: {currentAvatar.name}</span>
                  <span className="text-sm">🎭</span>
                </button>
              </div>
              <p className="text-xs text-slate-400 mt-1 flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-cyan-400" /> {userEmail} • {currentRoleInfo.title}
              </p>
            </div>
          </div>

          {/* BOTÃO DE SAIR DESTAQUE PRINCIPAL */}
          <button
            type="button"
            onClick={onSignOut}
            className="w-full md:w-auto px-6 py-3.5 bg-gradient-to-r from-rose-600 via-rose-700 to-red-700 hover:from-rose-500 hover:to-rose-600 text-white font-extrabold rounded-2xl text-xs flex items-center justify-center gap-2.5 shadow-xl shadow-rose-900/40 border border-rose-500/30 transition-all hover:scale-105 active:scale-95 cursor-pointer"
          >
            <LogOut className="w-4 h-4 stroke-[2.5]" />
            <span>Sair do Sistema / Encerrar Sessão</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Painel da Esquerda: Detalhes da Conta & Permissões */}
        <div className="space-y-6">
          {/* Card Detalhes da Conta */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <h2 className="text-sm font-extrabold text-white uppercase tracking-wider flex items-center gap-2 border-b border-slate-800 pb-3">
              <User className="w-4 h-4 text-cyan-400" /> Dados da Conta ({currentRoleInfo.title})
            </h2>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Nome do Operador</span>
                {isEditingName ? (
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="text"
                      value={editedName}
                      onChange={(e) => setEditedName(e.target.value)}
                      placeholder="Seu Nome Completo"
                      className="flex-1 bg-slate-950 border border-cyan-500/50 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = editedName.trim();
                        if (trimmed) {
                          if (onUpdateUserName) onUpdateUserName(trimmed);
                          setIsEditingName(false);
                          setNameSuccessMsg('Nome atualizado com sucesso!');
                          setTimeout(() => setNameSuccessMsg(''), 3000);
                        }
                      }}
                      className="px-2.5 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-lg text-xs flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Save className="w-3.5 h-3.5" /> Salvar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditedName(userName);
                        setIsEditingName(false);
                      }}
                      className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs cursor-pointer transition-colors"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between mt-0.5">
                    <span className="text-white font-bold text-sm">
                      {userName || 'Não informado'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditedName(userName);
                        setIsEditingName(true);
                      }}
                      className="text-[11px] text-cyan-400 hover:text-cyan-300 font-semibold flex items-center gap-1 underline cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" /> Alterar Nome
                    </button>
                  </div>
                )}
                {nameSuccessMsg && (
                  <p className="text-[11px] text-emerald-400 font-medium mt-1 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> {nameSuccessMsg}
                  </p>
                )}
              </div>

              <div>
                <span className="text-slate-500 font-bold block text-[10px] uppercase">E-mail Cadastrado</span>
                <span className="font-mono text-slate-200 font-bold">{userEmail}</span>
              </div>

              <div>
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Perfil de Acesso</span>
                <span className="font-bold text-white flex items-center gap-1.5 mt-0.5">
                  <RoleIcon className={`w-4 h-4 ${currentRoleInfo.color}`} />
                  {currentRoleInfo.title} ({role})
                </span>
              </div>

              <div>
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Status da Conexão</span>
                <span className="text-emerald-400 font-bold flex items-center gap-1 mt-0.5">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Conectado via Supabase Auth
                </span>
              </div>

              <div>
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Identificador de Usuário</span>
                <span className="font-mono text-slate-400 text-[11px] block truncate">
                  usr_{userEmail.split('@')[0]}_{Math.abs(userEmail.length * 8923)}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800 space-y-2">
              <button
                onClick={() => setShowPasswordModal(true)}
                className="w-full py-2.5 bg-slate-950 hover:bg-slate-800 text-slate-200 font-bold rounded-xl text-xs border border-slate-800 flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Key className="w-3.5 h-3.5 text-cyan-400" /> Alterar Senha de Acesso
              </button>
            </div>


          </div>
        </div>

        {/* Painel Central / Direita: Logs do Operador */}
        <div className="lg:col-span-2 space-y-6">

          {/* Histórico Pessoal de Auditoria */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-extrabold text-white uppercase tracking-wider flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" /> Registro Pessoal de Atividades ({userLogs.length})
              </h2>
              <span className="text-[10px] text-slate-500 font-mono">Últimas ações efetuadas por você</span>
            </div>

            {userLogs.length === 0 ? (
              <div className="p-8 text-center bg-slate-950 rounded-2xl border border-slate-800 text-xs text-slate-500 italic">
                Nenhuma ação registrada nesta sessão para o e-mail {userEmail}.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {userLogs.map((log) => (
                  <div key={log.id} className="bg-slate-950 p-3 rounded-xl border border-slate-800/80 text-xs flex justify-between items-start">
                    <div className="space-y-1">
                      <span className="font-bold text-cyan-400 text-[11px] uppercase tracking-wider">{log.action}</span>
                      <p className="text-slate-200">{log.details}</p>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0 ml-3">{log.created_at}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal Alterar Senha */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-cyan-500/30 rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-extrabold text-white text-sm flex items-center gap-2">
                <Key className="w-4 h-4 text-cyan-400" /> Alterar Senha da Conta
              </h3>
              <button onClick={() => setShowPasswordModal(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleUpdatePassword} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-bold mb-1">Nova Senha</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Confirmar Nova Senha</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              {passwordMsg && (
                <div className={`p-3 rounded-xl border text-xs font-bold ${passwordMsg.includes('sucesso') ? 'bg-emerald-950/40 text-emerald-300 border-emerald-500/30' : 'bg-rose-950/40 text-rose-300 border-rose-500/30'}`}>
                  {passwordMsg}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingPassword}
                  className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-black font-extrabold rounded-xl"
                >
                  {isUpdatingPassword ? 'Salvando...' : 'Salvar Nova Senha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
