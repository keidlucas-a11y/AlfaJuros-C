import type { ReactNode } from 'react';
import { AlertCircle, Inbox } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatarBRL, type Centavos } from '@/lib/dinheiro';
import { Botao } from './Botao';

export function Cartao({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn('rounded-2xl border border-borda bg-superficie p-4 sm:p-5', className)}>{children}</section>;
}

type TomEtiqueta = 'neutro' | 'marca' | 'sucesso' | 'alerta' | 'perigo';
const TONS: Record<TomEtiqueta, string> = {
  neutro: 'bg-superficie-2 text-texto-suave',
  marca: 'bg-marca-suave text-marca-forte',
  sucesso: 'bg-sucesso-suave text-sucesso',
  alerta: 'bg-alerta-suave text-alerta',
  perigo: 'bg-perigo-suave text-perigo',
};

/** Etiqueta de status (ex.: "Paga", "Atrasada"). */
export function Etiqueta({ tom = 'neutro', children }: { tom?: TomEtiqueta; children: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', TONS[tom])}>
      {children}
    </span>
  );
}

/** Valor monetário formatado e alinhado; negativos em vermelho. */
export function Valor({ centavos, className, forte }: { centavos: Centavos; className?: string; forte?: boolean }) {
  return (
    <span className={cn('valor whitespace-nowrap', centavos < 0 && 'text-perigo', forte && 'font-bold', className)}>
      {formatarBRL(centavos)}
    </span>
  );
}

export function Esqueleto({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-superficie-2', className)} aria-hidden />;
}

/** Esqueleto de lista/tabela enquanto carrega. */
export function EsqueletoLista({ linhas = 5 }: { linhas?: number }) {
  return (
    <div className="flex flex-col gap-2" role="status" aria-label="Carregando">
      {Array.from({ length: linhas }, (_, i) => (
        <Esqueleto key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}

export function EstadoVazio({ titulo, descricao, acao }: { titulo: string; descricao?: string; acao?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-borda px-6 py-12 text-center">
      <Inbox className="size-10 text-texto-suave" aria-hidden />
      <div>
        <p className="font-semibold">{titulo}</p>
        {descricao && <p className="mt-1 text-sm text-texto-suave">{descricao}</p>}
      </div>
      {acao}
    </div>
  );
}

export function EstadoErro({ mensagem, aoTentarDeNovo }: { mensagem: string; aoTentarDeNovo?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border border-perigo/30 bg-perigo-suave px-6 py-10 text-center">
      <AlertCircle className="size-10 text-perigo" aria-hidden />
      <div>
        <p className="font-semibold">Não foi possível carregar</p>
        <p className="mt-1 text-sm text-texto-suave">{mensagem}</p>
      </div>
      {aoTentarDeNovo && (
        <Botao variante="secundario" onClick={aoTentarDeNovo}>
          Tentar de novo
        </Botao>
      )}
    </div>
  );
}

/** Cabeçalho padrão de página. */
export function CabecalhoPagina({ titulo, descricao, acoes }: { titulo: string; descricao?: string; acoes?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">{titulo}</h1>
        {descricao && <p className="mt-1 text-sm text-texto-suave">{descricao}</p>}
      </div>
      {acoes && <div className="flex flex-wrap gap-2">{acoes}</div>}
    </div>
  );
}
