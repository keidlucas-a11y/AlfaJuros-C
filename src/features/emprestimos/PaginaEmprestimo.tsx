import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Ban, Check, FileText, HandCoins, Handshake, MoreHorizontal, Trash2, Undo2, X } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoSelecao } from '@/components/ui/Campo';
import { Cartao, Esqueleto, EstadoErro, EstadoVazio, Etiqueta, Valor } from '@/components/ui/Exibicao';
import { useAvisos } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/cn';
import { ROTULO_PERIODICIDADE, type Periodicidade } from '@/lib/cronograma';
import { formatarDataBR, formatarDataHoraBR, paraDataISO } from '@/lib/datas';
import { centavos, formatarBRL } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { formatarPercentual } from '@/lib/formatacao';
import { getSupabase } from '@/lib/supabase';
import {
  useEmprestimo,
  useEstornarPagamento,
  useOperacaoContrato,
  usePagamentos,
  useParcelas,
  type Emprestimo,
  type Pagamento,
} from './api';
import { ModalMotivo, ModalQuitarContrato } from './ModaisContrato';
import { ModalContrato } from './ContratoImpresso';
import { ModalPagamento } from './ModalPagamento';
import { ModalRecibo, type DadosRecibo } from './Recibo';
import { FORMAS_PAGAMENTO, nomeContrato, ROTULO_FORMA, STATUS_EMPRESTIMO, type FormaPagamento, type ParcelaSituacao, type ResumoEmprestimo } from './rotulos';

const data = (v: string | null) => (v ? formatarDataBR(paraDataISO(v)!) : '—');

function Indicador({ rotulo, children, tom }: { rotulo: string; children: ReactNode; tom?: 'perigo' | 'sucesso' }) {
  return (
    <Cartao className="p-4">
      <p className="text-xs text-texto-suave">{rotulo}</p>
      <p className={cn('mt-1 text-xl font-extrabold', tom === 'perigo' && 'text-perigo', tom === 'sucesso' && 'text-sucesso')}>{children}</p>
    </Cartao>
  );
}

function situacaoParcela(p: ParcelaSituacao): { rotulo: string; tom: 'neutro' | 'sucesso' | 'alerta' | 'perigo' | 'marca' } {
  if (p.status === 'PAGA') return { rotulo: 'Paga', tom: 'sucesso' };
  if (p.status === 'CANCELADA') return { rotulo: 'Cancelada', tom: 'neutro' };
  if (p.atrasada) return { rotulo: p.dias_atraso === 1 ? '1 dia de atraso' : `${p.dias_atraso} dias de atraso`, tom: 'perigo' };
  if (p.status === 'PARCIAL') return { rotulo: 'Parcial', tom: 'alerta' };
  return { rotulo: 'Em aberto', tom: 'marca' };
}

const ROTULO_MODO: Record<string, string> = { TOTAL: 'Parcela', JUROS: 'Só juros', PARCIAL: 'Parcial', QUITACAO: 'Quitação' };

export function PaginaEmprestimo() {
  const { id = '' } = useParams();
  const consulta = useEmprestimo(id);
  if (consulta.isPending) {
    return (
      <div className="flex flex-col gap-4" role="status" aria-label="Carregando contrato">
        <Esqueleto className="h-10 w-72" />
        <Esqueleto className="h-24 w-full" />
        <Esqueleto className="h-64 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <EstadoErro mensagem={mensagemDeErro(consulta.error)} aoTentarDeNovo={() => consulta.refetch()} />;
  if (!consulta.data) {
    return (
      <EstadoVazio
        titulo="Contrato não encontrado"
        descricao="Ele pode ter sido excluído."
        acao={
          <Link to="/emprestimos" className="text-sm font-semibold text-marca hover:underline">
            Voltar para empréstimos
          </Link>
        }
      />
    );
  }
  return <DetalheContrato resumo={consulta.data.resumo} contrato={consulta.data.contrato} />;
}

type Dialogo =
  | { tipo: 'pagar'; parcelaId: string }
  | { tipo: 'quitar' }
  | { tipo: 'perda' }
  | { tipo: 'excluir' }
  | { tipo: 'aprovar' }
  | { tipo: 'rejeitar' }
  | { tipo: 'estornar'; pagamento: Pagamento }
  | null;

function DetalheContrato({ resumo, contrato }: { resumo: ResumoEmprestimo; contrato: Emprestimo }) {
  const navegar = useNavigate();
  const avisos = useAvisos();
  const parcelas = useParcelas(contrato.id);
  const pagamentos = usePagamentos(contrato.id);
  const estornar = useEstornarPagamento();
  const perda = useOperacaoContrato('baixar_perda');
  const excluir = useOperacaoContrato('excluir_emprestimo');
  const aprovar = useOperacaoContrato('aprovar_emprestimo');
  const rejeitar = useOperacaoContrato('rejeitar_emprestimo');
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [recibo, setRecibo] = useState<DadosRecibo | null>(null);
  const [menuAberto, setMenuAberto] = useState(false);
  const [contratoAberto, setContratoAberto] = useState(false);
  const [formaAprovacao, setFormaAprovacao] = useState<FormaPagamento>('PIX');

  const cliente = useQuery({
    queryKey: ['clientes', 'cpf', contrato.cliente_id],
    queryFn: async () => (await getSupabase().from('clientes').select('cpf').eq('id', contrato.cliente_id).maybeSingle()).data,
  });
  const origens = useQuery({
    queryKey: ['emprestimos', 'origens', contrato.id],
    enabled: contrato.tipo === 'ACORDO',
    queryFn: async () => {
      const { data: linhas, error } = await getSupabase()
        .from('acordo_origens')
        .select('emprestimo_id, saldo_na_data, encargos_na_data, emprestimos!acordo_origens_owner_id_emprestimo_id_fkey(numero)')
        .eq('acordo_id', contrato.id);
      if (error) throw error;
      return linhas;
    },
  });

  const status = STATUS_EMPRESTIMO[contrato.status] ?? { rotulo: contrato.status, tom: 'neutro' as const };
  const ativo = contrato.status === 'ATIVO';
  const listaPagamentos = useMemo(() => pagamentos.data ?? [], [pagamentos.data]);
  const numeroDaParcela = useMemo(() => new Map((parcelas.data ?? []).map((p) => [p.id, p.numero])), [parcelas.data]);
  const ultimoPagamentoDe = (parcelaId?: string) =>
    listaPagamentos
      .filter((p) => !p.estornado_em && (!parcelaId || p.parcela_id === parcelaId))
      .map((p) => p.data_pagamento)
      .sort()
      .at(-1) ?? null;
  // Só o pagamento mais recente de cada parcela pode ser estornado (o banco exige isso).
  const estornaveis = useMemo(() => {
    const ultimos = new Set<string>();
    const vistos = new Set<string>();
    for (const p of listaPagamentos) {
      if (p.estornado_em || vistos.has(p.parcela_id)) continue;
      vistos.add(p.parcela_id);
      ultimos.add(p.id);
    }
    return ultimos;
  }, [listaPagamentos]);

  const parcelaEmPagamento = dialogo?.tipo === 'pagar' ? (parcelas.data?.find((p) => p.id === dialogo.parcelaId) ?? null) : null;
  const abrirRecibo = (pagamento: Pagamento) =>
    setRecibo({ pagamento, contrato, resumo, parcelaNumero: numeroDaParcela.get(pagamento.parcela_id) ?? 0, clienteCpf: cliente.data?.cpf });

  return (
    <>
      <Link to="/emprestimos" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-texto-suave hover:text-texto">
        <ArrowLeft className="size-4" aria-hidden /> Empréstimos
      </Link>

      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight">{nomeContrato(contrato)}</h1>
            <Etiqueta tom={status.tom}>{status.rotulo}</Etiqueta>
            {ativo && resumo.parcelas_atrasadas > 0 && <Etiqueta tom="perigo">{resumo.dias_atraso} dias de atraso</Etiqueta>}
          </div>
          <Link to={`/clientes/${contrato.cliente_id}`} className="mt-1 inline-block text-sm font-semibold text-marca hover:underline">
            {resumo.cliente_nome}
          </Link>
        </div>
        <div className="flex flex-wrap gap-2">
          {ativo && (
            <Botao icone={<HandCoins className="size-4" />} onClick={() => setDialogo({ tipo: 'quitar' })}>
              Quitar contrato
            </Botao>
          )}
          {ativo && (
            <Botao
              variante="secundario"
              icone={<Handshake className="size-4" />}
              onClick={() => navegar(`/acordos/novo?cliente=${contrato.cliente_id}&contrato=${contrato.id}`)}
            >
              Fazer acordo
            </Botao>
          )}
          {contrato.status === 'EM_ANALISE' && (
            <>
              <Botao icone={<Check className="size-4" />} onClick={() => setDialogo({ tipo: 'aprovar' })}>
                Aprovar
              </Botao>
              <Botao variante="secundario" icone={<X className="size-4" />} onClick={() => setDialogo({ tipo: 'rejeitar' })}>
                Rejeitar
              </Botao>
            </>
          )}
          {!['EM_ANALISE', 'REJEITADO'].includes(contrato.status) && parcelas.data && (
            <Botao variante="secundario" icone={<FileText className="size-4" />} onClick={() => setContratoAberto(true)}>
              Contrato
            </Botao>
          )}
          <div className="relative">
            <Botao variante="secundario" aria-label="Mais ações" aria-expanded={menuAberto} onClick={() => setMenuAberto((v) => !v)} icone={<MoreHorizontal className="size-4" />} />
            {menuAberto && (
              <ul
                role="menu"
                className="absolute right-0 z-20 mt-1 w-56 rounded-xl border border-borda bg-superficie p-1 shadow-xl"
                onMouseLeave={() => setMenuAberto(false)}
              >
                {ativo && (
                  <li>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setMenuAberto(false);
                        setDialogo({ tipo: 'perda' });
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-superficie-2"
                    >
                      <Ban className="size-4" aria-hidden /> Baixar como perda
                    </button>
                  </li>
                )}
                <li>
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setMenuAberto(false);
                      setDialogo({ tipo: 'excluir' });
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-perigo hover:bg-perigo-suave"
                  >
                    <Trash2 className="size-4" aria-hidden /> Excluir contrato
                  </button>
                </li>
              </ul>
            )}
          </div>
        </div>
      </div>

      {contrato.status === 'RENEGOCIADO' && contrato.renegociado_para && (
        <p className="mb-4 rounded-2xl bg-superficie-2 px-4 py-3 text-sm">
          Substituído por acordo em {data(contrato.renegociado_em)}.{' '}
          <Link to={`/emprestimos/${contrato.renegociado_para}`} className="font-semibold text-marca hover:underline">
            Ver o acordo
          </Link>
        </p>
      )}
      {contrato.status === 'PERDA' && (
        <p className="mb-4 rounded-2xl bg-perigo-suave px-4 py-3 text-sm text-perigo">
          Baixado como perda em {data(contrato.encerrado_em)}: {contrato.encerramento_motivo}
        </p>
      )}
      {contrato.tipo === 'ACORDO' && origens.data && origens.data.length > 0 && (
        <p className="mb-4 rounded-2xl bg-marca-suave px-4 py-3 text-sm text-marca-forte">
          Acordo que substituiu{' '}
          {origens.data.map((o, i) => (
            <span key={o.emprestimo_id}>
              {i > 0 && ', '}
              <Link to={`/emprestimos/${o.emprestimo_id}`} className="font-semibold underline">
                contrato nº {o.emprestimos?.numero}
              </Link>
            </span>
          ))}
          . Dívida na data: <strong>{<Valor centavos={centavos(contrato.divida_original ?? 0)} />}</strong>
          {contrato.entrada > 0 && (
            <>
              ; entrada de <Valor centavos={centavos(contrato.entrada)} />
            </>
          )}
          .
        </p>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador rotulo="Emprestado">
          <Valor centavos={centavos(contrato.valor_principal)} />
        </Indicador>
        <Indicador rotulo={`Total do contrato (${formatarPercentual(Number(contrato.taxa_juros))})`}>
          <Valor centavos={centavos(contrato.valor_total)} />
        </Indicador>
        <Indicador rotulo="Recebido" tom="sucesso">
          <Valor centavos={centavos(resumo.total_recebido)} />
        </Indicador>
        <Indicador rotulo="Devido hoje" tom={resumo.parcelas_atrasadas > 0 ? 'perigo' : undefined}>
          {ativo ? <Valor centavos={centavos(resumo.total_devido)} /> : '—'}
        </Indicador>
      </div>

      <Cartao className="mb-5">
        <h2 className="mb-3 font-bold">Parcelas</h2>
        {parcelas.isPending ? (
          <Esqueleto className="h-40 w-full" />
        ) : parcelas.isError ? (
          <EstadoErro mensagem={mensagemDeErro(parcelas.error)} aoTentarDeNovo={() => parcelas.refetch()} />
        ) : (
          <div className="-mx-4 overflow-x-auto sm:mx-0">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-borda text-left text-xs uppercase tracking-wide text-texto-suave">
                  <th className="px-4 py-2 sm:px-2">Nº</th>
                  <th className="px-2 py-2">Vencimento</th>
                  <th className="px-2 py-2 text-right">Valor</th>
                  <th className="px-2 py-2 text-right">Pago</th>
                  <th className="px-2 py-2 text-right">Devido hoje</th>
                  <th className="px-2 py-2">Situação</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {parcelas.data.map((p) => {
                  const s = situacaoParcela(p);
                  const aberta = p.status === 'EM_ABERTO' || p.status === 'PARCIAL';
                  return (
                    <tr key={p.id} className={cn('border-b border-borda last:border-0', p.atrasada && 'bg-perigo-suave/40')}>
                      <td className="px-4 py-2.5 font-semibold sm:px-2">{p.numero}</td>
                      <td className="px-2 py-2.5">
                        {data(p.vencimento)}
                        {p.rolagens > 0 && (
                          <span className="block text-xs text-texto-suave">
                            rolada {p.rolagens}× (era {data(p.vencimento_original)})
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <Valor centavos={centavos(p.valor)} />
                      </td>
                      <td className="px-2 py-2.5 text-right text-texto-suave">
                        <Valor centavos={centavos(p.pago_principal + p.pago_juros - p.desconto)} />
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        {aberta && ativo ? (
                          <span title={p.multa + p.juros_atraso > 0 ? `Saldo + multa e juros de atraso` : undefined}>
                            <Valor centavos={centavos(p.total_devido)} forte />
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-2 py-2.5">
                        <Etiqueta tom={s.tom}>{s.rotulo}</Etiqueta>
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        {aberta && ativo && (
                          <Botao tamanho="sm" onClick={() => setDialogo({ tipo: 'pagar', parcelaId: p.id })}>
                            Receber
                          </Botao>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Cartao>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <Cartao>
          <h2 className="mb-3 font-bold">Pagamentos</h2>
          {pagamentos.isPending ? (
            <Esqueleto className="h-24 w-full" />
          ) : listaPagamentos.length === 0 ? (
            <p className="text-sm text-texto-suave">Nenhum pagamento registrado.</p>
          ) : (
            <ul className="divide-y divide-borda">
              {listaPagamentos.map((p) => (
                <li key={p.id} className={cn('flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between', p.estornado_em && 'opacity-60')}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      <Valor centavos={centavos(p.valor)} /> · {ROTULO_MODO[p.modo] ?? p.modo} da parcela {numeroDaParcela.get(p.parcela_id)}
                      {p.estornado_em && (
                        <span className="ml-2">
                          <Etiqueta tom="perigo">Estornado</Etiqueta>
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-texto-suave">
                      Recibo nº {p.recibo} · {data(p.data_pagamento)} · {ROTULO_FORMA[p.forma] ?? p.forma}
                      {p.multa_paga + p.juros_atraso_pago > 0 && ` · encargos ${formatarBRL(centavos(p.multa_paga + p.juros_atraso_pago))}`}
                      {p.estornado_em && ` · estornado em ${formatarDataHoraBR(p.estornado_em)}: ${p.estorno_motivo}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Botao variante="fantasma" tamanho="sm" icone={<FileText className="size-4" />} onClick={() => abrirRecibo(p)}>
                      Recibo
                    </Botao>
                    {!p.estornado_em && estornaveis.has(p.id) && (ativo || contrato.status === 'QUITADO') && (
                      <Botao variante="fantasma" tamanho="sm" icone={<Undo2 className="size-4" />} onClick={() => setDialogo({ tipo: 'estornar', pagamento: p })}>
                        Estornar
                      </Botao>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Cartao>

        <Cartao>
          <h2 className="mb-3 font-bold">Condições</h2>
          <dl className="flex flex-col gap-2 text-sm">
            {(
              [
                ['Data do empréstimo', data(contrato.data_emprestimo)],
                ['Parcelas', `${contrato.quantidade_parcelas}× ${ROTULO_PERIODICIDADE[contrato.periodicidade as Periodicidade]?.toLowerCase() ?? ''}`],
                ['Liberado via', contrato.forma_liberacao ? (ROTULO_FORMA[contrato.forma_liberacao] ?? contrato.forma_liberacao) : '—'],
                [
                  'Multa por atraso',
                  contrato.multa_tipo === 'VALOR'
                    ? `${formatarBRL(centavos(contrato.multa_valor))} por dia`
                    : `${formatarPercentual(Number(contrato.multa_percentual))} do saldo por dia`,
                ],
                ['Juros de atraso', `${formatarPercentual(Number(contrato.juros_atraso_percentual))} a cada 30 dias`],
                ['Finalidade', contrato.finalidade ?? '—'],
              ] as const
            ).map(([r, v]) => (
              <div key={r} className="flex justify-between gap-3">
                <dt className="text-texto-suave">{r}</dt>
                <dd className="text-right">{v}</dd>
              </div>
            ))}
          </dl>
          {contrato.observacoes && <p className="mt-3 whitespace-pre-wrap border-t border-borda pt-3 text-sm text-texto-suave">{contrato.observacoes}</p>}
        </Cartao>
      </div>

      {parcelas.data && (
        <ModalContrato aberto={contratoAberto} aoFechar={() => setContratoAberto(false)} contrato={contrato} resumo={resumo} parcelas={parcelas.data} />
      )}
      <ModalPagamento
        aberto={dialogo?.tipo === 'pagar'}
        aoFechar={() => setDialogo(null)}
        contrato={contrato}
        parcela={parcelaEmPagamento}
        ultimoPagamento={parcelaEmPagamento ? ultimoPagamentoDe(parcelaEmPagamento.id) : null}
        aoConcluir={async (r) => {
          setDialogo(null);
          const { data: pagamento } = await getSupabase().from('pagamentos').select('*').eq('id', r.pagamento_id).maybeSingle();
          if (pagamento) abrirRecibo(pagamento);
        }}
      />
      {dialogo?.tipo === 'quitar' && parcelas.data && (
        <ModalQuitarContrato aberto aoFechar={() => setDialogo(null)} contrato={contrato} parcelas={parcelas.data} ultimoPagamento={ultimoPagamentoDe()} />
      )}
      <ModalMotivo
        aberto={dialogo?.tipo === 'estornar'}
        aoFechar={() => setDialogo(null)}
        titulo="Estornar pagamento"
        rotuloConfirmar="Estornar"
        perigoso
        descricao={
          dialogo?.tipo === 'estornar' && (
            <>
              O pagamento do recibo nº {dialogo.pagamento.recibo} (<Valor centavos={centavos(dialogo.pagamento.valor)} />) será desfeito: a parcela volta ao
              que era antes e o caixa recebe uma saída de estorno.
            </>
          )
        }
        aoConfirmar={async (motivo) => {
          if (dialogo?.tipo !== 'estornar') return;
          await estornar.mutateAsync({ p_chave: crypto.randomUUID(), p_pagamento_id: dialogo.pagamento.id, p_motivo: motivo });
          avisos.sucesso('Pagamento estornado.');
        }}
      />
      <ModalMotivo
        aberto={dialogo?.tipo === 'perda'}
        aoFechar={() => setDialogo(null)}
        titulo="Baixar como perda"
        rotuloConfirmar="Baixar como perda"
        perigoso
        descricao="O contrato sai da cobrança e o saldo em aberto passa a contar como prejuízo nos relatórios."
        aoConfirmar={async (motivo) => {
          await perda.mutateAsync({ p_emprestimo_id: contrato.id, p_motivo: motivo });
          avisos.sucesso('Contrato baixado como perda.');
        }}
      />
      <ModalMotivo
        aberto={dialogo?.tipo === 'excluir'}
        aoFechar={() => setDialogo(null)}
        titulo="Excluir contrato"
        rotuloConfirmar="Excluir"
        perigoso
        descricao="Use só para contratos lançados por engano. Contratos com pagamentos não podem ser excluídos: estorne os pagamentos ou baixe como perda."
        aoConfirmar={async (motivo) => {
          await excluir.mutateAsync({ p_emprestimo_id: contrato.id, p_motivo: motivo });
          avisos.sucesso('Contrato excluído.');
          navegar('/emprestimos', { replace: true });
        }}
      />
      <ModalMotivo
        aberto={dialogo?.tipo === 'rejeitar'}
        aoFechar={() => setDialogo(null)}
        titulo="Rejeitar proposta"
        rotuloConfirmar="Rejeitar"
        perigoso
        descricao="A proposta fica registrada como rejeitada; nenhum valor sai do caixa."
        aoConfirmar={async (motivo) => {
          await rejeitar.mutateAsync({ p_emprestimo_id: contrato.id, p_motivo: motivo });
          avisos.sucesso('Proposta rejeitada.');
        }}
      />
      {dialogo?.tipo === 'aprovar' && (
        <ModalMotivoAprovar
          aoFechar={() => setDialogo(null)}
          forma={formaAprovacao}
          setForma={setFormaAprovacao}
          aoConfirmar={async () => {
            await aprovar.mutateAsync({ p_chave: crypto.randomUUID(), p_emprestimo_id: contrato.id, p_forma_liberacao: formaAprovacao });
            avisos.sucesso('Empréstimo aprovado e liberado.');
          }}
          valor={contrato.valor_principal}
        />
      )}
      <ModalRecibo dados={recibo} aoFechar={() => setRecibo(null)} />
    </>
  );
}

function ModalMotivoAprovar({
  aoFechar,
  forma,
  setForma,
  aoConfirmar,
  valor,
}: {
  aoFechar: () => void;
  forma: FormaPagamento;
  setForma: (f: FormaPagamento) => void;
  aoConfirmar: () => Promise<void>;
  valor: number;
}) {
  const avisos = useAvisos();
  const [enviando, setEnviando] = useState(false);
  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      bloqueado={enviando}
      titulo="Aprovar empréstimo"
      largura="sm"
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar} disabled={enviando}>
            Cancelar
          </Botao>
          <Botao
            carregando={enviando}
            onClick={async () => {
              setEnviando(true);
              try {
                await aoConfirmar();
                aoFechar();
              } catch (e) {
                avisos.erro(mensagemDeErro(e));
              } finally {
                setEnviando(false);
              }
            }}
          >
            Aprovar e liberar
          </Botao>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-texto-suave">
          O valor de <Valor centavos={centavos(valor)} /> sai do caixa hoje.
        </p>
        <CampoSelecao rotulo="Forma de liberação" opcoes={FORMAS_PAGAMENTO} value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)} />
      </div>
    </Modal>
  );
}
