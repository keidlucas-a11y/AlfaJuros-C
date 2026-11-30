// @vitest-environment node
import { criarBancoLocal, type BancoLocal } from './bancoLocal';
import { chave, criarCliente, criarEmprestimo, pagar, parcelas, saldoCaixa, statusEmprestimo } from './cenarios';

let b: BancoLocal;
let usuario: string;
let cliente: string;

beforeAll(async () => {
  b = await criarBancoLocal();
}, 60_000);

beforeEach(async () => {
  usuario = await b.criarUsuario(`${crypto.randomUUID()}@teste.com`);
  cliente = await criarCliente(b, usuario);
});

describe('cadastro de usuário', () => {
  it('cria perfil, configurações padrão (35%, R$ 10/dia) e teste de 5 dias', async () => {
    const [cfg] = await b.consultar<Record<string, unknown>>(usuario, 'SELECT * FROM configuracoes');
    expect(Number(cfg!.taxa_juros_padrao)).toBe(35);
    expect(cfg!.multa_tipo_padrao).toBe('VALOR');
    expect(Number(cfg!.multa_valor_padrao)).toBe(1000);
    const [ass] = await b.consultar<{ status: string }>(usuario, 'SELECT status FROM assinaturas');
    expect(ass!.status).toBe('TESTE');
    const perfis = await b.consultar(usuario, 'SELECT * FROM perfis');
    expect(perfis).toHaveLength(1);
  });
});

describe('criar_emprestimo', () => {
  it('gera parcelas cuja soma é o total do contrato e lança a saída no caixa', async () => {
    const { emprestimo_id, numero } = await criarEmprestimo(b, usuario, cliente, { valor: 100001, taxa: 33.3333, parcelas: 7 });
    expect(numero).toBe(1);
    const ps = await parcelas(b, usuario, emprestimo_id);
    const [emp] = await b.consultar<{ valor_total: number; valor_juros: number }>(usuario, 'SELECT valor_total, valor_juros FROM emprestimos');
    expect(ps).toHaveLength(7);
    expect(ps.reduce((a, p) => a + p.valor, 0)).toBe(emp!.valor_total);
    expect(ps.reduce((a, p) => a + p.valor_principal, 0)).toBe(100001);
    expect(await saldoCaixa(b, usuario)).toBe(-100001);
  });

  it('R$ 1.000 a 35% em 3 parcelas mensais: 3 × R$ 450, vencimentos sem escorregar o dia', async () => {
    const { emprestimo_id } = await criarEmprestimo(b, usuario, cliente, { parcelas: 3, primeiroVencimento: '2025-01-31' });
    const ps = await parcelas(b, usuario, emprestimo_id);
    expect(ps.map((p) => p.valor)).toEqual([45000, 45000, 45000]);
    expect(ps.map((p) => p.vencimento)).toEqual(['2025-01-31', '2025-02-28', '2025-03-31']);
  });

  it('é idempotente: a mesma chave não cria dois contratos', async () => {
    const args = {
      p_chave: chave(),
      p_cliente_id: cliente,
      p_valor: 50000,
      p_taxa: 35,
      p_quantidade_parcelas: 1,
      p_periodicidade: 'MENSAL',
      p_data_emprestimo: '2025-01-10',
      p_primeiro_vencimento: '2025-02-10',
    };
    const r1 = await b.rpc<Record<string, unknown>>(usuario, 'criar_emprestimo', args);
    const r2 = await b.rpc<Record<string, unknown>>(usuario, 'criar_emprestimo', args);
    expect(r2.emprestimo_id).toBe(r1.emprestimo_id);
    expect(r2.repetida).toBe(true);
    expect(await b.consultar(usuario, 'SELECT id FROM emprestimos')).toHaveLength(1);
    expect(await saldoCaixa(b, usuario)).toBe(-50000);
  });

  it('usa a taxa do contrato como juros de atraso quando não há padrão', async () => {
    const { emprestimo_id } = await criarEmprestimo(b, usuario, cliente, { taxa: 30 });
    const [e] = await b.consultar<{ juros_atraso_percentual: string }>(usuario, 'SELECT juros_atraso_percentual FROM emprestimos WHERE id = $1', [
      emprestimo_id,
    ]);
    expect(Number(e!.juros_atraso_percentual)).toBe(30);
  });

  it('recusa data no futuro e cliente de outro usuário', async () => {
    await expect(criarEmprestimo(b, usuario, cliente, { data: '2999-01-01', primeiroVencimento: '2999-02-01' })).rejects.toThrow(/futuro/);
    const outro = await b.criarUsuario('outro@teste.com');
    await expect(criarEmprestimo(b, outro, cliente)).rejects.toThrow(/Cliente não encontrado/);
  });
});

describe('registrar_pagamento', () => {
  it('TOTAL em dia quita a parcela e o contrato', async () => {
    const { emprestimo_id } = await criarEmprestimo(b, usuario, cliente);
    const [p] = await parcelas(b, usuario, emprestimo_id);
    const r = await pagar(b, usuario, p!.id, 'TOTAL', '2025-02-10', { p_valor: 135000 });
    expect(r.valor).toBe(135000);
    expect(r.contrato_quitado).toBe(true);
    expect(await statusEmprestimo(b, usuario, emprestimo_id)).toBe('QUITADO');
    expect(await saldoCaixa(b, usuario)).toBe(35000);
  });

  it('TOTAL com 45 dias de atraso: (1.350 + 450) × 1,35 = R$ 2.430', async () => {
    const { emprestimo_id } = await criarEmprestimo(b, usuario, cliente);
    const [p] = await parcelas(b, usuario, emprestimo_id);
    const r = await pagar(b, usuario, p!.id, 'TOTAL', '2025-03-27');
    expect(r.dias_atraso).toBe(45);
    expect(r.multa_paga).toBe(45000);
    expect(r.juros_atraso_pago).toBe(63000);
    expect(r.valor).toBe(243000);
  });

  it('valor diferente do devido é recusado e nada é gravado', async () => {
    const { emprestimo_id } = await criarEmprestimo(b, usuario, cliente);
    const [p] = await parcelas(b, usuario, emprestimo_id);
    await expect(pagar(b, usuario, p!.id, 'TOTAL', '2025-03-27', { p_valor: 135000 })).rejects.toMatchObject({
      hint: 'VALOR_DIVERGENTE',
      detail: '243000',
    });
    expect(await b.consultar(usuario, 'SELECT id FROM pagamentos')).toHaveLength(0);
  });

  it('JUROS (rolagem): vencimento +1 mês e o período pago não é cobrado de novo', async () => {
    const { emprestimo_id } = await criarEmprestimo(b, usuario, cliente);
    const [p] = await parcelas(b, usuario, emprestimo_id);
    const r = await pagar(b, usuario, p!.id, 'JUROS', '2025-03-27');
    expect(r.valor).toBe(45000 + 63000 + 35000);
    const [depois] = await parcelas(b, usuario, emprestimo_id);
    expect(depois!.vencimento).toBe('2025-03-10');
    expect(depois!.rolagens).toBe(1);
    expect(depois!.encargos_desde).toBe('2025-03-27');
    expect(depois!.pago_juros + depois!.pago_principal).toBe(0);
    // No dia seguinte: só 1 dia de multa (B26 corrigido sem zerar o histórico).
    const r2 = await pagar(b, usuario, p!.id, 'TOTAL', '2025-03-28');
    expect(r2.multa_paga).toBe(1000);
    expect(r2.valor).toBe(135000 + 1000);
    const [hist] = await b.consultar<{ multa_paga_total: number }>(usuario, 'SELECT multa_paga_total FROM parcelas WHERE id = $1', [p!.id]);
    expect(hist!.multa_paga_total).toBe(45000 + 1000);
  });

  it('PARCIAL abate multa → juros de atraso → juros → principal', async () => {
    const { emprestimo_id } = await criarEmprestimo(b, usuario, cliente);
    const [p] = await parcelas(b, usuario, emprestimo_id);
    const r = await pagar(b, usuario, p!.id, 'PARCIAL', '2025-03-27', { p_valor: 150000 });
    expect(r).toMatchObject({ multa_paga: 45000, juros_atraso_pago: 63000, juros_contrato_pago: 35000, principal_pago: 7000 });
    const [depois] = await parcelas(b, usuario, emprestimo_id);
    expect(depois!.status).toBe('PARCIAL');
    expect(depois!.pago_principal).toBe(7000);
  });

  it('isenções ficam registradas e não entram no caixa', async () => {
    const { emprestimo_id } = await criarEmprestimo(b, usuario, cliente);
    const [p] = await parcelas(b, usuario, emprestimo_id);
    const r = await pagar(b, usuario, p!.id, 'TOTAL', '2025-03-27', { p_isentar_multa: true, p_isentar_juros: true });
    expect(r).toMatchObject({ valor: 135000, multa_isenta: 45000, juros_isento: 63000 });
    expect(await saldoCaixa(b, usuario)).toBe(35000);
  });

  it('recusa pagamento em parcela quitada, data futura e data anterior ao último pagamento', async () => {
    const { emprestimo_id } = await criarEmprestimo(b, usuario, cliente, { parcelas: 2 });
    const [p1, p2] = await parcelas(b, usuario, emprestimo_id);
    await pagar(b, usuario, p1!.id, 'TOTAL', '2025-02-10');
    await expect(pagar(b, usuario, p1!.id, 'TOTAL', '2025-02-11')).rejects.toThrow(/já está quitada/);
    await expect(pagar(b, usuario, p2!.id, 'TOTAL', '2999-01-01')).rejects.toThrow(/futuro/);
    await pagar(b, usuario, p2!.id, 'PARCIAL', '2025-02-20', { p_valor: 1000 });
    await expect(pagar(b, usuario, p2!.id, 'PARCIAL', '2025-02-19', { p_valor: 1000 })).rejects.toThrow(/anterior/);
  });
});

describe('estornar_pagamento', () => {
  it('devolve a parcela ao estado anterior, reabre o contrato e lança saída no caixa', async () => {
    const { emprestimo_id } = await criarEmprestimo(b, usuario, cliente);
    const [antes] = await parcelas(b, usuario, emprestimo_id);
    const r = await pagar(b, usuario, antes!.id, 'JUROS', '2025-03-27');
    await expect(b.rpc(usuario, 'estornar_pagamento', { p_chave: chave(), p_pagamento_id: r.pagamento_id, p_motivo: '' })).rejects.toThrow(
      /motivo/,
    );
    await b.rpc(usuario, 'estornar_pagamento', { p_chave: chave(), p_pagamento_id: r.pagamento_id, p_motivo: 'Lançado errado' });
    const [depois] = await parcelas(b, usuario, emprestimo_id);
    expect(depois).toEqual(antes);
    expect(await saldoCaixa(b, usuario)).toBe(-100000);
  });

  it('só o pagamento mais recente da parcela pode ser estornado', async () => {
    const { emprestimo_id } = await criarEmprestimo(b, usuario, cliente);
    const [p] = await parcelas(b, usuario, emprestimo_id);
    const r1 = await pagar(b, usuario, p!.id, 'PARCIAL', '2025-02-01', { p_valor: 10000 });
    const r2 = await pagar(b, usuario, p!.id, 'TOTAL', '2025-02-05');
    expect(await statusEmprestimo(b, usuario, emprestimo_id)).toBe('QUITADO');
    await expect(
      b.rpc(usuario, 'estornar_pagamento', { p_chave: chave(), p_pagamento_id: r1.pagamento_id, p_motivo: 'teste' }),
    ).rejects.toMatchObject({ hint: 'NAO_E_O_ULTIMO' });
    await b.rpc(usuario, 'estornar_pagamento', { p_chave: chave(), p_pagamento_id: r2.pagamento_id, p_motivo: 'teste' });
    expect(await statusEmprestimo(b, usuario, emprestimo_id)).toBe('ATIVO');
  });
});

describe('quitar_contrato', () => {
  it('quita todas as parcelas com desconto (abate juros antes do principal)', async () => {
    const { emprestimo_id } = await criarEmprestimo(b, usuario, cliente, { parcelas: 3, primeiroVencimento: '2025-02-10' });
    await expect(
      b.rpc(usuario, 'quitar_contrato', { p_chave: chave(), p_emprestimo_id: emprestimo_id, p_forma: 'PIX', p_valor_esperado: 1, p_data: '2025-01-20' }),
    ).rejects.toMatchObject({ hint: 'VALOR_DIVERGENTE', detail: '135000' });
    const r = await b.rpc<Record<string, unknown>>(usuario, 'quitar_contrato', {
      p_chave: chave(),
      p_emprestimo_id: emprestimo_id,
      p_forma: 'PIX',
      p_valor_esperado: 135000 - 20000,
      p_desconto: 20000,
      p_data: '2025-01-20',
    });
    expect(r.valor).toBe(115000);
    expect(await statusEmprestimo(b, usuario, emprestimo_id)).toBe('QUITADO');
    const [soma] = await b.consultar<{ juros: number; principal: number; desconto: number }>(
      usuario,
      'SELECT sum(juros_contrato_pago)::int AS juros, sum(principal_pago)::int AS principal, sum(desconto)::int AS desconto FROM pagamentos',
    );
    expect(soma).toEqual({ juros: 15000, principal: 100000, desconto: 20000 });
  });
});

describe('criar_acordo', () => {
  it('substitui os contratos pelo acordo, cancela as parcelas antigas e lança a entrada', async () => {
    const a = await criarEmprestimo(b, usuario, cliente);
    const c = await criarEmprestimo(b, usuario, cliente, { valor: 50000 });
    const r = await b.rpc<Record<string, unknown>>(usuario, 'criar_acordo', {
      p_chave: chave(),
      p_emprestimo_ids: [a.emprestimo_id, c.emprestimo_id],
      p_valor_total: 200000,
      p_entrada: 20000,
      p_quantidade_parcelas: 4,
      p_periodicidade: 'MENSAL',
      p_primeiro_vencimento: '2025-03-01',
      p_data: '2025-02-10',
    });
    expect(r.divida_original).toBe(135000 + 67500);
    expect(await statusEmprestimo(b, usuario, a.emprestimo_id)).toBe('RENEGOCIADO');
    const antigas = await parcelas(b, usuario, a.emprestimo_id);
    expect(antigas.every((p) => p.status === 'CANCELADA')).toBe(true);
    const novas = await parcelas(b, usuario, r.emprestimo_id as string);
    expect(novas.reduce((s, p) => s + p.valor, 0)).toBe(180000);
    expect(novas.reduce((s, p) => s + p.valor_principal, 0)).toBe(150000);
    expect(await saldoCaixa(b, usuario)).toBe(-150000 + 20000);
  });

  it('recusa contratos de clientes diferentes', async () => {
    const outroCliente = await criarCliente(b, usuario, 'Outro');
    const a = await criarEmprestimo(b, usuario, cliente);
    const c = await criarEmprestimo(b, usuario, outroCliente);
    await expect(
      b.rpc(usuario, 'criar_acordo', {
        p_chave: chave(),
        p_emprestimo_ids: [a.emprestimo_id, c.emprestimo_id],
        p_valor_total: 200000,
        p_entrada: 0,
        p_quantidade_parcelas: 2,
        p_periodicidade: 'MENSAL',
        p_primeiro_vencimento: '2025-03-01',
        p_data: '2025-02-10',
      }),
    ).rejects.toThrow(/mesmo cliente/);
  });
});

describe('encerramentos', () => {
  it('excluir: bloqueado com pagamento; sem pagamento some do caixa', async () => {
    const pago = await criarEmprestimo(b, usuario, cliente);
    const [p] = await parcelas(b, usuario, pago.emprestimo_id);
    await pagar(b, usuario, p!.id, 'PARCIAL', '2025-01-20', { p_valor: 1000 });
    await expect(b.rpc(usuario, 'excluir_emprestimo', { p_emprestimo_id: pago.emprestimo_id, p_motivo: 'engano' })).rejects.toMatchObject({
      hint: 'TEM_PAGAMENTOS',
    });
    const errado = await criarEmprestimo(b, usuario, cliente, { valor: 70000 });
    const saldoAntes = await saldoCaixa(b, usuario);
    await b.rpc(usuario, 'excluir_emprestimo', { p_emprestimo_id: errado.emprestimo_id, p_motivo: 'engano' });
    expect(await saldoCaixa(b, usuario)).toBe(saldoAntes + 70000);
  });

  it('baixar como perda e proposta aprovada/rejeitada', async () => {
    const e = await criarEmprestimo(b, usuario, cliente);
    await b.rpc(usuario, 'baixar_perda', { p_emprestimo_id: e.emprestimo_id, p_motivo: 'Cliente sumiu', p_data: '2025-06-01' });
    expect(await statusEmprestimo(b, usuario, e.emprestimo_id)).toBe('PERDA');

    const proposta = await criarEmprestimo(b, usuario, cliente, { extra: { p_em_analise: true } });
    const caixaAntes = await saldoCaixa(b, usuario);
    await b.rpc(usuario, 'aprovar_emprestimo', { p_chave: chave(), p_emprestimo_id: proposta.emprestimo_id });
    expect(await saldoCaixa(b, usuario)).toBe(caixaAntes - 100000);

    const recusada = await criarEmprestimo(b, usuario, cliente, { extra: { p_em_analise: true } });
    await b.rpc(usuario, 'rejeitar_emprestimo', { p_emprestimo_id: recusada.emprestimo_id, p_motivo: 'Renda insuficiente' });
    expect(await statusEmprestimo(b, usuario, recusada.emprestimo_id)).toBe('REJEITADO');
  });
});

describe('caixa', () => {
  it('lançamento manual entra e pode ser excluído; automático não', async () => {
    const r = await b.rpc<{ lancamento_id: string }>(usuario, 'lancar_caixa', {
      p_chave: chave(),
      p_tipo: 'ENTRADA',
      p_categoria: 'APORTE',
      p_valor: 500000,
      p_descricao: 'Aporte inicial',
      p_data: '2025-01-01',
    });
    expect(await saldoCaixa(b, usuario)).toBe(500000);
    await b.rpc(usuario, 'excluir_lancamento', { p_lancamento_id: r.lancamento_id, p_motivo: 'duplicado' });
    expect(await saldoCaixa(b, usuario)).toBe(0);
    await criarEmprestimo(b, usuario, cliente);
    const [auto] = await b.consultar<{ id: string }>(usuario, 'SELECT id FROM lancamentos_caixa WHERE automatico');
    await expect(b.rpc(usuario, 'excluir_lancamento', { p_lancamento_id: auto!.id, p_motivo: 'teste' })).rejects.toMatchObject({
      hint: 'AUTOMATICO',
    });
    await expect(
      b.rpc(usuario, 'lancar_caixa', { p_chave: chave(), p_tipo: 'ENTRADA', p_categoria: 'DESPESA', p_valor: 1, p_descricao: 'x y' }),
    ).rejects.toThrow(/inválidos/);
  });
});

describe('brique', () => {
  it('compra, venda parcelada com juros e recebimento', async () => {
    const prod = await b.rpc<{ produto_id: string }>(usuario, 'criar_produto_brique', {
      p_chave: chave(),
      p_nome: 'Celular',
      p_quantidade: 2,
      p_custo_unitario: 50000,
      p_frete: 2000,
      p_data_compra: '2025-01-05',
    });
    expect(await saldoCaixa(b, usuario)).toBe(-102000);
    const venda = await b.rpc<{ venda_id: string; valor_total: number }>(usuario, 'vender_brique', {
      p_chave: chave(),
      p_produto_id: prod.produto_id,
      p_quantidade: 1,
      p_preco_unitario: 90000,
      p_tipo_pagamento: 'PARCELADO',
      p_forma: 'PIX',
      p_cliente_nome: 'Comprador',
      p_data: '2025-01-10',
      p_entrada: 10000,
      p_taxa_juros: 10,
      p_quantidade_parcelas: 3,
      p_periodicidade: 'MENSAL',
      p_primeiro_vencimento: '2025-02-10',
    });
    expect(venda.valor_total).toBe(90000 + 8000);
    const ps = await b.consultar<{ id: string; valor: number }>(usuario, 'SELECT id, valor FROM brique_parcelas ORDER BY numero');
    expect(ps.reduce((s, p) => s + p.valor, 0)).toBe(88000);
    const [prodDepois] = await b.consultar<{ estoque: number; status: string }>(usuario, 'SELECT estoque, status FROM brique_produtos');
    expect(prodDepois).toEqual({ estoque: 1, status: 'PARCIALMENTE_VENDIDO' });
    await b.rpc(usuario, 'receber_brique', { p_chave: chave(), p_parcela_id: ps[0]!.id, p_valor: ps[0]!.valor, p_forma: 'PIX', p_data: '2025-02-10' });
    expect(await saldoCaixa(b, usuario)).toBe(-102000 + 10000 + ps[0]!.valor);
    await expect(
      b.rpc(usuario, 'vender_brique', {
        p_chave: chave(),
        p_produto_id: prod.produto_id,
        p_quantidade: 5,
        p_preco_unitario: 1,
        p_tipo_pagamento: 'A_VISTA',
        p_forma: 'PIX',
        p_cliente_nome: 'X',
      }),
    ).rejects.toMatchObject({ hint: 'SEM_ESTOQUE' });
  });
});

describe('auditoria', () => {
  it('registra as alterações com o nome da operação', async () => {
    const { emprestimo_id } = await criarEmprestimo(b, usuario, cliente);
    const [p] = await parcelas(b, usuario, emprestimo_id);
    await pagar(b, usuario, p!.id, 'TOTAL', '2025-02-10');
    const linhas = await b.consultar<{ tabela: string; acao: string; operacao: string | null }>(
      usuario,
      "SELECT tabela, acao, operacao FROM auditoria WHERE tabela = 'pagamentos'",
    );
    expect(linhas).toEqual([{ tabela: 'pagamentos', acao: 'INSERT', operacao: 'registrar_pagamento' }]);
    await expect(b.consultar(usuario, 'DELETE FROM auditoria')).rejects.toThrow(/permission denied/);
  });
});
