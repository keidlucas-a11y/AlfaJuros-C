import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import { rotas } from './App';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

beforeEach(() => supabaseFalso.reiniciar());

describe('proteção das rotas', () => {
  it('sem login, qualquer tela leva ao login e depois volta para ela', async () => {
    const { roteador } = renderizarApp(rotas, '/emprestimos');
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument();
    expect(roteador.state.location.pathname).toBe('/entrar');

    supabaseFalso.auth.signInWithPassword.mockImplementationOnce(async () => {
      supabaseFalso.emitir('SIGNED_IN', sessaoFalsa());
      return { data: {}, error: null };
    });
    await userEvent.type(screen.getByLabelText('E-mail'), 'Dono@Teste.com ');
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo123');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(supabaseFalso.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'dono@teste.com', password: 'segredo123' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Empréstimos' })).toBeInTheDocument();
    expect(roteador.state.location.pathname).toBe('/emprestimos');
  });

  it('logado: cada módulo tem URL própria e rota desconhecida mostra 404', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    const { unmount } = renderizarApp(rotas, '/caixa');
    expect(await screen.findByRole('heading', { level: 1, name: 'Caixa' })).toBeInTheDocument();
    unmount();
    renderizarApp(rotas, '/nao-existe');
    expect(await screen.findByText('Página não encontrada')).toBeInTheDocument();
  });

  it('logado não vê o login: vai direto para o sistema', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    const { roteador } = renderizarApp(rotas, '/entrar');
    await waitFor(() => expect(roteador.state.location.pathname).toBe('/'));
  });

  it('sair limpa a sessão e volta ao login', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    const { roteador } = renderizarApp(rotas, '/clientes');
    await screen.findByRole('heading', { level: 1, name: 'Clientes' });
    await userEvent.click(await screen.findByRole('button', { name: 'Menu da conta' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));
    await waitFor(() => expect(roteador.state.location.pathname).toBe('/entrar'));
  });

  it('link de recuperação abre a tela de nova senha', async () => {
    const { roteador } = renderizarApp(rotas, '/entrar');
    await screen.findByRole('heading', { name: 'Entrar' });
    act(() => supabaseFalso.emitir('PASSWORD_RECOVERY', sessaoFalsa()));
    await waitFor(() => expect(roteador.state.location.pathname).toBe('/redefinir-senha'));
    expect(await screen.findByRole('heading', { name: 'Nova senha' })).toBeInTheDocument();
  });
});

describe('assinatura', () => {
  it('teste grátis: aviso com dias restantes no topo', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    renderizarApp(rotas, '/');
    expect(await screen.findByRole('link', { name: 'Teste grátis: 3 dias restantes.' })).toBeInTheDocument();
  });

  it('sem acesso: qualquer tela mostra a oferta de renovação por Pix (X1)', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.situacao = { tem_acesso: false, motivo: 'TESTE_EXPIRADO', status: 'TESTE', plano: null, termina_em: '2026-01-01T00:00:00Z' };
    renderizarApp(rotas, '/emprestimos');
    expect(await screen.findByRole('heading', { name: 'Seu acesso está pausado' })).toBeInTheDocument();
    expect(screen.getByText('Seu teste grátis terminou.')).toBeInTheDocument();
    expect(screen.getByText('R$ 37,00')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Como renovar' })).toBeInTheDocument();
    const whatsapp = new URL(screen.getByRole('link', { name: /Renovar pelo WhatsApp/ }).getAttribute('href')!);
    expect(whatsapp.origin + whatsapp.pathname).toBe('https://wa.me/5511967126376');
    expect(whatsapp.searchParams.get('text')).toContain('dono@teste.com');
    expect(screen.queryByRole('link', { name: /Assinar/ })).not.toBeInTheDocument();
  });

  it('vitalício: não oferece planos', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.situacao = { tem_acesso: true, motivo: 'VITALICIA', status: 'ATIVA', plano: 'VITALICIO', termina_em: null };
    renderizarApp(rotas, '/assinatura');
    expect(await screen.findByText('Plano Vitalício ativo. Seu acesso não expira.')).toBeInTheDocument();
    expect(screen.queryByText('R$ 37,00')).not.toBeInTheDocument();
  });

  it('erro ao consultar a assinatura mostra mensagem em português e permite tentar de novo', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.rpc.mockImplementationOnce(async () => ({ data: null, error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch' } }));
    renderizarApp(rotas, '/');
    expect(await screen.findByText(/Sem conexão com o servidor/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Tentar de novo/i }));
    expect(await screen.findByRole('link', { name: 'Teste grátis: 3 dias restantes.' })).toBeInTheDocument();
  });
});
