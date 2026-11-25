import React, { useState } from 'react';
import {
  X,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Clock,
  ExternalLink,
  ShieldAlert,
  Sparkles,
  RefreshCw,
  Ban,
  Infinity as InfinityIcon,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import {
  UserSubscription,
  SAAS_PLANS,
  AccessValidationResult,
  PlanType,
} from '../types/subscription';
import { cancelUserSubscription } from '../lib/subscriptionService';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  subscription: UserSubscription | null;
  accessValidation?: AccessValidationResult;
  userEmail?: string;
  userId?: string;
  userName?: string;
  onRefreshSubscription: () => Promise<void>;
  onOpenPaywall?: () => void;
}

export const MySubscriptionModal: React.FC<Props> = ({
  isOpen,
  onClose,
  subscription,
  accessValidation,
  userEmail,
  userId,
  userName,
  onRefreshSubscription,
  onOpenPaywall,
}) => {
  const [isCanceling, setIsCanceling] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelFeedback, setCancelFeedback] = useState<{ success?: boolean; message?: string } | null>(null);

  if (!isOpen) return null;

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return 'Não definida';
    try {
      return new Date(dateStr).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  const isLifetime =
    subscription?.access_type === 'lifetime' ||
    subscription?.plan === 'lifetime' ||
    subscription?.plan_type === 'vitalicio' ||
    accessValidation?.accessType === 'lifetime' ||
    accessValidation?.plan === 'lifetime';

  const isTrial =
    !isLifetime &&
    (subscription?.status === 'trialing' ||
      accessValidation?.reason === 'trial_active' ||
      (subscription?.status === 'pending' && Boolean(subscription?.trial_ends_at)));

  const isMensal =
    !isLifetime &&
    (subscription?.plan_type === 'mensal' ||
      subscription?.plan === 'monthly' ||
      accessValidation?.plan === 'monthly' ||
      (typeof subscription?.plan_id === 'string' &&
        (subscription.plan_id.includes('m2xgmyr') || subscription.plan_id.includes('1132544'))));

  const currentPlanKey: PlanType = isLifetime
    ? 'lifetime'
    : isMensal
    ? 'monthly'
    : 'annual';

  const planInfo = SAAS_PLANS[currentPlanKey] || SAAS_PLANS.annual;

  const expirationDate = subscription?.expires_at || subscription?.current_period_end;
  const subscriptionDaysRemaining =
    accessValidation?.subscriptionDaysRemaining !== undefined && accessValidation.subscriptionDaysRemaining > 0
      ? accessValidation.subscriptionDaysRemaining
      : expirationDate
      ? Math.max(0, Math.ceil((new Date(expirationDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
      : 0;

  const getStatusBadge = (status?: string) => {
    if (isLifetime) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/15 border border-amber-500/30 text-amber-300">
          <InfinityIcon className="w-3.5 h-3.5 text-amber-400" />
          Acesso Vitalício Ativo
        </span>
      );
    }

    if (isTrial) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-cyan-500/10 border border-cyan-500/30 text-cyan-300">
          <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
          Teste Gratuito (5 dias)
        </span>
      );
    }

    switch (status) {
      case 'active':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Ativa
          </span>
        );
      case 'past_due':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/10 border border-amber-500/30 text-amber-400">
            <AlertCircle className="w-3.5 h-3.5" />
            Pagamento Atrasado
          </span>
        );
      case 'canceled':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-500/10 border border-rose-500/30 text-rose-400">
            <Ban className="w-3.5 h-3.5" />
            Cancelada
          </span>
        );
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
            <Clock className="w-3.5 h-3.5" />
            Aguardando Pagamento
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-700/50 border border-slate-600 text-slate-300">
            {status || 'Sem Assinatura'}
          </span>
        );
    }
  };

  const handleExecuteCancel = async () => {
    setIsCanceling(true);
    setCancelFeedback(null);
    try {
      const res = await cancelUserSubscription();
      if (!res.success) {
        throw new Error(res.error || 'Falha ao registrar cancelamento.');
      }
      setCancelFeedback({
        success: true,
        message: 'Renovação cancelada. Seu acesso permanecerá liberado até o final do período vigente.',
      });
      await onRefreshSubscription();
      setConfirmCancelOpen(false);
    } catch (err: any) {
      setCancelFeedback({
        success: false,
        message: err.message || 'Erro ao registrar cancelamento.',
      });
    } finally {
      setIsCanceling(false);
    }
  };

  const identifier =
    subscription?.provider_order_id ||
    subscription?.provider_subscription_id ||
    subscription?.provider_payment_id ||
    subscription?.provider_transaction_id;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
      <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl shadow-slate-950/80 relative overflow-hidden">
        {/* Glow decorativo */}
        <div className="absolute top-0 right-0 w-48 h-48 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Cabeçalho */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">Minha Assinatura</h3>
              <p className="text-xs text-slate-400">Detalhes do seu plano e acesso</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mensagem de Feedback */}
        {cancelFeedback && (
          <div
            className={`mt-4 p-3.5 rounded-2xl text-xs flex items-start gap-2.5 ${
              cancelFeedback.success
                ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'
            }`}
          >
            {cancelFeedback.success ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
            )}
            <span>{cancelFeedback.message}</span>
          </div>
        )}

        {/* Informações da Assinatura */}
        <div className="mt-6 space-y-4">
          <div className="flex items-center justify-between p-4 bg-slate-950/60 border border-slate-800/80 rounded-2xl">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Status do Acesso
              </span>
              <div className="mt-1">{getStatusBadge(subscription?.status)}</div>
            </div>

            <div className="text-right">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Valor do Plano
              </span>
              <div className="mt-0.5">
                {isTrial ? (
                  <span className="text-base font-bold text-emerald-400">
                    Gratuito{' '}
                    <span className="text-xs text-slate-400 font-normal">(R$ 0,00)</span>
                  </span>
                ) : isLifetime ? (
                  <span className="text-base font-bold text-amber-300">
                    R$ 599,90{' '}
                    <span className="text-xs text-slate-400 font-normal">(único)</span>
                  </span>
                ) : isMensal ? (
                  <span className="text-base font-bold text-white">
                    R$ 29,90{' '}
                    <span className="text-xs text-slate-400 font-normal">/mês</span>
                  </span>
                ) : (
                  <span className="text-base font-bold text-white">
                    R$ 299,90{' '}
                    <span className="text-xs text-slate-400 font-normal">/ano</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Se for Plano Vitalício */}
          {isLifetime ? (
            <div className="p-4 bg-amber-950/20 border border-amber-500/30 rounded-2xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <InfinityIcon className="w-4 h-4 text-amber-400" />
                  Acesso Vitalício Permanente
                </span>
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Sem Renovação
                </span>
              </div>
              <p className="text-[11px] text-slate-300">
                Parabéns! Sua conta possui acesso vitalício permanente. Você tem direito irrestrito a todas as funcionalidades do AlfaJuros sem cobrança de mensalidades.
              </p>
            </div>
          ) : isTrial ? (
            /* Se estiver no Trial de 5 dias */
            <div className="p-4 bg-cyan-950/30 border border-cyan-500/30 rounded-2xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-cyan-400" />
                  Período de Teste Gratuito
                </span>
                <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                  {accessValidation?.trialDaysRemaining === 1
                    ? 'Termina amanhã'
                    : accessValidation?.trialDaysRemaining === 0
                    ? 'Termina hoje'
                    : `${accessValidation?.trialDaysRemaining ?? 5} dias restantes`}
                </span>
              </div>
              <p className="text-[11px] text-slate-300">
                Você está utilizando o período gratuito de 5 dias com acesso a todas as funcionalidades do sistema.
              </p>
              <div className="grid grid-cols-2 gap-2 pt-2 text-[11px] text-slate-400 border-t border-cyan-500/20">
                <div>
                  <span className="block text-slate-500">Início:</span>
                  <span className="font-medium text-slate-200">{formatDate(subscription?.trial_started_at)}</span>
                </div>
                <div>
                  <span className="block text-slate-500">Término:</span>
                  <span className="font-medium text-slate-200">{formatDate(subscription?.trial_ends_at)}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Contador de Dias Restantes em Destaque */}
              <div className="p-4 bg-gradient-to-r from-emerald-950/40 via-cyan-950/30 to-slate-900 border border-emerald-500/30 rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-emerald-400" />
                    Tempo Restante de Assinatura
                  </span>
                  <span className="text-xs font-black px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    {subscriptionDaysRemaining === 1
                      ? '1 dia restante'
                      : subscriptionDaysRemaining === 0
                      ? 'Expira hoje'
                      : `${subscriptionDaysRemaining} dias restantes`}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">
                  Seu acesso está ativo e liberado até{' '}
                  <span className="font-bold text-white">{formatDate(expirationDate)}</span>.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 bg-slate-950/40 border border-slate-800/60 rounded-xl">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                    Plano Atual
                  </span>
                  <p className="text-xs font-bold text-slate-200 mt-0.5">
                    {currentPlanKey === 'annual'
                      ? 'Plano Anual Recorrente'
                      : currentPlanKey === 'lifetime'
                      ? 'Plano Vitalício (Permanente)'
                      : 'Plano Mensal Recorrente'}
                  </p>
                </div>

                <div className="p-3.5 bg-slate-950/40 border border-slate-800/60 rounded-xl">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                    Vigência Atual
                  </span>
                  <p className="text-xs font-bold text-slate-200 mt-0.5">
                    {formatDate(expirationDate)}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Código de cobrança / assinatura na Cakto */}
          {identifier && (
            <div className="p-3.5 bg-slate-950/40 border border-slate-800/60 rounded-xl">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                Identificador da Transação (Cakto)
              </span>
              <p className="text-xs font-mono text-cyan-300 mt-0.5 truncate">
                {identifier}
              </p>
            </div>
          )}
        </div>

        {/* Confirmação de cancelamento para planos recorrentes */}
        {confirmCancelOpen ? (
          <div className="mt-6 p-4 bg-rose-950/30 border border-rose-500/30 rounded-2xl">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-xs font-bold text-white">Deseja realmente cancelar a renovação?</h4>
                <p className="text-[11px] text-slate-300 mt-1">
                  Seus dados operacionais (clientes, empréstimos, parcelas e relatórios) <strong>NÃO</strong> serão apagados. Você continuará com acesso liberado até{' '}
                  <span className="font-semibold text-rose-300">{formatDate(subscription?.current_period_end)}</span>.
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmCancelOpen(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={handleExecuteCancel}
                    disabled={isCanceling}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {isCanceling && <RefreshCw className="w-3 h-3 animate-spin" />}
                    <span>Confirmar Cancelamento</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-6 space-y-2.5">
            {/* Ações de acordo com o plano */}
            {isLifetime ? (
              <div className="flex items-center justify-center gap-2 py-2 px-3 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                <span>Seu acesso é permanente e não possui renovações pendentes.</span>
              </div>
            ) : isTrial ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onOpenPaywall) onOpenPaywall();
                }}
                className="w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer border border-emerald-400/30"
              >
                <Sparkles className="w-4 h-4 text-slate-950" />
                <span>Escolher um Plano Definitivo (a partir de R$ 29,90)</span>
              </button>
            ) : subscription?.status === 'canceled' ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onOpenPaywall) onOpenPaywall();
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Reativar / Renovar Acesso</span>
              </button>
            ) : subscription?.status === 'active' ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenPaywall) onOpenPaywall();
                  }}
                  className="w-full py-2 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Alterar Plano (Anual ou Vitalício)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCancelOpen(true)}
                  className="w-full py-2 px-4 rounded-xl bg-slate-900 border border-slate-800 hover:border-rose-900/60 hover:bg-rose-950/20 text-slate-400 hover:text-rose-300 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Cancelar Renovação Automática</span>
                </button>
              </div>
            ) : null}
          </div>
        )}

        <div className="mt-6 pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
          <span>Checkout e Pagamento: Cakto</span>
          <button
            onClick={onClose}
            className="text-slate-300 hover:text-white font-medium cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
