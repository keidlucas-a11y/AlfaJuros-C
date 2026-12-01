/**
 * Supabase falso para testes de tela: sessão, login e RPCs controláveis.
 * Uso: vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));
 */
import type { ReactNode } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { ProvedorFeedback } from '@/components/ui/Feedback';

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

export const supabaseFalso = {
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
  rpc: vi.fn(async (nome: string): Promise<{ data: unknown; error: unknown }> => {
    if (nome === 'situacao_acesso') return { data: supabaseFalso.situacao, error: null };
    return { data: null, error: { code: 'PGRST202', message: `rpc ${nome} não simulada` } };
  }),
  channel: vi.fn(() => {
    const canal = { on: () => canal, subscribe: () => canal };
    return canal;
  }),
  removeChannel: vi.fn(async () => 'ok'),
  emitir(evento: string, sessao: Session | null) {
    supabaseFalso.sessao = sessao;
    supabaseFalso.ouvintes.forEach((o) => o(evento, sessao));
  },
  reiniciar() {
    supabaseFalso.sessao = null;
    supabaseFalso.ouvintes.clear();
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
  const resultado = render(
    <QueryClientProvider client={clienteQuery}>
      <ProvedorFeedback>
        <RouterProvider router={roteador} />
        {extra}
      </ProvedorFeedback>
    </QueryClientProvider>,
  );
  return { ...resultado, roteador };
}
