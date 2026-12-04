import { useState, type ReactNode } from 'react';
import { CalendarClock, CircleDollarSign, Coins } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoArea, CampoMoeda, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import { Valor } from '@/components/ui/Exibicao';
import { useAvisos } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/cn';
import { ehDataISOValida, formatarDataBR, hoje, paraDataISO, type DataISO } from '@/lib/datas';
import { centavos, formatarBRL, type Centavos } from '@/lib/dinheiro';
import { codigoDoErro, mensagemDeErro } from '@/lib/erros';
import { formatarPercentual } from '@/lib/formatacao';
import { calcularEncargos, calcularPagamento, ErroPagamento, valorDoModo, type ModoPagamento, type ResultadoPagamento } from '@/lib/juros';
import { useRegistrarPagamento, type Emprestimo, type ResultadoPagamentoBanco } from './api';
import { AvisoLucroZero } from './AvisoLucroZero';
import { parcelaParaCalculo, regraDoContrato } from './conversao';
import { FORMAS_PAGAMENTO, type FormaPagamento, type ParcelaSituacao } from './rotulos';

const MODOS: { modo: ModoPagamento; titulo: string; descricao: string; icone: typeof Coins }[] = [
  { modo: 'TOTAL', titulo: 'Pagar tudo', descricao: 'Quita a parcela', icone: CircleDollarSign },
  { modo: 'JUROS', titulo: 'Só os juros', descricao: 'Rola +1 mês', icone: CalendarClock },
  { modo: 'PARCIAL', titulo: 'Valor parcial', descricao: 'Abate o que pagar', icone: Coins },
];

function Linha({ rotulo, valor, destaque, negativo }: { rotulo: string; valor: Centavos; destaque?: boolean; negativo?: boolean }) {
  if (!destaque && valor === 0) return null;
  return (
    <div className={cn('flex justify-between gap-3 py-1', destaque && 'border-t border-borda pt-2 text-base font-bold')}>
      <dt className={cn(!destaque && 'text-texto-suave')}>{rotulo}</dt>
      <dd className={cn(negativo && 'text-sucesso')}>
        {negativo && '− '}
        <Valor centavos={valor} />
      </dd>
    </div>
  );
}

/** "Como chegamos neste valor": saldo, multa (dias × regra) e juros de atraso mês a mês. */
function MemoriaDeCalculo({ saldo, encargos: e, regra }: { saldo: Centavos; encargos: ResultadoPagamento['encargos']; regra: ReturnType<typeof regraDoContrato> }) {
  const multaDia = e.dias > 0 ? centavos(Math.round(e.multaBruta / e.dias)) : centavos(0);
  const abatido = centavos(e.multaBruta + e.jurosBrutos - e.multa - e.juros);
  const passo = (n: number, rotulo: ReactNode, valor: Centavos, detalhe?: ReactNode) => (
    <li className="grid grid-cols-[auto_1fr_auto] items-baseline gap-x-2.5">
      <span className="flex size-5 items-center justify-center rounded-full bg-superficie text-[10px] font-black text-texto-suave">{n}</span>
      <span>
        {rotulo}
        {detalhe && <span className="block text-texto-suave">{detalhe}</span>}
      </span>
      <span className="valor font-semibold">
        {valor < 0 && '− '}
        <Valor centavos={centavos(Math.abs(valor))} />
      </span>
    </li>
  );
  return (
    <details className="rounded-xl border border-borda bg-superficie-2 px-3 py-2 text-xs">
      <summary className="cursor-pointer select-none font-bold text-marca">Ver memória de cálculo</summary>
      <ol className="mt-2 flex flex-col gap-2">
        {passo(1, 'Saldo da parcela', saldo)}
        {passo(
          2,
          'Multa',
          e.multaBruta,
          <>
            {e.dias} {e.dias === 1 ? 'dia' : 'dias'} × {formatarBRL(multaDia)}
            {regra.multaTipo === 'PERCENTUAL' && ` (${formatarPercentual(regra.multaPercentual)} do saldo)`}
          </>,
        )}
        {passo(
          3,
          'Juros de atraso',
          e.jurosBrutos,
          e.meses > 0
            ? `${e.meses} ${e.meses === 1 ? 'período' : 'períodos'} de 30 dias × ${formatarPercentual(regra.jurosAtrasoPercentual)} sobre saldo + multa (acumulando)`
            : 'Ainda não completou 30 dias de atraso',
        )}
        {abatido > 0 && passo(4, 'Encargos já pagos antes', centavos(-abatido))}
      </ol>
      <p className="mt-2 flex justify-between border-t border-borda pt-2 font-bold">
        <span>Total atualizado</span>
        <Valor centavos={centavos(saldo + e.multa + e.juros)} />
      </p>
    </details>
  );
}

export function ModalPagamento({
  aberto,
  aoFechar,
  contrato,
  parcela,
  ultimoPagamento,
  aoConcluir,
  isentarMultaInicial = false,
}: {
  aberto: boolean;
  aoFechar: () => void;
  contrato: Emprestimo;
  parcela: ParcelaSituacao | null;
  /** Data do último pagamento válido desta parcela (o novo não pode ser antes). */
  ultimoPagamento: string | null;
  aoConcluir: (r: ResultadoPagamentoBanco) => void;
  /** Abre já com a multa isenta (botão "Isentar multa" do painel). */
  isentarMultaInicial?: boolean;
}) {
  const [ocupado, setOcupado] = useState(false);
  return (
    <Modal
      aberto={aberto && parcela !== null}
      aoFechar={aoFechar}
      bloqueado={ocupado}
      titulo={parcela ? `Receber parcela ${parcela.numero}/${contrato.quantidade_parcelas}` : 'Receber'}
      descricao={parcela ? `Vencimento ${formatarDataBR(paraDataISO(parcela.vencimento)!)}` : undefined}
      largura="lg"
    >
      {parcela && (
        <Conteudo
          contrato={contrato}
          parcela={parcela}
          ultimoPagamento={ultimoPagamento}
          aoFechar={aoFechar}
          aoConcluir={aoConcluir}
          setOcupado={setOcupado}
          isentarMultaInicial={isentarMultaInicial}
        />
      )}
    </Modal>
  );
}

function Conteudo({
  contrato,
  parcela,
  ultimoPagamento,
  aoFechar,
  aoConcluir,
  setOcupado,
  isentarMultaInicial,
}: {
  contrato: Emprestimo;
  parcela: ParcelaSituacao;
  ultimoPagamento: string | null;
  aoFechar: () => void;
  aoConcluir: (r: ResultadoPagamentoBanco) => void;
  setOcupado: (v: boolean) => void;
  isentarMultaInicial: boolean;
}) {
  const avisos = useAvisos();
  const registrar = useRegistrarPagamento();
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [modo, setModo] = useState<ModoPagamento>('TOTAL');
  const [data, setData] = useState<string>(hoje());
  const [forma, setForma] = useState<FormaPagamento>('PIX');
  const [isentarMulta, setIsentarMulta] = useState(isentarMultaInicial);
  const [isentarJuros, setIsentarJuros] = useState(false);
  const [valorParcial, setValorParcial] = useState<Centavos | null>(null);
  const [observacao, setObservacao] = useState('');
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);

  const regra = regraDoContrato(contrato);
  const base = parcelaParaCalculo(parcela);
  const minimo = [paraDataISO(contrato.data_emprestimo), paraDataISO(ultimoPagamento)].filter(Boolean).sort().at(-1) ?? undefined;
  const dataValida = ehDataISOValida(data) && data <= hoje() && (!minimo || data >= minimo);

  // Cálculo barato: refeito a cada mudança, com as MESMAS regras do banco.
  const calculo = ((): { resultado: ResultadoPagamento | null; erro: string | null; maximo: Centavos } => {
    if (!dataValida) return { resultado: null, erro: null, maximo: centavos(0) };
    const encargos = calcularEncargos(base, regra, data as DataISO);
    const maximo = valorDoModo(base, encargos, { modo: 'PARCIAL', isentarMulta, isentarJuros });
    try {
      const resultado = calcularPagamento(base, regra, data as DataISO, {
        modo,
        valor: modo === 'PARCIAL' ? (valorParcial ?? undefined) : undefined,
        isentarMulta,
        isentarJuros,
      });
      return { resultado, erro: null, maximo };
    } catch (erro) {
      return { resultado: null, erro: erro instanceof ErroPagamento ? erro.message : mensagemDeErro(erro), maximo };
    }
  })();

  const r = calculo.resultado;
  const temEncargos = (r?.encargos.total ?? 0) > 0;

  const confirmar = async () => {
    if (!r) return;
    setErroEnvio(null);
    setOcupado(true);
    try {
      const resposta = await registrar.mutateAsync({
        p_chave: chave,
        p_parcela_id: parcela.id,
        p_modo: modo,
        p_forma: forma,
        p_valor: r.valor,
        p_data: data,
        p_isentar_multa: isentarMulta,
        p_isentar_juros: isentarJuros,
        ...(observacao.trim() ? { p_observacao: observacao.trim() } : {}),
      });
      setChave(crypto.randomUUID());
      avisos.sucesso(
        modo === 'JUROS'
          ? `Juros recebidos. Novo vencimento: ${formatarDataBR(paraDataISO(resposta.vencimento)!)}.`
          : resposta.contrato_quitado
            ? 'Pagamento registrado. Contrato quitado!'
            : 'Pagamento registrado.',
      );
      aoConcluir(resposta);
    } catch (erro) {
      // O valor mudou desde que a tela abriu (outro pagamento, virada do dia): a tela recalcula.
      setErroEnvio(codigoDoErro(erro) === 'VALOR_DIVERGENTE' ? `${mensagemDeErro(erro)} Os valores foram atualizados.` : mensagemDeErro(erro));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <AvisoLucroZero contrato={contrato} />

      <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-superficie-2 p-4 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-texto-suave">Saldo da parcela</dt>
          <dd className="font-semibold">
            <Valor centavos={base.saldo} />
          </dd>
        </div>
        <div>
          <dt className="text-texto-suave">Dias de atraso</dt>
          <dd className={cn('font-semibold', (r?.encargos.dias ?? 0) > 0 && 'text-perigo')}>{r?.encargos.dias ?? parcela.dias_atraso}</dd>
        </div>
        <div>
          <dt className="text-texto-suave">Multa</dt>
          <dd className="font-semibold">
            <Valor centavos={r?.encargos.multa ?? centavos(parcela.multa)} />
          </dd>
        </div>
        <div>
          <dt className="text-texto-suave">Juros de atraso</dt>
          <dd className="font-semibold">
            <Valor centavos={r?.encargos.juros ?? centavos(parcela.juros_atraso)} />
          </dd>
        </div>
      </dl>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Como o cliente vai pagar?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {MODOS.map((m) => (
            <label
              key={m.modo}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition-colors',
                modo === m.modo ? 'border-marca bg-marca-suave' : 'border-borda hover:bg-superficie-2',
              )}
            >
              <input type="radio" name="modo" className="sr-only" checked={modo === m.modo} onChange={() => setModo(m.modo)} />
              <m.icone className={cn('size-5 shrink-0', modo === m.modo ? 'text-marca-forte' : 'text-texto-suave')} aria-hidden />
              <span>
                <span className="block text-sm font-semibold">{m.titulo}</span>
                <span className="block text-xs text-texto-suave">{m.descricao}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        {modo === 'PARCIAL' && (
          <CampoMoeda
            rotulo="Valor recebido"
            obrigatorio
            valor={valorParcial}
            aoMudar={setValorParcial}
            ajuda={`Máximo: ${formatarBRL(calculo.maximo)}`}
            erro={valorParcial !== null && calculo.erro ? calculo.erro : undefined}
            className="sm:col-span-2"
          />
        )}
        <CampoTexto
          rotulo="Data do pagamento"
          type="date"
          value={data}
          max={hoje()}
          min={minimo}
          onChange={(e) => setData(e.target.value)}
          erro={!dataValida ? (minimo && data < minimo ? `Não pode ser antes de ${formatarDataBR(minimo as DataISO)}.` : 'Data inválida ou no futuro.') : undefined}
        />
        <CampoSelecao rotulo="Forma de pagamento" opcoes={FORMAS_PAGAMENTO} value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)} />
      </div>

      {temEncargos && (
        <div className="flex flex-col gap-2 rounded-2xl border border-borda p-3 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" className="size-4 accent-[var(--marca)]" checked={isentarMulta} onChange={(e) => setIsentarMulta(e.target.checked)} />
            Isentar a multa ({formatarBRL(r?.encargos.multa ?? centavos(0))})
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" className="size-4 accent-[var(--marca)]" checked={isentarJuros} onChange={(e) => setIsentarJuros(e.target.checked)} />
            Isentar os juros de atraso ({formatarBRL(r?.encargos.juros ?? centavos(0))})
          </label>
          <p className="text-xs text-texto-suave">
            Multa: {regra.multaTipo === 'VALOR' ? `${formatarBRL(regra.multaValor)} por dia` : `${formatarPercentual(regra.multaPercentual)} do saldo por dia`}.
            Juros de atraso: {formatarPercentual(regra.jurosAtrasoPercentual)} a cada 30 dias sobre o total acumulado.
          </p>
          {r && <MemoriaDeCalculo saldo={base.saldo} encargos={r.encargos} regra={regra} />}
        </div>
      )}

      <CampoArea rotulo="Observação (opcional)" rows={2} value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={500} />

      {r && (
        <div className="rounded-2xl border border-marca/40 bg-marca-suave/40 p-4">
          <h3 className="mb-2 text-sm font-bold">Resumo</h3>
          <dl className="text-sm">
            <Linha rotulo="Multa" valor={r.multaPaga} />
            <Linha rotulo="Juros de atraso" valor={r.jurosAtrasoPago} />
            <Linha rotulo="Juros do mês (rolagem)" valor={r.jurosRolagemPago} />
            <Linha rotulo="Juros do contrato" valor={r.jurosContratoPago} />
            <Linha rotulo="Principal" valor={r.principalPago} />
            <Linha rotulo="Multa isenta" valor={r.multaIsenta} negativo />
            <Linha rotulo="Juros isentos" valor={r.jurosIsento} negativo />
            <Linha rotulo="Cliente paga" valor={r.valor} destaque />
          </dl>
          <p className="mt-2 text-sm">
            {modo === 'JUROS' ? (
              <>
                A parcela continua com <strong>{formatarBRL(centavos(r.depois.saldoJuros + r.depois.saldoPrincipal))}</strong> e passa a vencer em{' '}
                <strong>{formatarDataBR(r.depois.vencimento)}</strong>.
              </>
            ) : r.depois.quitada ? (
              <strong className="text-sucesso">A parcela fica quitada.</strong>
            ) : (
              <>
                Fica faltando <strong>{formatarBRL(centavos(r.depois.saldoJuros + r.depois.saldoPrincipal))}</strong> nesta parcela
                {r.depois.encargosAbatidos > 0 ? ' (mais o restante dos encargos)' : ''}.
              </>
            )}
          </p>
        </div>
      )}
      {!r && calculo.erro && modo !== 'PARCIAL' && <p className="text-sm text-perigo">{calculo.erro}</p>}

      {erroEnvio && (
        <p role="alert" className="rounded-xl bg-perigo-suave px-3 py-2 text-sm text-perigo">
          {erroEnvio}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 border-t border-borda pt-4 sm:flex-row sm:justify-end">
        <Botao variante="secundario" onClick={aoFechar} disabled={registrar.isPending}>
          Cancelar
        </Botao>
        <Botao onClick={confirmar} carregando={registrar.isPending} disabled={!r}>
          {r ? `Confirmar ${formatarBRL(r.valor)}` : 'Confirmar'}
        </Botao>
      </div>
    </div>
  );
}
