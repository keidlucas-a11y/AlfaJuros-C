import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import { haQuanto } from './PaginaUsuarios';
import { funilDeUsuarios, grupoDoUsuario, linkWhatsappUsuario, naoComecou, receitaMensal, type UsuarioPlataforma } from './usuarios';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

const hoje = new Date().toISOString();

function usuario(extra: Partial<UsuarioPlataforma> & { id: string; email: string }): UsuarioPlataforma {
  return {
    nome: '',
    criado_em: hoje,
    ultimo_login: null,
    ultima_atividade: null,
    telefone: null,
    admin: false,
    status: 'TESTE',
    plano: null,
    bloqueada_em: null,
    bloqueio_motivo: null,
    acesso: { tem_acesso: true, motivo: 'TESTE', termina_em: '2026-12-10T12:00:00Z' },
    clientes: 0,
    contratos: 0,
    contratos_ativos: 0,
    ...extra,
  };
}

const ana = usuario({
  id: 'u-ana', email: 'ana@gmail.com', nome: 'Ana Souza', status: 'ATIVA', plano: 'MENSAL', telefone: '11999998888',
  acesso: { tem_acesso: true, motivo: 'ATIVA', plano: 'MENSAL', termina_em: '2027-01-04T12:00:00Z' },
  clientes: 12, contratos: 8, contratos_ativos: 5, ultimo_login: hoje,
});
const bruno = usuario({
  id: 'u-bruno', email: 'bruno@gmail.com', status: 'ATIVA', plano: 'ANUAL',
  acesso: { tem_acesso: true, motivo: 'ATIVA', plano: 'ANUAL', termina_em: '2027-12-01T12:00:00Z' },
});
const carla = usuario({ id: 'u-carla', email: 'carla@gmail.com', nome: 'Carla' });
const davi = usuario({ id: 'u-davi', email: 'davi@gmail.com', acesso: { tem_acesso: false, motivo: 'TESTE_EXPIRADO' } });
const eu = usuario({ id: 'u-admin', email: 'lucas@gmail.com', admin: true, status: 'ATIVA', plano: 'VITALICIO', acesso: { tem_acesso: true, motivo: 'VITALICIA', plano: 'VITALICIO' } });

describe('regras do painel de usuários', () => {
  it('agrupa, soma a receita recorrente e calcula "há quanto tempo"', () => {
    expect([ana, carla, davi].map(grupoDoUsuario)).toEqual(['PAGANDO', 'TESTE', 'VENCIDO']);
    expect(grupoDoUsuario({ ...ana, acesso: { tem_acesso: false, motivo: 'BLOQUEADA' } })).toBe('BLOQUEADO');
    // R$ 19,90 (Mensal) + R$ 97,00 / 12 (Anual); vitalício e admin não entram.
    expect(receitaMensal([ana, bruno, carla, eu])).toBe(1990 + 808);
    const agora = Date.parse('2026-12-05T12:00:00Z');
    expect(haQuanto(null, agora)).toBe('nunca');
    expect(haQuanto('2026-12-05T08:00:00Z', agora)).toBe('hoje');
    expect(haQuanto('2026-12-02T08:00:00Z', agora)).toBe('há 3 dias');
    expect(haQuanto('2026-10-01T08:00:00Z', agora)).toBe('há 2 meses');
  });

  it('WhatsApp: põe o 55 e muda a mensagem para quem não assinou', () => {
    expect(linkWhatsappUsuario(carla)).toBeNull();
    const url = new URL(linkWhatsappUsuario(ana)!);
    expect(url.pathname).toBe('/5511999998888');
    expect(url.searchParams.get('text')).toMatch(/^Oi, Ana! .*Tudo certo/);
    const teste = new URL(linkWhatsappUsuario({ ...carla, clientes: 3, telefone: '(21) 98888-7777' })!);
    expect(teste.searchParams.get('text')).toMatch(/testou o sistema/);
    const parado = new URL(linkWhatsappUsuario({ ...carla, telefone: '(21) 98888-7777' })!);
    expect(parado.searchParams.get('text')).toMatch(/ainda não cadastrou nenhum cliente/);
  });
});

describe('funil e quem não começou', () => {
  it('conta cada etapa em % dos cadastros, sem o admin', () => {
    // ana: cliente+contrato+assinou · bruno: só assinou · carla e davi: nada
    expect(funilDeUsuarios([ana, bruno, carla, davi, eu]).map((e) => [e.total, e.pct])).toEqual([
      [4, 100],
      [1, 25],
      [1, 25],
      [2, 50],
    ]);
    expect(funilDeUsuarios([]).every((e) => e.pct === 0)).toBe(true);
  });

  it('"não começou" = sem nenhum cliente; admin e bloqueado ficam de fora', () => {
    expect([ana, carla, davi, eu].map(naoComecou)).toEqual([false, true, true, false]);
    expect(naoComecou({ ...carla, acesso: { tem_acesso: false, motivo: 'BLOQUEADA' } })).toBe(false);
  });
});

describe('tela Usuários (admin)', () => {
  it('quem não é admin não vê', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.respostasRpc.eh_admin = () => ({ data: false, error: null });
    renderizarApp(rotas, '/admin/usuarios');
    expect(await screen.findByText('Só o dono do sistema vê os usuários da plataforma.')).toBeInTheDocument();
  });

  it('lista, filtra, abre o detalhe e bloqueia com confirmação', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.respostasRpc.eh_admin = () => ({ data: true, error: null });
    supabaseFalso.respostasRpc.admin_listar_usuarios = () => ({ data: [ana, bruno, carla, davi, eu], error: null });
    supabaseFalso.respostasRpc.admin_detalhe_usuario = () => ({
      data: {
        pagamentos: [{ tipo: 'purchase_approved', recebido_em: hoje, resultado: 'ATIVADA_MENSAL', valor: 19.9 }],
        liberacoes: [],
      },
      error: null,
    });
    const bloquear = vi.fn((_a: Record<string, unknown>) => ({ data: { bloqueada: true, acesso: {} }, error: null }));
    supabaseFalso.respostasRpc.admin_bloquear_usuario = bloquear;
    renderizarApp(rotas, '/admin/usuarios');

    expect(await screen.findByRole('heading', { name: 'Usuários', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText(/27,98/)).toBeInTheDocument();
    const tabela = screen.getByRole('table', { name: 'Usuários' });
    expect(within(tabela).getByText('Ana Souza')).toBeInTheDocument();
    expect(within(tabela).getByText('12 clientes · 8 contratos')).toBeInTheDocument();

    const funil = screen.getByRole('list', { name: 'Funil da plataforma' });
    expect(within(funil).getByText('Assinaram')).toBeInTheDocument();
    expect(screen.getByText('3 contas se cadastraram e não lançaram nenhum cliente.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver quem não começou' }));
    expect(screen.getByRole('button', { name: 'Não começaram (3)' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(screen.getByRole('table', { name: 'Usuários' })).queryByText('Ana Souza')).not.toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Usuários' })).getAllByText('Não começou')).toHaveLength(3);

    await userEvent.click(screen.getByRole('button', { name: 'Em teste (1)' }));
    expect(within(screen.getByRole('table', { name: 'Usuários' })).queryByText('Ana Souza')).not.toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Usuários' })).getByText('Carla')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Todos (5)' }));
    await userEvent.type(screen.getByPlaceholderText('Buscar por e-mail ou nome'), 'ana');
    await userEvent.click(within(screen.getByRole('table', { name: 'Usuários' })).getByText('Ana Souza'));

    const modal = await screen.findByRole('dialog', { name: 'Ana Souza' });
    expect(within(modal).getByRole('link', { name: /Chamar no WhatsApp/ })).toHaveAttribute('href', expect.stringContaining('wa.me/5511999998888'));
    expect(await within(modal).findByText('Compra aprovada')).toBeInTheDocument();
    expect(within(modal).getByText('R$ 19,90')).toBeInTheDocument();

    await userEvent.type(within(modal).getByLabelText(/Motivo/), 'Uso indevido');
    await userEvent.click(within(modal).getByRole('button', { name: 'Bloquear' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Bloquear conta?' });
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Bloquear' }));
    await waitFor(() => expect(bloquear).toHaveBeenCalledTimes(1));
    expect(bloquear.mock.calls[0]![0]).toMatchObject({ p_id: 'u-ana', p_bloquear: true, p_motivo: 'Uso indevido' });
  });

  it('admin não tem opção de bloquear a própria conta', async () => {
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.respostasRpc.eh_admin = () => ({ data: true, error: null });
    supabaseFalso.respostasRpc.admin_listar_usuarios = () => ({ data: [eu], error: null });
    supabaseFalso.respostasRpc.admin_detalhe_usuario = () => ({ data: { pagamentos: [], liberacoes: [] }, error: null });
    renderizarApp(rotas, '/admin/usuarios');
    await userEvent.click(within(await screen.findByRole('table', { name: 'Usuários' })).getByText('lucas@gmail.com'));
    const modal = await screen.findByRole('dialog', { name: 'lucas@gmail.com' });
    expect(within(modal).getByText('Administrador')).toBeInTheDocument();
    expect(within(modal).queryByRole('button', { name: 'Bloquear' })).not.toBeInTheDocument();
    expect(await within(modal).findByText('Nenhum pagamento ainda.')).toBeInTheDocument();
  });
});
