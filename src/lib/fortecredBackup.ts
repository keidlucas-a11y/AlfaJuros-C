import JSZip from 'jszip';
import { supabase, checkIsSupabaseConfigured } from './supabase';
import {
  BackupRecord,
  BackupMetadata,
  BackupSettings,
  BackupLog,
  BackupVerificationResult,
  BackupRecordCounts,
  RawBackupDataPayload,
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
  AppNotification,
  NotificationSettings,
} from '../types/fortecred';
import { safeNumber, formatDateBR, formatCurrencyBRL } from './fortecredCalculations';
import {
  getAuthUserId,
  ensureUuid,
  syncSettingsToCloud,
  isMissingSpecificColumnError,
} from './fortecredCloudSync';
import {
  filterRecordsForOwner,
  stampRecordsWithOwner,
  isValidTenantUserId,
  getTenantStorageKey,
  TenantCacheEntity,
} from './tenantIsolation';

const LOCAL_BACKUP_ENTITY_MAP: Record<string, TenantCacheEntity> = {
  alfajuros_v2_backup_records: 'backup_records',
  alfajuros_v2_backup_settings: 'backup_settings',
  alfajuros_v2_backup_logs: 'backup_logs',
};

const LOCAL_BACKUP_STORAGE_KEYS = {
  BACKUP_RECORDS: 'alfajuros_v2_backup_records',
  BACKUP_SETTINGS: 'alfajuros_v2_backup_settings',
  BACKUP_LOGS: 'alfajuros_v2_backup_logs',
};

/**
 * Retorna uma chave isolada estritamente pelo userId (UUID) autenticado.
 * Não utiliza e-mail nem chaves globais para impedir vazamento entre contas.
 */
function getScopedBackupKey(baseKey: string, scopeId?: string | null): string | null {
  if (!isValidTenantUserId(scopeId)) return null;
  const entity = LOCAL_BACKUP_ENTITY_MAP[baseKey];
  if (!entity) return null;
  return getTenantStorageKey(entity, scopeId);
}

export const DEFAULT_BACKUP_SETTINGS: BackupSettings = {
  id: 'fortecred_backup_config',
  auto_backup_enabled: true,
  frequency: 'DIARIO',
  time_of_day: '03:00',
  retention_count: 30,
  retention_days: 30,
  storage_target: 'SUPABASE_STORAGE',
  encryption_enabled: false,
  last_backup_at: undefined,
  next_backup_at: undefined,
  last_backup_status: 'SUCESSO',
  updated_at: new Date().toISOString(),
};

/**
 * Gera hash SHA-256 usando Web Crypto API padrão
 */
export async function generateSha256(data: string | ArrayBuffer | Uint8Array): Promise<string> {
  let buffer: ArrayBuffer;
  if (typeof data === 'string') {
    buffer = new TextEncoder().encode(data).buffer;
  } else if (data instanceof Uint8Array) {
    buffer = data.buffer as ArrayBuffer;
  } else {
    buffer = data;
  }

  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Criptografia AES-GCM 256 bits com chave derivada por PBKDF2 (Senha)
 */
export async function encryptBackupData(
  plainText: string,
  password: string
): Promise<{ ciphertext: string; salt: string; iv: string }> {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const passwordKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    passwordKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    enc.encode(plainText)
  );

  const ciphertextBase64 = btoa(String.fromCharCode(...new Uint8Array(encryptedBuffer)));
  const saltHex = Array.from(salt).map((b) => b.toString(16).padStart(2, '0')).join('');
  const ivHex = Array.from(iv).map((b) => b.toString(16).padStart(2, '0')).join('');

  return { ciphertext: ciphertextBase64, salt: saltHex, iv: ivHex };
}

/**
 * Descriptografia AES-GCM 256 bits com chave derivada por PBKDF2
 */
export async function decryptBackupData(
  encryptedPayload: { ciphertext: string; salt: string; iv: string },
  password: string
): Promise<string> {
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  const saltBytes = new Uint8Array(
    encryptedPayload.salt.match(/.{1,2}/g)?.map((byte) => parseInt(byte, 16)) || []
  );
  const ivBytes = new Uint8Array(
    encryptedPayload.iv.match(/.{1,2}/g)?.map((byte) => parseInt(byte, 16)) || []
  );

  const encryptedBytes = Uint8Array.from(atob(encryptedPayload.ciphertext), (c) => c.charCodeAt(0));

  const passwordKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256',
    },
    passwordKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  const decryptedBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBytes },
    aesKey,
    encryptedBytes
  );

  return dec.decode(decryptedBuffer);
}

/**
 * Dispara o download de um Blob ou URL de Blob existente no navegador
 */
export function downloadBlob(blobOrUrl: Blob | string, filename: string): void {
  const isStringUrl = typeof blobOrUrl === 'string';
  const url = isStringUrl ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (!isStringUrl) {
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}

/**
 * Carrega a lista de registros de backup com isolamento por usuário
 */
export async function fetchBackupRecords(scopedEmail?: string): Promise<BackupRecord[]> {
  let records: BackupRecord[] = [];
  let currentScope = (scopedEmail || '').trim().toLowerCase();

  if (checkIsSupabaseConfigured()) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const uid = session?.user?.id;
      if (uid) {
        currentScope = uid;
        const { data, error } = await supabase
          .from('backups')
          .select('*')
          .eq('created_by_user_id', uid)
          .order('created_at', { ascending: false });

        if (!error && data && data.length > 0) {
          records = data
            .filter((d: any) => d.created_by_user_id === uid)
            .map((d: any) => ({
              ...d,
              record_counts: d.record_counts || {},
              metadata: d.metadata || {},
            }));
        }
      }
    } catch (err) {
      console.warn('Erro ao consultar backups remotos no Supabase:', err);
    }
  }

  try {
    const storageKey = getScopedBackupKey(LOCAL_BACKUP_STORAGE_KEYS.BACKUP_RECORDS, currentScope);
    const localSaved = storageKey ? localStorage.getItem(storageKey) : null;
    if (localSaved) {
      const localRecords: BackupRecord[] = JSON.parse(localSaved);
      const existingIds = new Set(records.map((r) => r.id));
      for (const loc of localRecords) {
        if (!existingIds.has(loc.id)) {
          records.push(loc);
        }
      }
    }
  } catch (e) {
    console.warn('Erro ao carregar backups locais:', e);
  }

  records.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return records;
}

/**
 * Salva um novo registro de backup no catálogo
 */
export async function saveBackupRecord(record: BackupRecord): Promise<void> {
  const authUid = checkIsSupabaseConfigured() ? await getAuthUserId() : null;
  const scopeId = authUid || (record.created_by_email || '').trim().toLowerCase();

  try {
    const storageKey = getScopedBackupKey(LOCAL_BACKUP_STORAGE_KEYS.BACKUP_RECORDS, scopeId);
    if (storageKey) {
      const current = await fetchBackupRecords(scopeId);
      const filtered = current.filter((r) => r.id !== record.id);
      const updated = [{ ...record, created_by_user_id: authUid || record.created_by_user_id }, ...filtered];
      localStorage.setItem(storageKey, JSON.stringify(updated));
    }
  } catch (e) {
    console.warn('Erro ao salvar backup local:', e);
  }

  if (checkIsSupabaseConfigured() && authUid) {
    try {
      await supabase.from('backups').upsert(
        {
          id: record.id,
          filename: record.filename,
          file_size: record.file_size,
          storage_path: record.storage_path || null,
          checksum_sha256: record.checksum_sha256,
          total_records: record.total_records,
          record_counts: record.record_counts,
          status: record.status,
          backup_type: record.backup_type,
          created_by_email: record.created_by_email,
          created_by_user_id: authUid,
          is_encrypted: Boolean(record.is_encrypted),
          error_message: record.error_message || null,
          metadata: record.metadata,
          created_at: record.created_at,
        },
        { onConflict: 'id' }
      );
    } catch (err) {
      console.warn('Erro ao gravar registro de backup no Supabase:', err);
    }
  }
}

/**
 * Carrega configurações de backup com isolamento por usuário
 */
export async function fetchBackupSettings(scopedEmail?: string): Promise<BackupSettings> {
  let currentScope = (scopedEmail || '').trim().toLowerCase();

  if (checkIsSupabaseConfigured()) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const uid = session?.user?.id;

      if (uid) {
        currentScope = uid;
        const { data, error } = await supabase
          .from('backup_settings')
          .select('*')
          .eq('user_id', uid)
          .maybeSingle();

        if (!error && data && data.user_id === uid) {
          return {
            id: data.id,
            auto_backup_enabled: Boolean(data.auto_backup_enabled),
            frequency: data.frequency || 'DIARIO',
            time_of_day: data.time_of_day || '03:00',
            retention_count: Number(data.retention_count || 30),
            retention_days: Number(data.retention_days || 30),
            storage_target: data.storage_target || 'SUPABASE_STORAGE',
            encryption_enabled: Boolean(data.encryption_enabled),
            last_backup_at: data.last_backup_at || undefined,
            next_backup_at: data.next_backup_at || undefined,
            last_backup_status: data.last_backup_status || 'SUCESSO',
            last_error_message: data.last_error_message || undefined,
            updated_at: data.updated_at || new Date().toISOString(),
          };
        }
      }
    } catch (err) {
      console.warn('Erro ao carregar configurações de backup no Supabase:', err);
    }
  }

  try {
    const storageKey = getScopedBackupKey(LOCAL_BACKUP_STORAGE_KEYS.BACKUP_SETTINGS, currentScope);
    const saved = storageKey ? localStorage.getItem(storageKey) : null;
    if (saved) return JSON.parse(saved);
  } catch (e) {
    // fallback
  }

  return DEFAULT_BACKUP_SETTINGS;
}

/**
 * Salva configurações de backup individuais por usuário
 */
export async function saveBackupSettings(settings: BackupSettings, scopedEmail?: string): Promise<void> {
  const authUid = checkIsSupabaseConfigured() ? await getAuthUserId() : null;
  const currentScope = authUid || (scopedEmail || '').trim().toLowerCase();
  const updated = { ...settings, updated_at: new Date().toISOString() };

  try {
    const storageKey = getScopedBackupKey(LOCAL_BACKUP_STORAGE_KEYS.BACKUP_SETTINGS, currentScope);
    if (storageKey) {
      localStorage.setItem(storageKey, JSON.stringify(updated));
    }
  } catch (e) {
    console.warn('Erro ao salvar configurações no localStorage:', e);
  }

  if (checkIsSupabaseConfigured() && authUid) {
    try {
      await supabase.from('backup_settings').upsert(
        {
          id: authUid,
          user_id: authUid,
          auto_backup_enabled: updated.auto_backup_enabled,
          frequency: updated.frequency,
          time_of_day: updated.time_of_day,
          retention_count: updated.retention_count,
          retention_days: updated.retention_days,
          storage_target: updated.storage_target,
          encryption_enabled: updated.encryption_enabled,
          last_backup_at: updated.last_backup_at || null,
          next_backup_at: updated.next_backup_at || null,
          last_backup_status: updated.last_backup_status || null,
          last_error_message: updated.last_error_message || null,
          updated_at: updated.updated_at,
        },
        { onConflict: 'id' }
      );
    } catch (err) {
      console.warn('Erro ao salvar configurações de backup no Supabase:', err);
    }
  }
}

/**
 * Registra um log de auditoria de backup
 */
export async function addBackupLog(log: Omit<BackupLog, 'id' | 'created_at'>): Promise<void> {
  const entry: BackupLog = {
    ...log,
    id: `bkplog_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    created_at: new Date().toISOString(),
  };

  const authUid = checkIsSupabaseConfigured() ? await getAuthUserId() : null;
  const scopeId = authUid || (entry.user_email || '').trim().toLowerCase();

  try {
    const storageKey = getScopedBackupKey(LOCAL_BACKUP_STORAGE_KEYS.BACKUP_LOGS, scopeId);
    if (storageKey) {
      const currentLogs = await fetchBackupLogs(scopeId);
      const updated = [entry, ...currentLogs.slice(0, 199)];
      localStorage.setItem(storageKey, JSON.stringify(updated));
    }
  } catch (e) {
    console.warn('Erro ao gravar log local de backup:', e);
  }

  if (checkIsSupabaseConfigured() && authUid) {
    try {
      await supabase.from('backup_logs').insert({
        action: entry.action,
        backup_id: entry.backup_id || null,
        user_email: entry.user_email,
        user_id: authUid,
        status: entry.status,
        details: entry.details,
        error_message: entry.error_message || null,
        metadata: entry.metadata || {},
        created_at: entry.created_at,
      });
    } catch (err) {
      console.warn('Erro ao enviar log de backup para o Supabase:', err);
    }
  }
}

/**
 * Consulta histórico de logs de backup com isolamento por usuário
 */
export async function fetchBackupLogs(scopedEmail?: string): Promise<BackupLog[]> {
  let logs: BackupLog[] = [];
  let currentScope = (scopedEmail || '').trim().toLowerCase();

  if (checkIsSupabaseConfigured()) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const uid = session?.user?.id;
      if (uid) {
        currentScope = uid;
        const { data, error } = await supabase
          .from('backup_logs')
          .select('*')
          .eq('user_id', uid)
          .order('created_at', { ascending: false })
          .limit(100);

        if (!error && data) {
          logs = data
            .filter((d: any) => d.user_id === uid)
            .map((d: any) => ({
              ...d,
              metadata: d.metadata || {},
            }));
        }
      }
    } catch (err) {
      console.warn('Erro ao carregar logs do Supabase:', err);
    }
  }

  try {
    const storageKey = getScopedBackupKey(LOCAL_BACKUP_STORAGE_KEYS.BACKUP_LOGS, currentScope);
    const local = storageKey ? localStorage.getItem(storageKey) : null;
    if (local) {
      const localLogs: BackupLog[] = JSON.parse(local);
      const existingIds = new Set(logs.map((l) => l.id));
      for (const loc of localLogs) {
        if (!existingIds.has(loc.id)) {
          logs.push(loc);
        }
      }
    }
  } catch (e) {
    // fallback
  }

  logs.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return logs;
}

/**
 * Exclui um backup com segurança (isolado pelo usuário autenticado)
 */
export async function deleteBackupRecord(
  backupId: string,
  userEmail: string
): Promise<{ success: boolean; message: string }> {
  const authUid = checkIsSupabaseConfigured() ? await getAuthUserId() : null;
  const scopeId = authUid || userEmail;
  const currentBackups = await fetchBackupRecords(scopeId);
  if (currentBackups.length <= 1) {
    return {
      success: false,
      message: 'Operação bloqueada: não é permitido excluir o único backup disponível do sistema.',
    };
  }

  const target = currentBackups.find((b) => b.id === backupId);
  if (!target) {
    return { success: false, message: 'Backup não encontrado ou você não tem permissão para excluí-lo.' };
  }

  if (target.storage_path && checkIsSupabaseConfigured() && authUid && target.storage_path.startsWith(`${authUid}/`)) {
    try {
      await supabase.storage.from('backups').remove([target.storage_path]);
    } catch (err) {
      console.warn('Aviso ao remover arquivo do storage:', err);
    }
  }

  if (checkIsSupabaseConfigured() && authUid) {
    try {
      await supabase.from('backups').delete().eq('id', backupId).eq('created_by_user_id', authUid);
    } catch (err) {
      console.warn('Erro ao remover registro de backup do Supabase:', err);
    }
  }

  try {
    const storageKey = getScopedBackupKey(LOCAL_BACKUP_STORAGE_KEYS.BACKUP_RECORDS, scopeId);
    if (storageKey) {
      const updated = currentBackups.filter((b) => b.id !== backupId);
      localStorage.setItem(storageKey, JSON.stringify(updated));
    }
  } catch (e) {
    console.warn('Erro ao atualizar localStorage após exclusão:', e);
  }

  await addBackupLog({
    action: 'BACKUP_EXCLUIDO',
    backup_id: backupId,
    user_email: userEmail,
    status: 'SUCESSO',
    details: `Backup ${target.filename} (${(target.file_size / 1024).toFixed(1)} KB) excluído.`,
  });

  return { success: true, message: 'Backup excluído com sucesso.' };
}

/**
 * Helper para download seguro de arquivo de backup (seja blob local ou Storage privado)
 */
export async function downloadBackupFile(record: BackupRecord): Promise<void> {
  if (record.local_blob_url) {
    downloadBlob(record.local_blob_url, record.filename);
    return;
  }

  if (record.storage_path && checkIsSupabaseConfigured()) {
    try {
      const { data, error } = await supabase.storage
        .from('backups')
        .download(record.storage_path);

      if (error || !data) {
        throw new Error(error?.message || 'Falha ao baixar arquivo do armazenamento privado.');
      }

      downloadBlob(data, record.filename);
      return;
    } catch (err) {
      console.error('Erro ao baixar arquivo do storage:', err);
      throw err;
    }
  }

  throw new Error('Arquivo de backup não encontrado para download.');
}

export interface CreateBackupOptions {
  userEmail: string;
  backupType?: BackupType;
  password?: string;
  onProgress?: (step: string, percentage: number) => void;
  // Dados locais disponíveis no estado da aplicação para snapshot consistente
  dataSnapshot: {
    clients: ClientProfile[];
    loans: Loan[];
    cashTransactions: CashTransaction[];
    collectionLogs: CollectionLog[];
    auditLogs: AuditLog[];
    briqueProducts: BriqueProduct[];
    briqueSales: BriqueSale[];
    companySettings: CompanySettings;
    overdueSettings: OverdueSettings;
    notificationSettings?: NotificationSettings | null;
    notifications?: AppNotification[];
  };
}

/**
 * Cria um backup estruturado completo (.zip) com validação de hash SHA-256 e metadata.json
 */
export async function createStructuredBackup(options: CreateBackupOptions): Promise<{
  blob: Blob;
  filename: string;
  record: BackupRecord;
  checksum: string;
}> {
  const { userEmail, backupType = 'MANUAL', password, onProgress, dataSnapshot } = options;

  onProgress?.('Preparando estrutura do backup...', 5);
  await new Promise((r) => setTimeout(r, 80));

  // 1. Coletar dados reais (priorizando Supabase se conectado, ou fallback local)
  let clientsData = dataSnapshot.clients || [];
  let loansData = dataSnapshot.loans || [];
  let cashData = dataSnapshot.cashTransactions || [];
  let collectionsData = dataSnapshot.collectionLogs || [];
  let auditData = dataSnapshot.auditLogs || [];
  let briqueProductsData = dataSnapshot.briqueProducts || [];
  let briqueSalesData = dataSnapshot.briqueSales || [];
  let companyData = dataSnapshot.companySettings;
  let overdueData = dataSnapshot.overdueSettings;
  let notifSettingsData = dataSnapshot.notificationSettings;
  let notificationsData = dataSnapshot.notifications || [];
  let profilesData: any[] = [];
  let installmentsData: any[] = [];
  let remotePaymentsData: any[] = [];
  let backupOwnerUserId: string | undefined = undefined;

  // Se Supabase estiver conectado, buscar exclusivamente os registros pertencentes à conta autenticada
  if (checkIsSupabaseConfigured()) {
    try {
      const authUid = await getAuthUserId();
      if (authUid && isValidTenantUserId(authUid)) {
        backupOwnerUserId = authUid;
        onProgress?.('Coletando registros da conta autenticada...', 15);
        const [
          { data: rProfiles },
          { data: rClients },
          { data: rLoans },
          { data: rInstallments },
          { data: rPayments },
          { data: rCash },
          { data: rCollections },
          { data: rBriqueProd },
          { data: rBriqueSales },
          { data: rAudit },
          { data: rNotifSettings },
          { data: rNotifs },
        ] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', authUid),
          supabase.from('clients').select('*').eq('user_id', authUid),
          supabase.from('loans').select('*').eq('user_id', authUid),
          supabase.from('loan_installments').select('*').eq('user_id', authUid),
          supabase.from('payments').select('*').eq('user_id', authUid),
          supabase.from('cash_transactions').select('*').eq('user_id', authUid),
          supabase.from('collections').select('*').eq('user_id', authUid),
          supabase.from('brique_products').select('*').eq('user_id', authUid),
          supabase.from('brique_sales').select('*').eq('user_id', authUid),
          supabase.from('audit_logs').select('*').eq('user_id', authUid),
          supabase.from('notification_settings').select('*').eq('user_id', authUid).maybeSingle(),
          supabase.from('notifications').select('*').eq('user_id', authUid).limit(1000),
        ]);

        const activeOnly = <T extends Record<string, any>>(rows: T[]): T[] => rows.filter((r) => !r?.deleted_at);

        if (rProfiles) profilesData = rProfiles.filter((p: any) => p.id === authUid);
        if (rClients) clientsData = activeOnly(filterRecordsForOwner(rClients, authUid, { requireExplicitOwner: true }));
        if (rLoans) loansData = activeOnly(filterRecordsForOwner(rLoans, authUid, { requireExplicitOwner: true }));
        if (rInstallments) installmentsData = activeOnly(filterRecordsForOwner(rInstallments, authUid, { requireExplicitOwner: true }));
        if (rPayments) remotePaymentsData = activeOnly(filterRecordsForOwner(rPayments, authUid, { requireExplicitOwner: true }));
        if (rCash) cashData = activeOnly(filterRecordsForOwner(rCash, authUid, { requireExplicitOwner: true }));
        if (rCollections) collectionsData = activeOnly(filterRecordsForOwner(rCollections, authUid, { requireExplicitOwner: true }));
        if (rBriqueProd) briqueProductsData = filterRecordsForOwner(rBriqueProd, authUid, { requireExplicitOwner: true });
        if (rBriqueSales) briqueSalesData = filterRecordsForOwner(rBriqueSales, authUid, { requireExplicitOwner: true });
        if (rAudit) auditData = filterRecordsForOwner(rAudit, authUid, { requireExplicitOwner: true });
        if (rNotifSettings && rNotifSettings.user_id === authUid) notifSettingsData = rNotifSettings;
        if (rNotifs) notificationsData = activeOnly(filterRecordsForOwner(rNotifs, authUid, { requireExplicitOwner: true }));
      }
    } catch (err) {
      console.warn('Aviso na coleta remota do Supabase, usando snapshot local:', err);
    }
  }

  // Extrair parcelas dos empréstimos se não vieram separadas
  if (installmentsData.length === 0) {
    for (const loan of loansData) {
      if (loan.installments && loan.installments.length > 0) {
        for (const inst of loan.installments) {
          installmentsData.push({
            ...inst,
            loan_id: loan.id,
            ...(backupOwnerUserId ? { user_id: backupOwnerUserId } : {}),
          });
        }
      }
    }
  }

  onProgress?.('Coletando clientes e cadastros...', 30);
  await new Promise((r) => setTimeout(r, 60));

  onProgress?.('Coletando empréstimos e parcelas...', 45);
  await new Promise((r) => setTimeout(r, 60));

  onProgress?.('Coletando transações de caixa e Brique...', 60);
  await new Promise((r) => setTimeout(r, 60));

  // Coletar registros reais da tabela payments; sintetizar apenas para parcelas pagas sem registro correspondente
  const paymentsData: any[] = [...remotePaymentsData];
  const coveredInstallmentIds = new Set(
    remotePaymentsData
      .map((p: any) => (p.installment_id ? String(p.installment_id) : ''))
      .filter(Boolean)
  );
  for (const inst of installmentsData) {
    if (inst.paid_amount && inst.paid_amount > 0 && !coveredInstallmentIds.has(String(inst.id))) {
      paymentsData.push({
        id: `pmt_rec_${inst.id}`,
        loan_id: inst.loan_id,
        installment_id: inst.id,
        installment_number: inst.number,
        amount_paid: inst.paid_amount,
        fine_paid: inst.fine_paid_amount || 0,
        interest_paid: inst.interest_paid_amount || 0,
        payment_date: inst.paid_at || new Date().toISOString(),
        payment_method: 'PIX',
        ...(backupOwnerUserId ? { user_id: backupOwnerUserId } : {}),
      });
    }
  }

  onProgress?.('Validando integridade dos dados...', 75);
  await new Promise((r) => setTimeout(r, 60));

  const settingsPayload = { company: companyData, overdue: overdueData };
  const notifSettingsPayload = notifSettingsData || {};

  const recordCounts: BackupRecordCounts = {
    profiles: profilesData.length,
    clients: clientsData.length,
    loans: loansData.length,
    loan_installments: installmentsData.length,
    payments: paymentsData.length,
    collections: collectionsData.length,
    brique_products: briqueProductsData.length,
    brique_sales: briqueSalesData.length,
    cash_transactions: cashData.length,
    settings: companyData ? 1 : 0,
    notification_settings: notifSettingsData ? 1 : 0,
    notifications: notificationsData.length,
    audit_logs: auditData.length,
  };

  const totalRecords = Object.values(recordCounts).reduce((a, b) => a + b, 0);

  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const timeStr = now.toTimeString().slice(0, 5).replace(':', '-');
  const filename = `AlfaJuros_Backup_${dateStr}_${timeStr}.zip`;

  // 2. Calcular SHA-256 determinístico do payload consolidado
  const consolidatedPayload = JSON.stringify({
    clients: clientsData,
    loans: loansData,
    loan_installments: installmentsData,
    payments: paymentsData,
    collections: collectionsData,
    brique_products: briqueProductsData,
    brique_sales: briqueSalesData,
    cash_transactions: cashData,
    settings: settingsPayload,
    notification_settings: notifSettingsPayload,
    notifications: notificationsData,
    audit_logs: auditData,
  });

  const checksumSha256 = await generateSha256(consolidatedPayload);

  // 3. Montar metadata.json
  const metadata: BackupMetadata = {
    app: 'AlfaJuros',
    backup_version: 1,
    created_at: now.toISOString(),
    database_schema_version: '1.3.0',
    app_version: '1.0.0',
    total_records: totalRecords,
    checksum_sha256: checksumSha256,
    record_counts: recordCounts,
    created_by: userEmail,
    ...(backupOwnerUserId ? { created_by_user_id: backupOwnerUserId } : {}),
    included_tables: [
      'profiles',
      'clients',
      'loans',
      'loan_installments',
      'payments',
      'collections',
      'brique_products',
      'brique_sales',
      'cash_transactions',
      'settings',
      'notification_settings',
      'notifications',
      'audit_logs',
    ],
    is_encrypted: Boolean(password && password.trim().length > 0),
  };

  onProgress?.('Empacotando arquivo ZIP e calculando hash SHA-256...', 85);
  await new Promise((r) => setTimeout(r, 80));

  // 4. Criar o arquivo ZIP via JSZip
  const zip = new JSZip();

  // Se houver senha, criptografar todas as tabelas do payload consolidado
  if (password && password.trim().length > 0) {
    const encryptedProfiles = await encryptBackupData(JSON.stringify(profilesData), password);
    const encryptedClients = await encryptBackupData(JSON.stringify(clientsData), password);
    const encryptedLoans = await encryptBackupData(JSON.stringify(loansData), password);
    const encryptedInsts = await encryptBackupData(JSON.stringify(installmentsData), password);
    const encryptedPayments = await encryptBackupData(JSON.stringify(paymentsData), password);
    const encryptedCollections = await encryptBackupData(JSON.stringify(collectionsData), password);
    const encryptedBriqueProducts = await encryptBackupData(JSON.stringify(briqueProductsData), password);
    const encryptedBriqueSales = await encryptBackupData(JSON.stringify(briqueSalesData), password);
    const encryptedCash = await encryptBackupData(JSON.stringify(cashData), password);
    const encryptedSettings = await encryptBackupData(JSON.stringify(settingsPayload), password);
    const encryptedNotifSettings = await encryptBackupData(JSON.stringify(notifSettingsPayload), password);
    const encryptedNotifications = await encryptBackupData(JSON.stringify(notificationsData), password);
    const encryptedAudit = await encryptBackupData(JSON.stringify(auditData), password);

    zip.file('metadata.json', JSON.stringify(metadata, null, 2));
    zip.file('profiles.enc.json', JSON.stringify(encryptedProfiles, null, 2));
    zip.file('clients.enc.json', JSON.stringify(encryptedClients, null, 2));
    zip.file('loans.enc.json', JSON.stringify(encryptedLoans, null, 2));
    zip.file('loan_installments.enc.json', JSON.stringify(encryptedInsts, null, 2));
    zip.file('payments.enc.json', JSON.stringify(encryptedPayments, null, 2));
    zip.file('collections.enc.json', JSON.stringify(encryptedCollections, null, 2));
    zip.file('brique_products.enc.json', JSON.stringify(encryptedBriqueProducts, null, 2));
    zip.file('brique_sales.enc.json', JSON.stringify(encryptedBriqueSales, null, 2));
    zip.file('cash_transactions.enc.json', JSON.stringify(encryptedCash, null, 2));
    zip.file('settings.enc.json', JSON.stringify(encryptedSettings, null, 2));
    zip.file('notification_settings.enc.json', JSON.stringify(encryptedNotifSettings, null, 2));
    zip.file('notifications.enc.json', JSON.stringify(encryptedNotifications, null, 2));
    zip.file('audit_logs.enc.json', JSON.stringify(encryptedAudit, null, 2));
  } else {
    // Exportação em texto claro padronizada
    zip.file('metadata.json', JSON.stringify(metadata, null, 2));
    zip.file('profiles.json', JSON.stringify(profilesData, null, 2));
    zip.file('clients.json', JSON.stringify(clientsData, null, 2));
    zip.file('loans.json', JSON.stringify(loansData, null, 2));
    zip.file('loan_installments.json', JSON.stringify(installmentsData, null, 2));
    zip.file('payments.json', JSON.stringify(paymentsData, null, 2));
    zip.file('collections.json', JSON.stringify(collectionsData, null, 2));
    zip.file('brique_products.json', JSON.stringify(briqueProductsData, null, 2));
    zip.file('brique_sales.json', JSON.stringify(briqueSalesData, null, 2));
    zip.file('cash_transactions.json', JSON.stringify(cashData, null, 2));
    zip.file('settings.json', JSON.stringify(settingsPayload, null, 2));
    zip.file('notification_settings.json', JSON.stringify(notifSettingsPayload, null, 2));
    zip.file('notifications.json', JSON.stringify(notificationsData, null, 2));
    zip.file('audit_logs.json', JSON.stringify(auditData, null, 2));
  }

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  onProgress?.('Enviando para o armazenamento seguro...', 95);

  let storagePath: string | undefined = undefined;
  // Se Supabase Storage estiver disponível, enviar para o bucket privado 'backups' isolado por pasta do usuário
  if (checkIsSupabaseConfigured()) {
    try {
      const currentUid = backupOwnerUserId || (await getAuthUserId());
      if (currentUid) {
        const path = `${currentUid}/${filename}`;
        const { error: upErr } = await supabase.storage
          .from('backups')
          .upload(path, zipBlob, { contentType: 'application/zip', upsert: true });

        if (!upErr) {
          storagePath = path;
        }
      }
    } catch (err) {
      console.warn('Aviso: bucket de storage não acessível no momento, backup salvo localmente.', err);
    }
  }

  const backupId = `bkp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const localBlobUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(zipBlob)
      : undefined;

  const backupRecord: BackupRecord = {
    id: backupId,
    filename,
    file_size: zipBlob.size,
    storage_path: storagePath,
    checksum_sha256: checksumSha256,
    total_records: totalRecords,
    record_counts: recordCounts,
    status: 'CONCLUIDO',
    backup_type: backupType,
    created_by_email: userEmail,
    ...(backupOwnerUserId ? { created_by_user_id: backupOwnerUserId } : {}),
    is_encrypted: Boolean(password && password.trim().length > 0),
    metadata,
    created_at: now.toISOString(),
    local_blob_url: localBlobUrl,
  };

  // Salvar registro no catálogo
  await saveBackupRecord(backupRecord);

  // Registrar nos logs
  await addBackupLog({
    action: backupType === 'AUTOMATICO' ? 'BACKUP_AUTOMATICO' : 'BACKUP_CRIADO',
    backup_id: backupId,
    user_email: userEmail,
    status: 'SUCESSO',
    details: `Backup manual ${filename} criado com sucesso (${totalRecords} registros, ${(zipBlob.size / 1024).toFixed(1)} KB).`,
    metadata: { record_counts: recordCounts },
  });

  onProgress?.('Backup concluído com sucesso!', 100);

  return {
    blob: zipBlob,
    filename,
    record: backupRecord,
    checksum: checksumSha256,
  };
}

/**
 * Valida minuciosamente um arquivo de backup sem alterar o banco de dados
 */
export async function verifyBackupFile(
  fileOrBlob: File | Blob,
  password?: string
): Promise<BackupVerificationResult> {
  const result: BackupVerificationResult = {
    is_valid: false,
    filename: (fileOrBlob as File).name || 'arquivo_backup.zip',
    checksum_matches: false,
    calculated_checksum: '',
    expected_checksum: '',
    metadata: null,
    tables_found: [],
    missing_tables: [],
    records_breakdown: {},
    foreign_key_validation: {
      passed: true,
      orphaned_records: {},
      warnings: [],
      errors: [],
    },
    errors: [],
    warnings: [],
  };

  try {
    const zip = new JSZip();
    const rawZipBytes =
      typeof (fileOrBlob as Blob).arrayBuffer === 'function'
        ? await (fileOrBlob as Blob).arrayBuffer()
        : fileOrBlob;
    const zipContent = await zip.loadAsync(rawZipBytes as any);

    // 1. Verificar se existe metadata.json
    const metadataFile = zipContent.file('metadata.json');
    if (!metadataFile) {
      result.errors.push('Arquivo metadata.json ausente no pacote ZIP.');
      return result;
    }

    const metadataText = await metadataFile.async('text');
    let metadata: BackupMetadata;
    try {
      metadata = JSON.parse(metadataText);
      result.metadata = metadata;
      result.expected_checksum = metadata.checksum_sha256 || '';
    } catch (e) {
      result.errors.push('metadata.json inválido ou corrompido.');
      return result;
    }

    if (metadata.app !== 'AlfaJuros' && metadata.app !== 'ForteCred') {
      result.errors.push(`Identificador da aplicação inválido (${metadata.app}). Esperado: AlfaJuros ou ForteCred.`);
      return result;
    }

    // 2. Extrair dados das tabelas
    const parsedData: Record<string, any[]> = {};
    const rawTables: Record<string, any> = {};
    const isEncrypted = Boolean(metadata.is_encrypted);
    const objectTables = new Set(['settings', 'notification_settings']);

    const expectedFiles = [
      'clients.json',
      'loans.json',
      'loan_installments.json',
      'payments.json',
      'collections.json',
      'brique_products.json',
      'brique_sales.json',
      'cash_transactions.json',
      'settings.json',
      'notification_settings.json',
      'notifications.json',
      'audit_logs.json',
    ];

    const optionalTables = new Set(['notification_settings', 'notifications']);

    for (const fileName of expectedFiles) {
      const tableName = fileName.replace('.json', '');
      const plainEntry = zipContent.file(fileName);
      const encEntry = zipContent.file(`${tableName}.enc.json`);

      if (isEncrypted && plainEntry && !encEntry) {
        result.errors.push(`Inconsistência de segurança: metadata indica backup criptografado, mas ${fileName} está em texto claro.`);
      }

      if (plainEntry) {
        result.tables_found.push(tableName);
        const text = await plainEntry.async('text');
        try {
          const parsed = JSON.parse(text);
          rawTables[tableName] = parsed;
          if (objectTables.has(tableName)) {
            parsedData[tableName] = parsed && typeof parsed === 'object' ? [parsed] : [];
            const hasContent = parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0;
            result.records_breakdown[tableName] = hasContent ? 1 : 0;
          } else {
            if (!Array.isArray(parsed)) {
              result.errors.push(`Estrutura inválida na tabela ${tableName}: esperado array JSON.`);
              parsedData[tableName] = [];
            } else {
              parsedData[tableName] = parsed;
              result.records_breakdown[tableName] = parsed.length;
            }
          }
        } catch (err) {
          result.errors.push(`Erro ao processar JSON da tabela ${tableName}.`);
        }
      } else if (encEntry) {
        result.tables_found.push(tableName);
        if (!password) {
          result.warnings.push(`Tabela ${tableName} está criptografada. Forneça a senha para auditoria completa.`);
        } else {
          try {
            const encText = await encEntry.async('text');
            const encPayload = JSON.parse(encText);
            const decryptedText = await decryptBackupData(encPayload, password);
            const parsed = JSON.parse(decryptedText);
            rawTables[tableName] = parsed;
            if (objectTables.has(tableName)) {
              parsedData[tableName] = parsed && typeof parsed === 'object' ? [parsed] : [];
              const hasContent = parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0;
              result.records_breakdown[tableName] = hasContent ? 1 : 0;
            } else {
              if (!Array.isArray(parsed)) {
                result.errors.push(`Estrutura inválida na tabela ${tableName}: esperado array JSON.`);
                parsedData[tableName] = [];
              } else {
                parsedData[tableName] = parsed;
                result.records_breakdown[tableName] = parsed.length;
              }
            }
          } catch (err) {
            result.errors.push(`Senha incorreta ou erro ao descriptografar ${tableName}.`);
          }
        }
      } else if (!optionalTables.has(tableName)) {
        result.missing_tables.push(tableName);
        result.errors.push(`Arquivo obrigatório ausente no pacote de backup: ${tableName}.`);
      }
    }

    // 3. Validar integridade referencial (Foreign Keys)
    const clientsList = parsedData['clients'] || [];
    const loansList = parsedData['loans'] || [];
    const instsList = parsedData['loan_installments'] || [];
    const paymentsList = parsedData['payments'] || [];
    const briqueProductsList = parsedData['brique_products'] || [];
    const briqueSalesList = parsedData['brique_sales'] || [];

    const clientIds = new Set(clientsList.map((c) => String(c.id)));
    const loanIds = new Set(loansList.map((l) => String(l.id)));
    const instIds = new Set(instsList.map((i) => String(i.id)));
    const briqueProductIds = new Set(briqueProductsList.map((p) => String(p.id)));

    // Empréstimos -> Clientes
    let orphanedLoans = 0;
    for (const loan of loansList) {
      if (loan.client_id && !clientIds.has(String(loan.client_id))) {
        orphanedLoans++;
      }
    }
    if (orphanedLoans > 0) {
      result.foreign_key_validation.orphaned_records['loans_without_client'] = orphanedLoans;
      result.foreign_key_validation.warnings.push(
        `${orphanedLoans} empréstimo(s) fazem referência a cliente(s) não presentes no pacote.`
      );
    }

    // Parcelas -> Empréstimos
    let orphanedInsts = 0;
    for (const inst of instsList) {
      if (inst.loan_id && !loanIds.has(String(inst.loan_id))) {
        orphanedInsts++;
      }
    }
    if (orphanedInsts > 0) {
      result.foreign_key_validation.orphaned_records['installments_without_loan'] = orphanedInsts;
      result.foreign_key_validation.errors.push(
        `${orphanedInsts} parcela(s) fazem referência a empréstimo(s) inexistente(s).`
      );
      result.foreign_key_validation.passed = false;
    }

    // Pagamentos -> Empréstimos e Parcelas
    let orphanedPayments = 0;
    for (const pmt of paymentsList) {
      const missingLoan = !pmt.loan_id || !loanIds.has(String(pmt.loan_id));
      const missingInst = pmt.installment_id && instIds.size > 0 && !instIds.has(String(pmt.installment_id));
      if (missingLoan || missingInst) {
        orphanedPayments++;
      }
    }
    if (orphanedPayments > 0) {
      result.foreign_key_validation.orphaned_records['payments_without_loan_or_installment'] = orphanedPayments;
      result.foreign_key_validation.errors.push(
        `${orphanedPayments} pagamento(s) fazem referência a empréstimo/parcela inexistente.`
      );
      result.foreign_key_validation.passed = false;
    }

    // Vendas Brique -> Produtos Brique
    let orphanedSales = 0;
    for (const sale of briqueSalesList) {
      if (sale.product_id && !briqueProductIds.has(String(sale.product_id))) {
        orphanedSales++;
      }
    }
    if (orphanedSales > 0) {
      result.foreign_key_validation.orphaned_records['sales_without_product'] = orphanedSales;
      result.foreign_key_validation.warnings.push(
        `${orphanedSales} venda(s) do Brique fazem referência a produto(s) não presentes no pacote.`
      );
    }

    // 4. Validação real e estrita do Checksum SHA-256 (sem atalhos por tamanho de string)
    const hasValidExpectedHashFormat = /^[a-f0-9]{64}$/i.test(result.expected_checksum);
    if (!hasValidExpectedHashFormat) {
      result.checksum_matches = false;
      result.errors.push('Checksum SHA-256 ausente ou malformado no metadata.json.');
    } else if (isEncrypted && !password) {
      result.checksum_matches = false;
      result.errors.push('Backup criptografado: forneça a senha para descriptografar e validar o hash SHA-256.');
    } else if (result.errors.length === 0) {
      const recalculatedPayload = JSON.stringify({
        clients: rawTables['clients'] ?? [],
        loans: rawTables['loans'] ?? [],
        loan_installments: rawTables['loan_installments'] ?? [],
        payments: rawTables['payments'] ?? [],
        collections: rawTables['collections'] ?? [],
        brique_products: rawTables['brique_products'] ?? [],
        brique_sales: rawTables['brique_sales'] ?? [],
        cash_transactions: rawTables['cash_transactions'] ?? [],
        settings: rawTables['settings'] ?? {},
        notification_settings:
          'notification_settings' in rawTables ? rawTables['notification_settings'] : undefined,
        notifications: rawTables['notifications'] ?? [],
        audit_logs: rawTables['audit_logs'] ?? [],
      });

      result.calculated_checksum = await generateSha256(recalculatedPayload);
      result.checksum_matches =
        result.calculated_checksum.toLowerCase() === result.expected_checksum.toLowerCase();

      if (!result.checksum_matches) {
        result.errors.push(
          'Falha de integridade: o hash SHA-256 calculado diverge do registrado no metadata.json (arquivo corrompido ou adulterado).'
        );
      }
    }

    result.is_valid =
      result.errors.length === 0 &&
      result.checksum_matches &&
      result.foreign_key_validation.passed;
    return result;
  } catch (error) {
    result.errors.push(`Falha ao ler o arquivo de backup: ${(error as Error).message}`);
    return result;
  }
}

export interface RestoreOptions {
  fileOrBlob: File | Blob;
  userEmail: string;
  password?: string;
  selectedTables?: string[]; // Para restauração parcial
  allowCrossAccountImport?: boolean;
  dataSnapshotForPreBackup: CreateBackupOptions['dataSnapshot'];
  onProgress?: (step: string, percentage: number) => void;
}

/**
 * Executa a restauração completa ou parcial segura com verificação prévia de SHA-256,
 * validação de propriedade multi-tenant, ordem estrita de FKs e snapshot pré-operação.
 */
export async function restoreBackup(options: RestoreOptions): Promise<{
  success: boolean;
  message: string;
  restoredCounts: Record<string, number>;
  preRestoreBackupId?: string;
  restoredData?: {
    clients?: ClientProfile[];
    loans?: Loan[];
    payments?: any[];
    cashTransactions?: CashTransaction[];
    collectionLogs?: CollectionLog[];
    auditLogs?: AuditLog[];
    briqueProducts?: BriqueProduct[];
    briqueSales?: BriqueSale[];
    companySettings?: CompanySettings;
    overdueSettings?: OverdueSettings;
  };
}> {
  const {
    fileOrBlob,
    userEmail,
    password,
    selectedTables,
    allowCrossAccountImport = false,
    dataSnapshotForPreBackup,
    onProgress,
  } = options;

  try {
    // 0. Validar sessão autenticada do proprietário pessoal quando o Supabase está configurado
    const authRestoreUid = checkIsSupabaseConfigured() ? await getAuthUserId() : null;
    if (checkIsSupabaseConfigured() && !isValidTenantUserId(authRestoreUid)) {
      throw new Error('Sessão autenticada obrigatória para restaurar um backup.');
    }

    // 1. Verificar integridade criptográfica SHA-256 e FKs ANTES de qualquer alteração
    onProgress?.('Verificando integridade SHA-256 e consistência do pacote...', 8);
    const verification = await verifyBackupFile(fileOrBlob, password);
    if (!verification.is_valid || !verification.checksum_matches) {
      const detail =
        verification.errors[0] ||
        verification.foreign_key_validation.errors[0] ||
        'Checksum SHA-256 inválido ou estrutura corrompida.';
      throw new Error(`Pacote reprovado na verificação de integridade: ${detail}`);
    }

    const metadata = verification.metadata!;
    if (
      authRestoreUid &&
      metadata.created_by_user_id &&
      metadata.created_by_user_id !== authRestoreUid &&
      !allowCrossAccountImport
    ) {
      throw new Error(
        'Bloqueio de segurança multi-tenant: este backup foi gerado por outra conta e não pode sobrescrever dados desta conta.'
      );
    }

    onProgress?.('Lendo entidades do pacote verificado...', 18);
    const zip = new JSZip();
    const rawRestoreBytes =
      typeof (fileOrBlob as Blob).arrayBuffer === 'function'
        ? await (fileOrBlob as Blob).arrayBuffer()
        : fileOrBlob;
    const zipContent = await zip.loadAsync(rawRestoreBytes as any);

    const extractTable = async (tableName: string): Promise<any[]> => {
      const plain = zipContent.file(`${tableName}.json`);
      const enc = zipContent.file(`${tableName}.enc.json`);

      if (plain) {
        const text = await plain.async('text');
        const parsed = JSON.parse(text);
        return Array.isArray(parsed) ? parsed : [parsed];
      } else if (enc) {
        if (!password) {
          throw new Error(`A tabela ${tableName} está criptografada. Insira a senha do backup.`);
        }
        const encText = await enc.async('text');
        const encPayload = JSON.parse(encText);
        const decryptedText = await decryptBackupData(encPayload, password);
        const parsed = JSON.parse(decryptedText);
        return Array.isArray(parsed) ? parsed : [parsed];
      }
      return [];
    };

    const isAll = !selectedTables || selectedTables.length === 0 || selectedTables.includes('ALL');
    const shouldRestore = (table: string) => isAll || selectedTables.includes(table);

    const clientsRaw = shouldRestore('clients') ? await extractTable('clients') : [];
    const loansRaw = shouldRestore('loans') ? await extractTable('loans') : [];
    const installmentsRaw = shouldRestore('loan_installments') ? await extractTable('loan_installments') : [];
    const paymentsRaw = shouldRestore('payments') ? await extractTable('payments') : [];
    const cashRaw = shouldRestore('cash_transactions') ? await extractTable('cash_transactions') : [];
    const collectionsRaw = shouldRestore('collections') ? await extractTable('collections') : [];
    const briqueProductsRaw = shouldRestore('brique_products') ? await extractTable('brique_products') : [];
    const briqueSalesRaw = shouldRestore('brique_sales') ? await extractTable('brique_sales') : [];
    const settingsRaw = shouldRestore('settings') ? await extractTable('settings') : [];
    const auditRaw = shouldRestore('audit_logs') ? await extractTable('audit_logs') : [];

    // Validar que nenhum registro interno pertence a outro user_id (outra conta pessoal)
    if (authRestoreUid && !allowCrossAccountImport) {
      const allExtractedRows = [
        ...clientsRaw,
        ...loansRaw,
        ...installmentsRaw,
        ...paymentsRaw,
        ...cashRaw,
        ...collectionsRaw,
        ...briqueProductsRaw,
        ...briqueSalesRaw,
        ...auditRaw,
      ];
      const foreignRow = allExtractedRows.find(
        (row: any) => row && typeof row.user_id === 'string' && row.user_id.trim() !== '' && row.user_id !== authRestoreUid
      );
      if (foreignRow) {
        throw new Error(
          'Bloqueio de segurança: foram detectados registros pertencentes a outro user_id dentro do pacote.'
        );
      }
    }

    // 2. Validação estrita de dependências na restauração parcial
    if (!isAll) {
      if (shouldRestore('payments') && !shouldRestore('loans') && loansRaw.length === 0) {
        const existingLoans = dataSnapshotForPreBackup.loans || [];
        if (existingLoans.length === 0) {
          throw new Error('Não é possível restaurar pagamentos sem restaurar ou possuir empréstimos cadastrados.');
        }
      }
      if (shouldRestore('brique_sales') && !shouldRestore('brique_products') && briqueProductsRaw.length === 0) {
        const existingProducts = dataSnapshotForPreBackup.briqueProducts || [];
        if (existingProducts.length === 0) {
          throw new Error('Não é possível restaurar vendas do Brique sem restaurar ou possuir produtos cadastrados.');
        }
      }
    }

    // 3. Criar ponto de restauração automático (Pré-Operação) antes de aplicar mutações
    onProgress?.('Criando backup de segurança do estado atual (Ponto de Restauração)...', 30);
    const preBackupResult = await createStructuredBackup({
      userEmail,
      backupType: 'PRE_OPERACAO',
      dataSnapshot: dataSnapshotForPreBackup,
    });

    const assertUpsertOk = (tableLabel: string, error: any) => {
      if (error) {
        throw new Error(`Falha ao gravar ${tableLabel} no banco: ${error.message || JSON.stringify(error)}`);
      }
    };

    const bindPersonalOwner = <T extends Record<string, any>>(row: T): T => {
      const next: any = { ...row };
      delete next.company_id;
      if (authRestoreUid) {
        next.user_id = authRestoreUid;
      }
      return next;
    };

    const bindTenantAndCompany = bindPersonalOwner;

    const upsertWithCompanyGuard = async (tableName: string, payload: any) => {
      let { error } = await supabase.from(tableName).upsert(payload, { onConflict: 'id' });
      if (isMissingSpecificColumnError(error, 'company_id')) {
        if (Array.isArray(payload)) {
          const stripped = payload.map(({ company_id: _omitted, ...rest }) => rest);
          const retry = await supabase.from(tableName).upsert(stripped, { onConflict: 'id' });
          error = retry.error;
        } else if (payload && typeof payload === 'object') {
          const { company_id: _omitted, ...stripped } = payload;
          const retry = await supabase.from(tableName).upsert(stripped, { onConflict: 'id' });
          error = retry.error;
        }
      }
      return { error };
    };

    // 4. Aplicar restauração na ordem estrita de Foreign Keys:
    // clients -> loans -> loan_installments -> payments -> brique_products -> brique_sales -> cash_transactions -> collections -> settings -> audit_logs
    onProgress?.('Aplicando restauração de clientes e contatos...', 45);

    const restoredClients: ClientProfile[] = clientsRaw.map((c: any) =>
      bindTenantAndCompany({
        ...c,
        credit_limit: safeNumber(c.credit_limit, 10000),
        monthly_income: safeNumber(c.monthly_income, 0),
        internal_score: safeNumber(c.internal_score, 750),
        risk_class: c.risk_class || 'BAIXO_RISCO',
        status: c.status || 'ATIVO',
        created_at: c.created_at || new Date().toISOString(),
      })
    );

    if (shouldRestore('clients') && checkIsSupabaseConfigured() && authRestoreUid && restoredClients.length > 0) {
      for (const client of stampRecordsWithOwner(restoredClients as any[], authRestoreUid).map(bindTenantAndCompany)) {
        const { error } = await upsertWithCompanyGuard('clients', client);
        assertUpsertOk('clientes', error);
      }
    }

    onProgress?.('Aplicando restauração de empréstimos, parcelas e pagamentos...', 62);

    const instsByLoanId = new Map<string, any[]>();
    for (const inst of installmentsRaw) {
      const list = instsByLoanId.get(inst.loan_id) || [];
      list.push(bindTenantAndCompany(inst));
      instsByLoanId.set(inst.loan_id, list);
    }

    const restoredLoans: Loan[] = loansRaw.map((l: any) => {
      const myInsts = (instsByLoanId.get(l.id) || l.installments || []).map((inst: any) =>
        bindTenantAndCompany(inst)
      );
      return bindTenantAndCompany({
        ...l,
        requested_amount: safeNumber(l.requested_amount, 0),
        released_amount: safeNumber(l.released_amount, 0),
        interest_rate: safeNumber(l.interest_rate, 0),
        months: safeNumber(l.months, 1),
        total_payable: safeNumber(l.total_payable, 0),
        monthly_payment: safeNumber(l.monthly_payment, 0),
        overdue_daily_fine: safeNumber(l.overdue_daily_fine, 10),
        overdue_monthly_interest: safeNumber(l.overdue_monthly_interest, 35),
        installments: myInsts,
      });
    });

    if (shouldRestore('loans') && checkIsSupabaseConfigured() && authRestoreUid && restoredLoans.length > 0) {
      for (const loan of restoredLoans) {
        const { installments, ...cleanLoan } = loan;
        const { error: loanErr } = await upsertWithCompanyGuard(
          'loans',
          bindTenantAndCompany({ ...cleanLoan, user_id: authRestoreUid })
        );
        assertUpsertOk('empréstimos', loanErr);
        if (installments && installments.length > 0) {
          const { error: instErr } = await upsertWithCompanyGuard(
            'loan_installments',
            stampRecordsWithOwner(installments as any[], authRestoreUid).map(bindTenantAndCompany)
          );
          assertUpsertOk('parcelas de empréstimos', instErr);
        }
      }
    } else if (
      shouldRestore('loan_installments') &&
      !shouldRestore('loans') &&
      checkIsSupabaseConfigured() &&
      authRestoreUid &&
      installmentsRaw.length > 0
    ) {
      const { error: instErr } = await upsertWithCompanyGuard(
        'loan_installments',
        stampRecordsWithOwner(installmentsRaw, authRestoreUid).map(bindTenantAndCompany)
      );
      assertUpsertOk('parcelas de empréstimos', instErr);
    }

    // Restaurar tabela payments respeitando FKs de loans e loan_installments
    const validLoanIds = new Set<string>([
      ...restoredLoans.map((l) => String(l.id)),
      ...(dataSnapshotForPreBackup.loans || []).map((l) => String(l.id)),
    ]);
    const validInstIds = new Set<string>([
      ...installmentsRaw.map((i: any) => String(i.id)),
      ...restoredLoans.flatMap((l) => (l.installments || []).map((i) => String(i.id))),
      ...(dataSnapshotForPreBackup.loans || []).flatMap((l) => (l.installments || []).map((i) => String(i.id))),
    ]);

    const restoredPayments = paymentsRaw.map((p: any) => {
      if (!p.loan_id || !validLoanIds.has(String(p.loan_id))) {
        throw new Error(`Pagamento ${p.id || ''} referencia empréstimo inexistente (${p.loan_id || 'vazio'}).`);
      }
      if (p.installment_id && validInstIds.size > 0 && !validInstIds.has(String(p.installment_id))) {
        throw new Error(`Pagamento ${p.id || ''} referencia parcela inexistente (${p.installment_id}).`);
      }
      const amtPaid = safeNumber(p.amount_paid ?? p.amount, 0);
      return bindTenantAndCompany({
        id: p.id || `pmt_rest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        loan_id: p.loan_id,
        installment_id: p.installment_id || null,
        installment_number: p.installment_number ?? 1,
        receipt_number: p.receipt_number || null,
        contract_number: p.contract_number || null,
        client_name: p.client_name || null,
        amount_paid: amtPaid,
        principal_paid: safeNumber(p.principal_paid, amtPaid),
        fine_paid: safeNumber(p.fine_paid, 0),
        interest_paid: safeNumber(p.interest_paid, 0),
        payment_method: p.payment_method || 'PIX',
        payment_date: p.payment_date || new Date().toISOString(),
        notes: p.notes || null,
      });
    });

    if (shouldRestore('payments') && checkIsSupabaseConfigured() && authRestoreUid && restoredPayments.length > 0) {
      for (const pmt of stampRecordsWithOwner(restoredPayments, authRestoreUid).map(bindTenantAndCompany)) {
        const { error: pmtErr } = await upsertWithCompanyGuard('payments', pmt);
        assertUpsertOk('pagamentos', pmtErr);
      }
    }

    onProgress?.('Aplicando restauração de Brique, Caixa e Cobranças...', 82);

    const isUuidSyntaxDbError = (err: any): boolean => {
      if (!err) return false;
      return String(err.code || '') === '22P02' || /invalid input syntax for type uuid/i.test(String(err.message || ''));
    };

    const briqueProductIdRemap = new Map<string, string>();
    const briqueSaleIdRemap = new Map<string, string>();

    const restoredBriqueProducts: BriqueProduct[] = briqueProductsRaw.map((p: any) => {
      const preservedId = typeof p.id === 'string' && p.id.trim().length > 0 ? p.id.trim() : ensureUuid(p.id);
      return bindTenantAndCompany({
        ...p,
        id: preservedId,
        quantity: safeNumber(p.quantity, 1),
        stock_quantity: safeNumber(p.stock_quantity, 1),
        sold_quantity: safeNumber(p.sold_quantity, 0),
        unit_purchase_price: safeNumber(p.unit_purchase_price, 0),
        total_cost: safeNumber(p.total_cost, 0),
        unit_real_cost: safeNumber(p.unit_real_cost, 0),
        target_unit_sale_price: safeNumber(p.target_unit_sale_price, 0),
        profit_margin_percent: safeNumber(p.profit_margin_percent, 0),
      });
    });

    if (shouldRestore('brique_products') && checkIsSupabaseConfigured() && authRestoreUid && restoredBriqueProducts.length > 0) {
      const ownedProds = stampRecordsWithOwner(restoredBriqueProducts as any[], authRestoreUid).map(bindTenantAndCompany);
      for (let idx = 0; idx < ownedProds.length; idx++) {
        const prod = ownedProds[idx];
        let { error } = await upsertWithCompanyGuard('brique_products', prod);
        if (isUuidSyntaxDbError(error)) {
          const fallbackUuid = ensureUuid(prod.id);
          briqueProductIdRemap.set(String(prod.id), fallbackUuid);
          restoredBriqueProducts[idx] = { ...restoredBriqueProducts[idx], id: fallbackUuid };
          const retryRes = await upsertWithCompanyGuard('brique_products', { ...prod, id: fallbackUuid });
          error = retryRes.error;
        }
        assertUpsertOk('produtos Brique', error);
      }
    }

    const restoredBriqueSales: BriqueSale[] = briqueSalesRaw.map((s: any) => {
      const preservedSaleId = typeof s.id === 'string' && s.id.trim().length > 0 ? s.id.trim() : ensureUuid(s.id);
      const rawProdId = typeof s.product_id === 'string' && s.product_id.trim().length > 0 ? s.product_id.trim() : s.product_id;
      const mappedProdId = rawProdId ? briqueProductIdRemap.get(String(rawProdId)) || rawProdId : rawProdId;
      return bindTenantAndCompany({
        ...s,
        id: preservedSaleId,
        product_id: mappedProdId,
        quantity_sold: safeNumber(s.quantity_sold, 1),
        unit_sale_price: safeNumber(s.unit_sale_price, 0),
        total_revenue: safeNumber(s.total_revenue, 0),
        gross_profit: safeNumber(s.gross_profit, 0),
        net_profit: safeNumber(s.net_profit, 0),
      });
    });

    if (shouldRestore('brique_sales') && checkIsSupabaseConfigured() && authRestoreUid && restoredBriqueSales.length > 0) {
      const ownedSales = stampRecordsWithOwner(restoredBriqueSales as any[], authRestoreUid).map(bindTenantAndCompany);
      for (let idx = 0; idx < ownedSales.length; idx++) {
        const sale = ownedSales[idx];
        let { error } = await upsertWithCompanyGuard('brique_sales', sale);
        if (isUuidSyntaxDbError(error)) {
          const fallbackSaleUuid = ensureUuid(sale.id);
          const fallbackProdUuid = sale.product_id ? ensureUuid(sale.product_id) : sale.product_id;
          briqueSaleIdRemap.set(String(sale.id), fallbackSaleUuid);
          restoredBriqueSales[idx] = {
            ...restoredBriqueSales[idx],
            id: fallbackSaleUuid,
            product_id: fallbackProdUuid,
          };
          const retryRes = await upsertWithCompanyGuard('brique_sales', {
            ...sale,
            id: fallbackSaleUuid,
            product_id: fallbackProdUuid,
          });
          error = retryRes.error;
        }
        assertUpsertOk('vendas Brique', error);
      }
    }

    const restoredCash: CashTransaction[] = cashRaw.map((c: any) =>
      bindTenantAndCompany({
        ...c,
        ...(c.product_id && briqueProductIdRemap.has(String(c.product_id))
          ? { product_id: briqueProductIdRemap.get(String(c.product_id)) }
          : {}),
        ...(c.sale_id && briqueSaleIdRemap.has(String(c.sale_id))
          ? { sale_id: briqueSaleIdRemap.get(String(c.sale_id)) }
          : {}),
        amount: safeNumber(c.amount, 0),
        date: c.date || new Date().toISOString(),
      })
    );

    if (shouldRestore('cash_transactions') && checkIsSupabaseConfigured() && authRestoreUid && restoredCash.length > 0) {
      for (const tx of stampRecordsWithOwner(restoredCash as any[], authRestoreUid).map(bindTenantAndCompany)) {
        const { error } = await upsertWithCompanyGuard('cash_transactions', tx);
        assertUpsertOk('fluxo de caixa', error);
      }
    }

    const restoredCollections: CollectionLog[] = collectionsRaw.map((col: any) => bindTenantAndCompany({ ...col }));

    if (shouldRestore('collections') && checkIsSupabaseConfigured() && authRestoreUid && restoredCollections.length > 0) {
      for (const col of stampRecordsWithOwner(restoredCollections as any[], authRestoreUid).map(bindTenantAndCompany)) {
        const { error } = await upsertWithCompanyGuard('collections', col);
        assertUpsertOk('histórico de cobranças', error);
      }
    }

    const restoredAuditLogs: AuditLog[] = auditRaw.map((aud: any) =>
      bindTenantAndCompany({
        ...aud,
        id: ensureUuid(aud.id),
      })
    );

    if (shouldRestore('audit_logs') && checkIsSupabaseConfigured() && authRestoreUid && restoredAuditLogs.length > 0) {
      for (const aud of stampRecordsWithOwner(restoredAuditLogs as any[], authRestoreUid).map(bindTenantAndCompany)) {
        const { error } = await upsertWithCompanyGuard('audit_logs', aud);
        assertUpsertOk('logs de auditoria', error);
      }
    }

    // Configurações (persiste também em public.settings no Supabase quando autenticado — P-05)
    let companySettings: CompanySettings | undefined = undefined;
    let overdueSettings: OverdueSettings | undefined = undefined;
    if (shouldRestore('settings') && settingsRaw.length > 0) {
      const cfg = settingsRaw[0];
      if (cfg.company) companySettings = cfg.company;
      if (cfg.overdue) overdueSettings = cfg.overdue;

      if (
        checkIsSupabaseConfigured() &&
        authRestoreUid &&
        (companySettings || overdueSettings)
      ) {
        const effectiveCompany = companySettings || dataSnapshotForPreBackup.companySettings;
        const effectiveOverdue = overdueSettings || dataSnapshotForPreBackup.overdueSettings;
        if (effectiveCompany && effectiveOverdue) {
          const settingsSyncRes = await syncSettingsToCloud(effectiveCompany, effectiveOverdue, authRestoreUid);
          if (!settingsSyncRes.success) {
            throw new Error(
              `Falha ao gravar configurações no banco: ${settingsSyncRes.error || 'erro desconhecido'}`
            );
          }
        }
      }
    }

    onProgress?.('Finalizando restauração e gravando logs de auditoria...', 95);

    const restoredCounts: Record<string, number> = {
      clients: shouldRestore('clients') ? restoredClients.length : 0,
      loans: shouldRestore('loans') ? restoredLoans.length : 0,
      loan_installments: shouldRestore('loan_installments') ? installmentsRaw.length : 0,
      payments: shouldRestore('payments') ? restoredPayments.length : 0,
      collections: shouldRestore('collections') ? restoredCollections.length : 0,
      brique_products: shouldRestore('brique_products') ? restoredBriqueProducts.length : 0,
      brique_sales: shouldRestore('brique_sales') ? restoredBriqueSales.length : 0,
      cash_transactions: shouldRestore('cash_transactions') ? restoredCash.length : 0,
      settings: shouldRestore('settings') && (companySettings || overdueSettings) ? 1 : 0,
      audit_logs: shouldRestore('audit_logs') ? restoredAuditLogs.length : 0,
    };

    const totalRestored = Object.values(restoredCounts).reduce((a, b) => a + b, 0);

    // Registrar nos logs
    await addBackupLog({
      action: 'BACKUP_RESTAURADO',
      backup_id: preBackupResult.record.id,
      user_email: userEmail,
      status: 'SUCESSO',
      details: `Restauração ${isAll ? 'Completa' : 'Parcial'} concluída com sucesso (${totalRestored} registros restaurados). Ponto de segurança: ${preBackupResult.filename}.`,
      metadata: { restored_counts: restoredCounts },
    });

    onProgress?.('Restauração concluída com sucesso!', 100);

    return {
      success: true,
      message: `Restauração concluída com sucesso! ${totalRestored} registros processados.`,
      restoredCounts,
      preRestoreBackupId: preBackupResult.record.id,
      restoredData: {
        clients: shouldRestore('clients') ? restoredClients : undefined,
        loans: shouldRestore('loans') ? restoredLoans : undefined,
        payments: shouldRestore('payments') ? restoredPayments : undefined,
        cashTransactions: shouldRestore('cash_transactions') ? restoredCash : undefined,
        collectionLogs: shouldRestore('collections') ? restoredCollections : undefined,
        auditLogs: shouldRestore('audit_logs') ? restoredAuditLogs : undefined,
        briqueProducts: shouldRestore('brique_products') ? restoredBriqueProducts : undefined,
        briqueSales: shouldRestore('brique_sales') ? restoredBriqueSales : undefined,
        companySettings,
        overdueSettings,
      },
    };
  } catch (error) {
    const errorMsg = (error as Error).message || 'Erro desconhecido durante a restauração.';
    await addBackupLog({
      action: 'RESTAURACAO_FALHOU',
      user_email: userEmail,
      status: 'ERRO',
      details: `Falha na restauração do backup: ${errorMsg}`,
      error_message: errorMsg,
    });
    return {
      success: false,
      message: `Erro na restauração: ${errorMsg}`,
      restoredCounts: {},
    };
  }
}

/**
 * Gera arquivo CSV formatado com cabeçalhos legíveis em português e BOM UTF-8
 */
export function exportTableToCsv(
  tableName: 'clients' | 'loans' | 'installments' | 'payments' | 'cash' | 'brique_products' | 'brique_sales',
  records: any[]
): { filename: string; blob: Blob } {
  const BOM = '\uFEFF';
  let csvContent = '';
  const now = new Date().toISOString().slice(0, 10);

  if (tableName === 'clients') {
    const headers = ['ID', 'Nome', 'CPF', 'Telefone', 'WhatsApp', 'Email', 'Cidade', 'UF', 'Renda Mensal', 'Limite Crédito', 'Score', 'Status', 'Data Cadastro'];
    const rows = records.map((c) => [
      c.id || '',
      `"${(c.name || '').replace(/"/g, '""')}"`,
      `"${c.cpf || ''}"`,
      `"${c.phone || ''}"`,
      `"${c.whatsapp || ''}"`,
      `"${c.email || ''}"`,
      `"${c.city || ''}"`,
      `"${c.state || ''}"`,
      safeNumber(c.monthly_income).toFixed(2),
      safeNumber(c.credit_limit).toFixed(2),
      c.internal_score || 750,
      c.status || 'ATIVO',
      c.created_at ? c.created_at.slice(0, 10) : '',
    ]);
    csvContent = BOM + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    return {
      filename: `AlfaJuros_Clientes_${now}.csv`,
      blob: new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }),
    };
  }

  if (tableName === 'loans') {
    const headers = ['Contrato', 'Cliente', 'CPF', 'Valor Solicitado', 'Valor Liberado', 'Taxa Juros (%)', 'Prazo (Meses)', 'Valor Total', 'Valor Parcela', 'Status', 'Data Emissão'];
    const rows = records.map((l) => [
      `"${l.contract_number || l.id}"`,
      `"${(l.client_name || '').replace(/"/g, '""')}"`,
      `"${l.client_cpf || ''}"`,
      safeNumber(l.requested_amount).toFixed(2),
      safeNumber(l.released_amount).toFixed(2),
      safeNumber(l.interest_rate).toFixed(2),
      l.months || 1,
      safeNumber(l.total_payable).toFixed(2),
      safeNumber(l.monthly_payment).toFixed(2),
      l.status || 'EM_ANALISE',
      l.created_at ? l.created_at.slice(0, 10) : '',
    ]);
    csvContent = BOM + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    return {
      filename: `AlfaJuros_Emprestimos_${now}.csv`,
      blob: new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }),
    };
  }

  if (tableName === 'installments') {
    const headers = ['ID Empréstimo', 'Número Parcela', 'Vencimento', 'Valor Nominal', 'Valor Pago', 'Multa Paga', 'Juros Pagos', 'Status', 'Data Pagamento'];
    const rows = records.map((i) => [
      `"${i.loan_id || ''}"`,
      i.number || 1,
      i.due_date || '',
      safeNumber(i.amount).toFixed(2),
      safeNumber(i.paid_amount).toFixed(2),
      safeNumber(i.fine_paid_amount).toFixed(2),
      safeNumber(i.interest_paid_amount).toFixed(2),
      i.status || 'EM_ABERTO',
      i.paid_at ? i.paid_at.slice(0, 10) : '',
    ]);
    csvContent = BOM + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    return {
      filename: `AlfaJuros_Parcelas_${now}.csv`,
      blob: new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }),
    };
  }

  if (tableName === 'cash') {
    const headers = ['ID', 'Tipo', 'Categoria', 'Valor (R$)', 'Descrição', 'Data', 'Operador'];
    const rows = records.map((c) => [
      c.id || '',
      c.type || 'ENTRADA',
      `"${c.category || ''}"`,
      safeNumber(c.amount).toFixed(2),
      `"${(c.description || '').replace(/"/g, '""')}"`,
      c.date ? c.date.slice(0, 10) : '',
      `"${c.operator_email || ''}"`,
    ]);
    csvContent = BOM + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    return {
      filename: `AlfaJuros_Caixa_${now}.csv`,
      blob: new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }),
    };
  }

  if (tableName === 'brique_products') {
    const headers = ['Código', 'Nome', 'Categoria', 'Estoque Atual', 'Qtd Vendida', 'Preço Compra Unit', 'Custo Total', 'Preço Venda Alvo', 'Margem (%)', 'Status'];
    const rows = records.map((p) => [
      `"${p.code || ''}"`,
      `"${(p.name || '').replace(/"/g, '""')}"`,
      `"${p.category || ''}"`,
      p.stock_quantity || 0,
      p.sold_quantity || 0,
      safeNumber(p.unit_purchase_price).toFixed(2),
      safeNumber(p.total_cost).toFixed(2),
      safeNumber(p.target_unit_sale_price).toFixed(2),
      safeNumber(p.profit_margin_percent).toFixed(2),
      p.status || 'EM_ESTOQUE',
    ]);
    csvContent = BOM + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    return {
      filename: `AlfaJuros_Brique_Produtos_${now}.csv`,
      blob: new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }),
    };
  }

  // Fallback genérico
  const keys = records.length > 0 ? Object.keys(records[0]) : ['id'];
  const genericRows = records.map((r) => keys.map((k) => `"${String(r[k] ?? '').replace(/"/g, '""')}"`).join(';'));
  csvContent = BOM + [keys.join(';'), ...genericRows].join('\r\n');
  return {
    filename: `AlfaJuros_${tableName}_${now}.csv`,
    blob: new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }),
  };
}
