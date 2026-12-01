/**
 * Supabase falso para testes de tela: sessão, login e RPCs controláveis.
 * Uso: vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));
 */
import { StrictMode, type ReactNode } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { ProvedorFeedback } from '@/components/ui/Feedback';
import { TabelasFalsas } from './tabelasFalsas';

type Ouvinte = (evento: string, sessao: Session | null) => void;

export function sessaoFalsa(email = 'dono@teste.com', nome = 'Lucas Teste'): Session {
  return {
    access_token: 'token',
    refresh_token: 'refresh',
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      email,
      user_metadata: { nome },
      app_metadata: {},
      aud: 'authenticated',
      created_at: '2026-01-01T00:00:00Z',
    },
  } as Session;
}

const resultadoOk = { data: {}, error: null };

const tabelas = new TabelasFalsas();

export const supabaseFalso = {
  tabelas,
  from: (tabela: string) => tabelas.from(tabela),
  sessao: null as Session | null,
  ouvintes: new Set<Ouvinte>(),
  situacao: { tem_acesso: true, motivo: 'TESTE', status: 'TESTE', plano: null, termina_em: '2099-01-01T00:00:00Z', agora: '2098-12-29T00:00:00Z' } as Record<string, unknown>,
  auth: {
    getSession: vi.fn(async () => ({ data: { session: supabaseFalso.sessao }, error: null })),
    onAuthStateChange: vi.fn((ouvinte: Ouvinte) => {
      supabaseFalso.ouvintes.add(ouvinte);
      return { data: { subscription: { unsubscribe: () => supabaseFalso.ouvintes.delete(ouvinte) } } };
    }),
    signInWithPassword: vi.fn(async (): Promise<{ data: unknown; error: unknown }> => resultadoOk),
    signUp: vi.fn(async (): Promise<{ data: unknown; error: unknown }> => ({ data: { user: { identities: [{}] }, session: null }, error: null })),
    resetPasswordForEmail: vi.fn(async (): Promise<{ data: unknown; error: unknown }> => resultadoOk),
    updateUser: vi.fn(async (): Promise<{ data: unknown; error: unknown }> => {
      supabaseFalso.emitir('USER_UPDATED', supabaseFalso.sessao);
      return resultadoOk;
    }),
    resend: vi.fn(async (): Promise<{ data: unknown; error: unknown }> => resultadoOk),
    signOut: vi.fn(async () => {
      supabaseFalso.emitir('SIGNED_OUT', null);
      return { error: null };
    }),
  },
  /** Respostas simuladas por RPC: (args) => { data, error }. */
  respostasRpc: {} as Record<string, (args: Record<string, unknown>) => { data: unknown; error: unknown }>,
  rpc: vi.fn(async (nome: string, args: Record<string, unknown> = {}): Promise<{ data: unknown; error: unknown }> => {
    if (nome === 'situacao_acesso') return { data: supabaseFalso.situacao, error: null };
    const resposta = supabaseFalso.respostasRpc[nome];
    if (resposta) return resposta(args);
    return { data: null, error: { code: 'PGRST202', message: `rpc ${nome} não simulada` } };
  }),
  // Imita o Supabase real: canal de mesmo nome é reaproveitado, on() depois de subscribe() lança
  // erro e a remoção só acontece depois (assíncrona).
  canais: new Map<string, { inscrito: boolean }>(),
  channel: vi.fn((nome: string) => {
    const estado = supabaseFalso.canais.get(nome) ?? { inscrito: false };
    supabaseFalso.canais.set(nome, estado);
    const canal = {
      nome,
      on: () => {
        if (estado.inscrito) throw new Error(`cannot add \`postgres_changes\` callbacks for realtime:${nome} after \`subscribe()\`.`);
        return canal;
      },
      subscribe: () => {
        estado.inscrito = true;
        return canal;
      },
    };
    return canal;
  }),
  removeChannel: vi.fn(async (canal: { nome: string }) => {
    await Promise.resolve();
    supabaseFalso.canais.delete(canal.nome);
    return 'ok';
  }),
  emitir(evento: string, sessao: Session | null) {
    supabaseFalso.sessao = sessao;
    supabaseFalso.ouvintes.forEach((o) => o(evento, sessao));
  },
  reiniciar() {
    supabaseFalso.sessao = null;
    supabaseFalso.ouvintes.clear();
    supabaseFalso.canais.clear();
    supabaseFalso.tabelas.limpar();
    supabaseFalso.respostasRpc = {};
    supabaseFalso.situacao = { tem_acesso: true, motivo: 'TESTE', status: 'TESTE', plano: null, termina_em: '2099-01-01T00:00:00Z', agora: '2098-12-29T00:00:00Z' };
    vi.clearAllMocks();
  },
};

export const moduloSupabase = {
  supabaseConfigurado: true,
  getSupabase: () => supabaseFalso,
};

/** Renderiza as rotas reais do app num endereço inicial. */
export function renderizarApp(rotas: RouteObject[], endereco: string, extra?: ReactNode) {
  const roteador = createMemoryRouter(rotas, { initialEntries: [endereco] });
  const clienteQuery = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // StrictMode igual ao main.tsx: monta tudo duas vezes e expõe efeitos mal limpos.
  const resultado = render(
    <StrictMode>
      <QueryClientProvider client={clienteQuery}>
        <ProvedorFeedback>
          <RouterProvider router={roteador} />
          {extra}
        </ProvedorFeedback>
      </QueryClientProvider>
    </StrictMode>,
  );
  return { ...resultado, roteador };
}
