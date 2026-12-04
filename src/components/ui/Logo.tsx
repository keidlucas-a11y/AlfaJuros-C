import { cn } from '@/lib/cn';

/** Monograma AJ: A em azul cobalto, J branco, no quadro escuro da versão antiga. */
export function LogoIcone({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'logo-brilho flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#5b9aff]/40 bg-gradient-to-br from-[#10203f] via-[#0a1430] to-[#060a16] p-1.5',
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 100 100" fill="none" className="size-full">
        <defs>
          <linearGradient id="ajGradA" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#cfe0ff" />
            <stop offset="50%" stopColor="#5b9aff" />
            <stop offset="100%" stopColor="#2f6fe8" />
          </linearGradient>
          <linearGradient id="ajGradJ" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="70%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#E2E8F0" />
          </linearGradient>
          <filter id="ajSombraJ" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#000000" floodOpacity="0.6" />
          </filter>
        </defs>
        <path d="M 40 20 L 16 80 L 28 80 L 33 64 L 47 64 L 52 80 L 64 80 L 40 20 Z M 40 38 L 45 53 L 35 53 Z" fill="url(#ajGradA)" />
        <path
          d="M 66 20 L 77 20 L 77 64 C 77 75 68 81 55 81 C 43 81 37 75 37 66 L 48 66 C 48 70 51 72 55 72 C 60 72 66 68 66 62 L 66 20 Z"
          fill="url(#ajGradJ)"
          filter="url(#ajSombraJ)"
        />
      </svg>
    </span>
  );
}

/** Logo completo: monograma + "Alfa" em azul cobalto e "Juros" no tom do texto. */
export function Logo({ className, tamanho = 'md' }: { className?: string; tamanho?: 'md' | 'lg' }) {
  return (
    <span className={cn('flex select-none items-center gap-2.5', className)}>
      <LogoIcone className={tamanho === 'lg' ? 'size-12' : 'size-10'} />
      <span className={cn('texto-neon font-black tracking-tight text-marca', tamanho === 'lg' ? 'text-3xl' : 'text-xl sm:text-2xl')}>
        Alfa<span className="text-texto">Juros</span>
      </span>
    </span>
  );
}
