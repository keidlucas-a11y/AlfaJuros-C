/**
 * Postgres local (PGlite, roda dentro do Node, sem Docker) com o mínimo do Supabase
 * (papéis anon/authenticated/service_role, auth.users e auth.uid()) para testar as
 * migrations de verdade: RLS, RPCs, triggers e constraints.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite, type Transaction } from '@electric-sql/pglite';

const PASTA_MIGRATIONS = join(process.cwd(), 'supabase', 'migrations');

const STUB_SUPABASE = `
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE ROLE service_role NOLOGIN BYPASSRLS;
  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  CREATE SCHEMA auth;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
  CREATE TABLE auth.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT nullif(coalesce(
      current_setting('request.jwt.claim.sub', true),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    ), '')::uuid
  $$;
  CREATE PUBLICATION supabase_realtime;
`;

export function lerMigrations(): { nome: string; sql: string }[] {
  return readdirSync(PASTA_MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((nome) => ({ nome, sql: readFileSync(join(PASTA_MIGRATIONS, nome), 'utf8') }));
}

export interface BancoLocal {
  db: PGlite;
  /**
   * Cria a conta (dispara o gatilho de cadastro). Desde 2026-12-06 conta nova nasce sem plano;
   * para os testes poderem operar, ela recebe 5 dias de teste, a menos que `semAcesso` seja true.
   */
  criarUsuario(email: string, opcoes?: { semAcesso?: boolean }): Promise<string>;
  /** Executa como o usuário logado (papel authenticated + JWT com sub = id), numa transação. */
  como<T>(usuario: string | null, fn: (tx: Transaction) => Promise<T>): Promise<T>;
  /** Chama uma RPC como o usuário; argumentos nomeados (p_x). */
  rpc<T = Record<string, unknown>>(usuario: string, nome: string, args: Record<string, unknown>): Promise<T>;
  /** SELECT como o usuário. */
  consultar<T = Record<string, unknown>>(usuario: string | null, sql: string, params?: unknown[]): Promise<T[]>;
}

export async function criarBancoLocal(): Promise<BancoLocal> {
  const db = new PGlite();
  await db.exec(STUB_SUPABASE);
  for (const { nome, sql } of lerMigrations()) {
    try {
      await db.exec(sql);
    } catch (erro) {
      throw new Error(`Falha ao aplicar ${nome}: ${(erro as Error).message}`, { cause: erro });
    }
  }

  async function como<T>(usuario: string | null, fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return db.transaction(async (tx) => {
      await tx.exec(usuario ? 'SET LOCAL ROLE authenticated' : 'SET LOCAL ROLE anon');
      await tx.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
        usuario ? JSON.stringify({ sub: usuario, role: 'authenticated' }) : '',
      ]);
      return fn(tx);
    });
  }

  return {
    db,
    async criarUsuario(email, opcoes = {}) {
      const r = await db.query<{ id: string }>('INSERT INTO auth.users (email) VALUES ($1) RETURNING id', [email]);
      const id = r.rows[0]!.id;
      if (!opcoes.semAcesso) {
        await db.query(
          "INSERT INTO public.assinaturas (owner_id, status, teste_termina_em) VALUES ($1, 'TESTE', now() + interval '5 days') ON CONFLICT (owner_id) DO NOTHING",
          [id],
        );
      }
      return id;
    },
    como,
    async rpc<T>(usuario: string, nome: string, args: Record<string, unknown>) {
      const nomes = Object.keys(args);
      const valores = nomes.map((n) => args[n]);
      const lista = nomes.map((n, i) => `${n} => $${i + 1}`).join(', ');
      return como(usuario, async (tx) => {
        const r = await tx.query<{ r: T }>(`SELECT public.${nome}(${lista}) AS r`, valores);
        return r.rows[0]!.r;
      });
    },
    async consultar<T>(usuario: string | null, sql: string, params: unknown[] = []) {
      return como(usuario, async (tx) => (await tx.query<T>(sql, params)).rows);
    },
  };
}
