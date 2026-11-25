import React, { useState, useEffect, useCallback, useRef } from 'react';
import { supabase, checkIsSupabaseConfigured, subscribeSupabaseConfigChange } from './lib/supabase';
import { Login } from './components/Login';
import { Register } from './components/Register';
import { SupabaseConfigModal } from './components/SupabaseConfigModal';

import { FortecredNavbar } from './components/FortecredNavbar';
import { FortecredDashboard } from './components/FortecredDashboard';
import { FortecredClientsView } from './components/FortecredClientsView';
import { FortecredClientModal } from './components/FortecredClientModal';
import { FortecredClientDetails } from './components/FortecredClientDetails';
import { FortecredCreditAnalysis } from './components/FortecredCreditAnalysis';
import { FortecredLoanSimulator } from './components/FortecredLoanSimulator';
import { FortecredNewLoanModal } from './components/FortecredNewLoanModal';
import { FortecredLoansView } from './components/FortecredLoansView';
import { FortecredAgreementsView } from './components/FortecredAgreementsView';
import { FortecredLoanAgreementModal } from './components/FortecredLoanAgreementModal';
import { FortecredContractModal } from './components/FortecredContractModal';
import { FortecredOverdueBreakdownModal } from './components/FortecredOverdueBreakdownModal';
import { FortecredPaymentModal } from './components/FortecredPaymentModal';
import { FortecredReceiptModal } from './components/FortecredReceiptModal';
import { FortecredCollectionsView } from './components/FortecredCollectionsView';
import { FortecredAutomationView } from './components/FortecredAutomationView';
import { FortecredCashView } from './components/FortecredCashView';
import { FortecredBriqueView } from './components/FortecredBriqueView';
import { FortecredReportsView } from './components/FortecredReportsView';
import { FortecredSettingsView } from './components/FortecredSettingsView';
import { FortecredUserProfileView } from './components/FortecredUserProfileView';
import { FortecredBackupView } from './components/FortecredBackupView';
import { FortecredAuditView } from './components/FortecredAuditView';
import { FortecredWhatsAppModal } from './components/FortecredWhatsAppModal';
import { FortecredAvatarSelectorModal } from './components/FortecredAvatarSelectorModal';
import { FortecredNotificationCenterModal } from './components/FortecredNotificationCenterModal';
import { DEFAULT_AVATAR_ID, getStoredAvatarId, setStoredAvatarId } from './lib/fortecredAvatars';

import {
  RoleType,
  ClientStatus,
  ClientProfile,
  Loan,
  Installment,
  CashTransaction,
  CollectionLog,
  AuditLog,
  OverdueSettings,
  CompanySettings,
  PaymentRecord,
  PaymentOptionType,
  BriqueProduct,
  BriqueSale,
  AppNotification,
  NotificationSettings,
} from './types/fortecred';

import {
  fetchNotificationSettings,
  fetchNotifications,
  runNotificationEngine,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  clearOldNotifications,
} from './lib/fortecredNotifications';

import {
  INITIAL_OVERDUE_SETTINGS,
  INITIAL_COMPANY_SETTINGS,
  DEMO_CLIENTS,
  DEMO_LOANS,
  DEMO_CASH_TRANSACTIONS,
  DEMO_COLLECTION_LOGS,
  DEMO_AUDIT_LOGS,
  DEMO_BRIQUE_PRODUCTS,
  DEMO_BRIQUE_SALES,
} from './lib/fortecredDemoData';

import { normalizeRole, addOneMonthToDateStr, calculateInstallmentOverdue, safeNumber } from './lib/fortecredCalculations';

import {
  fetchCloudData,
  subscribeToCloudChanges,
  syncClientToCloud,
  deleteClientFromCloud,
  syncLoanToCloud,
  deleteLoanFromCloud,
  isCashTransactionLinkedToLoan,
  syncCashTransactionToCloud,
  deleteCashTransactionFromCloud,
  syncCollectionLogToCloud,
  syncAuditLogToCloud,
  syncSettingsToCloud,
  syncBriqueProductToCloud,
  deleteBriqueProductFromCloud,
  syncBriqueSaleToCloud,
  deleteBriqueSaleFromCloud,
  syncPaymentToCloud,
  syncSingleInstallmentToCloud,
  syncAllDataToCloud,
  resetCloudData,
  getAuthUserId,
  setActiveUserId,
  ensureUuid,
  generateCollisionSafeId,
} from './lib/fortecredCloudSync';

import { UserSubscription, AccessValidationResult } from './types/subscription';
import { fetchUserSubscriptionAndAccess } from './lib/subscriptionService';
import { SubscriptionGuard } from './components/SubscriptionGuard';
import { SubscriptionPaywallView } from './components/SubscriptionPaywallView';
import { MySubscriptionModal } from './components/MySubscriptionModal';
import { Database, CheckCircle2, AlertCircle } from 'lucide-react';

import {
  TenantCacheEntity,
  purgeLegacyUnscopedStorage,
  isValidTenantUserId,
  isNotDemoRecord,
  filterRecordsForOwner,
  readTenantArrayCache,
  writeTenantArrayCache,
  readTenantObjectCache,
  writeTenantObjectCache,
  removeTenantAllCaches,
} from './lib/tenantIsolation';

// Higieniza imediatamente quaisquer chaves globais legadas sem escopo de usuário
purgeLegacyUnscopedStorage();

const hasStoredSession = (): boolean => {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) || '';
      if (key.includes('-auth-token') || key.includes('supabase.auth.token')) {
        const val = localStorage.getItem(key);
        if (val && val.includes('access_token')) return true;
      }
    }
  } catch {}
  return false;
};

export const App: React.FC = () => {
  const [view, setView] = useState<'login' | 'register' | 'authenticated'>(() => {
    return hasStoredSession() ? 'authenticated' : 'login';
  });
  const [userEmail, setUserEmail] = useState<string>('');
  const [userName, setUserName] = useState<string>('');
  const [userId, setUserId] = useState<string>('');
  const activeTenantIdRef = useRef<string | null>(null);
  const [role, setRole] = useState<RoleType>('OPERADOR');
  const [loading, setLoading] = useState<boolean>(() => !hasStoredSession());
  const [isBusinessDataLoading, setIsBusinessDataLoading] = useState<boolean>(() => hasStoredSession());
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [supabaseConfigVersion, setSupabaseConfigVersion] = useState(0);

  useEffect(() => {
    return subscribeSupabaseConfigChange(() => {
      setSupabaseConfigVersion((v) => v + 1);
    });
  }, []);

  // Avatar Doido State (escopado por conta)
  const [selectedAvatarId, setSelectedAvatarId] = useState<string>(DEFAULT_AVATAR_ID);
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);

  // SaaS Subscription State (escopado exclusivamente pela conta autenticada)
  const [userSubscription, setUserSubscription] = useState<UserSubscription | null>(null);

  const [accessValidation, setAccessValidation] = useState<AccessValidationResult>({
    hasAccess: false,
    reason: 'verifying',
    status: 'verifying',
    trialDaysRemaining: 0,
    trialHoursRemaining: 0,
    trialEndsAt: null,
  });
  const [isSubscriptionLoading, setIsSubscriptionLoading] = useState(true);
  const [isMySubscriptionOpen, setIsMySubscriptionOpen] = useState(false);
  const [isPaywallOpenDirectly, setIsPaywallOpenDirectly] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [syncToastMessage, setSyncToastMessage] = useState<string | null>(null);

  // Fluxo completo de redefinição de senha via Supabase PASSWORD_RECOVERY
  const [isPasswordRecoveryOpen, setIsPasswordRecoveryOpen] = useState<boolean>(false);
  const [newPasswordInput, setNewPasswordInput] = useState<string>('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState<string>('');
  const [passwordRecoveryError, setPasswordRecoveryError] = useState<string | null>(null);
  const [passwordRecoverySuccess, setPasswordRecoverySuccess] = useState<string | null>(null);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState<boolean>(false);

  const handleSelectAvatar = (avatarId: string) => {
    setSelectedAvatarId(avatarId);
    const activeUid = activeTenantIdRef.current || userId;
    if (isValidTenantUserId(activeUid)) {
      setStoredAvatarId(avatarId, activeUid);
    }
  };

  // Navegação
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [selectedClientForDetails, setSelectedClientForDetails] = useState<ClientProfile | null>(null);
  const [clientDetailsInitialTab, setClientDetailsInitialTab] = useState<
    'visao_geral' | 'emprestimos' | 'parcelas' | 'pagamentos' | 'historico' | 'observacoes'
  >('visao_geral');

  // Estados dos dados de negócio — sempre iniciam zerados até validação da sessão autenticada
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [cashTransactions, setCashTransactions] = useState<CashTransaction[]>([]);
  const [collectionLogs, setCollectionLogs] = useState<CollectionLog[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [overdueSettings, setOverdueSettings] = useState<OverdueSettings>(INITIAL_OVERDUE_SETTINGS);
  const [companySettings, setCompanySettings] = useState<CompanySettings>(INITIAL_COMPANY_SETTINGS);
  const [briqueProducts, setBriqueProducts] = useState<BriqueProduct[]>([]);
  const [briqueSales, setBriqueSales] = useState<BriqueSale[]>([]);
  const [openBriqueSaleFromNav, setOpenBriqueSaleFromNav] = useState(false);

  // Clean light-mode class if previously stored
  useEffect(() => {
    localStorage.removeItem('alfajuros_theme');
    document.documentElement.classList.remove('light-mode');
    document.body.classList.remove('light-mode');
  }, []);

  const [isNewClientModalOpen, setIsNewClientModalOpen] = useState(false);
  const [clientToEdit, setClientToEdit] = useState<ClientProfile | null>(null);

  const [isNewLoanModalOpen, setIsNewLoanModalOpen] = useState(false);
  const [preSelectedClientId, setPreSelectedClientId] = useState<string | undefined>();

  const [selectedContractLoan, setSelectedContractLoan] = useState<Loan | null>(null);
  const [agreementModalLoan, setAgreementModalLoan] = useState<Loan | null>(null);

  const [selectedBreakdownInstLoan, setSelectedBreakdownInstLoan] = useState<{
    inst: Installment;
    loan: Loan;
  } | null>(null);

  const [selectedPaymentInstLoan, setSelectedPaymentInstLoan] = useState<{
    inst: Installment;
    loan: Loan;
  } | null>(null);

  const [lastPaymentRecord, setLastPaymentRecord] = useState<PaymentRecord | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);

  // Notification System state
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings | null>(null);
  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState(false);

  // Debounce Timer Ref for realtime sync
  const debounceTimerRef = useRef<any>(null);
  const isResettingRef = useRef<boolean>(false);
  const deletingLoanIdsRef = useRef<Set<string>>(new Set());

  const persistTenantArray = useCallback(
    <T extends Record<string, any>>(entity: TenantCacheEntity, items: T[], explicitUid?: string | null) => {
      const uid = explicitUid || activeTenantIdRef.current || userId;
      if (!isValidTenantUserId(uid)) return;
      writeTenantArrayCache(entity, uid, items);
    },
    [userId]
  );

  const resetTenantMemoryState = useCallback(() => {
    setClients([]);
    setLoans([]);
    setCashTransactions([]);
    setCollectionLogs([]);
    setAuditLogs([]);
    setBriqueProducts([]);
    setBriqueSales([]);
    setOverdueSettings(INITIAL_OVERDUE_SETTINGS);
    setCompanySettings(INITIAL_COMPANY_SETTINGS);
    setNotifications([]);
    setNotificationSettings(null);
    setSelectedAvatarId(DEFAULT_AVATAR_ID);
    setUserName('');
    setRole('OPERADOR');
    setSelectedClientForDetails(null);
    setSelectedContractLoan(null);
    setSelectedBreakdownInstLoan(null);
    setSelectedPaymentInstLoan(null);
    setLastPaymentRecord(null);
    setAgreementModalLoan(null);
    setClientToEdit(null);
    setPreSelectedClientId(undefined);
    setIsNewClientModalOpen(false);
    setIsNewLoanModalOpen(false);
    setIsReceiptModalOpen(false);
  }, []);

  const hydrateTenantFromScopedCache = useCallback((uid: string) => {
    if (!isValidTenantUserId(uid)) return;
    setClients(readTenantArrayCache<ClientProfile>('clients', uid));
    setLoans(readTenantArrayCache<Loan>('loans', uid));
    setCashTransactions(readTenantArrayCache<CashTransaction>('cash', uid));
    setCollectionLogs(readTenantArrayCache<CollectionLog>('collections', uid));
    setAuditLogs(readTenantArrayCache<AuditLog>('audit', uid));
    setBriqueProducts(readTenantArrayCache<BriqueProduct>('brique_products', uid));
    setBriqueSales(readTenantArrayCache<BriqueSale>('brique_sales', uid));
    setOverdueSettings(readTenantObjectCache<OverdueSettings>('overdue_settings', uid, INITIAL_OVERDUE_SETTINGS));
    setCompanySettings(readTenantObjectCache<CompanySettings>('company_settings', uid, INITIAL_COMPANY_SETTINGS));
    setSelectedAvatarId(getStoredAvatarId(uid));

    const cachedName = readTenantObjectCache<string>('user_name', uid, '');
    if (cachedName) setUserName(cachedName);

    const cachedSub = readTenantObjectCache<UserSubscription | null>('subscription', uid, null);
    setUserSubscription(cachedSub);

    const cachedAccess = readTenantObjectCache<AccessValidationResult | null>('access_validation', uid, null);
    if (cachedAccess && typeof cachedAccess.hasAccess === 'boolean') {
      setAccessValidation(cachedAccess);
    } else {
      setAccessValidation({
        hasAccess: false,
        reason: 'verifying',
        status: 'verifying',
        trialDaysRemaining: 0,
        trialHoursRemaining: 0,
        trialEndsAt: null,
      });
    }
  }, []);

  // Trigger Notification Engine whenever loans/clients/authenticated userId change
  useEffect(() => {
    if (view !== 'authenticated' || isBusinessDataLoading || !isValidTenantUserId(userId)) {
      setNotifications([]);
      return;
    }

    let isMounted = true;
    const targetTenantUid = userId;
    const runNotifications = async () => {
      const settings = await fetchNotificationSettings(targetTenantUid);
      if (!isMounted || activeTenantIdRef.current !== targetTenantUid) return;
      setNotificationSettings(settings);

      const notifs = await runNotificationEngine({
        userId: targetTenantUid,
        loans,
        clients,
        settings,
        overdueSettings,
      });
      if (isMounted && activeTenantIdRef.current === targetTenantUid) {
        setNotifications(notifs);
      }
    };

    runNotifications();
    return () => {
      isMounted = false;
    };
  }, [view, isBusinessDataLoading, userId, loans, clients, overdueSettings]);

  const handleMarkNotificationAsRead = async (id: string) => {
    const activeUid = activeTenantIdRef.current || userId;
    if (!isValidTenantUserId(activeUid)) return;
    await markNotificationAsRead(id, activeUid);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n))
    );
  };

  const handleMarkAllNotificationsAsRead = async () => {
    const activeUid = activeTenantIdRef.current || userId;
    if (!isValidTenantUserId(activeUid)) return;
    await markAllNotificationsAsRead(activeUid);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true, read_at: new Date().toISOString() })));
  };

  const handleClearOldNotifications = async () => {
    const activeUid = activeTenantIdRef.current || userId;
    if (!isValidTenantUserId(activeUid)) return;
    await clearOldNotifications(activeUid, notificationSettings?.retention_days || 30);
    const updated = await fetchNotifications(activeUid);
    if (activeTenantIdRef.current === activeUid) {
      setNotifications(updated);
    }
  };

  const handleNavigateFromNotification = (entityType?: string) => {
    if (entityType === 'PROPOSAL' || entityType === 'LOAN' || entityType === 'INSTALLMENT') {
      setActiveTab('loans');
    } else if (entityType === 'CLIENT') {
      setActiveTab('clients');
    } else {
      setActiveTab('dashboard');
    }
  };

  const [whatsappModalData, setWhatsappModalData] = useState<{
    isOpen: boolean;
    clientName: string;
    clientPhone: string;
    contractNumber?: string;
    installmentNumber?: number;
    dueDate?: string;
    installmentAmount?: number;
    totalDue?: number;
    daysOverdue?: number;
    dailyFine?: number;
    monthlyInterest?: number;
    amountPaid?: number;
    paymentDate?: string;
    initialTemplateType?: 'DUE_REMINDER' | 'OVERDUE_FRIENDLY' | 'OVERDUE_NOTICE' | 'RECEIPT';
  }>({
    isOpen: false,
    clientName: '',
    clientPhone: '',
  });

  const handleOpenWhatsAppModal = (data: any) => {
    setWhatsappModalData({
      isOpen: true,
      clientName: data.clientName || 'Cliente',
      clientPhone: data.clientPhone || '',
      contractNumber: data.contractNumber,
      installmentNumber: data.installmentNumber,
      dueDate: data.dueDate,
      installmentAmount: data.installmentAmount,
      totalDue: data.totalDue,
      daysOverdue: data.daysOverdue || 0,
      dailyFine: data.dailyFine || 0,
      monthlyInterest: data.monthlyInterest || 0,
      amountPaid: data.amountPaid,
      paymentDate: data.paymentDate,
      initialTemplateType: data.initialTemplateType,
    });
  };

  const handleAddCollectionLog = async (log: Omit<CollectionLog, 'id' | 'created_at'>) => {
    const targetUid = userId || (await getAuthUserId());
    const newLog: CollectionLog = {
      ...log,
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      agent_email: (log as any).agent_email || (log as any).operator_email || userEmail || 'operador@alfajuros.com.br',
      created_at: new Date().toISOString(),
    };

    const res = await syncCollectionLogToCloud(newLog, targetUid || undefined);
    if (!res.success) {
      console.warn('[SUPABASE-SYNC] Falha ao persistir cobrança na nuvem:', res.error);
      alert(`Aviso: Não foi possível salvar a cobrança no Supabase (${res.error || 'Erro de conexão'}).`);
      return;
    }

    setCollectionLogs((prev) => {
      const next = [newLog, ...prev];
      persistTenantArray('collections', next, targetUid);
      return next;
    });

    addAuditLog(
      'COBRANCA_REGISTRADA',
      `Acionamento de cobrança (${log.contact_type || (log as any).type || 'WHATSAPP'}) para ${log.client_name}${log.contract_number ? ` (Contrato #${log.contract_number})` : ''}: ${log.notes || ''}`,
      'COBRANCA',
      log.client_id,
      log.client_name
    );
  };

  const handleSaveCompanySettings = async (updated: CompanySettings) => {
    const targetUid = activeTenantIdRef.current || userId || (await getAuthUserId());
    const res = await syncSettingsToCloud(updated, overdueSettings, targetUid || undefined);
    if (!res.success) {
      console.warn('[SUPABASE-SYNC] Falha ao salvar configurações na nuvem:', res.error);
      alert(`Não foi possível salvar as configurações no Supabase (${res.error || 'Erro de conexão'}).`);
      return;
    }
    setCompanySettings(updated);
    if (isValidTenantUserId(targetUid)) {
      writeTenantObjectCache('company_settings', targetUid, updated);
    }
  };

  // Autenticação Supabase e Sincronização de Perfil Dinâmica (escopada estritamente por auth.uid())
  const syncUserProfile = useCallback(async (userObj?: any) => {
    try {
      if (!checkIsSupabaseConfigured()) return;

      let targetUser = userObj;
      if (!targetUser) {
        try {
          const { data: userData } = await supabase.auth.getUser();
          if (userData?.user) {
            targetUser = userData.user;
          } else {
            const { data: { session } } = await supabase.auth.getSession();
            targetUser = session?.user || null;
          }
        } catch {}
      }

      if (!targetUser || !isValidTenantUserId(targetUser.id)) return;

      const activeId = targetUser.id;
      if (activeTenantIdRef.current && activeTenantIdRef.current !== activeId) {
        return;
      }

      const activeEmail = (targetUser.email || userEmail || '').trim().toLowerCase();

      let profileRecord: any = null;
      let queryError: any = null;

      // Consulta o perfil estritamente pelo ID autenticado (profiles.id = auth.uid())
      const { data: byIdData, error: byIdErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', activeId)
        .maybeSingle();

      if (byIdData) {
        profileRecord = byIdData;
      } else if (byIdErr) {
        queryError = byIdErr;
      }

      if (queryError) {
        console.warn('[ALFAJUROS-ROLE] Erro ao consultar tabela profiles no Supabase:', queryError);
      }

      if (activeTenantIdRef.current && activeTenantIdRef.current !== activeId) {
        return;
      }

      // Fonte autoritativa de perfil: apenas profiles.role (protegida por trigger no banco)
      // ou app_metadata.role (controlada exclusivamente pelo servidor). Jamais confia em user_metadata.role!
      const rawDbRole =
        profileRecord?.role ||
        profileRecord?.user_role ||
        profileRecord?.perfil ||
        profileRecord?.cargo ||
        targetUser.app_metadata?.role ||
        null;

      const activeRole = normalizeRole(rawDbRole);

      const rawUserName =
        targetUser?.user_metadata?.full_name ||
        targetUser?.user_metadata?.name ||
        targetUser?.user_metadata?.nome ||
        profileRecord?.full_name ||
        profileRecord?.name ||
        profileRecord?.nome ||
        readTenantObjectCache<string>('user_name', activeId, '') ||
        '';

      if (rawUserName && String(rawUserName).trim()) {
        const cleanName = String(rawUserName).trim();
        setUserName(cleanName);
        writeTenantObjectCache('user_name', activeId, cleanName);
      }

      setUserId(activeId);
      setRole(activeRole);
    } catch (err) {
      console.warn('[ALFAJUROS-ROLE] Falha na sincronização de perfil:', err);
      setRole('OPERADOR');
    }
  }, [userEmail]);

  const refreshSubscription = useCallback(async (targetUserId?: string) => {
    try {
      let uid = targetUserId || activeTenantIdRef.current || userId;
      if (!isValidTenantUserId(uid)) {
        const { data: { session } } = await supabase.auth.getSession();
        uid = session?.user?.id || '';
      }
      if (!isValidTenantUserId(uid)) {
        setIsSubscriptionLoading(false);
        return;
      }
      setIsSubscriptionLoading(true);
      const res = await fetchUserSubscriptionAndAccess(uid);
      if (activeTenantIdRef.current && activeTenantIdRef.current !== uid) {
        return;
      }
      setUserSubscription(res.subscription);
      setAccessValidation(res.access);
    } catch (err) {
      console.warn('[SAAS-SUBSCRIPTION] Falha ao verificar assinatura:', err);
    } finally {
      setIsSubscriptionLoading(false);
    }
  }, [userId]);

  const applyVerifiedCloudSnapshot = useCallback(
    (cloudData: NonNullable<Awaited<ReturnType<typeof fetchCloudData>>>) => {
      const verifiedUid = cloudData.verifiedUserId;
      if (!isValidTenantUserId(verifiedUid) || isResettingRef.current) return;
      if (activeTenantIdRef.current && activeTenantIdRef.current !== verifiedUid) {
        return;
      }

      if (cloudData.clients !== undefined) {
        const officialClients = filterRecordsForOwner(cloudData.clients, verifiedUid, { requireExplicitOwner: true });
        setClients(officialClients);
        writeTenantArrayCache('clients', verifiedUid, officialClients);
      }

      if (cloudData.loans !== undefined) {
        const officialLoans = filterRecordsForOwner(cloudData.loans, verifiedUid, { requireExplicitOwner: true });
        setLoans(officialLoans);
        writeTenantArrayCache('loans', verifiedUid, officialLoans);
      }

      if (cloudData.cashTransactions !== undefined) {
        const officialCash = filterRecordsForOwner(cloudData.cashTransactions, verifiedUid, {
          requireExplicitOwner: true,
        });
        setCashTransactions(officialCash);
        writeTenantArrayCache('cash', verifiedUid, officialCash);
      }

      if (cloudData.collectionLogs !== undefined) {
        const officialColls = filterRecordsForOwner(cloudData.collectionLogs, verifiedUid, {
          requireExplicitOwner: true,
        });
        setCollectionLogs(officialColls);
        writeTenantArrayCache('collections', verifiedUid, officialColls);
      }

      if (cloudData.auditLogs !== undefined) {
        const officialAudit = filterRecordsForOwner(cloudData.auditLogs, verifiedUid, {
          requireExplicitOwner: true,
        });
        setAuditLogs(officialAudit);
        writeTenantArrayCache('audit', verifiedUid, officialAudit);
      }

      if (cloudData.companySettings) {
        setCompanySettings(cloudData.companySettings);
        writeTenantObjectCache('company_settings', verifiedUid, cloudData.companySettings);
      }

      if (cloudData.overdueSettings) {
        setOverdueSettings(cloudData.overdueSettings);
        writeTenantObjectCache('overdue_settings', verifiedUid, cloudData.overdueSettings);
      }

      if (cloudData.briqueProducts !== undefined) {
        const officialBriqueProducts = filterRecordsForOwner(cloudData.briqueProducts, verifiedUid, {
          requireExplicitOwner: true,
        });
        setBriqueProducts(officialBriqueProducts);
        writeTenantArrayCache('brique_products', verifiedUid, officialBriqueProducts);
      }

      if (cloudData.briqueSales !== undefined) {
        const officialBriqueSales = filterRecordsForOwner(cloudData.briqueSales, verifiedUid, {
          requireExplicitOwner: true,
        });
        setBriqueSales(officialBriqueSales);
        writeTenantArrayCache('brique_sales', verifiedUid, officialBriqueSales);
      }
    },
    []
  );

  const loadCloudBusinessData = useCallback(
    async (targetUid?: string) => {
      try {
        const uid = targetUid || activeTenantIdRef.current || userId || (await getAuthUserId());
        if (!isValidTenantUserId(uid) || isResettingRef.current) {
          setIsBusinessDataLoading(false);
          return;
        }

        setIsSyncingCloud(true);
        const cloudData = await fetchCloudData(uid);
        if (cloudData && !isResettingRef.current) {
          applyVerifiedCloudSnapshot(cloudData);
        } else if (!cloudData) {
          console.warn('[SUPABASE-SYNC] Conexão indisponível ou sessão alterada. Mantendo estado isolado da conta atual.');
        }
      } catch (err) {
        console.warn('Erro ao carregar dados do banco remoto:', err);
      } finally {
        setIsSyncingCloud(false);
        setIsBusinessDataLoading(false);
      }
    },
    [userId, applyVerifiedCloudSnapshot]
  );

  useEffect(() => {
    let isActiveEffect = true;

    const activateSessionForUser = async (sessionUser: any) => {
      if (!sessionUser?.id || !isValidTenantUserId(sessionUser.id)) return;
      const nextUid = sessionUser.id;
      const nextEmail = (sessionUser.email || '').trim();

      purgeLegacyUnscopedStorage();

      const isSwitchingTenant = activeTenantIdRef.current !== nextUid;
      if (isSwitchingTenant) {
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        resetTenantMemoryState();
        activeTenantIdRef.current = nextUid;
        setIsBusinessDataLoading(true);
        hydrateTenantFromScopedCache(nextUid);
      }

      setUserEmail(nextEmail);
      setUserId(nextUid);
      setActiveUserId(nextUid);
      syncUserProfile(sessionUser);

      await Promise.all([refreshSubscription(nextUid), loadCloudBusinessData(nextUid)]);

      if (isActiveEffect && activeTenantIdRef.current === nextUid) {
        setView('authenticated');
        setLoading(false);
        setIsBusinessDataLoading(false);
      }
    };

    const clearSessionState = () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      activeTenantIdRef.current = null;
      resetTenantMemoryState();
      purgeLegacyUnscopedStorage();
      setUserEmail('');
      setUserId('');
      setActiveUserId(null);
      setUserSubscription(null);
      setAccessValidation({
        hasAccess: false,
        reason: 'no_subscription',
        status: 'no_subscription',
        trialDaysRemaining: 0,
        trialHoursRemaining: 0,
        trialEndsAt: null,
      });
      setView('login');
      setLoading(false);
      setIsBusinessDataLoading(false);
      setIsSubscriptionLoading(false);
    };

    const checkSession = async () => {
      try {
        if (checkIsSupabaseConfigured()) {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (session?.user?.id) {
            await activateSessionForUser(session.user);
            return;
          }
        }
        // Se estava em visão autenticada sem sessão válida, limpa tudo e volta ao login;
        // se o usuário estava na tela de cadastro/login configurando o Supabase, preserva a tela atual.
        setView((prevView) => {
          if (prevView === 'authenticated' || activeTenantIdRef.current) {
            setTimeout(() => clearSessionState(), 0);
            return 'login';
          }
          setLoading(false);
          setIsBusinessDataLoading(false);
          setIsSubscriptionLoading(false);
          return prevView;
        });
      } catch (err) {
        console.error('Erro ao verificar sessão:', err);
        clearSessionState();
      }
    };

    checkSession();

    if (checkIsSupabaseConfigured()) {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange(async (event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
          setPasswordRecoveryError(null);
          setPasswordRecoverySuccess(null);
          setNewPasswordInput('');
          setConfirmPasswordInput('');
          setIsPasswordRecoveryOpen(true);
        }
        if (session?.user?.id) {
          await activateSessionForUser(session.user);
        } else if (event === 'SIGNED_OUT') {
          clearSessionState();
        }
      });

      return () => {
        isActiveEffect = false;
        subscription.unsubscribe();
      };
    }

    return () => {
      isActiveEffect = false;
    };
  }, [syncUserProfile, refreshSubscription, loadCloudBusinessData, resetTenantMemoryState, hydrateTenantFromScopedCache, supabaseConfigVersion]);

  // Sincronização em tempo real suave do banco (estritamente isolada por userId autenticado)
  useEffect(() => {
    if (view !== 'authenticated' || !isValidTenantUserId(userId)) return;

    const boundTenantUid = userId;

    const reloadDataFromCloud = async () => {
      if (isResettingRef.current || activeTenantIdRef.current !== boundTenantUid) return;

      const cloudData = await fetchCloudData(boundTenantUid);
      if (cloudData && !isResettingRef.current && activeTenantIdRef.current === boundTenantUid) {
        applyVerifiedCloudSnapshot(cloudData);
      }
    };

    const debouncedReload = () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        reloadDataFromCloud();
      }, 50);
    };

    // Assina mudanças Realtime instantâneas no Supabase filtradas por user_id
    const unsubscribe = subscribeToCloudChanges(() => {
      debouncedReload();
    }, boundTenantUid);

    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        debouncedReload();
      }
    };
    const handleOnline = () => {
      debouncedReload();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('visibilitychange', handleVisibilityOrFocus);
      window.addEventListener('focus', handleVisibilityOrFocus);
      window.addEventListener('online', handleOnline);
    }

    const interval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        reloadDataFromCloud();
      }
    }, 8000);

    const roleInterval = setInterval(() => {
      if (activeTenantIdRef.current === boundTenantUid) {
        syncUserProfile();
      }
    }, 30000);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      unsubscribe();
      clearInterval(interval);
      clearInterval(roleInterval);
      if (typeof window !== 'undefined') {
        window.removeEventListener('visibilitychange', handleVisibilityOrFocus);
        window.removeEventListener('focus', handleVisibilityOrFocus);
        window.removeEventListener('online', handleOnline);
      }
    };
  }, [view, userId, syncUserProfile, applyVerifiedCloudSnapshot]);

  // Persistência automática no cache local escopado por conta (alfajuros_v2_<userId>_*)
  useEffect(() => {
    if (view !== 'authenticated' || isBusinessDataLoading || !isValidTenantUserId(userId) || activeTenantIdRef.current !== userId) return;
    writeTenantArrayCache('clients', userId, clients);
  }, [view, isBusinessDataLoading, userId, clients]);

  useEffect(() => {
    if (view !== 'authenticated' || isBusinessDataLoading || !isValidTenantUserId(userId) || activeTenantIdRef.current !== userId) return;
    writeTenantArrayCache('loans', userId, loans);
  }, [view, isBusinessDataLoading, userId, loans]);

  useEffect(() => {
    if (view !== 'authenticated' || isBusinessDataLoading || !isValidTenantUserId(userId) || activeTenantIdRef.current !== userId) return;
    writeTenantArrayCache('cash', userId, cashTransactions);
  }, [view, isBusinessDataLoading, userId, cashTransactions]);

  useEffect(() => {
    if (view !== 'authenticated' || isBusinessDataLoading || !isValidTenantUserId(userId) || activeTenantIdRef.current !== userId) return;
    writeTenantArrayCache('collections', userId, collectionLogs);
  }, [view, isBusinessDataLoading, userId, collectionLogs]);

  useEffect(() => {
    if (view !== 'authenticated' || isBusinessDataLoading || !isValidTenantUserId(userId) || activeTenantIdRef.current !== userId) return;
    writeTenantArrayCache('audit', userId, auditLogs);
  }, [view, isBusinessDataLoading, userId, auditLogs]);

  useEffect(() => {
    if (view !== 'authenticated' || isBusinessDataLoading || !isValidTenantUserId(userId) || activeTenantIdRef.current !== userId) return;
    writeTenantObjectCache('overdue_settings', userId, overdueSettings);
  }, [view, isBusinessDataLoading, userId, overdueSettings]);

  useEffect(() => {
    if (view !== 'authenticated' || isBusinessDataLoading || !isValidTenantUserId(userId) || activeTenantIdRef.current !== userId) return;
    writeTenantObjectCache('company_settings', userId, companySettings);
  }, [view, isBusinessDataLoading, userId, companySettings]);

  useEffect(() => {
    if (view !== 'authenticated' || isBusinessDataLoading || !isValidTenantUserId(userId) || activeTenantIdRef.current !== userId) return;
    writeTenantArrayCache('brique_products', userId, briqueProducts);
  }, [view, isBusinessDataLoading, userId, briqueProducts]);

  useEffect(() => {
    if (view !== 'authenticated' || isBusinessDataLoading || !isValidTenantUserId(userId) || activeTenantIdRef.current !== userId) return;
    writeTenantArrayCache('brique_sales', userId, briqueSales);
  }, [view, isBusinessDataLoading, userId, briqueSales]);

  const addAuditLog = (
    action: string,
    details: string,
    category?: 'CLIENTES' | 'EMPRESTIMOS' | 'PAGAMENTOS' | 'CAIXA' | 'BRIQUE' | 'COBRANCA' | 'SISTEMA',
    targetId?: string,
    targetName?: string
  ) => {
    const activeUid = activeTenantIdRef.current || userId;
    if (!isValidTenantUserId(activeUid)) return;

    let resolvedCategory: 'CLIENTES' | 'EMPRESTIMOS' | 'PAGAMENTOS' | 'CAIXA' | 'BRIQUE' | 'COBRANCA' | 'SISTEMA' = category || 'SISTEMA';
    if (!category) {
      if (action.includes('CLIENTE')) resolvedCategory = 'CLIENTES';
      else if (action.includes('PAGAMENTO') || action.includes('PARCELA') || action.includes('QUITACAO')) resolvedCategory = 'PAGAMENTOS';
      else if (action.includes('EMPRESTIMO') || action.includes('CONTRATO') || action.includes('ACORDO')) resolvedCategory = 'EMPRESTIMOS';
      else if (action.includes('CAIXA') || action.includes('LANCAMENTO')) resolvedCategory = 'CAIXA';
      else if (action.includes('BRIQUE')) resolvedCategory = 'BRIQUE';
      else if (action.includes('COBRANCA') || action.includes('NOTIFICACAO')) resolvedCategory = 'COBRANCA';
    }

    const newLog: AuditLog = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      user_email: userEmail || 'sistema@alfajuros.com.br',
      user_name: userName || (userEmail ? userEmail.split('@')[0] : 'Sistema'),
      action,
      category: resolvedCategory,
      target_id: targetId,
      target_name: targetName,
      details,
      created_at: new Date().toLocaleString('pt-BR'),
    };

    setAuditLogs((prev) => {
      const nextList = [newLog, ...prev];
      writeTenantArrayCache('audit', activeUid, nextList);
      return nextList;
    });
    syncAuditLogToCloud(newLog, activeUid);
  };

  const handleUpdateUserName = async (newName: string) => {
    const clean = newName.trim();
    if (!clean) return;
    setUserName(clean);
    try {
      const activeUid = activeTenantIdRef.current || userId;
      if (isValidTenantUserId(activeUid)) {
        writeTenantObjectCache('user_name', activeUid, clean);
      }
      if (checkIsSupabaseConfigured()) {
        await supabase.auth.updateUser({
          data: { full_name: clean, name: clean },
        });
        if (isValidTenantUserId(activeUid)) {
          await supabase.from('profiles').upsert(
            {
              id: activeUid,
              email: userEmail,
              full_name: clean,
            },
            { onConflict: 'id' }
          );
        }
      }
    } catch (e) {
      console.warn('Erro ao salvar alteração de nome do usuário:', e);
    }
  };

  const handleLoginSuccess = async (email: string, name?: string, uid?: string) => {
    purgeLegacyUnscopedStorage();
    const cleanEmail = email.trim();
    const activeUid = uid || (await getAuthUserId());

    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    resetTenantMemoryState();

    if (isValidTenantUserId(activeUid)) {
      activeTenantIdRef.current = activeUid;
      setIsBusinessDataLoading(true);
      hydrateTenantFromScopedCache(activeUid);
      setUserId(activeUid);
      setActiveUserId(activeUid);
    }

    setUserEmail(cleanEmail);
    if (name && name.trim()) {
      const cleanName = name.trim();
      setUserName(cleanName);
      if (isValidTenantUserId(activeUid)) {
        writeTenantObjectCache('user_name', activeUid, cleanName);
      }
    }

    setActiveTab('dashboard');
    setView('authenticated');

    if (isValidTenantUserId(activeUid)) {
      await Promise.all([refreshSubscription(activeUid), loadCloudBusinessData(activeUid)]);
      setIsBusinessDataLoading(false);
    } else {
      setIsBusinessDataLoading(false);
    }

    addAuditLog('LOGIN', `Usuário ${name ? `${name} (${cleanEmail})` : cleanEmail} efetuou login no sistema AlfaJuros.`);
  };

  const handleRegisterSuccess = async (email: string, name?: string, uid?: string) => {
    purgeLegacyUnscopedStorage();
    const cleanEmail = email.trim();
    const activeUid = uid || (await getAuthUserId());

    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    // Zera integralmente todo estado de memória antes de abrir a nova conta
    resetTenantMemoryState();

    if (isValidTenantUserId(activeUid)) {
      activeTenantIdRef.current = activeUid;
      setUserId(activeUid);
      setActiveUserId(activeUid);
      writeTenantArrayCache('clients', activeUid, []);
      writeTenantArrayCache('loans', activeUid, []);
      writeTenantArrayCache('cash', activeUid, []);
      writeTenantArrayCache('collections', activeUid, []);
      writeTenantArrayCache('audit', activeUid, []);
      writeTenantArrayCache('brique_products', activeUid, []);
      writeTenantArrayCache('brique_sales', activeUid, []);
      writeTenantObjectCache('overdue_settings', activeUid, INITIAL_OVERDUE_SETTINGS);
      writeTenantObjectCache('company_settings', activeUid, INITIAL_COMPANY_SETTINGS);
      setStoredAvatarId(DEFAULT_AVATAR_ID, activeUid);
    }

    setUserEmail(cleanEmail);
    if (name && name.trim()) {
      const cleanName = name.trim();
      setUserName(cleanName);
      if (isValidTenantUserId(activeUid)) {
        writeTenantObjectCache('user_name', activeUid, cleanName);
      }
    }

    setActiveTab('dashboard');
    setIsBusinessDataLoading(false);
    setView('authenticated');

    if (isValidTenantUserId(activeUid)) {
      await refreshSubscription(activeUid);
      addAuditLog('CADASTRO_USUARIO', `Novo operador cadastrado: ${name ? `${name} (${cleanEmail})` : cleanEmail}.`);
    }
  };

  const handleSignOut = async () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

    try {
      if (isValidTenantUserId(activeTenantIdRef.current || userId)) {
        addAuditLog('LOGOUT', `Usuário ${userName ? `${userName} (${userEmail})` : userEmail || 'autenticado'} encerrou a sessão.`);
      }
    } catch (e) {
      console.warn('Erro ao salvar log de logout:', e);
    }

    // Invalida imediatamente a referência da conta ativa antes do signOut assíncrono
    activeTenantIdRef.current = null;
    resetTenantMemoryState();
    purgeLegacyUnscopedStorage();

    try {
      if (checkIsSupabaseConfigured()) {
        await supabase.auth.signOut();
      }
    } catch (err) {
      console.warn('Aviso ao deslogar no Supabase:', err);
    } finally {
      setUserEmail('');
      setUserId('');
      setActiveUserId(null);
      setUserSubscription(null);
      setAccessValidation({
        hasAccess: false,
        reason: 'no_subscription',
        status: 'no_subscription',
        trialDaysRemaining: 0,
        trialHoursRemaining: 0,
        trialEndsAt: null,
      });
      setIsBusinessDataLoading(false);
      setActiveTab('dashboard');
      setView('login');
    }
  };

  const handleLoadDemoData = () => {
    setClients(DEMO_CLIENTS);
    setLoans(DEMO_LOANS);
    setCashTransactions(DEMO_CASH_TRANSACTIONS);
    setCollectionLogs(DEMO_COLLECTION_LOGS);
    setAuditLogs(DEMO_AUDIT_LOGS);
    setBriqueProducts(DEMO_BRIQUE_PRODUCTS);
    setBriqueSales(DEMO_BRIQUE_SALES);

    alert('Dados de demonstração fictícios da AlfaJuros recarregados apenas para visualização local!');
  };

  // Brique Action Handlers
  const handleSaveBriqueProduct = async (rawProduct: BriqueProduct, isNew: boolean) => {
    const product: BriqueProduct = {
      ...rawProduct,
      id: ensureUuid(rawProduct.id),
    };
    let cashTx: CashTransaction | null = null;
    if (isNew) {
      cashTx = {
        id: generateCollisionSafeId('tx'),
        type: 'SAIDA',
        category: 'COMPRA_ESTOQUE_BRIQUE',
        amount: product.total_cost,
        description: `Brique — Compra de Estoque: ${product.name} (${product.quantity} unid. - Cód ${product.code})`,
        operator_email: userEmail || 'brique@alfajuros.com.br',
        date: new Date().toISOString(),
        origin: 'BRIQUE',
        product_id: product.id,
      };
      const cashRes = await syncCashTransactionToCloud(cashTx, userId || undefined);
      if (!cashRes.success) {
        alert(`Aviso: Não foi possível registrar a saída de caixa no Supabase (${cashRes.error || 'Erro de conexão'}).`);
        return;
      }
    }

    const prodRes = await syncBriqueProductToCloud(product, userId || undefined);
    if (!prodRes.success) {
      alert(`Aviso: Não foi possível salvar o produto no Supabase (${prodRes.error || 'Erro de conexão'}).`);
      return;
    }

    let updatedProducts: BriqueProduct[] = [];
    setBriqueProducts((prev) => {
      const exists = prev.some((p) => p.id === product.id);
      if (exists) {
        updatedProducts = prev.map((p) => (p.id === product.id ? product : p));
      } else {
        updatedProducts = [product, ...prev];
      }
      persistTenantArray('brique_products', updatedProducts);
      return updatedProducts;
    });

    if (cashTx) {
      setCashTransactions((prev) => {
        const nextCash = [cashTx!, ...prev];
        persistTenantArray('cash', nextCash);
        return nextCash;
      });
    }

    addAuditLog(
      isNew ? 'NOVO_PRODUTO_BRIQUE' : 'PRODUTO_BRIQUE_ATUALIZADO',
      `Produto ${product.name} (Código: ${product.code}) ${isNew ? 'cadastrado' : 'atualizado'} no Brique. Custo: R$ ${safeNumber(product.unit_purchase_price || product.total_cost).toFixed(2)} | Venda: R$ ${safeNumber(product.target_unit_sale_price).toFixed(2)} | Qtd: ${product.quantity}.`,
      'BRIQUE',
      product.id,
      product.name
    );
  };

  const handleDeleteBriqueProduct = async (productId: string) => {
    const targetProd = briqueProducts.find((p) => p.id === productId);
    const delRes = await deleteBriqueProductFromCloud(productId, userId || undefined);
    if (delRes && !delRes.success) {
      alert(`Aviso: Não foi possível excluir o produto no Supabase (${delRes.error || 'Erro de conexão'}).`);
      return;
    }
    setBriqueProducts((prev) => {
      const updated = prev.filter((p) => p.id !== productId);
      persistTenantArray('brique_products', updated);
      return updated;
    });
    if (targetProd) {
      addAuditLog(
        'PRODUTO_BRIQUE_EXCLUIDO',
        `Produto ${targetProd.name} (Cód: ${targetProd.code}) excluído do estoque do Brique.`,
        'BRIQUE',
        productId,
        targetProd.name
      );
    }
  };

  const handleSaveBriqueSale = async (rawSale: BriqueSale) => {
    const normalizedSaleId = ensureUuid(rawSale.id);
    const normalizedProductId = ensureUuid(rawSale.product_id);
    const sale: BriqueSale = {
      ...rawSale,
      id: normalizedSaleId,
      product_id: normalizedProductId,
      installments: Array.isArray(rawSale.installments)
        ? rawSale.installments.map((inst, idx) => ({
            ...inst,
            id: ensureUuid(inst.id || `${normalizedSaleId}_inst_${idx + 1}`),
            sale_id: normalizedSaleId,
          }))
        : rawSale.installments,
    };

    // 1. Confirma venda no Supabase
    const saleRes = await syncBriqueSaleToCloud(sale, userId || undefined);
    if (!saleRes.success) {
      alert(`Aviso: Não foi possível salvar a venda no Supabase (${saleRes.error || 'Erro de conexão'}).`);
      return;
    }

    // 2. Atualiza estoque do produto correspondente
    const targetProduct = briqueProducts.find((p) => p.id === sale.product_id || ensureUuid(p.id) === sale.product_id);
    let updatedProd: BriqueProduct | null = null;
    if (targetProduct) {
      const newSold = (targetProduct.sold_quantity || 0) + sale.quantity_sold;
      const newStock = Math.max(0, (targetProduct.quantity || 1) - newSold);
      const newStatus = newStock === 0 ? 'VENDIDO' : 'PARCIALMENTE_VENDIDO';
      updatedProd = {
        ...targetProduct,
        sold_quantity: newSold,
        stock_quantity: newStock,
        status: newStatus as any,
        updated_at: new Date().toISOString(),
      };
      await syncBriqueProductToCloud(updatedProd, userId || undefined);
    }

    // 3. Lançamento no fluxo de caixa se houver entrada ou pagamento à vista
    let cashTx: CashTransaction | null = null;
    if (sale.payment_type === 'PARCELADO') {
      const downPayment = safeNumber(sale.down_payment || 0);
      if (downPayment > 0) {
        cashTx = {
          id: generateCollisionSafeId('tx_brq_down'),
          type: 'ENTRADA',
          category: 'VENDA_PRODUTO_BRIQUE_ENTRADA',
          amount: downPayment,
          description: `Brique — Entrada venda parcelada (${sale.installments_count || 0}x): ${sale.product_name} (${sale.quantity_sold} unid.) - ${sale.client_name}`,
          operator_email: userEmail || 'brique@alfajuros.com.br',
          date: new Date().toISOString(),
          origin: 'BRIQUE',
          product_id: sale.product_id,
          sale_id: sale.id,
          client_name: sale.client_name,
          payment_method: sale.down_payment_method || sale.payment_method,
        };
        await syncCashTransactionToCloud(cashTx, userId || undefined);
      }
    } else {
      cashTx = {
        id: generateCollisionSafeId('tx'),
        type: 'ENTRADA',
        category: 'VENDA_PRODUTO_BRIQUE',
        amount: sale.total_revenue,
        description: `Brique — Venda à vista: ${sale.product_name} (${sale.quantity_sold} unid.) - ${sale.client_name}`,
        operator_email: userEmail || 'brique@alfajuros.com.br',
        date: new Date().toISOString(),
        origin: 'BRIQUE',
        product_id: sale.product_id,
        sale_id: sale.id,
        client_name: sale.client_name,
        payment_method: sale.payment_method,
      };
      await syncCashTransactionToCloud(cashTx, userId || undefined);
    }

    // 4. Commits de estado e cache local escopado
    setBriqueSales((prev) => {
      const updated = [sale, ...prev];
      persistTenantArray('brique_sales', updated);
      return updated;
    });

    if (updatedProd) {
      setBriqueProducts((prev) => {
        const updated = prev.map((p) => (p.id === updatedProd!.id ? updatedProd! : p));
        persistTenantArray('brique_products', updated);
        return updated;
      });
    }

    if (cashTx) {
      setCashTransactions((prev) => {
        const nextCash = [cashTx!, ...prev];
        persistTenantArray('cash', nextCash);
        return nextCash;
      });
    }

    addAuditLog(
      sale.payment_type === 'PARCELADO' ? 'VENDA_BRIQUE_PARCELADA_REGISTRADA' : 'VENDA_BRIQUE_REGISTRADA',
      sale.payment_type === 'PARCELADO'
        ? `Venda parcelada (${sale.installments_count || 0}x de R$ ${(sale.installments?.[0]?.amount || 0).toFixed(2)}) de ${sale.quantity_sold}x ${sale.product_name} para ${sale.client_name}. Entrada: R$ ${(sale.down_payment || 0).toFixed(2)}.`
        : `Venda à vista de ${sale.quantity_sold}x ${sale.product_name} para ${sale.client_name} no valor de R$ ${sale.total_revenue.toFixed(2)}.`,
      'BRIQUE',
      sale.id,
      sale.product_name
    );
  };

  const handlePayBriqueInstallment = async (
    saleId: string,
    installmentId: string,
    paymentData: {
      amountPaid: number;
      paymentMethod: string;
      paymentDate: string;
      notes?: string;
    }
  ) => {
    const sale = briqueSales.find((s) => s.id === saleId);
    if (!sale || !sale.installments) return;

    const totalInsts = sale.installments.length;
    let targetInstNumber = 1;
    const updatedInstallments = sale.installments.map((inst) => {
      if (inst.id === installmentId) {
        targetInstNumber = inst.number;
        const newPaidAmount = (inst.paid_amount || 0) + paymentData.amountPaid;
        const isFull = newPaidAmount >= inst.amount;
        return {
          ...inst,
          paid_amount: newPaidAmount,
          status: isFull ? ('PAGA' as const) : ('PARCIAL' as const),
          paid_at: paymentData.paymentDate ? `${paymentData.paymentDate}T12:00:00.000Z` : new Date().toISOString(),
          payment_method: paymentData.paymentMethod,
          notes: paymentData.notes || inst.notes,
        };
      }
      return inst;
    });

    const updatedSale: BriqueSale = {
      ...sale,
      installments: updatedInstallments,
    };

    // 1. Confirmação obrigatória na nuvem antes de alterar estado
    const syncRes = await syncBriqueSaleToCloud(updatedSale, userId || undefined);
    if (!syncRes.success) {
      console.error('[SUPABASE-SYNC] Erro ao registrar pagamento da parcela do Brique:', syncRes.error);
      alert(`Aviso de gravação: Não foi possível salvar o recebimento no Supabase (${syncRes.error || 'Erro de conexão'}).`);
      return;
    }

    // 2. Registra entrada no caixa da parcela recebida
    const cashTx: CashTransaction = {
      id: generateCollisionSafeId('tx_brq_inst'),
      type: 'ENTRADA',
      category: 'PAGAMENTO_PARCELA_BRIQUE',
      amount: paymentData.amountPaid,
      description: `Brique — Recebimento Parcela ${targetInstNumber}/${totalInsts}: ${sale.product_name} - ${sale.client_name}`,
      operator_email: userEmail || 'brique@alfajuros.com.br',
      date: paymentData.paymentDate ? `${paymentData.paymentDate}T12:00:00.000Z` : new Date().toISOString(),
      origin: 'BRIQUE',
      product_id: sale.product_id,
      sale_id: saleId,
      client_name: sale.client_name,
      payment_method: paymentData.paymentMethod,
    };

    await syncCashTransactionToCloud(cashTx, userId || undefined);

    // 3. Atualiza estado e cache local escopado
    setBriqueSales((prev) => {
      const updatedList = prev.map((s) => (s.id === saleId ? updatedSale : s));
      persistTenantArray('brique_sales', updatedList);
      return updatedList;
    });

    setCashTransactions((prev) => {
      const nextCash = [cashTx, ...prev];
      persistTenantArray('cash', nextCash);
      return nextCash;
    });

    addAuditLog(
      'PARCELA_BRIQUE_RECEBIDA',
      `Recebimento de R$ ${paymentData.amountPaid.toFixed(2)} (${paymentData.paymentMethod}) da parcela ${targetInstNumber}/${totalInsts} da venda #${saleId} (${sale.product_name}) de ${sale.client_name}.`,
      'BRIQUE',
      saleId,
      sale.product_name
    );
  };

  const handleUpdateBriqueSale = async (updatedSale: BriqueSale) => {
    const syncRes = await syncBriqueSaleToCloud(updatedSale, userId || undefined);
    if (!syncRes.success) {
      alert(`Aviso: Não foi possível atualizar a venda no Supabase (${syncRes.error || 'Erro de conexão'}).`);
      return;
    }
    setBriqueSales((prev) => {
      const nextList = prev.map((s) => (s.id === updatedSale.id ? updatedSale : s));
      persistTenantArray('brique_sales', nextList);
      return nextList;
    });
  };

  const handleCancelBriqueSale = async (saleId: string) => {
    const targetSale = briqueSales.find((s) => s.id === saleId);
    if (!targetSale) return;

    const delRes = await deleteBriqueSaleFromCloud(saleId, userId || undefined);
    if (delRes && !delRes.success) {
      alert(`Aviso: Não foi possível cancelar a venda no Supabase (${delRes.error || 'Erro de conexão'}).`);
      return;
    }

    setBriqueSales((prev) => {
      const updated = prev.filter((s) => s.id !== saleId);
      persistTenantArray('brique_sales', updated);
      return updated;
    });

    setBriqueProducts((prev) => {
      const updated = prev.map((p) => {
        if (p.id === targetSale.product_id) {
          const newSold = Math.max(0, (p.sold_quantity || 0) - targetSale.quantity_sold);
          const newStock = Math.max(0, (p.quantity || 1) - newSold);
          const newStatus = newSold === 0 ? 'EM_ESTOQUE' : 'PARCIALMENTE_VENDIDO';
          const updatedProd: BriqueProduct = {
            ...p,
            sold_quantity: newSold,
            stock_quantity: newStock,
            status: newStatus as any,
            updated_at: new Date().toISOString(),
          };
          syncBriqueProductToCloud(updatedProd, userId || undefined);
          return updatedProd;
        }
        return p;
      });
      persistTenantArray('brique_products', updated);
      return updated;
    });

    addAuditLog(
      'VENDA_BRIQUE_CANCELADA',
      `Venda #${saleId} do produto ${targetSale.product_name} foi cancelada.`,
      'BRIQUE',
      saleId,
      targetSale.product_name
    );
  };

  // Salvar / Criar Cliente
  const handleSaveClient = async (clientData: Omit<ClientProfile, 'id' | 'created_at'>) => {
    const targetUid = userId || (await getAuthUserId());
    let clientToSync: ClientProfile;
    if (clientToEdit) {
      clientToSync = { ...clientData, id: clientToEdit.id, created_at: clientToEdit.created_at };
    } else {
      clientToSync = {
        ...clientData,
        id: generateCollisionSafeId('cli'),
        created_at: new Date().toISOString().split('T')[0],
      };
    }

    // Persiste no Supabase e aguarda confirmação
    const syncRes = await syncClientToCloud(clientToSync, targetUid || undefined);
    if (!syncRes.success) {
      console.error('[SUPABASE-SYNC] Falha ao persistir cliente na nuvem:', syncRes.error);
      alert(`Aviso de gravação: não foi possível confirmar o salvamento do cliente no Supabase (${syncRes.error || 'Erro de conexão'}). Verifique sua rede e tente novamente.`);
      return;
    }

    if (clientToEdit) {
      setClients((prev) => {
        const nextList = prev.map((c) => (c.id === clientToEdit.id ? clientToSync : c));
        persistTenantArray('clients', nextList, targetUid);
        return nextList;
      });
      addAuditLog(
        'CLIENTE_ATUALIZADO',
        `Dados cadastrais do cliente ${clientData.name} foram atualizados.`,
        'CLIENTES',
        clientToEdit.id,
        clientData.name
      );
    } else {
      setClients((prev) => {
        const nextList = [clientToSync, ...prev];
        persistTenantArray('clients', nextList, targetUid);
        return nextList;
      });
      addAuditLog(
        'NOVO_CLIENTE',
        `Cliente cadastrado: ${clientData.name}${clientData.cpf ? ` (CPF: ${clientData.cpf})` : ''}.`,
        'CLIENTES',
        clientToSync.id,
        clientData.name
      );
    }
    setClientToEdit(null);
  };

  const handleDeleteClient = async (clientId: string) => {
    const targetUid = userId || (await getAuthUserId());
    const target = clients.find((c) => c.id === clientId);
    const delRes = await deleteClientFromCloud(clientId, targetUid || undefined);
    if (!delRes.success) {
      console.error('[SUPABASE-SYNC] Falha ao excluir cliente na nuvem:', delRes.error);
      alert(`Aviso de exclusão: Não foi possível excluir o cliente no Supabase (${delRes.error || 'Erro de conexão'}).`);
      return;
    }
    if (delRes.softDeleted) {
      setClients((prev) => {
        const nextList = prev.map((c) => (c.id === clientId ? { ...c, status: 'INATIVO' as ClientStatus } : c));
        persistTenantArray('clients', nextList, targetUid);
        return nextList;
      });
      addAuditLog(
        'CLIENTE_INATIVADO',
        `Cliente ${target?.name || clientId} inativado/arquivado para preservação do histórico de empréstimos.`,
        'CLIENTES',
        clientId,
        target?.name
      );
      alert('O cliente possui histórico financeiro (empréstimos/parcelas) e foi arquivado como INATIVO para preservar a integridade contábil.');
    } else {
      setClients((prev) => {
        const nextList = prev.filter((c) => c.id !== clientId);
        persistTenantArray('clients', nextList, targetUid);
        return nextList;
      });
      addAuditLog(
        'EXCLUSAO_CLIENTE',
        `Cliente ${target?.name || clientId} removido definitivamente do cadastro.`,
        'CLIENTES',
        clientId,
        target?.name
      );
    }
    if (selectedClientForDetails?.id === clientId) {
      setSelectedClientForDetails(null);
    }
  };

  const handleToggleClientStatus = async (clientId: string, newStatus: ClientStatus) => {
    const targetUid = userId || (await getAuthUserId());
    const clientObj = clients.find((c) => c.id === clientId);
    if (!clientObj) return;
    const updated = { ...clientObj, status: newStatus };
    const res = await syncClientToCloud(updated, targetUid || undefined);
    if (!res.success) {
      console.warn('[SUPABASE-SYNC] Aviso ao alterar status do cliente:', res.error);
      alert(`Aviso: Não foi possível alterar o status do cliente no Supabase (${res.error || 'Erro de conexão'}).`);
      return;
    }
    setClients((prev) => {
      const nextList = prev.map((c) => (c.id === clientId ? updated : c));
      persistTenantArray('clients', nextList, targetUid);
      return nextList;
    });
    if (selectedClientForDetails?.id === clientId) {
      setSelectedClientForDetails((prev) => (prev ? { ...prev, status: newStatus } : null));
    }
    addAuditLog(
      'STATUS_CLIENTE_ALTERADO',
      `Status do cliente ${clientObj?.name || clientId} alterado para ${newStatus}.`,
      'CLIENTES',
      clientId,
      clientObj?.name
    );
  };

  const handleSaveClientObservations = async (clientId: string, notes: string) => {
    const targetUid = userId || (await getAuthUserId());
    const clientObj = clients.find((c) => c.id === clientId);
    if (!clientObj) return;
    const updated = { ...clientObj, observations: notes };
    const res = await syncClientToCloud(updated, targetUid || undefined);
    if (!res.success) {
      console.warn('[SUPABASE-SYNC] Aviso ao atualizar anotações do cliente:', res.error);
      alert(`Aviso: Não foi possível salvar as anotações do cliente no Supabase (${res.error || 'Erro de conexão'}).`);
      return;
    }
    setClients((prev) => {
      const nextList = prev.map((c) => (c.id === clientId ? updated : c));
      persistTenantArray('clients', nextList, targetUid);
      return nextList;
    });
    if (selectedClientForDetails?.id === clientId) {
      setSelectedClientForDetails((prev) => (prev ? { ...prev, observations: notes } : null));
    }
    addAuditLog(
      'ANOTACOES_CLIENTE',
      `Anotações do cliente ${clientObj?.name || clientId} atualizadas.`,
      'CLIENTES',
      clientId,
      clientObj?.name
    );
  };

  // Criar Empréstimo
  const handleSaveLoan = async (loanData: Omit<Loan, 'id' | 'created_at'>) => {
    const targetUid = userId || (await getAuthUserId());
    const loanId = generateCollisionSafeId('loan');
    const newLoan: Loan = {
      ...loanData,
      id: loanId,
      created_at: new Date().toISOString().split('T')[0],
    };

    if (newLoan.installments) {
      newLoan.installments = newLoan.installments.map((inst) => ({
        ...inst,
        loan_id: loanId,
      }));
    }

    // Persiste o empréstimo e parcelas no Supabase e aguarda confirmação
    const syncRes = await syncLoanToCloud(newLoan, targetUid || undefined);
    if (!syncRes.success) {
      console.error('[SUPABASE-SYNC] Falha ao persistir empréstimo no Supabase:', syncRes.error);
      alert(`Aviso de gravação: não foi possível salvar o contrato no Supabase (${syncRes.error || 'Erro de conexão'}). Verifique sua rede e tente novamente.`);
      return;
    }

    // Registra a saída de crédito no caixa da nuvem
    const cashTx: CashTransaction = {
      id: generateCollisionSafeId('tx'),
      type: 'SAIDA',
      amount: newLoan.released_amount,
      category: 'EMPRESTIMO_LIBERADO',
      description: `Liberação de crédito - Contrato #${newLoan.contract_number} (${newLoan.client_name})`,
      operator_email: userEmail || 'operador@alfajuros.com.br',
      date: new Date().toISOString(),
      origin: 'EMPRESTIMO',
      loan_id: newLoan.id,
      client_name: newLoan.client_name,
    };
    await syncCashTransactionToCloud(cashTx, targetUid || undefined);

    setLoans((prev) => {
      const nextList = [newLoan, ...prev];
      persistTenantArray('loans', nextList, targetUid);
      return nextList;
    });

    setCashTransactions((prev) => {
      const nextCash = [cashTx, ...prev];
      persistTenantArray('cash', nextCash, targetUid);
      return nextCash;
    });

    addAuditLog(
      'NOVO_EMPRESTIMO',
      `Contrato #${newLoan.contract_number} gerado para ${newLoan.client_name} no valor de R$ ${newLoan.released_amount.toFixed(2)} (${newLoan.installments?.length || 0} parcelas de R$ ${(newLoan.total_payable / (newLoan.installments?.length || 1)).toFixed(2)}).`,
      'EMPRESTIMOS',
      newLoan.id,
      newLoan.client_name
    );
  };

  // Aprovar / Rejeitar Empréstimo
  const handleApproveLoan = async (loanId: string) => {
    const targetUid = userId || (await getAuthUserId());
    const target = loans.find((l) => l.id === loanId);
    if (!target) return;
    const updated = { ...target, status: 'APROVADO' as const };
    const syncRes = await syncLoanToCloud(updated, targetUid || undefined);
    if (!syncRes.success) {
      alert(`Aviso: Não foi possível salvar a aprovação no Supabase (${syncRes.error || 'Erro de conexão'}).`);
      return;
    }
    setLoans((prev) => {
      const nextList = prev.map((l) => (l.id === loanId ? updated : l));
      persistTenantArray('loans', nextList, targetUid);
      return nextList;
    });
    addAuditLog(
      'APROVACAO_EMPRESTIMO',
      `Empréstimo #${target?.contract_number || loanId} (${target?.client_name || 'Cliente'}) aprovado pelo gestor.`,
      'EMPRESTIMOS',
      loanId,
      target?.client_name
    );
  };

  const handleRejectLoan = async (loanId: string) => {
    const targetUid = userId || (await getAuthUserId());
    const target = loans.find((l) => l.id === loanId);
    if (!target) return;
    const updated = { ...target, status: 'REJEITADO' as const };
    const syncRes = await syncLoanToCloud(updated, targetUid || undefined);
    if (!syncRes.success) {
      alert(`Aviso: Não foi possível salvar a rejeição no Supabase (${syncRes.error || 'Erro de conexão'}).`);
      return;
    }
    setLoans((prev) => {
      const nextList = prev.map((l) => (l.id === loanId ? updated : l));
      persistTenantArray('loans', nextList, targetUid);
      return nextList;
    });
    addAuditLog(
      'REJEICAO_EMPRESTIMO',
      `Empréstimo #${target?.contract_number || loanId} (${target?.client_name || 'Cliente'}) rejeitado na análise de crédito.`,
      'EMPRESTIMOS',
      loanId,
      target?.client_name
    );
  };

  const handleDeleteLoan = async (
    loanId: string,
    reason?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (role === 'COBRADOR') {
      return {
        success: false,
        error: 'Acesso negado: seu perfil não possui permissão para excluir empréstimos.',
      };
    }

    if (deletingLoanIdsRef.current.has(loanId)) {
      return {
        success: false,
        error: 'Exclusão já está em andamento para este contrato.',
      };
    }

    const target = loans.find((l) => l.id === loanId);
    if (!target) {
      return {
        success: false,
        error: 'Empréstimo não encontrado.',
      };
    }

    deletingLoanIdsRef.current.add(loanId);
    try {
      const targetUid = activeTenantIdRef.current || userId || (await getAuthUserId());

      let delRes: Awaited<ReturnType<typeof deleteLoanFromCloud>> = {
        success: true,
        softDeleted: false,
        auditRecordedByRpc: false,
        deletedCashTransactionIds: [],
        deletedPaymentIds: [],
      };

      if (checkIsSupabaseConfigured()) {
        delRes = await deleteLoanFromCloud(loanId, targetUid || undefined, {
          reason,
          operatorEmail: userEmail,
          loanSnapshot: target,
        });
        if (!delRes.success) {
          console.error('[SUPABASE-SYNC] Erro ao excluir empréstimo na nuvem:', delRes.error);
          return {
            success: false,
            error:
              delRes.error ||
              'Não foi possível excluir o empréstimo no Supabase. Nenhum dado foi alterado.',
          };
        }
      }

      const deletedCashIdSet = new Set<string>(delRes.deletedCashTransactionIds || []);
      const deletedPaymentIds = delRes.deletedPaymentIds || [];
      const instIdSet = new Set((target.installments || []).map((i) => i.id));
      const loansToResyncAfterPointerClear: Loan[] = [];

      setLoans((prev) => {
        const nextList = prev
          .filter((l) => l.id !== loanId)
          .map((l) => {
            const pointsToDeleted =
              l.renegotiated_to_loan_id === loanId ||
              l.renegotiated_to_agreement_id === loanId ||
              (target.is_agreement && target.original_loan_id && l.id === target.original_loan_id);

            if (!pointsToDeleted) return l;

            const updated: Loan = {
              ...l,
              renegotiated_to_loan_id: undefined,
              renegotiated_to_agreement_id: undefined,
              renegotiated_to_contract_number: undefined,
              updated_at: new Date().toISOString(),
            };
            loansToResyncAfterPointerClear.push(updated);
            return updated;
          });
        persistTenantArray('loans', nextList, targetUid);
        return nextList;
      });

      if (!delRes.auditRecordedByRpc && checkIsSupabaseConfigured() && loansToResyncAfterPointerClear.length > 0) {
        for (const cleanedLoan of loansToResyncAfterPointerClear) {
          await syncLoanToCloud(cleanedLoan, targetUid || undefined);
        }
      }

      setCashTransactions((prev) => {
        const nextCash = prev.filter(
          (tx) =>
            !deletedCashIdSet.has(tx.id) &&
            !isCashTransactionLinkedToLoan(tx, target, deletedPaymentIds)
        );
        persistTenantArray('cash', nextCash, targetUid);
        return nextCash;
      });

      setCollectionLogs((prev) => {
        const nextCollections = prev.filter((c) => c.loan_id !== loanId);
        persistTenantArray('collections', nextCollections, targetUid);
        return nextCollections;
      });

      setNotifications((prev) => {
        const nextNotifs = prev.filter(
          (n) =>
            n.entity_id !== loanId &&
            !instIdSet.has(n.entity_id || '') &&
            String(n.metadata?.loan_id || '') !== loanId
        );
        if (isValidTenantUserId(targetUid)) {
          try {
            localStorage.setItem(`fortecred_notifications_${targetUid}`, JSON.stringify(nextNotifs));
          } catch {}
        }
        return nextNotifs;
      });

      if (selectedContractLoan?.id === loanId) setSelectedContractLoan(null);
      if (selectedPaymentInstLoan?.loan?.id === loanId) setSelectedPaymentInstLoan(null);
      if (selectedBreakdownInstLoan?.loan?.id === loanId) setSelectedBreakdownInstLoan(null);
      if (agreementModalLoan?.id === loanId) setAgreementModalLoan(null);

      const originalAmount = safeNumber(target.released_amount || target.requested_amount, 0);
      const cleanReasonText = reason?.trim();
      const auditDetails = `Contrato #${target.contract_number || loanId} de ${target.client_name} (R$ ${originalAmount.toFixed(2)}) excluído com remoção de parcelas, pagamentos e caixa.${cleanReasonText ? ` Motivo: ${cleanReasonText}` : ''}`;

      if (delRes.auditRecordedByRpc) {
        if (isValidTenantUserId(targetUid)) {
          const localLog: AuditLog = {
            id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            user_email: userEmail || 'sistema@alfajuros.com.br',
            user_name: userName || (userEmail ? userEmail.split('@')[0] : 'Sistema'),
            action: 'EXCLUSAO_EMPRESTIMO',
            category: 'EMPRESTIMOS',
            target_id: loanId,
            target_name: target.client_name,
            details: auditDetails,
            created_at: new Date().toLocaleString('pt-BR'),
          };
          setAuditLogs((prev) => {
            const nextAudit = [localLog, ...prev];
            writeTenantArrayCache('audit', targetUid, nextAudit);
            return nextAudit;
          });
        }
      } else {
        addAuditLog(
          'EXCLUSAO_EMPRESTIMO',
          auditDetails,
          'EMPRESTIMOS',
          loanId,
          target.client_name
        );
      }

      setSyncToastMessage(`Exclusão concluída: contrato #${target.contract_number} e vínculos financeiros removidos.`);
      setTimeout(() => {
        setSyncToastMessage((curr) =>
          curr && curr.includes(`#${target.contract_number}`) ? null : curr
        );
      }, 4000);

      return { success: true };
    } finally {
      deletingLoanIdsRef.current.delete(loanId);
    }
  };

  const handleUpdateLoan = async (updatedLoan: Loan) => {
    const targetUid = userId || (await getAuthUserId());
    const syncRes = await syncLoanToCloud(updatedLoan, targetUid || undefined);
    if (!syncRes.success) {
      alert(`Aviso: Não foi possível atualizar o contrato no Supabase (${syncRes.error || 'Erro de conexão'}).`);
      return;
    }
    setLoans((prev) => {
      const nextList = prev.map((l) => (l.id === updatedLoan.id ? updatedLoan : l));
      persistTenantArray('loans', nextList, targetUid);
      return nextList;
    });
    addAuditLog(
      'ATUALIZACAO_EMPRESTIMO',
      `Dados do contrato #${updatedLoan.contract_number} (${updatedLoan.client_name}) foram atualizados.`,
      'EMPRESTIMOS',
      updatedLoan.id,
      updatedLoan.client_name
    );
  };

  const handleQuitLoan = async (loanId: string, discount = 0, paymentMethod = 'PIX') => {
    const target = loans.find((l) => l.id === loanId);
    if (!target) return;

    const targetUid = userId || (await getAuthUserId());
    const todayStr = new Date().toISOString().split('T')[0];
    let totalCollected = 0;

    const updatedInstallments = (target.installments || []).map((inst) => {
      if (inst.status === 'PAGA') return inst;
      const calc = calculateInstallmentOverdue(inst, overdueSettings, undefined, target);
      const remainingForInst = Math.max(0, calc.totalDue - (inst.paid_amount || 0));
      totalCollected += remainingForInst;

      return {
        ...inst,
        status: 'PAGA' as const,
        paid_amount: inst.amount,
        paid_at: todayStr,
      };
    });

    const netReceived = Math.max(0, totalCollected - discount);

    const updatedLoan: Loan = {
      ...target,
      status: 'QUITADO',
      installments: updatedInstallments,
    };

    let cashTx: CashTransaction | null = null;
    if (netReceived > 0) {
      cashTx = {
        id: generateCollisionSafeId('tx'),
        type: 'ENTRADA',
        category: 'PAGAMENTO_PARCELA',
        amount: netReceived,
        description: `Quitação Total do Contrato #${target.contract_number} - ${target.client_name}${discount > 0 ? ` (Desconto: R$ ${discount.toFixed(2)})` : ''}`,
        operator_email: userEmail || 'operador@alfajuros.com.br',
        date: new Date().toISOString(),
        origin: 'EMPRESTIMO',
        loan_id: target.id,
        payment_method: paymentMethod,
        client_name: target.client_name,
      };
    }

    const loanSyncRes = await syncLoanToCloud(updatedLoan, targetUid || undefined);
    if (!loanSyncRes.success) {
      alert(`Aviso: Não foi possível registrar a quitação no Supabase (${loanSyncRes.error || 'Erro de conexão'}).`);
      return;
    }

    if (cashTx) {
      await syncCashTransactionToCloud(cashTx, targetUid || undefined);
    }

    setLoans((prev) => {
      const nextList = prev.map((l) => (l.id === loanId ? updatedLoan : l));
      persistTenantArray('loans', nextList, targetUid);
      return nextList;
    });

    if (cashTx) {
      setCashTransactions((prev) => {
        const nextCash = [cashTx!, ...prev];
        persistTenantArray('cash', nextCash, targetUid);
        return nextCash;
      });
    }

    addAuditLog(
      'QUITACAO_TOTAL_EMPRESTIMO',
      `Contrato #${target.contract_number} de ${target.client_name} foi quitado totalmente (Valor arrecadado: R$ ${netReceived.toFixed(2)}).`,
      'PAGAMENTOS',
      target.id,
      target.client_name
    );
  };

  const handleLossLoan = async (loanId: string, reason = '') => {
    const target = loans.find((l) => l.id === loanId);
    if (!target) return;

    const targetUid = userId || (await getAuthUserId());
    const todayStr = new Date().toISOString().split('T')[0];

    const updatedInstallments = (target.installments || []).map((inst) => {
      if (inst.status === 'PAGA') return inst;
      return {
        ...inst,
        status: 'CANCELADA' as const,
      };
    });

    const updatedLoan: Loan = {
      ...target,
      status: 'PERDA',
      loss_reason: reason,
      loss_date: todayStr,
      observations: reason ? `Baixa por perda: ${reason}` : target.observations,
      installments: updatedInstallments,
    };

    const syncRes = await syncLoanToCloud(updatedLoan, targetUid || undefined);
    if (!syncRes.success) {
      alert(`Aviso: Não foi possível registrar a baixa por perda no Supabase (${syncRes.error || 'Erro de conexão'}).`);
      return;
    }

    setLoans((prev) => {
      const nextList = prev.map((l) => (l.id === loanId ? updatedLoan : l));
      persistTenantArray('loans', nextList, targetUid);
      return nextList;
    });

    addAuditLog(
      'BAIXA_POR_PERDA',
      `Empréstimo #${target.contract_number} (${target.client_name}) teve baixa por perda registrada. Motivo: ${reason || 'Não informado'}`,
      'EMPRESTIMOS',
      target.id,
      target.client_name
    );
  };

  const handleReactivateLoan = async (loanId: string) => {
    const target = loans.find((l) => l.id === loanId);
    if (!target) return;

    const targetUid = userId || (await getAuthUserId());
    const updatedInstallments = (target.installments || []).map((inst) => {
      if (inst.status === 'CANCELADA') {
        return {
          ...inst,
          status: 'EM_ABERTO' as const,
        };
      }
      return inst;
    });

    const updatedLoan: Loan = {
      ...target,
      status: 'APROVADO',
      loss_reason: undefined,
      loss_date: undefined,
      observations: target.observations ? target.observations.replace(/Baixa por perda:.*|\[PERDA\].*/g, '').trim() : '',
      installments: updatedInstallments,
    };

    const syncRes = await syncLoanToCloud(updatedLoan, targetUid || undefined);
    if (!syncRes.success) {
      alert(`Aviso: Não foi possível reativar o empréstimo no Supabase (${syncRes.error || 'Erro de conexão'}).`);
      return;
    }

    setLoans((prev) => {
      const nextList = prev.map((l) => (l.id === loanId ? updatedLoan : l));
      persistTenantArray('loans', nextList, targetUid);
      return nextList;
    });

    addAuditLog(
      'REATIVACAO_EMPRESTIMO',
      `Empréstimo #${target.contract_number} (${target.client_name}) foi reativado. As parcelas voltaram a ficar em aberto.`,
      'EMPRESTIMOS',
      target.id,
      target.client_name
    );
  };

  const handleRenegotiateLoan = async (
    loanId: string,
    newAmount: number,
    newMonths: number,
    newRate: number,
    firstDueDate: string,
    periodicity: 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL' = 'MENSAL',
    downPayment: number = 0,
    downPaymentMethod: string = 'PIX',
    notes: string = ''
  ) => {
    const target = loans.find((l) => l.id === loanId);
    if (!target) return;

    const targetUid = userId || (await getAuthUserId());

    // 1. Preparar Entrada do cliente (se houver), gravando no caixa apenas após persistir o contrato
    const validDownPayment = Math.max(0, Number(downPayment) || 0);
    let cashTx: CashTransaction | null = null;
    if (validDownPayment > 0) {
      cashTx = {
        id: generateCollisionSafeId('tx'),
        type: 'ENTRADA',
        category: 'PAGAMENTO_PARCELA',
        amount: validDownPayment,
        description: `Entrada em dinheiro - Renegociação do Contrato #${target.contract_number} (${target.client_name})`,
        operator_email: userEmail || 'operador@alfajuros.com.br',
        date: new Date().toISOString(),
        origin: 'EMPRESTIMO',
        loan_id: target.id,
        payment_method: downPaymentMethod || 'PIX',
        client_name: target.client_name,
      };
    }

    // 2. Preservar parcelas pagas anteriormente
    const paidInstallments = (target.installments || []).filter((i) => i.status === 'PAGA');
    const totalAlreadyPaid = paidInstallments.reduce((acc, i) => acc + (i.paid_amount || i.amount || 0), 0);

    // 3. Saldo a financiar após entrada
    const balanceToFinance = Math.max(0, newAmount - validDownPayment);
    const interestDecimal = (newRate || 0) / 100;
    const newInterestTotal = balanceToFinance * interestDecimal;
    const newTotalRenegotiatedPayable = balanceToFinance + newInterestTotal;
    const newMonthlyPayment = newMonths > 0 ? newTotalRenegotiatedPayable / newMonths : newTotalRenegotiatedPayable;

    // 4. Gerar novas parcelas sem fuso horário
    const [startYear, startMonth, startDay] = (firstDueDate || new Date().toISOString().split('T')[0])
      .split('-')
      .map(Number);

    const newInstallments: Installment[] = [];
    const startingNumber = paidInstallments.length + 1;

    for (let i = 0; i < newMonths; i++) {
      const monthNum = startingNumber + i;
      const dueDate = new Date(startYear, startMonth - 1, startDay);

      if (periodicity === 'DIARIO') {
        dueDate.setDate(dueDate.getDate() + i);
      } else if (periodicity === 'SEMANAL') {
        dueDate.setDate(dueDate.getDate() + (i * 7));
      } else if (periodicity === 'QUINZENAL') {
        dueDate.setDate(dueDate.getDate() + (i * 15));
      } else {
        dueDate.setMonth(dueDate.getMonth() + i);
      }

      const yyyy = dueDate.getFullYear();
      const mm = String(dueDate.getMonth() + 1).padStart(2, '0');
      const dd = String(dueDate.getDate()).padStart(2, '0');

      newInstallments.push({
        id: `${generateCollisionSafeId('inst_reneg')}_${i + 1}`,
        loan_id: loanId,
        number: monthNum,
        due_date: `${yyyy}-${mm}-${dd}`,
        amount: newMonthlyPayment,
        paid_amount: 0,
        status: 'EM_ABERTO',
      });
    }

    const allInstallments = [...paidInstallments, ...newInstallments];
    const newTotalPayable = totalAlreadyPaid + validDownPayment + newTotalRenegotiatedPayable;

    const updatedLoan: Loan = {
      ...target,
      requested_amount: target.requested_amount || newAmount,
      released_amount: target.released_amount || newAmount,
      interest_rate: newRate,
      months: allInstallments.length,
      periodicity: periodicity,
      total_payable: newTotalPayable,
      monthly_payment: newMonthlyPayment,
      status: 'APROVADO',
      loss_reason: undefined,
      loss_date: undefined,
      installments: allInstallments,
      observations: `Renegociado em ${new Date().toLocaleDateString('pt-BR')}. Saldo devedor: R$ ${newAmount.toFixed(2)}${validDownPayment > 0 ? ` (Entrada: R$ ${validDownPayment.toFixed(2)})` : ''}. ${notes ? `Obs: ${notes}` : ''}`,
    };

    const syncRes = await syncLoanToCloud(updatedLoan, targetUid || undefined);
    if (!syncRes.success) {
      alert(`Aviso: Não foi possível salvar a renegociação no Supabase (${syncRes.error || 'Erro de conexão'}).`);
      return;
    }

    if (cashTx) {
      await syncCashTransactionToCloud(cashTx, targetUid || undefined);
      setCashTransactions((prev) => {
        const nextCash = [cashTx!, ...prev];
        persistTenantArray('cash', nextCash, targetUid);
        return nextCash;
      });
    }

    setLoans((prev) => {
      const nextList = prev.map((l) => (l.id === loanId ? updatedLoan : l));
      persistTenantArray('loans', nextList, targetUid);
      return nextList;
    });

    addAuditLog(
      'RENEGOCIACAO_EMPRESTIMO',
      `Contrato #${target.contract_number} (${target.client_name}) renegociado. Saldo: R$ ${newAmount.toFixed(2)} (${validDownPayment > 0 ? `Entrada R$ ${validDownPayment.toFixed(2)} + ` : ''}${newMonths}x de R$ ${newMonthlyPayment.toFixed(2)}).`,
      'EMPRESTIMOS',
      target.id,
      target.client_name
    );
  };

  // Confirmar Acordo / Renegociação de Dívidas Completo
  const handleConfirmAgreement = async (data: {
    originalLoan: Loan;
    newAgreementAmount: number;
    capitalInCirculation: number;
    installmentsCount: number;
    periodicity: 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL';
    firstDueDate: string;
    downPayment: number;
    downPaymentMethod: string;
    customInstallments: { number: number; dueDate: string; amount: number }[];
    notes: string;
  }) => {
    const {
      originalLoan,
      newAgreementAmount,
      capitalInCirculation,
      installmentsCount,
      periodicity,
      downPayment,
      downPaymentMethod,
      customInstallments,
      notes,
    } = data;

    const targetUid = userId || (await getAuthUserId());
    const todayStr = new Date().toISOString().split('T')[0];
    const newLoanId = generateCollisionSafeId('loan_acordo');
    const agreementContractNumber = `ACD-${originalLoan.contract_number}`;

    // 1. Preparar Entrada do Acordo no Caixa (se houver), gravando após confirmar persistência dos contratos
    let cashTx: CashTransaction | null = null;
    if (downPayment > 0) {
      cashTx = {
        id: generateCollisionSafeId('tx'),
        type: 'ENTRADA',
        category: 'PAGAMENTO_PARCELA',
        amount: downPayment,
        description: `Entrada de Acordo/Renegociação - Contrato #${originalLoan.contract_number} (${originalLoan.client_name})`,
        operator_email: userEmail || 'operador@alfajuros.com.br',
        date: new Date().toISOString(),
        origin: 'EMPRESTIMO',
        loan_id: newLoanId,
        payment_method: downPaymentMethod || 'PIX',
        client_name: originalLoan.client_name,
      };
    }

    // 2. Gerar parcelas do novo contrato de acordo
    const financedAmount = Math.max(0, newAgreementAmount - downPayment);
    const newInstallments: Installment[] = customInstallments.map((ci, idx) => ({
      id: `${generateCollisionSafeId('inst_acd')}_${idx + 1}`,
      loan_id: newLoanId,
      number: ci.number,
      due_date: ci.dueDate,
      amount: ci.amount,
      paid_amount: 0,
      status: 'EM_ABERTO',
    }));

    // 3. Criar o novo contrato de Acordo
    const newAgreementLoan: Loan = {
      id: newLoanId,
      contract_number: agreementContractNumber,
      client_id: originalLoan.client_id,
      client_name: originalLoan.client_name,
      client_cpf: originalLoan.client_cpf,
      client_phone: originalLoan.client_phone,
      is_agreement: true,
      original_loan_id: originalLoan.id,
      original_contract_number: originalLoan.contract_number,
      capital_in_circulation: capitalInCirculation,
      requested_amount: capitalInCirculation,
      released_amount: capitalInCirculation,
      interest_rate: 0,
      months: installmentsCount,
      periodicity: periodicity,
      total_amount: financedAmount,
      total_payable: financedAmount,
      monthly_payment: customInstallments[0]?.amount || (installmentsCount > 0 ? financedAmount / installmentsCount : financedAmount),
      status: 'APROVADO',
      agreement_date: todayStr,
      agreement_total_amount: newAgreementAmount,
      agreement_down_payment: downPayment,
      agreement_installments_count: installmentsCount,
      purpose: `Acordo / Renegociação de Dívida (Ref. Contrato #${originalLoan.contract_number})`,
      observations: notes
        ? `Acordo firmado ref. contrato #${originalLoan.contract_number}. Obs: ${notes}`
        : `Acordo firmado ref. contrato #${originalLoan.contract_number}.`,
      installments: newInstallments,
      created_at: todayStr,
    };

    // 4. Atualizar o contrato original para status RENEGOCIADO
    const updatedOriginalInstallments = (originalLoan.installments || []).map((inst) => {
      if (inst.status === 'PAGA') return inst;
      return {
        ...inst,
        status: 'CANCELADA' as const,
      };
    });

    const updatedOriginalLoan: Loan = {
      ...originalLoan,
      status: 'RENEGOCIADO',
      renegotiated_to_agreement_id: newAgreementLoan.id,
      renegotiated_to_loan_id: newAgreementLoan.id,
      renegotiated_to_contract_number: newAgreementLoan.contract_number,
      observations: `${originalLoan.observations || ''}\n[RENEGOCIADO] Substituído pelo Acordo #${newAgreementLoan.contract_number} em ${new Date().toLocaleDateString('pt-BR')}.`,
      installments: updatedOriginalInstallments,
      updated_at: new Date().toISOString(),
    };

    // 5. Salva na nuvem ambos os contratos antes de registrar o caixa
    const [resAgreement, resOriginal] = await Promise.all([
      syncLoanToCloud(newAgreementLoan, targetUid || undefined),
      syncLoanToCloud(updatedOriginalLoan, targetUid || undefined),
    ]);
    if (!resAgreement.success || !resOriginal.success) {
      alert(`Aviso: Não foi possível salvar o acordo na nuvem (${resAgreement.error || resOriginal.error || 'Erro de conexão'}).`);
      return;
    }

    if (cashTx) {
      await syncCashTransactionToCloud(cashTx, targetUid || undefined);
      setCashTransactions((prev) => {
        const nextCash = [cashTx!, ...prev];
        persistTenantArray('cash', nextCash, targetUid);
        return nextCash;
      });
    }

    // 6. Atualizar estado local de empréstimos
    setLoans((prev) => {
      const nextList = [newAgreementLoan, ...prev.map((l) => (l.id === originalLoan.id ? updatedOriginalLoan : l))];
      persistTenantArray('loans', nextList, targetUid);
      return nextList;
    });

    // 7. Auditoria
    addAuditLog(
      'ACORDO_FIRMADO',
      `Acordo #${newAgreementLoan.contract_number} firmado para ${originalLoan.client_name} renegociando o contrato #${originalLoan.contract_number}. Novo saldo: R$ ${newAgreementAmount.toFixed(2)} (${downPayment > 0 ? `Entrada R$ ${downPayment.toFixed(2)} + ` : ''}${installmentsCount}x de R$ ${(newAgreementLoan.monthly_payment || 0).toFixed(2)}).`,
      'EMPRESTIMOS',
      newAgreementLoan.id,
      originalLoan.client_name
    );
  };

  const handleResetAllData = async (): Promise<{ success: boolean; error?: string }> => {
    isResettingRef.current = true;
    try {
      const activeId = activeTenantIdRef.current || userId || (await getAuthUserId());
      if (!isValidTenantUserId(activeId)) {
        isResettingRef.current = false;
        return { success: false, error: 'Sessão de usuário não identificada para limpeza segura.' };
      }

      const newAuditLog: AuditLog = {
        id: `log_${Date.now()}`,
        user_email: userEmail || 'sistema@alfajuros.com.br',
        action: 'SISTEMA_ZERADO',
        details: 'Todos os dados da conta autenticada (clientes, empréstimos, parcelas, pagamentos, caixa e histórico) foram zerados.',
        created_at: new Date().toLocaleString('pt-BR'),
      };

      // 1. Zera todos os estados em memória imediatamente para que a UI reflita o estado vazio sem reload
      setClients([]);
      setLoans([]);
      setCashTransactions([]);
      setCollectionLogs([]);
      setBriqueProducts([]);
      setBriqueSales([]);
      setNotifications([]);
      setAuditLogs([newAuditLog]);

      setSelectedClientForDetails(null);
      setSelectedContractLoan(null);
      setSelectedBreakdownInstLoan(null);
      setSelectedPaymentInstLoan(null);
      setLastPaymentRecord(null);
      setAgreementModalLoan(null);
      setClientToEdit(null);
      setPreSelectedClientId(undefined);
      setIsNewClientModalOpen(false);
      setIsNewLoanModalOpen(false);
      setIsReceiptModalOpen(false);

      // 2. Limpeza exclusiva do cache da conta atual + chaves legadas sem escopo (jamais afeta o cache de outras contas)
      try {
        removeTenantAllCaches(activeId);
        purgeLegacyUnscopedStorage();
        writeTenantArrayCache('audit', activeId, [newAuditLog]);
      } catch (storageErr) {
        console.error('[ERRO LOCALSTORAGE] Falha ao limpar chaves locais do aplicativo:', storageErr);
        isResettingRef.current = false;
        return { success: false, error: 'Falha ao limpar os dados locais do aplicativo no navegador.' };
      }

      // 3. Limpeza exclusiva dos registros pertencentes a activeId no Supabase
      try {
        const cloudResult = await resetCloudData(activeId);
        if (!cloudResult.success) {
          console.warn('[AVISO CLOUD RESET]:', cloudResult.error);
        }
      } catch (cloudErr: any) {
        console.warn('[AVISO CLOUD RESET]:', cloudErr);
      }

      setTimeout(() => {
        isResettingRef.current = false;
      }, 5000);

      return { success: true };
    } catch (err: any) {
      isResettingRef.current = false;
      console.error('[ERRO RESET ALL DATA]:', err);
      return { success: false, error: err?.message || 'Erro inesperado ao zerar os dados do sistema.' };
    }
  };

  const handleRestoreStateUpdate = (restored: {
    clients?: ClientProfile[];
    loans?: Loan[];
    cashTransactions?: CashTransaction[];
    collectionLogs?: CollectionLog[];
    auditLogs?: AuditLog[];
    briqueProducts?: BriqueProduct[];
    briqueSales?: BriqueSale[];
    companySettings?: CompanySettings;
    overdueSettings?: OverdueSettings;
  }) => {
    const activeUid = activeTenantIdRef.current || userId;
    if (!isValidTenantUserId(activeUid)) return;

    if (restored.clients) {
      const safe = restored.clients.filter(isNotDemoRecord);
      setClients(safe);
      writeTenantArrayCache('clients', activeUid, safe);
    }
    if (restored.loans) {
      const safe = restored.loans.filter(isNotDemoRecord);
      setLoans(safe);
      writeTenantArrayCache('loans', activeUid, safe);
    }
    if (restored.cashTransactions) {
      const safe = restored.cashTransactions.filter(isNotDemoRecord);
      setCashTransactions(safe);
      writeTenantArrayCache('cash', activeUid, safe);
    }
    if (restored.collectionLogs) {
      const safe = restored.collectionLogs.filter(isNotDemoRecord);
      setCollectionLogs(safe);
      writeTenantArrayCache('collections', activeUid, safe);
    }
    if (restored.auditLogs) {
      const safe = restored.auditLogs.filter(isNotDemoRecord);
      setAuditLogs(safe);
      writeTenantArrayCache('audit', activeUid, safe);
    }
    if (restored.briqueProducts) {
      const safe = restored.briqueProducts.filter(isNotDemoRecord);
      setBriqueProducts(safe);
      writeTenantArrayCache('brique_products', activeUid, safe);
    }
    if (restored.briqueSales) {
      const safe = restored.briqueSales.filter(isNotDemoRecord);
      setBriqueSales(safe);
      writeTenantArrayCache('brique_sales', activeUid, safe);
    }
    if (restored.companySettings) {
      setCompanySettings(restored.companySettings);
      writeTenantObjectCache('company_settings', activeUid, restored.companySettings);
    }
    if (restored.overdueSettings) {
      setOverdueSettings(restored.overdueSettings);
      writeTenantObjectCache('overdue_settings', activeUid, restored.overdueSettings);
    }

    addAuditLog(
      'BACKUP_RESTAURADO',
      'Restauração de dados aplicada na sessão ativa e banco de dados.'
    );
  };

  // Registrar Pagamento de Parcela
  const handleRegisterPayment = async (paymentData: {
    loanId: string;
    installmentId: string;
    amountPaid: number;
    principalPaid?: number;
    finePaidAmount?: number;
    interestPaidAmount?: number;
    markAsPaid?: boolean;
    paymentMethod: any;
    paymentType: PaymentOptionType;
    discount: number;
    notes: string;
  }) => {
    const targetLoan = loans.find((l) => l.id === paymentData.loanId);
    if (!targetLoan) return;

    const targetUid = userId || (await getAuthUserId());
    const receiptNum = `REC-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    const typeLabels: Record<string, string> = {
      TOTAL: 'Pagamento de Parcela',
      APENAS_JUROS: 'Pagamento Apenas Juros',
      APENAS_MULTA: 'Pagamento Apenas Multa Diária',
      MULTA_E_JUROS: 'Rolagem Multa e Juros',
      PARCIAL: 'Pagamento Parcial',
      QUITACAO_ANTECIPADA: 'Quitação Antecipada',
    };
    const paymentLabel = typeLabels[paymentData.paymentType] || 'Pagamento de Parcela';

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const finePaidNow = safeNumber(paymentData.finePaidAmount, 0);
    const interestPaidNow = safeNumber(paymentData.interestPaidAmount, 0);
    const principalPaidNow = paymentData.principalPaid !== undefined 
      ? safeNumber(paymentData.principalPaid, 0)
      : Math.max(0, Math.round((paymentData.amountPaid - finePaidNow - interestPaidNow) * 100) / 100);

    let computedNextDueDate: string | null = null;
    let computedFineDaysDelta = 0;
    const shouldSettleInstallment = Boolean(
      paymentData.markAsPaid ||
      paymentData.paymentType === 'TOTAL' ||
      paymentData.paymentType === 'QUITACAO_ANTECIPADA'
    );

    const updatedInstallments = targetLoan.installments?.map((inst) => {
      if (inst.id !== paymentData.installmentId) return inst;
      const overdueCalc = calculateInstallmentOverdue(inst, overdueSettings, undefined, targetLoan);
      const prevPaidAmount = safeNumber(inst.paid_amount, 0);
      const prevFinePaidAmount = safeNumber(inst.fine_paid_amount, 0);
      const prevFinePaidDays = safeNumber(inst.fine_paid_days, 0);
      const prevInterestPaidAmount = safeNumber(inst.interest_paid_amount, 0);

      computedFineDaysDelta =
        finePaidNow > 0
          ? overdueCalc.dailyFineUnit > 0
            ? Math.min(overdueCalc.daysOverdue, Math.max(1, Math.floor(finePaidNow / overdueCalc.dailyFineUnit)))
            : overdueCalc.daysOverdue
          : 0;

      if (paymentData.paymentType === 'APENAS_MULTA') {
        const effectiveFineDelta =
          overdueCalc.dailyFineUnit > 0
            ? Math.min(overdueCalc.daysOverdue, Math.max(1, Math.floor(paymentData.amountPaid / overdueCalc.dailyFineUnit)))
            : overdueCalc.daysOverdue;
        computedFineDaysDelta = effectiveFineDelta;
        return {
          ...inst,
          fine_paid_amount: Math.round((prevFinePaidAmount + paymentData.amountPaid) * 100) / 100,
          fine_paid_days: prevFinePaidDays + effectiveFineDelta,
          last_fine_paid_date: todayStr,
          status: prevPaidAmount >= inst.amount ? ('PAGA' as const) : prevPaidAmount > 0 ? ('PARCIAL' as const) : ('EM_ABERTO' as const),
        };
      }

      if (paymentData.paymentType === 'APENAS_JUROS' || paymentData.paymentType === 'MULTA_E_JUROS') {
        const nextDueDate = addOneMonthToDateStr(inst.due_date);
        computedNextDueDate = nextDueDate;
        const targetAmount = (targetLoan.installments && targetLoan.installments.length > 1)
          ? inst.amount
          : (targetLoan.total_payable > 0 ? targetLoan.total_payable : inst.amount);
        const addedInterest = interestPaidNow > 0 ? interestPaidNow : Math.max(0, paymentData.amountPaid - finePaidNow);

        return {
          ...inst,
          due_date: nextDueDate,
          amount: targetAmount,
          fine_paid_amount: Math.round((prevFinePaidAmount + finePaidNow) * 100) / 100,
          fine_paid_days: prevFinePaidDays + computedFineDaysDelta,
          interest_paid_amount: Math.round((prevInterestPaidAmount + addedInterest) * 100) / 100,
          last_fine_paid_date: todayStr,
          status: prevPaidAmount > 0 ? ('PARCIAL' as const) : ('EM_ABERTO' as const),
        };
      }

      // Pagamento com Quitação (Total / Acordo / Negociado) — acumula sobre paid_amount anterior sem destruir histórico!
      if (shouldSettleInstallment) {
        const addedPrincipal = principalPaidNow > 0
          ? principalPaidNow
          : Math.max(0, Math.round((paymentData.amountPaid - finePaidNow - interestPaidNow) * 100) / 100);
        const accumulatedPaid = Math.round((prevPaidAmount + addedPrincipal) * 100) / 100;
        return {
          ...inst,
          paid_amount: accumulatedPaid,
          fine_paid_amount: Math.round((prevFinePaidAmount + finePaidNow) * 100) / 100,
          fine_paid_days: prevFinePaidDays + computedFineDaysDelta,
          interest_paid_amount: Math.round((prevInterestPaidAmount + interestPaidNow) * 100) / 100,
          last_fine_paid_date: finePaidNow > 0 ? todayStr : inst.last_fine_paid_date,
          status: 'PAGA' as const,
          paid_at: new Date().toISOString(),
        };
      }

      // Pagamento Parcial
      const currentAccumPaid = Math.round((prevPaidAmount + principalPaidNow) * 100) / 100;
      const isFullyPaid = currentAccumPaid >= inst.amount;

      return {
        ...inst,
        paid_amount: currentAccumPaid,
        fine_paid_amount: Math.round((prevFinePaidAmount + finePaidNow) * 100) / 100,
        fine_paid_days: prevFinePaidDays + computedFineDaysDelta,
        interest_paid_amount: Math.round((prevInterestPaidAmount + interestPaidNow) * 100) / 100,
        last_fine_paid_date: finePaidNow > 0 ? todayStr : inst.last_fine_paid_date,
        status: isFullyPaid ? ('PAGA' as const) : ('PARCIAL' as const),
        paid_at: isFullyPaid ? new Date().toISOString() : inst.paid_at,
      };
    });

    // Verificar se todas as parcelas ativas (não canceladas) foram quitadas
    const activeInstallments = (updatedInstallments || []).filter((i) => i.status !== 'CANCELADA');
    const allPaid = activeInstallments.length > 0 && activeInstallments.every((i) => i.status === 'PAGA');

    const updatedLoan: Loan = {
      ...targetLoan,
      status: allPaid ? ('QUITADO' as const) : targetLoan.status,
      installments: updatedInstallments,
    };

    const paymentId = generateCollisionSafeId('pay');
    const deterministicCashTxId = `tx_${paymentId}`;

    // Lançar no caixa automaticamente com o valor real recebido (ID determinístico alinhado com a RPC)
    const cashTx: CashTransaction = {
      id: deterministicCashTxId,
      type: 'ENTRADA',
      amount: paymentData.amountPaid,
      category: 'PAGAMENTO_PARCELA',
      description: `${paymentLabel} - Contrato #${targetLoan.contract_number} (${targetLoan.client_name})`,
      operator_email: userEmail || 'caixa@alfajuros.com.br',
      date: new Date().toISOString(),
      origin: 'EMPRESTIMO',
      loan_id: targetLoan.id,
      client_name: targetLoan.client_name,
    };

    // Chave determinística de idempotência (evita duplo clique e duplicidade no banco)
    const idempotencyKey = `idemp_${targetLoan.id}_${paymentData.installmentId}_${paymentData.amountPaid}_${Math.floor(Date.now() / 15000)}`;

    // Criar Registro do Recibo e Persistir na Tabela de Pagamentos
    const record: PaymentRecord & { mark_as_paid?: boolean; next_due_date?: string | null } = {
      id: paymentId,
      receipt_number: receiptNum,
      contract_number: targetLoan.contract_number,
      loan_id: targetLoan.id,
      installment_id: paymentData.installmentId,
      installment_number: targetLoan.installments?.find((i) => i.id === paymentData.installmentId)?.number || 1,
      client_name: targetLoan.client_name,
      client_cpf: targetLoan.client_cpf,
      client_phone: targetLoan.client_phone,
      amount: paymentData.amountPaid,
      amount_paid: paymentData.amountPaid,
      principal_paid:
        paymentData.paymentType === 'APENAS_MULTA'
          ? 0
          : paymentData.paymentType === 'APENAS_JUROS' || paymentData.paymentType === 'MULTA_E_JUROS'
            ? 0
            : principalPaidNow,
      fine_paid:
        paymentData.paymentType === 'APENAS_MULTA'
          ? paymentData.amountPaid
          : finePaidNow,
      interest_paid:
        paymentData.paymentType === 'APENAS_JUROS' || paymentData.paymentType === 'MULTA_E_JUROS'
          ? (interestPaidNow > 0 ? interestPaidNow : Math.max(0, paymentData.amountPaid - finePaidNow))
          : interestPaidNow,
      fine_days_cleared: computedFineDaysDelta,
      payment_type: paymentData.paymentType,
      mark_as_paid: shouldSettleInstallment,
      next_due_date: computedNextDueDate,
      payment_method: paymentData.paymentMethod,
      payment_date: new Date().toISOString(),
      operator_email: userEmail || 'caixa@alfajuros.com.br',
      notes: paymentData.notes ? `${paymentLabel} • ${paymentData.notes}` : paymentLabel,
    };

    // 1. Tenta persistência atômica via RPC register_loan_payment (ou upsert seguro de pagamentos)
    const payRes = await syncPaymentToCloud(record, idempotencyKey, targetUid || undefined);

    if (!payRes.success) {
      console.error('[SUPABASE-SYNC] Falha ao registrar pagamento no Supabase:', payRes.error);
      alert(`Erro na gravação: Não foi possível registrar o pagamento no Supabase (${payRes.error || 'Erro de conexão'}). A operação foi cancelada e nenhum dado foi alterado.`);
      return;
    }

    // Se for replay idempotente (ex: duplo clique dentro da janela de 15s), evita duplicar estado local e caixa
    if (payRes.idempotent) {
      return;
    }

    // 2. Quando a RPC atômica executou com sucesso, parcela, empréstimo e caixa já foram gravados atomicamente no banco.
    // Só executa sincronização complementar se o banco utilizou fallback sem RPC:
    if (!payRes.handledAtomicallyByRpc) {
      const targetInst = updatedInstallments?.find((i) => i.id === paymentData.installmentId);
      if (targetInst) {
        const instRes = await syncSingleInstallmentToCloud(targetInst, targetUid || undefined);
        if (!instRes.success) {
          console.warn('[SUPABASE-SYNC] Aviso ao sincronizar parcela após pagamento:', instRes.error);
        }
      }
      if (allPaid && targetLoan.status !== 'QUITADO') {
        await syncLoanToCloud(updatedLoan, targetUid || undefined);
      }
      const cashRes = await syncCashTransactionToCloud(cashTx, targetUid || undefined);
      if (!cashRes.success) {
        console.warn('[SUPABASE-SYNC] Aviso ao confirmar lançamento no caixa:', cashRes.error);
      }
    } else if (payRes.cashTransactionId) {
      cashTx.id = payRes.cashTransactionId;
    }

    setLoans((prevLoans) => {
      const nextList = prevLoans.map((l) => (l.id === paymentData.loanId ? updatedLoan : l));
      persistTenantArray('loans', nextList, targetUid);
      return nextList;
    });

    setCashTransactions((prev) => {
      const filtered = prev.filter((t) => t.id !== cashTx.id);
      const nextCash = [cashTx, ...filtered];
      persistTenantArray('cash', nextCash, targetUid);
      return nextCash;
    });
    setLastPaymentRecord({ ...record, payment_date: new Date().toLocaleString('pt-BR') });
    setIsReceiptModalOpen(true);

    addAuditLog(
      'PAGAMENTO_RECEBIDO',
      `${paymentLabel}: Recebido R$ ${paymentData.amountPaid.toFixed(2)} (${paymentData.paymentMethod || 'PIX'}) do contrato #${targetLoan.contract_number} (${targetLoan.client_name}). Recibo ${receiptNum}.`,
      'PAGAMENTOS',
      targetLoan.id,
      targetLoan.client_name
    );
  };

  // Isentar Multa Pendente de Atraso de Parcela (preserva integralmente valores e multas já pagos anteriormente)
  const handleWaiveFine = async (loanId: string, installmentId: string) => {
    const targetLoan = loans.find((l) => l.id === loanId);
    if (!targetLoan) return;

    const currentInst = targetLoan.installments?.find((i) => i.id === installmentId);
    if (!currentInst) return;

    const calc = calculateInstallmentOverdue(currentInst, overdueSettings, undefined, targetLoan);
    if (calc.daysOverdue <= 0 && calc.dailyFineTotal <= 0) {
      alert('Esta parcela não possui multa pendente em aberto para isenção. Valores já pagos no histórico permanecem preservados.');
      return;
    }

    const targetUid = userId || (await getAuthUserId());
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const nowIso = now.toISOString();

    const updatedInst: Installment = {
      ...currentInst,
      // Preserva rigorosamente paid_amount, fine_paid_amount, fine_paid_days e interest_paid_amount
      paid_amount: safeNumber(currentInst.paid_amount, 0),
      fine_paid_amount: safeNumber(currentInst.fine_paid_amount, 0),
      fine_paid_days: safeNumber(currentInst.fine_paid_days, 0),
      interest_paid_amount: safeNumber(currentInst.interest_paid_amount, 0),
      // Registra explicitamente os dias e valor de multa isentados (não contam como entrada nem como lucro)
      fine_waived_days: safeNumber(currentInst.fine_waived_days, 0) + calc.daysOverdue,
      fine_waived_amount: safeNumber(currentInst.fine_waived_amount, 0) + calc.dailyFineTotal,
      fine_waived_at: nowIso,
      last_fine_paid_date: todayStr,
    };

    const updatedInstallments = targetLoan.installments?.map((inst) =>
      inst.id === installmentId ? updatedInst : inst
    );
    const updatedLoan = { ...targetLoan, installments: updatedInstallments };

    if (checkIsSupabaseConfigured()) {
      const singleRes = await syncSingleInstallmentToCloud(updatedInst, targetUid || undefined);
      if (!singleRes.success) {
        const loanFallbackRes = await syncLoanToCloud(updatedLoan, targetUid || undefined);
        if (!loanFallbackRes.success) {
          alert(`Aviso: Não foi possível salvar a isenção de multa no Supabase (${singleRes.error || loanFallbackRes.error || 'Erro de conexão'}).`);
          return;
        }
      }
    }

    setLoans((prevLoans) => {
      const nextList = prevLoans.map((l) => (l.id === loanId ? updatedLoan : l));
      persistTenantArray('loans', nextList, targetUid);
      return nextList;
    });

    addAuditLog(
      'MULTA_ISENTADA',
      `Multa pendente isentada (${calc.daysOverdue}d / R$ ${calc.dailyFineTotal.toFixed(2)}) na parcela #${currentInst.number} do contrato #${targetLoan.contract_number || loanId} (${targetLoan.client_name || 'Cliente'}). Histórico pago preservado.`,
      'PAGAMENTOS',
      loanId,
      targetLoan.client_name
    );
  };

  const handleConfirmPasswordRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordRecoveryError(null);
    setPasswordRecoverySuccess(null);

    if (!newPasswordInput || newPasswordInput.length < 6) {
      setPasswordRecoveryError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordRecoveryError('A confirmação de senha não confere.');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPasswordInput });
      if (error) {
        setPasswordRecoveryError(error.message || 'Não foi possível redefinir a senha.');
        return;
      }
      setPasswordRecoverySuccess('Senha redefinida com sucesso!');
      addAuditLog('SENHA_REDEFINIDA', 'Usuário redefiniu sua senha de acesso com sucesso.', 'SISTEMA');
      setTimeout(() => {
        setIsPasswordRecoveryOpen(false);
        setNewPasswordInput('');
        setConfirmPasswordInput('');
        setPasswordRecoverySuccess(null);
      }, 1500);
    } catch (err: any) {
      setPasswordRecoveryError(err?.message || 'Erro inesperado ao atualizar senha.');
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-100">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-cyan-500/30 border-t-cyan-400 rounded-full animate-spin" />
          <p className="text-xs text-slate-400 tracking-wide font-bold">AlfaJuros • Carregando sistema...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-cyan-500/30 selection:text-cyan-200 flex flex-col justify-between">
      {view === 'authenticated' ? (
        <SubscriptionGuard
          isLoading={isSubscriptionLoading}
          userEmail={userEmail}
          userName={userName}
          userId={userId}
          subscription={userSubscription}
          accessValidation={accessValidation}
          onRefreshSubscription={refreshSubscription}
          onSignOut={handleSignOut}
        >
          <div className="flex-1 flex flex-col">
            {/* Header & Navbar FORTECRED */}
            <FortecredNavbar
              userEmail={userEmail}
              userName={userName}
              role={role}
              activeTab={activeTab}
              selectedAvatarId={selectedAvatarId}
              unreadNotificationsCount={notifications.filter((n) => !n.is_read).length}
              accessValidation={accessValidation}
              subscription={userSubscription}
              onOpenAvatarModal={() => setIsAvatarModalOpen(true)}
              onOpenNotificationCenter={() => setIsNotificationCenterOpen(true)}
              onOpenMySubscription={() => setIsMySubscriptionOpen(true)}
              setActiveTab={(tab) => {
                setActiveTab(tab);
                setSelectedClientForDetails(null);
              }}
              onSignOut={handleSignOut}
              onLoadDemoData={handleLoadDemoData}
              onNewLoan={() => setIsNewLoanModalOpen(true)}
              onNewClient={() => {
                setClientToEdit(null);
                setIsNewClientModalOpen(true);
              }}
              onNewBriqueSale={() => {
                setActiveTab('brique');
                setSelectedClientForDetails(null);
                setOpenBriqueSaleFromNav(true);
              }}
            />

          {/* Conteúdo Principal da Aba Selecionada */}
          <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24 md:pb-8">
            {isBusinessDataLoading ? (
              <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-slate-400">
                <div className="w-8 h-8 border-2 border-cyan-500/30 border-t-cyan-400 rounded-full animate-spin" />
                <p className="text-xs font-bold tracking-wide text-slate-400">
                  Sincronizando ambiente isolado da sua conta...
                </p>
              </div>
            ) : selectedClientForDetails ? (
              <FortecredClientDetails
                client={selectedClientForDetails}
                loans={loans}
                cashTransactions={cashTransactions}
                auditLogs={auditLogs}
                settings={overdueSettings}
                companySettings={companySettings}
                role={role}
                initialTab={clientDetailsInitialTab}
                onBack={() => setSelectedClientForDetails(null)}
                onEditClient={(c) => {
                  setClientToEdit(c);
                  setIsNewClientModalOpen(true);
                }}
                onToggleClientStatus={handleToggleClientStatus}
                onNewLoanForClient={(clientId) => {
                  setPreSelectedClientId(clientId);
                  setIsNewLoanModalOpen(true);
                }}
                onOpenPaymentModal={(inst, loan) => setSelectedPaymentInstLoan({ inst, loan })}
                onOpenWhatsAppModal={handleOpenWhatsAppModal}
                onSaveObservations={handleSaveClientObservations}
                onSelectLoan={(loan) => setSelectedContractLoan(loan)}
                onOpenAgreementModal={(loan) => setAgreementModalLoan(loan)}
                onDeleteLoan={handleDeleteLoan}
              />
            ) : (
              <>
                {activeTab === 'dashboard' && (
                    <FortecredDashboard
                      clients={clients}
                      loans={loans}
                      cashTransactions={cashTransactions}
                      settings={overdueSettings}
                      companySettings={companySettings}
                      briqueProducts={briqueProducts}
                      briqueSales={briqueSales}
                      userEmail={userEmail}
                      userName={userName}
                      selectedAvatarId={selectedAvatarId}
                      onOpenAvatarModal={() => setIsAvatarModalOpen(true)}
                      onNavigateToTab={(tab) => setActiveTab(tab)}
                      onNewLoan={() => setIsNewLoanModalOpen(true)}
                      onNewClient={() => setIsNewClientModalOpen(true)}
                      onOpenPaymentModal={(inst, loan) => setSelectedPaymentInstLoan({ inst, loan })}
                      onPayBriqueInstallment={handlePayBriqueInstallment}
                      onOpenWhatsAppModal={handleOpenWhatsAppModal}
                      onWaiveFine={handleWaiveFine}
                    />
                  )}

                  {activeTab === 'clients' && (
                    <FortecredClientsView
                      clients={clients}
                      loans={loans}
                      settings={overdueSettings}
                      companySettings={companySettings}
                      role={role}
                      onOpenNewClientModal={() => {
                        setClientToEdit(null);
                        setIsNewClientModalOpen(true);
                      }}
                      onSelectClient={(client) => {
                        setSelectedClientForDetails(client);
                        setClientDetailsInitialTab('visao_geral');
                      }}
                      onEditClient={(client) => {
                        setClientToEdit(client);
                        setIsNewClientModalOpen(true);
                      }}
                      onDeleteClient={handleDeleteClient}
                      onToggleClientStatus={handleToggleClientStatus}
                      onNewLoanForClient={(clientId) => {
                        setPreSelectedClientId(clientId);
                        setIsNewLoanModalOpen(true);
                      }}
                      onOpenPaymentModal={(inst, loan) => setSelectedPaymentInstLoan({ inst, loan })}
                      onOpenWhatsAppModal={handleOpenWhatsAppModal}
                      onSelectClientWithTab={(client, targetTab) => {
                        setSelectedClientForDetails(client);
                        setClientDetailsInitialTab(targetTab);
                      }}
                    />
                  )}

                  {activeTab === 'loans' && (
                    <FortecredLoansView
                      loans={loans}
                      role={role}
                      settings={overdueSettings}
                      companySettings={companySettings}
                      operatorEmail={userEmail}
                      onOpenNewLoanModal={() => setIsNewLoanModalOpen(true)}
                      onOpenContractModal={(loan) => setSelectedContractLoan(loan)}
                      onOpenOverdueBreakdown={(inst, loan) => setSelectedBreakdownInstLoan({ inst, loan })}
                      onOpenPaymentModal={(inst, loan) => setSelectedPaymentInstLoan({ inst, loan })}
                      onApproveLoan={handleApproveLoan}
                      onRejectLoan={handleRejectLoan}
                      onDeleteLoan={handleDeleteLoan}
                      onQuitLoan={handleQuitLoan}
                      onLossLoan={handleLossLoan}
                      onReactivateLoan={handleReactivateLoan}
                      onUpdateLoan={handleUpdateLoan}
                      onRenegotiateLoan={handleRenegotiateLoan}
                      onConfirmAgreement={handleConfirmAgreement}
                      onOpenWhatsAppModal={handleOpenWhatsAppModal}
                    />
                  )}

                  {activeTab === 'agreements' && (
                    <FortecredAgreementsView
                      loans={loans}
                      clients={clients}
                      settings={overdueSettings}
                      companySettings={companySettings}
                      operatorEmail={userEmail}
                      onOpenContractModal={(loan) => setSelectedContractLoan(loan)}
                      onOpenOverdueBreakdown={(inst, loan) => setSelectedBreakdownInstLoan({ inst, loan })}
                      onOpenPaymentModal={(inst, loan) => setSelectedPaymentInstLoan({ inst, loan })}
                      onConfirmAgreement={handleConfirmAgreement}
                      onOpenWhatsAppModal={handleOpenWhatsAppModal}
                    />
                  )}

                  {activeTab === 'credit_analysis' && (
                    <FortecredCreditAnalysis
                      clients={clients}
                      onOpenNewLoanWithSuggestedLimit={(client, suggestedLimit) => {
                        setPreSelectedClientId(client.id);
                        setIsNewLoanModalOpen(true);
                      }}
                    />
                  )}

                  {activeTab === 'simulator' && (
                    <FortecredLoanSimulator
                      userEmail={userEmail}
                      onNewLoanFromSimulation={(amount, rate, months) => {
                        setIsNewLoanModalOpen(true);
                      }}
                    />
                  )}

                  {activeTab === 'collections' && (
                    <FortecredCollectionsView
                      loans={loans}
                      settings={overdueSettings}
                      company={companySettings}
                      collectionLogs={collectionLogs}
                      userEmail={userEmail}
                      onAddCollectionLog={handleAddCollectionLog}
                      onOpenOverdueBreakdown={(inst, loan) => setSelectedBreakdownInstLoan({ inst, loan })}
                      onOpenPaymentModal={(inst, loan) => setSelectedPaymentInstLoan({ inst, loan })}
                      onOpenWhatsAppModal={handleOpenWhatsAppModal}
                      onSaveCompanySettings={handleSaveCompanySettings}
                      onNavigateToAutomation={() => setActiveTab('automation')}
                    />
                  )}

                  {activeTab === 'automation' && (
                    <FortecredAutomationView
                      loans={loans}
                      settings={overdueSettings}
                      company={companySettings}
                      collectionLogs={collectionLogs}
                      userId={userId}
                      userEmail={userEmail}
                      onAddCollectionLog={handleAddCollectionLog}
                      onOpenOverdueBreakdown={(inst, loan) => setSelectedBreakdownInstLoan({ inst, loan })}
                      onOpenPaymentModal={(inst, loan) => setSelectedPaymentInstLoan({ inst, loan })}
                      onOpenWhatsAppModal={handleOpenWhatsAppModal}
                      onSaveCompanySettings={handleSaveCompanySettings}
                      onNavigateToCollections={() => setActiveTab('collections')}
                    />
                  )}

                  {activeTab === 'cash' && (
                    <FortecredCashView
                      cashTransactions={cashTransactions}
                      onAddTransaction={async (tx) => {
                        const targetUid = userId || (await getAuthUserId());
                        const newTx: CashTransaction = {
                          ...tx,
                          id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                          operator_email: tx.operator_email || userEmail || 'operador@alfajuros.com.br',
                          date: new Date().toISOString(),
                        };
                        const res = await syncCashTransactionToCloud(newTx, targetUid || undefined);
                        if (!res.success) {
                          console.error('[SUPABASE-SYNC] Erro ao sincronizar lançamento no caixa:', res.error);
                          alert(`Erro ao salvar lançamento no caixa: ${res.error || 'Falha de conexão com o banco'}`);
                          return;
                        }
                        setCashTransactions((prev) => {
                          const nextList = [newTx, ...prev];
                          persistTenantArray('cash', nextList, targetUid);
                          return nextList;
                        });
                        addAuditLog(
                          'LANCAMENTO_CAIXA',
                          `Lançamento manual no caixa (${tx.type === 'ENTRADA' ? 'Entrada' : 'Saída'}): R$ ${Number(tx.amount).toFixed(2)} - ${tx.description} (Categoria: ${tx.category})`,
                          'CAIXA',
                          newTx.id,
                          tx.description
                        );
                      }}
                    />
                  )}

                  {activeTab === 'brique' && (
                    <FortecredBriqueView
                      products={briqueProducts}
                      sales={briqueSales}
                      clients={clients}
                      userEmail={userEmail}
                      companySettings={companySettings}
                      onSaveProduct={handleSaveBriqueProduct}
                      onDeleteProduct={handleDeleteBriqueProduct}
                      onSaveSale={handleSaveBriqueSale}
                      onCancelSale={handleCancelBriqueSale}
                      onPayBriqueInstallment={handlePayBriqueInstallment}
                      onUpdateSale={handleUpdateBriqueSale}
                      initialOpenNewSale={openBriqueSaleFromNav}
                      onResetInitialOpenNewSale={() => setOpenBriqueSaleFromNav(false)}
                    />
                  )}

                  {activeTab === 'reports' && (
                    <FortecredReportsView
                      clients={clients}
                      loans={loans}
                      cashTransactions={cashTransactions}
                    />
                  )}

                  {activeTab === 'audit' && (
                    <FortecredAuditView
                      auditLogs={auditLogs}
                      role={role}
                      userEmail={userEmail}
                      onRefreshData={() => {
                        syncUserProfile();
                      }}
                    />
                  )}

                  {activeTab === 'backup' && (
                    <FortecredBackupView
                      role={role}
                      userEmail={userEmail}
                      clients={clients}
                      loans={loans}
                      cashTransactions={cashTransactions}
                      collectionLogs={collectionLogs}
                      auditLogs={auditLogs}
                      briqueProducts={briqueProducts}
                      briqueSales={briqueSales}
                      companySettings={companySettings}
                      overdueSettings={overdueSettings}
                      onRestoreStateUpdate={handleRestoreStateUpdate}
                      onRefreshData={() => {
                        syncUserProfile();
                      }}
                    />
                  )}

                  {activeTab === 'settings' && (
                    <FortecredSettingsView
                      settings={overdueSettings}
                      company={companySettings}
                      auditLogs={auditLogs}
                      userId={userId}
                      userEmail={userEmail}
                      role={role}
                      onSaveSettings={async (newSet) => {
                        const targetUid = activeTenantIdRef.current || userId || (await getAuthUserId());
                        const syncRes = await syncSettingsToCloud(companySettings, newSet, targetUid || undefined);
                        if (!syncRes.success) {
                          alert(`Aviso: Não foi possível salvar as taxas no Supabase (${syncRes.error || 'Erro de conexão'}).`);
                          return;
                        }
                        setOverdueSettings(newSet);
                        if (isValidTenantUserId(targetUid)) {
                          writeTenantObjectCache('overdue_settings', targetUid, newSet);
                        }
                        addAuditLog(
                          'CONFIG_JUROS_ATUALIZADA',
                          `Taxas e juros de atraso atualizados: Multa R$ ${newSet.daily_fine || 10}/dia, Juros ${newSet.monthly_interest || 35}% ao mês.`,
                          'SISTEMA'
                        );
                      }}
                      onSaveCompany={async (newComp) => {
                        const targetUid = activeTenantIdRef.current || userId || (await getAuthUserId());
                        const syncRes = await syncSettingsToCloud(newComp, overdueSettings, targetUid || undefined);
                        if (!syncRes.success) {
                          alert(`Aviso: Não foi possível salvar os dados da empresa no Supabase (${syncRes.error || 'Erro de conexão'}).`);
                          return;
                        }
                        setCompanySettings(newComp);
                        if (isValidTenantUserId(targetUid)) {
                          writeTenantObjectCache('company_settings', targetUid, newComp);
                        }
                        addAuditLog(
                          'CONFIG_EMPRESA_ATUALIZADA',
                          `Dados da empresa ${newComp.company_name || ''} foram atualizados.`,
                          'SISTEMA'
                        );
                      }}
                      onResetData={handleResetAllData}
                    />
                  )}

                  {activeTab === 'user_profile' && (
                    <FortecredUserProfileView
                      userEmail={userEmail}
                      userName={userName}
                      onUpdateUserName={handleUpdateUserName}
                      role={role}
                      auditLogs={auditLogs}
                      selectedAvatarId={selectedAvatarId}
                      onOpenAvatarModal={() => setIsAvatarModalOpen(true)}
                      onSignOut={handleSignOut}
                    />
                  )}
                </>
              )}
            </main>
          </div>
        </SubscriptionGuard>
      ) : view === 'register' ? (
        <div className="flex-1 flex items-center justify-center p-4">
          <Register
            onSwitchToLogin={() => setView('login')}
            onRegisterSuccess={handleRegisterSuccess}
            onOpenConfig={() => setIsConfigOpen(true)}
          />
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center p-4">
          <Login
            onSwitchToRegister={() => setView('register')}
            onLoginSuccess={handleLoginSuccess}
            onOpenConfig={() => setIsConfigOpen(true)}
          />
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950/80 py-4 px-4 text-center text-xs text-slate-500 font-mono">
        <p>AlfaJuros v2.0 • Sistema Profissional de Gestão de Empréstimos & Crédito • Todos os direitos reservados.</p>
      </footer>

      {/* Modais Globais do Sistema */}
      <FortecredClientModal
        isOpen={isNewClientModalOpen}
        onClose={() => {
          setIsNewClientModalOpen(false);
          setClientToEdit(null);
        }}
        onSaveClient={handleSaveClient}
        clientToEdit={clientToEdit}
        existingClients={clients}
      />

      <FortecredNewLoanModal
        isOpen={isNewLoanModalOpen}
        onClose={() => {
          setIsNewLoanModalOpen(false);
          setPreSelectedClientId(undefined);
        }}
        clients={clients}
        onSaveLoan={handleSaveLoan}
        preSelectedClientId={preSelectedClientId}
        settings={overdueSettings}
      />

      <FortecredContractModal
        isOpen={!!selectedContractLoan}
        onClose={() => setSelectedContractLoan(null)}
        loan={selectedContractLoan}
        company={companySettings}
      />

      {agreementModalLoan && (
        <FortecredLoanAgreementModal
          loan={agreementModalLoan}
          settings={overdueSettings}
          companySettings={companySettings}
          operatorEmail={userEmail}
          onClose={() => setAgreementModalLoan(null)}
          onConfirmAgreement={(data) => {
            handleConfirmAgreement(data);
            setAgreementModalLoan(null);
          }}
          onOpenWhatsAppModal={handleOpenWhatsAppModal}
        />
      )}

      <FortecredOverdueBreakdownModal
        isOpen={!!selectedBreakdownInstLoan}
        onClose={() => setSelectedBreakdownInstLoan(null)}
        installment={selectedBreakdownInstLoan?.inst || null}
        loan={selectedBreakdownInstLoan?.loan || null}
        settings={overdueSettings}
      />

      <FortecredPaymentModal
        isOpen={!!selectedPaymentInstLoan}
        onClose={() => setSelectedPaymentInstLoan(null)}
        installment={selectedPaymentInstLoan?.inst || null}
        loan={selectedPaymentInstLoan?.loan || null}
        settings={overdueSettings}
        onRegisterPayment={handleRegisterPayment}
      />

      <FortecredReceiptModal
        isOpen={isReceiptModalOpen}
        onClose={() => setIsReceiptModalOpen(false)}
        payment={lastPaymentRecord}
        company={companySettings}
      />

      <FortecredWhatsAppModal
        isOpen={whatsappModalData.isOpen}
        onClose={() => setWhatsappModalData((prev) => ({ ...prev, isOpen: false }))}
        company={companySettings}
        clientName={whatsappModalData.clientName}
        clientPhone={whatsappModalData.clientPhone}
        contractNumber={whatsappModalData.contractNumber}
        installmentNumber={whatsappModalData.installmentNumber}
        dueDate={whatsappModalData.dueDate}
        installmentAmount={whatsappModalData.installmentAmount}
        totalDue={whatsappModalData.totalDue}
        daysOverdue={whatsappModalData.daysOverdue}
        dailyFine={whatsappModalData.dailyFine}
        monthlyInterest={whatsappModalData.monthlyInterest}
        amountPaid={whatsappModalData.amountPaid}
        paymentDate={whatsappModalData.paymentDate}
        initialTemplateType={whatsappModalData.initialTemplateType}
        onAddCollectionLog={handleAddCollectionLog}
      />

      <FortecredAvatarSelectorModal
        isOpen={isAvatarModalOpen}
        onClose={() => setIsAvatarModalOpen(false)}
        selectedAvatarId={selectedAvatarId}
        onSelectAvatar={handleSelectAvatar}
      />

      <FortecredNotificationCenterModal
        isOpen={isNotificationCenterOpen}
        notifications={notifications}
        onClose={() => setIsNotificationCenterOpen(false)}
        onMarkAsRead={handleMarkNotificationAsRead}
        onMarkAllAsRead={handleMarkAllNotificationsAsRead}
        onClearOld={handleClearOldNotifications}
        onNavigateToEntity={handleNavigateFromNotification}
      />

      <SupabaseConfigModal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
      />

      <MySubscriptionModal
        isOpen={isMySubscriptionOpen}
        onClose={() => setIsMySubscriptionOpen(false)}
        subscription={userSubscription}
        accessValidation={accessValidation}
        userEmail={userEmail}
        userId={userId}
        userName={userName}
        onRefreshSubscription={() => refreshSubscription()}
        onOpenPaywall={() => {
          setIsMySubscriptionOpen(false);
          setIsPaywallOpenDirectly(true);
        }}
      />

      {isPaywallOpenDirectly && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950 flex flex-col">
          <div className="w-full max-w-5xl mx-auto p-4 flex justify-end">
            <button
              onClick={() => setIsPaywallOpenDirectly(false)}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              ← Voltar ao Sistema
            </button>
          </div>
          <div className="flex-1 flex flex-col">
            <SubscriptionPaywallView
              userEmail={userEmail}
              userName={userName}
              currentSubscription={userSubscription}
              accessValidation={accessValidation}
              onRefreshSubscription={async () => {
                await refreshSubscription();
                setIsPaywallOpenDirectly(false);
              }}
              onLogout={handleSignOut}
            />
          </div>
        </div>
      )}

      {isPasswordRecoveryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm">
          <div className="bg-slate-900 border border-cyan-500/30 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div>
              <h3 className="text-lg font-extrabold text-white">Redefinir Senha de Acesso</h3>
              <p className="text-xs text-slate-400 mt-1">
                Digite sua nova senha abaixo para concluir a recuperação da sua conta AlfaJuros.
              </p>
            </div>

            {passwordRecoveryError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 font-semibold">
                {passwordRecoveryError}
              </div>
            )}
            {passwordRecoverySuccess && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 font-semibold">
                {passwordRecoverySuccess}
              </div>
            )}

            <form onSubmit={handleConfirmPasswordRecovery} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Nova Senha</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Mínimo de 6 caracteres"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Confirmar Nova Senha</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsPasswordRecoveryOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingPassword}
                  className="flex-1 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50"
                >
                  {isUpdatingPassword ? 'Salvando...' : 'Salvar Nova Senha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Cloud Sync Toast Notification */}
      {syncToastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl bg-slate-900/95 border border-cyan-500/40 text-white text-xs font-bold shadow-2xl shadow-cyan-950/60 backdrop-blur-md animate-in fade-in slide-in-from-bottom-3 duration-200">
          {syncToastMessage.includes('Erro') || syncToastMessage.includes('Aviso') ? (
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          ) : syncToastMessage.includes('concluída') ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <Database className="w-4 h-4 text-cyan-400 animate-spin shrink-0" />
          )}
          <span>{syncToastMessage}</span>
        </div>
      )}
    </div>
  );
};

export default App;
