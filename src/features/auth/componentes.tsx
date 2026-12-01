import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { CampoBase, type CampoTextoProps } from '@/components/ui/Campo';
import { cn } from '@/lib/cn';
import { forcaSenha } from './esquemas';

/** Moldura das telas de entrada: marca no topo e cartão central. */
export function LayoutAutenticacao({ titulo, descricao, children, rodape }: { titulo: string; descricao?: string; children: ReactNode; rodape?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <Link to="/entrar" className="mb-8 flex items-center gap-3" aria-label="AlfaJuros">
        <img src="/alfajuros_logo.svg" alt="" className="size-11 rounded-2xl" />
        <span className="text-left leading-tight">
          <span className="block text-xl font-extrabold tracking-tight">AlfaJuros</span>
          <span className="block text-xs text-texto-suave">Gestão de empréstimos</span>
        </span>
      </Link>
      <main className="w-full max-w-sm rounded-3xl border border-borda bg-superficie p-6 shadow-sm sm:p-8">
        <h1 className="text-xl font-bold">{titulo}</h1>
        {descricao && <p className="mt-1 text-sm text-texto-suave">{descricao}</p>}
        <div className="mt-6">{children}</div>
      </main>
      {rodape && <div className="mt-6 text-center text-sm text-texto-suave">{rodape}</div>}
    </div>
  );
}

export function Alerta({ tipo, children }: { tipo: 'erro' | 'sucesso'; children: ReactNode }) {
  const Icone = tipo === 'erro' ? AlertCircle : CheckCircle2;
  return (
    <div
      role={tipo === 'erro' ? 'alert' : 'status'}
      className={cn(
        'flex gap-2 rounded-xl px-3 py-2.5 text-sm',
        tipo === 'erro' ? 'bg-perigo-suave text-perigo' : 'bg-sucesso-suave text-sucesso',
      )}
    >
      <Icone className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

const ESTILO =
  'h-10 w-full rounded-xl border border-borda bg-superficie pl-3 pr-10 text-sm text-texto placeholder:text-texto-suave/70 ' +
  'transition-colors focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/25 aria-[invalid=true]:border-perigo';

/** Campo de senha com botão de mostrar/ocultar e, opcionalmente, barra de força. */
export function CampoSenha({ mostrarForca, valorAtual, rotulo, erro, ajuda, obrigatorio, className, ...input }: CampoTextoProps & { mostrarForca?: boolean; valorAtual?: string }) {
  const [visivel, setVisivel] = useState(false);
  const forca = forcaSenha(valorAtual ?? '');
  const ROTULOS = ['', 'Fraca', 'Razoável', 'Boa', 'Forte'] as const;
  const CORES = ['', 'bg-perigo', 'bg-alerta', 'bg-marca', 'bg-sucesso'] as const;
  return (
    <CampoBase rotulo={rotulo} erro={erro} ajuda={ajuda} obrigatorio={obrigatorio} className={className}>
      {(a11y) => (
        <>
          <div className="relative">
            <input {...input} {...a11y} type={visivel ? 'text' : 'password'} className={ESTILO} />
            <button
              type="button"
              onClick={() => setVisivel((v) => !v)}
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-xl text-texto-suave hover:text-texto"
              aria-label={visivel ? 'Ocultar senha' : 'Mostrar senha'}
              aria-pressed={visivel}
            >
              {visivel ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          {mostrarForca && forca > 0 && (
            <div className="flex items-center gap-2" aria-live="polite">
              <div className="flex flex-1 gap-1">
                {[1, 2, 3, 4].map((n) => (
                  <span key={n} className={cn('h-1 flex-1 rounded-full', n <= forca ? CORES[forca] : 'bg-superficie-2')} />
                ))}
              </div>
              <span className="text-xs text-texto-suave">{ROTULOS[forca]}</span>
            </div>
          )}
        </>
      )}
    </CampoBase>
  );
}
