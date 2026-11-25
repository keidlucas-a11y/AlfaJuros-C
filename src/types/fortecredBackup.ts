import { RoleType } from './fortecred';

export type BackupStatus = 'CONCLUIDO' | 'FALHA' | 'PROCESSANDO' | 'RESTAURADO';
export type BackupType = 'MANUAL' | 'AUTOMATICO' | 'PRE_OPERACAO' | 'IMPORTADO';

export interface BackupRecordCounts {
  profiles: number;
  clients: number;
  loans: number;
  loan_installments: number;
  payments: number;
  collections: number;
  brique_products: number;
  brique_sales: number;
  cash_transactions: number;
  settings: number;
  notification_settings: number;
  notifications: number;
  audit_logs: number;
  [key: string]: number;
}

export interface BackupMetadata {
  app: 'AlfaJuros' | 'ForteCred';
  backup_version: number;
  created_at: string;
  database_schema_version: string;
  app_version: string;
  total_records: number;
  checksum_sha256: string;
  record_counts: BackupRecordCounts;
  created_by: string;
  created_by_user_id?: string;
  included_tables: string[];
  is_encrypted: boolean;
  notes?: string;
}

export interface BackupRecord {
  id: string;
  filename: string;
  file_size: number;
  storage_path?: string;
  storage_url?: string;
  checksum_sha256: string;
  total_records: number;
  record_counts: BackupRecordCounts;
  status: BackupStatus;
  backup_type: BackupType;
  created_by_email: string;
  created_by_user_id?: string;
  is_encrypted?: boolean;
  error_message?: string;
  metadata: BackupMetadata;
  created_at: string;
  local_blob_url?: string;
}

export interface BackupSettings {
  id?: string;
  auto_backup_enabled: boolean;
  frequency: 'DIARIO' | 'SEMANAL';
  time_of_day: string; // ex: "03:00"
  retention_count: number; // ex: 30
  retention_days: number; // ex: 30
  storage_target: 'SUPABASE_STORAGE' | 'LOCAL_HYBRID';
  encryption_enabled: boolean;
  last_backup_at?: string;
  next_backup_at?: string;
  last_backup_status?: 'SUCESSO' | 'FALHA';
  last_error_message?: string;
  updated_at?: string;
}

export interface BackupLog {
  id: string;
  action: 'BACKUP_CRIADO' | 'BACKUP_AUTOMATICO' | 'BACKUP_BAIXADO' | 'BACKUP_IMPORTADO' | 'BACKUP_RESTAURADO' | 'BACKUP_EXCLUIDO' | 'RESTAURACAO_FALHOU' | 'BACKUP_INVALIDO' | 'VERIFICACAO_INTEGRIDADE';
  backup_id?: string;
  user_email: string;
  user_id?: string;
  status: 'SUCESSO' | 'ALERTA' | 'ERRO';
  details: string;
  error_message?: string;
  metadata?: Record<string, any>;
  created_at: string;
}

export interface BackupVerificationResult {
  is_valid: boolean;
  filename: string;
  checksum_matches: boolean;
  calculated_checksum: string;
  expected_checksum: string;
  metadata: BackupMetadata | null;
  tables_found: string[];
  missing_tables: string[];
  records_breakdown: Partial<BackupRecordCounts>;
  foreign_key_validation: {
    passed: boolean;
    orphaned_records: Record<string, number>;
    warnings: string[];
    errors: string[];
  };
  errors: string[];
  warnings: string[];
}

export interface RawBackupDataPayload {
  metadata: BackupMetadata;
  profiles: any[];
  clients: any[];
  loans: any[];
  loan_installments: any[];
  payments: any[];
  collections: any[];
  brique_products: any[];
  brique_sales: any[];
  cash_transactions: any[];
  settings: any[];
  notification_settings: any[];
  notifications: any[];
  audit_logs: any[];
  [key: string]: any;
}
