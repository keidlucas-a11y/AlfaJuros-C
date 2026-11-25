import { supabase } from './supabase';
import {
  AppNotification,
  NotificationSettings,
  Loan,
  ClientProfile,
  OverdueSettings,
  PaymentRecord,
  NotificationCategory,
  NotificationType,
} from '../types/fortecred';
import { calculateInstallmentOverdue, parseDateSafely, safeNumber } from './fortecredCalculations';
import { isValidTenantUserId, filterRecordsForOwner } from './tenantIsolation';

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  due_reminder_enabled: true,
  due_reminder_days_before: 3,
  due_today_enabled: true,
  payment_confirmation_enabled: true,
  installment_overdue_enabled: true,
  installment_overdue_repeat_enabled: true,
  installment_overdue_repeat_every_days: 2,

  proposal_new_enabled: true,
  proposal_pending_enabled: true,
  proposal_pending_first_days: 2,
  proposal_pending_repeat_every_days: 2,
  proposal_approved_enabled: true,
  proposal_rejected_enabled: true,

  loan_new_enabled: true,
  loan_approved_enabled: true,
  loan_created_enabled: true,
  loan_near_due_enabled: true,
  loan_overdue_enabled: true,

  payment_received_enabled: true,
  payment_partial_enabled: true,
  payment_overdue_enabled: true,
  fine_generated_enabled: true,
  interest_generated_enabled: true,

  start_time: '08:00',
  end_time: '20:00',
  weekend_enabled: true,
  retention_days: 30,
};

/**
  * Solicita permissão de Notificação Push ao navegador / Android Web
  */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    const permission = await Notification.requestPermission();
    return permission;
  } catch (err) {
    console.warn('Erro ao solicitar permissão de notificação:', err);
    return 'denied';
  }
}

/**
  * Envia notificação Push nativa do navegador
  */
export function sendBrowserPushNotification(title: string, body: string, iconUrl?: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    new Notification(title, {
      body,
      icon: iconUrl || '/favicon.png',
      badge: '/favicon.png',
      tag: 'alfajuros-alert',
    });
  } catch (err) {
    console.warn('Erro ao disparar notificação push nativa:', err);
  }
}

/**
  * Carrega as configurações de notificação do usuário (Supabase com fallback LocalStorage)
  */
export async function fetchNotificationSettings(userId: string): Promise<NotificationSettings> {
  if (!isValidTenantUserId(userId)) return { ...DEFAULT_NOTIFICATION_SETTINGS };
  const cleanUserId = userId.trim();

  const storageKey = `fortecred_notification_settings_${cleanUserId}`;
  try {
    const { data, error } = await supabase
      .from('notification_settings')
      .select('*')
      .eq('user_id', cleanUserId)
      .maybeSingle();

    if (!error && data && (!data.user_id || data.user_id === cleanUserId)) {
      const merged: NotificationSettings = {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        ...data,
        user_id: cleanUserId,
      };
      localStorage.setItem(storageKey, JSON.stringify(merged));
      return merged;
    }
  } catch (err) {
    console.warn('Supabase indisponível para carregar notification_settings, usando fallback:', err);
  }

  // Fallback LocalStorage
  const cached = localStorage.getItem(storageKey);
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      if (!parsed?.user_id || parsed.user_id === cleanUserId) {
        return { ...DEFAULT_NOTIFICATION_SETTINGS, ...parsed, user_id: cleanUserId };
      }
    } catch {
      // ignore
    }
  }

  return { ...DEFAULT_NOTIFICATION_SETTINGS, user_id: cleanUserId };
}

/**
  * Salva as configurações de notificação no Supabase e LocalStorage
  */
export async function saveNotificationSettings(
  settings: NotificationSettings
): Promise<{ success: boolean; error?: string }> {
  if (!isValidTenantUserId(settings.user_id)) {
    return { success: false, error: 'Usuário não identificado.' };
  }

  const storageKey = `fortecred_notification_settings_${settings.user_id.trim()}`;
  localStorage.setItem(storageKey, JSON.stringify(settings));

  try {
    const payload = {
      user_id: settings.user_id,
      due_reminder_enabled: Boolean(settings.due_reminder_enabled),
      due_reminder_days_before: Number(settings.due_reminder_days_before || 3),
      due_today_enabled: Boolean(settings.due_today_enabled),
      payment_confirmation_enabled: Boolean(settings.payment_confirmation_enabled),
      installment_overdue_enabled: Boolean(settings.installment_overdue_enabled),
      installment_overdue_repeat_enabled: Boolean(settings.installment_overdue_repeat_enabled),
      installment_overdue_repeat_every_days: Number(settings.installment_overdue_repeat_every_days || 2),

      proposal_new_enabled: Boolean(settings.proposal_new_enabled),
      proposal_pending_enabled: Boolean(settings.proposal_pending_enabled),
      proposal_pending_first_days: Number(settings.proposal_pending_first_days || 2),
      proposal_pending_repeat_every_days: Number(settings.proposal_pending_repeat_every_days || 2),
      proposal_approved_enabled: Boolean(settings.proposal_approved_enabled),
      proposal_rejected_enabled: Boolean(settings.proposal_rejected_enabled),

      loan_new_enabled: Boolean(settings.loan_new_enabled),
      loan_approved_enabled: Boolean(settings.loan_approved_enabled),
      loan_created_enabled: Boolean(settings.loan_created_enabled),
      loan_near_due_enabled: Boolean(settings.loan_near_due_enabled),
      loan_overdue_enabled: Boolean(settings.loan_overdue_enabled),

      payment_received_enabled: Boolean(settings.payment_received_enabled),
      payment_partial_enabled: Boolean(settings.payment_partial_enabled),
      payment_overdue_enabled: Boolean(settings.payment_overdue_enabled),
      fine_generated_enabled: Boolean(settings.fine_generated_enabled),
      interest_generated_enabled: Boolean(settings.interest_generated_enabled),

      start_time: settings.start_time || '08:00',
      end_time: settings.end_time || '20:00',
      weekend_enabled: Boolean(settings.weekend_enabled),
      retention_days: Number(settings.retention_days || 30),
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from('notification_settings')
      .upsert(payload, { onConflict: 'user_id' });

    if (error) {
      console.warn('Erro ao salvar no Supabase notification_settings:', error.message);
      return { success: true }; // Salvo no localStorage com sucesso
    }

    return { success: true };
  } catch (err: any) {
    console.warn('Falha na requisição Supabase:', err);
    return { success: true }; // Fallback mantido no localStorage
  }
}

/**
  * Busca lista de notificações do usuário
  */
export async function fetchNotifications(
  userId: string,
  categoryFilter?: string,
  unreadOnly?: boolean,
  limit: number = 100
): Promise<AppNotification[]> {
  if (!isValidTenantUserId(userId)) return [];
  const cleanUserId = userId.trim();

  const storageKey = `fortecred_notifications_${cleanUserId}`;

  try {
    let query = supabase
      .from('notifications')
      .select('*')
      .eq('user_id', cleanUserId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (unreadOnly) {
      query = query.eq('is_read', false);
    }

    if (categoryFilter && categoryFilter !== 'TODAS' && categoryFilter !== 'NAO_LIDAS') {
      query = query.eq('category', categoryFilter);
    }

    const { data, error } = await query;

    if (!error && data) {
      const safeData = filterRecordsForOwner(data as AppNotification[], cleanUserId, {
        requireExplicitOwner: true,
      }).filter((n: any) => !n?.deleted_at);
      localStorage.setItem(storageKey, JSON.stringify(safeData));
      return safeData;
    }
  } catch (err) {
    console.warn('Erro ao buscar notificações do Supabase:', err);
  }

  // Fallback LocalStorage
  const cached = localStorage.getItem(storageKey);
  if (cached) {
    try {
      let list: AppNotification[] = filterRecordsForOwner(JSON.parse(cached), cleanUserId, {
        requireExplicitOwner: false,
      });
      if (unreadOnly) {
        list = list.filter((n) => !n.is_read);
      }
      if (categoryFilter && categoryFilter !== 'TODAS' && categoryFilter !== 'NAO_LIDAS') {
        list = list.filter((n) => n.category === categoryFilter);
      }
      return list;
    } catch {
      return [];
    }
  }

  return [];
}

/**
  * Marca uma notificação como lida
  */
export async function markNotificationAsRead(id: string, userId: string): Promise<boolean> {
  if (!id || !isValidTenantUserId(userId)) return false;
  const cleanUserId = userId.trim();

  const now = new Date().toISOString();

  // Local Storage update
  const storageKey = `fortecred_notifications_${cleanUserId}`;
  const cached = localStorage.getItem(storageKey);
  if (cached) {
    try {
      const list: AppNotification[] = JSON.parse(cached);
      const updated = list.map((n) =>
        n.id === id && (!n.user_id || n.user_id === cleanUserId)
          ? { ...n, is_read: true, read_at: now }
          : n
      );
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      // ignore
    }
  }

  try {
    await supabase
      .from('notifications')
      .update({ is_read: true, read_at: now })
      .eq('id', id)
      .eq('user_id', cleanUserId);
    return true;
  } catch (err) {
    console.warn('Erro ao marcar notificação como lida no Supabase:', err);
    return true;
  }
}

/**
  * Marca TODAS as notificações do usuário como lidas
  */
export async function markAllNotificationsAsRead(userId: string): Promise<boolean> {
  if (!isValidTenantUserId(userId)) return false;
  const cleanUserId = userId.trim();

  const now = new Date().toISOString();

  const storageKey = `fortecred_notifications_${cleanUserId}`;
  const cached = localStorage.getItem(storageKey);
  if (cached) {
    try {
      const list: AppNotification[] = JSON.parse(cached);
      const updated = list.map((n) => ({ ...n, is_read: true, read_at: now }));
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      // ignore
    }
  }

  try {
    await supabase
      .from('notifications')
      .update({ is_read: true, read_at: now })
      .eq('user_id', cleanUserId)
      .eq('is_read', false);
    return true;
  } catch (err) {
    console.warn('Erro ao marcar todas notificações como lidas:', err);
    return true;
  }
}

/**
  * Limpa notificações antigas conforme política de retenção
  */
export async function clearOldNotifications(userId: string, daysToKeep: number = 30): Promise<boolean> {
  if (!isValidTenantUserId(userId)) return false;
  const cleanUserId = userId.trim();

  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);
  const cutoffIso = cutoffDate.toISOString();

  const storageKey = `fortecred_notifications_${cleanUserId}`;
  const cached = localStorage.getItem(storageKey);
  if (cached) {
    try {
      const list: AppNotification[] = JSON.parse(cached);
      const filtered = list.filter((n) => new Date(n.created_at).getTime() >= cutoffDate.getTime());
      localStorage.setItem(storageKey, JSON.stringify(filtered));
    } catch {
      // ignore
    }
  }

  try {
    await supabase
      .from('notifications')
      .delete()
      .eq('user_id', cleanUserId)
      .lt('created_at', cutoffIso);
    return true;
  } catch (err) {
    console.warn('Erro ao limpar notificações antigas no Supabase:', err);
    return true;
  }
}

/**
  * Auxiliar para checar se o horário atual está dentro da janela de envio permitida
  */
function isWithinScheduleWindow(settings: NotificationSettings): boolean {
  const now = new Date();

  // Checagem de Final de Semana
  if (!settings.weekend_enabled) {
    const dayOfWeek = now.getDay(); // 0 = Domingo, 6 = Sábado
    if (dayOfWeek === 0 || dayOfWeek === 6) {
      return false;
    }
  }

  if (!settings.start_time || !settings.end_time) return true;

  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const [startH, startM] = settings.start_time.split(':').map((v) => parseInt(v, 10) || 0);
  const [endH, endM] = settings.end_time.split(':').map((v) => parseInt(v, 10) || 0);

  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;

  if (startMinutes <= endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
  } else {
    // Janela que cruza meia-noite (ex: 22:00 até 06:00)
    return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
  }
}

/**
  * Formata moeda BRL
  */
function formatBRL(val: number): string {
  return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/**
  * Formata data YYYY-MM-DD para DD/MM/YYYY
  */
function formatBRDate(dateStr: string): string {
  const parsed = parseDateSafely(dateStr);
  if (!parsed) return dateStr;
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/**
  * MOTOR AUTOMÁTICO E IDEMPOTENTE DE NOTIFICAÇÕES
  * Examina parcelas, empréstimos, propostas e pagamentos para gerar avisos
  */
export async function runNotificationEngine(params: {
  userId: string;
  loans: Loan[];
  clients: ClientProfile[];
  payments?: PaymentRecord[];
  settings: NotificationSettings;
  overdueSettings?: OverdueSettings;
}): Promise<AppNotification[]> {
  const { userId: rawUserId, loans: rawLoans, settings, overdueSettings } = params;

  if (!isValidTenantUserId(rawUserId)) return [];
  const userId = rawUserId.trim();
  const loans = filterRecordsForOwner(rawLoans, userId, { requireExplicitOwner: false });

  // 1. Verifica se a janela de horário permite envio
  const isAllowedTime = isWithinScheduleWindow(settings);
  if (!isAllowedTime) {
    console.info('Notificações automáticas em pausa devido ao horário/final de semana configurado.');
    return await fetchNotifications(userId);
  }

  // 2. Busca chaves já notificadas para evitar QUALQUER duplicação
  const existingList = await fetchNotifications(userId, undefined, false, 500);
  const existingDedupKeys = new Set(existingList.map((n) => n.dedup_key));

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const newNotificationsToInsert: Omit<AppNotification, 'id'>[] = [];

  // =========================================================================
  // A. AVALIAÇÃO DE PARCELAS (Lembrete, Hoje, Atraso, Repetição)
  // =========================================================================
  for (const loan of loans) {
    if (!loan.installments || loan.installments.length === 0) continue;

    for (const inst of loan.installments) {
      if (inst.status === 'PAGA' || inst.status === 'CANCELADA') continue;

      const dueDate = parseDateSafely(inst.due_date);
      if (!dueDate) continue;

      const diffTime = dueDate.getTime() - now.getTime();
      const diffDays = Math.round(diffTime / (1000 * 3600 * 24));
      const clientName = loan.client_name || 'Cliente';
      const amountStr = formatBRL(inst.amount);
      const dueDateBR = formatBRDate(inst.due_date);

      // A1. LEMBRETE DE VENCIMENTO DA PARCELA (X DIAS ANTES)
      if (
        settings.due_reminder_enabled &&
        diffDays === settings.due_reminder_days_before &&
        diffDays > 0
      ) {
        const dedupKey = `user:${userId}:DUE_REMINDER:inst:${inst.id}:due:${inst.due_date}`;
        if (!existingDedupKeys.has(dedupKey)) {
          newNotificationsToInsert.push({
            user_id: userId,
            type: 'DUE_REMINDER',
            category: 'PARCELAS',
            title: 'Parcela próxima do vencimento',
            message: `A parcela Nº ${inst.number} do contrato ${loan.contract_number} de ${clientName} no valor de ${amountStr} vence em ${settings.due_reminder_days_before} dias (${dueDateBR}).`,
            entity_type: 'INSTALLMENT',
            entity_id: inst.id,
            is_read: false,
            dedup_key: dedupKey,
            created_at: new Date().toISOString(),
            metadata: {
              client_name: clientName,
              contract_number: loan.contract_number,
              installment_number: inst.number,
              amount: inst.amount,
              due_date: inst.due_date,
              loan_id: loan.id,
            },
          });
          existingDedupKeys.add(dedupKey);
        }
      }

      // A2. PARCELA VENCE HOJE
      if (settings.due_today_enabled && diffDays === 0) {
        const todayYMD = now.toISOString().split('T')[0];
        const dedupKey = `user:${userId}:DUE_TODAY:inst:${inst.id}:date:${todayYMD}`;
        if (!existingDedupKeys.has(dedupKey)) {
          newNotificationsToInsert.push({
            user_id: userId,
            type: 'DUE_TODAY',
            category: 'PARCELAS',
            title: 'Parcela vence hoje',
            message: `A parcela Nº ${inst.number} de ${clientName} no valor de ${amountStr} vence hoje (${dueDateBR}).`,
            entity_type: 'INSTALLMENT',
            entity_id: inst.id,
            is_read: false,
            dedup_key: dedupKey,
            created_at: new Date().toISOString(),
            metadata: {
              client_name: clientName,
              contract_number: loan.contract_number,
              installment_number: inst.number,
              amount: inst.amount,
              due_date: inst.due_date,
              loan_id: loan.id,
            },
          });
          existingDedupKeys.add(dedupKey);
        }
      }

      // A3. PARCELA EM ATRASO & ENCARGOS FINANCEIROS
      if (diffDays < 0) {
        const overdueDays = Math.abs(diffDays);

        // Utiliza exatamente o motor financeiro do app sem duplicar regras
        const calc = calculateInstallmentOverdue(inst, overdueSettings, undefined, loan);

        // Notificação Inicial de Atraso
        if (settings.installment_overdue_enabled) {
          const dedupKey = `user:${userId}:OVERDUE_INIT:inst:${inst.id}:due:${inst.due_date}`;
          if (!existingDedupKeys.has(dedupKey)) {
            newNotificationsToInsert.push({
              user_id: userId,
              type: 'INSTALLMENT_OVERDUE',
              category: 'ATRASOS',
              title: 'Parcela em atraso',
              message: `A parcela Nº ${inst.number} de ${clientName} está atrasada há ${overdueDays} dia(s). Valor original: ${formatBRL(calc.originalAmount)}. Multa: ${formatBRL(calc.dailyFineTotal)}. Juros: ${formatBRL(calc.monthlyInterestTotal)}. Total atualizado: ${formatBRL(calc.totalDue)}.`,
              entity_type: 'INSTALLMENT',
              entity_id: inst.id,
              is_read: false,
              dedup_key: dedupKey,
              created_at: new Date().toISOString(),
              metadata: {
                client_name: clientName,
                contract_number: loan.contract_number,
                installment_number: inst.number,
                overdue_days: overdueDays,
                original_amount: calc.originalAmount,
                fine_amount: calc.dailyFineTotal,
                interest_amount: calc.monthlyInterestTotal,
                total_due: calc.totalDue,
                loan_id: loan.id,
              },
            });
            existingDedupKeys.add(dedupKey);
          }
        }

        // Repetição de Cobrança de Atraso (a cada X dias)
        if (
          settings.installment_overdue_repeat_enabled &&
          settings.installment_overdue_repeat_every_days > 0 &&
          overdueDays > 0 &&
          overdueDays % settings.installment_overdue_repeat_every_days === 0
        ) {
          const dedupKey = `user:${userId}:OVERDUE_REPEAT:inst:${inst.id}:day:${overdueDays}`;
          if (!existingDedupKeys.has(dedupKey)) {
            newNotificationsToInsert.push({
              user_id: userId,
              type: 'INSTALLMENT_OVERDUE_REPEAT',
              category: 'ATRASOS',
              title: 'Repetição de cobrança de parcela atrasada',
              message: `Lembrete de Cobrança: A parcela Nº ${inst.number} de ${clientName} continua inadimplente há ${overdueDays} dias. Total a cobrar: ${formatBRL(calc.totalDue)}.`,
              entity_type: 'INSTALLMENT',
              entity_id: inst.id,
              is_read: false,
              dedup_key: dedupKey,
              created_at: new Date().toISOString(),
              metadata: {
                client_name: clientName,
                contract_number: loan.contract_number,
                installment_number: inst.number,
                overdue_days: overdueDays,
                total_due: calc.totalDue,
                loan_id: loan.id,
              },
            });
            existingDedupKeys.add(dedupKey);
          }
        }

        // Encargos Financeiros (Notificações de Multa e Juros)
        if (settings.fine_generated_enabled && calc.dailyFineTotal > 0) {
          const dedupKey = `user:${userId}:FINE_GEN:inst:${inst.id}:day:${overdueDays}`;
          if (!existingDedupKeys.has(dedupKey)) {
            newNotificationsToInsert.push({
              user_id: userId,
              type: 'FINE_GENERATED',
              category: 'ATRASOS',
              title: 'Multa gerada por atraso',
              message: `Incidência de multa diária no contrato ${loan.contract_number} (${clientName}): ${formatBRL(calc.dailyFineTotal)} acumulados (${overdueDays} dias).`,
              entity_type: 'INSTALLMENT',
              entity_id: inst.id,
              is_read: false,
              dedup_key: dedupKey,
              created_at: new Date().toISOString(),
              metadata: {
                loan_id: loan.id,
                client_name: clientName,
                contract_number: loan.contract_number,
                fine_amount: calc.dailyFineTotal,
              },
            });
            existingDedupKeys.add(dedupKey);
          }
        }

        if (settings.interest_generated_enabled && calc.monthlyInterestTotal > 0) {
          const dedupKey = `user:${userId}:INTEREST_GEN:inst:${inst.id}:day:${overdueDays}`;
          if (!existingDedupKeys.has(dedupKey)) {
            newNotificationsToInsert.push({
              user_id: userId,
              type: 'INTEREST_GENERATED',
              category: 'ATRASOS',
              title: 'Juros de mora acumulados',
              message: `Incidência de juros no contrato ${loan.contract_number} (${clientName}): ${formatBRL(calc.monthlyInterestTotal)} calculados.`,
              entity_type: 'INSTALLMENT',
              entity_id: inst.id,
              is_read: false,
              dedup_key: dedupKey,
              created_at: new Date().toISOString(),
              metadata: {
                loan_id: loan.id,
                client_name: clientName,
                contract_number: loan.contract_number,
                interest_amount: calc.monthlyInterestTotal,
              },
            });
            existingDedupKeys.add(dedupKey);
          }
        }
      }
    }

    // =========================================================================
    // B. AVALIAÇÃO DE PROPOSTAS DE EMPRÉSTIMO (EM_ANALISE)
    // =========================================================================
    if (loan.status === 'EM_ANALISE') {
      const createdAtDate = parseDateSafely(loan.created_at) || new Date();
      const daysPending = Math.floor((now.getTime() - createdAtDate.getTime()) / (1000 * 3600 * 24));
      const clientName = loan.client_name || 'Cliente';
      const requestedAmountStr = formatBRL(loan.requested_amount);

      // B1. Nova Proposta
      if (settings.proposal_new_enabled) {
        const dedupKey = `user:${userId}:PROPOSAL_NEW:loan:${loan.id}`;
        if (!existingDedupKeys.has(dedupKey)) {
          newNotificationsToInsert.push({
            user_id: userId,
            type: 'PROPOSAL_NEW',
            category: 'PROPOSTAS',
            title: 'Nova proposta de empréstimo',
            message: `Nova proposta de ${requestedAmountStr} (${loan.months}x) recebida para ${clientName}. Contrato Nº ${loan.contract_number}.`,
            entity_type: 'PROPOSAL',
            entity_id: loan.id,
            is_read: false,
            dedup_key: dedupKey,
            created_at: new Date().toISOString(),
            metadata: { loan_id: loan.id, client_name: clientName, requested_amount: loan.requested_amount },
          });
          existingDedupKeys.add(dedupKey);
        }
      }

      // B2. Proposta Pendente (Aviso e Repetição)
      if (
        settings.proposal_pending_enabled &&
        daysPending >= settings.proposal_pending_first_days
      ) {
        const daysAfterFirst = daysPending - settings.proposal_pending_first_days;
        const isFirstNotice = daysAfterFirst === 0;
        const isRepeatNotice =
          settings.proposal_pending_repeat_every_days > 0 &&
          daysAfterFirst > 0 &&
          daysAfterFirst % settings.proposal_pending_repeat_every_days === 0;

        if (isFirstNotice || isRepeatNotice) {
          const dedupKey = `user:${userId}:PROPOSAL_PENDING:loan:${loan.id}:day:${daysPending}`;
          if (!existingDedupKeys.has(dedupKey)) {
            newNotificationsToInsert.push({
              user_id: userId,
              type: 'PROPOSAL_PENDING',
              category: 'PROPOSTAS',
              title: 'Proposta pendente de confirmação',
              message: `A proposta Nº ${loan.contract_number} de ${clientName} no valor de ${requestedAmountStr} está aguardando análise há ${daysPending} dias.`,
              entity_type: 'PROPOSAL',
              entity_id: loan.id,
              is_read: false,
              dedup_key: dedupKey,
              created_at: new Date().toISOString(),
              metadata: { loan_id: loan.id, client_name: clientName, days_pending: daysPending },
            });
            existingDedupKeys.add(dedupKey);
          }
        }
      }
    }
  }

  // =========================================================================
  // C. PERSISTÊNCIA E DISPARO DE PUSH
  // =========================================================================
  if (newNotificationsToInsert.length > 0) {
    // Insere no Supabase
    try {
      const { data, error } = await supabase
        .from('notifications')
        .insert(newNotificationsToInsert)
        .select();

      if (error) {
        console.warn('Erro ao inserir novas notificações no Supabase:', error.message);
      } else if (data && data.length > 0) {
        // Envia notificação Push nativa para a primeira notificação gerada
        const first = data[0] as AppNotification;
        sendBrowserPushNotification(first.title, first.message);
      }
    } catch (err) {
      console.warn('Erro ao salvar lote de notificações:', err);
    }

    // Salva cópia localmente
    const updatedFullList = [...newNotificationsToInsert.map((n, i) => ({ ...n, id: `local_${Date.now()}_${i}` })), ...existingList];
    const storageKey = `fortecred_notifications_${userId}`;
    localStorage.setItem(storageKey, JSON.stringify(updatedFullList));
  }

  return await fetchNotifications(userId);
}
