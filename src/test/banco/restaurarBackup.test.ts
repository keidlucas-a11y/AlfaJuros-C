// @vitest-environment node
/**
 * Restaurar backup: volta a conta exatamente ao estado do arquivo, tudo ou nada,
 * só com backup da própria conta e sem repetir numeração.
 */
import { criarBancoLocal, type BancoLocal } from './bancoLocal';
import { chave, criarCliente, criarEmprestimo, pagar, parcelas } from './cenarios';

const TABELAS = [
  'perfis', 'configuracoes', 'clientes', 'emprestimos', 'parcelas', 'acordo_origens', 'pagamentos',
  'brique_produtos', 'brique_vendas', 'brique_parcelas', 'brique_recebimentos',
  'lancamentos_caixa', 'cobranca_modelos', 'cobranca_registros', 'notificacoes',
];
const COMPARAR = TABELAS.filter((t) => t !== 'perfis');

let b: BancoLocal;
let dono: string;
let outro: string;

/** O mesmo que a tela baixa: cada tabela como JSON (via PostgREST). */
async function exportar(usuario: string): Promise<Record<string, Record<string, unknown>[]>> {
  const dados: Record<string, Record<string, unknown>[]> = {};
  for (const t of TABELAS) {
    const [r] = await b.consultar<{ j: Record<string, unknown>[] }>(usuario, `SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text), '[]') AS j FROM ${t} x`);
    dados[t] = r!.j;
  }
  return dados;
}

/** Linhas comparáveis (sem atualizado_em, que muda sozinho). */
const limpo = (d: Record<string, Record<string, unknown>[]>) =>
  Object.fromEntries(COMPARAR.map((t) => [t, d[t]!.map(({ atualizado_em: _, ...resto }) => resto)]));

beforeAll(async () => {
  b = await criarBancoLocal();
  dono = await b.criarUsuario('dono@teste.com');
  outro = await b.criarUsuario('outro@teste.com');
}, 60_000);

it('substitui tudo pelo backup, mantém a auditoria e não repete numeração', async () => {
  const cliente = await criarCliente(b, dono, 'Ana');
  const e1 = await criarEmprestimo(b, dono, cliente);
  const [p1] = await parcelas(b, dono, e1.emprestimo_id);
  await pagar(b, dono, p1!.id, 'PARCIAL', '2025-01-20', { p_valor: 1000 });
  await b.rpc(dono, 'lancar_caixa', { p_chave: chave(), p_tipo: 'ENTRADA', p_categoria: 'APORTE', p_valor: 500000, p_descricao: 'Aporte' });
  await b.consultar(dono, "UPDATE configuracoes SET empresa_nome = 'Minha Empresa'");
  const backup = await exportar(dono);

  // Depois do backup: muda coisas, cria contrato novo e paga.
  const bruno = await criarCliente(b, dono, 'Bruno');
  const e2 = await criarEmprestimo(b, dono, bruno);
  const [p2] = await parcelas(b, dono, e2.emprestimo_id);
  await pagar(b, dono, p2!.id, 'PARCIAL', '2025-01-21', { p_valor: 2000 });
  await b.consultar(dono, "UPDATE configuracoes SET empresa_nome = 'Outro nome'");
  await b.consultar(dono, "UPDATE clientes SET nome = 'Ana Mudada' WHERE id = $1", [cliente]);
  const auditoriaAntes = (await b.consultar(dono, 'SELECT 1 FROM auditoria')).length;

  const r = await b.rpc<{ restaurado: Record<string, number> }>(dono, 'restaurar_backup', { p_chave: chave(), p_dados: JSON.stringify(backup) });
  expect(r.restaurado).toMatchObject({ clientes: 1, emprestimos: 1, pagamentos: 1, configuracoes: 1 });

  expect(limpo(await exportar(dono))).toEqual(limpo(backup));
  // O histórico não é apagado: ganha o registro da restauração.
  const auditoria = await b.consultar<{ operacao: string | null }>(dono, 'SELECT operacao FROM auditoria');
  expect(auditoria.length).toBeGreaterThan(auditoriaAntes);
  expect(auditoria.some((a) => a.operacao === 'restaurar_backup')).toBe(true);

  // Próximo contrato não repete o nº 2 (que existiu e foi apagado).
  const e3 = await criarEmprestimo(b, dono, cliente);
  expect(e3.numero).toBe(3);
});

it('recusa backup de outra conta sem apagar nada', async () => {
  await criarCliente(b, outro, 'Cliente do outro');
  const backupDoOutro = await exportar(outro);
  const antes = limpo(await exportar(dono));
  await expect(b.rpc(dono, 'restaurar_backup', { p_chave: chave(), p_dados: JSON.stringify(backupDoOutro) })).rejects.toThrow(/outra conta/);
  expect(limpo(await exportar(dono))).toEqual(antes);
});

it('arquivo inválido não apaga nada (tudo ou nada)', async () => {
  const antes = limpo(await exportar(dono));
  await expect(b.rpc(dono, 'restaurar_backup', { p_chave: chave(), p_dados: JSON.stringify({ clientes: 'x' }) })).rejects.toThrow(/inválido/);
  // Linha quebrada no meio: falha no insert e desfaz o delete.
  const quebrado = await exportar(dono);
  quebrado.pagamentos = [{ ...quebrado.pagamentos![0], valor: -1 }];
  await expect(b.rpc(dono, 'restaurar_backup', { p_chave: chave(), p_dados: JSON.stringify(quebrado) })).rejects.toThrow();
  expect(limpo(await exportar(dono))).toEqual(antes);
});

it('anônimo não pode chamar', async () => {
  await expect(b.consultar(null, "SELECT public.restaurar_backup(gen_random_uuid(), '{}'::jsonb)")).rejects.toThrow(/permission denied/);
});
