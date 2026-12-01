import { describe, expect, it } from 'vitest';
import type { ItemCobranca } from '@/features/cobrancas/mensagens';
import { filtrarPorPeriodo, lucroDaParcela, totaisDoPeriodo } from './periodoCobrancas';

const item = (diasParaVencer: number, p: Partial<ItemCobranca['parcela']> = {}): ItemCobranca =>
  ({
    diasParaVencer,
    contrato: { id: 'c', cliente_nome: 'X' },
    parcela: { id: String(diasParaVencer), valor_juros: 0, pago_juros: 0, multa: 0, juros_atraso: 0, total_devido: 0, ...p },
  }) as unknown as ItemCobranca;

describe('filtrarPorPeriodo', () => {
  const fila = [item(-20), item(-1), item(0), item(5), item(7), item(8), item(15), item(30), item(31)];
  const dias = (p: Parameters<typeof filtrarPorPeriodo>[1]) => filtrarPorPeriodo(fila, p).map((i) => i.diasParaVencer);

  it('atrasadas entram em todos os períodos', () => {
    expect(dias('HOJE')).toEqual([-20, -1, 0]);
    expect(dias('7')).toEqual([-20, -1, 0, 5, 7]);
    expect(dias('15')).toEqual([-20, -1, 0, 5, 7, 8, 15]);
    expect(dias('30')).toEqual([-20, -1, 0, 5, 7, 8, 15, 30]);
    expect(dias('TODAS')).toHaveLength(9);
  });
});

describe('lucro e totais', () => {
  it('lucro = juros que faltam + multa + juros de atraso', () => {
    expect(lucroDaParcela(item(0, { valor_juros: 35000, pago_juros: 10000, multa: 2000, juros_atraso: 550 }).parcela)).toBe(27550);
    // Juros já pagos a mais nunca deixam o lucro negativo.
    expect(lucroDaParcela(item(0, { valor_juros: 100, pago_juros: 150 }).parcela)).toBe(0);
  });

  it('soma total e lucro das parcelas do período', () => {
    const t = totaisDoPeriodo([item(-3, { total_devido: 156000, valor_juros: 35000, multa: 21000 }), item(1, { total_devido: 13500, valor_juros: 3500 })]);
    expect(t).toEqual({ quantidade: 2, total: 169500, lucro: 59500 });
  });
});
