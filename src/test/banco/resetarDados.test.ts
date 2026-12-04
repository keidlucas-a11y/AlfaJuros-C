// @vitest-environment node
/**
 * Zerar dados: apaga a operação da conta (clientes, contratos, pagamentos, caixa, brique,
 * cobranças), mantém conta, assinatura, configurações, modelos e histórico, e a numeração
 * volta para o nº 1. Não encosta nos dados de outra conta.
 */
import { criarBancoLocal, type BancoLocal } from './bancoLocal';
import { chave, criarCliente, criarEmprestimo, pagar, parcelas, saldoCaixa } from './cenarios';

const APAGADAS = [
  'clientes', 'emprestimos', 'parcelas', 'acordo_origens', 'pagamentos',
  'brique_produtos', 'brique_vendas', 'brique_parcelas', 'brique_recebimentos',
  'lancamentos_caixa', 'cobranca_registros', 'notificacoes',
];

let b: BancoLocal;
let dono: string;
let outro: string;

async function contar(usuario: string, tabela: string): Promise<number> {
  const [r] = await b.consultar<{ n: number }>(usuario, `SELECT count(*)::int AS n FROM ${tabela}`);
  return r!.n;
}

/** Conta com um pouco de tudo: cliente, contrato pago em parte, caixa, brique vendido parcelado, cobrança. */
async function popular(usuario: string, nome: string) {
  const cliente = await criarCliente(b, usuario, nome);
  const e = await criarEmprestimo(b, usuario, cliente);
  const [p1] = await parcelas(b, usuario, e.emprestimo_id);
  await pagar(b, usuario, p1!.id, 'PARCIAL', '2025-01-20', { p_valor: 1000 });
  await b.rpc(usuario, 'lancar_caixa', { p_chave: chave(), p_tipo: 'ENTRADA', p_categoria: 'APORTE', p_valor: 500000, p_descricao: 'Aporte' });
  const prod = await b.rpc<{ produto_id: string }>(usuario, 'criar_produto_brique', {
    p_chave: chave(), p_nome: 'Celular', p_quantidade: 2, p_custo_unitario: 50000, p_data_compra: '2025-01-05',
  });
  await b.rpc(usuario, 'vender_brique', {
    p_chave: chave(), p_produto_id: prod.produto_id, p_quantidade: 1, p_preco_unitario: 80000,
    p_tipo_pagamento: 'PARCELADO', p_forma: 'PIX', p_cliente_id: cliente, p_data: '2025-01-10',
    p_entrada: 10000, p_quantidade_parcelas: 2, p_periodicidade: 'MENSAL', p_primeiro_vencimento: '2025-02-10',
  });
  const [bp] = await b.consultar<{ id: string; valor: number }>(usuario, "SELECT id, valor FROM brique_parcelas WHERE status = 'EM_ABERTO' ORDER BY numero LIMIT 1");
  await b.rpc(usuario, 'receber_brique', { p_chave: chave(), p_parcela_id: bp!.id, p_valor: bp!.valor, p_forma: 'PIX', p_data: '2025-02-10' });
  await b.consultar(usuario, "INSERT INTO cobranca_registros (owner_id, cliente_id, canal, mensagem) VALUES ($1, $2, 'WHATSAPP', 'Oi')", [usuario, cliente]);
  return { cliente, numero: e.numero };
}

beforeAll(async () => {
  b = await criarBancoLocal();
  dono = await b.criarUsuario('dono@teste.com');
  outro = await b.criarUsuario('outro@teste.com');
}, 60_000);

it('apaga toda a operação da conta, mantém o resto e recomeça a numeração', async () => {
  await popular(dono, 'Ana');
  await popular(dono, 'Bruno');
  await b.consultar(dono, "UPDATE configuracoes SET empresa_nome = 'Minha Empresa', pix = $1", [JSON.stringify({ chave: 'pix@teste.com' })]);
  await b.consultar(dono, "INSERT INTO cobranca_modelos (owner_id, nome, categoria, mensagem) VALUES ($1, 'Meu modelo', 'PERSONALIZADO', 'Olá {nome}')", [dono]);
  await b.consultar(dono, "UPDATE perfis SET nome = 'Lucas'");
  for (const t of APAGADAS.filter((t) => t !== 'notificacoes' && t !== 'acordo_origens')) {
    expect(await contar(dono, t), `${t} antes`).toBeGreaterThan(0);
  }
  const assinaturaAntes = await b.consultar(dono, 'SELECT * FROM assinaturas');
  const auditoriaAntes = await contar(dono, 'auditoria');

  const r = await b.rpc<{ apagado: Record<string, number> }>(dono, 'resetar_dados', { p_chave: chave() });
  expect(r.apagado).toMatchObject({ clientes: 2, emprestimos: 2, lancamentos_caixa: expect.any(Number) });

  for (const t of APAGADAS) expect(await contar(dono, t), `${t} depois`).toBe(0);
  expect(await saldoCaixa(b, dono)).toBe(0);

  // Fica: configurações, modelos, perfil, assinatura e histórico (com o reset registrado).
  const [cfg] = await b.consultar<{ empresa_nome: string; pix: { chave: string } }>(dono, 'SELECT empresa_nome, pix FROM configuracoes');
  expect(cfg).toMatchObject({ empresa_nome: 'Minha Empresa', pix: { chave: 'pix@teste.com' } });
  expect(await contar(dono, "cobranca_modelos WHERE nome = 'Meu modelo'")).toBe(1);
  expect((await b.consultar<{ nome: string }>(dono, 'SELECT nome FROM perfis'))[0]!.nome).toBe('Lucas');
  expect(await b.consultar(dono, 'SELECT * FROM assinaturas')).toEqual(assinaturaAntes);
  expect(await contar(dono, 'auditoria')).toBeGreaterThan(auditoriaAntes);
  expect(await contar(dono, "auditoria WHERE operacao = 'resetar_dados'")).toBeGreaterThan(0);

  // Recomeça do nº 1 e o sistema continua funcionando normalmente.
  const depois = await popular(dono, 'Carla');
  expect(depois.numero).toBe(1);
  const [pg] = await b.consultar<{ recibo: number }>(dono, 'SELECT recibo FROM pagamentos');
  expect(pg!.recibo).toBe(1);
});

it('não encosta nos dados de outra conta', async () => {
  await popular(outro, 'Cliente do outro');
  const antes = await Promise.all(APAGADAS.map((t) => contar(outro, t)));
  await b.rpc(dono, 'resetar_dados', { p_chave: chave() });
  expect(await Promise.all(APAGADAS.map((t) => contar(outro, t)))).toEqual(antes);
  expect(await contar(outro, 'clientes')).toBe(1);
});

it('clique duplo (mesma chave) não apaga de novo o que foi criado depois', async () => {
  const k = chave();
  await b.rpc(dono, 'resetar_dados', { p_chave: k });
  await criarCliente(b, dono, 'Depois do reset');
  const r = await b.rpc<{ repetida?: boolean }>(dono, 'resetar_dados', { p_chave: k });
  expect(r.repetida).toBe(true);
  expect(await contar(dono, 'clientes')).toBe(1);
});

it('conta vazia: zera sem erro', async () => {
  const novo = await b.criarUsuario('vazio@teste.com');
  const r = await b.rpc<{ apagado: Record<string, number> }>(novo, 'resetar_dados', { p_chave: chave() });
  expect(Object.values(r.apagado).every((n) => n === 0)).toBe(true);
});

it('anônimo não pode chamar', async () => {
  await expect(b.consultar(null, 'SELECT public.resetar_dados(gen_random_uuid())')).rejects.toThrow(/permission denied/);
});
