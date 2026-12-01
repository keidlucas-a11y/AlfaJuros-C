import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Handshake } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoArea, CampoMoeda, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import { CabecalhoPagina, Cartao, Esqueleto, EstadoErro, Valor } from '@/components/ui/Exibicao';
import { useAvisos, useConfirmar } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { gerarVencimentos, ROTULO_PERIODICIDADE, type Periodicidade } from '@/lib/cronograma';
import { ehDataISOValida, formatarDataBR, hoje, type DataISO } from '@/lib/datas';
import { centavos, formatarBRL, type Centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { formatarPercentual } from '@/lib/formatacao';
import { calcularAcordo, type AcordoCalculado } from '@/lib/juros';
import { SeletorCliente } from '@/features/clientes/SeletorCliente';
import { useResumosDoCliente } from '@/features/emprestimos/api';
import { primeiroVencimentoPadrao } from '@/features/emprestimos/PaginaNovoEmprestimo';
import { FORMAS_PAGAMENTO, type FormaPagamento } from '@/features/emprestimos/rotulos';
import { dividaNaData, useContratosParaAcordo, useCriarAcordo, type DividaContrato } from './api';

const PERIODICIDADES = Object.entries(ROTULO_PERIODICIDADE).map(([valor, rotulo]) => ({ valor, rotulo }));

export function PaginaNovoAcordo() {
  const [parametros] = useSearchParams();
  const [clienteId, setClienteId] = useState<string | null>(parametros.get('cliente'));
  return (
    <>
      <Link to="/acordos" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-texto-suave hover:text-texto">
        <ArrowLeft className="size-4" aria-hidden /> Acordos
      </Link>
      <CabecalhoPagina titulo="Novo acordo" descricao="Os contratos escolhidos são encerrados como renegociados e viram um contrato novo." />
      <Cartao className="mb-5">
        <SeletorCliente obrigatorio valor={clienteId} aoMudar={(c) => setClienteId(c?.id ?? null)} />
      </Cartao>
      {clienteId && <FormularioAcordo key={clienteId} clienteId={clienteId} contratoInicial={parametros.get('contrato')} />}
    </>
  );
}

function FormularioAcordo({ clienteId, contratoInicial }: { clienteId: string; contratoInicial: string | null }) {
  const navegar = useNavigate();
  const avisos = useAvisos();
  const confirmar = useConfirmar();
  const criar = useCriarAcordo();
  const resumos = useResumosDoCliente(clienteId);
  const ativos = useMemo(() => (resumos.data ?? []).filter((r) => r.status === 'ATIVO').sort((a, b) => a.numero - b.numero), [resumos.data]);

  // Enquanto o usuário não mexe: o contrato de onde ele veio ou, se não veio de nenhum, todos os ativos.
  const [selecionados, setSelecionados] = useState<string[] | null>(null);
  const ids = useMemo(
    () => selecionados ?? (contratoInicial && ativos.some((a) => a.id === contratoInicial) ? [contratoInicial] : ativos.map((a) => a.id)),
    [selecionados, contratoInicial, ativos],
  );

  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [data, setData] = useState<string>(hoje());
  const [valorEditado, setValorEditado] = useState<Centavos | null>(null);
  const [entrada, setEntrada] = useState<Centavos | null>(null);
  const [formaEntrada, setFormaEntrada] = useState<FormaPagamento>('PIX');
  const [quantidade, setQuantidade] = useState('1');
  const [periodicidade, setPeriodicidade] = useState<Periodicidade>('MENSAL');
  const [vencimentoEditado, setVencimentoEditado] = useState<string | null>(null);
  const [observacoes, setObservacoes] = useState('');

  const dataValida = ehDataISOValida(data) && data <= hoje();
  const detalhes = useContratosParaAcordo(ids);
  const dividas = useMemo<DividaContrato[]>(() => {
    if (!detalhes.data || !dataValida) return [];
    const escolhidos = detalhes.data.contratos.filter((c) => ids.includes(c.id));
    return dividaNaData(escolhidos, detalhes.data.parcelas, data as DataISO);
  }, [detalhes.data, dataValida, data, ids]);
  const divida = centavos(dividas.reduce((s, d) => s + d.total, 0));
  const capital = centavos(dividas.reduce((s, d) => s + d.capital, 0));
  const carregandoDivida = ids.length > 0 && (detalhes.isPending || detalhes.isFetching) && dividas.length === 0;

  const valorTotal = valorEditado ?? divida;
  const valorEntrada = entrada ?? centavos(0);
  const qtd = Number(quantidade);
  const qtdValida = Number.isInteger(qtd) && qtd >= 1 && qtd <= 360;
  const primeiroVencimento = vencimentoEditado ?? (dataValida ? primeiroVencimentoPadrao(data as DataISO, periodicidade) : '');
  const vencimentoValido = ehDataISOValida(primeiroVencimento) && dataValida && primeiroVencimento >= data;

  const erroEntrada = valorEntrada >= valorTotal && valorTotal > 0 ? 'A entrada precisa ser menor que o valor do acordo.' : undefined;
  const simulacao = useMemo<{ acordo: AcordoCalculado; vencimentos: DataISO[] } | null>(() => {
    if (ids.length === 0 || valorTotal <= 0 || erroEntrada || !qtdValida || !vencimentoValido || dividas.length === 0) return null;
    try {
      return {
        acordo: calcularAcordo(capital, valorTotal, valorEntrada, qtd),
        vencimentos: gerarVencimentos(primeiroVencimento as DataISO, qtd, periodicidade),
      };
    } catch {
      return null;
    }
  }, [ids.length, valorTotal, erroEntrada, qtdValida, vencimentoValido, dividas.length, capital, valorEntrada, qtd, primeiroVencimento, periodicidade]);

  const alternar = (id: string) => setSelecionados(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

  const enviar = async () => {
    if (!simulacao) return;
    const diferenca = valorTotal - divida;
    const ok = await confirmar({
      titulo: 'Fechar o acordo?',
      mensagem: (
        <>
          {ids.length === 1 ? (
            <>
              O contrato escolhido será encerrado como <strong>renegociado</strong> e substituído
            </>
          ) : (
            <>
              Os {ids.length} contratos escolhidos serão encerrados como <strong>renegociados</strong> e substituídos
            </>
          )}{' '}
          por um acordo de <strong>{formatarBRL(valorTotal)}</strong>
          {valorEntrada > 0 && (
            <>
              {' '}
              (entrada de <strong>{formatarBRL(valorEntrada)}</strong> lançada no caixa)
            </>
          )}
          {' '}em {qtd === 1 ? '1 parcela' : `${qtd} parcelas`}.
          {diferenca < 0 && <> Desconto de {formatarBRL(centavos(-diferenca))} sobre a dívida.</>}
        </>
      ),
      confirmar: 'Fechar acordo',
    });
    if (!ok) return;
    try {
      const r = await criar.mutateAsync({
        p_chave: chave,
        p_emprestimo_ids: ids,
        p_valor_total: valorTotal,
        p_entrada: valorEntrada,
        p_quantidade_parcelas: qtd,
        p_periodicidade: periodicidade,
        p_primeiro_vencimento: primeiroVencimento,
        p_forma_entrada: formaEntrada,
        p_data: data,
        ...(observacoes.trim() ? { p_observacoes: observacoes.trim() } : {}),
      });
      setChave(crypto.randomUUID());
      avisos.sucesso(`Acordo nº ${r.numero} criado.`);
      navegar(`/emprestimos/${r.emprestimo_id}`, { replace: true });
    } catch (erro) {
      avisos.erro(mensagemDeErro(erro));
    }
  };

  if (resumos.isPending) return <Esqueleto className="h-64 w-full" />;
  if (resumos.isError) return <EstadoErro mensagem={mensagemDeErro(resumos.error)} aoTentarDeNovo={() => resumos.refetch()} />;
  if (ativos.length === 0) {
    return (
      <Cartao>
        <p className="font-semibold">Este cliente não tem contratos ativos</p>
        <p className="mt-1 text-sm text-texto-suave">Só dá para fazer acordo de contratos ativos (não quitados, renegociados ou baixados).</p>
      </Cartao>
    );
  }

  const porId = new Map(dividas.map((d) => [d.id, d]));

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px] lg:items-start">
      <div className="flex flex-col gap-5">
        <Cartao className="flex flex-col gap-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-texto-suave">Contratos que entram no acordo</h2>
          <ul className="flex flex-col divide-y divide-borda" aria-label="Contratos ativos">
            {ativos.map((r) => {
              const marcado = ids.includes(r.id);
              const d = porId.get(r.id);
              return (
                <li key={r.id}>
                  <label className="flex cursor-pointer items-center gap-3 py-2.5">
                    <input type="checkbox" className="size-4 accent-[var(--marca)]" checked={marcado} onChange={() => alternar(r.id)} />
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">
                        {r.tipo === 'ACORDO' ? 'Acordo' : 'Contrato'} nº {r.numero}
                      </span>
                      <span className="block text-xs text-texto-suave">
                        {r.parcelas_abertas === 1 ? '1 parcela aberta' : `${r.parcelas_abertas} parcelas abertas`}
                        {r.parcelas_atrasadas > 0 && <span className="text-perigo"> · {r.dias_atraso} dias de atraso</span>}
                      </span>
                    </span>
                    <span className="text-right text-sm">
                      <Valor centavos={centavos(d?.total ?? r.total_devido)} forte={marcado} />
                      {d && d.encargos > 0 && (
                        <span className="block text-xs text-texto-suave">
                          inclui <Valor centavos={d.encargos} /> de atraso
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {ids.length === 0 && (
            <p role="alert" className="rounded-xl bg-alerta-suave px-3 py-2 text-sm text-alerta">
              Marque ao menos um contrato.
            </p>
          )}
        </Cartao>

        <Cartao className="flex flex-col gap-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-texto-suave">Condições do acordo</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoTexto
              rotulo="Data do acordo"
              type="date"
              max={hoje()}
              value={data}
              onChange={(e) => setData(e.target.value)}
              erro={dataValida ? undefined : 'Data inválida ou no futuro.'}
            />
            <CampoMoeda
              rotulo="Valor do acordo"
              obrigatorio
              valor={valorTotal > 0 ? valorTotal : null}
              aoMudar={(v) => setValorEditado(v ?? centavos(0))}
              ajuda={
                valorEditado === null ? (
                  'Igual à dívida atualizada. Mude para dar desconto ou acrescentar.'
                ) : (
                  <button type="button" className="font-semibold text-marca hover:underline" onClick={() => setValorEditado(null)}>
                    Voltar para a dívida atualizada ({formatarBRL(divida)})
                  </button>
                )
              }
              erro={valorEditado !== null && valorEditado <= 0 ? 'Informe o valor do acordo.' : undefined}
            />
            <CampoMoeda rotulo="Entrada (opcional)" valor={entrada} aoMudar={setEntrada} erro={erroEntrada} ajuda="Entra no caixa na data do acordo." />
            <CampoSelecao
              rotulo="Forma da entrada"
              opcoes={FORMAS_PAGAMENTO}
              value={formaEntrada}
              onChange={(e) => setFormaEntrada(e.target.value as FormaPagamento)}
              disabled={valorEntrada <= 0}
            />
            <CampoTexto
              rotulo="Quantidade de parcelas"
              obrigatorio
              type="number"
              inputMode="numeric"
              min={1}
              max={360}
              value={quantidade}
              onChange={(e) => setQuantidade(e.target.value)}
              erro={qtdValida ? undefined : 'Use de 1 a 360 parcelas.'}
            />
            <CampoSelecao rotulo="Periodicidade" opcoes={PERIODICIDADES} value={periodicidade} onChange={(e) => setPeriodicidade(e.target.value as Periodicidade)} />
            <CampoTexto
              rotulo="Primeiro vencimento"
              type="date"
              min={dataValida ? data : undefined}
              value={primeiroVencimento}
              onChange={(e) => setVencimentoEditado(e.target.value)}
              erro={vencimentoValido || !dataValida ? undefined : 'Não pode ser antes da data do acordo.'}
            />
          </div>
          <CampoArea rotulo="Observações" value={observacoes} maxLength={2000} onChange={(e) => setObservacoes(e.target.value)} />
          <p className="text-xs text-texto-suave">Multa e juros de atraso do acordo seguem o padrão das suas configurações.</p>
        </Cartao>
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-6">
        <ResumoAcordo
          carregando={carregandoDivida}
          erro={detalhes.isError ? mensagemDeErro(detalhes.error) : null}
          divida={divida}
          dividas={dividas}
          capital={capital}
          valorTotal={valorTotal}
          entrada={valorEntrada}
          simulacao={simulacao}
        />
        <Botao tamanho="lg" larguraTotal icone={<Handshake className="size-4" />} onClick={enviar} carregando={criar.isPending} disabled={!simulacao}>
          Fechar acordo
        </Botao>
      </aside>
    </div>
  );
}

function Linha({ rotulo, valor, className }: { rotulo: string; valor: Centavos; className?: string }) {
  return (
    <div className={cn('flex justify-between py-1', className)}>
      <dt className="text-texto-suave">{rotulo}</dt>
      <dd>
        <Valor centavos={valor} />
      </dd>
    </div>
  );
}

function ResumoAcordo({
  carregando,
  erro,
  divida,
  dividas,
  capital,
  valorTotal,
  entrada,
  simulacao,
}: {
  carregando: boolean;
  erro: string | null;
  divida: Centavos;
  dividas: DividaContrato[];
  capital: Centavos;
  valorTotal: Centavos;
  entrada: Centavos;
  simulacao: { acordo: AcordoCalculado; vencimentos: DataISO[] } | null;
}) {
  const saldo = centavos(dividas.reduce((s, d) => s + d.saldo, 0));
  const encargos = centavos(dividas.reduce((s, d) => s + d.encargos, 0));
  const diferenca = valorTotal - divida;
  const MOSTRAR = 12;
  return (
    <Cartao className="flex flex-col gap-4">
      <h2 className="font-bold">Resumo do acordo</h2>
      {erro ? (
        <p role="alert" className="text-sm text-perigo">
          {erro}
        </p>
      ) : carregando ? (
        <Esqueleto className="h-24 w-full" />
      ) : (
        <dl className="text-sm">
          <Linha rotulo="Saldo das parcelas" valor={saldo} />
          {encargos > 0 && <Linha rotulo="Multa e juros de atraso" valor={encargos} />}
          <div className="flex justify-between border-t border-borda pt-2 font-semibold">
            <dt>Dívida atualizada</dt>
            <dd>
              <Valor centavos={divida} />
            </dd>
          </div>
          {diferenca !== 0 && valorTotal > 0 && (
            <div className={cn('flex justify-between py-1', diferenca < 0 ? 'text-sucesso' : 'text-alerta')}>
              <dt>{diferenca < 0 ? 'Desconto' : 'Acréscimo'}</dt>
              <dd>
                {diferenca < 0 ? '− ' : '+ '}
                <Valor centavos={centavos(Math.abs(diferenca))} />
              </dd>
            </div>
          )}
          <div className="mt-1 flex justify-between border-t border-borda pt-2 text-base font-bold">
            <dt>Valor do acordo</dt>
            <dd>
              <Valor centavos={valorTotal} />
            </dd>
          </div>
          {entrada > 0 && <Linha rotulo="Entrada" valor={entrada} />}
        </dl>
      )}

      {simulacao && (
        <>
          <p className="rounded-xl bg-marca-suave px-3 py-2 text-center text-sm text-marca-forte">
            <TextoParcelas acordo={simulacao.acordo} />
          </p>
          <p className="text-xs text-texto-suave">
            Capital ainda na rua: {formatarBRL(capital)}. No acordo, {formatarBRL(simulacao.acordo.principal)} conta como principal e{' '}
            {formatarBRL(simulacao.acordo.juros)} como juros ({formatarPercentual(simulacao.acordo.taxa)}).
          </p>
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-texto-suave">Vencimentos</h3>
            <ol className="flex max-h-72 flex-col divide-y divide-borda overflow-y-auto text-sm">
              {simulacao.acordo.parcelas.slice(0, MOSTRAR).map((p, i) => (
                <li key={p.numero} className="flex justify-between py-1.5">
                  <span>
                    <span className="text-texto-suave">{p.numero}ª</span> {formatarDataBR(simulacao.vencimentos[i]!)}
                  </span>
                  <Valor centavos={p.valor} />
                </li>
              ))}
              {simulacao.acordo.parcelas.length > MOSTRAR && (
                <li className="py-1.5 text-texto-suave">
                  … até {formatarDataBR(simulacao.vencimentos[simulacao.vencimentos.length - 1]!)} ({simulacao.acordo.parcelas.length} parcelas)
                </li>
              )}
            </ol>
          </div>
        </>
      )}
    </Cartao>
  );
}

function TextoParcelas({ acordo }: { acordo: AcordoCalculado }) {
  const primeira = acordo.parcelas[0]!;
  const ultima = acordo.parcelas[acordo.parcelas.length - 1]!;
  if (acordo.parcelas.length === 1) {
    return (
      <>
        1 parcela de <strong className="valor">{formatarBRL(primeira.valor)}</strong>
      </>
    );
  }
  if (primeira.valor === ultima.valor) {
    return (
      <>
        {acordo.parcelas.length} parcelas de <strong className="valor">{formatarBRL(primeira.valor)}</strong>
      </>
    );
  }
  return (
    <>
      {acordo.parcelas.length - 1} × <strong className="valor">{formatarBRL(primeira.valor)}</strong> + 1 × <strong className="valor">{formatarBRL(ultima.valor)}</strong>
    </>
  );
}

