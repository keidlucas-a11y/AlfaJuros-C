// @vitest-environment node
/**
 * Venda por Pix no X1: o administrador libera o acesso pelo e-mail do comprador.
 */
import { criarBancoLocal, type BancoLocal } from './bancoLocal';
import { chave, criarCliente } from './cenarios';

let b: BancoLocal;
let admin: string;

beforeAll(async () => {
  b = await criarBancoLocal();
  admin = await b.criarUsuario('admin@teste.com');
  await b.db.query('INSERT INTO interno.administradores (usuario_id) VALUES ($1)', [admin]);
}, 60_000);

const novoEmail = () => `${crypto.randomUUID()}@teste.com`;

async function situacao(usuario: string) {
  const [linha] = await b.consultar<{ s: Record<string, unknown> }>(usuario, 'SELECT public.situacao_acesso() AS s');
  return linha!.s;
}

function liberar(email: string, plano: string, extra: Record<string, unknown> = {}, quem = admin) {
  return b.rpc<{ liberacao_id: string; aplicada: boolean; termina_em: string | null }>(quem, 'admin_liberar_acesso', {
    p_chave: chave(),
    p_email: email,
    p_plano: plano,
    p_valor: 3700,
    ...extra,
  });
}

const dias = (iso: unknown) => (Date.parse(String(iso)) - Date.now()) / 86_400_000;

it('só o administrador vê o menu e usa as funções', async () => {
  const comum = await b.criarUsuario(novoEmail());
  expect((await b.consultar<{ e: boolean }>(admin, 'SELECT public.eh_admin() AS e'))[0]!.e).toBe(true);
  expect((await b.consultar<{ e: boolean }>(comum, 'SELECT public.eh_admin() AS e'))[0]!.e).toBe(false);
  await expect(liberar(novoEmail(), 'ANUAL', {}, comum)).rejects.toThrow(/administrador/);
  await expect(b.consultar(comum, 'SELECT public.admin_listar_liberacoes()')).rejects.toThrow(/administrador/);
  await expect(b.consultar(comum, 'SELECT * FROM public.liberacoes')).rejects.toThrow(/permission denied/);
  await expect(b.consultar(null, 'SELECT public.admin_listar_liberacoes()')).rejects.toThrow(/permission denied/);
});

it('conta que já existe: libera na hora por 12 meses', async () => {
  const email = novoEmail();
  const u = await b.criarUsuario(email);
  const r = await liberar(email.toUpperCase() + '  ', 'ANUAL');
  expect(r.aplicada).toBe(true);
  const s = await situacao(u);
  expect(s).toMatchObject({ tem_acesso: true, motivo: 'ATIVA', plano: 'ANUAL' });
  expect(dias(s.termina_em)).toBeGreaterThan(364);
  expect(dias(s.termina_em)).toBeLessThan(367);
});

it('compra antes do cadastro: a conta já nasce liberada', async () => {
  const email = novoEmail();
  const r = await liberar(email, 'VITALICIO');
  expect(r.aplicada).toBe(false);
  const u = await b.criarUsuario(email);
  expect(await situacao(u)).toMatchObject({ tem_acesso: true, motivo: 'VITALICIA' });
  const lista = (await b.consultar<{ l: Record<string, unknown>[] }>(admin, 'SELECT public.admin_listar_liberacoes() AS l'))[0]!.l;
  expect(lista.find((l) => l.id === r.liberacao_id)).toMatchObject({ status: 'APLICADA', valor: 3700, email });
});

it('renovação antes de vencer soma ao período atual', async () => {
  const email = novoEmail();
  const u = await b.criarUsuario(email);
  await liberar(email, 'ANUAL');
  await liberar(email, 'ANUAL');
  expect(dias((await situacao(u)).termina_em)).toBeGreaterThan(729);
});

it('acesso vencido volta a operar depois da liberação', async () => {
  const email = novoEmail();
  const u = await b.criarUsuario(email);
  await b.db.query("UPDATE public.assinaturas SET teste_termina_em = now() - interval '1 minute' WHERE owner_id = $1", [u]);
  await expect(criarCliente(b, u)).rejects.toThrow();
  await liberar(email, 'MENSAL');
  await expect(criarCliente(b, u)).resolves.toBeTruthy();
});

it('cancelar: pendente não é mais aplicada; aplicada corta o acesso', async () => {
  const pendente = novoEmail();
  const r1 = await liberar(pendente, 'ANUAL');
  await b.rpc(admin, 'admin_cancelar_liberacao', { p_chave: chave(), p_id: r1.liberacao_id });
  const u1 = await b.criarUsuario(pendente);
  expect(await situacao(u1)).toMatchObject({ motivo: 'TESTE' });

  const email = novoEmail();
  const u2 = await b.criarUsuario(email);
  const r2 = await liberar(email, 'ANUAL');
  await b.rpc(admin, 'admin_cancelar_liberacao', { p_chave: chave(), p_id: r2.liberacao_id });
  expect(await situacao(u2)).toMatchObject({ tem_acesso: false });
  await expect(b.rpc(admin, 'admin_cancelar_liberacao', { p_chave: chave(), p_id: r2.liberacao_id })).rejects.toThrow(/já foi cancelada/);
});

it('valida e-mail e plano; mesma chave não libera duas vezes', async () => {
  await expect(liberar('sem-arroba', 'ANUAL')).rejects.toThrow(/e-mail válido/);
  await expect(liberar(novoEmail(), 'SEMANAL')).rejects.toThrow(/tempo de acesso/);
  const email = novoEmail();
  const u = await b.criarUsuario(email);
  const k = chave();
  const args = { p_chave: k, p_email: email, p_plano: 'ANUAL', p_valor: 3700 };
  await b.rpc(admin, 'admin_liberar_acesso', args);
  await b.rpc(admin, 'admin_liberar_acesso', args);
  expect(dias((await situacao(u)).termina_em)).toBeLessThan(367);
});
