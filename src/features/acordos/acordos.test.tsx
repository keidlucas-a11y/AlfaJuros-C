import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { adicionarDias, adicionarMeses, hoje } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { calcularAcordo } from '@/lib/juros';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import type { ResumoEmprestimo } from '@/features/emprestimos/rotulos';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

const CLIENTE = { id: 'c1111111-1111-4111-8111-111111111111', nome: 'Maria Souza', status: 'ATIVO', cpf: null, telefone: '11912345678', whatsapp: null, limite_credito: 0 };
const A = 'e1111111-1111-4111-8111-111111111111';
const B = 'e2222222-2222-4222-8222-222222222222';

function resumo(extra: Partial<ResumoEmprestimo>): ResumoEmprestimo {
  return {
    id: crypto.randomUUID(),
    owner_id: 'dono',
    numero: 1,
    cliente_id: CLIENTE.id,
    cliente_nome: CLIENTE.nome,
    cliente_telefone: CLIENTE.telefone,
    tipo: 'NORMAL',
    status: 'ATIVO',
    data_emprestimo: '2026-01-10',
    valor_principal: 100000,
    taxa_juros: 35,
    valor_juros: 35000,
    valor_total: 135000,
    entrada: 0,
    quantidade_parcelas: 1,
    periodicidade: 'MENSAL',
    primeiro_vencimento: '2026-02-10',
    encerrado_em: null,
    renegociado_para: null,
    criado_em: '2026-01-10T10:00:00Z',
    parcelas_pagas: 0,
    parcelas_abertas: 1,
    parcelas_atrasadas: 0,
    proximo_vencimento: '2099-02-10',
    dias_atraso: 0,
    saldo: 135000,
    saldo_principal: 100000,
    encargos: 0,
    total_devido: 135000,
    total_recebido: 0,
    ...extra,
  };
}

function contrato(id: string, numero: number) {
  return {
    id,
    numero,
    cliente_id: CLIENTE.id,
    tipo: 'NORMAL',
    status: 'ATIVO',
    data_emprestimo: '2026-01-10',
    valor_principal: 100000,
    taxa_juros: 35,
    valor_juros: 35000,
    valor_total: 135000,
    quantidade_parcelas: 1,
    periodicidade: 'MENSAL',
    multa_tipo: 'VALOR',
    multa_valor: 1000,
    multa_percentual: 0,
    juros_atraso_percentual: 35,
    entrada: 0,
    forma_liberacao: 'PIX',
  };
}

function parcela(emprestimoId: string, vencimento: string, atraso = { dias: 0, multa: 0, juros: 0 }) {
  return {
    id: `p-${emprestimoId}`,
    emprestimo_id: emprestimoId,
    numero: 1,
    vencimento,
    vencimento_original: vencimento,
    rolagens: 0,
    valor: 135000,
    valor_principal: 100000,
    valor_juros: 35000,
    pago_principal: 0,
    pago_juros: 0,
    desconto: 0,
    encargos_desde: null,
    encargos_abatidos: 0,
    status: 'EM_ABERTO',
    saldo: 135000,
    atrasada: atraso.dias > 0,
    dias_atraso: atraso.dias,
    multa: atraso.multa,
    juros_atraso: atraso.juros,
    total_devido: 135000 + atraso.multa + atraso.juros,
  };
}

beforeEach(() => {
  supabaseFalso.reiniciar();
  supabaseFalso.sessao = sessaoFalsa();
  supabaseFalso.tabelas.linhas('configuracoes').push({ owner_id: 'dono', taxa_juros_padrao: 35, multa_tipo_padrao: 'VALOR', multa_valor_padrao: 1000, multa_percentual_padrao: 0, juros_atraso_padrao: null });
  supabaseFalso.tabelas.linhas('clientes').push({ ...CLIENTE });
  // A: 45 dias de atraso (R$ 1.350 + R$ 450 de multa, ×1,35 = R$ 2.430). B: em dia (R$ 1.350).
  supabaseFalso.tabelas.linhas('emprestimos_resumo').push(
    resumo({ id: A, numero: 3, parcelas_atrasadas: 1, dias_atraso: 45, total_devido: 243000 }),
    resumo({ id: B, numero: 4 }),
  );
  supabaseFalso.tabelas.linhas('emprestimos').push(contrato(A, 3), contrato(B, 4));
  supabaseFalso.tabelas.linhas('parcelas_situacao').push(parcela(A, adicionarDias(hoje(), -45), { dias: 45, multa: 45000, juros: 63000 }), parcela(B, adicionarDias(hoje(), 10)));
});

describe('cálculo do acordo', () => {
  it('capital vira principal, o resto é juros; centavos sobram na última parcela', () => {
    const a = calcularAcordo(centavos(150000), centavos(200000), centavos(20000), 4);
    expect(a).toMatchObject({ financiado: 180000, principal: 150000, juros: 30000, taxa: 20 });
    expect(a.parcelas.map((p) => p.valor)).toEqual([45000, 45000, 45000, 45000]);
    const b = calcularAcordo(centavos(100000), centavos(100000), centavos(0), 3);
    expect(b.parcelas.map((p) => p.valor)).toEqual([33333, 33333, 33334]);
    expect(b.juros).toBe(0);
  });

  it('acordo abaixo do capital: tudo é principal, sem juros', () => {
    const a = calcularAcordo(centavos(200000), centavos(150000), centavos(50000), 2);
    expect(a).toMatchObject({ financiado: 100000, principal: 100000, juros: 0, taxa: 0 });
  });

  it('entrada igual ou maior que o valor é recusada', () => {
    expect(() => calcularAcordo(centavos(1000), centavos(1000), centavos(1000), 1)).toThrow();
  });
});

describe('novo acordo', () => {
  it('vindo de um contrato: já marca só ele, mostra a dívida atualizada e envia os valores certos', async () => {
    let args: Record<string, unknown> = {};
    supabaseFalso.respostasRpc.criar_acordo = (a) => {
      args = a;
      return { data: { emprestimo_id: 'ac1', numero: 9, divida_original: 243000 }, error: null };
    };
    const { roteador } = renderizarApp(rotas, `/acordos/novo?cliente=${CLIENTE.id}&contrato=${A}`);
    expect(await screen.findByRole('heading', { name: 'Novo acordo' })).toBeInTheDocument();

    const lista = within(await screen.findByRole('list', { name: 'Contratos ativos' }));
    expect(lista.getByRole('checkbox', { name: /Contrato nº 3/ })).toBeChecked();
    expect(lista.getByRole('checkbox', { name: /Contrato nº 4/ })).not.toBeChecked();

    const resumoAcordo = screen.getByRole('heading', { name: 'Resumo do acordo' }).closest('section')!;
    await waitFor(() => expect(within(resumoAcordo).getByText('Dívida atualizada').nextSibling).toHaveTextContent('R$ 2.430,00'));

    // Desconto: fecha por R$ 2.000 com R$ 200 de entrada, em 3 parcelas.
    const valor = screen.getByLabelText(/Valor do acordo/);
    await userEvent.clear(valor);
    await userEvent.type(valor, '200000');
    await userEvent.type(screen.getByLabelText(/Entrada/), '20000');
    const qtd = screen.getByLabelText(/Quantidade de parcelas/);
    await userEvent.clear(qtd);
    await userEvent.type(qtd, '3');
    expect(within(resumoAcordo).getByText('Desconto')).toBeInTheDocument();
    expect(within(resumoAcordo).getByText(/3 parcelas de/)).toHaveTextContent('3 parcelas de R$ 600,00');

    await userEvent.click(screen.getByRole('button', { name: 'Fechar acordo' }));
    const confirmacao = within(await screen.findByRole('dialog', { name: 'Fechar o acordo?' }));
    await userEvent.click(confirmacao.getByRole('button', { name: 'Fechar acordo' }));

    await waitFor(() => expect(roteador.state.location.pathname).toBe('/emprestimos/ac1'));
    expect(args).toMatchObject({
      p_emprestimo_ids: [A],
      p_valor_total: 200000,
      p_entrada: 20000,
      p_quantidade_parcelas: 3,
      p_periodicidade: 'MENSAL',
      p_primeiro_vencimento: adicionarMeses(hoje(), 1),
      p_forma_entrada: 'PIX',
      p_data: hoje(),
    });
  });

  it('sem contrato de origem: marca todos os ativos e soma as dívidas', async () => {
    renderizarApp(rotas, `/acordos/novo?cliente=${CLIENTE.id}`);
    const lista = within(await screen.findByRole('list', { name: 'Contratos ativos' }));
    expect(lista.getAllByRole('checkbox').every((c) => (c as HTMLInputElement).checked)).toBe(true);
    const resumoAcordo = screen.getByRole('heading', { name: 'Resumo do acordo' }).closest('section')!;
    await waitFor(() => expect(within(resumoAcordo).getByText('Dívida atualizada').nextSibling).toHaveTextContent('R$ 3.780,00'));

    await userEvent.click(lista.getByRole('checkbox', { name: /Contrato nº 3/ }));
    await userEvent.click(lista.getByRole('checkbox', { name: /Contrato nº 4/ }));
    expect(screen.getByText('Marque ao menos um contrato.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fechar acordo' })).toBeDisabled();
  });

  it('erro do servidor aparece em português', async () => {
    supabaseFalso.respostasRpc.criar_acordo = () => ({ data: null, error: { code: 'P0001', message: 'O contrato nº 3 não está ativo.' } });
    renderizarApp(rotas, `/acordos/novo?cliente=${CLIENTE.id}&contrato=${A}`);
    const botao = await screen.findByRole('button', { name: 'Fechar acordo' });
    await waitFor(() => expect(botao).toBeEnabled());
    await userEvent.click(botao);
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Fechar o acordo?' })).getByRole('button', { name: 'Fechar acordo' }));
    expect(await screen.findByText('O contrato nº 3 não está ativo.')).toBeInTheDocument();
  });
});

describe('lista de acordos', () => {
  it('mostra só acordos, com valor incluindo a entrada', async () => {
    supabaseFalso.tabelas
      .linhas('emprestimos_resumo')
      .push(resumo({ numero: 9, tipo: 'ACORDO', valor_total: 180000, entrada: 20000, quantidade_parcelas: 3, total_devido: 180000 }));
    renderizarApp(rotas, '/acordos');
    const tabela = await screen.findByRole('table', { name: 'Acordos' });
    expect(within(tabela).getByText(/Acordo nº 9/)).toBeInTheDocument();
    expect(within(tabela).queryByText(/Contrato nº/)).not.toBeInTheDocument();
    expect(within(tabela).getAllByText('R$ 2.000,00').length).toBeGreaterThan(0);
  });

  it('contrato ativo tem o botão "Fazer acordo" que leva ao formulário', async () => {
    const { roteador } = renderizarApp(rotas, `/emprestimos/${A}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Fazer acordo' }));
    await waitFor(() => expect(roteador.state.location.pathname).toBe('/acordos/novo'));
    expect(roteador.state.location.search).toContain(`contrato=${A}`);
  });
});
