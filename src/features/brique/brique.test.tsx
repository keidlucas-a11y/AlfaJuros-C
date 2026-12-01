import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { adicionarDias, adicionarMeses, hoje } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import { calcularVenda, custoProporcional, lucroDaVenda, resumoBrique, type ParcelaBrique, type Produto, type Venda } from './brique';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

function produto(extra: Partial<Produto> = {}): Produto {
  return {
    id: 'pr1', owner_id: 'dono', codigo: 1, nome: 'iPhone 12', categoria: 'Celular', quantidade: 3, estoque: 3, data_compra: '2026-11-01',
    custo_unitario: 150000, frete: 3000, outras_despesas: 0, custo_total: 453000, preco_venda_alvo: 220000, fornecedor: null, observacoes: null,
    imagem_url: null, status: 'EM_ESTOQUE', criado_em: '2026-11-01T10:00:00Z', atualizado_em: '2026-11-01T10:00:00Z', ...extra,
  };
}

function venda(extra: Partial<Venda> = {}): Venda {
  return {
    id: 'v1', owner_id: 'dono', produto_id: 'pr1', cliente_id: null, cliente_nome: 'João', cliente_telefone: null, quantidade: 1,
    data_venda: '2026-11-10', preco_unitario: 220000, desconto: 0, frete_vendedor: 0, outras_despesas: 0, tipo_pagamento: 'PARCELADO',
    forma: 'PIX', entrada: 20000, taxa_juros: 10, quantidade_parcelas: 2, periodicidade: 'MENSAL', valor_total: 240000,
    custo_proporcional: 151000, observacoes: null, status: 'CONCLUIDA', criado_em: '2026-11-10T10:00:00Z', ...extra,
  };
}

function parcela(extra: Partial<ParcelaBrique>): ParcelaBrique {
  return { id: 'bp1', owner_id: 'dono', venda_id: 'v1', numero: 1, vencimento: '2026-12-10', valor: 110000, pago: 0, status: 'EM_ABERTO', quitada_em: null, ...extra };
}

describe('contas do brique', () => {
  it('venda parcelada: juros sobre o que falta, parcelas com sobra na última', () => {
    const v = calcularVenda({ quantidade: 1, precoUnitario: centavos(220000), desconto: centavos(0), tipo: 'PARCELADO', entrada: centavos(20000), taxa: 10, parcelas: 3 });
    expect(v).toMatchObject({ bruto: 220000, financiado: 200000, juros: 20000, total: 240000 });
    expect(v.parcelas).toEqual([73333, 73333, 73334]);
  });

  it('à vista e erros com a mensagem do banco', () => {
    expect(calcularVenda({ quantidade: 2, precoUnitario: centavos(1000), desconto: centavos(500), tipo: 'A_VISTA', entrada: centavos(0), taxa: 0, parcelas: 0 }).total).toBe(1500);
    expect(() => calcularVenda({ quantidade: 1, precoUnitario: centavos(1000), desconto: centavos(2000), tipo: 'A_VISTA', entrada: centavos(0), taxa: 0, parcelas: 0 })).toThrow(/desconto/);
    expect(() => calcularVenda({ quantidade: 1, precoUnitario: centavos(1000), desconto: centavos(0), tipo: 'PARCELADO', entrada: centavos(1000), taxa: 0, parcelas: 2 })).toThrow(/entrada/);
  });

  it('custo proporcional inclui frete do lote e arredonda como o banco', () => {
    expect(custoProporcional({ custo_total: 453000, quantidade: 3 }, 1)).toBe(151000);
    expect(custoProporcional({ custo_total: 1000, quantidade: 3 }, 1)).toBe(333);
    expect(custoProporcional({ custo_total: 1000, quantidade: 3 }, 2)).toBe(667);
    expect(lucroDaVenda(venda({ frete_vendedor: 2000 }))).toBe(240000 - 151000 - 2000);
  });

  it('resumo: estoque a custo, lucro e a receber (atraso)', () => {
    const r = resumoBrique([produto({ estoque: 2 })], [venda()], [parcela({ vencimento: '2026-11-20', pago: 10000, status: 'PARCIAL' }), parcela({ id: 'bp2', numero: 2, vencimento: '2026-12-20' })], '2026-11-30');
    expect(r).toEqual({ unidadesEmEstoque: 2, custoDoEstoque: 302000, valorAlvoDoEstoque: 440000, vendido: 240000, lucro: 89000, aReceber: 210000, atrasado: 100000 });
  });
});

describe('tela do brique', () => {
  beforeEach(() => {
    supabaseFalso.reiniciar();
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.tabelas.linhas('brique_produtos').push(produto());
  });

  it('vende parcelado para outra pessoa e envia os valores certos', async () => {
    let args: Record<string, unknown> = {};
    supabaseFalso.respostasRpc.vender_brique = (a) => {
      args = a;
      return { data: { venda_id: 'v9', valor_total: 240000 }, error: null };
    };
    renderizarApp(rotas, '/brique');
    const tabela = within(await screen.findByRole('table', { name: 'Produtos' }));
    expect(tabela.getByText('3/3')).toBeInTheDocument();
    expect(tabela.getByText('R$ 1.510,00')).toBeInTheDocument();
    await userEvent.click(tabela.getByRole('button', { name: 'Vender' }));

    const modal = within(await screen.findByRole('dialog', { name: 'Vender iPhone 12' }));
    await userEvent.click(modal.getByRole('button', { name: 'Outra pessoa' }));
    await userEvent.type(modal.getByLabelText(/Nome do comprador/), 'João Lima');
    await userEvent.click(modal.getByRole('button', { name: 'Parcelado' }));
    await userEvent.type(modal.getByLabelText(/^Entrada/), '20000');
    const taxa = modal.getByLabelText(/Juros/);
    await userEvent.clear(taxa);
    await userEvent.type(taxa, '10');

    const resumo = within(modal.getByLabelText('Resumo da venda'));
    expect(resumo.getByText('Total').nextSibling).toHaveTextContent('R$ 2.400,00');
    expect(resumo.getByText('Lucro').nextSibling).toHaveTextContent('R$ 890,00');
    expect(within(modal.getByLabelText('Parcelas da venda')).getAllByRole('listitem')).toHaveLength(2);

    await userEvent.click(modal.getByRole('button', { name: 'Registrar venda' }));
    await waitFor(() =>
      expect(args).toMatchObject({
        p_produto_id: 'pr1', p_quantidade: 1, p_preco_unitario: 220000, p_tipo_pagamento: 'PARCELADO', p_cliente_nome: 'João Lima',
        p_entrada: 20000, p_taxa_juros: 10, p_quantidade_parcelas: 2, p_periodicidade: 'MENSAL', p_primeiro_vencimento: adicionarMeses(hoje(), 1),
      }),
    );
    expect(args).not.toHaveProperty('p_cliente_id');
  });

  it('cadastra produto com custo real por unidade', async () => {
    let args: Record<string, unknown> = {};
    supabaseFalso.respostasRpc.criar_produto_brique = (a) => {
      args = a;
      return { data: { produto_id: 'pr2', codigo: 2 }, error: null };
    };
    renderizarApp(rotas, '/brique');
    await userEvent.click(await screen.findByRole('button', { name: 'Novo produto' }));
    const modal = within(await screen.findByRole('dialog', { name: 'Novo produto' }));
    await userEvent.type(modal.getByLabelText(/^Produto/), 'Fone JBL');
    const qtd = modal.getByLabelText(/Quantidade/);
    await userEvent.clear(qtd);
    await userEvent.type(qtd, '4');
    await userEvent.type(modal.getByLabelText(/Custo por unidade/), '5000');
    await userEvent.type(modal.getByLabelText(/Frete da compra/), '2000');
    expect(modal.getByText('Sai do caixa').nextSibling).toHaveTextContent('R$ 220,00');
    expect(modal.getByText('Custo real por unidade').nextSibling).toHaveTextContent('R$ 55,00');
    await userEvent.click(modal.getByRole('button', { name: 'Cadastrar compra' }));
    await waitFor(() => expect(args).toMatchObject({ p_nome: 'Fone JBL', p_quantidade: 4, p_custo_unitario: 5000, p_frete: 2000, p_data_compra: hoje() }));
  });

  it('a receber: mostra atraso e recebe a parcela', async () => {
    supabaseFalso.tabelas.linhas('brique_vendas').push(venda({ data_venda: adicionarDias(hoje(), -40) }));
    supabaseFalso.tabelas.linhas('brique_parcelas').push(parcela({ vencimento: adicionarDias(hoje(), -5) }));
    let args: Record<string, unknown> = {};
    supabaseFalso.respostasRpc.receber_brique = (a) => {
      args = a;
      return { data: { recebimento_id: 'r1', parcela_quitada: true }, error: null };
    };
    renderizarApp(rotas, '/brique');
    await userEvent.click(await screen.findByRole('button', { name: /A receber \(1\)/ }));
    const lista = within(screen.getByRole('list', { name: 'Parcelas a receber' }));
    expect(lista.getByText('5 dias de atraso')).toBeInTheDocument();
    await userEvent.click(lista.getByRole('button', { name: 'Receber' }));
    const modal = within(await screen.findByRole('dialog', { name: 'Receber parcela 1/2' }));
    await userEvent.click(modal.getByRole('button', { name: 'Receber R$ 1.100,00' }));
    await waitFor(() => expect(args).toMatchObject({ p_parcela_id: 'bp1', p_valor: 110000, p_forma: 'PIX', p_data: hoje() }));
  });
});
