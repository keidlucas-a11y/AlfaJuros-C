import { describe, expect, it } from 'vitest';
import { dataISO } from '@/lib/datas';
import type { Pagamento } from '@/features/emprestimos/api';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';
import { agruparFluxo, inicioDaSemana } from './fluxo';

const pag = (data: string, principal: number, juros: number, estornado = false) =>
  ({ data_pagamento: data, principal_pago: principal, juros_contrato_pago: juros, juros_rolagem_pago: 0, multa_paga: 0, juros_atraso_pago: 0, estornado_em: estornado ? data : null }) as unknown as Pagamento;
const parcela = (vencimento: string, total: number, emp = 'a', status = 'EM_ABERTO') => ({ emprestimo_id: emp, vencimento, total_devido: total, status }) as unknown as ParcelaSituacao;
const contratos = [{ id: 'a', status: 'ATIVO' }, { id: 'q', status: 'QUITADO' }] as ResumoEmprestimo[];

describe('fluxo de recebimentos', () => {
  const hoje = dataISO('2026-03-11'); // quarta-feira
  const dados = {
    contratos,
    pagamentos: [pag('2026-03-09', 10000, 3500), pag('2026-03-11', 5000, 1000), pag('2026-02-20', 20000, 7000), pag('2026-03-10', 999, 1, true)],
    parcelas: [parcela('2026-03-11', 4000), parcela('2026-03-16', 6000), parcela('2026-04-02', 8000), parcela('2026-03-01', 7000), parcela('2026-03-20', 5000, 'q')],
  };

  it('semana começa na segunda', () => {
    expect(inicioDaSemana(dataISO('2026-03-11'))).toBe('2026-03-09');
    expect(inicioDaSemana(dataISO('2026-03-15'))).toBe('2026-03-09'); // domingo
    expect(inicioDaSemana(dataISO('2026-03-09'))).toBe('2026-03-09');
  });

  it('diário: 14 dias para trás e 7 para frente; previsão só do que vence de hoje em diante', () => {
    const c = agruparFluxo('DIA', dados, hoje);
    expect(c).toHaveLength(21);
    const dia = (d: string) => c.find((x) => x.inicio === d)!;
    expect(dia('2026-03-11')).toMatchObject({ atual: true, lucro: 1000, principal: 5000, previsto: 4000 });
    expect(dia('2026-03-09')).toMatchObject({ lucro: 3500, principal: 10000, previsto: 0 });
    expect(dia('2026-03-10')).toMatchObject({ lucro: 0, principal: 0 }); // estornado não conta
    expect(dia('2026-03-16')).toMatchObject({ futuro: true, previsto: 6000 });
  });

  it('semanal e mensal somam no período certo', () => {
    const s = agruparFluxo('SEMANA', dados, hoje);
    expect(s).toHaveLength(12);
    expect(s.find((x) => x.atual)).toMatchObject({ inicio: '2026-03-09', fim: '2026-03-15', principal: 15000, lucro: 4500, previsto: 4000, rotuloLongo: '09/03 a 15/03' });
    expect(s.find((x) => x.inicio === '2026-03-16')!.previsto).toBe(6000);

    const m = agruparFluxo('MES', dados, hoje);
    expect(m).toHaveLength(9);
    expect(m.find((x) => x.atual)).toMatchObject({ rotuloLongo: 'mar/2026', principal: 15000, lucro: 4500, previsto: 10000 }); // vencida de 01/03 e contrato quitado ficam fora
    expect(m.find((x) => x.inicio === '2026-02-01')).toMatchObject({ principal: 20000, lucro: 7000 });
    expect(m.find((x) => x.inicio === '2026-04-01')).toMatchObject({ futuro: true, previsto: 8000 });
  });

  it('sem previsão não cria colunas futuras', () => {
    expect(agruparFluxo('ANO', dados, hoje, { previsao: false })).toHaveLength(12);
  });
});
