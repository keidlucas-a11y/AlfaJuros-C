import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { dataISO, hoje, mesDe } from '@/lib/datas';
import { mesVizinho } from '@/features/calendario/calendario';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import type { Lancamento } from '@/features/caixa/caixa';
import type { Pagamento } from '@/features/emprestimos/api';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';
import { calcularIndicadores } from './indicadores';

const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeDoMesTeste = (mes: string) => NOMES[Number(mes.slice(5, 7)) - 1]!;

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

const HOJE = dataISO('2026-11-30');

function contrato(id: string, extra: Partial<ResumoEmprestimo> = {}): ResumoEmprestimo {
  return {
    id, owner_id: 'dono', numero: 1, cliente_id: `cli-${id}`, cliente_nome: `Cliente ${id}`, cliente_telefone: null, tipo: 'NORMAL', status: 'ATIVO',
    data_emprestimo: '2026-10-01', valor_principal: 100000, taxa_juros: 35, valor_juros: 35000, valor_total: 135000, entrada: 0,
    quantidade_parcelas: 1, periodicidade: 'MENSAL', primeiro_vencimento: '2026-11-01', encerrado_em: null, renegociado_para: null,
    criado_em: '2026-10-01T10:00:00Z', parcelas_pagas: 0, parcelas_abertas: 1, parcelas_atrasadas: 0, proximo_vencimento: null,
    dias_atraso: 0, saldo: 135000, saldo_principal: 100000, encargos: 0, total_devido: 135000, total_recebido: 0, ...extra,
  };
}

function parcela(id: string, emprestimoId: string, vencimento: string, total: number, status = 'EM_ABERTO') {
  return {
    id, emprestimo_id: emprestimoId, numero: 1, vencimento, status, total_devido: total, saldo: total,
    valor_juros: 0, pago_juros: 0, multa: 0, juros_atraso: 0, dias_atraso: 0,
  } as unknown as ParcelaSituacao;
}

function pagamento(data: string, principal: number, juros: number, extra: Partial<Pagamento> = {}): Pagamento {
  return {
    id: crypto.randomUUID(), data_pagamento: data, valor: principal + juros + (extra.multa_paga ?? 0), principal_pago: principal, juros_contrato_pago: juros,
    juros_rolagem_pago: 0, multa_paga: 0, juros_atraso_pago: 0, estornado_em: null, ...extra,
  } as Pagamento;
}

function lanc(tipo: 'ENTRADA' | 'SAIDA', valor: number): Lancamento {
  return { id: crypto.randomUUID(), tipo, valor, excluido_em: null, data: '2026-11-01', categoria: 'OUTROS' } as Lancamento;
}

describe('cálculo único dos indicadores', () => {
  const contratos = [
    contrato('a', { parcelas_atrasadas: 1, dias_atraso: 40, total_devido: 250000, encargos: 115000, saldo_principal: 100000 }),
    contrato('b', { saldo_principal: 50000, total_devido: 67500, data_emprestimo: '2026-11-05', valor_principal: 50000 }),
    contrato('c', { status: 'QUITADO', saldo_principal: 0, total_devido: 0 }),
    contrato('d', { tipo: 'ACORDO', data_emprestimo: '2026-11-10', saldo_principal: 30000, total_devido: 40000, valor_principal: 30000 }),
    contrato('e', { status: 'EM_ANALISE', data_emprestimo: '2026-11-20' }),
  ];
  const parcelas = [
    parcela('p1', 'b', '2026-11-30', 67500),
    parcela('p2', 'd', '2026-12-04', 20000),
    parcela('p3', 'd', '2026-12-20', 20000),
    parcela('p4', 'c', '2026-11-30', 999, 'PAGA'),
  ];
  const pagamentos = [
    pagamento('2026-11-10', 100000, 35000, { multa_paga: 5000 }),
    pagamento('2026-11-12', 10000, 3500, { estornado_em: '2026-11-13T10:00:00Z' }),
    pagamento('2026-08-01', 50000, 17500),
    pagamento('2026-03-01', 50000, 17500), // fora dos 6 meses
  ];
  const lancamentos = [lanc('ENTRADA', 500000), lanc('SAIDA', 150000), { ...lanc('SAIDA', 99999), excluido_em: '2026-11-02T00:00:00Z' }];
  const ind = calcularIndicadores({ contratos, parcelas, pagamentos, lancamentos, hoje: HOJE });

  it('caixa, capital na rua, a receber e atraso', () => {
    expect(ind.saldoCaixa).toBe(350000);
    expect(ind.capitalNaRua).toBe(180000);
    expect(ind.aReceber).toBe(250000 + 67500 + 40000);
    expect(ind.encargosEmAtraso).toBe(115000);
    expect(ind.emAtraso).toEqual({ valor: 250000, contratos: 1, clientes: 1 });
    expect(ind.contratosAtivos).toBe(3);
    expect(ind.emAnalise).toBe(1);
  });

  it('vencimentos: hoje (só contrato ativo e parcela aberta) e próximos 7 dias', () => {
    expect(ind.venceHoje.valor).toBe(67500);
    expect(ind.venceHoje.itens.map((i) => i.parcela.id)).toEqual(['p1']);
    expect(ind.proximos7Dias).toEqual({ valor: 20000, quantidade: 1 });
  });

  it('mês: lucro = juros + multas recebidos (sem estornos); dinheiro novo exclui acordo e proposta', () => {
    expect(ind.mes).toEqual({ recebido: 140000, lucro: 40000, emprestado: 50000, novosContratos: 1 });
    // Acumulado: desde o início, inclusive fora dos 12 meses; estorno não conta.
    expect(ind.acumulado).toEqual({ lucro: 75000, recebido: 275000 });
  });

  it('série dos últimos 6 meses, do mais antigo ao atual', () => {
    expect(ind.serie.map((m) => m.mes)).toEqual(['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
    expect(ind.serie.find((m) => m.mes === '2026-08')).toEqual({ mes: '2026-08', principal: 50000, lucro: 17500, recebido: 67500 });
    expect(ind.serie.at(-1)).toEqual({ mes: '2026-11', principal: 100000, lucro: 40000, recebido: 140000 });
  });

  it('maiores atrasos ordenados pelo valor devido', () => {
    expect(ind.piores.map((c) => c.id)).toEqual(['a']);
  });

  it('virada de ano na série', () => {
    const r = calcularIndicadores({ contratos: [], parcelas: [], pagamentos: [], lancamentos: [], hoje: dataISO('2027-02-15') });
    expect(r.serie.map((m) => m.mes)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
  });
});

describe('tela do painel', () => {
  beforeEach(() => {
    supabaseFalso.reiniciar();
    supabaseFalso.sessao = sessaoFalsa();
  });

  it('saldo em caixa vem escondido; o botão Caixa do Painel liga e desliga', async () => {
    const cfg = { owner_id: supabaseFalso.sessao!.user.id, usar_caixa: null as boolean | null };
    supabaseFalso.tabelas.linhas('configuracoes').push(cfg);
    supabaseFalso.tabelas.linhas('emprestimos_resumo').push(contrato('b', { cliente_nome: 'Bruno' }));
    supabaseFalso.tabelas.linhas('lancamentos_caixa').push(lanc('SAIDA', 200000));
    renderizarApp(rotas, '/');
    expect(await screen.findByLabelText('Em atraso')).toBeInTheDocument();
    expect(screen.queryByLabelText('Saldo em caixa')).not.toBeInTheDocument();

    const botao = screen.getByRole('switch', { name: 'Mostrar saldo em caixa' });
    expect(botao).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(botao);
    expect(await screen.findByLabelText('Saldo em caixa')).toHaveTextContent('R$ 2.000,00');
    expect(supabaseFalso.tabelas.linhas('configuracoes')[0]!.usar_caixa).toBe(true);

    await userEvent.click(screen.getByRole('switch', { name: 'Mostrar saldo em caixa' }));
    await waitFor(() => expect(screen.queryByLabelText('Saldo em caixa')).not.toBeInTheDocument());
    expect(supabaseFalso.tabelas.linhas('configuracoes')[0]!.usar_caixa).toBe(false);
  });

  it('extrato mostra também pagamento só de capital (contrato sem juros) no mês escolhido', async () => {
    const mesPassado = mesVizinho(mesDe(hoje()), -1);
    supabaseFalso.tabelas.linhas('emprestimos_resumo').push(contrato('k', { cliente_nome: 'Andrea Miranda' }));
    supabaseFalso.tabelas.linhas('pagamentos').push(
      pagamento(`${mesPassado}-28`, 26000, 0, { emprestimo_id: 'k', recibo: 1, forma: 'PIX' }),
      pagamento(`${mesPassado}-15`, 100000, 35000, { emprestimo_id: 'k', recibo: 2, forma: 'PIX' }),
    );
    renderizarApp(rotas, '/');
    const grupo = within(await screen.findByRole('group', { name: 'Lucro por mês' }));
    await userEvent.click(grupo.getByRole('button', { name: new RegExp(nomeDoMesTeste(mesPassado), 'i') }));
    await userEvent.click(screen.getByRole('button', { name: /Ver extrato/ }));

    const lista = within(await screen.findByRole('list', { name: 'Pagamentos do mês' }));
    // Cada dia é um grupo; os pagamentos são os itens sem sub-itens.
    const itens = lista.getAllByRole('listitem').filter((li) => li.querySelector('li') === null);
    expect(itens).toHaveLength(2);
    expect(itens[0]).toHaveTextContent('Andrea Miranda');
    expect(itens[0]).toHaveTextContent('R$ 0,00');
    expect(itens[0]).toHaveTextContent('de R$ 260,00');
    expect(itens[0]).toHaveTextContent('só capital devolvido');
    expect(itens[1]).toHaveTextContent('R$ 350,00');
    expect(screen.getByLabelText('Recebido no mês')).toHaveTextContent('R$ 1.610,00');
    expect(screen.getByLabelText('Recebido no mês')).toHaveTextContent('2 pagamentos · 22% foi lucro');
    const origem = within(screen.getByRole('region', { name: 'De onde veio o lucro' }));
    expect(origem.getByText('Juros dos contratos').closest('li')).toHaveTextContent('R$ 350,00');
    expect(origem.getByText('Capital devolvido (não é lucro)').closest('li')).toHaveTextContent('R$ 1.260,00');
    expect(within(screen.getByRole('region', { name: 'Quem mais deu lucro' })).getByText('Andrea Miranda')).toBeInTheDocument();
  });

  it('conta vazia: guia de primeiros passos, começando pelo cliente', async () => {
    renderizarApp(rotas, '/');
    const guia = within(await screen.findByRole('region', { name: 'Primeiros passos' }));
    expect(guia.getByText('Comece em 3 passos')).toBeInTheDocument();
    expect(guia.getByLabelText('0 de 3 passos concluídos')).toBeInTheDocument();
    const passos = within(guia.getByRole('list', { name: 'Passos' })).getAllByRole('listitem');
    expect(passos.map((p) => p.textContent)).toEqual([
      expect.stringContaining('Passo 1: Cadastre seu primeiro cliente'),
      expect.stringContaining('Passo 2: Lance o primeiro empréstimo'),
      expect.stringContaining('Passo 3: Instale o app no celular'),
    ]);
    expect(guia.getByRole('link', { name: 'Cadastrar cliente' })).toHaveAttribute('href', '/clientes?novo=1');
    expect(guia.getByRole('link', { name: 'Lançar empréstimo' })).toHaveAttribute('href', '/emprestimos/novo');
    expect(guia.getByRole('button', { name: 'Instalar app' })).toBeInTheDocument();
    expect(guia.getByRole('link', { name: 'Abrir o simulador' })).toHaveAttribute('href', '/simulador');
    expect(guia.queryByRole('link', { name: /aporte/i })).not.toBeInTheDocument();
  });

  it('primeiros passos: cliente já cadastrado fica marcado como feito', async () => {
    supabaseFalso.tabelas.linhas('clientes').push({ id: 'c1', owner_id: supabaseFalso.sessao!.user.id, nome: 'Ana' });
    renderizarApp(rotas, '/');
    const guia = within(await screen.findByRole('region', { name: 'Primeiros passos' }));
    expect(await guia.findByLabelText('1 de 3 passos concluídos')).toBeInTheDocument();
    expect(guia.getByText(/Feito:/).parentElement).toHaveTextContent('Cadastre seu primeiro cliente');
    expect(guia.queryByRole('link', { name: 'Cadastrar cliente' })).not.toBeInTheDocument();
    expect(guia.getByRole('link', { name: 'Lançar empréstimo' })).toBeInTheDocument();
  });

  it('mostra números, vencimento de hoje, atrasos e o gráfico com alternativa em tabela', async () => {
    const d = hoje();
    supabaseFalso.tabelas.linhas('emprestimos_resumo').push(
      contrato('a', { cliente_nome: 'Ana', parcelas_atrasadas: 1, dias_atraso: 12, total_devido: 159000 }),
      contrato('b', { cliente_nome: 'Bruno' }),
    );
    supabaseFalso.tabelas.linhas('parcelas_situacao').push(parcela('pb', 'b', d, 135000));
    supabaseFalso.tabelas.linhas('pagamentos').push(pagamento(d, 100000, 35000));
    supabaseFalso.tabelas.linhas('lancamentos_caixa').push(lanc('ENTRADA', 300000));
    supabaseFalso.tabelas.linhas('configuracoes').push({ owner_id: supabaseFalso.sessao!.user.id, usar_caixa: true });

    renderizarApp(rotas, '/');
    expect(await screen.findByLabelText('Saldo em caixa')).toHaveTextContent('R$ 3.000,00');
    expect(screen.getByLabelText('Em atraso')).toHaveTextContent('R$ 1.590,00');
    expect(screen.getByLabelText('Lucro este mês')).toHaveTextContent('R$ 350,00');
    expect(screen.getByLabelText('Lucro acumulado total')).toHaveTextContent('R$ 350,00');
    await userEvent.click(within(screen.getByRole('group', { name: 'Lucro por mês' })).getByRole('button', { name: /Todos os meses/ }));
    expect(screen.getByLabelText('Lucro de todos os meses')).toHaveTextContent('R$ 350,00');
    expect(within(screen.getByRole('list', { name: 'Vencem hoje' })).getByText('Bruno')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Maiores atrasos' })).getByText('Ana')).toBeInTheDocument();

    // Cobranças a receber: período padrão de 7 dias, com cobrar e pagamento em cada parcela.
    const cobrancas = within(screen.getByRole('list', { name: 'Cobranças · 7 dias' }));
    expect(cobrancas.getByText('Bruno')).toBeInTheDocument();
    expect(cobrancas.getByRole('button', { name: 'Pagamento' })).toBeInTheDocument();
    expect(cobrancas.queryByRole('button', { name: 'Isentar multa' })).not.toBeInTheDocument();

    expect(screen.getByRole('img', { name: /Gráfico do recebido/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tabela' }));
    const tabela = within(screen.getByRole('table', { name: 'Recebimentos por período' }));
    // Mensal: 6 meses + 3 de previsão, cabeçalho e total.
    expect(tabela.getAllByRole('row')).toHaveLength(11);
    const atual = tabela.getByText('atual').closest('tr')!;
    expect(atual).toHaveTextContent('R$ 1.350,00● R$ 350,00 · ● R$ 1.000,00');

    // Semanal e diário.
    await userEvent.click(screen.getByRole('button', { name: 'Semanal' }));
    expect(within(screen.getByRole('table', { name: 'Recebimentos por período' })).getAllByRole('row')).toHaveLength(8 + 4 + 2);
    await userEvent.click(screen.getByRole('button', { name: 'Diário' }));
    expect(within(screen.getByRole('table', { name: 'Recebimentos por período' })).getAllByRole('row')).toHaveLength(14 + 7 + 2);
  });
});
