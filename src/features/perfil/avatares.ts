/** Avatares divertidos (como na versão antiga): emoji sobre um gradiente. O id fica em perfis.avatar. */
export interface Avatar {
  id: string;
  nome: string;
  emoji: string;
  /** Classes do Tailwind escritas por extenso para o build encontrar. */
  fundo: string;
}

export const AVATARES: Avatar[] = [
  { id: 'raio_volt', nome: 'Raio Volt', emoji: '⚡', fundo: 'from-lime-400 via-lime-600 to-emerald-800' },
  { id: 'cyber_bot', nome: 'Cyber Bot', emoji: '🤖', fundo: 'from-cyan-500 via-blue-600 to-violet-700' },
  { id: 'alien_turbo', nome: 'Alien Turbo', emoji: '👽', fundo: 'from-emerald-500 via-teal-600 to-lime-500' },
  { id: 'mago_capital', nome: 'Mago do Capital', emoji: '🧙‍♂️', fundo: 'from-purple-600 via-indigo-600 to-pink-600' },
  { id: 'leao_juros', nome: 'Leão dos Juros', emoji: '🦁', fundo: 'from-amber-400 via-orange-500 to-red-600' },
  { id: 'ninja_credito', nome: 'Ninja do Crédito', emoji: '🥷', fundo: 'from-slate-700 via-slate-900 to-zinc-800' },
  { id: 'capivara_paz', nome: 'Capivara da Paz', emoji: '🦫', fundo: 'from-amber-700 via-amber-800 to-stone-800' },
  { id: 'foguete', nome: 'Foguete', emoji: '🚀', fundo: 'from-sky-500 via-indigo-600 to-fuchsia-600' },
  { id: 'tubarao', nome: 'Tubarão', emoji: '🦈', fundo: 'from-blue-500 via-blue-700 to-slate-900' },
  { id: 'diamante', nome: 'Diamante', emoji: '💎', fundo: 'from-cyan-300 via-sky-500 to-indigo-600' },
  { id: 'coroa', nome: 'Rei da Cobrança', emoji: '👑', fundo: 'from-yellow-300 via-amber-500 to-orange-700' },
  { id: 'fantasma', nome: 'Fantasma', emoji: '👻', fundo: 'from-zinc-300 via-slate-500 to-slate-800' },
];

export function avatarPorId(id: string | null | undefined): Avatar | null {
  return AVATARES.find((a) => a.id === id) ?? null;
}
