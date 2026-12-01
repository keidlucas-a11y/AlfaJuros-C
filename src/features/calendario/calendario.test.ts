import { describe, expect, it } from 'vitest';
import { dataISO } from '@/lib/datas';
import type { Pagamento } from '@/features/emprestimos/api';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';
import { diasDaGrade, mesVizinho, montarCalendario, totaisDoMes } from './calendario';

const contrato = (id: string, extra: Partial<ResumoEmprestimo> = {}) =>
  ({ id, numero: 1, tipo: 'EMPRESTIMO', status: 'ATIVO', cliente_nome: id, quantidade_parcelas: 1, valor_principal: 100000, data_emprestimo: '2026-03-02', ...extra }) as ResumoEmprestimo;
const parcela = (id: string, emp: string, vencimento: string, status = 'EM_ABERTO', total = 135000) =>
  ({ id, emprestimo_id: emp, numero: 1, vencimento, status, total_devido: total, valor: 135000, dias_atraso: 0 }) as unknown as ParcelaSituacao;
const pagamento = (data: string, valor: number, estornado = false) => ({ id: data, emprestimo_id: 'a', data_pagamento: data, valor, estornado_em: estornado ? data : null }) as unknown as Pagamento;

describe('calendário de cobranças', () => {
  it('grade cobre o mês em semanas de domingo a sábado', () => {
    const dias = diasDaGrade('2026-03'); // 1º de março de 2026 é domingo
    expect(dias[0]).toBe('2026-03-01');
    expect(dias.at(-1)).toBe('2026-04-04');
    expect(dias.length % 7).toBe(0);
  });

  it('separa paga, atrasada, hoje e futura; soma previsto, recebido e emprestado', () => {
    const hoje = dataISO('2026-03-10');
    const dias = montarCalendario(
      '2026-03',
      {
        contratos: [contrato('a'), contrato('b', { status: 'RENEGOCIADO' }), contrato('c', { status: 'EM_ANALISE' })],
        parcelas: [
          parcela('p1', 'a', '2026-03-05'),
          parcela('p2', 'a', '2026-03-10'),
          parcela('p3', 'a', '2026-03-20'),
          parcela('p4', 'a', '2026-03-05', 'PAGA'),
          parcela('p5', 'b', '2026-03-05'), // aberta de contrato renegociado: não é cobrança
          parcela('p6', 'c', '2026-03-05'), // proposta: fora
        ],
        pagamentos: [pagamento('2026-03-05', 50000), pagamento('2026-03-05', 999, true)],
      },
      hoje,
    );
    const dia5 = dias.find((d) => d.data === '2026-03-05')!;
    expect(dia5.vencimentos.map((v) => [v.parcela.id, v.situacao])).toEqual([
      ['p1', 'ATRASADA'],
      ['p4', 'PAGA'],
    ]);
    expect(dia5.previsto).toBe(135000);
    expect(dia5.recebido).toBe(50000);
    expect(dias.find((d) => d.data === '2026-03-10')!.vencimentos[0]!.situacao).toBe('HOJE');
    expect(dias.find((d) => d.data === '2026-03-20')!.vencimentos[0]!.situacao).toBe('FUTURA');
    expect(dias.find((d) => d.data === '2026-03-02')!.emprestado).toBe(200000); // a + b (proposta não conta)

    const t = totaisDoMes(dias);
    expect(t).toMatchObject({ previsto: 405000, recebido: 50000, parcelas: 4, atrasadas: 1 });
  });

  it('navega entre meses virando o ano', () => {
    expect(mesVizinho('2026-12', 1)).toBe('2027-01');
    expect(mesVizinho('2026-01', -1)).toBe('2025-12');
  });
});
