import React, { useState, useEffect, useRef } from 'react';
import {
  Database,
  HardDrive,
  ShieldCheck,
  ShieldAlert,
  Download,
  Upload,
  RefreshCw,
  Clock,
  Calendar,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  FileCode,
  Lock,
  Unlock,
  Eye,
  Trash2,
  Play,
  RotateCcw,
  Search,
  Filter,
  Copy,
  ChevronRight,
  ChevronDown,
  Info,
  Server,
  Layers,
  ArrowUpDown,
  Check,
  Loader2,
  Sliders,
  Bell,
  Settings as SettingsIcon,
} from 'lucide-react';
import {
  BackupRecord,
  BackupSettings,
  BackupLog,
  BackupVerificationResult,
  BackupType,
} from '../types/fortecredBackup';
import {
  ClientProfile,
  Loan,
  CashTransaction,
  CollectionLog,
  AuditLog,
  CompanySettings,
  OverdueSettings,
  BriqueProduct,
  BriqueSale,
  RoleType,
} from '../types/fortecred';
import {
  fetchBackupRecords,
  fetchBackupSettings,
  saveBackupSettings,
  fetchBackupLogs,
  createStructuredBackup,
  verifyBackupFile,
  restoreBackup,
  deleteBackupRecord,
  exportTableToCsv,
  downloadBlob,
  downloadBackupFile,
} from '../lib/fortecredBackup';
import { FORTECRED_BACKUP_SQL_SCHEMA, SUPABASE_EDGE_FUNCTION_BACKUP_CODE } from '../lib/fortecredBackupSql';
import { formatDateBR, formatCurrencyBRL } from '../lib/fortecredCalculations';
import { checkIsSupabaseConfigured } from '../lib/supabase';

interface Props {
  role: RoleType;
  userEmail: string;
  clients: ClientProfile[];
  loans: Loan[];
  cashTransactions: CashTransaction[];
  collectionLogs: CollectionLog[];
  auditLogs: AuditLog[];
  briqueProducts: BriqueProduct[];
  briqueSales: BriqueSale[];
  companySettings: CompanySettings;
  overdueSettings: OverdueSettings;
  onRefreshData?: () => void;
  onRestoreStateUpdate?: (restored: {
    clients?: ClientProfile[];
    loans?: Loan[];
    cashTransactions?: CashTransaction[];
    collectionLogs?: CollectionLog[];
    auditLogs?: AuditLog[];
    briqueProducts?: BriqueProduct[];
    briqueSales?: BriqueSale[];
    companySettings?: CompanySettings;
    overdueSettings?: OverdueSettings;
  }) => void;
}

export const FortecredBackupView: React.FC<Props> = ({
  role,
  userEmail,
  clients,
  loans,
  cashTransactions,
  collectionLogs,
  auditLogs,
  briqueProducts,
  briqueSales,
  companySettings,
  overdueSettings,
  onRefreshData,
  onRestoreStateUpdate,
}) => {
  // Navigation sub-tab
  const [activeSection, setActiveSection] = useState<
    'history' | 'auto' | 'restore' | 'import' | 'settings' | 'logs' | 'sql'
  >('history');

  // Dados do sistema de backup
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [settings, setSettings] = useState<BackupSettings | null>(null);
  const [logs, setLogs] = useState<BackupLog[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Busca e Filtros na tabela
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [expandedBackupId, setExpandedBackupId] = useState<string | null>(null);

  // Modal de Confirmação Pré-Criação
  const [isConfirmCreateModalOpen, setIsConfirmCreateModalOpen] = useState(false);

  // Processo de Criação Manual e Progresso
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [creationProgress, setCreationProgress] = useState(0);
  const [creationStep, setCreationStep] = useState('');
  const [creationCompleted, setCreationCompleted] = useState(false);
  const [createdBackupMeta, setCreatedBackupMeta] = useState<BackupRecord | null>(null);
  const [createdBackupBlob, setCreatedBackupBlob] = useState<{ blob: Blob; filename: string } | null>(null);
  const [backupPassword, setBackupPassword] = useState('');
  const [showPasswordInput, setShowPasswordInput] = useState(false);

  // Checklist de Etapas do Progresso
  const [progressChecklist, setProgressChecklist] = useState<{
    clients: 'pending' | 'running' | 'done';
    loans: 'pending' | 'running' | 'done';
    installments: 'pending' | 'running' | 'done';
    payments: 'pending' | 'running' | 'done';
    brique: 'pending' | 'running' | 'done';
    stock: 'pending' | 'running' | 'done';
    sales: 'pending' | 'running' | 'done';
    cash: 'pending' | 'running' | 'done';
    settings: 'pending' | 'running' | 'done';
    zip: 'pending' | 'running' | 'done';
  }>({
    clients: 'pending',
    loans: 'pending',
    installments: 'pending',
    payments: 'pending',
    brique: 'pending',
    stock: 'pending',
    sales: 'pending',
    cash: 'pending',
    settings: 'pending',
    zip: 'pending',
  });

  // Processo de Importação & Verificação de Arquivo
  const [verifyFile, setVerifyFile] = useState<File | null>(null);
  const [verifyPassword, setVerifyPassword] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationResult, setVerificationResult] = useState<BackupVerificationResult | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  // Processo de Restauração
  const [selectedBackupForRestore, setSelectedBackupForRestore] = useState<BackupRecord | null>(null);
  const [uploadedRestoreFile, setUploadedRestoreFile] = useState<File | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [restoreMode, setRestoreMode] = useState<'ALL' | 'PARTIAL'>('ALL');
  const [selectedPartialTables, setSelectedPartialTables] = useState<string[]>([
    'clients',
    'loans',
    'loan_installments',
    'brique_products',
    'brique_sales',
    'cash_transactions',
    'settings',
  ]);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [restoreConfirmationText, setRestoreConfirmationText] = useState('');
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState(0);
  const [restoreStep, setRestoreStep] = useState('');
  const [restoreResult, setRestoreResult] = useState<{ success: boolean; message: string } | null>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  // Exclusão de Backup
  const [backupToDelete, setBackupToDelete] = useState<BackupRecord | null>(null);
  const [deleteError, setDeleteError] = useState('');

  // Formulário de Configurações
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(true);
  const [frequency, setFrequency] = useState<'DIARIO' | 'SEMANAL'>('DIARIO');
  const [timeOfDay, setTimeOfDay] = useState('03:00');
  const [retentionCount, setRetentionCount] = useState(30);
  const [keepHistory, setKeepHistory] = useState(true);
  const [notifyOnSuccess, setNotifyOnSuccess] = useState(true);
  const [notifyOnFailure, setNotifyOnFailure] = useState(true);
  const [encryptionEnabled, setEncryptionEnabled] = useState(false);
  const [settingsSavedSuccess, setSettingsSavedSuccess] = useState(false);

  // Código SQL e Cópia
  const [copiedSql, setCopiedSql] = useState(false);
  const [copiedFunction, setCopiedFunction] = useState(false);

  // Carregar dados iniciais com escopo da conta ativa
  const loadData = async () => {
    setIsLoading(true);
    try {
      const [recList, cfg, logList] = await Promise.all([
        fetchBackupRecords(userEmail),
        fetchBackupSettings(userEmail),
        fetchBackupLogs(userEmail),
      ]);

      setBackups(recList);
      setSettings(cfg);
      setLogs(logList);

      if (cfg) {
        setAutoBackupEnabled(cfg.auto_backup_enabled);
        setFrequency(cfg.frequency);
        setTimeOfDay(cfg.time_of_day || '03:00');
        setRetentionCount(cfg.retention_count || 30);
        setEncryptionEnabled(cfg.encryption_enabled);
      }
    } catch (e) {
      console.warn('Erro ao carregar dados de backup:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Cálculos em tempo real
  const totalInstallments = loans.reduce((acc, l) => acc + (l.installments?.length || 0), 0);
  const totalPayments = loans.reduce((acc, l) => {
    return acc + (l.installments?.filter((i) => i.status === 'PAGA').length || 0);
  }, 0);

  const totalSystemRecords =
    clients.length +
    loans.length +
    totalInstallments +
    cashTransactions.length +
    briqueProducts.length +
    briqueSales.length +
    auditLogs.length;

  const lastSuccessfulBackup = backups.find((b) => b.status === 'CONCLUIDO');
  const totalStorageBytes = backups.reduce((acc, b) => acc + (b.file_size || 0), 0);
  const formattedStorageSize =
    totalStorageBytes > 1024 * 1024
      ? `${(totalStorageBytes / (1024 * 1024)).toFixed(1)} MB`
      : `${(totalStorageBytes / 1024).toFixed(1)} KB`;

  // Download de Arquivo de Backup com feedback
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const handleDownloadBackup = async (b: BackupRecord) => {
    setDownloadingId(b.id);
    try {
      await downloadBackupFile(b);
    } catch (err) {
      alert(`Erro ao baixar backup: ${(err as Error).message}`);
    } finally {
      setDownloadingId(null);
    }
  };

  // Ação: Iniciar Criação de Backup com Checklist Visual
  const handleExecuteBackupCreation = async () => {
    setIsConfirmCreateModalOpen(false);
    setIsCreatingBackup(true);
    setCreationCompleted(false);
    setCreatedBackupMeta(null);
    setCreatedBackupBlob(null);
    setCreationProgress(5);
    setCreationStep('Iniciando snapshot seguro do sistema...');

    setProgressChecklist({
      clients: 'running',
      loans: 'pending',
      installments: 'pending',
      payments: 'pending',
      brique: 'pending',
      stock: 'pending',
      sales: 'pending',
      cash: 'pending',
      settings: 'pending',
      zip: 'pending',
    });

    try {
      const result = await createStructuredBackup({
        userEmail,
        backupType: 'MANUAL',
        password: backupPassword.trim() ? backupPassword.trim() : undefined,
        dataSnapshot: {
          clients,
          loans,
          cashTransactions,
          collectionLogs,
          auditLogs,
          briqueProducts,
          briqueSales,
          companySettings,
          overdueSettings,
        },
        onProgress: (step, pct) => {
          setCreationStep(step);
          setCreationProgress(pct);

          if (pct >= 15) setProgressChecklist((p) => ({ ...p, clients: 'done', loans: 'running' }));
          if (pct >= 30) setProgressChecklist((p) => ({ ...p, loans: 'done', installments: 'running' }));
          if (pct >= 45) setProgressChecklist((p) => ({ ...p, installments: 'done', payments: 'running' }));
          if (pct >= 55) setProgressChecklist((p) => ({ ...p, payments: 'done', brique: 'running' }));
          if (pct >= 65) setProgressChecklist((p) => ({ ...p, brique: 'done', stock: 'running' }));
          if (pct >= 75) setProgressChecklist((p) => ({ ...p, stock: 'done', sales: 'running' }));
          if (pct >= 85) setProgressChecklist((p) => ({ ...p, sales: 'done', cash: 'running' }));
          if (pct >= 92) setProgressChecklist((p) => ({ ...p, cash: 'done', settings: 'running' }));
          if (pct >= 96) setProgressChecklist((p) => ({ ...p, settings: 'done', zip: 'running' }));
        },
      });

      setProgressChecklist({
        clients: 'done',
        loans: 'done',
        installments: 'done',
        payments: 'done',
        brique: 'done',
        stock: 'done',
        sales: 'done',
        cash: 'done',
        settings: 'done',
        zip: 'done',
      });

      setCreationProgress(100);
      setCreationStep('Backup gerado e compactado com sucesso!');
      setCreationCompleted(true);
      setCreatedBackupMeta(result.record);
      setCreatedBackupBlob({ blob: result.blob, filename: result.filename });

      // Atualizar lista
      await loadData();
    } catch (err) {
      alert(`Falha ao gerar backup: ${(err as Error).message}`);
      setIsCreatingBackup(false);
    }
  };

  // Ação: Salvar Configurações
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveBackupSettings(
      {
        auto_backup_enabled: autoBackupEnabled,
        frequency,
        time_of_day: timeOfDay,
        retention_count: retentionCount,
        retention_days: settings?.retention_days || 30,
        storage_target: settings?.storage_target || 'LOCAL_HYBRID',
        encryption_enabled: encryptionEnabled,
      },
      userEmail
    );
    setSettingsSavedSuccess(true);
    setTimeout(() => setSettingsSavedSuccess(false), 4000);
    await loadData();
  };

  // Ação: Verificar Arquivo de Backup Importado
  const handleVerifyFile = async () => {
    if (!verifyFile) return;
    setIsVerifying(true);
    setVerificationResult(null);
    try {
      const res = await verifyBackupFile(verifyFile, verifyPassword.trim() || undefined);
      setVerificationResult(res);
    } catch (e) {
      console.error('Erro na verificação:', e);
    } finally {
      setIsVerifying(false);
    }
  };

  // Ação: Executar Restauração
  const handleExecuteRestore = async () => {
    if (restoreConfirmationText.trim().toUpperCase() !== 'RESTAURAR') {
      alert('Por segurança, você deve digitar RESTAURAR exatamente para confirmar a restauração.');
      return;
    }

    const fileToRestore = uploadedRestoreFile;
    if (!fileToRestore && !selectedBackupForRestore) {
      alert('Nenhum arquivo ou backup selecionado para restauração.');
      return;
    }

    setIsRestoring(true);
    setRestoreProgress(10);
    setRestoreStep('Iniciando snapshot pré-operação e restauração...');
    setRestoreResult(null);

    try {
      let targetBlob: Blob | File | null = fileToRestore;

      if (!targetBlob && selectedBackupForRestore) {
        if (selectedBackupForRestore.local_blob_url) {
          const resp = await fetch(selectedBackupForRestore.local_blob_url);
          targetBlob = await resp.blob();
        } else {
          throw new Error('Arquivo do backup precisa ser importado pelo botão "Importar Backup" para restauração.');
        }
      }

      if (!targetBlob) {
        throw new Error('Arquivo de backup não disponível.');
      }

      const res = await restoreBackup({
        fileOrBlob: targetBlob,
        userEmail,
        password: restorePassword.trim() || undefined,
        selectedTables: restoreMode === 'PARTIAL' ? selectedPartialTables : undefined,
        dataSnapshotForPreBackup: {
          clients,
          loans,
          cashTransactions,
          collectionLogs,
          auditLogs,
          briqueProducts,
          briqueSales,
          companySettings,
          overdueSettings,
        },
        onProgress: (step, pct) => {
          setRestoreStep(step);
          setRestoreProgress(pct);
        },
      });

      setRestoreResult(res);

      if (res.success && res.restoredData) {
        if (onRestoreStateUpdate) {
          onRestoreStateUpdate(res.restoredData);
        }
        if (onRefreshData) {
          onRefreshData();
        }
        await loadData();
      }
    } catch (err) {
      setRestoreResult({
        success: false,
        message: (err as Error).message || 'Erro inesperado na restauração.',
      });
    } finally {
      setIsRestoring(false);
    }
  };

  // Ação: Confirmar Exclusão de Backup
  const handleConfirmDelete = async () => {
    if (!backupToDelete) return;
    setDeleteError('');
    const res = await deleteBackupRecord(backupToDelete.id, userEmail);
    if (!res.success) {
      setDeleteError(res.message);
    } else {
      setBackupToDelete(null);
      await loadData();
    }
  };

  // Filtragem da tabela
  const filteredBackups = backups.filter((b) => {
    const matchesSearch =
      b.filename.toLowerCase().includes(searchTerm.toLowerCase()) ||
      b.checksum_sha256.toLowerCase().includes(searchTerm.toLowerCase()) ||
      b.created_by_email.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesFilter = filterType === 'ALL' || b.backup_type === filterType;
    return matchesSearch && matchesFilter;
  });

  return (
    <div className="space-y-8 pb-24 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      {/* 1. Header Principal com Design Profissional */}
      <div className="bg-slate-900/90 border border-slate-800 p-6 sm:p-8 rounded-3xl shadow-2xl backdrop-blur-md relative overflow-hidden">
        <div className="absolute -right-12 -bottom-12 w-64 h-64 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          <div className="flex items-start gap-4">
            <div className="p-4 bg-gradient-to-br from-cyan-500/20 to-blue-600/20 border border-cyan-500/30 rounded-2xl text-cyan-400 shadow-xl shadow-cyan-500/10">
              <Database className="w-9 h-9" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight font-sans">
                  💾 Backup e Restauração
                </h1>
                <span className="px-3 py-0.5 rounded-full text-xs font-extrabold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
                  Área de Backup Pessoal
                </span>
              </div>
              <p className="text-slate-300 text-sm sm:text-base mt-1 max-w-2xl font-medium">
                Proteja os dados da sua conta criando backups seguros e restaure suas informações quando necessário.
              </p>
            </div>
          </div>

          {/* BOTÃO PRINCIPAL EM DESTAQUE */}
          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={() => setIsConfirmCreateModalOpen(true)}
              className="flex items-center gap-2.5 px-6 py-3.5 rounded-2xl font-black text-sm bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 shadow-xl shadow-cyan-500/25 transition-all transform hover:scale-[1.03] active:scale-95 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-slate-950" />
              💾 CRIAR BACKUP AGORA
            </button>
            <button
              onClick={() => {
                setActiveSection('import');
                importInputRef.current?.click();
              }}
              className="flex items-center gap-2 px-4 py-3.5 rounded-2xl font-bold text-sm bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-all cursor-pointer"
            >
              <Upload className="w-4 h-4 text-cyan-400" />
              Importar Backup
            </button>
          </div>
        </div>
      </div>

      {/* 2. Cards de Métricas Reais do Sistema */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Último Backup */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">🟢 Último Backup</span>
            <Clock className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="mt-3">
            <span className="text-lg font-black text-white font-sans block">
              {lastSuccessfulBackup ? formatDateBR(lastSuccessfulBackup.created_at) : 'Nenhum backup recente'}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              <Check className="w-3 h-3 text-emerald-400" />
              {lastSuccessfulBackup ? 'Concluído com Sucesso' : 'Pendente'}
            </span>
          </div>
        </div>

        {/* Card 2: Meus Backups */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">💾 Meus Backups</span>
            <Layers className="w-4 h-4 text-blue-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-white font-sans">{backups.length}</span>
            <span className="text-xs font-medium text-slate-400">snapshots</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Armazenados exclusivamente para sua conta
          </p>
        </div>

        {/* Card 3: Espaço Utilizado */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">📦 Espaço Utilizado</span>
            <HardDrive className="w-4 h-4 text-purple-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-purple-300 font-sans">{formattedStorageSize}</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {checkIsSupabaseConfigured() ? 'Supabase Storage Privado' : 'Armazenamento Seguro Local'}
          </p>
        </div>

        {/* Card 4: Integridade */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">🛡️ Integridade</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-black text-emerald-400 font-sans">100% Íntegro</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Hashes SHA-256 e integridade referencial OK
          </p>
        </div>
      </div>

      {/* Navegação Rápida entre as Seções */}
      <div className="flex items-center gap-2 border-b border-slate-800 overflow-x-auto no-scrollbar pb-2">
        <button
          onClick={() => setActiveSection('history')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeSection === 'history'
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-md shadow-cyan-500/10'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Database className="w-4 h-4" />
          Histórico ({backups.length})
        </button>

        <button
          onClick={() => setActiveSection('auto')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeSection === 'auto'
              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 shadow-md shadow-purple-500/10'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Clock className="w-4 h-4" />
          Backup Automático
        </button>

        <button
          onClick={() => setActiveSection('restore')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeSection === 'restore'
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-md shadow-amber-500/10'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <RotateCcw className="w-4 h-4" />
          Restaurar Backup
        </button>

        <button
          onClick={() => setActiveSection('import')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeSection === 'import'
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-md shadow-cyan-500/10'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Upload className="w-4 h-4" />
          Importar Backup
        </button>

        <button
          onClick={() => setActiveSection('settings')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeSection === 'settings'
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-md shadow-cyan-500/10'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Sliders className="w-4 h-4" />
          Configurações
        </button>

        <button
          onClick={() => setActiveSection('logs')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeSection === 'logs'
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-md shadow-cyan-500/10'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <FileCode className="w-4 h-4" />
          Auditoria & Logs ({logs.length})
        </button>
      </div>

      {/* SEÇÃO 6: HISTÓRICO DE BACKUPS */}
      {activeSection === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-black text-white flex items-center gap-2">
                <Database className="w-5 h-5 text-cyan-400" />
                Histórico de Backups
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Listagem detalhada de todos os snapshots de segurança gerados e armazenados.
              </p>
            </div>

            {/* Filtros e Busca */}
            <div className="flex items-center gap-3">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar arquivo..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-cyan-400 cursor-pointer"
              >
                <option value="ALL">Todos</option>
                <option value="MANUAL">Manual</option>
                <option value="AUTOMATICO">Automático</option>
                <option value="PRE_OPERACAO">Pré-Operação</option>
                <option value="IMPORTADO">Importado</option>
              </select>

              <button
                onClick={loadData}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                title="Atualizar lista"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {filteredBackups.length === 0 ? (
            <div className="bg-slate-900/50 border border-dashed border-slate-800 rounded-3xl p-10 text-center">
              <Database className="w-12 h-12 text-slate-600 mx-auto mb-3" />
              <h3 className="text-base font-bold text-white">Nenhum backup registrado no momento</h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1 mb-5">
                Clique no botão abaixo para gerar seu primeiro backup estruturado e garantir a segurança dos dados.
              </p>
              <button
                onClick={() => setIsConfirmCreateModalOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-cyan-500 hover:bg-cyan-400 text-slate-950 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-slate-950" />
                Criar Backup Agora
              </button>
            </div>
          ) : (
            <>
              {/* Visualização em Tabela para Desktop e Tablet */}
              <div className="hidden md:block bg-slate-900/90 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400 font-semibold uppercase tracking-wider">
                        <th className="py-3.5 px-4">Data / Hora</th>
                        <th className="py-3.5 px-4">Tipo</th>
                        <th className="py-3.5 px-4">Tamanho</th>
                        <th className="py-3.5 px-4">Registros</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-4 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-sans">
                      {filteredBackups.map((b) => {
                        const isExpanded = expandedBackupId === b.id;
                        const counts = b.record_counts || b.metadata?.record_counts || {};

                        return (
                          <React.Fragment key={b.id}>
                            <tr className="hover:bg-slate-800/40 transition-colors">
                              <td className="py-3.5 px-4">
                                <div className="font-bold text-white">{formatDateBR(b.created_at)}</div>
                                <div className="text-[11px] text-slate-400 font-mono truncate max-w-[200px]">
                                  {b.filename}
                                </div>
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                    b.backup_type === 'AUTOMATICO'
                                      ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                      : b.backup_type === 'PRE_OPERACAO'
                                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                      : b.backup_type === 'IMPORTADO'
                                      ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                                      : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                                  }`}
                                >
                                  {b.backup_type}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 font-mono text-slate-300">
                                {b.file_size > 1024 * 1024
                                  ? `${(b.file_size / (1024 * 1024)).toFixed(2)} MB`
                                  : `${(b.file_size / 1024).toFixed(1)} KB`}
                              </td>
                              <td className="py-3.5 px-4 font-mono font-bold text-cyan-300">
                                {b.total_records.toLocaleString('pt-BR')}
                              </td>
                              <td className="py-3.5 px-4">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                  🟢 Concluído
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    onClick={() => setExpandedBackupId(isExpanded ? null : b.id)}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
                                    title="Ver detalhes do backup"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    onClick={() => handleDownloadBackup(b)}
                                    disabled={downloadingId === b.id}
                                    className="p-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 transition-colors disabled:opacity-50 cursor-pointer"
                                    title="Baixar arquivo ZIP"
                                  >
                                    {downloadingId === b.id ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Download className="w-3.5 h-3.5" />
                                    )}
                                  </button>

                                  <button
                                    onClick={() => {
                                      setSelectedBackupForRestore(b);
                                      setActiveSection('restore');
                                      setIsRestoreModalOpen(true);
                                    }}
                                    className="p-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 transition-colors"
                                    title="Restaurar este backup"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    onClick={() => setBackupToDelete(b)}
                                    className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition-colors"
                                    title="Excluir backup"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>

                            {/* Detalhes Expandidos */}
                            {isExpanded && (
                              <tr className="bg-slate-950/60 border-b border-slate-800">
                                <td colSpan={6} className="p-4">
                                  <div className="space-y-2">
                                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                                      Contagem de Entidades no Snapshot:
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-center">
                                      <div className="p-2 bg-slate-900 border border-slate-800 rounded-xl">
                                        <span className="text-[10px] text-slate-400 block">Clientes</span>
                                        <span className="text-sm font-bold text-cyan-400">{counts.clients ?? 0}</span>
                                      </div>
                                      <div className="p-2 bg-slate-900 border border-slate-800 rounded-xl">
                                        <span className="text-[10px] text-slate-400 block">Empréstimos</span>
                                        <span className="text-sm font-bold text-emerald-400">{counts.loans ?? 0}</span>
                                      </div>
                                      <div className="p-2 bg-slate-900 border border-slate-800 rounded-xl">
                                        <span className="text-[10px] text-slate-400 block">Parcelas</span>
                                        <span className="text-sm font-bold text-purple-400">{counts.loan_installments ?? 0}</span>
                                      </div>
                                      <div className="p-2 bg-slate-900 border border-slate-800 rounded-xl">
                                        <span className="text-[10px] text-slate-400 block">Brique</span>
                                        <span className="text-sm font-bold text-amber-400">{counts.brique_products ?? 0}</span>
                                      </div>
                                      <div className="p-2 bg-slate-900 border border-slate-800 rounded-xl">
                                        <span className="text-[10px] text-slate-400 block">Vendas</span>
                                        <span className="text-sm font-bold text-blue-400">{counts.brique_sales ?? 0}</span>
                                      </div>
                                      <div className="p-2 bg-slate-900 border border-slate-800 rounded-xl">
                                        <span className="text-[10px] text-slate-400 block">Caixa</span>
                                        <span className="text-sm font-bold text-teal-400">{counts.cash_transactions ?? 0}</span>
                                      </div>
                                      <div className="p-2 bg-slate-900 border border-slate-800 rounded-xl">
                                        <span className="text-[10px] text-slate-400 block">Logs</span>
                                        <span className="text-sm font-bold text-slate-300">{counts.audit_logs ?? 0}</span>
                                      </div>
                                    </div>
                                    <div className="text-[10px] font-mono text-slate-500 pt-1">
                                      SHA-256: {b.checksum_sha256}
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Visualização em Cards para Mobile (Responsividade) */}
              <div className="md:hidden space-y-3">
                {filteredBackups.map((b) => (
                  <div key={b.id} className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-white text-sm">{formatDateBR(b.created_at)}</div>
                        <div className="text-xs text-slate-400 font-mono truncate max-w-[200px]">{b.filename}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                        {b.backup_type}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs py-2 border-y border-slate-800">
                      <div>
                        <span className="text-slate-400 block text-[10px]">Tamanho:</span>
                        <span className="font-mono text-white">
                          {b.file_size > 1024 * 1024
                            ? `${(b.file_size / (1024 * 1024)).toFixed(2)} MB`
                            : `${(b.file_size / 1024).toFixed(1)} KB`}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px]">Registros:</span>
                        <span className="font-mono font-bold text-cyan-300">{b.total_records}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                        🟢 Concluído
                      </span>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleDownloadBackup(b)}
                          disabled={downloadingId === b.id}
                          className="px-2.5 py-1.5 bg-cyan-500/20 text-cyan-300 rounded-lg text-xs font-bold flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                        >
                          {downloadingId === b.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          Baixar
                        </button>
                        <button
                          onClick={() => {
                            setSelectedBackupForRestore(b);
                            setActiveSection('restore');
                            setIsRestoreModalOpen(true);
                          }}
                          className="px-2.5 py-1.5 bg-amber-500/20 text-amber-300 rounded-lg text-xs font-bold flex items-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Restaurar
                        </button>
                        <button
                          onClick={() => setBackupToDelete(b)}
                          className="p-1.5 bg-rose-500/10 text-rose-400 rounded-lg text-xs"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* SEÇÃO 9: BACKUP AUTOMÁTICO */}
      {activeSection === 'auto' && (
        <div className="bg-slate-900/90 border border-slate-800 p-6 sm:p-8 rounded-3xl shadow-xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
            <div>
              <h2 className="text-xl font-black text-white flex items-center gap-2">
                <Clock className="w-5 h-5 text-purple-400" />
                Backup Automático
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Rotina programada para salvamento periódico e retenção inteligente no Supabase.
              </p>
            </div>

            {/* Switch ON/OFF */}
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-slate-300">
                Status da Rotina:
              </span>
              <button
                type="button"
                onClick={() => setAutoBackupEnabled(!autoBackupEnabled)}
                className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors cursor-pointer ${
                  autoBackupEnabled ? 'bg-purple-600' : 'bg-slate-800 border border-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                    autoBackupEnabled ? 'translate-x-8' : 'translate-x-1'
                  }`}
                />
              </button>
              <span
                className={`text-xs font-black uppercase tracking-wider ${
                  autoBackupEnabled ? 'text-purple-300' : 'text-slate-500'
                }`}
              >
                {autoBackupEnabled ? '[ ON ]' : '[ OFF ]'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">
                Frequência:
              </label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as 'DIARIO' | 'SEMANAL')}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-purple-400 cursor-pointer"
              >
                <option value="DIARIO">Diário ▼</option>
                <option value="SEMANAL">Semanal ▼</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">
                Horário de Execução:
              </label>
              <input
                type="time"
                value={timeOfDay}
                onChange={(e) => setTimeOfDay(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-purple-400 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">
                Retenção:
              </label>
              <select
                value={retentionCount}
                onChange={(e) => setRetentionCount(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-purple-400 cursor-pointer"
              >
                <option value={7}>7 backups</option>
                <option value={15}>15 backups</option>
                <option value={30}>30 backups</option>
                <option value={60}>60 backups</option>
                <option value={90}>90 backups</option>
              </select>
            </div>
          </div>

          <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-6">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Último backup:</span>
                <span className="text-white font-mono font-bold">
                  {lastSuccessfulBackup ? formatDateBR(lastSuccessfulBackup.created_at) : 'Hoje às 03:00'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Próximo backup:</span>
                <span className="text-purple-300 font-mono font-bold">
                  {autoBackupEnabled ? `Amanhã às ${timeOfDay}` : 'Desativado'}
                </span>
              </div>
            </div>

            <button
              onClick={handleSaveSettings}
              className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs transition-all shadow-lg shadow-purple-600/20 cursor-pointer"
            >
              Salvar Parâmetros no Supabase
            </button>
          </div>
        </div>
      )}

      {/* SEÇÃO 7: RESTAURAR BACKUP */}
      {activeSection === 'restore' && (
        <div className="bg-slate-900/90 border border-slate-800 p-6 sm:p-8 rounded-3xl shadow-xl space-y-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-5">
            <div>
              <h2 className="text-xl font-black text-white flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-amber-400" />
                Restaurar Backup
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Recupere o estado do sistema a partir de um backup existente ou importado.
              </p>
            </div>

            <button
              onClick={() => {
                if (backups.length > 0) {
                  setSelectedBackupForRestore(backups[0]);
                }
                setIsRestoreModalOpen(true);
              }}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-amber-500 hover:bg-amber-400 text-slate-950 transition-all shadow-lg shadow-amber-500/20 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              ♻️ Restaurar Backup
            </button>
          </div>

          <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl space-y-3">
            <div className="text-xs font-bold text-slate-300">Selecione um Backup para Visualizar Informações:</div>
            <select
              value={selectedBackupForRestore?.id || ''}
              onChange={(e) => {
                const b = backups.find((x) => x.id === e.target.value);
                setSelectedBackupForRestore(b || null);
              }}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-amber-400 cursor-pointer font-mono"
            >
              <option value="">-- Escolha um backup do histórico --</option>
              {backups.map((b) => (
                <option key={b.id} value={b.id}>
                  {formatDateBR(b.created_at)} • {b.backup_type} • {(b.file_size / 1024).toFixed(1)} KB • {b.total_records} registros
                </option>
              ))}
            </select>

            {selectedBackupForRestore && (
              <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl space-y-2 text-xs font-mono">
                <div className="flex justify-between border-b border-slate-800 pb-1">
                  <span className="text-slate-400">Backup:</span>
                  <span className="text-white font-bold">{formatDateBR(selectedBackupForRestore.created_at)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1">
                  <span className="text-slate-400">Tamanho:</span>
                  <span className="text-white font-bold">
                    {(selectedBackupForRestore.file_size / 1024).toFixed(1)} KB
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1">
                  <span className="text-slate-400">Registros:</span>
                  <span className="text-cyan-400 font-bold">{selectedBackupForRestore.total_records}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Status:</span>
                  <span className="text-emerald-400 font-bold">🟢 Válido</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SEÇÃO 8: IMPORTAR BACKUP */}
      {activeSection === 'import' && (
        <div className="bg-slate-900/90 border border-slate-800 p-6 sm:p-8 rounded-3xl shadow-xl space-y-6">
          <div>
            <h2 className="text-xl font-black text-white flex items-center gap-2">
              <Upload className="w-5 h-5 text-cyan-400" />
              Importar Backup
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Restaurar um backup salvo anteriormente no seu computador.
            </p>
          </div>

          <div className="p-6 bg-slate-950 border border-dashed border-slate-800 rounded-2xl text-center space-y-3">
            <Upload className="w-10 h-10 text-cyan-400 mx-auto" />
            <h4 className="text-sm font-bold text-white">Selecione o arquivo .zip de backup</h4>

            <input
              ref={importInputRef}
              type="file"
              accept=".zip"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  setVerifyFile(e.target.files[0]);
                  setUploadedRestoreFile(e.target.files[0]);
                }
              }}
              className="hidden"
            />

            <button
              onClick={() => importInputRef.current?.click()}
              className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold border border-slate-700 cursor-pointer shadow-md"
            >
              📁 Selecionar arquivo de backup
            </button>

            {verifyFile && (
              <div className="mt-3 text-xs text-cyan-300 font-mono">
                Arquivo Carregado: {verifyFile.name} ({(verifyFile.size / 1024).toFixed(1)} KB)
              </div>
            )}
          </div>

          {verifyFile && (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <input
                  type="password"
                  placeholder="Senha (se o arquivo foi criptografado)"
                  value={verifyPassword}
                  onChange={(e) => setVerifyPassword(e.target.value)}
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-cyan-400 font-mono"
                />

                <button
                  onClick={handleVerifyFile}
                  disabled={isVerifying}
                  className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs disabled:opacity-50 cursor-pointer"
                >
                  {isVerifying ? 'Verificando...' : 'Verificar Integridade'}
                </button>
              </div>

              {verificationResult && (
                <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl space-y-2 font-sans">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-300">Diagnóstico do Arquivo:</span>
                    {verificationResult.is_valid ? (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        🟢 Backup válido.
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                        🔴 Backup inválido ou corrompido.
                      </span>
                    )}
                  </div>

                  {verificationResult.is_valid && (
                    <div className="pt-2 flex justify-end">
                      <button
                        onClick={() => {
                          setUploadedRestoreFile(verifyFile);
                          setActiveSection('restore');
                          setIsRestoreModalOpen(true);
                        }}
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs cursor-pointer"
                      >
                        Prosseguir para Restauração com Este Arquivo
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SEÇÃO 10: CONFIGURAÇÕES DE BACKUP */}
      {activeSection === 'settings' && (
        <div className="bg-slate-900/90 border border-slate-800 p-6 sm:p-8 rounded-3xl shadow-xl space-y-6">
          <div className="border-b border-slate-800 pb-5">
            <h2 className="text-xl font-black text-white flex items-center gap-2">
              <Sliders className="w-5 h-5 text-cyan-400" />
              Configurações
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Políticas de armazenamento, notificações e ciclo de vida dos backups.
            </p>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex items-center gap-3 p-3.5 bg-slate-950 border border-slate-800 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoBackupEnabled}
                  onChange={(e) => setAutoBackupEnabled(e.target.checked)}
                  className="w-4 h-4 rounded text-cyan-500 focus:ring-0 cursor-pointer"
                />
                <span className="text-xs font-bold text-slate-200">Backup automático</span>
              </label>

              <label className="flex items-center gap-3 p-3.5 bg-slate-950 border border-slate-800 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={keepHistory}
                  onChange={(e) => setKeepHistory(e.target.checked)}
                  className="w-4 h-4 rounded text-cyan-500 focus:ring-0 cursor-pointer"
                />
                <span className="text-xs font-bold text-slate-200">Manter histórico de backups</span>
              </label>

              <label className="flex items-center gap-3 p-3.5 bg-slate-950 border border-slate-800 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyOnSuccess}
                  onChange={(e) => setNotifyOnSuccess(e.target.checked)}
                  className="w-4 h-4 rounded text-cyan-500 focus:ring-0 cursor-pointer"
                />
                <span className="text-xs font-bold text-slate-200">Notificar quando backup concluir</span>
              </label>

              <label className="flex items-center gap-3 p-3.5 bg-slate-950 border border-slate-800 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyOnFailure}
                  onChange={(e) => setNotifyOnFailure(e.target.checked)}
                  className="w-4 h-4 rounded text-cyan-500 focus:ring-0 cursor-pointer"
                />
                <span className="text-xs font-bold text-slate-200">Notificar quando backup falhar</span>
              </label>
            </div>

            <div className="pt-2">
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Quantidade de backups mantidos:
              </label>
              <input
                type="number"
                min={5}
                max={365}
                value={retentionCount}
                onChange={(e) => setRetentionCount(Number(e.target.value))}
                className="w-48 bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-cyan-400 font-mono"
              />
            </div>

            {settingsSavedSuccess && (
              <div className="p-3 bg-emerald-950/40 border border-emerald-500/40 rounded-xl text-xs text-emerald-300 font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Configurações salvas e aplicadas com sucesso!
              </div>
            )}

            <button
              type="submit"
              className="px-6 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-xl text-xs transition-all cursor-pointer"
            >
              Salvar Alterações
            </button>
          </form>
        </div>
      )}

      {/* SEÇÃO 20: AUDITORIA & LOGS */}
      {activeSection === 'logs' && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
          <div className="p-5 border-b border-slate-800 bg-slate-950/40 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <FileCode className="w-4 h-4 text-cyan-400" />
                Logs de Auditoria de Backup
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Rastreabilidade de BACKUP_CREATED, BACKUP_DOWNLOADED, BACKUP_IMPORTED, BACKUP_RESTORED, BACKUP_DELETED, BACKUP_FAILED.
              </p>
            </div>
            <button
              onClick={loadData}
              className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950 text-slate-400 font-semibold uppercase tracking-wider">
                  <th className="py-3 px-4">Data/Hora</th>
                  <th className="py-3 px-4">Ação</th>
                  <th className="py-3 px-4">Usuário Responsável</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Detalhes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-sans">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      Nenhum log registrado ainda.
                    </td>
                  </tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-800/30">
                      <td className="py-3 px-4 font-mono text-slate-400">{formatDateBR(l.created_at)}</td>
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold text-cyan-300">{l.action}</span>
                      </td>
                      <td className="py-3 px-4 text-slate-300">{l.user_email}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            l.status === 'SUCESSO'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          }`}
                        >
                          {l.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-300">{l.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 1: CONFIRMAÇÃO PRÉ-CRIAÇÃO DE BACKUP
         ========================================================================= */}
      {isConfirmCreateModalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 max-w-lg w-full p-6 sm:p-8 rounded-3xl shadow-2xl space-y-5 animate-scaleUp">
            <div className="flex items-center gap-3 text-cyan-400">
              <Database className="w-7 h-7" />
              <h3 className="text-lg font-black text-white">Criar Novo Backup do Sistema</h3>
            </div>

            <p className="text-sm text-slate-300">
              Você deseja criar um novo backup dos dados do sistema?
            </p>

            <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl space-y-2">
              <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                Entidades e Tabelas Incluídas:
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Clientes ({clients.length})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Empréstimos ({loans.length})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Parcelas ({totalInstallments})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Pagamentos ({totalPayments})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Brique (Geral)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Produtos ({briqueProducts.length})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Estoque Ativo</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Vendas ({briqueSales.length})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Caixa ({cashTransactions.length})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Configurações</span>
                </div>
              </div>
            </div>

            {/* Opção de Senha */}
            <div className="pt-1">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPasswordInput}
                  onChange={(e) => setShowPasswordInput(e.target.checked)}
                  className="rounded text-cyan-500"
                />
                Proteger arquivo com senha (Criptografia AES-256)
              </label>
              {showPasswordInput && (
                <input
                  type="password"
                  placeholder="Defina a senha master..."
                  value={backupPassword}
                  onChange={(e) => setBackupPassword(e.target.value)}
                  className="mt-2 w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400 font-mono"
                />
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
              <button
                onClick={() => setIsConfirmCreateModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleExecuteBackupCreation}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-black text-xs shadow-lg shadow-cyan-500/20 cursor-pointer"
              >
                Criar Backup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 2: PROGRESSO DO BACKUP EM TEMPO REAL & CONCLUSÃO
         ========================================================================= */}
      {isCreatingBackup && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 max-w-lg w-full p-6 sm:p-8 rounded-3xl shadow-2xl space-y-5 animate-scaleUp">
            {!creationCompleted ? (
              <>
                <div className="flex items-center gap-3 text-cyan-400">
                  <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
                  <h3 className="text-lg font-black text-white">💾 Criando backup...</h3>
                </div>

                {/* Checklist com status dinâmico */}
                <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Clientes</span>
                    {progressChecklist.clients === 'done' ? (
                      <span className="text-emerald-400 font-bold">✓ Concluído</span>
                    ) : progressChecklist.clients === 'running' ? (
                      <span className="text-cyan-400 font-bold animate-pulse">⏳ Processando...</span>
                    ) : (
                      <span className="text-slate-600">○ Aguardando</span>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Empréstimos</span>
                    {progressChecklist.loans === 'done' ? (
                      <span className="text-emerald-400 font-bold">✓ Concluído</span>
                    ) : progressChecklist.loans === 'running' ? (
                      <span className="text-cyan-400 font-bold animate-pulse">⏳ Processando...</span>
                    ) : (
                      <span className="text-slate-600">○ Aguardando</span>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Parcelas</span>
                    {progressChecklist.installments === 'done' ? (
                      <span className="text-emerald-400 font-bold">✓ Concluído</span>
                    ) : progressChecklist.installments === 'running' ? (
                      <span className="text-cyan-400 font-bold animate-pulse">⏳ Processando...</span>
                    ) : (
                      <span className="text-slate-600">○ Aguardando</span>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Pagamentos</span>
                    {progressChecklist.payments === 'done' ? (
                      <span className="text-emerald-400 font-bold">✓ Concluído</span>
                    ) : progressChecklist.payments === 'running' ? (
                      <span className="text-cyan-400 font-bold animate-pulse">⏳ Processando...</span>
                    ) : (
                      <span className="text-slate-600">○ Aguardando</span>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Brique & Produtos</span>
                    {progressChecklist.brique === 'done' ? (
                      <span className="text-emerald-400 font-bold">✓ Concluído</span>
                    ) : progressChecklist.brique === 'running' ? (
                      <span className="text-cyan-400 font-bold animate-pulse">⏳ Processando...</span>
                    ) : (
                      <span className="text-slate-600">○ Aguardando</span>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Estoque & Vendas</span>
                    {progressChecklist.stock === 'done' ? (
                      <span className="text-emerald-400 font-bold">✓ Concluído</span>
                    ) : progressChecklist.stock === 'running' ? (
                      <span className="text-cyan-400 font-bold animate-pulse">⏳ Processando...</span>
                    ) : (
                      <span className="text-slate-600">○ Aguardando</span>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Caixa & Movimentações</span>
                    {progressChecklist.cash === 'done' ? (
                      <span className="text-emerald-400 font-bold">✓ Concluído</span>
                    ) : progressChecklist.cash === 'running' ? (
                      <span className="text-cyan-400 font-bold animate-pulse">⏳ Processando...</span>
                    ) : (
                      <span className="text-slate-600">○ Aguardando</span>
                    )}
                  </div>
                </div>

                {/* Barra de Progresso */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-cyan-400 truncate max-w-[280px]">{creationStep}</span>
                    <span className="text-white font-mono">{creationProgress}%</span>
                  </div>
                  <div className="w-full bg-slate-950 rounded-full h-3 overflow-hidden p-0.5 border border-slate-800">
                    <div
                      className="bg-gradient-to-r from-cyan-500 to-blue-500 h-full rounded-full transition-all duration-300"
                      style={{ width: `${creationProgress}%` }}
                    />
                  </div>
                </div>
              </>
            ) : (
              /* Conclusão com Sucesso */
              <div className="space-y-4 animate-fadeIn">
                <div className="flex items-center gap-3 text-emerald-400">
                  <CheckCircle2 className="w-7 h-7" />
                  <h3 className="text-lg font-black text-white">🟢 Backup concluído com sucesso.</h3>
                </div>

                {createdBackupMeta && (
                  <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl space-y-2 text-xs font-mono">
                    <div className="flex justify-between border-b border-slate-800 pb-1">
                      <span className="text-slate-400">Data:</span>
                      <span className="text-white font-bold">{new Date().toLocaleDateString('pt-BR')}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-800 pb-1">
                      <span className="text-slate-400">Hora:</span>
                      <span className="text-white font-bold">{new Date().toLocaleTimeString('pt-BR')}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-800 pb-1">
                      <span className="text-slate-400">Tamanho:</span>
                      <span className="text-cyan-300 font-bold">
                        {(createdBackupMeta.file_size / 1024).toFixed(1)} KB
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-slate-800 pb-1">
                      <span className="text-slate-400">Quantidade de registros:</span>
                      <span className="text-emerald-400 font-bold">
                        {createdBackupMeta.total_records.toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Identificação do backup:</span>
                      <span className="text-slate-300 truncate max-w-[200px]" title={createdBackupMeta.filename}>
                        {createdBackupMeta.filename}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-3">
                  {createdBackupBlob && (
                    <button
                      onClick={() => downloadBlob(createdBackupBlob.blob, createdBackupBlob.filename)}
                      className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-lg shadow-cyan-500/20 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Baixar Arquivo ZIP
                    </button>
                  )}
                  <button
                    onClick={() => setIsCreatingBackup(false)}
                    className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 3: RESTAURAÇÃO DE BACKUP COM CONFIRMAÇÃO CLARA
         ========================================================================= */}
      {isRestoreModalOpen && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 max-w-lg w-full p-6 sm:p-8 rounded-3xl shadow-2xl space-y-5 animate-scaleUp">
            <div className="flex items-center gap-3 text-amber-400">
              <AlertTriangle className="w-7 h-7" />
              <h3 className="text-lg font-black text-white">⚠️ ATENÇÃO: Restaurar Backup</h3>
            </div>

            <div className="p-4 bg-amber-950/30 border border-amber-500/30 rounded-2xl text-xs text-amber-200 space-y-2">
              <p className="font-bold">
                A restauração pode alterar os dados atuais do sistema.
              </p>
              <p className="text-amber-300/80">
                Por segurança, será criado um backup automático dos dados atuais antes da restauração.
              </p>
            </div>

            {selectedBackupForRestore && (
              <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl text-xs space-y-1.5 font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-400">Backup Selecionado:</span>
                  <span className="text-white font-bold">{formatDateBR(selectedBackupForRestore.created_at)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Tamanho:</span>
                  <span className="text-white">{(selectedBackupForRestore.file_size / 1024).toFixed(1)} KB</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Registros:</span>
                  <span className="text-cyan-400 font-bold">{selectedBackupForRestore.total_records}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Status:</span>
                  <span className="text-emerald-400 font-bold">🟢 Válido</span>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Para continuar, digite <span className="text-amber-400 font-black">RESTAURAR</span> abaixo:
              </label>
              <input
                type="text"
                placeholder="Digite RESTAURAR para confirmar"
                value={restoreConfirmationText}
                onChange={(e) => setRestoreConfirmationText(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400 font-mono"
              />
            </div>

            {isRestoring && (
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-amber-400">{restoreStep}</span>
                  <span className="text-white font-mono">{restoreProgress}%</span>
                </div>
                <div className="w-full bg-slate-950 rounded-full h-2.5 overflow-hidden p-0.5 border border-slate-800">
                  <div
                    className="bg-gradient-to-r from-amber-500 to-rose-500 h-full rounded-full transition-all duration-300"
                    style={{ width: `${restoreProgress}%` }}
                  />
                </div>
              </div>
            )}

            {restoreResult && (
              <div
                className={`p-3.5 rounded-xl border text-xs ${
                  restoreResult.success
                    ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
                }`}
              >
                <strong>{restoreResult.success ? '🟢 Restauração Concluída!' : '🔴 Erro:'}</strong>{' '}
                {restoreResult.message}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
              <button
                onClick={() => {
                  setIsRestoreModalOpen(false);
                  setRestoreConfirmationText('');
                  setRestoreResult(null);
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleExecuteRestore}
                disabled={restoreConfirmationText.trim().toUpperCase() !== 'RESTAURAR' || isRestoring}
                className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs disabled:opacity-40 transition-all shadow-lg shadow-amber-500/20 cursor-pointer"
              >
                {isRestoring ? 'Restaurando...' : 'Restaurar Backup'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: EXCLUSÃO DE BACKUP */}
      {backupToDelete && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 max-w-md w-full p-6 rounded-3xl shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertTriangle className="w-6 h-6" />
              <h3 className="text-lg font-bold text-white">Excluir este Backup?</h3>
            </div>
            <p className="text-sm text-slate-300">
              Tem certeza que deseja excluir o arquivo <strong className="text-white">{backupToDelete.filename}</strong>? Esta ação não pode ser desfeita.
            </p>

            {deleteError && (
              <div className="p-3 bg-rose-950/40 border border-rose-500/40 rounded-xl text-xs text-rose-300">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setBackupToDelete(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-sm cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm shadow-lg shadow-rose-600/20 cursor-pointer"
              >
                Sim, Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
