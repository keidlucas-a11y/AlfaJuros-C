import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { adicionarDias, adicionarMeses, hoje } from '@/lib/datas';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import { filtrarEmprestimos } from './PaginaEmprestimos';
import { primeiroVencimentoPadrao } from './PaginaNovoEmprestimo';
import type { ResumoEmprestimo } from './rotulos';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

const CLIENTE = { id: 'c1111111-1111-4111-8111-111111111111', nome: 'Maria Souza', status: 'ATIVO', cpf: null, telefone: '11912345678', whatsapp: null, limite_credito: 0 };

function resumo(extra: Partial<ResumoEmprestimo> = {}): ResumoEmprestimo {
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

beforeEach(() => {
  supabaseFalso.reiniciar();
  supabaseFalso.sessao = sessaoFalsa();
  supabaseFalso.tabelas.linhas('configuracoes').push({
    owner_id: 'dono',
    taxa_juros_padrao: 35,
    multa_tipo_padrao: 'VALOR',
    multa_valor_padrao: 1000,
    multa_percentual_padrao: 0,
    juros_atraso_padrao: null,
    empresa_nome: 'Alfa Empréstimos',
  });
  supabaseFalso.tabelas.linhas('clientes').push({ ...CLIENTE });
});

describe('regras da lista', () => {
  const lista = [
    resumo({ numero: 1, cliente_nome: 'Ana', parcelas_atrasadas: 1, dias_atraso: 5 }),
    resumo({ numero: 2, cliente_nome: 'Bruno', parcelas_atrasadas: 2, dias_atraso: 40 }),
    resumo({ numero: 3, cliente_nome: 'Carla', status: 'QUITADO' }),
    resumo({ numero: 4, cliente_nome: 'João', status: 'EM_ANALISE' }),
  ];
  it('filtros e ordenação: atrasados do mais atrasado ao menos', () => {
    expect(filtrarEmprestimos(lista, 'ATRASADOS', '').map((e) => e.numero)).toEqual([2, 1]);
    expect(filtrarEmprestimos(lista, 'ENCERRADOS', '').map((e) => e.numero)).toEqual([3]);
    expect(filtrarEmprestimos(lista, 'EM_ANALISE', '').map((e) => e.numero)).toEqual([4]);
    expect(filtrarEmprestimos(lista, 'TODOS', 'joao').map((e) => e.numero)).toEqual([4]);
    expect(filtrarEmprestimos(lista, 'TODOS', '3').map((e) => e.numero)).toEqual([3]);
  });

  it('primeiro vencimento padrão: um período depois', () => {
    const d = hoje();
    expect(primeiroVencimentoPadrao(d, 'MENSAL')).toBe(adicionarMeses(d, 1));
    expect(primeiroVencimentoPadrao(d, 'SEMANAL')).toBe(adicionarDias(d, 7));
    expect(primeiroVencimentoPadrao(d, 'QUINZENAL')).toBe(adicionarDias(d, 15));
    expect(primeiroVencimentoPadrao(d, 'DIARIO')).toBe(adicionarDias(d, 1));
  });
});

describe('novo empréstimo', () => {
  it('simula ao vivo e cria o contrato com os valores certos (uma chave por envio)', async () => {
    let argsRecebidos: Record<string, unknown> = {};
    supabaseFalso.respostasRpc.criar_emprestimo = (args) => {
      argsRecebidos = args;
      return { data: { emprestimo_id: 'e1', numero: 7 }, error: null };
    };
    const { roteador } = renderizarApp(rotas, `/emprestimos/novo?cliente=${CLIENTE.id}`);
    expect(await screen.findByRole('heading', { name: 'Novo empréstimo' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('combobox', { name: /Cliente/ })).toHaveValue('Maria Souza'));

    await userEvent.type(screen.getByLabelText(/Valor emprestado/), '100000');
    const parcelas = screen.getByLabelText(/Quantidade de parcelas/);
    await userEvent.clear(parcelas);
    await userEvent.type(parcelas, '3');

    const simulacao = screen.getByRole('heading', { name: 'Simulação' }).closest('section')!;
    expect(within(simulacao).getByText('R$ 1.350,00')).toBeInTheDocument();
    expect(within(simulacao).getByText(/3 parcelas de/)).toHaveTextContent('3 parcelas de R$ 450,00');

    await userEvent.click(screen.getByRole('button', { name: 'Confirmar empréstimo' }));
    await waitFor(() => expect(roteador.state.location.pathname).toBe('/emprestimos/e1'));
    expect(argsRecebidos).toMatchObject({
      p_cliente_id: CLIENTE.id,
      p_valor: 100000,
      p_taxa: 35,
      p_quantidade_parcelas: 3,
      p_periodicidade: 'MENSAL',
      p_primeiro_vencimento: adicionarMeses(hoje(), 1),
      p_multa_tipo: 'VALOR',
      p_multa_valor: 1000,
      p_em_analise: false,
    });
    expect(argsRecebidos).not.toHaveProperty('p_juros_atraso');
    expect(String(argsRecebidos.p_chave)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('valida antes de enviar e avisa cliente bloqueado', async () => {
    supabaseFalso.tabelas.linhas('clientes')[0]!.status = 'BLOQUEADO';
    renderizarApp(rotas, `/emprestimos/novo?cliente=${CLIENTE.id}`);
    expect(await screen.findByText(/Cliente bloqueado/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar empréstimo' })).toBeDisabled();
  });

  it('erro do servidor aparece em português', async () => {
    supabaseFalso.respostasRpc.criar_emprestimo = () => ({ data: null, error: { code: 'P0001', message: 'A data do empréstimo não pode ser no futuro.' } });
    renderizarApp(rotas, `/emprestimos/novo?cliente=${CLIENTE.id}`);
    await screen.findByRole('heading', { name: 'Novo empréstimo' });
    await userEvent.type(screen.getByLabelText(/Valor emprestado/), '50000');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar empréstimo' }));
    expect(await screen.findByText('A data do empréstimo não pode ser no futuro.')).toBeInTheDocument();
  });
});

describe('detalhe e pagamento', () => {
  const ID = 'e2222222-2222-4222-8222-222222222222';
  const vencimento = adicionarDias(hoje(), -45);

  beforeEach(() => {
    supabaseFalso.tabelas.linhas('emprestimos_resumo').push(resumo({ id: ID, numero: 9, parcelas_atrasadas: 1, dias_atraso: 45, total_devido: 243000 }));
    supabaseFalso.tabelas.linhas('emprestimos').push({
      id: ID,
      numero: 9,
      cliente_id: CLIENTE.id,
      tipo: 'NORMAL',
      status: 'ATIVO',
      data_emprestimo: adicionarDias(vencimento, -30),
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
    });
    supabaseFalso.tabelas.linhas('parcelas_situacao').push({
      id: 'p1',
      emprestimo_id: ID,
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
      atrasada: true,
      dias_atraso: 45,
      multa: 45000,
      juros_atraso: 63000,
      total_devido: 243000,
    });
  });

  it('mostra o atraso e calcula o pagamento total igual ao banco', async () => {
    let args: Record<string, unknown> = {};
    supabaseFalso.respostasRpc.registrar_pagamento = (a) => {
      args = a;
      return { data: { pagamento_id: 'pg1', recibo: 1, valor: 243000, parcela_quitada: true, contrato_quitado: true, vencimento }, error: null };
    };
    renderizarApp(rotas, `/emprestimos/${ID}`);
    expect(await screen.findByRole('heading', { name: 'Contrato nº 9' })).toBeInTheDocument();
    expect(screen.getAllByText('45 dias de atraso').length).toBeGreaterThan(0);

    await userEvent.click(await screen.findByRole('button', { name: 'Receber' }));
    const modal = within(await screen.findByRole('dialog', { name: /Receber parcela 1\/1/ }));
    expect(modal.getByRole('button', { name: 'Confirmar R$ 2.430,00' })).toBeInTheDocument();

    // Isentar a multa retira só a multa (R$ 450); os juros de atraso já calculados continuam: 2.430 − 450 = 1.980
    await userEvent.click(modal.getByLabelText(/Isentar a multa/));
    expect(modal.getByRole('button', { name: 'Confirmar R$ 1.980,00' })).toBeInTheDocument();
    await userEvent.click(modal.getByLabelText(/Isentar a multa/));

    await userEvent.click(modal.getByRole('button', { name: 'Confirmar R$ 2.430,00' }));
    await waitFor(() => expect(args).toMatchObject({ p_parcela_id: 'p1', p_modo: 'TOTAL', p_valor: 243000, p_forma: 'PIX', p_data: hoje() }));
  });

  it('contrato com juros: não mostra o aviso de 0% de lucro', async () => {
    renderizarApp(rotas, `/emprestimos/${ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Receber' }));
    const modal = within(await screen.findByRole('dialog', { name: /Receber parcela/ }));
    expect(modal.getByRole('button', { name: /Confirmar/ })).toBeInTheDocument();
    expect(modal.queryByRole('region', { name: 'Contrato com 0% de lucro' })).not.toBeInTheDocument();
  });

  it('contrato com 0%: chama atenção e deixa informar o lucro do empréstimo', async () => {
    // R$ 1.350 a 0%: na verdade emprestou R$ 1.000 e o lucro é R$ 350.
    Object.assign(supabaseFalso.tabelas.linhas('emprestimos')[0]!, { valor_principal: 135000, taxa_juros: 0, valor_juros: 0 });
    Object.assign(supabaseFalso.tabelas.linhas('parcelas_situacao')[0]!, { valor_principal: 135000, valor_juros: 0 });
    let args: Record<string, unknown> = {};
    supabaseFalso.respostasRpc.definir_lucro_emprestimo = (a) => {
      args = a;
      return { data: { valor_principal: 100000, valor_juros: 35000, taxa_juros: 35, lucro_ja_recebido: 0 }, error: null };
    };
    renderizarApp(rotas, `/emprestimos/${ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Receber' }));
    const modal = within(await screen.findByRole('dialog', { name: /Receber parcela/ }));
    const aviso = within(modal.getByRole('region', { name: 'Contrato com 0% de lucro' }));
    expect(aviso.getByText('Atenção: este contrato está com 0% de lucro')).toBeInTheDocument();

    await userEvent.click(aviso.getByRole('button', { name: 'Informar o lucro deste empréstimo' }));
    const campo = aviso.getByLabelText(/Lucro total deste empréstimo/);

    // Lucro igual ou maior que o total não pode.
    await userEvent.type(campo, '135000');
    expect(aviso.getByText(/precisa ser maior que zero e menor que R\$ 1\.350,00/)).toBeInTheDocument();
    expect(aviso.getByRole('button', { name: 'Salvar lucro' })).toBeDisabled();

    await userEvent.clear(campo);
    await userEvent.type(campo, '35000');
    expect(aviso.getByText('R$ 1.000,00')).toBeInTheDocument();
    expect(aviso.getByText(/R\$ 350,00 \(35/)).toBeInTheDocument();
    await userEvent.click(aviso.getByRole('button', { name: 'Salvar lucro' }));

    await waitFor(() => expect(args).toMatchObject({ p_emprestimo_id: ID, p_lucro: 35000, p_chave: expect.any(String) }));
    expect(await modal.findByRole('status')).toHaveTextContent(/Lucro salvo: R\$ 350,00/);
    // A baixa continua disponível normalmente.
    expect(modal.getByRole('button', { name: /Confirmar R\$/ })).toBeEnabled();
  });

  it('só os juros: mostra o novo vencimento (+1 mês sobre o vencimento atual)', async () => {
    renderizarApp(rotas, `/emprestimos/${ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Receber' }));
    const modal = within(await screen.findByRole('dialog', { name: /Receber parcela/ }));
    await userEvent.click(modal.getByText('Só os juros'));
    expect(modal.getByRole('button', { name: 'Confirmar R$ 1.430,00' })).toBeInTheDocument();
    expect(modal.getByText(/passa a vencer em/)).toHaveTextContent(adicionarMeses(vencimento, 1).split('-').reverse().join('/'));
  });

  it('valor parcial acima do devido é recusado na tela', async () => {
    renderizarApp(rotas, `/emprestimos/${ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Receber' }));
    const modal = within(await screen.findByRole('dialog', { name: /Receber parcela/ }));
    await userEvent.click(modal.getByText('Valor parcial'));
    await userEvent.type(modal.getByLabelText(/Valor recebido/), '999999');
    expect(modal.getByText('O valor é maior que o total devido na parcela.')).toBeInTheDocument();
    expect(modal.getByRole('button', { name: 'Confirmar' })).toBeDisabled();
  });

  it('valor mudou no servidor: avisa e não fecha', async () => {
    supabaseFalso.respostasRpc.registrar_pagamento = () => ({
      data: null,
      error: { code: 'P0001', message: 'O valor devido mudou. Confira o novo valor e tente de novo.', hint: 'VALOR_DIVERGENTE', details: '244000' },
    });
    renderizarApp(rotas, `/emprestimos/${ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Receber' }));
    const modal = within(await screen.findByRole('dialog', { name: /Receber parcela/ }));
    await userEvent.click(modal.getByRole('button', { name: /Confirmar/ }));
    expect(await modal.findByRole('alert')).toHaveTextContent('O valor devido mudou');
  });
});
