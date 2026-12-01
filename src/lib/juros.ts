/**
 * Regras de juros, multa e rolagem do AlfaJuros.
 *
 * ESTAS REGRAS EXISTEM EM DOIS LUGARES e precisam dar o mesmo resultado:
 *  - aqui (para exibir valores na tela e simular);
 *  - nas funções SQL da migration (que gravam os pagamentos de verdade).
 * Os testes de `src/test/banco/` comparam as duas implementações.
 *
 * Regras combinadas com o dono do sistema (docs/DIAGNOSTICO_V2.md, seção 4.1):
 *  - Contrato: taxa FECHADA sobre o valor emprestado (R$ 1.000 a 35% = R$ 1.350),
 *    dividida igualmente nas parcelas; centavos que sobram vão para a última.
 *  - Atraso: multa diária (valor fixo, padrão R$ 10, ou % do saldo da parcela por dia)
 *    + a cada 30 dias completos, a taxa de atraso sobre o TOTAL acumulado
 *    (saldo + multa + juros anteriores), composta mês a mês.
 *    Ex.: saldo R$ 1.000, 45 dias → 1.000 + 450 = 1.450 × 1,35 = R$ 1.957,50.
 *  - Pagamento parcial abate: multa → juros de atraso → juros do contrato → principal.
 *  - Pagar só os juros (rolagem): paga os juros da parcela + encargos pendentes e o
 *    vencimento vai +1 mês a partir do vencimento atual.
 */
import { centavos, distribuir, ZERO, type Centavos } from './dinheiro';
import { adicionarMeses, diferencaEmDias, type DataISO } from './datas';
import { ErroDeNegocio } from './erros';

/** Dias de atraso que formam um "mês" para os juros de atraso. */
export const DIAS_POR_MES_ATRASO = 30;

const ESCALA_TAXA = 10_000n; // taxas com até 4 casas decimais (35,1234%)
const DIVISOR_TAXA = 100n * ESCALA_TAXA;

/** Converte a taxa em % para inteiro com 4 casas. Lança erro se tiver mais casas. */
function taxaInteira(percentual: number): bigint {
  if (!Number.isFinite(percentual) || percentual < 0) throw new RangeError(`Taxa inválida: ${percentual}`);
  const escalada = Math.round(percentual * Number(ESCALA_TAXA));
  if (Math.abs(escalada - percentual * Number(ESCALA_TAXA)) > 1e-6) {
    throw new RangeError(`Taxa com mais de 4 casas decimais: ${percentual}`);
  }
  return BigInt(escalada);
}

/**
 * valor × taxa% arredondado ao centavo (meio para cima), com aritmética inteira exata.
 * É a mesma conta do SQL `round(valor * taxa / 100)`.
 */
export function aplicarTaxa(valor: Centavos, percentual: number): Centavos {
  if (valor < 0) throw new RangeError('aplicarTaxa não aceita valor negativo.');
  const produto = BigInt(valor) * taxaInteira(percentual);
  const resultado = (produto * 2n + DIVISOR_TAXA) / (DIVISOR_TAXA * 2n);
  return centavos(Number(resultado));
}

// ---------------------------------------------------------------------------
// Contrato

export interface ParcelaGerada {
  numero: number;
  valor: Centavos;
  principal: Centavos;
  juros: Centavos;
}

export interface ContratoCalculado {
  principal: Centavos;
  juros: Centavos;
  total: Centavos;
  parcelas: ParcelaGerada[];
}

/** Monta o contrato com taxa fechada: juros = principal × taxa, dividido em `quantidade` parcelas. */
export function calcularContrato(principal: Centavos, taxaPercentual: number, quantidade: number): ContratoCalculado {
  if (principal <= 0) throw new RangeError('O valor emprestado precisa ser maior que zero.');
  const juros = aplicarTaxa(principal, taxaPercentual);
  const total = centavos(principal + juros);
  // Divide o TOTAL (parcelas redondas) e o principal; os juros de cada parcela são a diferença.
  const valores = distribuir(total, quantidade);
  const principais = distribuir(principal, quantidade);
  const parcelas = valores.map((valor, i) => {
    const p = principais[i] ?? ZERO;
    return { numero: i + 1, valor, principal: p, juros: centavos(valor - p) };
  });
  return { principal, juros, total, parcelas };
}

// ---------------------------------------------------------------------------
// Encargos de atraso

export type TipoMulta = 'VALOR' | 'PERCENTUAL';

export interface RegraAtraso {
  multaTipo: TipoMulta;
  /** Multa por dia em centavos (quando multaTipo = VALOR). */
  multaValor: Centavos;
  /** % do saldo da parcela por dia (quando multaTipo = PERCENTUAL). */
  multaPercentual: number;
  /** % aplicado a cada 30 dias completos sobre o total acumulado. */
  jurosAtrasoPercentual: number;
}

export interface ParcelaParaEncargos {
  vencimento: DataISO;
  /** Data até a qual os encargos já foram quitados/isentados (null = nunca). */
  encargosDesde: DataISO | null;
  /** Encargos já pagos/isentados desde `encargosDesde` (abatimentos parciais). */
  encargosAbatidos: Centavos;
  saldo: Centavos;
}

export interface Encargos {
  /** Dias de atraso contados a partir do vencimento (ou da última quitação de encargos). */
  dias: number;
  /** Meses completos de atraso (dias ÷ 30). */
  meses: number;
  /** Multa acumulada no período (antes dos abatimentos). */
  multaBruta: Centavos;
  /** Juros de atraso acumulados no período (antes dos abatimentos). */
  jurosBrutos: Centavos;
  /** Pendentes, já descontados os abatimentos (abatimento cobre a multa primeiro). */
  multa: Centavos;
  juros: Centavos;
  /** multa + juros pendentes. */
  total: Centavos;
}

const SEM_ENCARGOS: Encargos = {
  dias: 0,
  meses: 0,
  multaBruta: ZERO,
  jurosBrutos: ZERO,
  multa: ZERO,
  juros: ZERO,
  total: ZERO,
};

/** Data a partir da qual o atraso corre: o vencimento ou a última quitação de encargos, o que for mais recente. */
export function inicioDoAtraso(parcela: Pick<ParcelaParaEncargos, 'vencimento' | 'encargosDesde'>): DataISO {
  const { vencimento, encargosDesde } = parcela;
  return encargosDesde !== null && encargosDesde > vencimento ? encargosDesde : vencimento;
}

export function calcularEncargos(parcela: ParcelaParaEncargos, regra: RegraAtraso, data: DataISO): Encargos {
  if (parcela.saldo <= 0) return SEM_ENCARGOS;
  const dias = diferencaEmDias(inicioDoAtraso(parcela), data);
  if (dias <= 0) return SEM_ENCARGOS;

  const multaDia = regra.multaTipo === 'VALOR' ? regra.multaValor : aplicarTaxa(parcela.saldo, regra.multaPercentual);
  const multaBruta = centavos(multaDia * dias);

  const meses = Math.floor(dias / DIAS_POR_MES_ATRASO);
  const base = centavos(parcela.saldo + multaBruta);
  let acumulado = base;
  for (let i = 0; i < meses; i++) {
    acumulado = centavos(acumulado + aplicarTaxa(acumulado, regra.jurosAtrasoPercentual));
  }
  const jurosBrutos = centavos(acumulado - base);

  const abatidoMulta = Math.min(parcela.encargosAbatidos, multaBruta);
  const abatidoJuros = Math.min(parcela.encargosAbatidos - abatidoMulta, jurosBrutos);
  const multa = centavos(multaBruta - abatidoMulta);
  const juros = centavos(jurosBrutos - abatidoJuros);
  return { dias, meses, multaBruta, jurosBrutos, multa, juros, total: centavos(multa + juros) };
}

// ---------------------------------------------------------------------------
// Pagamentos

export type ModoPagamento = 'TOTAL' | 'JUROS' | 'PARCIAL';

export interface ParcelaParaPagamento extends ParcelaParaEncargos {
  vencimentoOriginal: DataISO;
  rolagens: number;
  /** Juros do contrato desta parcela (valor cobrado em cada rolagem). */
  jurosParcela: Centavos;
  /** Quanto ainda falta dos juros do contrato dentro do saldo. */
  saldoJuros: Centavos;
  /** Quanto ainda falta do principal dentro do saldo. */
  saldoPrincipal: Centavos;
}

export interface OpcoesPagamento {
  modo: ModoPagamento;
  /** Valor recebido; obrigatório no modo PARCIAL (nos outros, é conferido). */
  valor?: Centavos;
  isentarMulta?: boolean;
  isentarJuros?: boolean;
}

export interface ResultadoPagamento {
  modo: ModoPagamento;
  valor: Centavos;
  encargos: Encargos;
  multaPaga: Centavos;
  jurosAtrasoPago: Centavos;
  multaIsenta: Centavos;
  jurosIsento: Centavos;
  /** Juros do contrato pagos como rolagem (não abatem o saldo). */
  jurosRolagemPago: Centavos;
  /** Partes do saldo da parcela abatidas. */
  jurosContratoPago: Centavos;
  principalPago: Centavos;
  /** Estado da parcela depois do pagamento. */
  depois: {
    saldoJuros: Centavos;
    saldoPrincipal: Centavos;
    quitada: boolean;
    vencimento: DataISO;
    rolagens: number;
    encargosDesde: DataISO | null;
    encargosAbatidos: Centavos;
  };
}

export class ErroPagamento extends ErroDeNegocio {}

/** Valor que o modo exige (TOTAL e JUROS); no PARCIAL é o máximo aceito. */
export function valorDoModo(parcela: ParcelaParaPagamento, encargos: Encargos, opcoes: Omit<OpcoesPagamento, 'valor'>): Centavos {
  const multa = opcoes.isentarMulta ? ZERO : encargos.multa;
  const juros = opcoes.isentarJuros ? ZERO : encargos.juros;
  const encargosCobrados = multa + juros;
  if (opcoes.modo === 'JUROS') return centavos(encargosCobrados + parcela.jurosParcela);
  return centavos(encargosCobrados + parcela.saldoJuros + parcela.saldoPrincipal);
}

/**
 * Calcula o efeito de um pagamento numa parcela. Não grava nada: o SQL faz a mesma
 * conta dentro da transação. Ordem de abatimento: multa → juros de atraso →
 * juros do contrato → principal.
 */
export function calcularPagamento(
  parcela: ParcelaParaPagamento,
  regra: RegraAtraso,
  data: DataISO,
  opcoes: OpcoesPagamento,
): ResultadoPagamento {
  const saldo = parcela.saldoJuros + parcela.saldoPrincipal;
  if (saldo <= 0) throw new ErroPagamento('Esta parcela já está quitada.');

  const encargos = calcularEncargos({ ...parcela, saldo: centavos(saldo) }, regra, data);
  const multaIsenta = opcoes.isentarMulta ? encargos.multa : ZERO;
  const jurosIsento = opcoes.isentarJuros ? encargos.juros : ZERO;
  const multaCobrada = encargos.multa - multaIsenta;
  const jurosCobrado = encargos.juros - jurosIsento;
  const esperado = valorDoModo(parcela, encargos, opcoes);

  let valor: number;
  if (opcoes.modo === 'PARCIAL') {
    if (opcoes.valor === undefined || opcoes.valor <= 0) throw new ErroPagamento('Informe um valor maior que zero.');
    if (opcoes.valor > esperado) throw new ErroPagamento('O valor é maior que o total devido na parcela.');
    valor = opcoes.valor;
  } else {
    if (opcoes.valor !== undefined && opcoes.valor !== esperado) {
      throw new ErroPagamento('O valor devido mudou. Confira o novo valor e tente de novo.');
    }
    valor = esperado;
  }

  let resto = valor;
  const tirar = (limite: number) => {
    const parte = Math.min(resto, limite);
    resto -= parte;
    return centavos(parte);
  };
  const multaPaga = tirar(multaCobrada);
  const jurosAtrasoPago = tirar(jurosCobrado);

  let jurosRolagemPago = ZERO;
  let jurosContratoPago = ZERO;
  let principalPago = ZERO;
  if (opcoes.modo === 'JUROS') {
    jurosRolagemPago = tirar(parcela.jurosParcela);
  } else {
    jurosContratoPago = tirar(parcela.saldoJuros);
    principalPago = tirar(parcela.saldoPrincipal);
  }
  if (resto !== 0) throw new ErroPagamento('Sobrou valor sem destino no pagamento.');

  const saldoJuros = centavos(parcela.saldoJuros - jurosContratoPago);
  const saldoPrincipal = centavos(parcela.saldoPrincipal - principalPago);
  const quitada = saldoJuros + saldoPrincipal === 0;

  // Encargos quitados (pagos ou isentos) por completo → o atraso volta a contar desta data.
  const encargosLiquidados = multaPaga + jurosAtrasoPago + multaIsenta + jurosIsento;
  const zerouEncargos = encargosLiquidados === encargos.total;
  let encargosDesde = parcela.encargosDesde;
  let encargosAbatidos = parcela.encargosAbatidos;
  if (encargos.dias > 0) {
    if (zerouEncargos) {
      encargosDesde = data;
      encargosAbatidos = ZERO;
    } else {
      encargosAbatidos = centavos(parcela.encargosAbatidos + encargosLiquidados);
    }
  }

  let vencimento = parcela.vencimento;
  let rolagens = parcela.rolagens;
  if (opcoes.modo === 'JUROS') {
    rolagens += 1;
    vencimento = adicionarMeses(parcela.vencimentoOriginal, rolagens);
  }

  return {
    modo: opcoes.modo,
    valor: centavos(valor),
    encargos,
    multaPaga,
    jurosAtrasoPago,
    multaIsenta,
    jurosIsento,
    jurosRolagemPago,
    jurosContratoPago,
    principalPago,
    depois: { saldoJuros, saldoPrincipal, quitada, vencimento, rolagens, encargosDesde, encargosAbatidos },
  };
}

// ---------------------------------------------------------------------------
// Acordo

export interface AcordoCalculado {
  /** Valor do acordo menos a entrada: o que vira parcelas. */
  financiado: Centavos;
  /** Capital ainda na rua (limitado ao financiado): principal do acordo. */
  principal: Centavos;
  /** O resto do financiado conta como juros. */
  juros: Centavos;
  /** Taxa equivalente (juros ÷ principal), 4 casas, como o SQL grava. */
  taxa: number;
  parcelas: ParcelaGerada[];
}

/**
 * Mesma conta da RPC `criar_acordo`: o capital ainda na rua vira o principal do acordo,
 * o restante do valor financiado é juros, e as parcelas dividem o total (sobra na última).
 */
export function calcularAcordo(capital: Centavos, valorTotal: Centavos, entrada: Centavos, quantidade: number): AcordoCalculado {
  if (entrada < 0 || valorTotal <= entrada) throw new RangeError('O valor do acordo precisa ser maior que a entrada.');
  if (capital < 0) throw new RangeError('Capital inválido.');
  const financiado = centavos(valorTotal - entrada);
  const principal = centavos(Math.min(capital, financiado));
  const juros = centavos(financiado - principal);
  // round(juros * 100 / principal, 4) com inteiros (meio para cima, como o numeric do Postgres)
  const taxa = principal > 0 ? Number((BigInt(juros) * 2_000_000n + BigInt(principal)) / (BigInt(principal) * 2n)) / 10_000 : 0;
  const valores = distribuir(financiado, quantidade);
  const principais = distribuir(principal, quantidade);
  const parcelas = valores.map((valor, i) => {
    const p = principais[i] ?? ZERO;
    return { numero: i + 1, valor, principal: p, juros: centavos(valor - p) };
  });
  return { financiado, principal, juros, taxa: Math.min(taxa, 1000), parcelas };
}
