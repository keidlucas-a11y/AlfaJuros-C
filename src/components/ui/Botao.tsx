import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

type Variante = 'primario' | 'secundario' | 'fantasma' | 'perigo';
type Tamanho = 'sm' | 'md' | 'lg';

const VARIANTES: Record<Variante, string> = {
  primario: 'reflexo bg-marca text-sobre-marca hover:bg-marca-forte shadow-[0_0_20px_-6px_rgb(var(--neon)/0.6)] hover:shadow-[0_0_28px_-4px_rgb(var(--neon)/0.75)]',
  secundario: 'bg-superficie-2 text-texto border border-borda hover:border-marca/50 hover:text-marca',
  fantasma: 'text-texto-suave hover:bg-superficie-2 hover:text-texto',
  perigo: 'bg-perigo text-white hover:opacity-90 shadow-sm',
};

const TAMANHOS: Record<Tamanho, string> = {
  sm: 'h-8 px-3 text-sm gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-5 text-base gap-2',
};

export interface BotaoProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: Variante;
  tamanho?: Tamanho;
  carregando?: boolean;
  icone?: ReactNode;
  larguraTotal?: boolean;
}

/**
 * Botão padrão. Enquanto `carregando`, fica desabilitado: isso impede o clique
 * duplo em operações financeiras.
 */
export function Botao({
  variante = 'primario',
  tamanho = 'md',
  carregando = false,
  icone,
  larguraTotal,
  className,
  children,
  disabled,
  type = 'button',
  ...resto
}: BotaoProps) {
  return (
    <button
      type={type}
      disabled={disabled || carregando}
      aria-busy={carregando || undefined}
      className={cn(
        'inline-flex select-none items-center justify-center rounded-xl font-bold transition-all active:scale-[0.98]',
        'disabled:cursor-not-allowed disabled:opacity-50',
        VARIANTES[variante],
        TAMANHOS[tamanho],
        larguraTotal && 'w-full',
        className,
      )}
      {...resto}
    >
      {carregando ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icone}
      {children}
    </button>
  );
}
