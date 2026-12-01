/**
 * Contas do Brique (compra e revenda de produtos). Mesma conta da RPC `vender_brique`:
 *  - valor bruto = quantidade × preço − desconto;
 *  - parcelado: juros = taxa fechada sobre (bruto − entrada); parcelas dividem (financiado + juros), sobra na última;
 *  - custo da venda = custo total do lote × quantidade vendida ÷ quantidade comprada (arredondado);
 *  - lucro = valor total − custo − frete pago pelo vendedor − outras despesas da venda.
 */
import type { Linha } from '@/lib/banco.tipos';
import { centavos, distribuir, type Centavos } from '@/lib/dinheiro';
import { aplicarTaxa } from '@/lib/juros';

export type Produto = Linha<'brique_produtos'>;
export type Venda = Linha<'brique_vendas'>;
export type ParcelaBrique = Linha<'brique_parcelas'>;

export const STATUS_PRODUTO: Record<string, { rotulo: string; tom: 'neutro' | 'marca' | 'sucesso' | 'alerta' | 'perigo' }> = {
  EM_ESTOQUE: { rotulo: 'Em estoque', tom: 'sucesso' },
  PARCIALMENTE_VENDIDO: { rotulo: 'Vendendo', tom: 'marca' },
  VENDIDO: { rotulo: 'Esgotado', tom: 'neutro' },
  RESERVADO: { rotulo: 'Reservado', tom: 'alerta' },
  CANCELADO: { rotulo: 'Cancelado', tom: 'neutro' },
};

export interface EntradaVenda {
  quantidade: number;
  precoUnitario: Centavos;
  desconto: Centavos;
  tipo: 'A_VISTA' | 'PARCELADO';
  entrada: Centavos;
  taxa: number;
  parcelas: number;
}

export interface VendaCalculada {
  bruto: Centavos;
  financiado: Centavos;
  juros: Centavos;
  total: Centavos;
  parcelas: Centavos[];
}

/** Lança RangeError com a mensagem do banco quando a venda é inválida. */
export function calcularVenda(e: EntradaVenda): VendaCalculada {
  const bruto = e.quantidade * e.precoUnitario - e.desconto;
  if (bruto < 0) throw new RangeError('O desconto é maior que o valor da venda.');
  if (e.tipo === 'A_VISTA') return { bruto: centavos(bruto), financiado: centavos(0), juros: centavos(0), total: centavos(bruto), parcelas: [] };
  if (e.entrada >= bruto) throw new RangeError('A entrada precisa ser menor que o valor da venda.');
  if (!Number.isInteger(e.parcelas) || e.parcelas < 1 || e.parcelas > 120) throw new RangeError('Quantidade de parcelas inválida (1 a 120).');
  const financiado = centavos(bruto - e.entrada);
  const juros = aplicarTaxa(financiado, e.taxa);
  return {
    bruto: centavos(bruto),
    financiado,
    juros,
    total: centavos(bruto + juros),
    parcelas: distribuir(centavos(financiado + juros), e.parcelas),
  };
}

/** round(custo_total × q ÷ quantidade) com inteiros (meio para cima, como o Postgres). */
export function custoProporcional(p: Pick<Produto, 'custo_total' | 'quantidade'>, quantidade: number): Centavos {
  const num = BigInt(p.custo_total) * BigInt(quantidade) * 2n + BigInt(p.quantidade);
  return centavos(Number(num / (BigInt(p.quantidade) * 2n)));
}

export function lucroDaVenda(v: Pick<Venda, 'valor_total' | 'custo_proporcional' | 'frete_vendedor' | 'outras_despesas'>): number {
  return v.valor_total - v.custo_proporcional - v.frete_vendedor - v.outras_despesas;
}

/** Custo de cada unidade do lote (inclui frete e despesas da compra). */
export function custoUnitarioReal(p: Pick<Produto, 'custo_total' | 'quantidade'>): Centavos {
  return custoProporcional(p, 1);
}

export interface ResumoBrique {
  unidadesEmEstoque: number;
  custoDoEstoque: number;
  valorAlvoDoEstoque: number;
  vendido: number;
  lucro: number;
  aReceber: number;
  atrasado: number;
}

export function resumoBrique(produtos: Produto[], vendas: Venda[], parcelas: ParcelaBrique[], hoje: string): ResumoBrique {
  let unidadesEmEstoque = 0;
  let custoDoEstoque = 0;
  let valorAlvoDoEstoque = 0;
  for (const p of produtos) {
    if (p.status === 'CANCELADO' || p.estoque === 0) continue;
    unidadesEmEstoque += p.estoque;
    custoDoEstoque += custoProporcional(p, p.estoque);
    valorAlvoDoEstoque += p.preco_venda_alvo * p.estoque;
  }
  const ativas = vendas.filter((v) => v.status === 'CONCLUIDA');
  const idsAtivas = new Set(ativas.map((v) => v.id));
  let aReceber = 0;
  let atrasado = 0;
  for (const p of parcelas) {
    if (!idsAtivas.has(p.venda_id) || (p.status !== 'EM_ABERTO' && p.status !== 'PARCIAL')) continue;
    aReceber += p.valor - p.pago;
    if (p.vencimento < hoje) atrasado += p.valor - p.pago;
  }
  return {
    unidadesEmEstoque,
    custoDoEstoque,
    valorAlvoDoEstoque,
    vendido: ativas.reduce((s, v) => s + v.valor_total, 0),
    lucro: ativas.reduce((s, v) => s + lucroDaVenda(v), 0),
    aReceber,
    atrasado,
  };
}
