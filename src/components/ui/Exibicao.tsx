import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AlertCircle, Inbox } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatarBRL, type Centavos } from '@/lib/dinheiro';
import { Botao } from './Botao';

export function Cartao({ className, children, style, 'aria-label': rotulo }: { className?: string; children: ReactNode; style?: CSSProperties; 'aria-label'?: string }) {
  return <section aria-label={rotulo} style={style} className={cn('vidro rounded-2xl border border-borda bg-superficie p-4 shadow-cartao sm:p-5', className)}>{children}</section>;
}

type TomEtiqueta = 'neutro' | 'marca' | 'sucesso' | 'alerta' | 'perigo';
const TONS: Record<TomEtiqueta, string> = {
  neutro: 'border-borda bg-superficie-2 text-texto-suave',
  marca: 'border-marca/30 bg-marca-suave text-marca',
  sucesso: 'border-sucesso/30 bg-sucesso-suave text-sucesso',
  alerta: 'border-alerta/30 bg-alerta-suave text-alerta',
  perigo: 'border-perigo/30 bg-perigo-suave text-perigo',
};

/** Etiqueta de status (ex.: "Paga", "Atrasada"). */
export function Etiqueta({ tom = 'neutro', children }: { tom?: TomEtiqueta; children: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center rounded-lg border px-2 py-0.5 text-[11px] font-extrabold whitespace-nowrap', TONS[tom])}>
      {children}
    </span>
  );
}

/** Valor monetário formatado e alinhado; negativos em vermelho. */
export function Valor({ centavos, className, forte }: { centavos: Centavos; className?: string; forte?: boolean }) {
  return (
    <span className={cn('valor whitespace-nowrap font-mono tracking-tight', centavos < 0 && 'text-perigo', forte && 'font-extrabold', className)}>
      {formatarBRL(centavos)}
    </span>
  );
}

export function Esqueleto({ className }: { className?: string }) {
  return <div className={cn('brilho-carregando rounded-lg bg-superficie-2', className)} aria-hidden />;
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
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-borda bg-superficie/50 px-6 py-12 text-center">
      <span className="rounded-2xl border border-marca/30 bg-marca-suave p-3 text-marca">
        <Inbox className="size-7" aria-hidden />
      </span>
      <div>
        <p className="font-extrabold">{titulo}</p>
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
        <h1 className="text-2xl font-black tracking-tight sm:text-3xl">{titulo}</h1>
        {descricao && <p className="mt-1 text-sm text-texto-suave">{descricao}</p>}
      </div>
      {acoes && <div className="flex flex-wrap gap-2">{acoes}</div>}
    </div>
  );
}

type CorIcone = 'lima' | 'ciano' | 'esmeralda' | 'azul' | 'ambar' | 'rosa' | 'violeta';
const CORES_ICONE: Record<CorIcone, string> = {
  lima: 'border-marca/30 bg-marca/10 text-marca',
  ciano: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400',
  esmeralda: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  azul: 'border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-400',
  ambar: 'border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  rosa: 'border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400',
  violeta: 'border-violet-500/25 bg-violet-500/10 text-violet-600 dark:text-violet-400',
};

/** Quadradinho colorido com ícone (estilo da versão antiga). */
export function IconeCor({ cor, children, className }: { cor: CorIcone; children: ReactNode; className?: string }) {
  return <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg border [&>svg]:size-4', CORES_ICONE[cor], className)}>{children}</span>;
}

/** Rótulo pequeno em maiúsculas (ex.: "CAPITAL NA RUA"). */
export function Rotulo({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('text-[11px] font-extrabold uppercase tracking-wider text-texto-suave', className)}>{children}</span>;
}

/**
 * Indicador numérico (estilo da versão antiga): rótulo em maiúsculas, ícone colorido,
 * valor grande em fonte de números e uma linha de detalhe.
 */
export function Indicador({
  rotulo,
  icone,
  cor = 'lima',
  valor,
  detalhe,
  destaque,
  rotuloAria,
  oculto,
  className,
}: {
  rotulo: string;
  icone: ReactNode;
  cor?: CorIcone;
  valor: ReactNode;
  detalhe?: ReactNode;
  destaque?: 'perigo' | 'sucesso';
  rotuloAria?: string;
  /** Esconde o valor (botão de olho). */
  oculto?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('cartao-neon flex h-full flex-col justify-between gap-2 rounded-xl border border-borda bg-superficie-2 p-3.5', destaque === 'perigo' && 'border-perigo/40', className)}>
      <div className="flex items-start justify-between gap-2">
        <Rotulo>{rotulo}</Rotulo>
        <IconeCor cor={cor} className="size-7">
          {icone}
        </IconeCor>
      </div>
      <div>
        <p
          className={cn('font-mono text-lg font-extrabold tracking-tight sm:text-xl', destaque === 'perigo' && 'text-perigo', destaque === 'sucesso' && 'text-sucesso')}
          aria-label={rotuloAria ?? rotulo}
        >
          {oculto ? 'R$ •••' : valor}
        </p>
        {detalhe && <p className="mt-0.5 text-[11px] text-texto-suave">{detalhe}</p>}
      </div>
    </div>
  );
}

/** Animações desligadas: nos testes e quando o sistema pede menos movimento. */
function semAnimacao(): boolean {
  if (import.meta.env.MODE === 'test') return true;
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Valor em reais que "conta" do número anterior até o novo (efeito de painel).
 * Leitores de tela recebem o valor final direto; sem animação, mostra o valor final.
 */
export function ValorAnimado({ centavos, className, duracao = 900 }: { centavos: Centavos; className?: string; duracao?: number }) {
  if (semAnimacao()) return <Valor centavos={centavos} className={className} />;
  return <ContadorValor centavos={centavos} className={className} duracao={duracao} />;
}

function ContadorValor({ centavos, className, duracao }: { centavos: Centavos; className?: string; duracao: number }) {
  const [mostrado, setMostrado] = useState(0);
  const anterior = useRef(0);
  useEffect(() => {
    const de = anterior.current;
    const inicio = performance.now();
    let quadro = 0;
    const passo = (agora: number) => {
      const t = Math.min(1, (agora - inicio) / duracao);
      const atual = Math.round(de + (centavos - de) * (1 - (1 - t) ** 3));
      setMostrado(atual);
      anterior.current = atual;
      if (t < 1) quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [centavos, duracao]);
  return (
    <span className={cn('valor whitespace-nowrap font-mono tracking-tight', className)}>
      <span aria-hidden>{formatarBRL(mostrado as Centavos)}</span>
      <span className="sr-only">{formatarBRL(centavos)}</span>
    </span>
  );
}
