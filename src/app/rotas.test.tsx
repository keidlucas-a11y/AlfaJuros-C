import { act, screen, waitFor, within } from '@testing-library/react';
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

  it('suporte no WhatsApp no menu da conta e no menu lateral', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    renderizarApp(rotas, '/clientes');
    await screen.findByRole('heading', { level: 1, name: 'Clientes' });
    await userEvent.click(await screen.findByRole('button', { name: 'Menu da conta' }));
    expect(screen.getByRole('link', { name: 'Suporte no WhatsApp' })).toHaveAttribute('href', expect.stringContaining('wa.me/5571993382822'));
    await userEvent.click(screen.getByRole('button', { name: 'Abrir menu' }));
    const menu = screen.getByRole('dialog', { name: 'Menu' });
    expect(within(menu).getByRole('link', { name: 'Suporte no WhatsApp' })).toHaveAttribute('target', '_blank');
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

  it('teste expirado: qualquer tela vira a tela de pagamento com os 3 planos (Pix ou cartão na Cakto)', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.situacao = { tem_acesso: false, motivo: 'TESTE_EXPIRADO', status: 'TESTE', plano: null, termina_em: '2026-01-01T00:00:00Z' };
    renderizarApp(rotas, '/emprestimos');
    expect(await screen.findByRole('heading', { name: 'Seu acesso está pausado' })).toBeInTheDocument();
    expect(screen.getByText('Seu teste grátis terminou.')).toBeInTheDocument();

    const precos = { Mensal: ['R$ 19,90', 'm2xgmyr_1132544'], Anual: ['R$ 97,00', 'fvrdvxb_1132529'], Vitalício: ['R$ 197,00', 't6dv94b_1132551'] };
    for (const [nome, [preco, oferta]] of Object.entries(precos)) {
      const cartao = within(screen.getByRole('region', { name: `Plano ${nome}` }));
      expect(cartao.getByText(preco!)).toBeInTheDocument();
      const pix = new URL(cartao.getByRole('link', { name: /Pagar com Pix/ }).getAttribute('href')!);
      expect(pix.origin + pix.pathname).toBe(`https://pay.cakto.com.br/${oferta}`);
      // Link já sai com o e-mail e o id da conta: o webhook libera a conta certa.
      expect(pix.searchParams.get('email')).toBe('dono@teste.com');
      expect(pix.searchParams.get('sck')).toBe(supabaseFalso.sessao!.user.id);
      expect(cartao.getByRole('link', { name: /ou no cartão/ })).toHaveAttribute('href', pix.toString());
    }
    expect(screen.getByRole('button', { name: /Já paguei, verificar/ })).toBeInTheDocument();
  });

  it('conta nova (sem teste grátis): cai direto na escolha do plano, com a garantia de 7 dias', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.situacao = { tem_acesso: false, motivo: 'SEM_ASSINATURA' };
    renderizarApp(rotas, '/');
    expect(await screen.findByRole('heading', { name: 'Escolha seu plano' })).toBeInTheDocument();
    expect(screen.getByText('Você ainda não tem um plano.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Plano Mensal' })).toBeInTheDocument();
    expect(screen.getByText('Garantia de 7 dias:')).toBeInTheDocument();
  });

  it('teste grátis ainda valendo: a tela de assinatura já mostra os planos', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    renderizarApp(rotas, '/assinatura');
    expect(await screen.findByRole('region', { name: 'Plano Anual' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Seu acesso está pausado' })).not.toBeInTheDocument();
  });

  it('pagou: a tela destrava sozinha quando a assinatura muda', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.situacao = { tem_acesso: false, motivo: 'TESTE_EXPIRADO', status: 'TESTE', plano: null, termina_em: '2026-01-01T00:00:00Z' };
    renderizarApp(rotas, '/clientes');
    expect(await screen.findByRole('heading', { name: 'Seu acesso está pausado' })).toBeInTheDocument();
    supabaseFalso.situacao = { tem_acesso: true, motivo: 'ATIVA', status: 'ATIVA', plano: 'MENSAL', termina_em: '2099-01-01T00:00:00Z' };
    await userEvent.click(screen.getByRole('button', { name: /Já paguei, verificar/ }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Seu acesso está pausado' })).not.toBeInTheDocument());
  });

  it('vitalício: não oferece planos', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.situacao = { tem_acesso: true, motivo: 'VITALICIA', status: 'ATIVA', plano: 'VITALICIO', termina_em: null };
    renderizarApp(rotas, '/assinatura');
    expect(await screen.findByText('Plano Vitalício ativo. Seu acesso não expira.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Planos' })).not.toBeInTheDocument();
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
