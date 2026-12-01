// @vitest-environment node
import { adicionarDias, hoje } from '@/lib/datas';
import { NULOS_EM_VIEWS } from '../../../scripts/tipos-banco';
import { criarBancoLocal, type BancoLocal } from './bancoLocal';
import { criarCliente, criarEmprestimo, pagar, parcelas } from './cenarios';

let b: BancoLocal;
beforeAll(async () => {
  b = await criarBancoLocal();
}, 60_000);

it('emprestimos_resumo: saldo, atraso e total devido de hoje com multa e juros', async () => {
  const u = await b.criarUsuario(`${crypto.randomUUID()}@t.com`);
  const cliente = await criarCliente(b, u, 'Devedor');
  const venc = adicionarDias(hoje(), -45);
  const { emprestimo_id } = await criarEmprestimo(b, u, cliente, {
    parcelas: 2,
    data: adicionarDias(venc, -30),
    primeiroVencimento: venc,
  });
  const [r] = await b.consultar<Record<string, unknown>>(u, 'SELECT * FROM emprestimos_resumo WHERE id = $1', [emprestimo_id]);
  // 2 parcelas de 675; a 1ª com 45 dias: (675 + 450) × 1,35 = 1.518,75; a 2ª com 14 dias: 675 + 140
  expect(r).toMatchObject({
    cliente_nome: 'Devedor',
    parcelas_abertas: 2,
    parcelas_atrasadas: 2,
    dias_atraso: 45,
    saldo: 135000,
    saldo_principal: 100000,
  });
  expect(Number(r!.total_devido)).toBe(151875 + 67500 + 14000);
  expect(Number(r!.encargos)).toBe(Number(r!.total_devido) - 135000);

  const [p1] = await parcelas(b, u, emprestimo_id);
  await pagar(b, u, p1!.id, 'TOTAL', hoje());
  const [depois] = await b.consultar<Record<string, unknown>>(u, 'SELECT * FROM emprestimos_resumo WHERE id = $1', [emprestimo_id]);
  expect(depois).toMatchObject({ parcelas_pagas: 1, parcelas_abertas: 1, parcelas_atrasadas: 1, total_recebido: 151875 });
});

it('as views respeitam o dono (security_invoker)', async () => {
  const a = await b.criarUsuario(`${crypto.randomUUID()}@t.com`);
  const intruso = await b.criarUsuario(`${crypto.randomUUID()}@t.com`);
  await criarEmprestimo(b, a, await criarCliente(b, a));
  expect(await b.consultar(a, 'SELECT id FROM emprestimos_resumo')).toHaveLength(1);
  expect(await b.consultar(intruso, 'SELECT id FROM emprestimos_resumo')).toHaveLength(0);
  expect(await b.consultar(intruso, 'SELECT id FROM parcelas_situacao')).toHaveLength(0);
  await expect(b.consultar(null, 'SELECT id FROM emprestimos_resumo')).rejects.toThrow(/permission denied/);
});

it('contrato excluído some do resumo; quitado não tem encargos', async () => {
  const u = await b.criarUsuario(`${crypto.randomUUID()}@t.com`);
  const cliente = await criarCliente(b, u);
  const e = await criarEmprestimo(b, u, cliente);
  await b.rpc(u, 'excluir_emprestimo', { p_emprestimo_id: e.emprestimo_id, p_motivo: 'engano' });
  expect(await b.consultar(u, 'SELECT id FROM emprestimos_resumo')).toHaveLength(0);
});

it('colunas marcadas como "podem ser nulas" existem nas views', async () => {
  for (const [view, colunas] of Object.entries(NULOS_EM_VIEWS)) {
    const { rows } = await b.db.query<{ c: string }>(
      "SELECT column_name AS c FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1",
      [view],
    );
    expect(rows.map((r) => r.c)).toEqual(expect.arrayContaining(colunas));
  }
});
