import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { renderizarApp, supabaseFalso } from '@/test/supabaseFalso';
import { forcaSenha } from './esquemas';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

beforeEach(() => supabaseFalso.reiniciar());

describe('login', () => {
  it('valida antes de enviar e traduz o erro do servidor', async () => {
    renderizarApp(rotas, '/entrar');
    await userEvent.click(await screen.findByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Informe o e-mail.')).toBeInTheDocument();
    expect(screen.getByText('Informe a senha.')).toBeInTheDocument();
    expect(supabaseFalso.auth.signInWithPassword).not.toHaveBeenCalled();

    supabaseFalso.auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { code: 'invalid_credentials', message: 'Invalid login credentials' } });
    await userEvent.type(screen.getByLabelText('E-mail'), 'a@b.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
  });

  it('e-mail não confirmado oferece reenviar a confirmação', async () => {
    renderizarApp(rotas, '/entrar');
    supabaseFalso.auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { code: 'email_not_confirmed', message: 'Email not confirmed' } });
    await userEvent.type(await screen.findByLabelText('E-mail'), 'a@b.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Reenviar e-mail de confirmação' }));
    expect(supabaseFalso.auth.resend).toHaveBeenCalledWith(expect.objectContaining({ type: 'signup', email: 'a@b.com' }));
    expect(await screen.findByText('E-mail de confirmação reenviado.')).toBeInTheDocument();
  });

  it('mostrar/ocultar senha', async () => {
    renderizarApp(rotas, '/entrar');
    const senha = await screen.findByLabelText('Senha');
    expect(senha).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }));
    expect(senha).toHaveAttribute('type', 'text');
  });
});

describe('cadastro', () => {
  async function preencher(dados: { nome?: string; email?: string; senha?: string; confirmacao?: string }) {
    if (dados.nome) await userEvent.type(await screen.findByLabelText('Seu nome'), dados.nome);
    if (dados.email) await userEvent.type(screen.getByLabelText('E-mail'), dados.email);
    if (dados.senha) await userEvent.type(screen.getByLabelText('Senha'), dados.senha);
    if (dados.confirmacao) await userEvent.type(screen.getByLabelText('Confirmar senha'), dados.confirmacao);
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
  }

  it('exige senha forte e confirmação igual', async () => {
    renderizarApp(rotas, '/cadastro');
    await preencher({ nome: 'Lucas', email: 'l@b.com', senha: 'abcdefgh', confirmacao: 'outra' });
    expect(await screen.findByText('Inclua pelo menos um número.')).toBeInTheDocument();
    expect(screen.getByText('As senhas não conferem.')).toBeInTheDocument();
    expect(supabaseFalso.auth.signUp).not.toHaveBeenCalled();
  });

  it('cria a conta com o nome e pede para confirmar o e-mail', async () => {
    renderizarApp(rotas, '/cadastro');
    await preencher({ nome: '  Lucas Keid ', email: 'Novo@B.com', senha: 'senhaForte1', confirmacao: 'senhaForte1' });
    expect(await screen.findByRole('heading', { name: 'Confirme seu e-mail' })).toBeInTheDocument();
    expect(screen.getByText('novo@b.com')).toBeInTheDocument();
    expect(supabaseFalso.auth.signUp).toHaveBeenCalledWith({
      email: 'novo@b.com',
      password: 'senhaForte1',
      options: { data: { nome: 'Lucas Keid' }, emailRedirectTo: `${window.location.origin}/` },
    });
  });

  it('e-mail já cadastrado é avisado', async () => {
    supabaseFalso.auth.signUp.mockResolvedValueOnce({ data: { user: { identities: [] }, session: null }, error: null });
    renderizarApp(rotas, '/cadastro');
    await preencher({ nome: 'Lucas', email: 'ja@b.com', senha: 'senhaForte1', confirmacao: 'senhaForte1' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Já existe uma conta com este e-mail.');
  });
});

describe('recuperar senha', () => {
  it('não revela se o e-mail existe', async () => {
    supabaseFalso.auth.resetPasswordForEmail.mockResolvedValueOnce({ data: {}, error: { code: 'user_not_found', message: '' } });
    renderizarApp(rotas, '/recuperar-senha');
    await userEvent.type(await screen.findByLabelText('E-mail'), 'quem@b.com');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar link' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Se existir uma conta com quem@b.com');
    expect(supabaseFalso.auth.resetPasswordForEmail).toHaveBeenCalledWith('quem@b.com', {
      redirectTo: `${window.location.origin}/redefinir-senha`,
    });
  });

  it('link expirado (sem sessão) oferece pedir outro', async () => {
    renderizarApp(rotas, '/redefinir-senha');
    expect(await screen.findByRole('heading', { name: 'Link inválido ou expirado' })).toBeInTheDocument();
  });

  it('com sessão de recuperação, salva a nova senha', async () => {
    const { sessaoFalsa } = await import('@/test/supabaseFalso');
    supabaseFalso.sessao = sessaoFalsa();
    const { roteador } = renderizarApp(rotas, '/redefinir-senha');
    await userEvent.type(await screen.findByLabelText('Nova senha'), 'novaSenha9');
    await userEvent.type(screen.getByLabelText('Confirmar nova senha'), 'novaSenha9');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(supabaseFalso.auth.updateUser).toHaveBeenCalledWith({ password: 'novaSenha9' });
    await waitFor(() => expect(roteador.state.location.pathname).toBe('/'));
  });
});

it('forcaSenha', () => {
  expect(forcaSenha('')).toBe(0);
  expect(forcaSenha('abc')).toBe(1);
  expect(forcaSenha('abcdefgh')).toBe(1);
  expect(forcaSenha('Abcdefgh1234!')).toBe(4);
});
