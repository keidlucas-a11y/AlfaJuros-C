import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

beforeEach(() => {
  supabaseFalso.reiniciar();
  supabaseFalso.sessao = sessaoFalsa();
  supabaseFalso.tabelas.linhas('configuracoes').push({
    owner_id: supabaseFalso.sessao.user.id,
    taxa_juros_padrao: 35,
    multa_tipo_padrao: 'VALOR',
    multa_valor_padrao: 1000,
    multa_percentual_padrao: 0,
    juros_atraso_padrao: null,
    empresa_nome: '',
    empresa_documento: '',
    empresa_endereco: '',
    empresa_telefone: '',
    empresa_email: '',
    pix: {},
  });
});

describe('configurações', () => {
  it('salva empresa, PIX e padrões; mostra o PIX de teste', async () => {
    renderizarApp(rotas, '/configuracoes');
    await userEvent.type(await screen.findByLabelText('Nome'), 'Alfa Empréstimos');
    await userEvent.type(screen.getByLabelText('CPF ou CNPJ'), '12345678000190');
    expect(screen.getByLabelText('CPF ou CNPJ')).toHaveValue('12.345.678/0001-90');

    await userEvent.selectOptions(screen.getByLabelText('Tipo da chave'), 'EMAIL');
    await userEvent.type(screen.getByLabelText('Chave PIX'), 'pix@alfa.com');
    expect(screen.getByRole('button', { name: 'Salvar configurações' })).toBeDisabled(); // falta a cidade
    await userEvent.type(screen.getByLabelText('Cidade'), 'São Paulo');
    expect(screen.getByLabelText('PIX de teste')).toHaveTextContent(/^000201.*br\.gov\.bcb\.pix.*pix@alfa\.com.*ALFA EMPRESTIMOS.*SAO PAULO/);

    const taxa = screen.getByLabelText(/Taxa de juros/);
    await userEvent.clear(taxa);
    await userEvent.type(taxa, '30');
    await userEvent.click(screen.getByLabelText(/Juros de atraso iguais/));
    await userEvent.type(screen.getByLabelText(/Juros de atraso a cada 30 dias/), '20');

    await userEvent.click(screen.getByRole('button', { name: 'Salvar configurações' }));
    await waitFor(() =>
      expect(supabaseFalso.tabelas.linhas('configuracoes')[0]).toMatchObject({
        empresa_nome: 'Alfa Empréstimos',
        empresa_documento: '12345678000190',
        pix: { tipo: 'EMAIL', chave: 'pix@alfa.com', nome_recebedor: '', cidade: 'São Paulo' },
        taxa_juros_padrao: 30,
        juros_atraso_padrao: 20,
        multa_tipo_padrao: 'VALOR',
        multa_valor_padrao: 1000,
      }),
    );
  });

  it('chave PIX inválida bloqueia o salvamento', async () => {
    renderizarApp(rotas, '/configuracoes');
    await userEvent.selectOptions(await screen.findByLabelText('Tipo da chave'), 'CPF');
    await userEvent.type(screen.getByLabelText('Chave PIX'), '123');
    expect(screen.getByText('CPF precisa ter 11 dígitos.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar configurações' })).toBeDisabled();
  });
});
