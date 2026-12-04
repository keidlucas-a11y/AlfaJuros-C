// @vitest-environment node
/**
 * Informar o lucro de um contrato cadastrado com 0%: o cliente continua pagando o mesmo,
 * o lucro entra primeiro (enche a 1ª parcela, depois a 2ª...), os pagamentos já feitos passam
 * a mostrar o lucro deles e a saída do caixa vira o valor emprestado. Estorno continua funcionando.
 */
import { criarBancoLocal, type BancoLocal } from './bancoLocal';
import { chave, criarCliente, criarEmprestimo, pagar, parcelas, saldoCaixa } from './cenarios';

let b: BancoLocal;
let dono: string;
let outro: string;

interface Pg { id: string; juros_contrato_pago: number; principal_pago: number; valor: number }
const pagamentosDo = (id: string) =>
  b.consultar<Pg>(dono, 'SELECT id, juros_contrato_pago, principal_pago, valor FROM pagamentos WHERE emprestimo_id = $1 AND estornado_em IS NULL ORDER BY recibo', [id]);

const definir = (usuario: string, id: string, lucro: number) =>
  b.rpc<{ valor_principal: number; valor_juros: number; taxa_juros: number; lucro_ja_recebido: number }>(
    usuario, 'definir_lucro_emprestimo', { p_chave: chave(), p_emprestimo_id: id, p_lucro: lucro });

beforeAll(async () => {
  b = await criarBancoLocal();
  dono = await b.criarUsuario('dono@teste.com');
  outro = await b.criarUsuario('outro@teste.com');
}, 60_000);

it('exemplo do Lucas: deve R$ 1.000 em 5× de R$ 200 a 0%, lucro R$ 200 → a 1ª parcela é toda lucro', async () => {
  const cliente = await criarCliente(b, dono, 'Pessoa');
  const { emprestimo_id } = await criarEmprestimo(b, dono, cliente, { valor: 100000, taxa: 0, parcelas: 5 });
  const caixaAntes = await saldoCaixa(b, dono);
  const [p1] = await parcelas(b, dono, emprestimo_id);
  await pagar(b, dono, p1!.id, 'TOTAL', '2025-02-10');
  expect((await pagamentosDo(emprestimo_id)).map((p) => p.juros_contrato_pago)).toEqual([0]);

  const r = await definir(dono, emprestimo_id, 20000);
  expect(r).toMatchObject({ valor_principal: 80000, valor_juros: 20000, lucro_ja_recebido: 20000 });
  expect(Number(r.taxa_juros)).toBe(25);

  const [e] = await b.consultar<{ valor_principal: number; valor_juros: number; valor_total: number }>(
    dono, 'SELECT valor_principal, valor_juros, valor_total FROM emprestimos WHERE id = $1', [emprestimo_id]);
  expect(e).toMatchObject({ valor_principal: 80000, valor_juros: 20000, valor_total: 100000 });

  // Parcelas continuam de R$ 200; a 1ª é toda lucro, as outras só capital.
  const ps = await parcelas(b, dono, emprestimo_id);
  expect(ps.map((p) => [p.valor, p.valor_juros])).toEqual([[20000, 20000], [20000, 0], [20000, 0], [20000, 0], [20000, 0]]);
  expect(ps[0]).toMatchObject({ pago_juros: 20000, pago_principal: 0, status: 'PAGA' });
  expect((await pagamentosDo(emprestimo_id)).map((p) => [p.valor, p.juros_contrato_pago, p.principal_pago])).toEqual([[20000, 20000, 0]]);

  // Caixa: a saída do empréstimo virou R$ 800 (R$ 200 a menos), mais os R$ 200 recebidos.
  expect(await saldoCaixa(b, dono)).toBe(caixaAntes + 20000 + 20000);

  const r2 = await pagar(b, dono, ps[1]!.id, 'TOTAL', '2025-03-10');
  expect(r2).toMatchObject({ valor: 20000, juros_contrato_pago: 0, principal_pago: 20000 });
});

it('lucro maior que uma parcela continua na próxima; pagamento parcial e estorno ficam certos', async () => {
  const cliente = await criarCliente(b, dono, 'Andrea');
  const { emprestimo_id } = await criarEmprestimo(b, dono, cliente, { valor: 130000, taxa: 0, parcelas: 5 });
  const [p1, p2] = await parcelas(b, dono, emprestimo_id);
  await pagar(b, dono, p1!.id, 'TOTAL', '2025-02-10');
  await pagar(b, dono, p2!.id, 'PARCIAL', '2025-02-12', { p_valor: 10000 });

  const r = await definir(dono, emprestimo_id, 30000);
  expect(r).toMatchObject({ valor_principal: 100000, lucro_ja_recebido: 30000 });
  const ps = await parcelas(b, dono, emprestimo_id);
  expect(ps.map((p) => p.valor_juros)).toEqual([26000, 4000, 0, 0, 0]);
  expect(ps.reduce((s, p) => s + p.valor_principal, 0)).toBe(100000);
  for (const p of ps) expect(p.valor_juros + p.valor_principal).toBe(p.valor);
  expect(ps[1]).toMatchObject({ pago_juros: 4000, pago_principal: 6000, status: 'PARCIAL' });
  expect((await pagamentosDo(emprestimo_id)).map((p) => [p.juros_contrato_pago, p.principal_pago])).toEqual([[26000, 0], [4000, 6000]]);

  const r2 = await pagar(b, dono, ps[1]!.id, 'TOTAL', '2025-03-10');
  expect(r2).toMatchObject({ valor: 16000, juros_contrato_pago: 0, principal_pago: 16000 });

  // Estorno dos dois pagamentos da parcela 2 (do mais novo para o mais antigo) volta exato.
  await b.rpc(dono, 'estornar_pagamento', { p_chave: chave(), p_pagamento_id: (r2 as { pagamento_id: string }).pagamento_id, p_motivo: 'Teste' });
  const [, pg2] = await pagamentosDo(emprestimo_id);
  await b.rpc(dono, 'estornar_pagamento', { p_chave: chave(), p_pagamento_id: pg2!.id, p_motivo: 'Teste' });
  const [, p2depois] = await parcelas(b, dono, emprestimo_id);
  expect(p2depois).toMatchObject({ pago_juros: 0, pago_principal: 0, status: 'EM_ABERTO' });
});

it('recusa: contrato que já tem lucro, lucro inválido, contrato de outra conta, clique duplo não aplica 2×', async () => {
  const cliente = await criarCliente(b, dono, 'Com juros');
  const comJuros = await criarEmprestimo(b, dono, cliente, { valor: 100000, taxa: 30 });
  await expect(definir(dono, comJuros.emprestimo_id, 1000)).rejects.toThrow(/já tem lucro/);

  const zero = await criarEmprestimo(b, dono, cliente, { valor: 100000, taxa: 0 });
  await expect(definir(dono, zero.emprestimo_id, 0)).rejects.toThrow(/maior que zero/);
  await expect(definir(dono, zero.emprestimo_id, 100000)).rejects.toThrow(/menor que o total/);
  await expect(definir(outro, zero.emprestimo_id, 1000)).rejects.toThrow(/não encontrado/);

  const k = chave();
  await b.rpc(dono, 'definir_lucro_emprestimo', { p_chave: k, p_emprestimo_id: zero.emprestimo_id, p_lucro: 20000 });
  const rep = await b.rpc<{ repetida?: boolean }>(dono, 'definir_lucro_emprestimo', { p_chave: k, p_emprestimo_id: zero.emprestimo_id, p_lucro: 20000 });
  expect(rep.repetida).toBe(true);
  const [e] = await b.consultar<{ valor_juros: number }>(dono, 'SELECT valor_juros FROM emprestimos WHERE id = $1', [zero.emprestimo_id]);
  expect(e!.valor_juros).toBe(20000);
});

it('anônimo não pode chamar', async () => {
  await expect(b.consultar(null, 'SELECT public.definir_lucro_emprestimo(gen_random_uuid(), gen_random_uuid(), 1)')).rejects.toThrow(/permission denied/);
});
