/**
 * Dinheiro em CENTAVOS INTEIROS.
 *
 * Toda conta de dinheiro do sistema é feita em centavos (inteiros), nunca em
 * reais com ponto flutuante. Conversões:
 *  - valor vindo do banco (numeric "1500.50" ou 1500.5)  → doBanco()
 *  - texto digitado pelo usuário em pt-BR ("1.500,50")   → parseMoedaBR()
 *  - centavos → reais para gravar no banco               → paraReais()
 *  - centavos → texto "R$ 1.500,50"                      → formatarBRL()
 */

declare const marcaCentavos: unique symbol;
export type Centavos = number & { readonly [marcaCentavos]: true };

export const ZERO = 0 as Centavos;

/** Garante que o número é um inteiro seguro e o marca como centavos. */
export function centavos(valor: number): Centavos {
  if (!Number.isSafeInteger(valor)) {
    throw new RangeError(`Valor em centavos inválido: ${valor}`);
  }
  return valor as Centavos;
}

/** Converte reais (número) para centavos com arredondamento correto (1.005 → 101). */
export function deReais(reais: number): Centavos {
  if (!Number.isFinite(reais)) throw new RangeError(`Valor em reais inválido: ${reais}`);
  // toPrecision(15) remove o ruído binário (0.29 * 100 = 28.999999999999996).
  const ajustado = parseFloat((reais * 100).toPrecision(15));
  return centavos(arredondar(ajustado));
}

/** Centavos → reais, para gravar em colunas numeric(12,2). */
export function paraReais(valor: Centavos): number {
  return valor / 100;
}

/**
 * Converte o valor de uma coluna numeric do Postgres (número ou string no formato
 * canônico "1500.50") para centavos. NÃO aceita formato pt-BR: para entrada do
 * usuário use parseMoedaBR(). Lança erro em vez de assumir zero em silêncio.
 */
export function doBanco(valor: unknown): Centavos {
  if (valor === null || valor === undefined) return ZERO;
  if (typeof valor === 'number') return deReais(valor);
  if (typeof valor === 'string') {
    const texto = valor.trim();
    if (texto === '') return ZERO;
    if (!/^-?\d+(\.\d+)?$/.test(texto)) {
      throw new TypeError(`Valor numérico do banco em formato inesperado: "${valor}"`);
    }
    return deReais(Number(texto));
  }
  throw new TypeError(`Valor numérico do banco com tipo inesperado: ${typeof valor}`);
}

/**
 * Interpreta valor digitado em pt-BR. Aceita "1.500,50", "1500,50", "R$ 1.500,50",
 * "1500", "1.500" (milhar) e "1500.5" (ponto como decimal quando não é milhar).
 * Retorna null se o texto não for um valor válido.
 */
export function parseMoedaBR(texto: string): Centavos | null {
  let limpo = texto.replace(/R\$/gi, '').replace(/\s/g, '');
  if (limpo === '') return null;

  let negativo = false;
  if (limpo.startsWith('-')) {
    negativo = true;
    limpo = limpo.slice(1);
  }

  let normalizado: string;
  if (limpo.includes(',')) {
    // Vírgula é o separador decimal; pontos são milhares.
    if (!/^\d{1,3}(\.\d{3})*,\d{0,2}$|^\d+,\d{0,2}$/.test(limpo)) return null;
    normalizado = limpo.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) {
    // "1.500" ou "1.500.000": pontos de milhar.
    normalizado = limpo.replace(/\./g, '');
  } else if (/^\d+(\.\d{1,2})?$/.test(limpo)) {
    // "1500" ou "1500.5": ponto decimal.
    normalizado = limpo;
  } else {
    return null;
  }

  if (normalizado.endsWith('.')) normalizado = normalizado.slice(0, -1);
  const [inteiro = '0', fracao = ''] = normalizado.split('.');
  const valor = Number(inteiro) * 100 + Number(fracao.padEnd(2, '0'));
  if (!Number.isSafeInteger(valor)) return null;
  return centavos(negativo ? -valor : valor);
}

const formatadorBRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "R$ 1.500,50" (com espaço comum, não o espaço inseparável do Intl). */
export function formatarBRL(valor: Centavos): string {
  return formatadorBRL.format(valor / 100).replace(/\s/g, ' ');
}

/** "1.500,50" sem o símbolo, para campos de edição. */
export function formatarNumeroBR(valor: Centavos): string {
  return (valor / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Arredondamento "meio para longe do zero" (padrão comercial). */
export function arredondar(valor: number): number {
  return Math.sign(valor) * Math.round(Math.abs(valor));
}

export function somar(...valores: Centavos[]): Centavos {
  return centavos(valores.reduce((acc, v) => acc + v, 0));
}

export function subtrair(a: Centavos, b: Centavos): Centavos {
  return centavos(a - b);
}

/** Maior entre zero e o valor (saldos nunca negativos). */
export function naoNegativo(valor: Centavos): Centavos {
  return valor < 0 ? ZERO : valor;
}

export function minimo(a: Centavos, b: Centavos): Centavos {
  return (a < b ? a : b);
}

/** valor × percentual / 100, arredondado ao centavo. Ex.: aplicarPercentual(100000, 35) = 35000. */
export function aplicarPercentual(valor: Centavos, percentual: number): Centavos {
  if (!Number.isFinite(percentual)) throw new RangeError(`Percentual inválido: ${percentual}`);
  return centavos(arredondar(parseFloat(((valor * percentual) / 100).toPrecision(15))));
}

/** valor × fator (ex.: dias × multa diária), arredondado ao centavo. */
export function multiplicar(valor: Centavos, fator: number): Centavos {
  if (!Number.isFinite(fator)) throw new RangeError(`Fator inválido: ${fator}`);
  return centavos(arredondar(parseFloat((valor * fator).toPrecision(15))));
}

/**
 * Divide um total em `partes` valores iguais; os centavos que sobram vão para a
 * ÚLTIMA parcela. A soma das partes é sempre exatamente igual ao total.
 * Ex.: distribuir(110000, 3) → [36666, 36666, 36668].
 */
export function distribuir(total: Centavos, partes: number): Centavos[] {
  if (!Number.isInteger(partes) || partes < 1) throw new RangeError(`Quantidade de partes inválida: ${partes}`);
  if (total < 0) throw new RangeError('Não é possível distribuir valor negativo.');
  const base = Math.floor(total / partes);
  const resultado = Array.from({ length: partes }, () => centavos(base));
  resultado[partes - 1] = centavos(total - base * (partes - 1));
  return resultado;
}
