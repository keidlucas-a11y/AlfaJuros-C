import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, RouterProvider, type RouteObject } from 'react-router-dom';
import { ProvedorFeedback } from '@/components/ui/Feedback';
import { Layout } from './Layout';
import { TODOS_ITENS } from './navegacao';
import { PaginaEmReconstrucao, PaginaErro, PaginaNaoEncontrada } from './paginas';
import { VitrineComponentes } from './VitrineComponentes';

export const clienteQuery = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true },
    mutations: { retry: 0 },
  },
});

export const rotas: RouteObject[] = [
  {
    path: '/',
    element: <Layout />,
    errorElement: <PaginaErro />,
    children: [
      ...TODOS_ITENS.map<RouteObject>((item) =>
        item.caminho === '/'
          ? { index: true, element: <PaginaEmReconstrucao item={item} /> }
          : { path: item.caminho.slice(1), element: <PaginaEmReconstrucao item={item} /> },
      ),
      ...(import.meta.env.DEV ? [{ path: 'dev/componentes', element: <VitrineComponentes /> }] : []),
      { path: '*', element: <PaginaNaoEncontrada /> },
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
