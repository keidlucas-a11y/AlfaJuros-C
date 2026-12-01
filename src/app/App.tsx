import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, Outlet, RouterProvider, type RouteObject } from 'react-router-dom';
import { ProvedorFeedback } from '@/components/ui/Feedback';
import { RotaProtegida, RotaPublica } from '@/features/auth/guardas';
import { PaginaCadastro, PaginaEntrar, PaginaRecuperarSenha, PaginaRedefinirSenha } from '@/features/auth/paginas';
import { ProvedorSessao } from '@/features/auth/sessao';
import { GuardaAssinatura, PaginaAssinatura } from '@/features/assinatura/paginas';
import { codigoDoErro } from '@/lib/erros';
import { supabaseConfigurado } from '@/lib/supabase';
import { Layout } from './Layout';
import { TODOS_ITENS } from './navegacao';
import { PaginaEmReconstrucao, PaginaErro, PaginaNaoEncontrada, PaginaSemConfiguracao } from './paginas';
import { VitrineComponentes } from './VitrineComponentes';

export const clienteQuery = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      // Erro de regra/permissão não melhora tentando de novo; falha de rede, sim (uma vez).
      retry: (tentativas, erro) => tentativas < 1 && !['P0001', '28000', '42501', 'PGRST301'].includes(codigoDoErro(erro) ?? ''),
    },
    mutations: { retry: 0 },
  },
});

/** Raiz: a sessão precisa do roteador (para levar ao "redefinir senha"). */
function Raiz() {
  if (!supabaseConfigurado) return <PaginaSemConfiguracao />;
  return (
    <ProvedorSessao>
      <Outlet />
    </ProvedorSessao>
  );
}

const telasDoSistema: RouteObject[] = TODOS_ITENS.filter((item) => item.caminho !== '/assinatura').map((item) =>
  item.caminho === '/' ? { index: true, element: <PaginaEmReconstrucao item={item} /> } : { path: item.caminho.slice(1), element: <PaginaEmReconstrucao item={item} /> },
);

export const rotas: RouteObject[] = [
  {
    element: <Raiz />,
    errorElement: <PaginaErro />,
    children: [
      {
        element: <RotaPublica />,
        children: [
          { path: 'entrar', element: <PaginaEntrar /> },
          { path: 'cadastro', element: <PaginaCadastro /> },
          { path: 'recuperar-senha', element: <PaginaRecuperarSenha /> },
        ],
      },
      { path: 'redefinir-senha', element: <PaginaRedefinirSenha /> },
      {
        element: <RotaProtegida />,
        children: [
          {
            path: '/',
            element: <Layout />,
            children: [
              { path: 'assinatura', element: <PaginaAssinatura /> },
              {
                element: <GuardaAssinatura />,
                children: [
                  ...telasDoSistema,
                  ...(import.meta.env.DEV ? [{ path: 'dev/componentes', element: <VitrineComponentes /> }] : []),
                ],
              },
              { path: '*', element: <PaginaNaoEncontrada /> },
            ],
          },
        ],
      },
    ],
  },
];

const roteador = createBrowserRouter(rotas);

export function App() {
  return (
    <QueryClientProvider client={clienteQuery}>
      <ProvedorFeedback>
        <RouterProvider router={roteador} />
      </ProvedorFeedback>
    </QueryClientProvider>
  );
}
