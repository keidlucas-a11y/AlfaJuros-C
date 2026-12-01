import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import { CLIENTE_VAZIO, esquemaCliente, paraBanco, paraFormulario, type Cliente } from './esquema';
import { filtrarClientes } from './PaginaClientes';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

function cliente(extra: Partial<Cliente> = {}): Cliente {
  return {
    ...(paraBanco({ ...CLIENTE_VAZIO, nome: 'Fulano' }) as unknown as Cliente),
    id: crypto.randomUUID(),
    owner_id: 'dono',
    criado_em: '2026-01-02T10:00:00Z',
    atualizado_em: '2026-01-02T10:00:00Z',
    ...extra,
  } as Cliente;
}

beforeEach(() => {
  supabaseFalso.reiniciar();
  supabaseFalso.sessao = sessaoFalsa();
});

describe('esquema do cliente', () => {
  it('valida CPF, telefone, CEP e e-mail; vazio é permitido', () => {
    expect(esquemaCliente.safeParse({ ...CLIENTE_VAZIO, nome: 'Ana' }).success).toBe(true);
    const r = esquemaCliente.safeParse({ ...CLIENTE_VAZIO, nome: 'Ana', cpf: '111.111.111-11', telefone: '(11) 1234', cep: '123', email: 'x@' });
    expect(r.success).toBe(false);
    const erros = r.error!.issues.map((i) => i.path[0]);
    expect(erros).toEqual(expect.arrayContaining(['cpf', 'telefone', 'cep', 'email']));
  });

  it('grava sem máscaras, nome capitalizado e vazio como NULL; volta igual para o formulário', () => {
    const form = {
      ...CLIENTE_VAZIO,
      nome: '  maria DA silva ',
      cpf: '529.982.247-25',
      telefone: '(11) 91234-5678',
      cep: '01001-000',
      email: ' Maria@Email.COM ',
      uf: 'SP' as const,
      referencias: [
        { nome: 'João', parentesco: 'Irmão', telefone: '(11) 98888-7777' },
        { nome: '', parentesco: '', telefone: '' },
      ],
    };
    const banco = paraBanco(form);
    expect(banco).toMatchObject({
      nome: 'Maria da Silva',
      cpf: '52998224725',
      telefone: '11912345678',
      cep: '01001000',
      email: 'maria@email.com',
      rg: null,
      referencias: [{ nome: 'João', parentesco: 'Irmão', telefone: '11988887777' }],
    });
    const volta = paraFormulario(cliente(banco as Partial<Cliente>));
    expect(volta).toMatchObject({ cpf: '529.982.247-25', telefone: '(11) 91234-5678', cep: '01001-000', nome: 'Maria da Silva' });
    expect(volta.referencias).toHaveLength(1);
  });
});

describe('busca de clientes', () => {
  const lista = [
    cliente({ nome: 'José Conceição', cpf: '52998224725', cidade: 'São Paulo', status: 'ATIVO' }),
    cliente({ nome: 'Maria Souza', telefone: '11912345678', status: 'BLOQUEADO' }),
  ];
  it('encontra sem acento, por CPF ou telefone sem máscara, e respeita o filtro de status', () => {
    expect(filtrarClientes(lista, 'jose conceicao', 'TODOS')).toHaveLength(1);
    expect(filtrarClientes(lista, '529.982', 'TODOS')[0]!.nome).toBe('José Conceição');
    expect(filtrarClientes(lista, '91234', 'TODOS')[0]!.nome).toBe('Maria Souza');
    expect(filtrarClientes(lista, 'sao paulo', 'TODOS')).toHaveLength(1);
    expect(filtrarClientes(lista, '', 'BLOQUEADO')).toHaveLength(1);
    expect(filtrarClientes(lista, 'maria', 'ATIVO')).toHaveLength(0);
  });
});

describe('telas de clientes', () => {
  it('lista vazia convida a cadastrar; cadastro grava e abre a ficha', async () => {
    const { roteador } = renderizarApp(rotas, '/clientes');
    expect(await screen.findByText('Nenhum cliente ainda')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cadastrar cliente' }));

    const dialogo = await screen.findByRole('dialog', { name: 'Novo cliente' });
    const no = within(dialogo);
    await userEvent.click(no.getByRole('button', { name: 'Cadastrar cliente' }));
    expect(await no.findByText('Informe o nome completo.')).toBeInTheDocument();

    await userEvent.type(no.getByLabelText(/Nome completo/), 'ana paula lima');
    await userEvent.type(no.getByLabelText('CPF'), '52998224725');
    expect(no.getByLabelText('CPF')).toHaveValue('529.982.247-25');
    await userEvent.type(no.getByLabelText('Telefone'), '11912345678');
    await userEvent.click(no.getByRole('button', { name: 'Cadastrar cliente' }));

    await waitFor(() => expect(roteador.state.location.pathname).toMatch(/^\/clientes\/[0-9a-f-]{36}$/));
    expect(await screen.findByRole('heading', { level: 1, name: 'Ana Paula Lima' })).toBeInTheDocument();
    const [gravado] = supabaseFalso.tabelas.linhas('clientes');
    expect(gravado).toMatchObject({ nome: 'Ana Paula Lima', cpf: '52998224725', telefone: '11912345678', whatsapp: null });
    expect(screen.getByRole('link', { name: /WhatsApp/ })).toHaveAttribute('href', 'https://wa.me/5511912345678');
  });

  it('CPF duplicado mostra aviso claro e mantém o formulário aberto', async () => {
    supabaseFalso.tabelas.linhas('clientes').push(cliente({ nome: 'Existente' }));
    renderizarApp(rotas, '/clientes');
    await userEvent.click(await screen.findByRole('button', { name: 'Novo cliente' }));
    const no = within(await screen.findByRole('dialog', { name: 'Novo cliente' }));
    await userEvent.type(no.getByLabelText(/Nome completo/), 'Outro Nome');
    supabaseFalso.tabelas.proximoErro = { code: '23505', message: 'duplicate key value violates unique constraint "clientes_cpf_unico"' };
    await userEvent.click(no.getByRole('button', { name: 'Cadastrar cliente' }));
    expect(await screen.findByText('Já existe um cliente com este CPF.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Novo cliente' })).toBeInTheDocument();
  });

  it('CEP preenche o endereço', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' }))),
    );
    renderizarApp(rotas, '/clientes');
    await userEvent.click(await screen.findByRole('button', { name: 'Novo cliente' }));
    const no = within(await screen.findByRole('dialog', { name: 'Novo cliente' }));
    // Cadastro rápido: endereço fica em "Mais informações".
    expect(no.queryByLabelText('CEP')).not.toBeInTheDocument();
    expect(no.getByLabelText('Chave PIX')).toBeInTheDocument();
    await userEvent.click(no.getByRole('button', { name: /Mais informações/ }));
    await userEvent.type(no.getByLabelText('CEP'), '01001000');
    await waitFor(() => expect(no.getByLabelText('Rua')).toHaveValue('Praça da Sé'));
    expect(no.getByLabelText('Cidade')).toHaveValue('São Paulo');
    expect(no.getByLabelText('UF')).toHaveValue('SP');
    vi.unstubAllGlobals();
  });

  it('fechar com alterações pede confirmação', async () => {
    renderizarApp(rotas, '/clientes');
    await userEvent.click(await screen.findByRole('button', { name: 'Novo cliente' }));
    const no = within(await screen.findByRole('dialog', { name: 'Novo cliente' }));
    await userEvent.type(no.getByLabelText(/Nome completo/), 'Rascunho');
    await userEvent.click(no.getByRole('button', { name: 'Cancelar' }));
    expect(await screen.findByText('Descartar alterações?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo cliente' })).not.toBeInTheDocument());
  });

  it('excluir cliente com empréstimos explica o motivo', async () => {
    const c = cliente({ nome: 'Com Empréstimo' });
    supabaseFalso.tabelas.linhas('clientes').push(c);
    renderizarApp(rotas, `/clientes/${c.id}`);
    await screen.findByRole('heading', { level: 1, name: 'Com Empréstimo' });
    supabaseFalso.tabelas.proximoErro = { code: '23503', message: 'violates foreign key constraint' };
    await userEvent.click(screen.getByRole('button', { name: 'Excluir cliente' }));
    await userEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByText(/tem empréstimos ou vendas registrados/)).toBeInTheDocument();
  });

  it('cliente inexistente', async () => {
    renderizarApp(rotas, '/clientes/00000000-0000-4000-8000-000000000000');
    expect(await screen.findByText('Cliente não encontrado')).toBeInTheDocument();
  });
});
