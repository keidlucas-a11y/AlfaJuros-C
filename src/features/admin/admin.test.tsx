import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import { linkWhatsappSuporte, linkWhatsappVendas } from '@/features/assinatura/planos';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

const liberacao = {
  id: 'l1',
  email: 'ana@gmail.com',
  plano: 'ANUAL',
  valor: 3700,
  observacao: 'anúncio 3',
  status: 'APLICADA',
  criada_em: new Date().toISOString(),
  aplicada_em: new Date().toISOString(),
  nome: 'Ana',
  acesso: { tem_acesso: true, motivo: 'ATIVA', status: 'ATIVA', plano: 'ANUAL', termina_em: '2027-12-01T12:00:00Z' },
};

describe('liberar acesso (admin)', () => {
  it('quem não é admin não vê o menu nem a tela', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.respostasRpc.eh_admin = () => ({ data: false, error: null });
    renderizarApp(rotas, '/admin');
    expect(await screen.findByText('Só o dono do sistema pode liberar acessos.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Abrir menu' }));
    const menu = screen.getByRole('dialog', { name: 'Menu' });
    expect(within(menu).getByRole('link', { name: 'Clientes' })).toBeInTheDocument();
    expect(within(menu).queryByRole('link', { name: 'Liberar acesso' })).not.toBeInTheDocument();
  });

  it('admin libera pelo e-mail com o Anual (R$ 97,00) já preenchido', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.respostasRpc.eh_admin = () => ({ data: true, error: null });
    supabaseFalso.respostasRpc.admin_listar_liberacoes = () => ({ data: [liberacao], error: null });
    const liberar = vi.fn((_args: Record<string, unknown>) => ({ data: { liberacao_id: 'l2', aplicada: false, termina_em: null }, error: null }));
    supabaseFalso.respostasRpc.admin_liberar_acesso = liberar;
    renderizarApp(rotas, '/admin');

    expect(await screen.findByRole('heading', { name: 'Liberar acesso', level: 1 })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Abrir menu' }));
    const menu = screen.getByRole('dialog', { name: 'Menu' });
    await userEvent.click(await within(menu).findByRole('link', { name: 'Liberar acesso' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Menu da conta' }));
    expect(await screen.findByRole('link', { name: /Liberar acesso \(admin\)/ })).toHaveAttribute('href', '/admin');
    await userEvent.click(screen.getByRole('button', { name: 'Menu da conta' }));
    const tabela = await screen.findByRole('table', { name: 'Vendas e liberações' });
    expect(within(tabela).getByText('ana@gmail.com')).toBeInTheDocument();

    const form = screen.getByRole('form', { name: 'Liberar acesso' });
    await userEvent.click(within(form).getByRole('button', { name: /Liberar acesso/ }));
    expect(await within(form).findByText(/Digite o e-mail/)).toBeInTheDocument();
    expect(liberar).not.toHaveBeenCalled();

    await userEvent.type(within(form).getByLabelText(/E-mail do comprador/), ' Bruno@Gmail.com ');
    await userEvent.click(within(form).getByRole('button', { name: /Liberar acesso/ }));
    await waitFor(() => expect(liberar).toHaveBeenCalledTimes(1));
    expect(liberar.mock.calls[0]![0]).toMatchObject({ p_email: 'bruno@gmail.com', p_plano: 'ANUAL', p_valor: 9700 });
    expect(await screen.findByText(/Quando bruno@gmail.com criar a conta/)).toBeInTheDocument();
  });
});

describe('link do WhatsApp de vendas', () => {
  it('sem número não tem link; com número leva a mensagem com o e-mail', () => {
    expect(linkWhatsappVendas('a@b.com', '')).toBeNull();
    const url = new URL(linkWhatsappVendas('a@b.com', '+55 (11) 99999-0000')!);
    expect(url.origin + url.pathname).toBe('https://wa.me/5511999990000');
    expect(url.searchParams.get('text')).toContain('a@b.com');
  });

  it('vendas e suporte vão para o (71) 99338-2822', () => {
    expect(new URL(linkWhatsappVendas()!).pathname).toBe('/5571993382822');
    const suporte = new URL(linkWhatsappSuporte('a@b.com')!);
    expect(suporte.pathname).toBe('/5571993382822');
    expect(suporte.searchParams.get('text')).toBe('Olá! Preciso de ajuda com o AlfaJuros. Meu e-mail de cadastro é a@b.com.');
  });
});
