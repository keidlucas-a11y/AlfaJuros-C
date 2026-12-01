import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Banknote, CalendarClock, Check, Gauge, Handshake, History, ListOrdered, Plus, ShieldCheck, Wallet } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { Cartao, Esqueleto, EstadoErro, Etiqueta, Indicador, Valor, ValorAnimado } from '@/components/ui/Exibicao';
import { cn } from '@/lib/cn';
import { formatarDataBR, hoje, paraDataISO } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { useParcelasAbertas } from '@/features/cobrancas/api';
import { montarFila, type ItemCobranca } from '@/features/cobrancas/mensagens';
import { usePagamentosTodos, useResumosDoCliente } from '@/features/emprestimos/api';
import { nomeContrato, ROTULO_FORMA, situacaoContrato } from '@/features/emprestimos/rotulos';
import { PagamentoDoPainel } from '@/features/painel/BlocoCobrancas';
import type { Cliente } from './esquema';

type Aba = 'PARCELAS' | 'PAGAMENTOS';

function textoPrazo(d: number) {
  if (d < 0) return d === -1 ? '1 dia de atraso' : `${-d} dias de atraso`;
  if (d === 0) return 'Vence hoje';
  if (d === 1) return 'Vence amanhã';
  return `Vence em ${d} dias`;
}

/** Indicadores, empréstimos, parcelas em aberto e pagamentos do cliente. */
export function FinanceiroCliente({ cliente }: { cliente: Cliente }) {
  const contratos = useResumosDoCliente(cliente.id);
  const parcelas = useParcelasAbertas();
  const pagamentos = usePagamentosTodos();
  const dataHoje = hoje();
  const [aba, setAba] = useState<Aba>('PARCELAS');
  const [pagando, setPagando] = useState<ItemCobranca | null>(null);

  const lista = useMemo(() => contratos.data ?? [], [contratos.data]);
  const ids = useMemo(() => new Set(lista.map((c) => c.id)), [lista]);
  const fila = useMemo(() => montarFila((parcelas.data ?? []).filter((p) => ids.has(p.emprestimo_id)), lista, dataHoje), [parcelas.data, ids, lista, dataHoje]);
  const historico = useMemo(
    () => (pagamentos.data ?? []).filter((p) => ids.has(p.emprestimo_id)).sort((a, b) => b.data_pagamento.localeCompare(a.data_pagamento)),
    [pagamentos.data, ids],
  );
  const numeroDoContrato = useMemo(() => new Map(lista.map((c) => [c.id, nomeContrato(c)])), [lista]);

  const validos = lista.filter((c) => !['EM_ANALISE', 'REJEITADO'].includes(c.status));
  const ativos = validos.filter((c) => c.status === 'ATIVO');
  const divida = ativos.reduce((s, c) => s + c.total_devido, 0);
  const emAtraso = fila.filter((i) => i.diasParaVencer < 0).reduce((s, i) => s + i.parcela.total_devido, 0);
  const emprestado = validos.filter((c) => c.tipo !== 'ACORDO').reduce((s, c) => s + c.valor_principal, 0);
  const pago = validos.reduce((s, c) => s + c.total_recebido, 0);
  const proxima = fila.find((i) => i.diasParaVencer >= 0) ?? fila[0];
  const capitalNaRua = ativos.reduce((s, c) => s + c.saldo_principal, 0);
  const limite = cliente.limite_credito ?? 0;
  const usoLimite = limite > 0 ? Math.min(100, (capitalNaRua / limite) * 100) : null;
  const score = Math.max(0, Math.min(1000, cliente.score ?? 0));

  if (contratos.isPending || parcelas.isPending || pagamentos.isPending) return <Esqueleto className="mb-4 h-64 w-full" />;
  const erro = contratos.error ?? parcelas.error ?? pagamentos.error;
  if (erro) return <EstadoErro mensagem={mensagemDeErro(erro)} aoTentarDeNovo={() => void Promise.all([contratos.refetch(), parcelas.refetch(), pagamentos.refetch()])} />;

  return (
    <div className="mb-5 flex flex-col gap-5">
      {/* Indicadores */}
      <div className="cascata grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador rotulo="Dívida atual" cor="ciano" icone={<Wallet />} valor={<ValorAnimado centavos={centavos(divida)} />} detalhe="Com multa e juros de hoje" />
        <Indicador
          rotulo="Em atraso"
          cor="rosa"
          icone={<AlertTriangle />}
          destaque={emAtraso > 0 ? 'perigo' : undefined}
          valor={<ValorAnimado centavos={centavos(emAtraso)} />}
          detalhe={emAtraso > 0 ? 'Parcelas vencidas' : 'Nada atrasado'}
        />
        <Indicador rotulo="Total emprestado" cor="azul" icone={<Banknote />} valor={<ValorAnimado centavos={centavos(emprestado)} />} detalhe={`${validos.length} contrato(s)`} />
        <Indicador rotulo="Total pago" cor="lima" icone={<Check />} valor={<ValorAnimado centavos={centavos(pago)} />} detalhe={`${historico.filter((p) => !p.estornado_em).length} pagamento(s)`} />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Cartao className="flex flex-col gap-1.5">
          <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-texto-suave">
            <CalendarClock className="size-4 text-amber-500" aria-hidden /> Próximo vencimento
          </span>
          {proxima ? (
            <>
              <p className="valor text-xl font-black">
                <Valor centavos={centavos(proxima.parcela.total_devido)} />
              </p>
              <p className={cn('text-xs', proxima.diasParaVencer < 0 ? 'font-semibold text-perigo' : 'text-texto-suave')}>
                {formatarDataBR(paraDataISO(proxima.parcela.vencimento)!)} · {textoPrazo(proxima.diasParaVencer)}
              </p>
            </>
          ) : (
            <p className="text-sm text-texto-suave">Nenhuma parcela em aberto.</p>
          )}
        </Cartao>
        <Cartao className="flex flex-col gap-1.5">
          <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-texto-suave">
            <ShieldCheck className="size-4 text-cyan-500" aria-hidden /> Limite de crédito
          </span>
          {limite > 0 ? (
            <>
              <p className="valor text-xl font-black">
                <Valor centavos={centavos(Math.max(0, limite - capitalNaRua))} /> <span className="text-xs font-semibold text-texto-suave">livre</span>
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-superficie-2" role="meter" aria-label="Limite usado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(usoLimite!)}>
                <div className={cn('h-full rounded-full', usoLimite! >= 100 ? 'bg-perigo' : usoLimite! >= 75 ? 'bg-alerta' : 'bg-cyan-500')} style={{ width: `${usoLimite}%` }} />
              </div>
              <p className="text-xs text-texto-suave">
                <Valor centavos={centavos(capitalNaRua)} /> em uso de <Valor centavos={centavos(limite)} />
              </p>
            </>
          ) : (
            <p className="text-sm text-texto-suave">Sem limite definido. Edite o cliente para definir.</p>
          )}
        </Cartao>
        <Cartao className="flex flex-col gap-1.5">
          <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-texto-suave">
            <Gauge className="size-4 text-violet-500" aria-hidden /> Score interno
          </span>
          <p className="valor text-xl font-black">
            {score} <span className="text-xs font-semibold text-texto-suave">de 1000</span>
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
            <div className="h-full rounded-full bg-gradient-to-r from-perigo via-alerta to-marca" style={{ width: `${score / 10}%` }} />
          </div>
          <p className="text-xs text-texto-suave">{score >= 700 ? 'Bom pagador' : score >= 400 ? 'Médio' : 'Atenção ao emprestar'}</p>
        </Cartao>
      </div>

      {/* Empréstimos */}
      <Cartao className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-black">Empréstimos</h2>
          <div className="flex flex-wrap gap-2">
            {ativos.length > 0 && (
              <Link
                to={`/acordos/novo?cliente=${cliente.id}`}
                className="inline-flex h-9 items-center gap-2 rounded-xl border border-borda bg-superficie-2 px-3 text-sm font-semibold hover:border-amber-500/50 hover:text-amber-500"
              >
                <Handshake className="size-4" aria-hidden /> Fazer acordo
              </Link>
            )}
            {cliente.status !== 'BLOQUEADO' && (
              <Link
                to={`/emprestimos/novo?cliente=${cliente.id}`}
                className="reflexo inline-flex h-9 items-center gap-2 rounded-xl bg-marca px-3 text-sm font-semibold text-sobre-marca hover:bg-marca-forte"
              >
                <Plus className="size-4" aria-hidden /> Novo empréstimo
              </Link>
            )}
          </div>
        </div>
        {lista.length === 0 ? (
          <p className="text-sm text-texto-suave">Nenhum empréstimo para este cliente.</p>
        ) : (
          <ul className="grid gap-2.5 md:grid-cols-2">
            {lista.map((e) => {
              const s = situacaoContrato(e, dataHoje);
              const progresso = e.quantidade_parcelas > 0 ? (e.parcelas_pagas / e.quantidade_parcelas) * 100 : 0;
              return (
                <li key={e.id}>
                  <Link to={`/emprestimos/${e.id}`} className="cartao-neon flex flex-col gap-2.5 rounded-xl border border-borda bg-superficie-2 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold">{nomeContrato(e)}</p>
                        <p className="text-xs text-texto-suave">
                          {formatarDataBR(paraDataISO(e.data_emprestimo)!)} · <Valor centavos={centavos(e.valor_principal)} /> emprestado
                        </p>
                      </div>
                      <Etiqueta tom={s.tom}>{s.rotulo}</Etiqueta>
                    </div>
                    <dl className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <dt className="text-texto-suave">Total</dt>
                        <dd className="valor font-semibold">
                          <Valor centavos={centavos(e.valor_total)} />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-texto-suave">Já pago</dt>
                        <dd className="valor font-semibold text-marca">
                          <Valor centavos={centavos(e.total_recebido)} />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-texto-suave">{e.status === 'ATIVO' ? 'Devido hoje' : 'Saldo'}</dt>
                        <dd className={cn('valor font-semibold', e.parcelas_atrasadas > 0 && 'text-perigo')}>
                          <Valor centavos={centavos(e.status === 'ATIVO' ? e.total_devido : 0)} />
                        </dd>
                      </div>
                    </dl>
                    <div>
                      <div className="mb-1 flex justify-between text-xs text-texto-suave">
                        <span>
                          {e.parcelas_pagas} de {e.quantidade_parcelas} parcelas pagas
                        </span>
                        <span className="valor">{Math.round(progresso)}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-superficie" aria-hidden>
                        <div className="h-full rounded-full bg-marca" style={{ width: `${progresso}%` }} />
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Cartao>

      {/* Parcelas em aberto e pagamentos */}
      {lista.length > 0 && (
        <Cartao className="flex flex-col gap-3">
          <div className="flex gap-1 self-start rounded-xl bg-superficie-2 p-1" role="group" aria-label="Parcelas ou pagamentos">
            {(
              [
                ['PARCELAS', `Parcelas em aberto (${fila.length})`, ListOrdered],
                ['PAGAMENTOS', `Pagamentos (${historico.length})`, History],
              ] as const
            ).map(([valor, rotulo, Icone]) => (
              <button
                key={valor}
                type="button"
                aria-pressed={aba === valor}
                onClick={() => setAba(valor)}
                className={cn(
                  'flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                  aba === valor ? 'bg-marca text-sobre-marca' : 'text-texto-suave hover:text-texto',
                )}
              >
                <Icone className="size-4" aria-hidden /> {rotulo}
              </button>
            ))}
          </div>

          {aba === 'PARCELAS' ? (
            fila.length === 0 ? (
              <p className="py-4 text-center text-sm text-texto-suave">Nenhuma parcela em aberto. 🎉</p>
            ) : (
              <ul className="flex flex-col gap-2" aria-label="Parcelas em aberto do cliente">
                {fila.map((item) => {
                  const { parcela: p, contrato: c } = item;
                  const atrasada = item.diasParaVencer < 0;
                  return (
                    <li key={p.id} className={cn('flex flex-wrap items-center gap-3 rounded-xl border bg-superficie-2 p-3', atrasada ? 'border-perigo/35' : 'border-borda')}>
                      <span
                        className={cn(
                          'flex size-10 shrink-0 items-center justify-center rounded-xl border text-xs font-black',
                          atrasada ? 'border-perigo/40 bg-perigo/10 text-perigo' : 'border-borda bg-superficie text-texto-suave',
                        )}
                      >
                        {p.numero}/{c.quantidade_parcelas}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">
                          {nomeContrato(c)} · venc. {formatarDataBR(paraDataISO(p.vencimento)!)}
                        </p>
                        <p className={cn('text-xs', atrasada ? 'font-semibold text-perigo' : 'text-texto-suave')}>
                          {textoPrazo(item.diasParaVencer)}
                          {p.multa + p.juros_atraso > 0 && (
                            <>
                              {' '}
                              · inclui <Valor centavos={centavos(p.multa + p.juros_atraso)} /> de multa e juros
                            </>
                          )}
                        </p>
                      </div>
                      <span className="valor font-black">
                        <Valor centavos={centavos(p.total_devido)} />
                      </span>
                      <Botao tamanho="sm" icone={<Check className="size-4" />} onClick={() => setPagando(item)}>
                        Receber
                      </Botao>
                    </li>
                  );
                })}
              </ul>
            )
          ) : historico.length === 0 ? (
            <p className="py-4 text-center text-sm text-texto-suave">Nenhum pagamento registrado.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-borda" aria-label="Pagamentos do cliente">
              {historico.map((p) => (
                <li key={p.id} className={cn('flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm', p.estornado_em && 'opacity-60')}>
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {formatarDataBR(paraDataISO(p.data_pagamento)!)} · {numeroDoContrato.get(p.emprestimo_id)}
                    </p>
                    <p className="text-xs text-texto-suave">
                      Recibo nº {p.recibo} · {ROTULO_FORMA[p.forma] ?? p.forma}
                      {p.estornado_em && ' · estornado'}
                    </p>
                  </div>
                  <span className={cn('valor font-bold', p.estornado_em ? 'line-through' : 'text-marca')}>
                    + <Valor centavos={centavos(p.valor)} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      )}

      {pagando && <PagamentoDoPainel item={pagando} isentarMulta={false} pagamentos={pagamentos.data ?? []} aoFechar={() => setPagando(null)} />}
    </div>
  );
}
