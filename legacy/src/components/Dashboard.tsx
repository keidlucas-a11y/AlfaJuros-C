import React, { useState, useEffect } from 'react';
import {
  LogOut,
  UserCheck,
  Shield,
  CheckCircle,
  Mail,
  Calendar,
  Users,
  Crown,
  RefreshCw,
  LayoutDashboard,
  Database,
  User,
  Plus,
  Trash2,
  CheckSquare,
  Square,
  BarChart3,
  Clock,
  Key,
  Edit2,
  Save,
  X,
  DollarSign,
  Calculator,
  TrendingUp,
  CreditCard,
  FileText,
  AlertCircle
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { normalizeRole } from '../lib/fortecredCalculations';
import {
  filterRecordsForOwner,
  isValidTenantUserId,
  purgeLegacyUnscopedStorage,
  readTenantArrayCache,
  writeTenantArrayCache,
} from '../lib/tenantIsolation';
import { Loan, LoanStatus, ClientProfile, Installment, RoleType } from '../types/loan';
import { LoanSimulator } from './LoanSimulator';
import { LoanList } from './LoanList';
import { ClientManagement } from './ClientManagement';

interface Props {
  userEmail: string;
  onSignOut: () => void;
}

interface UserProfile {
  id: string;
  email: string;
  role: RoleType;
  created_at: string;
}

export function generateDashboardEntityId(prefix: string): string {
  const randomSuffix = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${randomSuffix}`;
}

export function computeDashboardInstallmentDueDateIso(monthsAhead: number, baseDate: Date = new Date()): string {
  const safeOffset = Math.max(1, Math.trunc(monthsAhead));
  const year = baseDate.getUTCFullYear();
  const month = baseDate.getUTCMonth() + safeOffset;
  const originalDay = baseDate.getUTCDate();
  const targetFirstOfMonth = new Date(Date.UTC(year, month, 1));
  const maxDayInTargetMonth = new Date(
    Date.UTC(targetFirstOfMonth.getUTCFullYear(), targetFirstOfMonth.getUTCMonth() + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(originalDay, maxDayInTargetMonth);
  const due = new Date(
    Date.UTC(targetFirstOfMonth.getUTCFullYear(), targetFirstOfMonth.getUTCMonth(), clampedDay)
  );
  return due.toISOString().slice(0, 10);
}

export const Dashboard: React.FC<Props> = ({ userEmail, onSignOut }) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'loans' | 'simulator' | 'clients' | 'profile' | 'admin'>('overview');
  const [role, setRole] = useState<RoleType>('USER');
  const [loadingRole, setLoadingRole] = useState(true);
  const [authUserId, setAuthUserId] = useState<string>('');

  // Perfil do Usuário
  const [userName, setUserName] = useState(userEmail.split('@')[0]);
  const [isEditingName, setIsEditingName] = useState(false);
  const [tempName, setTempName] = useState(userName);

  // Lista de Usuários do Sistema (Apenas para Admin)
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  // ESTADO DOS EMPRÉSTIMOS E CLIENTES (sempre inicia vazio, sem dados fictícios ou chaves globais)
  const [loans, setLoans] = useState<Loan[]>([]);
  const [clients, setClients] = useState<ClientProfile[]>([]);

  // Salvar alterações somente no cache escopado do usuário autenticado
  useEffect(() => {
    if (isValidTenantUserId(authUserId)) {
      writeTenantArrayCache('loans', authUserId, loans as any[]);
    }
  }, [loans, authUserId]);

  useEffect(() => {
    if (isValidTenantUserId(authUserId)) {
      writeTenantArrayCache('clients', authUserId, clients as any[]);
    }
  }, [clients, authUserId]);

  useEffect(() => {
    purgeLegacyUnscopedStorage();
    setLoans([]);
    setClients([]);
    setAuthUserId('');
    fetchUserProfileAndData();
  }, [userEmail]);

  const fetchUserProfileAndData = async () => {
    setLoadingRole(true);
    try {
      if (!isSupabaseConfigured) {
        setRole('USER');
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.id) {
        setLoans([]);
        setClients([]);
        return;
      }

      setAuthUserId(user.id);
      setLoans(readTenantArrayCache<Loan>('loans', user.id));
      setClients(readTenantArrayCache<ClientProfile>('clients', user.id));

      const { data: profile } = await supabase
        .from('profiles')
        .select('role, email')
        .eq('id', user.id)
        .maybeSingle();

      if (profile && profile.role) {
        const normRole = normalizeRole(profile.role) === 'ADMIN' ? 'ADMIN' : 'USER';
        setRole(normRole as RoleType);
        if (normRole === 'ADMIN') {
          loadAdminUsersList();
        }
      }

      await syncWithSupabaseDB(user.id);
    } catch (err) {
      console.error('Erro ao buscar perfil do usuário:', err);
    } finally {
      setLoadingRole(false);
    }
  };

  // Sincronização estritamente isolada por user_id autenticado (incluindo loan_installments)
  const syncWithSupabaseDB = async (verifiedUserId: string) => {
    try {
      if (!isSupabaseConfigured || !isValidTenantUserId(verifiedUserId)) return;

      const [{ data: remoteLoans }, { data: remoteInstallments }, { data: remoteClients }] = await Promise.all([
        supabase
          .from('loans')
          .select('*')
          .eq('user_id', verifiedUserId)
          .order('created_at', { ascending: false }),
        supabase
          .from('loan_installments')
          .select('*')
          .eq('user_id', verifiedUserId)
          .order('number', { ascending: true }),
        supabase
          .from('clients')
          .select('*')
          .eq('user_id', verifiedUserId)
          .order('created_at', { ascending: false }),
      ]);

      if (remoteLoans) {
        const ownedLoans = filterRecordsForOwner(remoteLoans as any[], verifiedUserId, {
          requireExplicitOwner: true,
        });
        const ownedInstallments = filterRecordsForOwner((remoteInstallments as any[]) || [], verifiedUserId, {
          requireExplicitOwner: true,
        });
        const loansWithInstallments = ownedLoans.map((loan: any) => {
          const matchedInsts = ownedInstallments
            .filter((inst: any) => String(inst.loan_id) === String(loan.id))
            .sort((a: any, b: any) => Number(a.number || 0) - Number(b.number || 0));
          return {
            ...loan,
            amount: Number(loan.amount ?? loan.released_amount ?? loan.requested_amount ?? 0),
            total_payable: Number(loan.total_payable ?? loan.total_amount ?? 0),
            monthly_payment: Number(loan.monthly_payment ?? 0),
            installments: matchedInsts.length > 0 ? matchedInsts : loan.installments || [],
          };
        });
        setLoans(loansWithInstallments as Loan[]);
      }

      if (remoteClients) {
        setClients(
          filterRecordsForOwner(remoteClients as any[], verifiedUserId, {
            requireExplicitOwner: true,
          }) as ClientProfile[]
        );
      }
    } catch (err) {
      console.warn('Supabase DB Sync: usando cache isolado do usuário.', err);
    }
  };

  const loadAdminUsersList = async () => {
    setLoadingUsers(true);
    try {
      if (!isSupabaseConfigured) return;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.id) return;
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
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

  // HANDLERS PARA EMPRÉSTIMOS
  const handleRequestLoan = async (newLoanData: Omit<Loan, 'id' | 'created_at'>) => {
    if (!isSupabaseConfigured) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) return;

    const newId = generateDashboardEntityId('loan');
    const now = new Date();
    const nowIso = now.toISOString();

    const installments: Installment[] = Array.from({ length: newLoanData.months }, (_, i) => ({
      id: `inst_${newId}_${i + 1}`,
      loan_id: newId,
      number: i + 1,
      due_date: computeDashboardInstallmentDueDateIso(i + 1, now),
      amount: newLoanData.monthly_payment,
      status: 'EM_ABERTO',
    }));

    const completeLoan: Loan & { user_id: string } = {
      ...newLoanData,
      id: newId,
      user_id: user.id,
      created_at: nowIso,
      installments,
    };

    setLoans([completeLoan, ...loans]);

    try {
      const { installments: _omitInstallments, ...loanRowBase } = completeLoan;
      const loanDbRow = {
        ...loanRowBase,
        contract_number: `CTR-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        requested_amount: newLoanData.amount,
        released_amount: newLoanData.amount,
        operator_email: userEmail,
      };
      const { error: loanInsertErr } = await supabase.from('loans').insert([loanDbRow]);
      if (!loanInsertErr && installments.length > 0) {
        const installmentDbRows = installments.map((inst) => ({
          id: inst.id,
          loan_id: newId,
          user_id: user.id,
          number: inst.number,
          installment_number: inst.number,
          due_date: inst.due_date,
          amount: inst.amount,
          paid_amount: 0,
          status: 'EM_ABERTO',
        }));
        await supabase.from('loan_installments').insert(installmentDbRows);
      }
    } catch (err) {
      console.warn('Erro ao inserir empréstimo e parcelas no Supabase:', err);
    }
  };

  const handleUpdateStatus = async (loanId: string, newStatus: LoanStatus) => {
    if (!isSupabaseConfigured) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) return;

    setLoans(loans.map(l => l.id === loanId ? { ...l, status: newStatus } : l));

    try {
      await supabase.from('loans').update({ status: newStatus }).eq('id', loanId).eq('user_id', user.id);
    } catch (err) {
      console.warn('Erro ao atualizar status no Supabase:', err);
    }
  };

  const handleToggleInstallment = async (loanId: string, installmentId: string) => {
    let nextStatus: 'PAGA' | 'EM_ABERTO' = 'PAGA';
    let nextPaidAt: string | undefined = new Date().toISOString();
    let targetAmount = 0;

    setLoans((prevLoans) =>
      prevLoans.map((loan) => {
        if (loan.id !== loanId) return loan;
        const updatedInstallments = loan.installments?.map((i) => {
          if (i.id !== installmentId) return i;
          const isCurrentlyPaid = i.status === 'PAGA';
          nextStatus = isCurrentlyPaid ? 'EM_ABERTO' : 'PAGA';
          nextPaidAt = isCurrentlyPaid ? undefined : new Date().toISOString();
          targetAmount = Number(i.amount || 0);
          return {
            ...i,
            status: nextStatus,
            paid_at: nextPaidAt,
          };
        });
        return { ...loan, installments: updatedInstallments };
      })
    );

    if (!isSupabaseConfigured) return;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.id) return;
      await supabase
        .from('loan_installments')
        .update({
          status: nextStatus,
          paid_at: nextPaidAt ?? null,
          paid_amount: nextStatus === 'PAGA' ? targetAmount : 0,
          updated_at: new Date().toISOString(),
        })
        .eq('id', installmentId)
        .eq('loan_id', loanId)
        .eq('user_id', user.id);
    } catch (err) {
      console.warn('Erro ao atualizar parcela no Supabase:', err);
    }
  };

  // HANDLERS PARA CLIENTES
  const handleAddClient = async (newClientData: Omit<ClientProfile, 'id' | 'created_at'>) => {
    if (!isSupabaseConfigured) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) return;

    const newClient: ClientProfile & { user_id: string } = {
      ...newClientData,
      id: generateDashboardEntityId('c'),
      user_id: user.id,
      created_at: new Date().toISOString(),
    };
    setClients([newClient, ...clients]);

    try {
      await supabase.from('clients').insert([newClient]);
    } catch (err) {
      console.warn('Erro ao inserir cliente no Supabase:', err);
    }
  };

  const handleDeleteClient = async (id: string) => {
    if (!isSupabaseConfigured) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) return;

    setClients(clients.filter(c => c.id !== id));
    try {
      await supabase.from('clients').delete().eq('id', id).eq('user_id', user.id);
    } catch (err) {
      console.warn('Erro ao excluir cliente no Supabase:', err);
    }
  };

  const handleSignOut = async () => {
    try {
      if (isSupabaseConfigured) {
        await supabase.auth.signOut();
      }
    } catch (err) {
      console.error('Erro ao sair:', err);
    } finally {
      onSignOut();
    }
  };

  // MÉTRICAS FINANCEIRAS
  const totalAmountLoaned = loans
    .filter(l => l.status === 'APROVADO' || l.status === 'QUITADO')
    .reduce((acc, l) => acc + l.amount, 0);

  const totalPayable = loans
    .filter(l => l.status === 'APROVADO' || l.status === 'QUITADO')
    .reduce((acc, l) => acc + l.total_payable, 0);

  const totalInterestExpected = totalPayable - totalAmountLoaned;

  const activeLoansCount = loans.filter(l => l.status === 'APROVADO').length;
  const pendingLoansCount = loans.filter(l => l.status === 'EM_ANALISE').length;

  const formattedDate = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="w-full max-w-6xl mx-auto space-y-6 animate-in fade-in duration-300">
      {/* Top Banner Header */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-2xl backdrop-blur-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-500/20 to-teal-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0 shadow-lg shadow-emerald-950/40">
            <DollarSign className="w-8 h-8" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-extrabold text-slate-100">CrediApp • Empréstimos</h1>
              {role === 'ADMIN' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  <Crown className="w-3 h-3" /> ADMIN
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  <Shield className="w-3 h-3" /> USER
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
              <span>{userEmail}</span>
              <span className="text-slate-600">•</span>
              <span>{formattedDate}</span>
            </p>
          </div>
        </div>

        <button
          onClick={handleSignOut}
          type="button"
          className="text-xs px-4 py-2.5 bg-slate-800 hover:bg-rose-600/90 text-slate-300 hover:text-white rounded-xl border border-slate-700/60 hover:border-rose-500/40 transition-all flex items-center gap-2 font-medium"
        >
          <LogOut className="w-4 h-4" />
          <span>Sair da Conta</span>
        </button>
      </div>

      {/* Navigation Tabs Bar */}
      <div className="flex items-center gap-2 border-b border-slate-800/80 pb-2 overflow-x-auto scrollbar-none">
        <button
          onClick={() => setActiveTab('overview')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
            activeTab === 'overview'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950/50'
              : 'bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800/80'
          }`}
        >
          <LayoutDashboard className="w-4 h-4" />
          <span>Visão Geral</span>
        </button>

        <button
          onClick={() => setActiveTab('loans')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
            activeTab === 'loans'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950/50'
              : 'bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800/80'
          }`}
        >
          <DollarSign className="w-4 h-4 text-emerald-400" />
          <span>Empréstimos ({loans.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('simulator')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
            activeTab === 'simulator'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950/50'
              : 'bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800/80'
          }`}
        >
          <Calculator className="w-4 h-4" />
          <span>Simular Crédito</span>
        </button>

        <button
          onClick={() => setActiveTab('clients')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
            activeTab === 'clients'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950/50'
              : 'bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800/80'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Clientes Mutuários ({clients.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('profile')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
            activeTab === 'profile'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950/50'
              : 'bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800/80'
          }`}
        >
          <User className="w-4 h-4" />
          <span>Meu Perfil</span>
        </button>

        {role === 'ADMIN' && (
          <button
            onClick={() => setActiveTab('admin')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
              activeTab === 'admin'
                ? 'bg-cyan-600 text-white shadow-lg shadow-cyan-950/50'
                : 'bg-slate-900/60 hover:bg-slate-800 text-cyan-400/90 border border-cyan-500/30'
            }`}
          >
            <Crown className="w-4 h-4 text-cyan-300" />
            <span>Painel Admin</span>
          </button>
        )}
      </div>

      {/* TAB 1: VISÃO GERAL (OVERVIEW FINANCIAL METRICS) */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Main Financial KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">Total Emprestado</span>
                <DollarSign className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-xl font-extrabold text-slate-100 font-mono mt-2">
                {totalAmountLoaned.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
              </p>
              <p className="text-[11px] text-emerald-400 mt-1 font-medium">Contratos aprovados e ativos</p>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">Juros Projetados</span>
                <TrendingUp className="w-4 h-4 text-cyan-400" />
              </div>
              <p className="text-xl font-extrabold text-cyan-300 font-mono mt-2">
                {totalInterestExpected.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
              </p>
              <p className="text-[11px] text-cyan-400/90 mt-1 font-medium">Retorno em rendimentos</p>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">Contratos Ativos</span>
                <CheckCircle className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-xl font-extrabold text-slate-100 font-mono mt-2">{activeLoansCount} ativos</p>
              <p className="text-[11px] text-slate-400 mt-1">{pendingLoansCount} em análise pendente</p>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">Status do Banco</span>
                <Database className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-xl font-extrabold text-slate-100 mt-2">Sincronizado</p>
              <p className="text-[11px] text-emerald-400 mt-1">Supabase Real / Local DB</p>
            </div>
          </div>

          {/* Atalhos Rápidos */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
            <h3 className="font-bold text-slate-200 text-sm border-b border-slate-800 pb-3 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-emerald-400" /> Ações Rápidas da Operação de Empréstimos
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <button
                onClick={() => setActiveTab('simulator')}
                className="bg-slate-950/70 border border-slate-800 hover:border-emerald-500/40 p-4 rounded-2xl text-left transition-all hover:scale-[1.01] space-y-2 group"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <Calculator className="w-5 h-5" />
                </div>
                <p className="font-bold text-xs text-slate-200 group-hover:text-emerald-300">Nova Simulação & Empréstimo</p>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Calcule parcelas com tabela Price/Juros e submeta uma proposta.
                </p>
              </button>

              <button
                onClick={() => setActiveTab('loans')}
                className="bg-slate-950/70 border border-slate-800 hover:border-emerald-500/40 p-4 rounded-2xl text-left transition-all hover:scale-[1.01] space-y-2 group"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <DollarSign className="w-5 h-5" />
                </div>
                <p className="font-bold text-xs text-slate-200 group-hover:text-emerald-300">Gerenciar Contratos & Baixa de Parcelas</p>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Acompanhe parcelas quitadas, recebimentos e aprove novos créditos.
                </p>
              </button>

              <button
                onClick={() => setActiveTab('clients')}
                className="bg-slate-950/70 border border-slate-800 hover:border-emerald-500/40 p-4 rounded-2xl text-left transition-all hover:scale-[1.01] space-y-2 group"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <Users className="w-5 h-5" />
                </div>
                <p className="font-bold text-xs text-slate-200 group-hover:text-emerald-300">Carteira de Clientes Mutuários</p>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Cadastre dados de devedores, CPFs e informações financeiras.
                </p>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: GERENCIAR EMPRÉSTIMOS */}
      {activeTab === 'loans' && (
        <LoanList
          loans={loans}
          role={role}
          onUpdateStatus={handleUpdateStatus}
          onToggleInstallment={handleToggleInstallment}
        />
      )}

      {/* TAB 3: SIMULAR CRÉDITO */}
      {activeTab === 'simulator' && (
        <LoanSimulator userEmail={userEmail} onRequestLoan={handleRequestLoan} />
      )}

      {/* TAB 4: CLIENTES MUTUÁRIOS */}
      {activeTab === 'clients' && (
        <ClientManagement
          clients={clients}
          role={role}
          onAddClient={handleAddClient}
          onDeleteClient={handleDeleteClient}
        />
      )}

      {/* TAB 5: MEU PERFIL */}
      {activeTab === 'profile' && (
        <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-6">
          <div className="border-b border-slate-800 pb-4">
            <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
              <User className="w-5 h-5 text-emerald-400" /> Detalhes da Conta do Usuário
            </h2>
            <p className="text-xs text-slate-400 mt-1">Gerencie seu perfil e nivel de acesso no CrediApp.</p>
          </div>

          <div className="space-y-4 max-w-lg">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Nome do Usuário
              </label>
              <div className="flex items-center gap-2">
                {isEditingName ? (
                  <>
                    <input
                      type="text"
                      value={tempName}
                      onChange={(e) => setTempName(e.target.value)}
                      className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      onClick={() => {
                        if (tempName.trim()) setUserName(tempName.trim());
                        setIsEditingName(false);
                      }}
                      className="p-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs"
                    >
                      <Save className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setIsEditingName(false)}
                      className="p-2 bg-slate-800 text-slate-300 rounded-xl text-xs"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <span className="text-sm font-semibold text-slate-200 bg-slate-950 px-3.5 py-2 rounded-xl border border-slate-800 flex-1">
                      {userName}
                    </span>
                    <button
                      onClick={() => {
                        setTempName(userName);
                        setIsEditingName(true);
                      }}
                      className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                E-mail Registrado
              </label>
              <div className="flex items-center gap-2 bg-slate-950 border border-slate-800/80 rounded-xl px-3.5 py-2.5 text-xs text-slate-300 font-mono">
                <Mail className="w-4 h-4 text-slate-500" />
                <span>{userEmail}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Papel de Acesso (Role)
              </label>
              <div className="flex items-center gap-2 bg-slate-950 border border-slate-800/80 rounded-xl px-3.5 py-2.5 text-xs text-slate-300">
                <Key className="w-4 h-4 text-emerald-400" />
                <span>{role} ({role === 'ADMIN' ? 'Administrador do Sistema' : 'Usuário Comum'})</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: PAINEL ADMIN */}
      {activeTab === 'admin' && role === 'ADMIN' && (
        <div className="bg-slate-900/80 border border-cyan-500/30 rounded-3xl p-6 shadow-xl space-y-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                <Crown className="w-5 h-5 text-cyan-400" /> Painel de Controle de Usuários (ADMIN)
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Visualização do cadastro de usuários no Supabase e atribuições de permissões.
              </p>
            </div>
            <button
              onClick={loadAdminUsersList}
              disabled={loadingUsers}
              className="px-3 py-1.5 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 rounded-xl border border-cyan-500/30 text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
              <span>Atualizar Lista</span>
            </button>
          </div>

          <div className="space-y-3">
            {allUsers.length > 0 ? (
              allUsers.map((u) => (
                <div key={u.id} className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3 overflow-hidden">
                    <div className="w-8 h-8 rounded-xl bg-slate-800 flex items-center justify-center text-slate-300 font-mono font-bold shrink-0">
                      {u.email[0].toUpperCase()}
                    </div>
                    <div className="overflow-hidden">
                      <p className="font-mono text-slate-200 font-semibold truncate">{u.email}</p>
                      <p className="text-[10px] text-slate-500">ID: {u.id}</p>
                    </div>
                  </div>

                  <span
                    className={`px-3 py-1 rounded-full text-[10px] font-bold ${
                      u.role === 'ADMIN'
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    }`}
                  >
                    {u.role}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-500 italic py-4 text-center">
                Carregando ou nenhum perfil retornado do Supabase. Certifique-se de executar o script SQL no editor do Supabase.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
