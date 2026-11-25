import React from 'react';

interface AlfaJurosLogoProps {
  className?: string;
  size?: number | string;
  showText?: boolean;
  textColor?: string;
}

export const AlfaJurosLogoIcon: React.FC<{ className?: string }> = ({
  className = 'w-10 h-10',
}) => {
  return (
    <div
      className={`relative rounded-xl overflow-hidden bg-gradient-to-br from-[#0c1a2e] via-[#08101d] to-[#040811] border border-cyan-500/40 shadow-[0_0_15px_rgba(6,182,212,0.25)] flex items-center justify-center shrink-0 p-1.5 ${className}`}
    >
      <svg
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full object-contain"
      >
        <defs>
          {/* Gradiente Ciano Neon para a letra A */}
          <linearGradient id="ajGradA" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="50%" stopColor="#06b6d4" />
            <stop offset="100%" stopColor="#0284c7" />
          </linearGradient>

          {/* Gradiente Branco Puro / Platina para a letra J */}
          <linearGradient id="ajGradJWhite" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="70%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#E2E8F0" />
          </linearGradient>

          {/* Sombra sutil para destacar a sobreposição elegante do J */}
          <filter id="jDepthShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#000000" floodOpacity="0.6" />
          </filter>
        </defs>

        {/* Letra A - Geometria Moderna, Proporcional e Marcante */}
        <path
          d="M 40 20 L 16 80 L 28 80 L 33 64 L 47 64 L 52 80 L 64 80 L 40 20 Z M 40 38 L 45 53 L 35 53 Z"
          fill="url(#ajGradA)"
        />

        {/* Letra J - Em Branco Brilhante, Proporcional e Alinhada ao A */}
        <path
          d="M 66 20 L 77 20 L 77 64 C 77 75 68 81 55 81 C 43 81 37 75 37 66 L 48 66 C 48 70 51 72 55 72 C 60 72 66 68 66 62 L 66 20 Z"
          fill="url(#ajGradJWhite)"
          filter="url(#jDepthShadow)"
        />
      </svg>
    </div>
  );
};

export const AlfaJurosLogo: React.FC<AlfaJurosLogoProps> = ({
  className = '',
  showText = true,
}) => {
  return (
    <div className={`flex items-center gap-2.5 sm:gap-3 select-none ${className}`}>
      <AlfaJurosLogoIcon className="w-10 h-10 sm:w-11 sm:h-11" />
      {showText && (
        <div className="flex items-baseline gap-0.5">
          <span className="text-xl sm:text-2xl font-black tracking-tight text-cyan-400 font-sans drop-shadow-sm">
            Alfa<span className="text-white font-black">Juros</span>
          </span>
        </div>
      )}
    </div>
  );
};
