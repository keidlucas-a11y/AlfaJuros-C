export interface AvatarOption {
  id: string;
  name: string;
  emoji: string;
  gradient: string;
  borderColor: string;
  glowColor: string;
  description: string;
}

export const AVATARS: AvatarOption[] = [
  {
    id: 'mago_capital',
    name: 'Mago do Capital',
    emoji: '🧙‍♂️',
    gradient: 'from-purple-600 via-indigo-600 to-pink-600',
    borderColor: 'border-purple-400',
    glowColor: 'shadow-purple-500/40',
    description: 'Transforma juros em ouro mágico'
  },
  {
    id: 'alien_turbo',
    name: 'Alien Turbo',
    emoji: '👽',
    gradient: 'from-emerald-600 via-teal-600 to-lime-500',
    borderColor: 'border-emerald-400',
    glowColor: 'shadow-emerald-500/40',
    description: 'Empréstimos na velocidade da luz'
  },
  {
    id: 'cyber_bot',
    name: 'Cyber Bot 3000',
    emoji: '🤖',
    gradient: 'from-cyan-600 via-blue-600 to-violet-600',
    borderColor: 'border-cyan-400',
    glowColor: 'shadow-cyan-500/40',
    description: 'Cálculos de amortização quânticos'
  },
  {
    id: 'capivara_paz',
    name: 'Capivara da Paz',
    emoji: '🦫',
    gradient: 'from-amber-800 via-amber-700 to-stone-800',
    borderColor: 'border-amber-400',
    glowColor: 'shadow-amber-500/40',
    description: 'Tranquilidade e paz no fluxo de caixa'
  },
  {
    id: 'ninja_credito',
    name: 'Ninja do Crédito',
    emoji: '🥷',
    gradient: 'from-slate-800 via-slate-900 to-zinc-800',
    borderColor: 'border-slate-400',
    glowColor: 'shadow-slate-500/40',
    description: 'Cobra no silêncio da noite'
  },
  {
    id: 'leao_juros',
    name: 'Leão dos Juros',
    emoji: '🦁',
    gradient: 'from-amber-600 via-orange-600 to-yellow-500',
    borderColor: 'border-amber-400',
    glowColor: 'shadow-amber-500/40',
    description: 'O rei da selva financeira'
  },
  {
    id: 'tubarao_pix',
    name: 'Tubarão do Pix',
    emoji: '🦈',
    gradient: 'from-blue-600 via-teal-600 to-cyan-500',
    borderColor: 'border-blue-400',
    glowColor: 'shadow-blue-500/40',
    description: 'Devora as taxas do mercado'
  },
  {
    id: 'panda_agiota',
    name: 'Panda Agiota',
    emoji: '🐼',
    gradient: 'from-emerald-700 via-zinc-800 to-slate-900',
    borderColor: 'border-emerald-500',
    glowColor: 'shadow-emerald-500/40',
    description: 'Fofo por fora, rigoroso na cobrança'
  },
  {
    id: 'fantasma_caixa',
    name: 'Fantasma do Caixa',
    emoji: '👻',
    gradient: 'from-indigo-600 via-purple-500 to-sky-400',
    borderColor: 'border-indigo-400',
    glowColor: 'shadow-indigo-500/40',
    description: 'Aparece quando a parcela vence'
  },
  {
    id: 'dragao_ouro',
    name: 'Dragão de Ouro',
    emoji: '🐉',
    gradient: 'from-yellow-500 via-amber-600 to-red-600',
    borderColor: 'border-yellow-400',
    glowColor: 'shadow-yellow-500/40',
    description: 'Guardião do tesouro da AlfaJuros'
  },
  {
    id: 'diabo_furia',
    name: 'Diabo do Cheque',
    emoji: '👿',
    gradient: 'from-red-700 via-rose-800 to-purple-900',
    borderColor: 'border-red-500',
    glowColor: 'shadow-red-500/40',
    description: 'Aplica a multa diária sem dó'
  },
  {
    id: 'tigre_fortecred',
    name: 'Tigre Fortecred',
    emoji: '🐯',
    gradient: 'from-orange-500 via-amber-600 to-red-700',
    borderColor: 'border-orange-400',
    glowColor: 'shadow-orange-500/40',
    description: 'Agilidade na aprovação de crédito'
  },
  {
    id: 'foguete_lucro',
    name: 'Foguete do Lucro',
    emoji: '🚀',
    gradient: 'from-orange-600 via-red-600 to-yellow-500',
    borderColor: 'border-orange-400',
    glowColor: 'shadow-orange-500/40',
    description: 'Decolagem rumo ao faturamento recorde'
  },
  {
    id: 'rei_emprestimo',
    name: 'Rei do Empréstimo',
    emoji: '👑',
    gradient: 'from-yellow-400 via-amber-500 to-yellow-600',
    borderColor: 'border-yellow-300',
    glowColor: 'shadow-yellow-400/40',
    description: 'Soberano absoluto dos contratos'
  },
  {
    id: 'coringa_cobranca',
    name: 'Coringa da Cobrança',
    emoji: '🤡',
    gradient: 'from-purple-700 via-fuchsia-600 to-green-500',
    borderColor: 'border-fuchsia-400',
    glowColor: 'shadow-fuchsia-500/40',
    description: 'Transforma atraso em risada... ou cobrança!'
  }
];

export const DEFAULT_AVATAR_ID = 'alien_turbo';

export function getAvatarById(id?: string): AvatarOption {
  if (!id) return AVATARS[1]; // Padrão oficial: Alien Turbo (alien_turbo)
  const found = AVATARS.find((a) => a.id === id);
  return found || AVATARS[1];
}

import { getTenantStorageKey } from './tenantIsolation';

export function getStoredAvatarId(userId?: string | null): string {
  try {
    const key = getTenantStorageKey('avatar', userId);
    if (!key) return DEFAULT_AVATAR_ID;
    return localStorage.getItem(key) || DEFAULT_AVATAR_ID;
  } catch {
    return DEFAULT_AVATAR_ID;
  }
}

export function setStoredAvatarId(id: string, userId?: string | null): void {
  try {
    const key = getTenantStorageKey('avatar', userId);
    if (!key) return;
    localStorage.setItem(key, id);
  } catch (e) {
    console.warn('Erro ao salvar avatar:', e);
  }
}
