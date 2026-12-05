import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, Outlet, RouterProvider, type RouteObject } from 'react-router-dom';
import { ProvedorFeedback } from '@/components/ui/Feedback';
import { RotaProtegida, RotaPublica } from '@/features/auth/guardas';
import { PaginaCadastro, PaginaEntrar, PaginaRecuperarSenha, PaginaRedefinirSenha } from '@/features/auth/paginas';
import { ProvedorSessao } from '@/features/auth/sessao';
import { PaginaAcordos } from '@/features/acordos/PaginaAcordos';
import { PaginaNovoAcordo } from '@/features/acordos/PaginaNovoAcordo';
import { PaginaSimulador } from '@/features/simulador/PaginaSimulador';
import { PaginaCobrancas } from '@/features/cobrancas/PaginaCobrancas';
import { PaginaCalendario } from '@/features/calendario/PaginaCalendario';
import { PaginaCaixa } from '@/features/caixa/PaginaCaixa';
import { PaginaBrique } from '@/features/brique/PaginaBrique';
import { PaginaPainel } from '@/features/painel/PaginaPainel';
import { PaginaConfiguracoes } from '@/features/configuracoes/PaginaConfiguracoes';
import { PaginaRelatorios } from '@/features/relatorios/PaginaRelatorios';
import { PaginaAuditoria } from '@/features/auditoria/PaginaAuditoria';
import { PaginaBackup } from '@/features/backup/PaginaBackup';
import { PaginaPerfil } from '@/features/perfil/PaginaPerfil';
import { GuardaAssinatura, PaginaAssinatura } from '@/features/assinatura/paginas';
import { PaginaLiberarAcesso } from '@/features/admin/PaginaLiberarAcesso';
import { PaginaUsuarios } from '@/features/admin/PaginaUsuarios';
import { PaginaCliente } from '@/features/clientes/PaginaCliente';
import { PaginaClientes } from '@/features/clientes/PaginaClientes';
import { PaginaEmprestimo } from '@/features/emprestimos/PaginaEmprestimo';
import { PaginaEmprestimos } from '@/features/emprestimos/PaginaEmprestimos';
import { PaginaNovoEmprestimo } from '@/features/emprestimos/PaginaNovoEmprestimo';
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

/** Telas já reconstruídas; as demais mostram "Em reconstrução" até a etapa delas. */
const TELAS_PRONTAS: Record<string, ReactNode> = {
  '/': <PaginaPainel />,
  '/clientes': <PaginaClientes />,
  '/emprestimos': <PaginaEmprestimos />,
  '/acordos': <PaginaAcordos />,
  '/simulador': <PaginaSimulador />,
  '/cobrancas': <PaginaCobrancas />,
  '/calendario': <PaginaCalendario />,
  '/caixa': <PaginaCaixa />,
  '/brique': <PaginaBrique />,
  '/configuracoes': <PaginaConfiguracoes />,
  '/relatorios': <PaginaRelatorios />,
  '/auditoria': <PaginaAuditoria />,
  '/backup': <PaginaBackup />,
  '/perfil': <PaginaPerfil />,
};

const telasDoSistema: RouteObject[] = [
  ...TODOS_ITENS.filter((item) => item.caminho !== '/assinatura').map<RouteObject>((item) => {
    const elemento = TELAS_PRONTAS[item.caminho] ?? <PaginaEmReconstrucao item={item} />;
    return item.caminho === '/' ? { index: true, element: elemento } : { path: item.caminho.slice(1), element: elemento };
  }),
  { path: 'clientes/:id', element: <PaginaCliente /> },
  { path: 'emprestimos/novo', element: <PaginaNovoEmprestimo /> },
  { path: 'emprestimos/:id', element: <PaginaEmprestimo /> },
  { path: 'acordos/novo', element: <PaginaNovoAcordo /> },
  { path: 'admin', element: <PaginaLiberarAcesso /> },
  { path: 'admin/usuarios', element: <PaginaUsuarios /> },
];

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
