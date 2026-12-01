import { useDeferredValue, useMemo, useState } from 'react';
import { HandCoins, Plus, Search, ShoppingBag } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CabecalhoPagina, Cartao, EsqueletoLista, EstadoErro, EstadoVazio, Etiqueta, Valor } from '@/components/ui/Exibicao';
import { Tabela, type Coluna } from '@/components/ui/Tabela';
import { cn } from '@/lib/cn';
import { diferencaEmDias, formatarDataBR, hoje, paraDataISO } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { normalizarBusca } from '@/lib/texto';
import { useBrique } from './api';
import { custoUnitarioReal, lucroDaVenda, resumoBrique, STATUS_PRODUTO, type ParcelaBrique, type Produto, type Venda } from './brique';
import { ModalNovoProduto, ModalReceber, ModalVender } from './ModaisBrique';

type Aba = 'ESTOQUE' | 'VENDAS' | 'RECEBER';

export function PaginaBrique() {
  const consulta = useBrique();
  const [aba, setAba] = useState<Aba>('ESTOQUE');
  const [busca, setBusca] = useState('');
  const buscaAdiada = useDeferredValue(busca);
  const [novoProduto, setNovoProduto] = useState(false);
  const [vendendo, setVendendo] = useState<Produto | null>(null);
  const [recebendo, setRecebendo] = useState<{ parcela: ParcelaBrique; venda: Venda } | null>(null);
  const dataHoje = hoje();

  const dados = consulta.data;
  const resumo = useMemo(() => (dados ? resumoBrique(dados.produtos, dados.vendas, dados.parcelas, dataHoje) : null), [dados, dataHoje]);
  const produtosPorId = useMemo(() => new Map((dados?.produtos ?? []).map((p) => [p.id, p])), [dados]);
  const vendasPorId = useMemo(() => new Map((dados?.vendas ?? []).map((v) => [v.id, v])), [dados]);
  const termo = normalizarBusca(buscaAdiada);

  const produtos = useMemo(
    () =>
      (dados?.produtos ?? [])
        .filter((p) => p.status !== 'CANCELADO' && (!termo || normalizarBusca(`${p.nome} ${p.categoria} ${p.codigo}`).includes(termo)))
        // Com estoque primeiro.
        .sort((a, b) => Number(b.estoque > 0) - Number(a.estoque > 0) || b.codigo - a.codigo),
    [dados, termo],
  );
  const vendas = useMemo(
    () =>
      (dados?.vendas ?? []).filter(
        (v) => !termo || normalizarBusca(`${v.cliente_nome} ${produtosPorId.get(v.produto_id)?.nome ?? ''}`).includes(termo),
      ),
    [dados, termo, produtosPorId],
  );
  const aReceber = useMemo(
    () =>
      (dados?.parcelas ?? [])
        .filter((p) => (p.status === 'EM_ABERTO' || p.status === 'PARCIAL') && vendasPorId.get(p.venda_id)?.status === 'CONCLUIDA')
        .filter((p) => !termo || normalizarBusca(vendasPorId.get(p.venda_id)!.cliente_nome).includes(termo)),
    [dados, termo, vendasPorId],
  );

  const colunasProdutos: Coluna<Produto>[] = [
    {
      chave: 'nome',
      titulo: 'Produto',
      principal: true,
      render: (p) => (
        <div className="min-w-0">
          <p className="truncate font-semibold">{p.nome}</p>
          <p className="text-xs font-normal text-texto-suave">
            nº {p.codigo}
            {p.categoria && ` · ${p.categoria}`} · comprado em {formatarDataBR(paraDataISO(p.data_compra)!)}
          </p>
        </div>
      ),
    },
    {
      chave: 'estoque',
      titulo: 'Estoque',
      alinhamento: 'centro',
      render: (p) => (
        <span className="valor">
          {p.estoque}/{p.quantidade}
        </span>
      ),
    },
    { chave: 'custo', titulo: 'Custo unid.', alinhamento: 'direita', ocultarNoCelular: true, render: (p) => <Valor centavos={custoUnitarioReal(p)} /> },
    {
      chave: 'alvo',
      titulo: 'Preço pretendido',
      alinhamento: 'direita',
      ocultarNoCelular: true,
      render: (p) => (p.preco_venda_alvo > 0 ? <Valor centavos={centavos(p.preco_venda_alvo)} /> : <span className="text-texto-suave">—</span>),
    },
    {
      chave: 'status',
      titulo: 'Situação',
      render: (p) => {
        const s = STATUS_PRODUTO[p.status] ?? { rotulo: p.status, tom: 'neutro' as const };
        return <Etiqueta tom={s.tom}>{s.rotulo}</Etiqueta>;
      },
    },
    {
      chave: 'acao',
      titulo: '',
      alinhamento: 'direita',
      render: (p) =>
        p.estoque > 0 ? (
          <Botao
            tamanho="sm"
            icone={<ShoppingBag className="size-4" />}
            onClick={(e) => {
              e.stopPropagation();
              setVendendo(p);
            }}
          >
            Vender
          </Botao>
        ) : null,
    },
  ];

  const colunasVendas: Coluna<Venda>[] = [
    {
      chave: 'comprador',
      titulo: 'Venda',
      principal: true,
      render: (v) => (
        <div className="min-w-0">
          <p className={cn('truncate font-semibold', v.status === 'CANCELADA' && 'line-through')}>{v.cliente_nome}</p>
          <p className="text-xs font-normal text-texto-suave">
            {v.quantidade}× {produtosPorId.get(v.produto_id)?.nome ?? 'produto'} · {formatarDataBR(paraDataISO(v.data_venda)!)}
          </p>
        </div>
      ),
    },
    {
      chave: 'pagamento',
      titulo: 'Pagamento',
      ocultarNoCelular: true,
      render: (v) => {
        if (v.tipo_pagamento === 'A_VISTA') return 'À vista';
        const ps = (dados?.parcelas ?? []).filter((p) => p.venda_id === v.id);
        return `${ps.filter((p) => p.status === 'PAGA').length}/${v.quantidade_parcelas} parcelas pagas`;
      },
    },
    { chave: 'total', titulo: 'Total', alinhamento: 'direita', render: (v) => <Valor centavos={centavos(v.valor_total)} forte /> },
    {
      chave: 'lucro',
      titulo: 'Lucro',
      alinhamento: 'direita',
      render: (v) => {
        const l = lucroDaVenda(v);
        return (
          <span className={l < 0 ? 'text-perigo' : 'text-sucesso'}>
            {l < 0 && '− '}
            <Valor centavos={centavos(Math.abs(l))} />
          </span>
        );
      },
    },
  ];

  return (
    <>
      <CabecalhoPagina
        titulo="Brique"
        descricao="Compra e revenda de produtos: estoque, vendas, lucro e parcelas a receber."
        acoes={
          <Botao icone={<Plus className="size-4" />} onClick={() => setNovoProduto(true)}>
            Novo produto
          </Botao>
        }
      />

      {consulta.isPending ? (
        <EsqueletoLista />
      ) : consulta.isError ? (
        <EstadoErro mensagem={mensagemDeErro(consulta.error)} aoTentarDeNovo={() => consulta.refetch()} />
      ) : (
        <>
          {resumo && (
            <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Cartao>
                <p className="text-sm text-texto-suave">Investido em estoque</p>
                <p className="mt-1 text-2xl font-extrabold">
                  <Valor centavos={centavos(resumo.custoDoEstoque)} />
                </p>
                <p className="text-xs text-texto-suave">{resumo.unidadesEmEstoque === 1 ? '1 unidade' : `${resumo.unidadesEmEstoque} unidades`}</p>
              </Cartao>
              <Cartao>
                <p className="text-sm text-texto-suave">Total vendido</p>
                <p className="mt-1 text-2xl font-extrabold">
                  <Valor centavos={centavos(resumo.vendido)} />
                </p>
              </Cartao>
              <Cartao>
                <p className="text-sm text-texto-suave">Lucro das vendas</p>
                <p className={cn('mt-1 text-2xl font-extrabold', resumo.lucro < 0 ? 'text-perigo' : 'text-sucesso')} aria-label="Lucro das vendas">
                  {resumo.lucro < 0 && '− '}
                  <Valor centavos={centavos(Math.abs(resumo.lucro))} />
                </p>
              </Cartao>
              <Cartao className={cn(resumo.atrasado > 0 && 'border-perigo/40')}>
                <p className="text-sm text-texto-suave">A receber</p>
                <p className="mt-1 text-2xl font-extrabold">
                  <Valor centavos={centavos(resumo.aReceber)} />
                </p>
                {resumo.atrasado > 0 && (
                  <p className="text-xs text-perigo">
                    <Valor centavos={centavos(resumo.atrasado)} /> em atraso
                  </p>
                )}
              </Cartao>
            </div>
          )}

          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="flex gap-1 overflow-x-auto rounded-xl bg-superficie-2 p-1" role="group" aria-label="Seções do brique">
              {(
                [
                  { v: 'ESTOQUE', r: `Estoque (${produtos.filter((p) => p.estoque > 0).length})` },
                  { v: 'VENDAS', r: `Vendas (${vendas.length})` },
                  { v: 'RECEBER', r: `A receber (${aReceber.length})` },
                ] as { v: Aba; r: string }[]
              ).map((o) => (
                <button
                  key={o.v}
                  type="button"
                  aria-pressed={aba === o.v}
                  onClick={() => setAba(o.v)}
                  className={cn(
                    'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                    aba === o.v ? 'bg-superficie text-texto shadow-sm' : 'text-texto-suave hover:text-texto',
                  )}
                >
                  {o.r}
                </button>
              ))}
            </div>
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-texto-suave" aria-hidden />
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar produto ou comprador"
                aria-label="Buscar no brique"
                className="h-10 w-full rounded-xl border border-borda bg-superficie pl-9 pr-3 text-sm focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/25"
              />
            </div>
          </div>

          {aba === 'ESTOQUE' &&
            (produtos.length === 0 ? (
              <EstadoVazio
                titulo="Nenhum produto ainda"
                descricao="Cadastre uma compra para revender: o sistema calcula o custo real e o lucro de cada venda."
                acao={
                  <Botao variante="fantasma" onClick={() => setNovoProduto(true)}>
                    Cadastrar produto
                  </Botao>
                }
              />
            ) : (
              <Tabela rotulo="Produtos" colunas={colunasProdutos} linhas={produtos} chaveLinha={(p) => p.id} />
            ))}

          {aba === 'VENDAS' &&
            (vendas.length === 0 ? (
              <EstadoVazio titulo="Nenhuma venda ainda" descricao="Use o botão Vender em um produto com estoque." />
            ) : (
              <Tabela rotulo="Vendas" colunas={colunasVendas} linhas={vendas} chaveLinha={(v) => v.id} />
            ))}

          {aba === 'RECEBER' &&
            (aReceber.length === 0 ? (
              <EstadoVazio titulo="Nada a receber" descricao="As parcelas das vendas parceladas aparecem aqui." />
            ) : (
              <ul className="flex flex-col gap-2" aria-label="Parcelas a receber">
                {aReceber.map((p) => {
                  const v = vendasPorId.get(p.venda_id)!;
                  const atraso = diferencaEmDias(paraDataISO(p.vencimento)!, dataHoje);
                  return (
                    <li key={p.id}>
                      <Cartao className="flex flex-col gap-3 sm:flex-row sm:items-center">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">{v.cliente_nome}</span>
                            {atraso > 0 ? (
                              <Etiqueta tom="perigo">{atraso === 1 ? '1 dia de atraso' : `${atraso} dias de atraso`}</Etiqueta>
                            ) : atraso === 0 ? (
                              <Etiqueta tom="alerta">Vence hoje</Etiqueta>
                            ) : null}
                          </div>
                          <p className="text-xs text-texto-suave">
                            {produtosPorId.get(v.produto_id)?.nome} · parcela {p.numero}/{v.quantidade_parcelas} · vence {formatarDataBR(paraDataISO(p.vencimento)!)}
                            {p.pago > 0 && (
                              <>
                                {' '}
                                · já pagou <Valor centavos={centavos(p.pago)} />
                              </>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-4 sm:justify-end">
                          <Valor centavos={centavos(p.valor - p.pago)} forte />
                          <Botao tamanho="sm" icone={<HandCoins className="size-4" />} onClick={() => setRecebendo({ parcela: p, venda: v })}>
                            Receber
                          </Botao>
                        </div>
                      </Cartao>
                    </li>
                  );
                })}
              </ul>
            ))}
        </>
      )}

      <ModalNovoProduto aberto={novoProduto} aoFechar={() => setNovoProduto(false)} />
      <ModalVender produto={vendendo} aoFechar={() => setVendendo(null)} />
      <ModalReceber alvo={recebendo} aoFechar={() => setRecebendo(null)} />
    </>
  );
}
