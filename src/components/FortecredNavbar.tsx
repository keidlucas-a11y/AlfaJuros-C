import React, { useState, useRef, useEffect } from 'react';
import {
  Menu,
  X,
  Settings,
  User,
  UserCog,
  LogOut,
  ChevronDown,
  LayoutDashboard,
  Users,
  DollarSign,
  ShoppingBag,
  Calendar,
  Calculator,
  PieChart,
  Wallet,
  MessageSquare,
  Building2,
  Shield,
  Crown,
  Database,
  Bell,
  Plus,
  PlusCircle,
  UserPlus,
  MessageCircle,
  Home,
  Lock,
  Gift,
  HelpCircle,
  Smartphone,
  CheckCircle2,
  Palette,
  Handshake,
  History,
  CreditCard,
  Sparkles,
  Infinity as InfinityIcon,
  ChevronRight,
} from 'lucide-react';
import { RoleType } from '../types/fortecred';
import { getAvatarById } from '../lib/fortecredAvatars';
import { AlfaJurosLogoIcon } from './AlfaJurosLogo';
import { UserSubscription, AccessValidationResult } from '../types/subscription';

interface Props {
  userEmail: string;
  userName?: string;
  role: RoleType;
  activeTab: string;
  selectedAvatarId?: string;
  unreadNotificationsCount?: number;
  accessValidation?: AccessValidationResult;
  subscription?: UserSubscription | null;
  onOpenAvatarModal?: () => void;
  onOpenNotificationCenter?: () => void;
  onOpenMySubscription?: () => void;
  setActiveTab: (tab: string) => void;
  onSignOut: () => void;
  onLoadDemoData: () => void;
  onNewLoan?: () => void;
  onNewClient?: () => void;
  onNewBriqueSale?: () => void;
}

export const FortecredNavbar: React.FC<Props> = ({
  userEmail,
  userName: propUserName,
  role,
  activeTab,
  selectedAvatarId,
  unreadNotificationsCount = 0,
  accessValidation,
  subscription,
  onOpenAvatarModal,
  onOpenNotificationCenter,
  onOpenMySubscription,
  setActiveTab,
  onSignOut,
  onLoadDemoData,
  onNewLoan,
  onNewClient,
  onNewBriqueSale,
}) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isProfileDropdownOpen, setIsProfileDropdownOpen] = useState(false);
  const [isQuickActionOpen, setIsQuickActionOpen] = useState(false);

  const profileDropdownRef = useRef<HTMLDivElement>(null);
  const quickActionRef = useRef<HTMLDivElement>(null);

  const currentAvatar = getAvatarById(selectedAvatarId);

  // Extração do nome e iniciais do usuário
  const getUserDisplayName = (email: string, customName?: string) => {
    if (customName && customName.trim()) {
      return customName.trim().charAt(0).toUpperCase() + customName.trim().slice(1);
    }
    if (!email) return 'Usuário';
    const localPart = email.split('@')[0].replace(/[._-]/g, ' ');
    return localPart.charAt(0).toUpperCase() + localPart.slice(1);
  };

  const getUserInitials = (email: string, customName?: string) => {
    if (customName && customName.trim()) {
      const parts = customName.trim().split(/\s+/);
      if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
      }
      return customName.slice(0, 2).toUpperCase();
    }
    if (!email) return 'AJ';
    const clean = email.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return clean.slice(0, 2) || 'AJ';
  };

  const userName = getUserDisplayName(userEmail, propUserName);
  const userInitials = getUserInitials(userEmail, propUserName);

  // Fecha menus ao clicar fora ou apertar ESC
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        profileDropdownRef.current &&
        !profileDropdownRef.current.contains(event.target as Node)
      ) {
        setIsProfileDropdownOpen(false);
      }
      if (
        quickActionRef.current &&
        !quickActionRef.current.contains(event.target as Node)
      ) {
        setIsQuickActionOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSidebarOpen(false);
        setIsProfileDropdownOpen(false);
        setIsQuickActionOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Badge de Perfil do Usuário
  const getRoleLabel = () => {
    switch (role) {
      case 'ADMIN':
        return 'Administrador';
      case 'GERENTE':
        return 'Gerente';
      case 'COBRADOR':
        return 'Cobrador';
      default:
        return 'Operador';
    }
  };

  // Suporte via WhatsApp
  const handleOpenWhatsAppSupport = () => {
    const text = encodeURIComponent(`Olá! Preciso de suporte no sistema AlfaJuros.`);
    window.open(`https://wa.me/5571993382822?text=${text}`, '_blank');
    setIsProfileDropdownOpen(false);
    setIsSidebarOpen(false);
  };

  // Itens de Navegação da Sidebar Completa
  const sidebarNavItems = [
    { id: 'dashboard', label: 'Dashboard', icon: Home, roles: ['ADMIN', 'GERENTE', 'OPERADOR', 'COBRADOR'] },
    { id: 'clients', label: 'Clientes', icon: Users, roles: ['ADMIN', 'GERENTE', 'OPERADOR', 'COBRADOR'] },
    { id: 'loans', label: 'Parcelamentos', icon: DollarSign, roles: ['ADMIN', 'GERENTE', 'OPERADOR', 'COBRADOR'] },
    { id: 'agreements', label: 'Acordos', icon: Handshake, roles: ['ADMIN', 'GERENTE', 'OPERADOR', 'COBRADOR'] },
    { id: 'brique', label: 'Vendas (Brique)', icon: ShoppingBag, roles: ['ADMIN', 'GERENTE', 'OPERADOR', 'COBRADOR'] },
    { id: 'collections', label: 'Calendário & Vencimentos', icon: Calendar, roles: ['ADMIN', 'GERENTE', 'OPERADOR', 'COBRADOR'] },
    { id: 'simulator', label: 'Simulador de Empréstimos', icon: Calculator, roles: ['ADMIN', 'GERENTE', 'OPERADOR'] },
    { id: 'reports', label: 'Relatórios', icon: PieChart, roles: ['ADMIN', 'GERENTE'] },
    { id: 'cash', label: 'Caixa & Fluxo', icon: Wallet, roles: ['ADMIN', 'GERENTE'] },
    { id: 'automation', label: 'Automação & Notificações', icon: MessageSquare, roles: ['ADMIN', 'GERENTE', 'OPERADOR', 'COBRADOR'] },
    { id: 'credit_analysis', label: 'Análise de Crédito', icon: Shield, roles: ['ADMIN', 'GERENTE'] },
    { id: 'audit', label: 'Histórico & Auditoria', icon: History, roles: ['ADMIN', 'GERENTE', 'OPERADOR', 'COBRADOR'] },
    { id: 'backup', label: 'Backup & Restauração', icon: Database, roles: ['ADMIN', 'GERENTE', 'OPERADOR', 'COBRADOR'] },
    { id: 'settings', label: 'Gestão da Empresa', icon: Building2, roles: ['ADMIN', 'GERENTE', 'OPERADOR', 'COBRADOR'], isEnterprise: true },
  ].filter((item) => item.roles.includes(role));

  return (
    <>
      {/* 1. TOP HEADER BAR (EXATAMENTE COMO NAS IMAGENS DE REFERÊNCIA) */}
      <header className="bg-[#090d16] border-b border-slate-800/80 backdrop-blur-md sticky top-0 z-40 select-none">
        <div className="max-w-7xl mx-auto px-3 sm:px-6">
          <div className="flex items-center justify-between h-14 sm:h-16 gap-3">
            {/* LADO ESQUERDO: Botão Hambúrguer (☰) + Logo AlfaJuros */}
            <div className="flex items-center gap-3 sm:gap-4">
              <button
                onClick={() => {
                  setIsSidebarOpen(!isSidebarOpen);
                  setIsProfileDropdownOpen(false);
                  setIsQuickActionOpen(false);
                }}
                className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800/80 transition-all cursor-pointer border border-transparent hover:border-slate-700/60 active:scale-95"
                title="Abrir Menu de Navegação"
                aria-label="Abrir Menu"
              >
                <Menu className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2]" />
              </button>

              {/* Logo AlfaJuros com Ícone AJ Monograma */}
              <div
                className="flex items-center gap-2.5 sm:gap-3 cursor-pointer group select-none"
                onClick={() => {
                  setActiveTab('dashboard');
                  setIsSidebarOpen(false);
                  setIsProfileDropdownOpen(false);
                }}
              >
                {/* Logo AlfaJuros com Ícone AJ Monograma */}
                <AlfaJurosLogoIcon className="w-10 h-10 sm:w-11 sm:h-11 group-hover:scale-105 transition-transform" />

                <div className="flex items-baseline gap-0.5">
                  <span className="text-xl sm:text-2xl font-black tracking-tight text-cyan-400 font-sans drop-shadow-sm">
                    Alfa<span className="text-white font-black">Juros</span>
                  </span>
                </div>
              </div>
            </div>

            {/* LADO DIREITO: Botão Notificações + Perfil com Avatar Escolhido e Dropdown */}
            <div className="flex items-center gap-2 sm:gap-3">
              {/* Botão Acesso Rápido Assinatura SaaS com Status de Todos os Planos */}
              {onOpenMySubscription && (() => {
                const isLifetime =
                  accessValidation?.reason === 'lifetime_active' ||
                  accessValidation?.accessType === 'lifetime' ||
                  subscription?.access_type === 'lifetime' ||
                  subscription?.plan === 'lifetime' ||
                  subscription?.plan_type === 'vitalicio' ||
                  (typeof subscription?.plan_id === 'string' &&
                    (subscription.plan_id.includes('t6dv94b') ||
                      subscription.plan_id.includes('1132551') ||
                      subscription.plan_id === 'vitalicio'));

                const isTrial =
                  !isLifetime &&
                  (accessValidation?.reason === 'trial_active' ||
                    subscription?.status === 'trialing');

                const isMensal =
                  !isLifetime &&
                  !isTrial &&
                  (subscription?.plan_type === 'mensal' ||
                    subscription?.plan === 'monthly' ||
                    accessValidation?.plan === 'monthly' ||
                    (typeof subscription?.plan_id === 'string' &&
                      (subscription.plan_id.includes('m2xgmyr') ||
                        subscription.plan_id.includes('1132544') ||
                        subscription.plan_id === 'mensal')));

                const isAnnual = !isLifetime && !isTrial && !isMensal;

                const expirationDate = subscription?.expires_at || subscription?.current_period_end;
                const subDaysRemaining =
                  accessValidation?.subscriptionDaysRemaining !== undefined && accessValidation.subscriptionDaysRemaining > 0
                    ? accessValidation.subscriptionDaysRemaining
                    : expirationDate
                    ? Math.max(0, Math.ceil((new Date(expirationDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
                    : 0;

                const trialDaysRemaining = accessValidation?.trialDaysRemaining ?? subDaysRemaining ?? 0;

                const planTitle = isLifetime
                  ? 'Plano Vitalício'
                  : isTrial
                  ? 'Teste Gratuito'
                  : isMensal
                  ? 'Plano Mensal'
                  : 'Plano Anual';

                return (
                  <button
                    onClick={onOpenMySubscription}
                    className={`hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer shadow-sm ${
                      isLifetime
                        ? 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/40 hover:border-amber-400 text-amber-300 shadow-amber-500/10'
                        : isTrial
                        ? 'bg-cyan-500/10 hover:bg-cyan-500/20 border-cyan-500/40 hover:border-cyan-400 text-cyan-300 shadow-cyan-500/10'
                        : accessValidation?.hasAccess
                        ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/40 hover:border-emerald-400 text-emerald-300 shadow-emerald-500/10'
                        : 'bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/30 hover:border-rose-400 text-rose-300 shadow-rose-500/5'
                    }`}
                    title={
                      isLifetime
                        ? 'Plano Vitalício: Acesso Permanente'
                        : isTrial
                        ? `Teste Gratuito: ${trialDaysRemaining} dias restantes`
                        : `${planTitle}: ${subDaysRemaining} dias restantes`
                    }
                  >
                    {isLifetime ? (
                      <>
                        <InfinityIcon className="w-3.5 h-3.5 text-amber-400" />
                        <span className="text-[11px] font-extrabold text-amber-300">Plano Vitalício • Permanente</span>
                      </>
                    ) : isTrial ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping shrink-0" />
                        <span className="text-[11px] font-black text-cyan-300">
                          Teste Gratuito • {trialDaysRemaining}d
                        </span>
                      </>
                    ) : accessValidation?.hasAccess ? (
                      <>
                        <Crown className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-[11px] font-extrabold text-emerald-300">
                          {planTitle} • {subDaysRemaining}d
                        </span>
                      </>
                    ) : (
                      <>
                        <Crown className="w-3.5 h-3.5 text-rose-400" />
                        <span className="text-[11px] font-extrabold text-rose-300">Plano Expirado • Renovar</span>
                      </>
                    )}
                  </button>
                );
              })()}



              {/* Botão de Notificações */}
              <button
                onClick={onOpenNotificationCenter}
                className="relative p-2 rounded-xl bg-slate-900/90 border border-slate-800/80 hover:border-cyan-500/50 text-slate-300 hover:text-cyan-400 transition-all cursor-pointer shadow-sm"
                title="Central de Notificações"
              >
                <Bell className="w-4 h-4 text-cyan-400" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-[9px] font-black px-1.5 py-0.2 rounded-full border border-slate-950 shadow-md animate-pulse">
                    {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                  </span>
                )}
              </button>

              {/* Botão de Perfil com Avatar do Personagem Escolhido + Seta Dropdown */}
              <div className="relative" ref={profileDropdownRef}>
                <button
                  onClick={() => {
                    setIsProfileDropdownOpen(!isProfileDropdownOpen);
                    setIsSidebarOpen(false);
                    setIsQuickActionOpen(false);
                  }}
                  className={`flex items-center gap-1.5 p-1 pl-1.5 pr-2 rounded-2xl border transition-all cursor-pointer ${
                    isProfileDropdownOpen
                      ? 'bg-cyan-500/20 border-cyan-400/60 shadow-lg shadow-cyan-500/20'
                      : 'bg-slate-900/90 hover:bg-slate-800 border-slate-800/80 hover:border-slate-700'
                  }`}
                  title={`Perfil de ${userName} (${currentAvatar.name})`}
                >
                  <div
                    className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-tr ${currentAvatar.gradient} border ${currentAvatar.borderColor} flex items-center justify-center text-sm sm:text-base shadow-sm ${currentAvatar.glowColor}`}
                  >
                    {currentAvatar.emoji}
                  </div>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                      isProfileDropdownOpen ? 'rotate-180 text-cyan-400' : ''
                    }`}
                  />
                </button>

                {/* 2. USER PROFILE DROPDOWN (EXATAMENTE COMO NA IMAGEM 4) */}
                {isProfileDropdownOpen && (
                  <div className="absolute right-0 mt-2 w-64 sm:w-72 bg-[#0d121d] border border-slate-800 rounded-2xl shadow-2xl shadow-slate-950/95 p-3 space-y-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                    {/* Cabeçalho do Perfil com Avatar */}
                    <div className="px-2 py-2 border-b border-slate-800/80 flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-2xl bg-gradient-to-tr ${currentAvatar.gradient} border ${currentAvatar.borderColor} flex items-center justify-center text-xl shadow-md ${currentAvatar.glowColor} shrink-0`}
                      >
                        {currentAvatar.emoji}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-black text-white truncate">{userName}</h4>
                        <p className="text-xs text-slate-400 truncate">{userEmail}</p>
                        <div className="mt-1 flex items-center gap-1.5">
                          <Crown className="w-3.5 h-3.5 text-amber-400" />
                          <span className="text-xs font-bold text-cyan-400">
                            {getRoleLabel()}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Links do Dropdown */}
                    <div className="space-y-1 pt-1">
                      <button
                        onClick={() => {
                          setActiveTab('user_profile');
                          setIsProfileDropdownOpen(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white hover:bg-slate-800/80 transition-all text-left cursor-pointer"
                      >
                        <User className="w-4 h-4 text-slate-400" />
                        <span>Meu Perfil</span>
                      </button>

                      {onOpenMySubscription && (() => {
                        const isLifetime =
                          accessValidation?.reason === 'lifetime_active' ||
                          accessValidation?.accessType === 'lifetime' ||
                          subscription?.access_type === 'lifetime' ||
                          subscription?.plan === 'lifetime' ||
                          subscription?.plan_type === 'vitalicio' ||
                          (typeof subscription?.plan_id === 'string' &&
                            (subscription.plan_id.includes('t6dv94b') ||
                              subscription.plan_id.includes('1132551') ||
                              subscription.plan_id === 'vitalicio'));

                        const isTrial =
                          !isLifetime &&
                          (accessValidation?.reason === 'trial_active' ||
                            subscription?.status === 'trialing');

                        const isMensal =
                          !isLifetime &&
                          !isTrial &&
                          (subscription?.plan_type === 'mensal' ||
                            subscription?.plan === 'monthly' ||
                            accessValidation?.plan === 'monthly' ||
                            (typeof subscription?.plan_id === 'string' &&
                              (subscription.plan_id.includes('m2xgmyr') ||
                                subscription.plan_id.includes('1132544') ||
                                subscription.plan_id === 'mensal')));

                        const isAnnual = !isLifetime && !isTrial && !isMensal;

                        const expirationDate = subscription?.expires_at || subscription?.current_period_end;
                        const subDaysRemaining =
                          accessValidation?.subscriptionDaysRemaining !== undefined && accessValidation.subscriptionDaysRemaining > 0
                            ? accessValidation.subscriptionDaysRemaining
                            : expirationDate
                            ? Math.max(0, Math.ceil((new Date(expirationDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
                            : 0;

                        const trialDaysRemaining = accessValidation?.trialDaysRemaining ?? subDaysRemaining ?? 0;

                        const planTitle = isLifetime
                          ? 'Plano Vitalício'
                          : isTrial
                          ? 'Teste Gratuito'
                          : isMensal
                          ? 'Plano Mensal'
                          : 'Plano Anual';

                        return (
                          <button
                            onClick={() => {
                              onOpenMySubscription();
                              setIsProfileDropdownOpen(false);
                            }}
                            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left cursor-pointer border ${
                              isLifetime
                                ? 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30 text-amber-300'
                                : isTrial
                                ? 'bg-cyan-500/10 hover:bg-cyan-500/20 border-cyan-500/30 text-cyan-300'
                                : accessValidation?.hasAccess
                                ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-300 hover:text-emerald-200'
                                : 'bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/30 text-rose-300'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              {isLifetime ? (
                                <InfinityIcon className="w-4 h-4 text-amber-400" />
                              ) : isTrial ? (
                                <Sparkles className="w-4 h-4 text-cyan-400" />
                              ) : (
                                <CreditCard className="w-4 h-4 text-emerald-400" />
                              )}
                              <div>
                                <p className="font-extrabold text-[12px]">
                                  {planTitle}
                                </p>
                                {isLifetime ? (
                                  <p className="text-[10px] text-amber-400/90 font-medium">
                                    Acesso vitalício sem expiração
                                  </p>
                                ) : isTrial ? (
                                  <p className="text-[10px] text-cyan-400/90 font-medium">
                                    {trialDaysRemaining === 1
                                      ? 'Falta 1 dia de teste'
                                      : trialDaysRemaining === 0
                                      ? 'Teste expira hoje'
                                      : `Faltam ${trialDaysRemaining} dias de teste`}
                                  </p>
                                ) : accessValidation?.hasAccess ? (
                                  <p className="text-[10px] text-emerald-400/90 font-medium">
                                    {subDaysRemaining === 1
                                      ? 'Falta 1 dia de assinatura'
                                      : subDaysRemaining === 0
                                      ? 'Assinatura expira hoje'
                                      : `Faltam ${subDaysRemaining} dias de assinatura`}
                                  </p>
                                ) : (
                                  <p className="text-[10px] text-rose-400/90 font-medium">
                                    Assinatura expirada
                                  </p>
                                )}
                              </div>
                            </div>
                            <ChevronDown className="w-3.5 h-3.5 -rotate-90 opacity-60" />
                          </button>
                        );
                      })()}

                      <button
                        onClick={() => {
                          if (onOpenAvatarModal) onOpenAvatarModal();
                          setIsProfileDropdownOpen(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white hover:bg-slate-800/80 transition-all text-left cursor-pointer"
                      >
                        <Palette className="w-4 h-4 text-cyan-400" />
                        <span>Personalizar Avatar</span>
                      </button>

                      <button
                        onClick={() => {
                          setActiveTab('settings');
                          setIsProfileDropdownOpen(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white hover:bg-slate-800/80 transition-all text-left cursor-pointer"
                      >
                        <Settings className="w-4 h-4 text-slate-400" />
                        <span>Configurações</span>
                      </button>

                      <button
                        onClick={() => {
                          setActiveTab('audit');
                          setIsProfileDropdownOpen(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white hover:bg-slate-800/80 transition-all text-left cursor-pointer"
                      >
                        <History className="w-4 h-4 text-cyan-400" />
                        <span>Histórico & Auditoria</span>
                      </button>

                      <button
                        onClick={handleOpenWhatsAppSupport}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10 transition-all text-left cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Suporte WhatsApp</span>
                      </button>
                    </div>

                    {/* Botão Sair */}
                    <div className="pt-2 border-t border-slate-800/80">
                      <button
                        onClick={() => {
                          setIsProfileDropdownOpen(false);
                          onSignOut();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-400 hover:text-rose-300 hover:bg-rose-950/40 transition-all text-left cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Sair</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* 3. SIDEBAR / DRAWER LATERAL (EXATAMENTE COMO NA IMAGEM 3) */}
      {/* Backdrop */}
      {isSidebarOpen && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 transition-opacity animate-in fade-in duration-200"
        />
      )}

      {/* Gaveta Lateral Deslizante */}
      <aside
        className={`fixed top-0 left-0 bottom-0 w-72 sm:w-80 bg-[#070b13] border-r border-slate-800/90 z-50 flex flex-col justify-between transition-transform duration-300 ease-out shadow-2xl shadow-slate-950 ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Topo da Sidebar: Logo + Fechar */}
        <div>
          <div className="p-4 sm:p-5 border-b border-slate-800/80 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <AlfaJurosLogoIcon className="w-11 h-11 sm:w-12 sm:h-12" />
              <span className="text-xl font-black text-cyan-400 font-sans tracking-tight">
                Alfa<span className="text-white font-black">Juros</span>
              </span>
            </div>
            <button
              onClick={() => setIsSidebarOpen(false)}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Lista de Links de Navegação */}
          <nav className="p-3 space-y-1 overflow-y-auto max-h-[calc(100vh-180px)] no-scrollbar">
            {sidebarNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    setIsSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all text-left cursor-pointer ${
                    isActive
                      ? 'bg-[#0f2e46] text-cyan-300 border border-cyan-500/40 shadow-sm shadow-cyan-950'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-cyan-400' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </div>
                  {item.isEnterprise && (
                    <span className="text-[10px] font-black uppercase px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      ERP
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Rodapé da Sidebar: Usuário + Assinatura + Sair */}
        <div className="p-4 border-t border-slate-800/80 bg-[#06080e] space-y-3">
          {/* Status da Assinatura no Menu Lateral Mobile */}
          {onOpenMySubscription && (() => {
            const isLifetime =
              accessValidation?.reason === 'lifetime_active' ||
              accessValidation?.accessType === 'lifetime' ||
              subscription?.access_type === 'lifetime' ||
              subscription?.plan === 'lifetime' ||
              subscription?.plan_type === 'vitalicio' ||
              (typeof subscription?.plan_id === 'string' &&
                (subscription.plan_id.includes('t6dv94b') ||
                  subscription.plan_id.includes('1132551') ||
                  subscription.plan_id === 'vitalicio'));

            const isTrial =
              !isLifetime &&
              (accessValidation?.reason === 'trial_active' ||
                subscription?.status === 'trialing');

            const isMensal =
              !isLifetime &&
              !isTrial &&
              (subscription?.plan_type === 'mensal' ||
                subscription?.plan === 'monthly' ||
                accessValidation?.plan === 'monthly' ||
                (typeof subscription?.plan_id === 'string' &&
                  (subscription.plan_id.includes('m2xgmyr') ||
                    subscription.plan_id.includes('1132544') ||
                    subscription.plan_id === 'mensal')));

            const expirationDate = subscription?.expires_at || subscription?.current_period_end;
            const subDaysRemaining =
              accessValidation?.subscriptionDaysRemaining !== undefined && accessValidation.subscriptionDaysRemaining > 0
                ? accessValidation.subscriptionDaysRemaining
                : expirationDate
                ? Math.max(0, Math.ceil((new Date(expirationDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
                : 0;

            const trialDaysRemaining = accessValidation?.trialDaysRemaining ?? subDaysRemaining ?? 0;

            const planTitle = isLifetime
              ? 'Plano Vitalício'
              : isTrial
              ? 'Teste Gratuito'
              : isMensal
              ? 'Plano Mensal'
              : 'Plano Anual';

            return (
              <button
                onClick={() => {
                  setIsSidebarOpen(false);
                  onOpenMySubscription();
                }}
                className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-xs font-bold transition-all text-left cursor-pointer ${
                  isLifetime
                    ? 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30 text-amber-300'
                    : isTrial
                    ? 'bg-cyan-500/10 hover:bg-cyan-500/20 border-cyan-500/30 text-cyan-300'
                    : accessValidation?.hasAccess
                    ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/30 text-rose-300'
                }`}
              >
                <div className="flex items-center gap-2">
                  {isLifetime ? (
                    <InfinityIcon className="w-4 h-4 text-amber-400" />
                  ) : isTrial ? (
                    <Sparkles className="w-4 h-4 text-cyan-400" />
                  ) : (
                    <Crown className="w-4 h-4 text-emerald-400" />
                  )}
                  <div>
                    <span className="block text-[11px] font-black">{planTitle}</span>
                    <span className="text-[10px] opacity-80 font-normal">
                      {isLifetime
                        ? 'Acesso vitalício sem expiração'
                        : isTrial
                        ? `${trialDaysRemaining} dias restantes de teste`
                        : accessValidation?.hasAccess
                        ? `Faltam ${subDaysRemaining} dias de assinatura`
                        : 'Assinatura expirada'}
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 opacity-60" />
              </button>
            );
          })()}



          <div
            className="flex items-center gap-3 cursor-pointer p-1.5 rounded-xl hover:bg-slate-800/50 transition-all"
            onClick={() => {
              setActiveTab('user_profile');
              setIsSidebarOpen(false);
            }}
          >
            <div
              className={`w-9 h-9 rounded-2xl bg-gradient-to-tr ${currentAvatar.gradient} border ${currentAvatar.borderColor} flex items-center justify-center text-lg shrink-0 shadow-sm ${currentAvatar.glowColor}`}
            >
              {currentAvatar.emoji}
            </div>
            <div className="truncate flex-1">
              <h5 className="text-xs font-black text-white truncate">{userName}</h5>
              <p className="text-[10px] text-cyan-400 font-semibold">{getRoleLabel()}</p>
            </div>
          </div>

          <button
            onClick={() => {
              setIsSidebarOpen(false);
              onSignOut();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 transition-all text-left cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair</span>
          </button>
        </div>
      </aside>

      {/* 4. BOTÃO FLUTUANTE CENTRAL (+) E MENU DE AÇÕES RÁPIDAS */}
      {isQuickActionOpen && (
        <>
          <div
            onClick={() => setIsQuickActionOpen(false)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-40 transition-opacity animate-in fade-in duration-200"
          />
          <div
            ref={quickActionRef}
            className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 w-72 bg-slate-900/95 backdrop-blur-xl border border-cyan-500/30 rounded-3xl p-3 shadow-2xl shadow-cyan-950/50 space-y-1.5 animate-in slide-in-from-bottom-5 zoom-in-95 duration-200"
          >
            <div className="px-3 py-1.5 border-b border-slate-800 flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-cyan-400">
                Ações Rápidas
              </span>
              <span className="text-[10px] font-bold text-slate-400">AlfaJuros</span>
            </div>

            <button
              onClick={() => {
                setIsQuickActionOpen(false);
                if (onNewLoan) onNewLoan();
              }}
              className="w-full flex items-center gap-3 p-3 rounded-2xl bg-slate-950/70 hover:bg-slate-800 text-left transition-all border border-slate-800/80 hover:border-cyan-500/50 group cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 flex items-center justify-center group-hover:scale-110 transition-transform">
                <PlusCircle className="w-5 h-5" />
              </div>
              <div>
                <span className="text-sm font-black text-white block group-hover:text-cyan-300">
                  Novo Empréstimo
                </span>
                <span className="text-[11px] text-slate-400">Criar contrato e parcelas</span>
              </div>
            </button>

            <button
              onClick={() => {
                setIsQuickActionOpen(false);
                if (onNewClient) onNewClient();
              }}
              className="w-full flex items-center gap-3 p-3 rounded-2xl bg-slate-950/70 hover:bg-slate-800 text-left transition-all border border-slate-800/80 hover:border-emerald-500/50 group cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center justify-center group-hover:scale-110 transition-transform">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <span className="text-sm font-black text-white block group-hover:text-emerald-300">
                  Novo Cliente
                </span>
                <span className="text-[11px] text-slate-400">Cadastrar perfil com CPF</span>
              </div>
            </button>

            <button
              onClick={() => {
                setIsQuickActionOpen(false);
                if (onNewBriqueSale) {
                  onNewBriqueSale();
                } else {
                  setActiveTab('brique');
                }
              }}
              className="w-full flex items-center gap-3 p-3 rounded-2xl bg-slate-950/70 hover:bg-slate-800 text-left transition-all border border-slate-800/80 hover:border-amber-500/50 group cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center justify-center group-hover:scale-110 transition-transform">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-black text-white group-hover:text-amber-300">
                    Nova Venda
                  </span>
                  <span className="text-[11px] text-amber-400/90 font-bold lowercase bg-amber-500/15 px-1.5 py-0.2 rounded-md border border-amber-500/30">
                    (brique)
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">Vender produto do estoque</span>
              </div>
            </button>
          </div>
        </>
      )}

      {/* 5. BARRA DE NAVEGAÇÃO INFERIOR DOCK */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 border-t border-slate-800/90 shadow-[0_-8px_30px_rgba(0,0,0,0.9)] backdrop-blur-xl py-2 px-3 sm:px-6">
        <div className="max-w-md sm:max-w-lg mx-auto flex items-center justify-between relative">
          {/* 1. Início */}
          <button
            onClick={() => {
              setActiveTab('dashboard');
              setIsQuickActionOpen(false);
            }}
            className={`flex-1 flex flex-col items-center justify-center gap-1 py-1 px-1 rounded-2xl transition-all cursor-pointer ${
              activeTab === 'dashboard'
                ? 'text-cyan-400 font-black'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className={`p-1 rounded-xl transition-all ${activeTab === 'dashboard' ? 'bg-cyan-500/15 text-cyan-400' : ''}`}>
              <Home className="w-5 h-5" />
            </div>
            <span className="text-[11px] tracking-tight">Início</span>
          </button>

          {/* 2. Clientes */}
          <button
            onClick={() => {
              setActiveTab('clients');
              setIsQuickActionOpen(false);
            }}
            className={`flex-1 flex flex-col items-center justify-center gap-1 py-1 px-1 rounded-2xl transition-all cursor-pointer ${
              activeTab === 'clients'
                ? 'text-cyan-400 font-black'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className={`p-1 rounded-xl transition-all ${activeTab === 'clients' ? 'bg-cyan-500/15 text-cyan-400' : ''}`}>
              <Users className="w-5 h-5" />
            </div>
            <span className="text-[11px] tracking-tight">Clientes</span>
          </button>

          {/* 3. Botão Flutuante Central (+) */}
          <div className="flex-1 flex justify-center items-center">
            <button
              onClick={() => setIsQuickActionOpen(!isQuickActionOpen)}
              className={`w-13 h-13 sm:w-14 sm:h-14 rounded-full -mt-7 flex items-center justify-center transition-all duration-300 transform active:scale-90 hover:scale-105 shadow-xl cursor-pointer ring-4 ring-slate-950 ${
                isQuickActionOpen
                  ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-rose-500/40 rotate-90'
                  : 'bg-gradient-to-tr from-cyan-500 to-cyan-400 hover:from-cyan-400 hover:to-cyan-300 text-slate-950 shadow-[0_0_20px_rgba(6,182,212,0.6)]'
              }`}
              title={isQuickActionOpen ? 'Fechar ações' : 'Criar novo registro'}
              aria-label="Ações Rápidas"
            >
              {isQuickActionOpen ? (
                <X className="w-7 h-7 stroke-[3]" />
              ) : (
                <Plus className="w-7 h-7 stroke-[3]" />
              )}
            </button>
          </div>

          {/* 4. Calendário */}
          <button
            onClick={() => {
              setActiveTab('collections');
              setIsQuickActionOpen(false);
            }}
            className={`flex-1 flex flex-col items-center justify-center gap-1 py-1 px-1 rounded-2xl transition-all cursor-pointer ${
              activeTab === 'collections'
                ? 'text-cyan-400 font-black'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className={`p-1 rounded-xl transition-all ${activeTab === 'collections' ? 'bg-cyan-500/15 text-cyan-400' : ''}`}>
              <Calendar className="w-5 h-5" />
            </div>
            <span className="text-[11px] tracking-tight">Calendário</span>
          </button>

          {/* 5. Brique (Vendas & Estoque) */}
          <button
            onClick={() => {
              setActiveTab('brique');
              setIsQuickActionOpen(false);
              setIsSidebarOpen(false);
            }}
            className={`flex-1 flex flex-col items-center justify-center gap-1 py-1 px-1 rounded-2xl transition-all cursor-pointer ${
              activeTab === 'brique'
                ? 'text-amber-400 font-black'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className={`p-1 rounded-xl transition-all ${activeTab === 'brique' ? 'bg-amber-500/15 text-amber-400' : ''}`}>
              <ShoppingBag className="w-5 h-5" />
            </div>
            <span className="text-[11px] tracking-tight">Brique</span>
          </button>
        </div>
      </nav>
    </>
  );
};
