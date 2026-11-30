// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js';
import { exportarTabela, TABELAS_BACKUP } from '../../../scripts/backup';
import { criarBancoLocal } from './bancoLocal';

it('o backup cobre todas as tabelas do banco', async () => {
  const banco = await criarBancoLocal();
  const { rows } = await banco.db.query<{ tabela: string }>(
    "SELECT tablename AS tabela FROM pg_tables WHERE schemaname = 'public' ORDER BY 1",
  );
  expect(Object.keys(TABELAS_BACKUP).sort()).toEqual(rows.map((r) => r.tabela));
}, 60_000);

it('exportarTabela pagina até a última página e mantém a ordem', async () => {
  const dados = Array.from({ length: 2500 }, (_, i) => ({ id: i }));
  const chamadas: [number, number][] = [];
  const cliente = {
    from: () => {
      const consulta = {
        select: () => consulta,
        order: () => consulta,
        range: async (de: number, ate: number) => {
          chamadas.push([de, ate]);
          return { data: dados.slice(de, ate + 1), error: null };
        },
      };
      return consulta;
    },
  } as unknown as SupabaseClient;
  const linhas = await exportarTabela(cliente, 'clientes', ['id']);
  expect(linhas).toEqual(dados);
  expect(chamadas).toEqual([
    [0, 999],
    [1000, 1999],
    [2000, 2999],
  ]);
});
