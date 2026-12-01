import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Banknote, CalendarCheck, CalendarDays, Check, ChevronLeft, ChevronRight, CircleDollarSign, Download, MessageCircle } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CabecalhoPagina, Cartao, EsqueletoLista, EstadoErro, Etiqueta, Indicador, Valor, ValorAnimado } from '@/components/ui/Exibicao';
import { cn } from '@/lib/cn';
import { buscarTodas } from '@/lib/consultas';
import { diferencaEmDias, formatarDataBR, hoje, mesDe, paraDataISO, type DataISO } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { getSupabase } from '@/lib/supabase';
import { useConfiguracoes } from '@/features/configuracoes/api';
import { useModelos } from '@/features/cobrancas/api';
import { ModalCobrar } from '@/features/cobrancas/ModalCobrar';
import type { ItemCobranca } from '@/features/cobrancas/mensagens';
import { CHAVES_EMPRESTIMOS, useEmprestimosAoVivo, usePagamentosTodos, useResumosEmprestimos } from '@/features/emprestimos/api';
import type { ParcelaSituacao } from '@/features/emprestimos/rotulos';
import { PagamentoDoPainel } from '@/features/painel/BlocoCobrancas';
import { baixarCSV, gerarCSV, reaisCSV } from '@/features/relatorios/relatorios';
import { mesVizinho, montarCalendario, totaisDoMes, type Dia, type SituacaoDia, type VencimentoDia } from './calendario';

const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const NOME_MES = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const ROTULO: Record<SituacaoDia, { rotulo: string; tom: 'sucesso' | 'perigo' | 'alerta' | 'neutro' }> = {
  PAGA: { rotulo: 'Paga', tom: 'sucesso' },
  ATRASADA: { rotulo: 'Atrasada', tom: 'perigo' },
  HOJE: { rotulo: 'Vence hoje', tom: 'alerta' },
  FUTURA: { rotulo: 'A vencer', tom: 'neutro' },
};
const PONTO: Record<SituacaoDia, string> = { PAGA: 'bg-marca', ATRASADA: 'bg-perigo', HOJE: 'bg-alerta', FUTURA: 'bg-cyan-500' };

/** Todas as parcelas (inclusive pagas), para mostrar o que venceu e foi pago no dia. */
function useParcelasTodas() {
  useEmprestimosAoVivo();
  return useQuery({
    queryKey: [...CHAVES_EMPRESTIMOS.todos, 'parcelas-todas'] as const,
    queryFn: () => buscarTodas<ParcelaSituacao>(() => getSupabase().from('parcelas_situacao').select('*').order('vencimento').order('id')),
  });
}

const compacto = (c: number) =>
  c >= 100000_00 ? `${(c / 100000_00).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}mi` : c >= 1000_00 ? `${(c / 1000_00).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}mil` : (c / 100).toLocaleString('pt-BR', { maximumFractionDigits: 0 });

function CelulaDia({ dia, hojeISO, selecionado, aoEscolher }: { dia: Dia; hojeISO: DataISO; selecionado: boolean; aoEscolher: () => void }) {
  const situacoes = new Set(dia.vencimentos.map((v) => v.situacao));
  const ehHoje = dia.data === hojeISO;
  const atrasado = situacoes.has('ATRASADA');
  return (
    <button
      type="button"
      onClick={aoEscolher}
      aria-pressed={selecionado}
      aria-label={`${formatarDataBR(dia.data)}: ${dia.vencimentos.length} parcela(s)`}
      className={cn(
        'flex min-h-16 flex-col gap-1 rounded-xl border p-1.5 text-left transition-all sm:min-h-24 sm:p-2',
        dia.doMes ? 'bg-superficie-2' : 'bg-transparent opacity-40',
        selecionado ? 'border-marca shadow-[0_0_18px_-6px_rgb(var(--neon)/0.8)]' : atrasado ? 'border-perigo/40' : 'border-borda hover:border-marca/40',
      )}
    >
      <span
        className={cn(
          'flex size-6 items-center justify-center rounded-lg text-xs font-bold',
          ehHoje ? 'bg-marca text-sobre-marca' : 'text-texto-suave',
        )}
      >
        {Number(dia.data.slice(8))}
      </span>
      {dia.vencimentos.length > 0 && (
        <span className="flex flex-wrap items-center gap-0.5" aria-hidden>
          {(['ATRASADA', 'HOJE', 'FUTURA', 'PAGA'] as const)
            .filter((s) => situacoes.has(s))
            .map((s) => (
              <span key={s} className={cn('size-1.5 rounded-full', PONTO[s])} />
            ))}
          <span className="ml-0.5 text-[10px] font-semibold text-texto-suave">{dia.vencimentos.length}</span>
        </span>
      )}
      {dia.previsto > 0 && <span className="valor hidden truncate text-[11px] font-bold sm:block">R$ {compacto(dia.previsto)}</span>}
      {dia.recebido > 0 && <span className="valor hidden truncate text-[11px] font-bold text-marca sm:block">+{compacto(dia.recebido)}</span>}
    </button>
  );
}

export function PaginaCalendario() {
  const contratos = useResumosEmprestimos();
  const parcelas = useParcelasTodas();
  const pagamentos = usePagamentosTodos();
  const modelos = useModelos();
  const cfg = useConfiguracoes();
  const dataHoje = hoje();
  const [mes, setMes] = useState(mesDe(dataHoje));
  const [selecionado, setSelecionado] = useState<DataISO>(dataHoje);
  const [cobrando, setCobrando] = useState<ItemCobranca | null>(null);
  const [pagando, setPagando] = useState<ItemCobranca | null>(null);

  const dias = useMemo(
    () => (contratos.data && parcelas.data && pagamentos.data ? montarCalendario(mes, { parcelas: parcelas.data, contratos: contratos.data, pagamentos: pagamentos.data }, dataHoje) : []),
    [mes, contratos.data, parcelas.data, pagamentos.data, dataHoje],
  );
  const totais = useMemo(() => totaisDoMes(dias), [dias]);
  const dia = dias.find((d) => d.data === selecionado) ?? null;

  const irPara = (delta: number) => {
    const novo = mesVizinho(mes, delta);
    setMes(novo);
    setSelecionado((novo === mesDe(dataHoje) ? dataHoje : `${novo}-01`) as DataISO);
  };
  const paraItem = (v: VencimentoDia): ItemCobranca => ({
    parcela: v.parcela,
    contrato: v.contrato,
    diasParaVencer: diferencaEmDias(dataHoje, paraDataISO(v.parcela.vencimento)!),
  });

  const exportar = () =>
    baixarCSV(
      `calendario_${mes}.csv`,
      gerarCSV([
        ['Vencimento', 'Cliente', 'Contrato', 'Parcela', 'Situação', 'Valor (R$)'],
        ...dias
          .filter((d) => d.doMes)
          .flatMap((d) =>
            d.vencimentos.map((v) => [
              formatarDataBR(d.data),
              v.contrato.cliente_nome,
              v.contrato.numero,
              `${v.parcela.numero}/${v.contrato.quantidade_parcelas}`,
              ROTULO[v.situacao].rotulo,
              reaisCSV(v.situacao === 'PAGA' ? v.parcela.valor : v.parcela.total_devido),
            ]),
          ),
      ]),
    );

  const carregando = contratos.isPending || parcelas.isPending || pagamentos.isPending;
  const erro = contratos.error ?? parcelas.error ?? pagamentos.error;
  const nomeMes = NOME_MES.format(new Date(`${mes}-01T12:00:00Z`)).replace(/^./, (l) => l.toUpperCase());

  return (
    <>
      <CabecalhoPagina
        titulo="Calendário"
        descricao="O que vence, o que entrou e o que saiu, dia a dia."
        acoes={
          <Botao variante="secundario" icone={<Download className="size-4" />} onClick={exportar} disabled={carregando}>
            Exportar mês
          </Botao>
        }
      />
      {carregando ? (
        <EsqueletoLista />
      ) : erro ? (
        <EstadoErro mensagem={mensagemDeErro(erro)} aoTentarDeNovo={() => void Promise.all([contratos.refetch(), parcelas.refetch(), pagamentos.refetch()])} />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="cascata grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Indicador rotulo="A receber no mês" cor="ciano" icone={<CalendarDays />} valor={<ValorAnimado centavos={centavos(totais.previsto)} />} detalhe={`${totais.parcelas} parcela(s) no mês`} />
            <Indicador rotulo="Recebido no mês" cor="lima" icone={<CircleDollarSign />} valor={<ValorAnimado centavos={centavos(totais.recebido)} />} detalhe="Pagamentos registrados" />
            <Indicador rotulo="Emprestado no mês" cor="azul" icone={<Banknote />} valor={<ValorAnimado centavos={centavos(totais.emprestado)} />} detalhe="Dinheiro novo" />
            <Indicador
              rotulo="Atrasadas no mês"
              cor="rosa"
              icone={<CalendarCheck />}
              destaque={totais.atrasadas > 0 ? 'perigo' : undefined}
              valor={<span className="valor">{totais.atrasadas}</span>}
              detalhe={totais.atrasadas > 0 ? 'Parcelas vencidas sem pagamento' : 'Nenhuma'}
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
            <Cartao className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <Botao variante="fantasma" tamanho="sm" icone={<ChevronLeft className="size-4" />} onClick={() => irPara(-1)} aria-label="Mês anterior" />
                <div className="text-center">
                  <h2 className="font-black">{nomeMes}</h2>
                  {mes !== mesDe(dataHoje) && (
                    <button
                      type="button"
                      className="text-xs font-bold text-marca hover:underline"
                      onClick={() => {
                        setMes(mesDe(dataHoje));
                        setSelecionado(dataHoje);
                      }}
                    >
                      Voltar para hoje
                    </button>
                  )}
                </div>
                <Botao variante="fantasma" tamanho="sm" icone={<ChevronRight className="size-4" />} onClick={() => irPara(1)} aria-label="Próximo mês" />
              </div>
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {SEMANA.map((s) => (
                  <span key={s} className="pb-1 text-center text-[11px] font-bold uppercase tracking-wider text-texto-suave">
                    {s}
                  </span>
                ))}
                {dias.map((d) => (
                  <CelulaDia key={d.data} dia={d} hojeISO={dataHoje} selecionado={d.data === selecionado} aoEscolher={() => setSelecionado(d.data)} />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-texto-suave">
                {(['ATRASADA', 'HOJE', 'FUTURA', 'PAGA'] as const).map((s) => (
                  <span key={s} className="flex items-center gap-1.5">
                    <span className={cn('size-2 rounded-full', PONTO[s])} aria-hidden /> {ROTULO[s].rotulo}
                  </span>
                ))}
              </div>
            </Cartao>

            <Cartao className="flex flex-col gap-3">
              <div>
                <h2 className="font-black">{dia ? formatarDataBR(dia.data) : 'Escolha um dia'}</h2>
                {dia && dia.data === dataHoje && <p className="text-xs font-bold text-marca">Hoje</p>}
              </div>
              {dia && (
                <>
                  <dl className="grid grid-cols-3 gap-2 rounded-xl border border-borda bg-superficie-2 p-3 text-xs">
                    <div>
                      <dt className="text-texto-suave">A receber</dt>
                      <dd className="valor font-bold">
                        <Valor centavos={centavos(dia.previsto)} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-texto-suave">Recebido</dt>
                      <dd className="valor font-bold text-marca">
                        <Valor centavos={centavos(dia.recebido)} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-texto-suave">Emprestado</dt>
                      <dd className="valor font-bold">
                        <Valor centavos={centavos(dia.emprestado)} />
                      </dd>
                    </div>
                  </dl>
                  {dia.vencimentos.length === 0 ? (
                    <p className="py-6 text-center text-sm text-texto-suave">Nenhuma parcela vence neste dia.</p>
                  ) : (
                    <ul className="flex flex-col gap-2" aria-label={`Vencimentos de ${formatarDataBR(dia.data)}`}>
                      {dia.vencimentos.map((v) => {
                        const r = ROTULO[v.situacao];
                        const aberta = v.situacao !== 'PAGA';
                        return (
                          <li key={v.parcela.id} className={cn('flex flex-col gap-2 rounded-xl border bg-superficie-2 p-3', v.situacao === 'ATRASADA' ? 'border-perigo/35' : 'border-borda')}>
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <Link to={`/emprestimos/${v.contrato.id}`} className="block truncate font-semibold hover:underline">
                                  {v.contrato.cliente_nome}
                                </Link>
                                <p className="text-xs text-texto-suave">
                                  {v.contrato.tipo === 'ACORDO' ? 'Acordo' : 'Contrato'} nº {v.contrato.numero} · parcela {v.parcela.numero}/{v.contrato.quantidade_parcelas}
                                </p>
                              </div>
                              <div className="text-right">
                                <p className={cn('valor font-black', v.situacao === 'PAGA' && 'text-marca')}>
                                  <Valor centavos={centavos(aberta ? v.parcela.total_devido : v.parcela.valor)} />
                                </p>
                                <Etiqueta tom={r.tom}>{r.rotulo}</Etiqueta>
                              </div>
                            </div>
                            {aberta && (
                              <div className="flex gap-1.5">
                                <Botao tamanho="sm" variante="secundario" icone={<MessageCircle className="size-4" />} onClick={() => setCobrando(paraItem(v))} disabled={!modelos.data}>
                                  Cobrar
                                </Botao>
                                <Botao tamanho="sm" icone={<Check className="size-4" />} onClick={() => setPagando(paraItem(v))}>
                                  Receber
                                </Botao>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </Cartao>
          </div>
        </div>
      )}
      <ModalCobrar item={cobrando} modelos={modelos.data ?? []} cfg={cfg.data ?? null} aoFechar={() => setCobrando(null)} />
      {pagando && <PagamentoDoPainel item={pagando} isentarMulta={false} pagamentos={pagamentos.data ?? []} aoFechar={() => setPagando(null)} />}
    </>
  );
}
