import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowRight, Banknote, ChevronDown, Cog, FileClock, Package, Search, Users, Wallet } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CabecalhoPagina, Cartao, EsqueletoLista, EstadoErro, EstadoVazio, IconeCor } from '@/components/ui/Exibicao';
import { cn } from '@/lib/cn';
import { formatarDataHoraBR } from '@/lib/datas';
import { mensagemDeErro } from '@/lib/erros';
import { getSupabase } from '@/lib/supabase';
import { useResumosEmprestimos } from '@/features/emprestimos/api';
import { agruparEventos, filtrarEventos, mudancas, ROTULO_CATEGORIA, type Categoria, type Evento, type RegistroAuditoria } from './auditoria';

const PAGINA = 300;

function useAuditoria() {
  return useInfiniteQuery({
    queryKey: ['auditoria'],
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<RegistroAuditoria[]> => {
      const { data, error } = await getSupabase()
        .from('auditoria')
        .select('*')
        .order('id', { ascending: false })
        .range(pageParam, pageParam + PAGINA - 1);
      if (error) throw error;
      return data;
    },
    getNextPageParam: (ultima, todas) => (ultima.length === PAGINA ? todas.length * PAGINA : undefined),
  });
}

const ICONE: Record<Categoria, { icone: ReactNode; cor: 'lima' | 'ciano' | 'azul' | 'violeta' | 'ambar' }> = {
  DINHEIRO: { icone: <Wallet />, cor: 'lima' },
  CONTRATOS: { icone: <Banknote />, cor: 'ciano' },
  CLIENTES: { icone: <Users />, cor: 'azul' },
  BRIQUE: { icone: <Package />, cor: 'violeta' },
  SISTEMA: { icone: <Cog />, cor: 'ambar' },
};

const FILTROS: { valor: Categoria | 'TODAS'; rotulo: string }[] = [
  { valor: 'TODAS', rotulo: 'Tudo' },
  ...(Object.keys(ROTULO_CATEGORIA) as Categoria[]).map((c) => ({ valor: c, rotulo: ROTULO_CATEGORIA[c] })),
];

const ROTULO_TABELA: Record<string, string> = {
  emprestimos: 'Contrato',
  parcelas: 'Parcela',
  pagamentos: 'Pagamento',
  lancamentos_caixa: 'Caixa',
  clientes: 'Cliente',
  configuracoes: 'Configurações',
  brique_produtos: 'Produto',
  brique_vendas: 'Venda',
  brique_parcelas: 'Parcela do brique',
  brique_recebimentos: 'Recebimento do brique',
  cobranca_modelos: 'Modelo de cobrança',
};
const ROTULO_ACAO: Record<string, string> = { INSERT: 'novo registro', UPDATE: 'alteração', DELETE: 'remoção' };

function ItemEvento({ evento }: { evento: Evento }) {
  const [aberto, setAberto] = useState(false);
  const { icone, cor } = ICONE[evento.categoria];
  return (
    <li>
      <Cartao className="p-0 sm:p-0">
        <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="flex w-full items-center gap-3 p-4 text-left">
          <IconeCor cor={cor}>{icone}</IconeCor>
          <div className="min-w-0 flex-1">
            <p className="font-bold">{evento.titulo}</p>
            {evento.detalhe && <p className="truncate text-sm text-texto-suave">{evento.detalhe}</p>}
          </div>
          <span className="hidden text-right text-xs text-texto-suave sm:block">{formatarDataHoraBR(evento.quando)}</span>
          <ChevronDown className={cn('size-4 shrink-0 text-texto-suave transition-transform', aberto && 'rotate-180')} aria-hidden />
        </button>
        <p className="-mt-2 px-4 pb-3 text-xs text-texto-suave sm:hidden">{formatarDataHoraBR(evento.quando)}</p>
        {aberto && (
          <div className="aparecer flex flex-col gap-3 border-t border-borda px-4 py-3 text-sm">
            {evento.registros.map((r) => {
              const lista = mudancas(r);
              return (
                <div key={r.id}>
                  <p className="mb-1 text-xs font-extrabold uppercase tracking-wider text-texto-suave">
                    {ROTULO_TABELA[r.tabela] ?? r.tabela} · {ROTULO_ACAO[r.acao] ?? r.acao}
                  </p>
                  {lista.length === 0 ? (
                    <p className="text-xs text-texto-suave">Sem campos para mostrar.</p>
                  ) : (
                    <dl className="grid grid-cols-[minmax(0,10rem)_1fr] gap-x-3 gap-y-0.5 text-xs">
                      {lista.map((m) => (
                        <div key={m.campo} className="contents">
                          <dt className="truncate text-texto-suave">{m.campo}</dt>
                          <dd className="min-w-0 break-words">
                            {r.acao === 'UPDATE' ? (
                              <>
                                <span className="text-texto-suave line-through">{m.antes}</span> <span className="text-marca">→</span> {m.depois}
                              </>
                            ) : r.acao === 'DELETE' ? (
                              <span className="text-texto-suave line-through">{m.antes}</span>
                            ) : (
                              m.depois
                            )}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              );
            })}
            {evento.link && (
              <Link to={evento.link} className="inline-flex items-center gap-1 self-start text-xs font-bold text-marca hover:underline">
                Abrir <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            )}
          </div>
        )}
      </Cartao>
    </li>
  );
}

export function PaginaAuditoria() {
  const consulta = useAuditoria();
  const contratos = useResumosEmprestimos();
  const [categoria, setCategoria] = useState<Categoria | 'TODAS'>('TODAS');
  const [busca, setBusca] = useState('');
  const buscaAdiada = useDeferredValue(busca);

  const numeros = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, c.numero])), [contratos.data]);
  const eventos = useMemo(() => agruparEventos(consulta.data?.pages.flat() ?? [], numeros), [consulta.data, numeros]);
  const lista = useMemo(() => filtrarEventos(eventos, categoria, buscaAdiada), [eventos, categoria, buscaAdiada]);

  return (
    <>
      <CabecalhoPagina titulo="Auditoria" descricao="Tudo que foi feito na conta, com o antes e o depois. Ninguém consegue apagar este histórico." />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-texto-suave" aria-hidden />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar (ex.: pagamento, nome do cliente, nº do contrato)"
            aria-label="Buscar no histórico"
            className="h-10 w-full rounded-xl border border-borda bg-superficie-2 pl-9 pr-3 text-sm focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/25"
          />
        </div>
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-superficie-2 p-1" role="group" aria-label="Filtrar histórico">
          {FILTROS.map((f) => (
            <button
              key={f.valor}
              type="button"
              aria-pressed={categoria === f.valor}
              onClick={() => setCategoria(f.valor)}
              className={cn(
                'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                categoria === f.valor ? 'bg-superficie text-texto shadow-sm' : 'text-texto-suave hover:text-texto',
              )}
            >
              {f.rotulo}
            </button>
          ))}
        </div>
      </div>

      {consulta.isPending ? (
        <EsqueletoLista />
      ) : consulta.isError ? (
        <EstadoErro mensagem={mensagemDeErro(consulta.error)} aoTentarDeNovo={() => consulta.refetch()} />
      ) : eventos.length === 0 ? (
        <EstadoVazio titulo="Nada registrado ainda" descricao="Cada empréstimo, pagamento, cliente e lançamento aparece aqui automaticamente." />
      ) : (
        <>
          {lista.length === 0 ? (
            <EstadoVazio titulo="Nada encontrado" descricao="Confira a busca ou escolha outro filtro." />
          ) : (
            <ul className="cascata flex flex-col gap-2" aria-label="Histórico">
              {lista.map((e) => (
                <ItemEvento key={e.chave} evento={e} />
              ))}
            </ul>
          )}
          {consulta.hasNextPage && (
            <div className="mt-4 flex justify-center">
              <Botao variante="secundario" icone={<FileClock className="size-4" />} onClick={() => consulta.fetchNextPage()} carregando={consulta.isFetchingNextPage}>
                Carregar mais antigos
              </Botao>
            </div>
          )}
        </>
      )}
    </>
  );
}
