import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgePercent, Check, Clock, MessageCircle, Wallet } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { Cartao, Etiqueta, Indicador, Valor, ValorAnimado } from '@/components/ui/Exibicao';
import { useAvisos } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { formatarDataBR, paraDataISO, type DataISO } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { gravarPreferencia, lerPreferencia } from '@/lib/preferencias';
import { useConfiguracoes } from '@/features/configuracoes/api';
import { useModelos } from '@/features/cobrancas/api';
import { ModalCobrar } from '@/features/cobrancas/ModalCobrar';
import { montarFila, type ItemCobranca } from '@/features/cobrancas/mensagens';
import { useEmprestimo, type Pagamento } from '@/features/emprestimos/api';
import { ModalPagamento } from '@/features/emprestimos/ModalPagamento';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';
import { filtrarPorPeriodo, lucroDaParcela, PERIODOS_PAINEL, totaisDoPeriodo, type PeriodoPainel } from './periodoCobrancas';

const plural = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);

function Situacao({ item }: { item: ItemCobranca }) {
  const d = item.diasParaVencer;
  if (d < 0) {
    const dias = item.parcela.dias_atraso || -d;
    return <Etiqueta tom="perigo">{dias === 1 ? '1 dia de atraso' : `${dias} dias de atraso`}</Etiqueta>;
  }
  if (d === 0) return <Etiqueta tom="alerta">Vence hoje</Etiqueta>;
  return <Etiqueta tom="neutro">{d === 1 ? 'Vence amanhã' : `Vence em ${d} dias`}</Etiqueta>;
}

/** Bloco "Cobranças a receber" do painel: período, totais e ações em cada parcela. */
export function CobrancasPainel({
  parcelas,
  contratos,
  pagamentos,
  hoje,
  oculto,
}: {
  parcelas: ParcelaSituacao[];
  contratos: ResumoEmprestimo[];
  pagamentos: Pagamento[];
  hoje: DataISO;
  oculto: boolean;
}) {
  const modelos = useModelos();
  const cfg = useConfiguracoes();
  const [periodo, setPeriodoEstado] = useState<PeriodoPainel>(() => lerPreferencia<PeriodoPainel>('painel.periodoCobrancas', '7'));
  const setPeriodo = (p: PeriodoPainel) => {
    setPeriodoEstado(p);
    gravarPreferencia('painel.periodoCobrancas', p);
  };
  const [cobrando, setCobrando] = useState<ItemCobranca | null>(null);
  const [pagando, setPagando] = useState<{ item: ItemCobranca; isentarMulta: boolean } | null>(null);

  const fila = useMemo(() => montarFila(parcelas, contratos, hoje), [parcelas, contratos, hoje]);
  const lista = useMemo(() => filtrarPorPeriodo(fila, periodo), [fila, periodo]);
  const totais = useMemo(() => totaisDoPeriodo(lista), [lista]);
  const rotuloPeriodo = PERIODOS_PAINEL.find((p) => p.valor === periodo)!.rotulo.toLowerCase();
  const esconder = (n: number) => (oculto ? 'R$ •••' : <ValorAnimado centavos={centavos(n)} />);

  return (
    <Cartao className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="font-black">Cobranças a receber</h2>
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-superficie-2 p-1" role="group" aria-label="Período das cobranças">
          {PERIODOS_PAINEL.map((p) => (
            <button
              key={p.valor}
              type="button"
              aria-pressed={periodo === p.valor}
              onClick={() => setPeriodo(p.valor)}
              className={cn(
                'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                periodo === p.valor ? 'bg-marca text-sobre-marca shadow-sm' : 'text-texto-suave hover:text-texto',
              )}
            >
              {p.rotulo}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Indicador
          rotulo={`Total a receber · ${rotuloPeriodo}`}
          cor="ciano"
          icone={<Wallet />}
          valor={esconder(totais.total)}
          detalhe={plural(totais.quantidade, 'parcela', 'parcelas')}
        />
        <Indicador rotulo={`Lucro · ${rotuloPeriodo}`} cor="esmeralda" icone={<BadgePercent />} valor={esconder(totais.lucro)} detalhe="Juros, multa e juros de atraso" />
      </div>

      {lista.length === 0 ? (
        <p className="py-4 text-center text-sm text-texto-suave">Nada para receber neste período.</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label={`Cobranças · ${rotuloPeriodo}`}>
          {lista.map((item) => {
            const { parcela: p, contrato: c } = item;
            return (
              <li key={p.id} className="flex flex-col gap-3 rounded-xl border border-borda bg-superficie-2 p-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className={cn(
                      'flex size-10 shrink-0 items-center justify-center rounded-xl border text-xs font-black',
                      item.diasParaVencer < 0 ? 'border-perigo/40 bg-perigo/10 text-perigo' : 'border-borda bg-superficie text-texto-suave',
                    )}
                    title={`Parcela ${p.numero} de ${c.quantidade_parcelas}`}
                  >
                    #{p.numero}
                  </span>
                  <div className="min-w-0">
                    <Link to={`/emprestimos/${c.id}`} className="block truncate font-semibold hover:underline">
                      {c.cliente_nome}
                    </Link>
                    <p className="text-xs text-texto-suave">
                      {c.tipo === 'ACORDO' ? 'Acordo' : 'Contrato'} nº {c.numero} · venc. {formatarDataBR(paraDataISO(p.vencimento)!)}
                    </p>
                    <div className="mt-1">
                      <Situacao item={item} />
                    </div>
                  </div>
                </div>
                <div className="flex flex-col gap-2 sm:items-end">
                  <div className="flex items-baseline justify-between gap-2 sm:flex-col sm:items-end sm:gap-0">
                    <span className="text-xs text-texto-suave">Valor a cobrar</span>
                    <span className="font-mono text-lg font-black">{oculto ? 'R$ •••' : <Valor centavos={centavos(p.total_devido)} />}</span>
                    {!oculto && lucroDaParcela(p) > 0 && (
                      <span className="text-xs text-texto-suave">
                        lucro <Valor centavos={centavos(lucroDaParcela(p))} />
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {p.multa > 0 && (
                      <Botao
                        tamanho="sm"
                        variante="secundario"
                        className="text-perigo hover:text-perigo"
                        icone={<BadgePercent className="size-4" />}
                        onClick={() => setPagando({ item, isentarMulta: true })}
                        title="Receber esta parcela sem a multa"
                      >
                        Isentar multa
                      </Botao>
                    )}
                    <Botao tamanho="sm" variante="secundario" icone={<MessageCircle className="size-4" />} onClick={() => setCobrando(item)} disabled={!modelos.data}>
                      Cobrar
                    </Botao>
                    <Botao tamanho="sm" icone={<Check className="size-4" />} onClick={() => setPagando({ item, isentarMulta: false })}>
                      Pagamento
                    </Botao>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Link to="/cobrancas" className="inline-flex items-center gap-1 self-start text-sm font-bold text-marca hover:underline">
        <Clock className="size-4" aria-hidden /> Histórico e modelos de mensagem <ArrowRight className="size-3.5" aria-hidden />
      </Link>

      <ModalCobrar item={cobrando} modelos={modelos.data ?? []} cfg={cfg.data ?? null} aoFechar={() => setCobrando(null)} />
      {pagando && <PagamentoDoPainel key={pagando.item.parcela.id + String(pagando.isentarMulta)} {...pagando} pagamentos={pagamentos} aoFechar={() => setPagando(null)} />}
    </Cartao>
  );
}

/** Carrega o contrato completo e abre a mesma janela de pagamento da tela do contrato. */
export function PagamentoDoPainel({
  item,
  isentarMulta,
  pagamentos,
  aoFechar,
}: {
  item: ItemCobranca;
  isentarMulta: boolean;
  pagamentos: Pagamento[];
  aoFechar: () => void;
}) {
  const avisos = useAvisos();
  const contrato = useEmprestimo(item.contrato.id);
  const ultimoPagamento =
    pagamentos
      .filter((pg) => !pg.estornado_em && pg.parcela_id === item.parcela.id)
      .map((pg) => pg.data_pagamento)
      .sort()
      .at(-1) ?? null;

  const falhou = contrato.isError || (contrato.isSuccess && !contrato.data);
  useEffect(() => {
    if (!falhou) return;
    avisos.erro('Não foi possível abrir o contrato. Tente de novo.');
    aoFechar();
  }, [falhou, avisos, aoFechar]);

  if (!contrato.data) return null;

  return (
    <ModalPagamento
      aberto
      aoFechar={aoFechar}
      contrato={contrato.data.contrato}
      parcela={item.parcela}
      ultimoPagamento={ultimoPagamento}
      isentarMultaInicial={isentarMulta}
      aoConcluir={aoFechar}
    />
  );
}
