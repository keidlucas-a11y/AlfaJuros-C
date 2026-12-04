// @vitest-environment node
/**
 * Opção do Caixa: vem desligada para todos, o dono liga/desliga, e rodar a migration
 * de novo não desfaz a escolha de ninguém.
 */
import { criarBancoLocal, lerMigrations, type BancoLocal } from './bancoLocal';

let b: BancoLocal;
const sqlOpcao = lerMigrations().find((m) => m.nome.includes('opcao_caixa'))!.sql;
const opcao = async (u: string) => (await b.consultar<{ v: boolean | null }>(u, 'SELECT usar_caixa AS v FROM configuracoes'))[0]!.v;

beforeAll(async () => {
  b = await criarBancoLocal();
}, 60_000);

it('conta nova vem com o Caixa desligado e o dono consegue ligar', async () => {
  const u = await b.criarUsuario('novo@teste.com');
  expect(await opcao(u)).toBe(false);
  await b.consultar(u, 'UPDATE configuracoes SET usar_caixa = true');
  expect(await opcao(u)).toBe(true);
});

it('quem tinha ganho a coluna ligada passa a desligado uma única vez', async () => {
  const antigo = await b.criarUsuario('antigo@teste.com');
  // Simula a versão anterior desta migration (padrão ligado, sem a marca).
  await b.db.exec(`COMMENT ON COLUMN public.configuracoes.usar_caixa IS NULL; UPDATE public.configuracoes SET usar_caixa = true;`);
  await b.db.exec(sqlOpcao);
  expect(await opcao(antigo)).toBe(false);

  // Depois disso o dono liga, e rodar a migration de novo não desliga.
  await b.consultar(antigo, 'UPDATE configuracoes SET usar_caixa = true');
  await b.db.exec(sqlOpcao);
  expect(await opcao(antigo)).toBe(true);
});
