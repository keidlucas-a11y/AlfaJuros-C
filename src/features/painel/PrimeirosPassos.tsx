import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Calculator, Check, PlusCircle, Smartphone, UserPlus } from 'lucide-react';
import { Cartao } from '@/components/ui/Exibicao';
import { cn } from '@/lib/cn';
import { useListaClientes } from '@/features/clientes/api';
import { useInstalarApp } from '@/features/instalacao/InstalarApp';

interface Passo {
  id: string;
  titulo: string;
  descricao: string;
  icone: ReactNode;
  feito: boolean;
  acao: ReactNode;
}

const estiloAcao =
  'inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-all active:scale-95 sm:text-sm';

/**
 * Conta nova: em vez de um painel vazio, um guia de 3 passos que se marca sozinho
 * (cliente cadastrado, empréstimo lançado, app instalado) e leva direto a cada tela.
 */
export function PrimeirosPassos({ temEmprestimo }: { temEmprestimo: boolean }) {
  const clientes = useListaClientes();
  const app = useInstalarApp();
  const temCliente = temEmprestimo || (clientes.data?.length ?? 0) > 0;

  const passos: Passo[] = [
    {
      id: 'cliente',
      titulo: 'Cadastre seu primeiro cliente',
      descricao: 'Nome e WhatsApp já bastam. O resto você completa quando quiser.',
      icone: <UserPlus />,
      feito: temCliente,
      acao: (
        <Link to="/clientes?novo=1" className={estiloAcao}>
          Cadastrar cliente
        </Link>
      ),
    },
    {
      id: 'emprestimo',
      titulo: 'Lance o primeiro empréstimo',
      descricao: 'Informe valor, juros e parcelas: o sistema calcula tudo e agenda as cobranças.',
      icone: <PlusCircle />,
      feito: temEmprestimo,
      acao: (
        <Link to="/emprestimos/novo" className={estiloAcao}>
          Lançar empréstimo
        </Link>
      ),
    },
    {
      id: 'app',
      titulo: 'Instale o app no celular',
      descricao: 'Abre direto da tela inicial, como um aplicativo. Não precisa baixar da loja.',
      icone: <Smartphone />,
      feito: !app.disponivel,
      acao: (
        <button type="button" onClick={() => void app.instalar()} className={estiloAcao}>
          Instalar app
        </button>
      ),
    },
  ];

  const feitos = passos.filter((p) => p.feito).length;
  const proximo = passos.find((p) => !p.feito)?.id;

  return (
    <Cartao className="surgir flex flex-col gap-5" aria-label="Primeiros passos">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-black tracking-tight sm:text-xl">Comece em 3 passos</h2>
          <p className="text-sm text-texto-suave">Em poucos minutos o painel já mostra seu lucro, quem paga hoje e quem está atrasado.</p>
        </div>
        <span className="text-xs font-bold text-texto-suave" aria-label={`${feitos} de ${passos.length} passos concluídos`}>
          {feitos} de {passos.length}
        </span>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
        <div className="h-full rounded-full bg-marca transition-all duration-500" style={{ width: `${(feitos / passos.length) * 100}%` }} />
      </div>

      <ol className="flex flex-col gap-2.5" aria-label="Passos">
        {passos.map((p, i) => {
          const atual = p.id === proximo;
          return (
            <li
              key={p.id}
              className={cn(
                'flex items-center gap-3 rounded-2xl border p-3 sm:gap-4 sm:p-4',
                p.feito ? 'border-borda bg-superficie-2/50' : atual ? 'border-marca/45 bg-marca/5 shadow-[0_0_24px_-12px_rgb(var(--neon)/0.8)]' : 'border-borda',
              )}
            >
              <span
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-xl border [&>svg]:size-5',
                  p.feito ? 'border-sucesso/40 bg-sucesso-suave text-sucesso' : atual ? 'border-marca/40 bg-marca/10 text-marca' : 'border-borda text-texto-suave',
                )}
                aria-hidden
              >
                {p.feito ? <Check /> : p.icone}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn('text-sm font-bold sm:text-base', p.feito && 'text-texto-suave line-through decoration-1')}>
                  <span className="sr-only">{p.feito ? 'Feito: ' : `Passo ${i + 1}: `}</span>
                  {p.titulo}
                </p>
                {!p.feito && <p className="text-xs text-texto-suave sm:text-sm">{p.descricao}</p>}
              </div>
              {!p.feito && (
                <span className={cn('[&>*]:border', atual ? '[&>*]:border-marca [&>*]:bg-marca [&>*]:text-sobre-marca' : '[&>*]:border-borda [&>*]:bg-superficie-2 [&>*]:text-texto hover:[&>*]:border-marca/40')}>
                  {p.acao}
                </span>
              )}
            </li>
          );
        })}
      </ol>

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-borda pt-3 text-xs text-texto-suave sm:text-sm">
        <Calculator className="size-4 text-marca" aria-hidden />
        Quer ver quanto rende antes de emprestar?
        <Link to="/simulador" className="font-bold text-marca hover:underline">
          Abrir o simulador
        </Link>
      </p>
      {app.guia}
    </Cartao>
  );
}
