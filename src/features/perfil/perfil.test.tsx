import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

beforeEach(() => {
  supabaseFalso.reiniciar();
  supabaseFalso.sessao = sessaoFalsa();
  supabaseFalso.tabelas.linhas('perfis').push({ id: supabaseFalso.sessao.user.id, nome: 'Lucas Teste', email: 'dono@teste.com', avatar: null });
  supabaseFalso.auth.signInWithPassword.mockClear();
  supabaseFalso.auth.updateUser.mockClear();
  supabaseFalso.auth.signOut.mockClear();
});

describe('meu perfil', () => {
  it('troca nome e avatar: salva no perfil e na conta', async () => {
    renderizarApp(rotas, '/perfil');
    const nome = await screen.findByLabelText(/Seu nome/);
    await userEvent.clear(nome);
    await userEvent.type(nome, 'Lucas Keid');
    await userEvent.click(within(screen.getByRole('radiogroup', { name: 'Avatar' })).getByRole('radio', { name: 'Raio Volt' }));
    expect(screen.getByRole('radio', { name: 'Raio Volt' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }));
    await waitFor(() => expect(supabaseFalso.tabelas.linhas('perfis')[0]).toMatchObject({ nome: 'Lucas Keid', avatar: 'raio_volt' }));
    expect(supabaseFalso.auth.updateUser).toHaveBeenCalledWith({ data: { nome: 'Lucas Keid' } });
  });

  it('trocar senha confere a atual antes', async () => {
    supabaseFalso.auth.signInWithPassword.mockResolvedValueOnce({ data: null, error: { message: 'Invalid login credentials' } });
    renderizarApp(rotas, '/perfil');
    await userEvent.type(await screen.findByLabelText('Senha atual'), 'errada');
    await userEvent.type(screen.getByLabelText('Nova senha'), 'NovaSenha#2026');
    await userEvent.type(screen.getByLabelText('Repita a nova senha'), 'NovaSenha#2026');
    await userEvent.click(screen.getByRole('button', { name: 'Trocar senha' }));
    expect(await screen.findByText('A senha atual não confere.')).toBeInTheDocument();
    expect(supabaseFalso.auth.updateUser).not.toHaveBeenCalled();

    const atual = screen.getByLabelText('Senha atual');
    await userEvent.clear(atual);
    await userEvent.type(atual, 'certa');
    await userEvent.click(screen.getByRole('button', { name: 'Trocar senha' }));
    await waitFor(() => expect(supabaseFalso.auth.updateUser).toHaveBeenCalledWith({ password: 'NovaSenha#2026' }));
    expect(supabaseFalso.auth.signInWithPassword).toHaveBeenLastCalledWith({ email: 'dono@teste.com', password: 'certa' });
  });

  it('senhas diferentes bloqueiam o botão', async () => {
    renderizarApp(rotas, '/perfil');
    await userEvent.type(await screen.findByLabelText('Senha atual'), 'x');
    await userEvent.type(screen.getByLabelText('Nova senha'), 'NovaSenha#2026');
    await userEvent.type(screen.getByLabelText('Repita a nova senha'), 'Outra#2026');
    expect(screen.getByText('As senhas não conferem.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trocar senha' })).toBeDisabled();
  });

  it('sair de todos os aparelhos pede confirmação', async () => {
    renderizarApp(rotas, '/perfil');
    await userEvent.click(await screen.findByRole('button', { name: 'Sair de todos os aparelhos' }));
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Sair de todos os aparelhos?' })).getByRole('button', { name: 'Sair de todos' }));
    await waitFor(() => expect(supabaseFalso.auth.signOut).toHaveBeenCalledWith({ scope: 'global' }));
  });
});
