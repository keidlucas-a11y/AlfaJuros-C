// @vitest-environment node
/**
 * Painel de usuários do administrador: lista todas as contas com totais de uso
 * (sem os dados dos clientes delas), detalhe de pagamentos e bloqueio de conta.
 */
import { criarBancoLocal, type BancoLocal } from './bancoLocal';
import { chave, criarCliente, criarEmprestimo } from './cenarios';

let b: BancoLocal;
let admin: string;

beforeAll(async () => {
  b = await criarBancoLocal();
  admin = await b.criarUsuario('admin@teste.com');
  await b.db.query('INSERT INTO interno.administradores (usuario_id) VALUES ($1)', [admin]);
}, 60_000);

const novoEmail = () => `${crypto.randomUUID()}@teste.com`;

interface Usuario {
  id: string;
  email: string;
  admin: boolean;
  clientes: number;
  contratos: number;
  contratos_ativos: number;
  bloqueada_em: string | null;
  acesso: { tem_acesso: boolean; motivo: string };
  [k: string]: unknown;
}

async function listar(quem = admin): Promise<Usuario[]> {
  const [l] = await b.consultar<{ r: Usuario[] }>(quem, 'SELECT public.admin_listar_usuarios() AS r');
  return l!.r;
}

const bloquear = (id: string, sim: boolean, quem = admin, motivo = 'Teste') =>
  b.rpc<{ bloqueada: boolean; acesso: { tem_acesso: boolean; motivo: string } }>(quem, 'admin_bloquear_usuario', {
    p_chave: chave(), p_id: id, p_bloquear: sim, p_motivo: motivo,
  });

async function situacao(usuario: string) {
  const [linha] = await b.consultar<{ s: { tem_acesso: boolean; motivo: string } }>(usuario, 'SELECT public.situacao_acesso() AS s');
  return linha!.s;
}

it('só o administrador usa o painel', async () => {
  const comum = await b.criarUsuario(novoEmail());
  await expect(listar(comum)).rejects.toThrow(/administrador/);
  await expect(b.consultar(comum, 'SELECT public.admin_detalhe_usuario($1)', [admin])).rejects.toThrow(/administrador/);
  await expect(bloquear(admin, true, comum)).rejects.toThrow(/administrador/);
  await expect(b.consultar(null, 'SELECT public.admin_listar_usuarios()')).rejects.toThrow(/permission denied/);
});

it('lista todas as contas com totais de uso, sem dados dos clientes', async () => {
  const email = novoEmail();
  const u = await b.criarUsuario(email);
  const c1 = await criarCliente(b, u, 'Cliente Secreto');
  await criarCliente(b, u, 'Outro Cliente');
  await criarEmprestimo(b, u, c1, { valor: 100000, taxa: 30 });

  const lista = await listar();
  const linha = lista.find((x) => x.id === u)!;
  expect(linha).toMatchObject({ email, admin: false, clientes: 2, contratos: 1, contratos_ativos: 1, bloqueada_em: null });
  expect(linha.acesso).toMatchObject({ tem_acesso: true, motivo: 'TESTE' });
  expect(lista.find((x) => x.id === admin)).toMatchObject({ admin: true });
  expect(JSON.stringify(lista)).not.toContain('Cliente Secreto');
});

it('bloqueio: conta perde o acesso na hora, pagamento não desbloqueia; desbloquear devolve', async () => {
  const email = novoEmail();
  const u = await b.criarUsuario(email);
  const cliente = await criarCliente(b, u, 'Pessoa');

  const r = await bloquear(u, true, admin, '  Uso indevido  ');
  expect(r).toMatchObject({ bloqueada: true, acesso: { tem_acesso: false, motivo: 'BLOQUEADA' } });
  expect(await situacao(u)).toMatchObject({ tem_acesso: false, motivo: 'BLOQUEADA' });
  await expect(criarEmprestimo(b, u, cliente, { valor: 50000, taxa: 30 })).rejects.toThrow(/bloqueado/);
  expect((await listar()).find((x) => x.id === u)).toMatchObject({ bloqueio_motivo: 'Uso indevido' });

  // Liberação de acesso (ou compra) não tira o bloqueio.
  await b.rpc(admin, 'admin_liberar_acesso', { p_chave: chave(), p_email: email, p_plano: 'ANUAL', p_valor: 9700 });
  expect(await situacao(u)).toMatchObject({ tem_acesso: false, motivo: 'BLOQUEADA' });

  const r2 = await bloquear(u, false);
  expect(r2.acesso).toMatchObject({ tem_acesso: true, motivo: 'ATIVA' });
  expect((await listar()).find((x) => x.id === u)).toMatchObject({ bloqueada_em: null, bloqueio_motivo: null });
  await criarEmprestimo(b, u, cliente, { valor: 50000, taxa: 30 });
});

it('não bloqueia a si mesmo nem outro administrador; usuário inexistente dá erro', async () => {
  await expect(bloquear(admin, true)).rejects.toThrow(/própria conta/);
  const outroAdmin = await b.criarUsuario(novoEmail());
  await b.db.query('INSERT INTO interno.administradores (usuario_id) VALUES ($1)', [outroAdmin]);
  await expect(bloquear(outroAdmin, true)).rejects.toThrow(/administrador/);
  await expect(bloquear(crypto.randomUUID(), true)).rejects.toThrow(/não encontrado/);
});

it('detalhe mostra os pagamentos da Cakto e as liberações da conta', async () => {
  const email = novoEmail();
  const u = await b.criarUsuario(email);
  await b.db.query('SELECT public.processar_evento_cakto($1::jsonb)', [JSON.stringify({
    event: 'purchase_approved',
    data: { id: 'ped-painel-1', status: 'paid', amount: 19.9, customer: { email }, offer: { id: 'm2xgmyr' }, product: { name: 'Plano Mensal' } },
  })]);
  await b.rpc(admin, 'admin_liberar_acesso', { p_chave: chave(), p_email: email, p_plano: 'MENSAL', p_valor: 1990, p_observacao: 'Pix no X1' });

  const [l] = await b.consultar<{ r: { pagamentos: Record<string, unknown>[]; liberacoes: Record<string, unknown>[] } }>(
    admin, 'SELECT public.admin_detalhe_usuario($1) AS r', [u]);
  expect(l!.r.pagamentos).toEqual([expect.objectContaining({ tipo: 'purchase_approved', resultado: 'ATIVADA_MENSAL', valor: '19.9' })]);
  expect(l!.r.liberacoes).toEqual([expect.objectContaining({ plano: 'MENSAL', valor: 1990, observacao: 'Pix no X1' })]);
  await expect(b.consultar(admin, 'SELECT public.admin_detalhe_usuario($1)', [crypto.randomUUID()])).rejects.toThrow(/não encontrado/);
});
