import type { Linha } from '@/lib/banco.tipos';
import { adicionarMeses, dataISO, mesDe } from '@/lib/datas';
import { normalizarBusca } from '@/lib/texto';

export type Lancamento = Linha<'lancamentos_caixa'>;

export const ROTULO_CATEGORIA: Record<string, string> = {
  PAGAMENTO_PARCELA: 'Recebimento de parcela',
  EMPRESTIMO_LIBERADO: 'Empréstimo liberado',
  ENTRADA_ACORDO: 'Entrada de acordo',
  ESTORNO_PAGAMENTO: 'Estorno de pagamento',
  COMPRA_BRIQUE: 'Compra (brique)',
  VENDA_BRIQUE: 'Venda (brique)',
  RECEBIMENTO_BRIQUE: 'Recebimento (brique)',
  APORTE: 'Aporte',
  RETIRADA: 'Retirada',
  DESPESA: 'Despesa',
  OUTROS: 'Outros',
};

/** Categorias que o usuário pode lançar à mão (as demais vêm das operações). */
export const CATEGORIAS_MANUAIS = {
  ENTRADA: [
    { valor: 'APORTE', rotulo: 'Aporte (dinheiro que você colocou)' },
    { valor: 'OUTROS', rotulo: 'Outra entrada' },
  ],
  SAIDA: [
    { valor: 'DESPESA', rotulo: 'Despesa (gasolina, taxa, material…)' },
    { valor: 'RETIRADA', rotulo: 'Retirada (dinheiro que você tirou)' },
    { valor: 'OUTROS', rotulo: 'Outra saída' },
  ],
} as const;

export type TipoLancamento = keyof typeof CATEGORIAS_MANUAIS;

const sinal = (l: Pick<Lancamento, 'tipo' | 'valor'>) => (l.tipo === 'ENTRADA' ? l.valor : -l.valor);

/** Ordem cronológica: data, depois hora em que foi registrado. */
export function ordenarCronologico(lista: Lancamento[]): Lancamento[] {
  return [...lista].sort((a, b) => a.data.localeCompare(b.data) || a.criado_em.localeCompare(b.criado_em) || a.id.localeCompare(b.id));
}

/** Saldo depois de cada lançamento (ignora excluídos). */
export function saldosAcumulados(lista: Lancamento[]): Map<string, number> {
  const saldos = new Map<string, number>();
  let saldo = 0;
  for (const l of ordenarCronologico(lista.filter((x) => !x.excluido_em))) {
    saldo += sinal(l);
    saldos.set(l.id, saldo);
  }
  return saldos;
}

export interface ResumoPeriodo {
  saldoInicial: number;
  entradas: number;
  saidas: number;
  resultado: number;
  saldoFinal: number;
  /** Por categoria, com sinal (entradas positivas, saídas negativas), do maior para o menor em módulo. */
  porCategoria: { categoria: string; tipo: string; total: number; quantidade: number }[];
}

/** Resumo de um mês ("AAAA-MM"). */
export function resumoDoMes(lista: Lancamento[], mes: string): ResumoPeriodo {
  let saldoInicial = 0;
  let entradas = 0;
  let saidas = 0;
  const cats = new Map<string, { categoria: string; tipo: string; total: number; quantidade: number }>();
  for (const l of lista) {
    if (l.excluido_em) continue;
    const m = l.data.slice(0, 7);
    if (m < mes) saldoInicial += sinal(l);
    if (m !== mes) continue;
    if (l.tipo === 'ENTRADA') entradas += l.valor;
    else saidas += l.valor;
    const chave = `${l.tipo}:${l.categoria}`;
    const c = cats.get(chave) ?? { categoria: l.categoria, tipo: l.tipo, total: 0, quantidade: 0 };
    c.total += sinal(l);
    c.quantidade += 1;
    cats.set(chave, c);
  }
  return {
    saldoInicial,
    entradas,
    saidas,
    resultado: entradas - saidas,
    saldoFinal: saldoInicial + entradas - saidas,
    porCategoria: [...cats.values()].sort((a, b) => Math.abs(b.total) - Math.abs(a.total)),
  };
}

export type FiltroTipo = 'TODOS' | 'ENTRADA' | 'SAIDA';

/** Lançamentos do mês, mais recentes primeiro. */
export function lancamentosDoMes(lista: Lancamento[], mes: string, tipo: FiltroTipo, busca: string, mostrarExcluidos: boolean): Lancamento[] {
  const termo = normalizarBusca(busca);
  return ordenarCronologico(lista)
    .filter(
      (l) =>
        l.data.startsWith(mes) &&
        (mostrarExcluidos || !l.excluido_em) &&
        (tipo === 'TODOS' || l.tipo === tipo) &&
        (!termo || normalizarBusca(`${l.descricao} ${ROTULO_CATEGORIA[l.categoria] ?? ''}`).includes(termo)),
    )
    .reverse();
}

export function mesAnterior(mes: string): string {
  return mesDe(adicionarMeses(dataISO(`${mes}-01`), -1));
}
export function proximoMes(mes: string): string {
  return mesDe(adicionarMeses(dataISO(`${mes}-01`), 1));
}

const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export function nomeDoMes(mes: string): string {
  const [ano, m] = mes.split('-');
  return `${NOMES_MES[Number(m) - 1]} de ${ano}`;
}

