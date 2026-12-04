import { useDeferredValue, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownCircle, ArrowUpCircle, ChevronLeft, ChevronRight, Landmark, Plus, Scale, Search, Trash2 } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoMoeda, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import { CabecalhoPagina, Cartao, EsqueletoLista, EstadoErro, EstadoVazio, Indicador, Valor, ValorAnimado } from '@/components/ui/Exibicao';
import { useAvisos } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/cn';
import { ehDataISOValida, formatarDataBR, hoje, mesDe, paraDataISO } from '@/lib/datas';
import { centavos, type Centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { ModalMotivo } from '@/features/emprestimos/ModaisContrato';
import { FORMAS_PAGAMENTO, ROTULO_FORMA } from '@/features/emprestimos/rotulos';
import { useConfiguracoes } from '@/features/configuracoes/api';
import { useExcluirLancamento, useLancamentos, useLancarCaixa } from './api';
import {
  CATEGORIAS_MANUAIS,
  lancamentosDoMes,
  mesAnterior,
  nomeDoMes,
  proximoMes,
  resumoDoMes,
  ROTULO_CATEGORIA,
  saldosAcumulados,
  type FiltroTipo,
  type Lancamento,
  type TipoLancamento,
} from './caixa';

const FILTROS: { valor: FiltroTipo; rotulo: string }[] = [
  { valor: 'TODOS', rotulo: 'Tudo' },
  { valor: 'ENTRADA', rotulo: 'Entradas' },
  { valor: 'SAIDA', rotulo: 'Saídas' },
];

function ValorSinal({ l }: { l: Pick<Lancamento, 'tipo' | 'valor'> }) {
  return (
    <span className={cn('valor font-semibold', l.tipo === 'ENTRADA' ? 'text-sucesso' : 'text-perigo')}>
      {l.tipo === 'ENTRADA' ? '+ ' : '− '}
      <Valor centavos={centavos(l.valor)} />
    </span>
  );
}

/** Com o Caixa desativado em Configurações, a tela só explica como ligar de novo. */
export function PaginaCaixa() {
  const cfg = useConfiguracoes();
  if (cfg.isPending) return <EsqueletoLista />;
  if (cfg.data?.usar_caixa !== true) {
    return (
      <>
        <CabecalhoPagina titulo="Caixa" descricao="Entradas, saídas e saldo disponível para emprestar." />
        <EstadoVazio
          titulo="O Caixa está desativado"
          descricao="Os lançamentos continuam guardados. Para ver o saldo e lançar de novo, ative em Configurações › Controle de caixa."
          acao={
            <Link to="/configuracoes" className="font-bold text-marca hover:underline">
              Ir para Configurações
            </Link>
          }
        />
      </>
    );
  }
  return <TelaCaixa />;
}

function TelaCaixa() {
  const consulta = useLancamentos();
  const excluir = useExcluirLancamento();
  const avisos = useAvisos();
  const mesAtual = mesDe(hoje());
  const [mes, setMes] = useState(mesAtual);
  const [tipo, setTipo] = useState<FiltroTipo>('TODOS');
  const [busca, setBusca] = useState('');
  const buscaAdiada = useDeferredValue(busca);
  const [mostrarExcluidos, setMostrarExcluidos] = useState(false);
  const [novo, setNovo] = useState<TipoLancamento | null>(null);
  const [excluindo, setExcluindo] = useState<Lancamento | null>(null);

  const todos = useMemo(() => consulta.data ?? [], [consulta.data]);
  const saldoAtual = useMemo(() => todos.filter((l) => !l.excluido_em).reduce((s, l) => s + (l.tipo === 'ENTRADA' ? l.valor : -l.valor), 0), [todos]);
  const resumo = useMemo(() => resumoDoMes(todos, mes), [todos, mes]);
  const saldos = useMemo(() => saldosAcumulados(todos), [todos]);
  const lista = useMemo(() => lancamentosDoMes(todos, mes, tipo, buscaAdiada, mostrarExcluidos), [todos, mes, tipo, buscaAdiada, mostrarExcluidos]);

  return (
    <>
      <CabecalhoPagina
        titulo="Caixa"
        descricao="Todo dinheiro que entra e sai. Pagamentos, empréstimos e acordos entram sozinhos."
        acoes={
          <div className="flex gap-2">
            <Botao variante="secundario" icone={<ArrowDownCircle className="size-4" />} onClick={() => setNovo('ENTRADA')}>
              Entrada
            </Botao>
            <Botao icone={<ArrowUpCircle className="size-4" />} onClick={() => setNovo('SAIDA')}>
              Saída
            </Botao>
          </div>
        }
      />

      {consulta.isPending ? (
        <EsqueletoLista />
      ) : consulta.isError ? (
        <EstadoErro mensagem={mensagemDeErro(consulta.error)} aoTentarDeNovo={() => consulta.refetch()} />
      ) : (
        <>
          <div className="cascata mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Indicador
              rotulo="Saldo em caixa hoje"
              cor="lima"
              icone={<Landmark />}
              destaque={saldoAtual < 0 ? 'perigo' : undefined}
              valor={<>{saldoAtual < 0 && '− '}
                <ValorAnimado centavos={centavos(Math.abs(saldoAtual))} /></>}
              detalhe={saldoAtual < 0 ? 'Saiu mais do que entrou: lance seus aportes.' : 'Disponível para emprestar'}
            />
            <Indicador
              rotulo="Entradas no mês"
              cor="ciano"
              icone={<ArrowDownCircle />}
              valor={<><ValorAnimado centavos={centavos(resumo.entradas)} /></>}
            />
            <Indicador
              rotulo="Saídas no mês"
              cor="rosa"
              icone={<ArrowUpCircle />}
              valor={<><ValorAnimado centavos={centavos(resumo.saidas)} /></>}
            />
            <Indicador
              rotulo="Resultado do mês"
              cor="azul"
              icone={<Scale />}
              destaque={resumo.resultado < 0 ? 'perigo' : undefined}
              valor={<>{resumo.resultado < 0 && '− '}
                <ValorAnimado centavos={centavos(Math.abs(resumo.resultado))} /></>}
              detalhe={<>Entradas − saídas (inclui dinheiro emprestado)</>}
            />
          </div>

          <div className="mb-4 flex items-center justify-between gap-2">
            <Botao variante="secundario" tamanho="sm" aria-label="Mês anterior" icone={<ChevronLeft className="size-4" />} onClick={() => setMes(mesAnterior(mes))} />
            <h2 className="text-lg font-bold" aria-live="polite">
              {nomeDoMes(mes).replace(/^./, (c) => c.toUpperCase())}
            </h2>
            <Botao
              variante="secundario"
              tamanho="sm"
              aria-label="Próximo mês"
              icone={<ChevronRight className="size-4" />}
              onClick={() => setMes(proximoMes(mes))}
              disabled={mes >= mesAtual}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-[1fr_320px] lg:items-start">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-texto-suave" aria-hidden />
                  <input
                    type="search"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Buscar na descrição"
                    aria-label="Buscar lançamentos"
                    className="h-10 w-full rounded-xl border border-borda bg-superficie pl-9 pr-3 text-sm focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/25"
                  />
                </div>
                <div className="flex gap-1 rounded-xl bg-superficie-2 p-1" role="group" aria-label="Filtrar por tipo">
                  {FILTROS.map((f) => (
                    <button
                      key={f.valor}
                      type="button"
                      aria-pressed={tipo === f.valor}
                      onClick={() => setTipo(f.valor)}
                      className={cn(
                        'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                        tipo === f.valor ? 'bg-marca text-sobre-marca shadow-[0_0_16px_-6px_rgb(var(--neon)/0.8)]' : 'text-texto-suave hover:text-texto',
                      )}
                    >
                      {f.rotulo}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-texto-suave">
                <input type="checkbox" className="size-4 accent-[var(--marca)]" checked={mostrarExcluidos} onChange={(e) => setMostrarExcluidos(e.target.checked)} />
                Mostrar lançamentos excluídos
              </label>

              {lista.length === 0 ? (
                <EstadoVazio titulo="Nenhum lançamento neste mês" descricao="Use os botões Entrada e Saída para lançar aportes, despesas e retiradas." />
              ) : (
                <ul className="vidro flex flex-col divide-y divide-borda rounded-2xl border border-borda bg-superficie shadow-cartao" aria-label="Lançamentos do mês">
                  {lista.map((l) => (
                    <li key={l.id} className={cn('flex items-center gap-3 px-4 py-3 transition-colors hover:bg-superficie-2/60', l.excluido_em && 'opacity-50')}>
                      <span
                        className={cn(
                          'flex size-9 shrink-0 items-center justify-center rounded-xl border',
                          l.tipo === 'ENTRADA' ? 'border-marca/30 bg-marca/10 text-marca' : 'border-perigo/30 bg-perigo/10 text-perigo',
                        )}
                        aria-hidden
                      >
                        {l.tipo === 'ENTRADA' ? <ArrowDownCircle className="size-4" /> : <ArrowUpCircle className="size-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={cn('truncate text-sm font-medium', l.excluido_em && 'line-through')}>
                          {l.emprestimo_id ? (
                            <Link to={`/emprestimos/${l.emprestimo_id}`} className="hover:underline">
                              {l.descricao || ROTULO_CATEGORIA[l.categoria]}
                            </Link>
                          ) : (
                            l.descricao || ROTULO_CATEGORIA[l.categoria]
                          )}
                        </p>
                        <p className="text-xs text-texto-suave">
                          {formatarDataBR(paraDataISO(l.data)!)} · {ROTULO_CATEGORIA[l.categoria] ?? l.categoria}
                          {l.forma && ` · ${ROTULO_FORMA[l.forma] ?? l.forma}`}
                          {l.excluido_em && ` · excluído: ${l.excluido_motivo ?? ''}`}
                        </p>
                      </div>
                      <div className="text-right">
                        <ValorSinal l={l} />
                        {!l.excluido_em && saldos.has(l.id) && (
                          <p className="text-xs text-texto-suave">
                            saldo{' '}
                            {saldos.get(l.id)! < 0 && '−'}
                            <Valor centavos={centavos(Math.abs(saldos.get(l.id)!))} />
                          </p>
                        )}
                      </div>
                      {!l.automatico && !l.excluido_em ? (
                        <Botao
                          variante="fantasma"
                          tamanho="sm"
                          aria-label={`Excluir ${l.descricao}`}
                          icone={<Trash2 className="size-4" />}
                          onClick={() => setExcluindo(l)}
                        />
                      ) : (
                        <span className="w-8" aria-hidden />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <aside className="flex flex-col gap-4 lg:sticky lg:top-6">
              <Cartao className="flex flex-col gap-3">
                <h2 className="font-black">Resumo de {nomeDoMes(mes)}</h2>
                <dl className="text-sm">
                  <div className="flex justify-between py-1">
                    <dt className="text-texto-suave">Saldo no início do mês</dt>
                    <dd>
                      {resumo.saldoInicial < 0 && '− '}
                      <Valor centavos={centavos(Math.abs(resumo.saldoInicial))} />
                    </dd>
                  </div>
                  {resumo.porCategoria.map((c) => (
                    <div key={`${c.tipo}:${c.categoria}`} className="flex flex-col gap-1 py-1.5">
                      <div className="flex justify-between">
                        <dt className="text-texto-suave">
                          {ROTULO_CATEGORIA[c.categoria] ?? c.categoria} <span className="text-xs">({c.quantidade})</span>
                        </dt>
                        <dd className={cn('valor font-semibold', c.total >= 0 ? 'text-marca' : 'text-perigo')}>
                          {c.total >= 0 ? '+ ' : '− '}
                          <Valor centavos={centavos(Math.abs(c.total))} />
                        </dd>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
                        <div
                          className={cn('h-full rounded-full', c.total >= 0 ? 'bg-marca' : 'bg-perigo')}
                          style={{ width: `${Math.max(3, (Math.abs(c.total) / Math.max(1, ...resumo.porCategoria.map((x) => Math.abs(x.total)))) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                  <div className="mt-1 flex justify-between border-t border-borda pt-2 font-bold">
                    <dt>Saldo no fim do mês</dt>
                    <dd>
                      {resumo.saldoFinal < 0 && '− '}
                      <Valor centavos={centavos(Math.abs(resumo.saldoFinal))} />
                    </dd>
                  </div>
                </dl>
              </Cartao>
            </aside>
          </div>
        </>
      )}

      <ModalLancamento tipo={novo} aoFechar={() => setNovo(null)} />
      <ModalMotivo
        aberto={excluindo !== null}
        aoFechar={() => setExcluindo(null)}
        titulo="Excluir lançamento"
        descricao={excluindo ? `"${excluindo.descricao}" sai do saldo. Ele continua no histórico, marcado como excluído.` : ''}
        rotuloConfirmar="Excluir"
        perigoso
        aoConfirmar={async (motivo) => {
          if (!excluindo) return;
          await excluir.mutateAsync({ p_lancamento_id: excluindo.id, p_motivo: motivo });
          avisos.sucesso('Lançamento excluído.');
        }}
      />
    </>
  );
}

function ModalLancamento({ tipo, aoFechar }: { tipo: TipoLancamento | null; aoFechar: () => void }) {
  return (
    <Modal aberto={tipo !== null} aoFechar={aoFechar} titulo={tipo === 'ENTRADA' ? 'Nova entrada' : 'Nova saída'} largura="sm">
      {tipo && <FormularioLancamento key={tipo} tipo={tipo} aoFechar={aoFechar} />}
    </Modal>
  );
}

function FormularioLancamento({ tipo, aoFechar }: { tipo: TipoLancamento; aoFechar: () => void }) {
  const lancar = useLancarCaixa();
  const avisos = useAvisos();
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [categoria, setCategoria] = useState<string>(CATEGORIAS_MANUAIS[tipo][0].valor);
  const [valor, setValor] = useState<Centavos | null>(null);
  const [descricao, setDescricao] = useState('');
  const [data, setData] = useState<string>(hoje());
  const [forma, setForma] = useState('PIX');
  const [erro, setErro] = useState<string | null>(null);
  const dataValida = ehDataISOValida(data) && data <= hoje();
  const valido = (valor ?? 0) > 0 && descricao.trim().length >= 2 && dataValida;

  const enviar = async () => {
    setErro(null);
    try {
      await lancar.mutateAsync({ p_chave: chave, p_tipo: tipo, p_categoria: categoria, p_valor: valor!, p_descricao: descricao.trim(), p_data: data, p_forma: forma });
      setChave(crypto.randomUUID());
      avisos.sucesso(tipo === 'ENTRADA' ? 'Entrada lançada.' : 'Saída lançada.');
      aoFechar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <CampoSelecao rotulo="Tipo" opcoes={CATEGORIAS_MANUAIS[tipo]} value={categoria} onChange={(e) => setCategoria(e.target.value)} />
      <CampoMoeda rotulo="Valor" obrigatorio valor={valor} aoMudar={setValor} autoFocus />
      <CampoTexto rotulo="Descrição" obrigatorio maxLength={200} placeholder={tipo === 'ENTRADA' ? 'Ex.: dinheiro da poupança' : 'Ex.: gasolina para cobrança'} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto rotulo="Data" type="date" max={hoje()} value={data} onChange={(e) => setData(e.target.value)} erro={dataValida ? undefined : 'Data inválida ou no futuro.'} />
        <CampoSelecao rotulo="Forma" opcoes={FORMAS_PAGAMENTO} value={forma} onChange={(e) => setForma(e.target.value)} />
      </div>
      {erro && (
        <p role="alert" className="rounded-xl bg-perigo-suave px-3 py-2 text-sm text-perigo">
          {erro}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 border-t border-borda pt-4 sm:flex-row sm:justify-end">
        <Botao variante="secundario" onClick={aoFechar} disabled={lancar.isPending}>
          Cancelar
        </Botao>
        <Botao icone={<Plus className="size-4" />} onClick={enviar} carregando={lancar.isPending} disabled={!valido}>
          Lançar
        </Botao>
      </div>
    </div>
  );
}
