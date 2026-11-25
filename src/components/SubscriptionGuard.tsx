import React from 'react';
import { UserSubscription, AccessValidationResult } from '../types/subscription';
import { SubscriptionPaywallView } from './SubscriptionPaywallView';
import { RefreshCw } from 'lucide-react';

interface SubscriptionGuardProps {
  isLoading: boolean;
  userEmail: string;
  userName?: string;
  userId: string;
  subscription: UserSubscription | null;
  accessValidation: AccessValidationResult;
  onRefreshSubscription: () => Promise<void>;
  onSignOut: () => void;
  children: React.ReactNode;
}

/**
 * SubscriptionGuard: Camada central de proteção e autorização global.
 * 
 * Fluxo obrigatório:
 * Usuário autenticado
 *        ↓
 * Verificar acesso no backend (Postgres/Supabase)
 *        ↓
 * ┌─────────────────────────┐
 * │ Trial válido?           │
 * │ OU assinatura ativa?    │
 * └─────────────────────────┘
 *        ↓
 *      SIM → Renderiza o aplicativo completo (children)
 *      NÃO → Renderiza ESTRITAMENTE a tela "Escolha seu plano"
 * 
 * Impede que qualquer componente interno (dashboard, clientes, empréstimos, etc.)
 * seja renderizado ou acessado se o usuário não possuir autorização ativa.
 */
export const SubscriptionGuard: React.FC<SubscriptionGuardProps> = ({
  isLoading,
  userEmail,
  userName,
  subscription,
  accessValidation,
  onRefreshSubscription,
  onSignOut,
  children,
}) => {
  // 1. Estado de carregamento do veredito de autorização
  if (isLoading || accessValidation.status === 'verifying') {
    // Se o usuário já possui acesso válido em cache ou inicializado, renderiza diretamente
    // evitando qualquer piscar de tela ou spinner desnecessário
    if (accessValidation.hasAccess) {
      return <>{children}</>;
    }
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-slate-100">
        <div className="w-12 h-12 rounded-full border-4 border-cyan-500/20 border-t-cyan-400 animate-spin mb-4" />
        <h3 className="text-base font-extrabold text-white">AlfaJuros • Carregando sistema...</h3>
        <p className="text-xs text-slate-400 mt-1">
          Validando credenciais e inicializando painel seguro.
        </p>
      </div>
    );
  }

  // 2. SE NÃO POSSUI ACESSO VÁLIDO:
  // Redireciona e renderiza ESTRITAMENTE a tela "Escolha seu plano",
  // bloqueando qualquer possibilidade de navegação ou renderização dos módulos internos.
  if (!accessValidation.hasAccess) {
    return (
      <SubscriptionPaywallView
        userEmail={userEmail}
        userName={userName}
        currentSubscription={subscription}
        accessValidation={accessValidation}
        onRefreshSubscription={onRefreshSubscription}
        onLogout={onSignOut}
      />
    );
  }

  // 3. SE POSSUI ACESSO VÁLIDO (Trial de 5 dias vigente OU Assinatura ativa):
  // Libera a renderização da aplicação.
  return <>{children}</>;
};
