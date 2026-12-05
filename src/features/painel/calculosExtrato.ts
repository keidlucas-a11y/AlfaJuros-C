import { mesVizinho } from '@/features/calendario/calendario';
import type { Pagamento } from '@/features/emprestimos/api';
import { lucroDoPagamento } from './indicadores';

type PagamentoExtrato = Pick<
  Pagamento,
  | 'id'
  | 'emprestimo_id'
  | 'data_pagamento'
  | 'recibo'
  | 'valor'
  | 'principal_pago'
  | 'juros_contrato_pago'
  | 'juros_rolagem_pago'
  | 'multa_paga'
  | 'juros_atraso_pago'
  | 'multa_isenta'
  | 'juros_isento'
  | 'desconto'
  | 'estornado_em'
>;

/** Pagamentos que contam (estornados ficam de fora). */
export const pagamentosValidos = <P extends PagamentoExtrato>(lista: P[]) => lista.filter((p) => !p.estornado_em);

export interface ResumoMes {
  qtd: number;
  recebido: number;
  lucro: number;
  /** Capital (principal) que voltou: não é lucro, é o seu dinheiro de volta. */
  capital: number;
  /** Juros das parcelas do contrato. */
  juros: number;
  /** Juros pagos para adiar a parcela ("só juros"). */
  rolagem: number;
  /** Multa + juros de atraso. */
  multas: number;
  /** Descontos e isenções de multa/juros que você deu. */
  descontos: number;
}

/** Tudo que entrou no mês (AAAA-MM), separado em capital e cada tipo de lucro. */
export function resumoDoMes(lista: PagamentoExtrato[], mes: string): ResumoMes {
  const r: ResumoMes = { qtd: 0, recebido: 0, lucro: 0, capital: 0, juros: 0, rolagem: 0, multas: 0, descontos: 0 };
  for (const p of pagamentosValidos(lista)) {
    if (!p.data_pagamento.startsWith(mes)) continue;
    r.qtd += 1;
    r.recebido += p.valor;
    r.lucro += lucroDoPagamento(p);
    r.capital += p.principal_pago;
    r.juros += p.juros_contrato_pago;
    r.rolagem += p.juros_rolagem_pago;
    r.multas += p.multa_paga + p.juros_atraso_pago;
    r.descontos += (p.desconto ?? 0) + (p.multa_isenta ?? 0) + (p.juros_isento ?? 0);
  }
  return r;
}

/** Lucro dos últimos `n` meses terminando em `ateMes` (mais antigo primeiro). */
export function serieLucro(lista: PagamentoExtrato[], ateMes: string, n = 6): { mes: string; lucro: number }[] {
  const meses = Array.from({ length: n }, (_, i) => mesVizinho(ateMes, i - (n - 1)));
  const porMes = new Map(meses.map((m) => [m, 0]));
  for (const p of pagamentosValidos(lista)) {
    const m = p.data_pagamento.slice(0, 7);
    if (porMes.has(m)) porMes.set(m, porMes.get(m)! + lucroDoPagamento(p));
  }
  return meses.map((mes) => ({ mes, lucro: porMes.get(mes)! }));
}

/** Variação % de um mês para o outro; null quando não há base para comparar. */
export function variacao(atual: number, anterior: number): number | null {
  if (anterior <= 0) return null;
  return Math.round(((atual - anterior) / anterior) * 100);
}

/** Lucro médio por mês, do mês do primeiro pagamento até `mesAtual` (inclusive). */
export function mediaMensal(lista: PagamentoExtrato[], mesAtual: string): number {
  const validos = pagamentosValidos(lista);
  if (validos.length === 0) return 0;
  const primeiro = validos.reduce((m, p) => (p.data_pagamento < m ? p.data_pagamento : m), validos[0]!.data_pagamento).slice(0, 7);
  const [a1, m1] = primeiro.split('-').map(Number) as [number, number];
  const [a2, m2] = mesAtual.split('-').map(Number) as [number, number];
  const meses = Math.max(1, a2 * 12 + m2 - (a1 * 12 + m1) + 1);
  return Math.round(validos.reduce((s, p) => s + lucroDoPagamento(p), 0) / meses);
}

export interface ClienteLucro {
  chave: string;
  nome: string;
  lucro: number;
  qtd: number;
}

/** Quem mais deu lucro (por cliente), do maior para o menor. */
export function rankingClientes(
  linhas: PagamentoExtrato[],
  clienteDe: (emprestimoId: string) => { id: string; nome: string } | undefined,
  n = 3,
): ClienteLucro[] {
  const mapa = new Map<string, ClienteLucro>();
  for (const p of linhas) {
    const c = clienteDe(p.emprestimo_id);
    const chave = c?.id ?? `contrato:${p.emprestimo_id}`;
    const atual = mapa.get(chave) ?? { chave, nome: c?.nome ?? 'Contrato removido', lucro: 0, qtd: 0 };
    atual.lucro += lucroDoPagamento(p);
    atual.qtd += 1;
    mapa.set(chave, atual);
  }
  return [...mapa.values()]
    .filter((c) => c.lucro > 0)
    .sort((a, b) => b.lucro - a.lucro || a.nome.localeCompare(b.nome))
    .slice(0, n);
}

/** Pagamentos do mês agrupados por dia (mais recente primeiro), com o lucro de cada dia. */
export function agruparPorDia<P extends PagamentoExtrato>(linhas: P[]): { dia: string; lucro: number; itens: P[] }[] {
  const grupos = new Map<string, P[]>();
  const ordenadas = [...linhas].sort((a, b) => b.data_pagamento.localeCompare(a.data_pagamento) || b.recibo - a.recibo);
  for (const p of ordenadas) {
    const dia = p.data_pagamento.slice(0, 10);
    grupos.set(dia, [...(grupos.get(dia) ?? []), p]);
  }
  return [...grupos.entries()].map(([dia, itens]) => ({ dia, itens, lucro: itens.reduce((s, p) => s + lucroDoPagamento(p), 0) }));
}
