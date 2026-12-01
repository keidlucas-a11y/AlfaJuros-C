import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, MessageCircle, Minus, Plus, Send } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoMoeda, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import { CabecalhoPagina, Cartao, Esqueleto, EstadoErro, Valor } from '@/components/ui/Exibicao';
import { useAvisos } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { ROTULO_PERIODICIDADE, type Periodicidade } from '@/lib/cronograma';
import { ehDataISOValida, formatarDataBR, hoje, type DataISO } from '@/lib/datas';
import { centavos, formatarBRL, type Centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { formatarPercentual, parsePercentualBR, percentualParaCampo } from '@/lib/formatacao';
import { calcularContrato, type RegraAtraso } from '@/lib/juros';
import { useConfiguracoes, type Configuracoes } from '@/features/configuracoes/api';
import { primeiroVencimentoPadrao } from '@/features/emprestimos/PaginaNovoEmprestimo';
import { atrasoDaParcela, OPCOES_PARCELAS, simular, textoParcelas, textoProposta } from './simulacao';

const PERIODICIDADES = Object.entries(ROTULO_PERIODICIDADE).map(([valor, rotulo]) => ({ valor, rotulo }));
const VALORES_RAPIDOS = [50000, 100000, 200000, 500000, 1000000];

function regraDaConta(cfg: Configuracoes | null, taxa: number): RegraAtraso {
  return {
    multaTipo: cfg?.multa_tipo_padrao === 'PERCENTUAL' ? 'PERCENTUAL' : 'VALOR',
    multaValor: centavos(Number(cfg?.multa_valor_padrao ?? 1000)),
    multaPercentual: Number(cfg?.multa_percentual_padrao ?? 0),
    jurosAtrasoPercentual: cfg?.juros_atraso_padrao !== null && cfg?.juros_atraso_padrao !== undefined ? Number(cfg.juros_atraso_padrao) : taxa,
  };
}

export function PaginaSimulador() {
  const configuracoes = useConfiguracoes();
  if (configuracoes.isPending) return <Esqueleto className="h-96 w-full" />;
  if (configuracoes.isError) return <EstadoErro mensagem={mensagemDeErro(configuracoes.error)} aoTentarDeNovo={() => configuracoes.refetch()} />;
  return <Simulador cfg={configuracoes.data} />;
}

function Simulador({ cfg }: { cfg: Configuracoes | null }) {
  const avisos = useAvisos();
  const [valor, setValor] = useState<Centavos | null>(centavos(100000));
  const [taxaTexto, setTaxaTexto] = useState(percentualParaCampo(Number(cfg?.taxa_juros_padrao ?? 35)));
  const [parcelasTexto, setParcelasTexto] = useState('1');
  const [periodicidade, setPeriodicidade] = useState<Periodicidade>('MENSAL');
  const [vencimentoEditado, setVencimentoEditado] = useState<string | null>(null);
  const [diasAtraso, setDiasAtraso] = useState('30');

  const taxa = parsePercentualBR(taxaTexto);
  const taxaValida = taxa !== null && taxa <= 1000;
  const parcelas = Number(parcelasTexto);
  const parcelasValidas = Number.isInteger(parcelas) && parcelas >= 1 && parcelas <= 360;
  const primeiroVencimento = vencimentoEditado ?? primeiroVencimentoPadrao(hoje(), periodicidade);
  const vencimentoValido = ehDataISOValida(primeiroVencimento) && primeiroVencimento >= hoje();

  const entrada = useMemo(
    () =>
      valor && taxaValida && parcelasValidas && vencimentoValido
        ? { valor, taxa: taxa!, parcelas, periodicidade, primeiroVencimento: primeiroVencimento as DataISO }
        : null,
    [valor, taxaValida, taxa, parcelasValidas, parcelas, periodicidade, primeiroVencimento, vencimentoValido],
  );
  const simulacao = useMemo(() => (entrada ? simular(entrada) : null), [entrada]);
  const regra = regraDaConta(cfg, taxa ?? 0);
  const dias = Number(diasAtraso);
  const atraso = simulacao && Number.isInteger(dias) && dias > 0 && dias <= 3650 ? atrasoDaParcela(simulacao, regra, dias) : null;
  const texto = simulacao && entrada ? textoProposta(simulacao, entrada, cfg?.empresa_nome ?? '', regra) : '';

  const ajustarParcelas = (delta: number) => setParcelasTexto(String(Math.min(360, Math.max(1, (parcelasValidas ? parcelas : 1) + delta))));

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      avisos.sucesso('Proposta copiada.');
    } catch {
      avisos.erro('Não foi possível copiar. Selecione o texto e copie manualmente.');
    }
  };

  const linkEmprestimo =
    entrada && `/emprestimos/novo?${new URLSearchParams({ valor: String(entrada.valor), taxa: percentualParaCampo(entrada.taxa), parcelas: String(entrada.parcelas), periodicidade })}`;

  return (
    <>
      <CabecalhoPagina titulo="Simulador" descricao="Mostre ao cliente quanto fica, com a mesma conta dos contratos (taxa fechada)." />
      <div className="grid gap-5 lg:grid-cols-[1fr_400px] lg:items-start">
        <div className="flex flex-col gap-5">
          <Cartao className="flex flex-col gap-4">
            <CampoMoeda rotulo="Valor emprestado" obrigatorio valor={valor} aoMudar={setValor} erro={valor !== null && valor <= 0 ? 'Informe um valor.' : undefined} />
            <div className="flex flex-wrap gap-2" role="group" aria-label="Valores rápidos">
              {VALORES_RAPIDOS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setValor(centavos(v))}
                  aria-pressed={valor === v}
                  className={cn(
                    'rounded-full border px-3 py-1 text-sm font-medium transition-colors',
                    valor === v ? 'border-marca bg-marca-suave text-marca-forte' : 'border-borda text-texto-suave hover:text-texto',
                  )}
                >
                  {formatarBRL(centavos(v)).replace(',00', '')}
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoTexto
                rotulo="Taxa de juros (%)"
                inputMode="decimal"
                value={taxaTexto}
                onChange={(e) => setTaxaTexto(e.target.value)}
                ajuda="Taxa fechada sobre o valor emprestado."
                erro={taxaValida ? undefined : 'Use um número de 0 a 1000 (ex.: 35 ou 2,5).'}
              />
              <div className="flex items-end gap-2">
                <Botao variante="secundario" aria-label="Uma parcela a menos" icone={<Minus className="size-4" />} onClick={() => ajustarParcelas(-1)} />
                <CampoTexto
                  rotulo="Parcelas"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={360}
                  value={parcelasTexto}
                  onChange={(e) => setParcelasTexto(e.target.value)}
                  erro={parcelasValidas ? undefined : 'De 1 a 360.'}
                  className="flex-1"
                />
                <Botao variante="secundario" aria-label="Uma parcela a mais" icone={<Plus className="size-4" />} onClick={() => ajustarParcelas(1)} />
              </div>
              <CampoSelecao rotulo="Periodicidade" opcoes={PERIODICIDADES} value={periodicidade} onChange={(e) => setPeriodicidade(e.target.value as Periodicidade)} />
              <CampoTexto
                rotulo="Primeiro vencimento"
                type="date"
                min={hoje()}
                value={primeiroVencimento}
                onChange={(e) => setVencimentoEditado(e.target.value)}
                erro={vencimentoValido ? undefined : 'Data inválida ou no passado.'}
              />
            </div>
          </Cartao>

          {valor && valor > 0 && taxaValida && (
            <Cartao className="flex flex-col gap-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-texto-suave">Opções de parcelamento</h2>
              <p className="text-xs text-texto-suave">O total é o mesmo em qualquer número de parcelas: {formatarBRL(calcularContrato(valor, taxa!, 1).total)}.</p>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Opções de parcelamento">
                {OPCOES_PARCELAS.map((n) => {
                  const c = calcularContrato(valor, taxa!, n);
                  const ativo = parcelas === n;
                  return (
                    <li key={n}>
                      <button
                        type="button"
                        onClick={() => setParcelasTexto(String(n))}
                        aria-pressed={ativo}
                        className={cn(
                          'w-full rounded-xl border px-3 py-2 text-left text-sm transition-colors',
                          ativo ? 'border-marca bg-marca-suave text-marca-forte' : 'border-borda hover:bg-superficie-2',
                        )}
                      >
                        <span className="font-semibold">{n}×</span> <span className="valor">{formatarBRL(c.parcelas[0]!.valor)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Cartao>
          )}

          {simulacao && (
            <Cartao className="flex flex-col gap-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-texto-suave">Se atrasar</h2>
              <div className="grid items-end gap-4 sm:grid-cols-2">
                <CampoTexto
                  rotulo="Dias de atraso"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={diasAtraso}
                  onChange={(e) => setDiasAtraso(e.target.value)}
                  erro={atraso ? undefined : 'De 1 a 3650 dias.'}
                />
                {atraso && (
                  <dl className="text-sm" aria-label="Atraso simulado">
                    <div className="flex justify-between py-0.5">
                      <dt className="text-texto-suave">Multa</dt>
                      <dd>
                        <Valor centavos={atraso.multa} />
                      </dd>
                    </div>
                    <div className="flex justify-between py-0.5">
                      <dt className="text-texto-suave">Juros de atraso ({atraso.meses === 1 ? '1 mês' : `${atraso.meses} meses`})</dt>
                      <dd>
                        <Valor centavos={atraso.juros} />
                      </dd>
                    </div>
                    <div className="flex justify-between border-t border-borda pt-1 font-semibold">
                      <dt>1ª parcela fica</dt>
                      <dd>
                        <Valor centavos={atraso.totalDevido} />
                      </dd>
                    </div>
                  </dl>
                )}
              </div>
              <p className="text-xs text-texto-suave">Usa a multa e os juros de atraso padrão das suas configurações.</p>
            </Cartao>
          )}
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6">
          <Cartao className="flex flex-col gap-4">
            <h2 className="font-bold">Resultado</h2>
            {!simulacao ? (
              <p className="text-sm text-texto-suave">Preencha valor, taxa e parcelas para ver a simulação.</p>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-y-2 text-sm">
                  <dt className="text-texto-suave">Valor emprestado</dt>
                  <dd className="text-right">
                    <Valor centavos={simulacao.contrato.principal} />
                  </dd>
                  <dt className="text-texto-suave">Juros ({formatarPercentual(taxa!)})</dt>
                  <dd className="text-right">
                    <Valor centavos={simulacao.contrato.juros} />
                  </dd>
                  <dt className="font-semibold">Total a receber</dt>
                  <dd className="text-right text-lg">
                    <Valor centavos={simulacao.contrato.total} forte />
                  </dd>
                </dl>
                <p className="rounded-xl bg-marca-suave px-3 py-2 text-center text-sm font-semibold text-marca-forte">{textoParcelas(simulacao.contrato)}</p>
                <ol className="flex max-h-60 flex-col divide-y divide-borda overflow-y-auto text-sm" aria-label="Vencimentos">
                  {simulacao.contrato.parcelas.slice(0, 12).map((p, i) => (
                    <li key={p.numero} className="flex justify-between py-1.5">
                      <span>
                        <span className="text-texto-suave">{p.numero}ª</span> {formatarDataBR(simulacao.vencimentos[i]!)}
                      </span>
                      <Valor centavos={p.valor} />
                    </li>
                  ))}
                  {simulacao.contrato.parcelas.length > 12 && (
                    <li className="py-1.5 text-texto-suave">… até {formatarDataBR(simulacao.vencimentos[simulacao.vencimentos.length - 1]!)}</li>
                  )}
                </ol>
              </>
            )}
          </Cartao>
          {simulacao && (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-2">
                <Botao variante="secundario" icone={<Copy className="size-4" />} onClick={copiar}>
                  Copiar proposta
                </Botao>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(texto)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-borda bg-superficie px-4 text-sm font-semibold hover:bg-superficie-2"
                >
                  <MessageCircle className="size-4" aria-hidden /> WhatsApp
                </a>
              </div>
              {linkEmprestimo && (
                <Link
                  to={linkEmprestimo}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-marca px-4 text-sm font-semibold text-sobre-marca shadow-sm hover:bg-marca-forte"
                >
                  <Send className="size-4" aria-hidden /> Criar empréstimo com estes valores
                </Link>
              )}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
