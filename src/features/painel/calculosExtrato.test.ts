import type { Pagamento } from '@/features/emprestimos/api';
import { agruparPorDia, mediaMensal, rankingClientes, resumoDoMes, serieLucro, variacao } from './calculosExtrato';

let recibo = 0;
function pg(data: string, extra: Partial<Pagamento> = {}): Pagamento {
  const base = {
    id: crypto.randomUUID(), emprestimo_id: 'c1', data_pagamento: data, recibo: ++recibo,
    principal_pago: 0, juros_contrato_pago: 0, juros_rolagem_pago: 0, multa_paga: 0, juros_atraso_pago: 0,
    multa_isenta: 0, juros_isento: 0, desconto: 0, estornado_em: null, ...extra,
  };
  return { ...base, valor: base.principal_pago + base.juros_contrato_pago + base.juros_rolagem_pago + base.multa_paga + base.juros_atraso_pago } as Pagamento;
}

const lista = [
  pg('2026-12-05', { principal_pago: 80000, juros_contrato_pago: 20000, multa_paga: 3000, juros_atraso_pago: 2000, desconto: 1000 }),
  pg('2026-12-05', { emprestimo_id: 'c2', juros_rolagem_pago: 26000 }),
  pg('2026-12-02', { emprestimo_id: 'c2', principal_pago: 17000 }),
  pg('2026-11-20', { juros_contrato_pago: 10000 }),
  pg('2026-12-03', { juros_contrato_pago: 99999, estornado_em: '2026-12-04' }),
];

describe('extrato do lucro: cálculos', () => {
  it('separa o mês em capital, juros, só juros, multas e descontos (sem estornados)', () => {
    expect(resumoDoMes(lista, '2026-12')).toEqual({
      qtd: 3, recebido: 148000, lucro: 51000, capital: 97000, juros: 20000, rolagem: 26000, multas: 5000, descontos: 1000,
    });
  });

  it('série dos últimos meses, variação e média mensal', () => {
    expect(serieLucro(lista, '2026-12', 3)).toEqual([
      { mes: '2026-10', lucro: 0 },
      { mes: '2026-11', lucro: 10000 },
      { mes: '2026-12', lucro: 51000 },
    ]);
    expect(variacao(51000, 10000)).toBe(410);
    expect(variacao(5000, 10000)).toBe(-50);
    expect(variacao(5000, 0)).toBeNull();
    // 61.000 de lucro em 2 meses (novembro e dezembro)
    expect(mediaMensal(lista, '2026-12')).toBe(30500);
    expect(mediaMensal([], '2026-12')).toBe(0);
  });

  it('ranking por cliente (sem quem só devolveu capital) e agrupamento por dia', () => {
    const dez = lista.filter((p) => p.data_pagamento.startsWith('2026-12') && !p.estornado_em);
    const nomes: Record<string, { id: string; nome: string }> = { c1: { id: 'ana', nome: 'Ana' }, c2: { id: 'bia', nome: 'Bia' } };
    expect(rankingClientes(dez, (id) => nomes[id])).toEqual([
      { chave: 'bia', nome: 'Bia', lucro: 26000, qtd: 2 },
      { chave: 'ana', nome: 'Ana', lucro: 25000, qtd: 1 },
    ]);
    const dias = agruparPorDia(dez);
    expect(dias.map((d) => [d.dia, d.itens.length, d.lucro])).toEqual([
      ['2026-12-05', 2, 51000],
      ['2026-12-02', 1, 0],
    ]);
  });
});
