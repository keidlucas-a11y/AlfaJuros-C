import type { ItemCobranca } from '@/features/cobrancas/mensagens';

/** Períodos do bloco "Cobranças a receber" do painel. Atrasadas entram em todos. */
export type PeriodoPainel = 'HOJE' | '7' | '15' | '30' | 'TODAS';

export const PERIODOS_PAINEL: { valor: PeriodoPainel; rotulo: string }[] = [
  { valor: 'HOJE', rotulo: 'Hoje' },
  { valor: '7', rotulo: '7 dias' },
  { valor: '15', rotulo: '15 dias' },
  { valor: '30', rotulo: '30 dias' },
  { valor: 'TODAS', rotulo: 'Todas' },
];

/** Parcelas atrasadas + as que vencem até o fim do período (fila já vem ordenada). */
export function filtrarPorPeriodo(fila: ItemCobranca[], periodo: PeriodoPainel): ItemCobranca[] {
  if (periodo === 'TODAS') return fila;
  const limite = periodo === 'HOJE' ? 0 : Number(periodo);
  return fila.filter((i) => i.diasParaVencer <= limite);
}

/** Lucro ainda a receber da parcela: juros que faltam + multa + juros de atraso. */
export function lucroDaParcela(p: ItemCobranca['parcela']): number {
  return Math.max(0, p.valor_juros - p.pago_juros) + p.multa + p.juros_atraso;
}

export function totaisDoPeriodo(itens: ItemCobranca[]) {
  let total = 0;
  let lucro = 0;
  for (const { parcela } of itens) {
    total += parcela.total_devido;
    lucro += lucroDaParcela(parcela);
  }
  // Valores em centavos (inteiros): a soma é exata.
  return { quantidade: itens.length, total, lucro };
}
