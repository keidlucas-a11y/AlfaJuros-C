// @vitest-environment node
/**
 * Isolamento entre contas: o usuário B nunca vê nem altera nada do usuário A,
 * nem pela tabela, nem pelas RPCs, nem apontando chaves estrangeiras para dados de A.
 */
import { criarBancoLocal, type BancoLocal } from './bancoLocal';
import { chave, criarCliente, criarEmprestimo, pagar, parcelas } from './cenarios';

const TABELAS = [
  'perfis',
  'configuracoes',
  'assinaturas',
  'clientes',
  'emprestimos',
  'parcelas',
  'acordo_origens',
  'pagamentos',
  'brique_produtos',
  'brique_vendas',
  'brique_parcelas',
  'brique_recebimentos',
  'lancamentos_caixa',
  'cobranca_modelos',
  'cobranca_registros',
  'notificacoes',
  'auditoria',
];

let b: BancoLocal;
let a: string;
let intruso: string;
let clienteA: string;
let emprestimoA: string;
let parcelaA: string;
let pagamentoA: string;

beforeAll(async () => {
  b = await criarBancoLocal();
  a = await b.criarUsuario('a@teste.com');
  intruso = await b.criarUsuario('b@teste.com');
  clienteA = await criarCliente(b, a, 'Cliente do A');
  emprestimoA = (await criarEmprestimo(b, a, clienteA)).emprestimo_id;
  const [p] = await parcelas(b, a, emprestimoA);
  parcelaA = p!.id;
  pagamentoA = (await pagar(b, a, parcelaA, 'PARCIAL', '2025-01-20', { p_valor: 1000 })).pagamento_id as string;
  await b.consultar(a, "INSERT INTO notificacoes (tipo, categoria, titulo, mensagem, chave_unica) VALUES ('X', 'SISTEMA', 't', 'm', 'k')");
  await b.consultar(a, "INSERT INTO cobranca_modelos (nome, categoria, mensagem) VALUES ('m', 'PERSONALIZADO', 'oi')");
  await b.consultar(a, "INSERT INTO cobranca_registros (cliente_id, canal) VALUES ($1, 'WHATSAPP')", [clienteA]);
  const outro = await criarEmprestimo(b, a, clienteA);
  await b.rpc(a, 'criar_acordo', {
    p_chave: chave(),
    p_emprestimo_ids: [outro.emprestimo_id],
    p_valor_total: 140000,
    p_entrada: 0,
    p_quantidade_parcelas: 2,
    p_periodicidade: 'MENSAL',
    p_primeiro_vencimento: '2025-03-01',
    p_data: '2025-02-01',
  });
  const prod = await b.rpc<{ produto_id: string }>(a, 'criar_produto_brique', {
    p_chave: chave(),
    p_nome: 'P',
    p_quantidade: 1,
    p_custo_unitario: 100,
  });
  await b.rpc(a, 'vender_brique', {
    p_chave: chave(),
    p_produto_id: prod.produto_id,
    p_quantidade: 1,
    p_preco_unitario: 1000,
    p_tipo_pagamento: 'PARCELADO',
    p_forma: 'PIX',
    p_cliente_id: clienteA,
    p_quantidade_parcelas: 1,
    p_periodicidade: 'MENSAL',
    p_primeiro_vencimento: '2999-01-01',
  });
  const [bp] = await b.consultar<{ id: string }>(a, 'SELECT id FROM brique_parcelas');
  await b.rpc(a, 'receber_brique', { p_chave: chave(), p_parcela_id: bp!.id, p_valor: 100, p_forma: 'PIX' });
}, 60_000);

describe('isolamento entre contas (RLS)', () => {
  it.each(TABELAS)('B não enxerga nenhuma linha de A em %s', async (tabela) => {
    const linhasA = await b.consultar(a, `SELECT 1 FROM ${tabela}`);
    expect(linhasA.length).toBeGreaterThan(0);
    const linhasB = await b.consultar<Record<string, unknown>>(intruso, `SELECT * FROM ${tabela}`);
    const id = tabela === 'perfis' ? 'id' : 'owner_id';
    expect(linhasB.every((l) => l[id] === intruso)).toBe(true);
  });

  it('visitante sem login (anon) não lê nada', async () => {
    for (const tabela of TABELAS) {
      await expect(b.consultar(null, `SELECT 1 FROM ${tabela}`)).rejects.toThrow(/permission denied/);
    }
  });

  it('tabelas internas são inacessíveis até para o dono', async () => {
    for (const tabela of ['operacoes', 'sequencias', 'eventos_webhook']) {
      await expect(b.consultar(a, `SELECT 1 FROM ${tabela}`)).rejects.toThrow(/permission denied/);
    }
  });

  it('B não altera nem apaga dados de A (0 linhas afetadas)', async () => {
    const upd = await b.consultar(intruso, "UPDATE clientes SET nome = 'hackeado' WHERE id = $1 RETURNING id", [clienteA]);
    expect(upd).toHaveLength(0);
    const del = await b.consultar(intruso, 'DELETE FROM clientes WHERE id = $1 RETURNING id', [clienteA]);
    expect(del).toHaveLength(0);
    const [ainda] = await b.consultar<{ nome: string }>(a, 'SELECT nome FROM clientes WHERE id = $1', [clienteA]);
    expect(ainda!.nome).toBe('Cliente do A');
  });

  it('B não consegue gravar linha em nome de A', async () => {
    await expect(b.consultar(intruso, "INSERT INTO clientes (owner_id, nome) VALUES ($1, 'x y')", [a])).rejects.toThrow(/row-level security/);
  });

  it('B não aponta chave estrangeira para dados de A', async () => {
    await expect(
      b.consultar(intruso, "INSERT INTO cobranca_registros (cliente_id, canal) VALUES ($1, 'WHATSAPP')", [clienteA]),
    ).rejects.toThrow(/foreign key/);
  });

  it('ninguém grava direto nas tabelas financeiras (só RPC)', async () => {
    await expect(b.consultar(a, 'UPDATE parcelas SET pago_principal = valor_principal')).rejects.toThrow(/permission denied/);
    await expect(b.consultar(a, 'UPDATE emprestimos SET status = $1', ['QUITADO'])).rejects.toThrow(/permission denied/);
    await expect(b.consultar(a, 'DELETE FROM pagamentos')).rejects.toThrow(/permission denied/);
    await expect(
      b.consultar(a, "INSERT INTO lancamentos_caixa (owner_id, tipo, categoria, valor, data) VALUES ($1, 'ENTRADA', 'APORTE', 1, '2025-01-01')", [a]),
    ).rejects.toThrow(/permission denied/);
    await expect(b.consultar(a, "UPDATE assinaturas SET status = 'ATIVA'")).rejects.toThrow(/permission denied/);
  });

  it('dono edita só os campos permitidos', async () => {
    await b.consultar(a, "UPDATE emprestimos SET observacoes = 'ok' WHERE id = $1", [emprestimoA]);
    await expect(b.consultar(a, 'UPDATE emprestimos SET valor_total = 1 WHERE id = $1', [emprestimoA])).rejects.toThrow(/permission denied/);
  });

  it('B não usa as RPCs nos dados de A', async () => {
    await expect(pagar(b, intruso, parcelaA, 'TOTAL', '2025-02-10')).rejects.toThrow(/não encontrad/);
    await expect(
      b.rpc(intruso, 'estornar_pagamento', { p_chave: chave(), p_pagamento_id: pagamentoA, p_motivo: 'teste' }),
    ).rejects.toThrow(/não encontrad/);
    await expect(b.rpc(intruso, 'baixar_perda', { p_emprestimo_id: emprestimoA, p_motivo: 'teste' })).rejects.toThrow(/não encontrad/);
    await expect(b.rpc(intruso, 'excluir_emprestimo', { p_emprestimo_id: emprestimoA, p_motivo: 'teste' })).rejects.toThrow(/não encontrad/);
    await expect(
      b.rpc(intruso, 'quitar_contrato', { p_chave: chave(), p_emprestimo_id: emprestimoA, p_forma: 'PIX', p_valor_esperado: 0 }),
    ).rejects.toThrow(/não encontrad/);
    await expect(
      b.rpc(intruso, 'criar_acordo', {
        p_chave: chave(),
        p_emprestimo_ids: [emprestimoA],
        p_valor_total: 1000,
        p_entrada: 0,
        p_quantidade_parcelas: 1,
        p_periodicidade: 'MENSAL',
        p_primeiro_vencimento: '2999-01-01',
      }),
    ).rejects.toThrow(/não encontrad/);
  });

  it('a mesma chave de operação usada por B não devolve o resultado de A', async () => {
    const k = chave();
    const r = await b.rpc<Record<string, unknown>>(a, 'lancar_caixa', {
      p_chave: k,
      p_tipo: 'ENTRADA',
      p_categoria: 'APORTE',
      p_valor: 100,
      p_descricao: 'aporte',
    });
    const rB = await b.rpc<Record<string, unknown>>(intruso, 'lancar_caixa', {
      p_chave: k,
      p_tipo: 'ENTRADA',
      p_categoria: 'APORTE',
      p_valor: 100,
      p_descricao: 'aporte',
    });
    expect(rB.lancamento_id).not.toBe(r.lancamento_id);
    expect(rB.repetida).toBeUndefined();
  });

  it('funções internas não são chamáveis pelo app', async () => {
    await expect(b.consultar(a, "SELECT interno.proximo_numero($1, 'emprestimo')", [a])).rejects.toThrow(/permission denied/);
    await expect(b.consultar(a, 'SELECT public.tg_novo_usuario()')).rejects.toThrow();
  });

  it('sem sessão, as RPCs recusam', async () => {
    await expect(
      b.como(null, (tx) => tx.query("SELECT public.lancar_caixa(p_chave => gen_random_uuid(), p_tipo => 'ENTRADA', p_categoria => 'APORTE', p_valor => 1, p_descricao => 'xx')")),
    ).rejects.toThrow(/permission denied/);
  });
});
