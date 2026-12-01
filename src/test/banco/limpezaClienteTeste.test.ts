// @vitest-environment node
/**
 * Os scripts de limpeza do "Cliente Teste (Claude)" (supabase/migrations/scripts) são
 * rodados aqui num Postgres local com a mesma situação do banco real, mais um
 * cliente de verdade que NÃO pode ser tocado.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { criarBancoLocal, type BancoLocal } from './bancoLocal';
import { chave, criarCliente, criarEmprestimo, pagar, parcelas } from './cenarios';

const pasta = join(process.cwd(), 'supabase', 'migrations', 'scripts');
const conferir = readFileSync(join(pasta, '1_conferir_cliente_teste.sql'), 'utf8');
const apagar = readFileSync(join(pasta, '2_apagar_cliente_teste.sql'), 'utf8');

let b: BancoLocal;
let dono: string;
let teste: string;
let real: string;
let contratoReal: string;

beforeAll(async () => {
  b = await criarBancoLocal();
  dono = await b.criarUsuario('LucasKeid@icloud.com');
  const outraConta = await b.criarUsuario('outra@conta.com');
  await criarCliente(b, outraConta, 'Cliente Teste (Claude)'); // mesmo nome, outra conta: não pode sair

  teste = await criarCliente(b, dono, 'Cliente Teste (Claude)');
  real = await criarCliente(b, dono, 'Maria Real');
  const c1 = await criarEmprestimo(b, dono, teste, { data: '2026-09-15', primeiroVencimento: '2026-10-15' });
  await criarEmprestimo(b, dono, teste, { valor: 50000, parcelas: 2, data: '2026-11-20', primeiroVencimento: '2026-12-20' });
  await b.rpc(dono, 'criar_acordo', {
    p_chave: chave(),
    p_emprestimo_ids: [c1.emprestimo_id],
    p_valor_total: 200000,
    p_entrada: 20000,
    p_quantidade_parcelas: 3,
    p_periodicidade: 'MENSAL',
    p_primeiro_vencimento: '2026-12-30',
    p_data: '2026-11-30',
  });
  const r = await criarEmprestimo(b, dono, real, { valor: 30000, data: '2026-11-25', primeiroVencimento: '2026-12-25' });
  contratoReal = r.emprestimo_id;
  const [p] = await parcelas(b, dono, contratoReal);
  await pagar(b, dono, p!.id, 'PARCIAL', '2026-11-26', { p_valor: 1000 });
}, 60_000);

it('passo 1: lista o que vai sair sem apagar nada', async () => {
  const r = await b.db.query<{ item: string; quantidade: string; detalhe: string | null }>(conferir);
  const porItem = Object.fromEntries(r.rows.map((l) => [l.item, l]));
  expect(porItem['Cliente']!.quantidade).toBe('1');
  expect(porItem['Contratos e acordos']).toMatchObject({ quantidade: '3' });
  expect(porItem['Contratos e acordos']!.detalhe).toContain('Acordo nº 3 (ATIVO)');
  expect(porItem['Parcelas']!.quantidade).toBe('6');
  expect(porItem['Lançamentos do caixa']!.quantidade).toBe('3');
  expect(porItem['Outros clientes da conta (NÃO serão apagados)']!.quantidade).toBe('1');
  const [{ n }] = (await b.db.query<{ n: number }>("SELECT count(*)::int AS n FROM clientes WHERE nome = 'Cliente Teste (Claude)'")).rows as [{ n: number }];
  expect(n).toBe(2);
});

it('passo 2: apaga só o cliente de teste da conta e tudo dele; o resto fica igual', async () => {
  const antes = await b.db.query<{ saldo: number }>(
    'SELECT sum(CASE WHEN tipo = $2 THEN valor ELSE -valor END)::int AS saldo FROM lancamentos_caixa WHERE owner_id = $1 AND cliente_id = $3',
    [dono, 'ENTRADA', real],
  );
  await b.db.exec(apagar);

  const conta = async (sql: string, p: unknown[] = []) => Number((await b.db.query<{ n: number }>(sql, p)).rows[0]!.n);
  expect(await conta('SELECT count(*) AS n FROM clientes WHERE owner_id = $1 AND id = $2', [dono, teste])).toBe(0);
  expect(await conta('SELECT count(*) AS n FROM emprestimos WHERE owner_id = $1 AND cliente_id = $2', [dono, teste])).toBe(0);
  expect(await conta('SELECT count(*) AS n FROM acordo_origens WHERE owner_id = $1', [dono])).toBe(0);
  expect(await conta("SELECT count(*) AS n FROM lancamentos_caixa WHERE owner_id = $1 AND descricao LIKE '%Cliente Teste%'", [dono])).toBe(0);
  expect(await conta("SELECT count(*) AS n FROM auditoria WHERE owner_id = $1 AND (antes::text LIKE '%Cliente Teste%' OR depois::text LIKE '%Cliente Teste%')", [dono])).toBe(0);

  // Intacto: o cliente real, o contrato e o pagamento dele, o caixa dele e o histórico dele.
  expect(await conta('SELECT count(*) AS n FROM clientes WHERE id = $1', [real])).toBe(1);
  expect(await conta('SELECT count(*) AS n FROM emprestimos WHERE id = $1', [contratoReal])).toBe(1);
  expect(await conta('SELECT count(*) AS n FROM pagamentos WHERE emprestimo_id = $1', [contratoReal])).toBe(1);
  expect(await conta("SELECT count(*) AS n FROM auditoria WHERE owner_id = $1 AND depois::text LIKE '%Maria Real%'", [dono])).toBeGreaterThan(0);
  const depois = await b.db.query<{ saldo: number }>(
    'SELECT sum(CASE WHEN tipo = $2 THEN valor ELSE -valor END)::int AS saldo FROM lancamentos_caixa WHERE owner_id = $1 AND cliente_id = $3',
    [dono, 'ENTRADA', real],
  );
  expect(depois.rows).toEqual(antes.rows);
  // O cliente de mesmo nome da OUTRA conta continua lá.
  expect(await conta("SELECT count(*) AS n FROM clientes WHERE nome = 'Cliente Teste (Claude)'")).toBe(1);
  // Ainda há contrato na conta: a numeração NÃO recomeça.
  expect(await conta("SELECT ultimo AS n FROM sequencias WHERE owner_id = $1 AND nome = 'emprestimo'", [dono])).toBe(4);
});

it('rodar de novo não apaga nada e avisa', async () => {
  await expect(b.db.exec(apagar)).rejects.toThrow(/não encontrado/);
});

it('conta só com o cliente de teste: numeração volta a começar do 1', async () => {
  const b2 = await criarBancoLocal();
  const d2 = await b2.criarUsuario('lucaskeid@icloud.com');
  const t2 = await criarCliente(b2, d2, 'Cliente Teste (Claude)');
  await criarEmprestimo(b2, d2, t2);
  await b2.db.exec(apagar);
  const seq = await b2.db.query<{ ultimo: number }>("SELECT ultimo FROM sequencias WHERE owner_id = $1 AND nome = 'emprestimo'", [d2]);
  expect(Number(seq.rows[0]!.ultimo)).toBe(0);
  const proximo = await criarEmprestimo(b2, d2, await criarCliente(b2, d2, 'Primeiro Real'));
  expect(proximo.numero).toBe(1);
}, 60_000);
