import React, { useState, useEffect } from 'react';
import {
  Bell,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Save,
  RefreshCw,
  Sliders,
  DollarSign,
  FileText,
  Calendar,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { NotificationSettings } from '../types/fortecred';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  fetchNotificationSettings,
  saveNotificationSettings,
  requestNotificationPermission,
} from '../lib/fortecredNotifications';

interface Props {
  userId: string;
  onSaved?: () => void;
}

export const FortecredNotificationSettingsView: React.FC<Props> = ({ userId, onSaved }) => {
  const [settings, setSettings] = useState<NotificationSettings>({ ...DEFAULT_NOTIFICATION_SETTINGS });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [pushPermission, setPushPermission] = useState<NotificationPermission>('default');

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      const loaded = await fetchNotificationSettings(userId);
      setSettings(loaded);
      setLoading(false);
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setPushPermission(Notification.permission);
      }
    };
    loadData();
  }, [userId]);

  const handleRequestPush = async () => {
    const perm = await requestNotificationPermission();
    setPushPermission(perm);
    if (perm === 'granted') {
      setFeedback({
        type: 'success',
        message: 'Permissão de notificações Push concedida com sucesso!',
      });
    } else {
      setFeedback({
        type: 'error',
        message: 'Permissão de notificações negada ou bloqueada no seu navegador/dispositivo.',
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    const result = await saveNotificationSettings({ ...settings, user_id: userId });
    setSaving(false);

    if (result.success) {
      setFeedback({
        type: 'success',
        message: 'Configurações de notificações salvas com sucesso no banco de dados!',
      });
      if (onSaved) onSaved();
    } else {
      setFeedback({
        type: 'error',
        message: `Erro ao salvar configurações: ${result.error}`,
      });
    }
  };

  const updateSetting = <K extends keyof NotificationSettings>(key: K, value: NotificationSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-12 text-slate-400 gap-3">
        <RefreshCw className="w-5 h-5 animate-spin text-cyan-400" />
        <span>Carregando configurações de notificações...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-slate-100 max-w-4xl">
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xl">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-cyan-500/20 to-blue-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shadow-md">
            <Bell className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-black text-white tracking-tight flex items-center gap-2">
              Configurações da Central de Notificações
            </h2>
            <p className="text-xs text-slate-400">
              Personalize exatamente quando e como o sistema gerencia alertas de vencimento, pagamentos e propostas.
            </p>
          </div>
        </div>

        <button
          onClick={handleSubmit}
          disabled={saving}
          className="px-5 py-2.5 bg-gradient-to-r from-blue-600 via-cyan-500 to-cyan-400 hover:from-blue-500 text-slate-950 font-black rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-cyan-500/20 disabled:opacity-50 transition-all shrink-0 cursor-pointer"
        >
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{saving ? 'Salvando...' : 'Salvar Configurações'}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl border flex items-center gap-3 text-xs font-bold ${
            feedback.type === 'success'
              ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-950/50 border-rose-500/40 text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Push Notification Banner Permission */}
      <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-extrabold text-white block">Alertas Push no Navegador / Dispositivo</span>
            <span className="text-[11px] text-slate-400">
              Status da permissão do navegador:{' '}
              <strong
                className={`font-mono uppercase ${
                  pushPermission === 'granted'
                    ? 'text-emerald-400'
                    : pushPermission === 'denied'
                    ? 'text-rose-400'
                    : 'text-amber-400'
                }`}
              >
                {pushPermission === 'granted'
                  ? 'Concedida'
                  : pushPermission === 'denied'
                  ? 'Bloqueada'
                  : 'Pendente / Não Solicitada'}
              </strong>
            </span>
          </div>
        </div>

        {pushPermission !== 'granted' && (
          <button
            type="button"
            onClick={handleRequestPush}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer"
          >
            Ativar Notificações Push
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* SEÇÃO 1: NOTIFICAÇÕES DE PARCELAS */}
        <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-5 shadow-lg">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
            <Bell className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-black text-white uppercase tracking-wider">Notificações de Parcelas</h3>
              <p className="text-[11px] text-slate-400">Configure alertas de vencimento e confirmações de pagamento</p>
            </div>
          </div>

          <div className="space-y-4 text-xs">
            {/* Lembrete de Vencimento */}
            <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-extrabold text-white block text-xs">Lembrete de Vencimento</span>
                  <span className="text-[11px] text-slate-400">Notificar parcelas próximas do vencimento</span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.due_reminder_enabled}
                    onChange={(e) => updateSetting('due_reminder_enabled', e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {settings.due_reminder_enabled && (
                <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                  <label className="block text-slate-300 font-bold text-[11px]">Notificar quantos dias antes?</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={settings.due_reminder_days_before}
                    onChange={(e) => updateSetting('due_reminder_days_before', Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-28 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-white font-mono text-xs font-bold focus:outline-none focus:border-cyan-500"
                  />
                  <span className="text-[11px] text-slate-500 block">
                    Atualmente: {settings.due_reminder_days_before} dia(s) antes
                  </span>
                </div>
              )}
            </div>

            {/* Alerta de Vencimento Hoje */}
            <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 flex items-center justify-between">
              <div>
                <span className="font-extrabold text-white block text-xs">Alerta de Vencimento Hoje</span>
                <span className="text-[11px] text-slate-400">Notificar quando parcelas vencem no dia atual</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.due_today_enabled}
                  onChange={(e) => updateSetting('due_today_enabled', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>

            {/* Confirmação de Pagamento */}
            <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 flex items-center justify-between">
              <div>
                <span className="font-extrabold text-white block text-xs">Confirmação de Pagamento</span>
                <span className="text-[11px] text-slate-400">Notificar quando uma parcela é marcada como paga</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.payment_confirmation_enabled}
                  onChange={(e) => updateSetting('payment_confirmation_enabled', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>

            {/* Parcela Atrasada */}
            <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 flex items-center justify-between">
              <div>
                <span className="font-extrabold text-white block text-xs">Alerta de Parcela em Atraso</span>
                <span className="text-[11px] text-slate-400">Notificar assim que uma parcela ultrapassar a data de vencimento</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.installment_overdue_enabled}
                  onChange={(e) => updateSetting('installment_overdue_enabled', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>

            {/* Repetição de Cobrança de Parcela Atrasada */}
            <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-extrabold text-white block text-xs">Repetição de Cobrança de Parcela Atrasada</span>
                  <span className="text-[11px] text-slate-400">Repetir notificação periodicamente até o pagamento ser quitado</span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.installment_overdue_repeat_enabled}
                    onChange={(e) => updateSetting('installment_overdue_repeat_enabled', e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {settings.installment_overdue_repeat_enabled && (
                <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                  <label className="block text-slate-300 font-bold text-[11px]">Repetir notificação a cada quantos dias?</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={settings.installment_overdue_repeat_every_days}
                    onChange={(e) => updateSetting('installment_overdue_repeat_every_days', Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-28 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-white font-mono text-xs font-bold focus:outline-none focus:border-cyan-500"
                  />
                  <span className="text-[11px] text-slate-500 block">
                    Atualmente: A cada {settings.installment_overdue_repeat_every_days} dia(s)
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* SEÇÃO 2: NOTIFICAÇÕES DE PROPOSTAS */}
        <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-5 shadow-lg">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
            <FileText className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-sm font-black text-white uppercase tracking-wider">Notificações de Propostas</h3>
              <p className="text-[11px] text-slate-400">Configure alertas para propostas pendentes de confirmação</p>
            </div>
          </div>

          <div className="space-y-4 text-xs">
            {/* Nova Proposta */}
            <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 flex items-center justify-between">
              <div>
                <span className="font-extrabold text-white block text-xs">Nova Proposta Criada</span>
                <span className="text-[11px] text-slate-400">Notificar quando uma nova proposta de empréstimo for emitida</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.proposal_new_enabled}
                  onChange={(e) => updateSetting('proposal_new_enabled', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>

            {/* Proposta Pendente */}
            <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-extrabold text-white block text-xs">Proposta Pendente de Análise</span>
                  <span className="text-[11px] text-slate-400">Notificar propostas não confirmadas / em análise</span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.proposal_pending_enabled}
                    onChange={(e) => updateSetting('proposal_pending_enabled', e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {settings.proposal_pending_enabled && (
                <div className="pt-2 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-300 font-bold text-[11px]">Notificar após quantos dias?</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={settings.proposal_pending_first_days}
                      onChange={(e) => updateSetting('proposal_pending_first_days', Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-white font-mono text-xs font-bold focus:outline-none focus:border-cyan-500"
                    />
                    <span className="text-[11px] text-slate-500 block mt-1">
                      Primeira notificação após {settings.proposal_pending_first_days} dia(s)
                    </span>
                  </div>

                  <div>
                    <label className="block text-slate-300 font-bold text-[11px]">Repetir notificação a cada quantos dias?</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={settings.proposal_pending_repeat_every_days}
                      onChange={(e) => updateSetting('proposal_pending_repeat_every_days', Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-white font-mono text-xs font-bold focus:outline-none focus:border-cyan-500"
                    />
                    <span className="text-[11px] text-slate-500 block mt-1">
                      Repetir a cada {settings.proposal_pending_repeat_every_days} dia(s)
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Proposta Aprovada / Recusada */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="font-extrabold text-white block text-xs">Proposta Aprovada</span>
                  <span className="text-[11px] text-slate-400">Aviso quando aprovada</span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.proposal_approved_enabled}
                    onChange={(e) => updateSetting('proposal_approved_enabled', e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="font-extrabold text-white block text-xs">Proposta Recusada</span>
                  <span className="text-[11px] text-slate-400">Aviso quando rejeitada</span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.proposal_rejected_enabled}
                    onChange={(e) => updateSetting('proposal_rejected_enabled', e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* SEÇÃO 3: NOTIFICAÇÕES FINANCEIRAS & DE EMPRÉSTIMOS */}
        <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-5 shadow-lg">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
            <DollarSign className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-sm font-black text-white uppercase tracking-wider">Notificações Financeiras e Empréstimos</h3>
              <p className="text-[11px] text-slate-400">Controle de novos empréstimos e movimentações de caixa</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 flex items-center justify-between">
              <div>
                <span className="font-extrabold text-white block text-xs">Novo Empréstimo</span>
                <span className="text-[11px] text-slate-400">Notificar cadastro de novo contrato</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.loan_new_enabled}
                  onChange={(e) => updateSetting('loan_new_enabled', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>

            <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 flex items-center justify-between">
              <div>
                <span className="font-extrabold text-white block text-xs">Pagamento Recebido</span>
                <span className="text-[11px] text-slate-400">Entrada de valores no caixa</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.payment_received_enabled}
                  onChange={(e) => updateSetting('payment_received_enabled', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>

            <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 flex items-center justify-between">
              <div>
                <span className="font-extrabold text-white block text-xs">Multa Gerada</span>
                <span className="text-[11px] text-slate-400">Alerta de incidência de multa diária</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.fine_generated_enabled}
                  onChange={(e) => updateSetting('fine_generated_enabled', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>

            <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 flex items-center justify-between">
              <div>
                <span className="font-extrabold text-white block text-xs">Juros Gerados</span>
                <span className="text-[11px] text-slate-400">Alerta de juros de mora calculados</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.interest_generated_enabled}
                  onChange={(e) => updateSetting('interest_generated_enabled', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>
          </div>
        </div>

        {/* SEÇÃO 4: CONFIGURAÇÕES DE PROGRAMAÇÃO E HORÁRIOS */}
        <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-5 shadow-lg">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
            <Clock className="w-5 h-5 text-purple-400" />
            <div>
              <h3 className="text-sm font-black text-white uppercase tracking-wider">Programação de Envio e Finais de Semana</h3>
              <p className="text-[11px] text-slate-400">Defina os horários e dias em que o sistema pode enviar alertas</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-slate-300 font-bold mb-1">Horário Inicial para Alertas</label>
              <input
                type="time"
                value={settings.start_time}
                onChange={(e) => updateSetting('start_time', e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-white font-mono font-bold focus:outline-none focus:border-cyan-500"
              />
              <p className="text-[10px] text-slate-500 mt-1">Horário a partir do qual as notificações são liberadas</p>
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">Horário Final para Alertas</label>
              <input
                type="time"
                value={settings.end_time}
                onChange={(e) => updateSetting('end_time', e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-white font-mono font-bold focus:outline-none focus:border-cyan-500"
              />
              <p className="text-[10px] text-slate-500 mt-1">Horário limite para encerramento dos avisos</p>
            </div>
          </div>

          <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 flex items-center justify-between text-xs">
            <div>
              <span className="font-extrabold text-white block text-xs">Enviar Notificações aos Finais de Semana</span>
              <span className="text-[11px] text-slate-400">Permitir disparos automáticos nos sábados e domingos</span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={settings.weekend_enabled}
                onChange={(e) => updateSetting('weekend_enabled', e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
            </label>
          </div>

          <div className="p-4 bg-slate-900/80 rounded-xl border border-slate-800 space-y-1.5 text-xs">
            <label className="block text-slate-300 font-bold text-xs">Retenção de Notificações Antigas (Dias)</label>
            <input
              type="number"
              min={7}
              max={180}
              value={settings.retention_days}
              onChange={(e) => updateSetting('retention_days', Math.max(7, parseInt(e.target.value) || 30))}
              className="w-32 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-white font-mono text-xs font-bold focus:outline-none focus:border-cyan-500"
            />
            <p className="text-[10px] text-slate-500">
              Notificações lidas com mais de {settings.retention_days} dias serão limpas automaticamente.
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-3 bg-gradient-to-r from-blue-600 via-cyan-500 to-cyan-400 hover:from-blue-500 text-slate-950 font-black rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-cyan-500/20 disabled:opacity-50 transition-all cursor-pointer"
          >
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Salvando...' : 'Salvar Alterações'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
