import { cn } from '@/lib/cn';
import { useNomeUsuario } from '@/features/auth/sessao';
import { avatarPorId, type Avatar } from './avatares';
import { usePerfil } from './api';

export function iniciaisDe(nome: string) {
  return (
    nome
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || '?'
  );
}

const TAMANHOS = {
  sm: 'size-9 rounded-xl text-base',
  md: 'size-10 rounded-xl text-lg',
  lg: 'size-14 rounded-2xl text-3xl',
  xl: 'size-24 rounded-3xl text-5xl',
};

/** Desenho do avatar: emoji sobre gradiente, ou as iniciais se não escolheu um. */
export function DesenhoAvatar({ avatar, nome, tamanho = 'md', className }: { avatar: Avatar | null; nome: string; tamanho?: keyof typeof TAMANHOS; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 select-none items-center justify-center border font-black',
        avatar ? cn('border-white/20 bg-gradient-to-br shadow-lg', avatar.fundo) : 'border-marca/40 bg-gradient-to-br from-marca/30 via-cyan-500/15 to-marca/10 text-texto',
        TAMANHOS[tamanho],
        !avatar && tamanho !== 'xl' && 'text-sm',
        className,
      )}
    >
      {avatar ? avatar.emoji : iniciaisDe(nome)}
    </span>
  );
}

/** Avatar do usuário logado (perfil salvo). */
export function AvatarUsuario({ tamanho = 'md', className }: { tamanho?: keyof typeof TAMANHOS; className?: string }) {
  const perfil = usePerfil();
  const nome = useNomeUsuario();
  return <DesenhoAvatar avatar={avatarPorId(perfil.data?.avatar)} nome={nome} tamanho={tamanho} className={className} />;
}
