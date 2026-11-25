export type TenantCacheEntity =
  | 'clients'
  | 'loans'
  | 'cash'
  | 'collections'
  | 'audit'
  | 'overdue_settings'
  | 'company_settings'
  | 'brique_products'
  | 'brique_sales'
  | 'subscription'
  | 'access_validation'
  | 'user_name'
  | 'avatar'
  | 'backup_records'
  | 'backup_settings'
  | 'backup_logs'
  | 'collection_templates'
  | 'collection_automation'
  | 'collection_pix';

export const DEMO_RECORD_IDS = new Set<string>([
  'cli_01', 'cli_02', 'cli_03', 'cli_04',
  'loan_101', 'loan_102', 'loan_103', 'loan_104_orig', 'loan_104_acordo',
  'cash_01', 'cash_02', 'cash_03', 'cash_04', 'cash_brique_01', 'cash_brique_02', 'cash_brique_03',
  'brq_prod_01', 'brq_prod_02',
  'brq_sale_01', 'brq_sale_02', 'brq_sale_03',
  'log_01', 'log_02', 'log_03',
]);

export const LEGACY_UNSCOPED_LOCAL_KEYS: readonly string[] = [
  'fortecred_data_clients_v1',
  'fortecred_data_loans_v1',
  'fortecred_data_cash_v1',
  'fortecred_data_collections_v1',
  'fortecred_data_audit_v1',
  'fortecred_data_overdue_settings_v1',
  'fortecred_data_company_settings_v1',
  'fortecred_data_brique_products_v1',
  'fortecred_data_brique_sales_v1',
  'fortecred_data_initialized_v1',
  'alfajuros_active_user_id',
  'alfajuros_user_name',
  'alfajuros_cached_user_subscription',
  'alfajuros_cached_access_validation',
  'fortecred_backup_records_v1',
  'fortecred_backup_settings_v1',
  'fortecred_backup_logs_v1',
  'fortecred_backup_pre_signup_loans',
  'fortecred_backup_pre_signup_clients',
  'fortecred_rescue_backup',
  'fortecred_notifications_usuario_local',
  'fortecred_notification_settings_usuario_local',
  'loan_app_loans',
  'loan_app_clients',
  'alfajuros_loans',
  'alfajuros_clients',
  'clients',
  'loans',
  'cash',
  'collections',
  'brique_sales',
  'brique_products',
  'fortecred_collection_templates',
  'fortecred_collection_automation',
  'fortecred_collection_pix',
  'alfajuros_v2_backup_records',
  'alfajuros_v2_backup_settings',
  'alfajuros_v2_backup_logs',
];

export const LEGACY_UNSCOPED_SESSION_KEYS: readonly string[] = [
  'cached_user_subscription',
  'cached_access_validation',
  'is_fresh_signup',
];

export const isZeroPlaceholderUuid = (value: unknown): boolean => {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return false;
  return (
    /^00000000-0000-0000-0000-0+[0-9a-f]*$/i.test(trimmed) ||
    /^00000000-0000-[0-9a-f]{4}-[0-9a-f]{4}-0+$/i.test(trimmed)
  );
};

export const isValidTenantUserId = (userId: string | null | undefined): userId is string => {
  if (!userId || typeof userId !== 'string') return false;
  const trimmed = userId.trim();
  if (
    !trimmed ||
    trimmed === 'usuario_local' ||
    trimmed === 'undefined' ||
    trimmed === 'null' ||
    isZeroPlaceholderUuid(trimmed)
  ) {
    return false;
  }
  return true;
};

export const getTenantStorageKey = (
  entity: TenantCacheEntity,
  userId: string | null | undefined
): string | null => {
  if (!isValidTenantUserId(userId)) return null;
  return `alfajuros_v2_${userId.trim()}_${entity}`;
};

export const isNotDemoRecord = <T extends { id?: string }>(item: T | null | undefined): boolean => {
  return Boolean(item && item.id && !DEMO_RECORD_IDS.has(String(item.id)));
};

/**
 * Filtra registros garantindo que pertençam exclusivamente ao proprietário autenticado.
 * - requireExplicitOwner = true (dados vindos do banco remoto): exige item.user_id === ownerUserId.
 *   Registros com user_id nulo ou pertencentes a outro usuário são descartados imediatamente.
 * - requireExplicitOwner = false (cache local já escopado): descarta qualquer item cujo user_id divirja de ownerUserId.
 */
export const filterRecordsForOwner = <T extends { id?: string; user_id?: string | null }>(
  records: T[] | null | undefined,
  ownerUserId: string | null | undefined,
  options: { requireExplicitOwner?: boolean; allowDemoRecords?: boolean } = {}
): T[] => {
  if (!isValidTenantUserId(ownerUserId) || !Array.isArray(records)) {
    return [];
  }
  const cleanOwner = ownerUserId.trim();
  const { requireExplicitOwner = true, allowDemoRecords = false } = options;

  return records.filter((item) => {
    if (!item) return false;
    if (!allowDemoRecords && item.id && DEMO_RECORD_IDS.has(String(item.id))) {
      return false;
    }
    if (requireExplicitOwner) {
      return item.user_id === cleanOwner;
    }
    if (item.user_id !== undefined && item.user_id !== null && item.user_id !== '') {
      return item.user_id === cleanOwner;
    }
    return true;
  });
};

export const stampRecordsWithOwner = <T extends Record<string, any>>(
  records: T[],
  ownerUserId: string | null | undefined
): T[] => {
  if (!isValidTenantUserId(ownerUserId) || !Array.isArray(records)) return [];
  const cleanOwner = ownerUserId.trim();
  return records.map((item) => {
    const { company_id: _legacyCompanyId, ...rest } = (item || {}) as Record<string, any>;
    return {
      ...rest,
      user_id: cleanOwner,
    } as unknown as T;
  });
};

export const purgeLegacyUnscopedStorage = (
  localStore: Storage | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
  sessionStore: Storage | undefined = typeof sessionStorage !== 'undefined' ? sessionStorage : undefined
): void => {
  if (localStore) {
    for (const key of LEGACY_UNSCOPED_LOCAL_KEYS) {
      try {
        localStore.removeItem(key);
      } catch {}
    }
    try {
      const legacyPrefixesToPurge = [
        'fortecred_collection_templates_',
        'fortecred_collection_automation_',
        'fortecred_collection_pix_',
        'alfajuros_v2_backup_records_',
        'alfajuros_v2_backup_settings_',
        'alfajuros_v2_backup_logs_',
      ];
      const dynamicKeys: string[] = [];
      for (let i = 0; i < localStore.length; i++) {
        const k = localStore.key(i);
        if (k && legacyPrefixesToPurge.some((p) => k.startsWith(p))) {
          dynamicKeys.push(k);
        }
      }
      dynamicKeys.forEach((k) => localStore.removeItem(k));
    } catch {}
  }
  if (sessionStore) {
    for (const key of LEGACY_UNSCOPED_SESSION_KEYS) {
      try {
        sessionStore.removeItem(key);
      } catch {}
    }
  }
};

export const readTenantArrayCache = <T extends { id?: string; user_id?: string | null }>(
  entity: TenantCacheEntity,
  userId: string | null | undefined,
  localStore: Storage | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): T[] => {
  const key = getTenantStorageKey(entity, userId);
  if (!key || !localStore) return [];
  try {
    const raw = localStore.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return filterRecordsForOwner(parsed as T[], userId, { requireExplicitOwner: false });
  } catch {
    return [];
  }
};

export const writeTenantArrayCache = <T extends Record<string, any>>(
  entity: TenantCacheEntity,
  userId: string | null | undefined,
  items: T[],
  localStore: Storage | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): void => {
  const key = getTenantStorageKey(entity, userId);
  if (!key || !localStore || !Array.isArray(items)) return;
  try {
    const safeItems = stampRecordsWithOwner(
      filterRecordsForOwner(items as any[], userId, { requireExplicitOwner: false }),
      userId
    );
    localStore.setItem(key, JSON.stringify(safeItems));
  } catch {}
};

export const readTenantObjectCache = <T>(
  entity: TenantCacheEntity,
  userId: string | null | undefined,
  fallback: T,
  localStore: Storage | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): T => {
  const key = getTenantStorageKey(entity, userId);
  if (!key || !localStore) return fallback;
  try {
    const raw = localStore.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed === null || parsed === undefined) return fallback;
    if (
      typeof parsed === 'object' &&
      'user_id' in parsed &&
      parsed.user_id &&
      parsed.user_id !== userId?.trim()
    ) {
      return fallback;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
};

export const writeTenantObjectCache = <T>(
  entity: TenantCacheEntity,
  userId: string | null | undefined,
  value: T,
  localStore: Storage | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): void => {
  const key = getTenantStorageKey(entity, userId);
  if (!key || !localStore) return;
  try {
    localStore.setItem(key, JSON.stringify(value));
  } catch {}
};

export const removeTenantAllCaches = (
  userId: string | null | undefined,
  localStore: Storage | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): void => {
  if (!isValidTenantUserId(userId) || !localStore) return;
  const prefix = `alfajuros_v2_${userId.trim()}_`;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < localStore.length; i++) {
      const k = localStore.key(i);
      if (k && k.startsWith(prefix)) {
        keysToDelete.push(k);
      }
    }
    keysToDelete.forEach((k) => localStore.removeItem(k));
    localStore.removeItem(`fortecred_notifications_${userId.trim()}`);
    localStore.removeItem(`fortecred_notification_settings_${userId.trim()}`);
  } catch {}
};
