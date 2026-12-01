import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { adicionarDias, dataISO, hoje } from '@/lib/datas';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import type { Lancamento } from '@/features/caixa/caixa';
import type { Venda } from '@/features/brique/brique';
import type { Pagamento } from '@/features/emprestimos/api';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';
import { gerarCSV, inadimplencia, periodoAnterior, periodoDoAtalho, porCliente, reaisCSV, resultadoDoPeriodo, variacao } from './relatorios';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

function contrato(id: string, extra: Partial<ResumoEmprestimo> = {}): ResumoEmprestimo {
  return {
    id, owner_id: 'dono', numero: 1, cliente_id: 'ana', cliente_nome: 'Ana', cliente_telefone: null, tipo: 'NORMAL', status: 'ATIVO',
    data_emprestimo: '2026-11-05', valor_principal: 100000, taxa_juros: 35, valor_juros: 35000, valor_total: 135000, entrada: 0,
    quantidade_parcelas: 1, periodicidade: 'MENSAL', primeiro_vencimento: '2026-12-05', encerrado_em: null, renegociado_para: null,
    criado_em: '2026-11-05T10:00:00Z', parcelas_pagas: 0, parcelas_abertas: 1, parcelas_atrasadas: 0, proximo_vencimento: null,
    dias_atraso: 0, saldo: 135000, saldo_principal: 100000, encargos: 0, total_devido: 135000, total_recebido: 0, ...extra,
  };
}
function pag(emprestimoId: string, data: string, principal: number, juros: number, extra: Partial<Pagamento> = {}): Pagamento {
  return {
    id: crypto.randomUUID(), emprestimo_id: emprestimoId, data_pagamento: data, principal_pago: principal, juros_contrato_pago: juros, juros_rolagem_pago: 0,
    multa_paga: 0, juros_atraso_pago: 0, estornado_em: null, valor: principal + juros + (extra.multa_paga ?? 0), ...extra,
  } as Pagamento;
}
const lanc = (extra: Partial<Lancamento>) => ({ id: crypto.randomUUID(), tipo: 'SAIDA', categoria: 'DESPESA', valor: 0, data: '2026-11-10', excluido_em: null, ...extra }) as Lancamento;
const venda = (extra: Partial<Venda>) =>
  ({ id: crypto.randomUUID(), status: 'CONCLUIDA', data_venda: '2026-11-15', valor_total: 50000, custo_proporcional: 30000, frete_vendedor: 0, outras_despesas: 0, ...extra }) as Venda;

const NOV = { de: dataISO('2026-11-01'), ate: dataISO('2026-11-30') };

describe('resultado do período', () => {
  const contratos = [
    contrato('a'),
    contrato('b', { cliente_id: 'bia', cliente_nome: 'Bia', data_emprestimo: '2026-10-01' }),
    contrato('p', { cliente_id: 'caio', cliente_nome: 'Caio', status: 'PERDA', encerrado_em: '2026-11-20', valor_principal: 80000, data_emprestimo: '2026-09-01' }),
    contrato('x', { tipo: 'ACORDO', data_emprestimo: '2026-11-25' }),
    contrato('e', { status: 'EM_ANALISE', data_emprestimo: '2026-11-26' }),
  ];
  const pagamentos = [
    pag('b', '2026-11-10', 50000, 17500, { multa_paga: 3000 }),
    pag('b', '2026-11-11', 10000, 1000, { estornado_em: '2026-11-12T00:00:00Z' }),
    pag('p', '2026-10-01', 30000, 10000),
    pag('a', '2026-12-01', 99999, 99999),
  ];
  const lancamentos = [
    lanc({ valor: 5000 }),
    lanc({ valor: 7000, excluido_em: '2026-11-11T00:00:00Z' }),
    lanc({ tipo: 'ENTRADA', categoria: 'ENTRADA_ACORDO', valor: 20000 }),
    lanc({ valor: 1000, data: '2026-10-31' }),
  ];
  const vendas = [venda({}), venda({ status: 'CANCELADA' }), venda({ data_venda: '2026-10-01' })];
  const r = resultadoDoPeriodo({ contratos, pagamentos, lancamentos, vendas }, NOV);

  it('recebido sem estornos e só do período', () => {
    expect(r.recebido).toEqual({ principal: 50000, juros: 17500, multas: 3000, total: 70500, pagamentos: 1 });
  });

  it('dinheiro novo exclui acordo e proposta', () => {
    expect(r.emprestado).toEqual({ valor: 100000, contratos: 1 });
  });

  it('perda = capital não devolvido do contrato baixado no período', () => {
    expect(r.perdas).toEqual({ valor: 50000, contratos: 1 });
  });

  it('lucro líquido = juros + multas + brique − despesas − perdas', () => {
    expect(r.lucroBrique).toBe(20000);
    expect(r.despesas).toBe(5000);
    expect(r.entradasAcordo).toBe(20000);
    expect(r.lucroLiquido).toBe(17500 + 3000 + 20000 - 5000 - 50000);
  });

  it('por cliente: emprestado, recebido, lucro e em aberto', () => {
    const linhas = porCliente(contratos, pagamentos);
    expect(linhas.map((l) => l.nome)).toEqual(['Ana', 'Bia', 'Caio']);
    expect(linhas.find((l) => l.nome === 'Bia')).toMatchObject({ contratos: 1, emprestado: 100000, recebido: 70500, lucro: 20500, emAberto: 135000 });
    // Ana: contrato a + acordo x (acordo não é dinheiro novo); proposta não conta.
    expect(linhas.find((l) => l.nome === 'Ana')).toMatchObject({ contratos: 2, emprestado: 100000, emAberto: 270000 });
  });
});

describe('inadimplência e períodos', () => {
  it('separa por faixa de atraso e calcula a taxa', () => {
    const h = dataISO('2026-11-30');
    const p = (id: string, dias: number, total: number, emp = 'a') =>
      ({ id, emprestimo_id: emp, vencimento: adicionarDias(h, -dias), status: 'EM_ABERTO', saldo: total / 2, total_devido: total }) as unknown as ParcelaSituacao;
    const r = inadimplencia([p('1', 5, 1000), p('2', 15, 1000), p('3', 16, 2000), p('4', 95, 4000), p('5', -3, 2000), p('6', 40, 9999, 'q')], [contrato('a'), contrato('q', { status: 'QUITADO' })], h);
    expect(r.faixas.map((f) => [f.parcelas, f.total])).toEqual([[2, 2000], [1, 2000], [0, 0], [0, 0], [1, 4000]]);
    expect(r.atrasado).toBe(8000);
    expect(r.aReceber).toBe(10000);
    expect(r.taxa).toBe(80);
  });

  it('atalhos de período', () => {
    const h = dataISO('2026-03-15');
    expect(periodoDoAtalho('ESTE_MES', h)).toEqual({ de: '2026-03-01', ate: '2026-03-15' });
    expect(periodoDoAtalho('MES_PASSADO', h)).toEqual({ de: '2026-02-01', ate: '2026-02-28' });
    expect(periodoDoAtalho('ULTIMOS_3', h)).toEqual({ de: '2026-01-01', ate: '2026-03-15' });
    expect(periodoDoAtalho('ESTE_ANO', h)).toEqual({ de: '2026-01-01', ate: '2026-03-15' });
  });

  it('período de comparação e variação', () => {
    const h = dataISO('2026-03-15');
    expect(periodoAnterior(periodoDoAtalho('ESTE_MES', h), 'ESTE_MES')).toEqual({ de: '2026-02-01', ate: '2026-02-15' });
    expect(periodoAnterior(periodoDoAtalho('MES_PASSADO', h), 'MES_PASSADO')).toEqual({ de: '2026-01-01', ate: '2026-01-31' });
    expect(periodoAnterior(periodoDoAtalho('ULTIMOS_3', h), 'ULTIMOS_3')).toEqual({ de: '2025-10-01', ate: '2025-12-15' });
    expect(periodoAnterior(periodoDoAtalho('ESTE_ANO', h), 'ESTE_ANO')).toEqual({ de: '2025-01-01', ate: '2025-03-15' });
    expect(periodoAnterior({ de: dataISO('2026-03-10'), ate: dataISO('2026-03-19') }, 'PERSONALIZADO')).toEqual({ de: '2026-02-28', ate: '2026-03-09' });
    expect(variacao(150, 100)).toBe(50);
    expect(variacao(50, -100)).toBe(150);
    expect(variacao(100, 0)).toBeNull();
  });

  it('CSV para o Excel brasileiro', () => {
    expect(reaisCSV(123456)).toBe('1234,56');
    expect(reaisCSV(-500)).toBe('-5,00');
    expect(gerarCSV([['Nome', 'Valor'], ['Ana; "Bia"', '1,00']])).toBe('﻿Nome;Valor\r\n"Ana; ""Bia""";1,00');
  });
});

describe('tela de relatórios', () => {
  beforeEach(() => {
    supabaseFalso.reiniciar();
    supabaseFalso.sessao = sessaoFalsa();
    const d = hoje();
    supabaseFalso.tabelas.linhas('emprestimos_resumo').push(contrato('a', { data_emprestimo: d, parcelas_atrasadas: 1, dias_atraso: 20, total_devido: 160000 }));
    supabaseFalso.tabelas.linhas('pagamentos').push(pag('a', d, 0, 35000));
    supabaseFalso.tabelas.linhas('lancamentos_caixa').push(lanc({ valor: 5000, data: d }));
    supabaseFalso.tabelas.linhas('parcelas_situacao').push({ id: 'p1', emprestimo_id: 'a', vencimento: adicionarDias(d, -20), status: 'EM_ABERTO', saldo: 135000, total_devido: 160000 });
  });

  it('resultado do mês, clientes e inadimplência', async () => {
    renderizarApp(rotas, '/relatorios');
    expect(await screen.findByLabelText('Lucro líquido')).toHaveTextContent('R$ 300,00');
    expect(screen.getByLabelText('Dinheiro novo emprestado')).toHaveTextContent('R$ 1.000,00');

    await userEvent.click(screen.getByRole('button', { name: 'Por cliente' }));
    const lista = within(screen.getByRole('list', { name: 'Clientes' }));
    expect(lista.getByText('Ana')).toBeInTheDocument();
    expect(lista.getByText('20 dias de atraso')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Inadimplência' }));
    expect(screen.getByLabelText('Taxa de inadimplência')).toHaveTextContent('100%');
    const faixas = within(screen.getByRole('list', { name: 'Inadimplência por faixa' }));
    expect(faixas.getByText('16 a 30 dias').closest('li')).toHaveTextContent('R$ 1.600,00');
    expect(screen.getByText('Crítico')).toBeInTheDocument();
  });
});
