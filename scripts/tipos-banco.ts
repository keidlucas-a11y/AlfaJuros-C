/**
 * Gera os tipos TypeScript do banco (no mesmo formato do `supabase gen types`)
 * a partir das migrations aplicadas num Postgres local. Assim os tipos nunca
 * ficam desatualizados: o teste src/test/banco/tipos.test.ts falha se a
 * migration mudar e `npm run tipos` não tiver sido rodado.
 */
import type { PGlite } from '@electric-sql/pglite';

interface Coluna {
  view: boolean;
  tabela: string;
  coluna: string;
  tipo: string;
  nulo: boolean;
  tem_padrao: boolean;
}

interface Relacao {
  tabela: string;
  nome: string;
  colunas: string[];
  referencia: string;
  colunas_ref: string[];
  um_para_um: boolean;
}

interface Funcao {
  nome: string;
  args: { nome: string; tipo: string; opcional: boolean }[];
  retorno: string;
  conjunto: boolean;
  colunas_retorno: { nome: string; tipo: string }[] | null;
}

const TIPOS: Record<string, string> = {
  uuid: 'string',
  text: 'string',
  varchar: 'string',
  date: 'string',
  timestamptz: 'string',
  timestamp: 'string',
  int2: 'number',
  int4: 'number',
  int8: 'number',
  numeric: 'number',
  float8: 'number',
  bool: 'boolean',
  json: 'Json',
  jsonb: 'Json',
  void: 'undefined',
};

function tipoTS(udt: string): string {
  if (udt.startsWith('_')) return `${tipoTS(udt.slice(1))}[]`;
  const t = TIPOS[udt];
  if (!t) throw new Error(`Tipo do banco sem mapeamento para TypeScript: ${udt}`);
  return t;
}

/**
 * O Postgres marca toda coluna de view como "pode ser nula". Aqui ficam as que
 * realmente podem ser nulas; as demais são garantidas pela própria view.
 */
export const NULOS_EM_VIEWS: Record<string, string[]> = {
  emprestimos_resumo: ['cliente_telefone', 'proximo_vencimento', 'encerrado_em', 'renegociado_para'],
  parcelas_situacao: ['encargos_desde', 'quitada_em'],
};

const chaveTS = (nome: string) => (/^[a-z_][a-z0-9_]*$/.test(nome) ? nome : JSON.stringify(nome));

export async function gerarTipos(db: PGlite): Promise<string> {
  const colunas = (
    await db.query<Coluna>(`
      SELECT t.table_type = 'VIEW' AS view, c.table_name AS tabela, c.column_name AS coluna, c.udt_name AS tipo,
             c.is_nullable = 'YES' AS nulo,
             (c.column_default IS NOT NULL OR c.is_identity = 'YES') AS tem_padrao
      FROM information_schema.columns c
      JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
      WHERE c.table_schema = 'public' AND t.table_type IN ('BASE TABLE', 'VIEW')
        AND has_table_privilege('authenticated', format('%I.%I', c.table_schema, c.table_name), 'SELECT')
      ORDER BY c.table_name, c.ordinal_position`)
  ).rows;

  const relacoes = (
    await db.query<Relacao>(`
      SELECT cl.relname AS tabela, con.conname AS nome,
             array(SELECT a.attname FROM unnest(con.conkey) WITH ORDINALITY k(n, o)
                   JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.n ORDER BY k.o)::text[] AS colunas,
             ref.relname AS referencia,
             array(SELECT a.attname FROM unnest(con.confkey) WITH ORDINALITY k(n, o)
                   JOIN pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = k.n ORDER BY k.o)::text[] AS colunas_ref,
             EXISTS (
               SELECT 1 FROM pg_index i
               WHERE i.indrelid = con.conrelid AND i.indisunique AND i.indpred IS NULL
                 AND (SELECT array_agg(x ORDER BY x) FROM unnest(i.indkey::int2[]) x) = (SELECT array_agg(x ORDER BY x) FROM unnest(con.conkey) x)
             ) AS um_para_um
      FROM pg_constraint con
      JOIN pg_class cl ON cl.oid = con.conrelid
      JOIN pg_namespace n ON n.oid = cl.relnamespace
      JOIN pg_class ref ON ref.oid = con.confrelid
      JOIN pg_namespace rn ON rn.oid = ref.relnamespace
      WHERE con.contype = 'f' AND n.nspname = 'public' AND rn.nspname = 'public'
      ORDER BY cl.relname, con.conname`)
  ).rows;

  const funcoes = (
    await db.query<Funcao>(`
      SELECT p.proname AS nome,
             coalesce((
               SELECT jsonb_agg(jsonb_build_object(
                        'nome', p.proargnames[k.o],
                        'tipo', (SELECT typname FROM pg_type WHERE oid = k.t),
                        'opcional', k.o > p.pronargs - p.pronargdefaults) ORDER BY k.o)
               FROM unnest(p.proargtypes::oid[]) WITH ORDINALITY k(t, o)
             ), '[]'::jsonb) AS args,
             (SELECT typname FROM pg_type WHERE oid = p.prorettype) AS retorno,
             p.proretset AS conjunto,
             (
               SELECT jsonb_agg(jsonb_build_object('nome', p.proargnames[k.o], 'tipo', (SELECT typname FROM pg_type WHERE oid = k.t)) ORDER BY k.o)
               FROM unnest(p.proallargtypes) WITH ORDINALITY k(t, o)
               WHERE p.proargmodes[k.o] = 't'
             ) AS colunas_retorno
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
      ORDER BY p.proname`)
  ).rows;

  for (const c of colunas) {
    if (c.view) c.nulo = (NULOS_EM_VIEWS[c.tabela] ?? []).includes(c.coluna);
  }
  const tabelas = [...new Set(colunas.filter((c) => !c.view).map((c) => c.tabela))];
  const views = [...new Set(colunas.filter((c) => c.view).map((c) => c.tabela))];
  const linhas: string[] = [
    '// ARQUIVO GERADO por `npm run tipos` a partir de supabase/migrations. Não edite à mão.',
    '',
    'export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];',
    '',
    'export type Database = {',
    '  public: {',
    '    Tables: {',
  ];

  for (const tabela of tabelas) {
    const cols = colunas.filter((c) => c.tabela === tabela);
    const campo = (c: Coluna, modo: 'Row' | 'Insert' | 'Update') => {
      const tipo = tipoTS(c.tipo) + (c.nulo ? ' | null' : '');
      const opcional = modo === 'Update' || (modo === 'Insert' && (c.nulo || c.tem_padrao));
      return `          ${chaveTS(c.coluna)}${opcional ? '?' : ''}: ${tipo};`;
    };
    linhas.push(`      ${chaveTS(tabela)}: {`);
    for (const modo of ['Row', 'Insert', 'Update'] as const) {
      linhas.push(`        ${modo}: {`, ...cols.map((c) => campo(c, modo)), '        };');
    }
    const rels = relacoes.filter((r) => r.tabela === tabela && tabelas.includes(r.referencia));
    if (rels.length === 0) {
      linhas.push('        Relationships: [];');
    } else {
      linhas.push('        Relationships: [');
      for (const r of rels) {
        linhas.push(
          '          {',
          `            foreignKeyName: ${JSON.stringify(r.nome)};`,
          `            columns: ${JSON.stringify(r.colunas)};`,
          `            isOneToOne: ${r.um_para_um};`,
          `            referencedRelation: ${JSON.stringify(r.referencia)};`,
          `            referencedColumns: ${JSON.stringify(r.colunas_ref)};`,
          '          },',
        );
      }
      linhas.push('        ];');
    }
    linhas.push('      };');
  }
  linhas.push('    };');
  if (views.length === 0) {
    linhas.push('    Views: { [_ in never]: never };');
  } else {
    linhas.push('    Views: {');
    for (const view of views) {
      const cols = colunas.filter((c) => c.tabela === view);
      linhas.push(
        `      ${chaveTS(view)}: {`,
        '        Row: {',
        ...cols.map((c) => `          ${chaveTS(c.coluna)}: ${tipoTS(c.tipo)}${c.nulo ? ' | null' : ''};`),
        '        };',
        '        Relationships: [];',
        '      };',
      );
    }
    linhas.push('    };');
  }
  linhas.push('    Functions: {');

  for (const f of funcoes) {
    const args = f.args.filter((a) => a.nome);
    const argsTS = args.length === 0 ? 'Record<PropertyKey, never>' : `{ ${args.map((a) => `${a.nome}${a.opcional ? '?' : ''}: ${tipoTS(a.tipo)}`).join('; ')} }`;
    let retorno: string;
    if (f.colunas_retorno) {
      retorno = `{ ${f.colunas_retorno.map((c) => `${c.nome}: ${tipoTS(c.tipo)}`).join('; ')} }[]`;
    } else {
      retorno = tipoTS(f.retorno) + (f.conjunto ? '[]' : '');
    }
    linhas.push(`      ${f.nome}: { Args: ${argsTS}; Returns: ${retorno} };`);
  }

  linhas.push(
    '    };',
    '    Enums: { [_ in never]: never };',
    '    CompositeTypes: { [_ in never]: never };',
    '  };',
    '};',
    '',
    "type TabelasPublicas = Database['public']['Tables'];",
    "export type Linha<T extends keyof TabelasPublicas> = TabelasPublicas[T]['Row'];",
    "export type NovaLinha<T extends keyof TabelasPublicas> = TabelasPublicas[T]['Insert'];",
    "export type Alteracao<T extends keyof TabelasPublicas> = TabelasPublicas[T]['Update'];",
    "export type LinhaView<V extends keyof Database['public']['Views']> = Database['public']['Views'][V]['Row'];",
    "export type ArgsRpc<F extends keyof Database['public']['Functions']> = Database['public']['Functions'][F]['Args'];",
    '',
  );
  return linhas.join('\n');
}
