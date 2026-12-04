// @vitest-environment node
/**
 * Informar o lucro de um contrato cadastrado com 0%: o cliente continua pagando o mesmo,
 * o contrato passa a "emprestado + lucro", os pagamentos já feitos passam a mostrar o lucro
 * deles e a saída do caixa vira o valor emprestado. Estorno continua funcionando.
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

it('R$ 1.300 a 0% em 5× com 1 parcela paga → emprestou R$ 1.000, lucro R$ 300', async () => {
  const cliente = await criarCliente(b, dono, 'Andrea');
  const { emprestimo_id } = await criarEmprestimo(b, dono, cliente, { valor: 130000, taxa: 0, parcelas: 5 });
  const caixaAntes = await saldoCaixa(b, dono);
  const [p1, p2] = await parcelas(b, dono, emprestimo_id);
  await pagar(b, dono, p1!.id, 'TOTAL', '2025-02-10');
  await pagar(b, dono, p2!.id, 'PARCIAL', '2025-02-12', { p_valor: 10000 });
  expect((await pagamentosDo(emprestimo_id)).map((p) => p.juros_contrato_pago)).toEqual([0, 0]);

  const r = await definir(dono, emprestimo_id, 30000);
  expect(r).toMatchObject({ valor_principal: 100000, valor_juros: 30000, lucro_ja_recebido: 6000 + 6000 });
  expect(Number(r.taxa_juros)).toBe(30);

  const [e] = await b.consultar<{ valor_principal: number; valor_juros: number; valor_total: number; taxa_juros: string }>(
    dono, 'SELECT valor_principal, valor_juros, valor_total, taxa_juros FROM emprestimos WHERE id = $1', [emprestimo_id]);
  expect(e).toMatchObject({ valor_principal: 100000, valor_juros: 30000, valor_total: 130000 });

  // Parcelas: mesmo valor, R$ 60 de lucro em cada; o que foi pago vai primeiro para o lucro.
  const ps = await parcelas(b, dono, emprestimo_id);
  expect(ps.map((p) => [p.valor, p.valor_juros, p.valor_principal])).toEqual(Array(5).fill([26000, 6000, 20000]));
  expect(ps[0]).toMatchObject({ pago_juros: 6000, pago_principal: 20000, status: 'PAGA' });
  expect(ps[1]).toMatchObject({ pago_juros: 6000, pago_principal: 4000, status: 'PARCIAL' });

  // Pagamentos já feitos passam a mostrar o lucro (o valor recebido não muda).
  expect((await pagamentosDo(emprestimo_id)).map((p) => [p.valor, p.juros_contrato_pago, p.principal_pago]))
    .toEqual([[26000, 6000, 20000], [10000, 6000, 4000]]);

  // Caixa: a saída do empréstimo virou R$ 1.000 (R$ 300 a menos de saída).
  expect(await saldoCaixa(b, dono)).toBe(caixaAntes + 30000 + 26000 + 10000);

  // Os próximos pagamentos já saem com lucro.
  const r2 = await pagar(b, dono, ps[1]!.id, 'TOTAL', '2025-03-10');
  expect(r2).toMatchObject({ valor: 16000, juros_contrato_pago: 0, principal_pago: 16000 });
  const r3 = await pagar(b, dono, ps[2]!.id, 'TOTAL', '2025-04-10');
  expect(r3).toMatchObject({ valor: 26000, juros_contrato_pago: 6000, principal_pago: 20000 });

  // Estorno do pagamento parcial antigo continua exato com a nova divisão.
  await b.rpc(dono, 'estornar_pagamento', { p_chave: chave(), p_pagamento_id: (r2 as { pagamento_id: string }).pagamento_id, p_motivo: 'Teste' });
  const [, pg2] = (await pagamentosDo(emprestimo_id));
  await b.rpc(dono, 'estornar_pagamento', { p_chave: chave(), p_pagamento_id: pg2!.id, p_motivo: 'Teste' });
  const [, p2depois] = await parcelas(b, dono, emprestimo_id);
  expect(p2depois).toMatchObject({ pago_juros: 0, pago_principal: 0, status: 'EM_ABERTO' });
});

it('divide o lucro com arredondamento sem perder centavo', async () => {
  const cliente = await criarCliente(b, dono, 'Edy');
  const { emprestimo_id } = await criarEmprestimo(b, dono, cliente, { valor: 40000, taxa: 0, parcelas: 3 });
  await definir(dono, emprestimo_id, 10000);
  const ps = await parcelas(b, dono, emprestimo_id);
  expect(ps.reduce((s, p) => s + p.valor_juros, 0)).toBe(10000);
  expect(ps.reduce((s, p) => s + p.valor_principal, 0)).toBe(30000);
  for (const p of ps) expect(p.valor_juros + p.valor_principal).toBe(p.valor);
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
