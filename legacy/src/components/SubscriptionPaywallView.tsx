import React, { useState } from 'react';
import {
  ShieldCheck,
  Check,
  AlertCircle,
  ExternalLink,
  LogOut,
  RefreshCw,
  Sparkles,
  Zap,
  Infinity as InfinityIcon,
  ArrowRight,
  Shield,
  CreditCard,
  QrCode,
  Lock,
} from 'lucide-react';
import { AlfaJurosLogoIcon } from './AlfaJurosLogo';
import {
  UserSubscription,
  AccessValidationResult,
} from '../types/subscription';
import { buildCaktoCheckoutUrl } from '../lib/caktoConfig';

interface Props {
  userEmail: string;
  userName?: string;
  currentSubscription: UserSubscription | null;
  accessValidation?: AccessValidationResult;
  onRefreshSubscription: () => Promise<void>;
  onLogout: () => void;
}

export const SubscriptionPaywallView: React.FC<Props> = ({
  userEmail,
  userName,
  currentSubscription,
  accessValidation,
  onRefreshSubscription,
  onLogout,
}) => {
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Links oficiais da Cakto com pré-preenchimento opcional do e-mail do usuário
  const monthlyCheckoutUrl = buildCaktoCheckoutUrl('monthly', {
    email: userEmail,
    name: userName || userEmail.split('@')[0],
    userId: currentSubscription?.user_id,
  });

  const annualCheckoutUrl = buildCaktoCheckoutUrl('annual', {
    email: userEmail,
    name: userName || userEmail.split('@')[0],
    userId: currentSubscription?.user_id,
  });

  const lifetimeCheckoutUrl = buildCaktoCheckoutUrl('lifetime', {
    email: userEmail,
    name: userName || userEmail.split('@')[0],
    userId: currentSubscription?.user_id,
  });

  const handleCheckPaymentStatus = async () => {
    setCheckingStatus(true);
    setError(null);
    setFeedbackMessage(null);
    try {
      await onRefreshSubscription();
      setFeedbackMessage('Verificação concluída! Se o pagamento já foi aprovado na Cakto, seu acesso será atualizado.');
    } catch {
      setError('Ainda não identificamos a confirmação do pagamento. Aguarde alguns instantes após concluir a compra na Cakto.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const isTrialExpired =
    accessValidation?.reason === 'trial_expired' ||
    (!accessValidation?.hasAccess && currentSubscription?.status === 'trialing');
  const isPastDue =
    accessValidation?.reason === 'past_due' || currentSubscription?.status === 'past_due';
  const isCanceled =
    accessValidation?.reason === 'canceled' || currentSubscription?.status === 'canceled';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between p-4 sm:p-6 lg:p-8 relative overflow-x-hidden">
      {/* Elementos visuais decorativos de fundo */}
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/2 -right-32 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 left-1/3 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Barra superior */}
      <header className="w-full max-w-6xl mx-auto flex items-center justify-between py-4 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <AlfaJurosLogoIcon className="w-10 h-10 shadow-lg shadow-cyan-500/20" />
          <div>
            <h1 className="text-lg font-black tracking-tight text-white flex items-center gap-2">
              ALFA<span className="text-cyan-400">JUROS</span>
              <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-500/20 text-amber-300 rounded-full border border-amber-500/30">
                Acesso Restrito
              </span>
            </h1>
            <p className="text-xs text-slate-400 font-medium">SISTEMA DE GESTÃO DE EMPRÉSTIMOS</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <p className="text-xs text-slate-400">Conectado como</p>
            <p className="text-xs font-semibold text-slate-200">{userEmail}</p>
          </div>
          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-900 border border-slate-800 hover:border-slate-700 transition-colors cursor-pointer"
            title="Sair da conta"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair</span>
          </button>
        </div>
      </header>

      {/* Conteúdo Central */}
      <main className="w-full max-w-6xl mx-auto my-auto py-8">
        <div className="text-center max-w-3xl mx-auto mb-10">
          {/* Tag de Alerta de Bloqueio */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-bold mb-4">
            <AlertCircle className="w-4 h-4 text-rose-400" />
            <span>Seu período de teste terminou ou seu plano expirou</span>
          </div>

          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight mb-3">
            Escolha seu plano para continuar
          </h2>

          <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto mb-2">
            Tenha controle absoluto dos seus clientes, empréstimos, parcelas e cobranças em um só lugar.
          </p>

          {isTrialExpired ? (
            <p className="text-sm font-bold text-amber-300">
              Seu período gratuito terminou. Clique em "Assinar Agora" no plano desejado para liberar seu acesso imediatamente.
            </p>
          ) : isPastDue ? (
            <p className="text-sm font-bold text-amber-300">
              Sua assinatura anterior está pendente. Escolha um dos planos abaixo para regularizar seu acesso.
            </p>
          ) : isCanceled ? (
            <p className="text-sm font-bold text-rose-300">
              Sua assinatura foi encerrada. Escolha um plano abaixo para restabelecer seu acesso imediato.
            </p>
          ) : (
            <p className="text-xs text-slate-400">
              Pagamento 100% seguro processado diretamente pela Cakto. Liberação instantânea via PIX ou Cartão.
            </p>
          )}
        </div>

        {/* FEEDBACK & ERROS */}
        {error && (
          <div className="max-w-xl mx-auto mb-6 p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-2xl text-xs text-rose-300 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {feedbackMessage && (
          <div className="max-w-xl mx-auto mb-6 p-3.5 bg-cyan-500/10 border border-cyan-500/30 rounded-2xl text-xs text-cyan-300 flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            <span>{feedbackMessage}</span>
          </div>
        )}

        {/* GRADE COM OS 3 PLANOS E BOTÕES DE ASSINAR AGORA */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10 items-stretch">
          
          {/* 1. PLANO MENSAL */}
          <div className="bg-slate-900/80 hover:bg-slate-900 border border-slate-800 hover:border-cyan-500/60 transition-all duration-200 rounded-3xl p-6 sm:p-7 flex flex-col justify-between relative shadow-xl shadow-slate-950/50">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-bold uppercase tracking-wider text-cyan-400">
                  PLANO MENSAL
                </span>
                <span className="text-[11px] font-semibold text-slate-400 bg-slate-800/80 px-2.5 py-1 rounded-full">
                  Recorrente
                </span>
              </div>

              <h3 className="text-2xl font-black text-white mb-2">Mensal</h3>
              <p className="text-xs text-slate-400 mb-6">
                Para quem prefere flexibilidade mensal sem compromisso de longo prazo.
              </p>

              <div className="mb-6 pb-6 border-b border-slate-800">
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl sm:text-4xl font-black text-white">R$ 29,90</span>
                  <span className="text-xs text-slate-400 font-medium">/mês</span>
                </div>
                <span className="text-[11px] text-slate-400 block mt-1">Cobrança mensal no Checkout da Cakto</span>
              </div>

              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
                Recursos incluídos:
              </p>
              <ul className="space-y-2.5 mb-6 text-xs text-slate-300">
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>Acesso ilimitado ao sistema</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>Cadastro completo de clientes</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>Controle de empréstimos e parcelas</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>Cálculo automático de juros e multas</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>Comprovantes e relatórios em PDF</span>
                </li>
              </ul>
            </div>

            {/* BOTÃO ASSINAR AGORA - LINK DIRETO CAKTO */}
            <a
              href={monthlyCheckoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3.5 px-4 rounded-xl font-bold text-xs tracking-wide transition-all cursor-pointer flex items-center justify-center gap-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-lg shadow-cyan-500/20 hover:scale-[1.02] active:scale-[0.98]"
            >
              <span>Assinar Agora</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* 2. PLANO ANUAL (DESTAQUE: MAIS ECONÔMICO) */}
          <div className="bg-slate-900 border-2 border-emerald-500 shadow-2xl shadow-emerald-950/60 rounded-3xl p-6 sm:p-7 flex flex-col justify-between relative md:-translate-y-2 ring-2 ring-emerald-500/30">
            {/* Badge de destaque superior */}
            <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-black text-[10px] sm:text-[11px] px-4 py-1 rounded-full uppercase tracking-wider shadow-lg shadow-emerald-500/30 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 fill-slate-950" />
              <span>MAIS RECOMENDADO</span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-4 mt-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  PLANO ANUAL
                </span>
                <span className="text-[11px] font-black text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-full">
                  16,4% de economia
                </span>
              </div>

              <h3 className="text-2xl font-black text-white mb-1">Anual</h3>
              <p className="text-xs text-slate-300 mb-4 font-medium">
                O melhor custo-benefício para quem utiliza o sistema no dia a dia.
              </p>

              {/* Informações detalhadas de economia */}
              <div className="p-3 bg-emerald-950/40 border border-emerald-500/30 rounded-2xl mb-4 space-y-1 text-left">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-emerald-300 uppercase tracking-wide">
                    ECONOMIZE R$ 58,90
                  </span>
                  <span className="text-[11px] font-black text-emerald-400">
                    R$ 24,99/mês
                  </span>
                </div>
                <p className="text-[10px] text-slate-300 leading-tight">
                  No plano mensal, 12 meses custariam R$ 358,80. No Anual, você paga apenas R$ 299,90 no ano.
                </p>
              </div>

              <div className="mb-6 pb-6 border-b border-slate-800">
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl sm:text-4xl font-black text-emerald-400">R$ 299,90</span>
                  <span className="text-xs text-slate-400 font-medium">/ano</span>
                </div>
                <span className="text-[11px] text-slate-400 block mt-1">Cobrança única anual recorrente via Cakto</span>
              </div>

              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
                Recursos incluídos:
              </p>
              <ul className="space-y-2.5 mb-6 text-xs text-slate-200">
                <li className="flex items-center gap-2.5">
                  <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" />
                  </div>
                  <span className="font-medium">Tudo do Plano Mensal</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" />
                  </div>
                  <span className="font-medium">Economia garantida de R$ 58,90</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" />
                  </div>
                  <span className="font-medium">Suporte prioritário via WhatsApp</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" />
                  </div>
                  <span className="font-medium">Sem reajustes durante 12 meses</span>
                </li>
              </ul>
            </div>

            {/* BOTÃO ASSINAR AGORA - LINK DIRETO CAKTO */}
            <a
              href={annualCheckoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-4 px-4 rounded-xl font-black text-xs tracking-wide transition-all cursor-pointer flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 shadow-lg shadow-emerald-500/30 hover:scale-[1.02] active:scale-[0.98]"
            >
              <span>Assinar Agora</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* 3. PLANO VITALÍCIO (DESTAQUE: ACESSO VITALÍCIO) */}
          <div className="bg-slate-900/80 hover:bg-slate-900 border border-slate-800 hover:border-amber-500/60 transition-all duration-200 rounded-3xl p-6 sm:p-7 flex flex-col justify-between relative shadow-xl shadow-slate-950/50">
            {/* Badge superior */}
            <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 font-black text-[10px] sm:text-[11px] px-4 py-1 rounded-full uppercase tracking-wider shadow-lg shadow-amber-500/30 flex items-center gap-1.5">
              <InfinityIcon className="w-3.5 h-3.5" />
              <span>ACESSO VITALÍCIO</span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-4 mt-2">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  PAGAMENTO ÚNICO
                </span>
                <span className="text-[11px] font-semibold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 rounded-full">
                  Sem renovação
                </span>
              </div>

              <h3 className="text-2xl font-black text-white mb-1">Vitalício</h3>
              <p className="text-xs text-slate-300 mb-4">
                Pague uma única vez e tenha acesso permanente ao sistema para sempre.
              </p>

              {/* Informações de Payback */}
              <div className="p-3 bg-amber-950/20 border border-amber-500/20 rounded-2xl mb-4 space-y-1.5 text-left text-[11px] text-slate-300">
                <p className="font-bold text-amber-300 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  Economia Definitiva
                </p>
                <p className="text-[10px] leading-relaxed text-slate-300">
                  Equivale a menos de 2 anos de mensalidade. Depois disso, o AlfaJuros é seu sem nenhum custo extra.
                </p>
              </div>

              <div className="mb-6 pb-6 border-b border-slate-800">
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl sm:text-4xl font-black text-amber-400">R$ 599,90</span>
                </div>
                <span className="text-[11px] text-slate-400 block mt-1">Pagamento único avulso • Sem mensalidades</span>
              </div>

              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
                Recursos incluídos:
              </p>
              <ul className="space-y-2.5 mb-6 text-xs text-slate-300">
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Acesso vitalício para sempre</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Todas as atualizações futuras inclusas</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Sem mensalidades ou surpresas</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Suporte prioritário contínuo</span>
                </li>
              </ul>
            </div>

            {/* BOTÃO ASSINAR AGORA - LINK DIRETO CAKTO */}
            <a
              href={lifetimeCheckoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3.5 px-4 rounded-xl font-bold text-xs tracking-wide transition-all cursor-pointer flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-lg shadow-amber-500/20 hover:scale-[1.02] active:scale-[0.98]"
            >
              <span>Assinar Agora</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

        </div>

        {/* BARRA INFORMATIVA & BOTÃO DE VERIFICAÇÃO APÓS PAGAMENTO */}
        <div className="max-w-xl mx-auto text-center space-y-4 pt-4">
          <button
            type="button"
            onClick={handleCheckPaymentStatus}
            disabled={checkingStatus}
            className="w-full py-3.5 px-6 rounded-2xl bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-bold transition-all flex items-center justify-center gap-2.5 cursor-pointer border border-slate-700/80 hover:border-cyan-500/50 shadow-lg"
          >
            <RefreshCw className={`w-4 h-4 text-cyan-400 ${checkingStatus ? 'animate-spin' : ''}`} />
            <span>{checkingStatus ? 'Consultando status do pagamento...' : 'Já efetuei o pagamento na Cakto (Atualizar Acesso)'}</span>
          </button>

          <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Checkout Seguro Cakto
            </span>
            <span className="flex items-center gap-1.5">
              <QrCode className="w-4 h-4 text-cyan-400" />
              PIX Instantâneo
            </span>
            <span className="flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-amber-400" />
              Cartão de Crédito
            </span>
            <span className="flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-slate-400" />
              Dados operacionais preservados
            </span>
          </div>
        </div>
      </main>

      {/* Rodapé */}
      <footer className="w-full max-w-6xl mx-auto text-center py-4 border-t border-slate-900 text-xs text-slate-500">
        <p>© 2026 ALFAJUROS - Sistema de Gestão de Empréstimos. Processamento seguro via Cakto.</p>
      </footer>
    </div>
  );
};
