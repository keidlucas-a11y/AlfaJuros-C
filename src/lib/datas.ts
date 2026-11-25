/**
 * Datas do AlfaJuros.
 *
 * Datas de calendário (vencimento, data do pagamento, dia do caixa) são strings
 * "AAAA-MM-DD" (DataISO), SEMPRE no fuso America/Sao_Paulo. Nunca use
 * `new Date().toISOString().slice(0, 10)`: isso é UTC e, depois das 21h no Brasil,
 * devolve o dia seguinte.
 *
 * Instantes (created_at, paid_at) continuam como timestamps ISO completos; para
 * exibir ou extrair o dia, converta com dataDoInstante().
 */

export const FUSO_HORARIO = 'America/Sao_Paulo';

declare const marcaDataISO: unique symbol;
export type DataISO = string & { readonly [marcaDataISO]: true };

const MS_POR_DIA = 86_400_000;

const formatadorDiaSP = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO_HORARIO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const formatadorDataHoraBR = new Intl.DateTimeFormat('pt-BR', {
  timeZone: FUSO_HORARIO,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function montar(ano: number, mes: number, dia: number): DataISO {
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}` as DataISO;
}

function partes(data: DataISO): { ano: number; mes: number; dia: number } {
  const [ano, mes, dia] = data.split('-').map(Number) as [number, number, number];
  return { ano, mes, dia };
}

function paraUTC(data: DataISO): number {
  const { ano, mes, dia } = partes(data);
  return Date.UTC(ano, mes - 1, dia);
}

function deUTC(ms: number): DataISO {
  const d = new Date(ms);
  return montar(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function ultimoDiaDoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

export function ehDataISOValida(texto: string): texto is DataISO {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= ultimoDiaDoMes(ano, mes);
}

export function dataISO(texto: string): DataISO {
  if (!ehDataISOValida(texto)) throw new RangeError(`Data inválida: "${texto}"`);
  return texto;
}

/** Dia de hoje no Brasil. `agora` é injetável para testes. */
export function hoje(agora: Date = new Date()): DataISO {
  return formatadorDiaSP.format(agora) as DataISO;
}

/** Dia (no Brasil) em que ocorreu um instante. */
export function dataDoInstante(instante: Date | string): DataISO {
  const d = typeof instante === 'string' ? new Date(instante) : instante;
  if (Number.isNaN(d.getTime())) throw new RangeError(`Instante inválido: "${String(instante)}"`);
  return formatadorDiaSP.format(d) as DataISO;
}

/**
 * Converte valores vindos do banco ou de arquivos antigos para DataISO.
 * Aceita "AAAA-MM-DD", "DD/MM/AAAA" e timestamps com fuso ("…T01:00:00Z", que é
 * convertido para o dia no Brasil). Retorna null para valores vazios ou inválidos.
 */
export function paraDataISO(valor: unknown): DataISO | null {
  if (typeof valor !== 'string') return null;
  const texto = valor.trim();
  if (texto === '') return null;
  if (ehDataISOValida(texto)) return texto;

  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto);
  if (br) {
    const candidato = montar(Number(br[3]), Number(br[2]), Number(br[1]));
    return ehDataISOValida(candidato) ? candidato : null;
  }

  if (/^\d{4}-\d{2}-\d{2}[T ]/.test(texto)) {
    const temFuso = /(Z|[+-]\d{2}:?\d{2})$/.test(texto);
    if (!temFuso) {
      const soData = texto.slice(0, 10);
      return ehDataISOValida(soData) ? soData : null;
    }
    const d = new Date(texto);
    return Number.isNaN(d.getTime()) ? null : dataDoInstante(d);
  }
  return null;
}

export function adicionarDias(data: DataISO, dias: number): DataISO {
  return deUTC(paraUTC(data) + dias * MS_POR_DIA);
}

/**
 * Soma meses mantendo o dia; se o mês de destino for mais curto, cai no último
 * dia dele. 31/01 + 1 mês = 28/02 (ou 29/02); 31/01 + 2 meses = 31/03.
 */
export function adicionarMeses(data: DataISO, meses: number): DataISO {
  const { ano, mes, dia } = partes(data);
  const indice = ano * 12 + (mes - 1) + meses;
  const novoAno = Math.floor(indice / 12);
  const novoMes = (indice % 12) + 1;
  return montar(novoAno, novoMes, Math.min(dia, ultimoDiaDoMes(novoAno, novoMes)));
}

/** Dias corridos de `de` até `ate` (positivo se `ate` for depois). */
export function diferencaEmDias(de: DataISO, ate: DataISO): number {
  return Math.round((paraUTC(ate) - paraUTC(de)) / MS_POR_DIA);
}

export function compararDatas(a: DataISO, b: DataISO): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** "AAAA-MM" do mês da data (chave para agrupamentos mensais). */
export function mesDe(data: DataISO): string {
  return data.slice(0, 7);
}

/** DD/MM/AAAA */
export function formatarDataBR(data: DataISO): string {
  const { ano, mes, dia } = partes(data);
  return `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`;
}

/** DD/MM/AAAA HH:mm no horário de Brasília. */
export function formatarDataHoraBR(instante: Date | string): string {
  const d = typeof instante === 'string' ? new Date(instante) : instante;
  return formatadorDataHoraBR.format(d).replace(',', '');
}
