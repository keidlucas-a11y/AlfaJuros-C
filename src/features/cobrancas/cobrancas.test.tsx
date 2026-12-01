import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { adicionarDias, dataISO, hoje } from '@/lib/datas';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';
import { filtrarFila, MODELOS_PADRAO, montarFila, preencherMensagem, type DadosMensagem } from './mensagens';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

const CLIENTE = 'c1111111-1111-4111-8111-111111111111';

function contrato(id: string, numero: number, nome: string, extra: Partial<ResumoEmprestimo> = {}): ResumoEmprestimo {
  return {
    id, owner_id: 'dono', numero, cliente_id: CLIENTE, cliente_nome: nome, cliente_telefone: '11912345678', tipo: 'NORMAL', status: 'ATIVO',
    data_emprestimo: '2026-01-10', valor_principal: 100000, taxa_juros: 35, valor_juros: 35000, valor_total: 135000, entrada: 0,
    quantidade_parcelas: 2, periodicidade: 'MENSAL', primeiro_vencimento: '2026-02-10', encerrado_em: null, renegociado_para: null,
    criado_em: '2026-01-10T10:00:00Z', parcelas_pagas: 0, parcelas_abertas: 2, parcelas_atrasadas: 0, proximo_vencimento: null,
    dias_atraso: 0, saldo: 135000, saldo_principal: 100000, encargos: 0, total_devido: 135000, total_recebido: 0, ...extra,
  };
}

function parcela(id: string, emprestimoId: string, numero: number, vencimento: string, atraso = { dias: 0, multa: 0, juros: 0 }, status = 'EM_ABERTO') {
  return {
    id, owner_id: 'dono', emprestimo_id: emprestimoId, numero, vencimento, vencimento_original: vencimento, rolagens: 0, valor: 67500,
    valor_principal: 50000, valor_juros: 17500, pago_principal: 0, pago_juros: 0, desconto: 0, encargos_desde: null, encargos_abatidos: 0,
    status, saldo: 67500, atrasada: atraso.dias > 0, dias_atraso: atraso.dias, multa: atraso.multa, juros_atraso: atraso.juros,
    total_devido: 67500 + atraso.multa + atraso.juros,
  } as unknown as ParcelaSituacao;
}

const DADOS: DadosMensagem = {
  nomeCliente: 'Maria Souza', numeroContrato: 7, numeroParcela: '1/2', vencimento: dataISO('2026-11-20'), valorParcela: 67500,
  totalDevido: 82000, diasAtraso: 10, multa: 10000, juros: 4500, chavePix: 'pix@alfa.com', pixCopiaECola: '000201PIXTESTE', empresa: 'Alfa Empréstimos',
};

describe('mensagens', () => {
  it('troca as variáveis (primeiro nome, valores, datas)', () => {
    const t = preencherMensagem(MODELOS_PADRAO.find((m) => m.categoria === 'APOS_VENCIMENTO')!.mensagem, DADOS);
    expect(t).toContain('Olá, Maria.');
    expect(t).toContain('venceu em 20/11/2026 e está com 10 dias de atraso');
    expect(t).toContain('*R$ 820,00* (multa R$ 100,00 + juros R$ 45,00)');
    expect(t).toContain('Chave PIX: pix@alfa.com');
    expect(t).toContain('Alfa Empréstimos');
  });

  it('sem chave PIX: a linha da chave some, o resto fica', () => {
    const t = preencherMensagem(MODELOS_PADRAO.find((m) => m.categoria === 'NO_VENCIMENTO')!.mensagem, { ...DADOS, chavePix: '', pixCopiaECola: '', empresa: '' });
    expect(t).not.toContain('PIX');
    expect(t).not.toContain('{');
    expect(t).toContain('Qualquer dúvida, estou à disposição.');
    expect(t).not.toMatch(/\n{3}/);
  });
});

describe('fila', () => {
  const d = hoje();
  const contratos = [contrato('a', 1, 'Ana'), contrato('b', 2, 'Bruno'), contrato('q', 3, 'Quitado', { status: 'QUITADO' })];
  const parcelas = [
    parcela('p1', 'a', 1, adicionarDias(d, -40), { dias: 40, multa: 40000, juros: 0 }),
    parcela('p2', 'b', 1, adicionarDias(d, -3), { dias: 3, multa: 3000, juros: 0 }),
    parcela('p3', 'b', 2, d),
    parcela('p4', 'a', 2, adicionarDias(d, 5)),
    parcela('p5', 'a', 3, adicionarDias(d, 20)),
    parcela('p6', 'q', 1, adicionarDias(d, -10), undefined, 'EM_ABERTO'),
    parcela('p7', 'b', 3, adicionarDias(d, -1), undefined, 'PAGA'),
  ];

  it('só contratos ativos e parcelas abertas; mais atrasadas primeiro', () => {
    const fila = montarFila(parcelas, contratos, d);
    expect(fila.map((i) => i.parcela.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(filtrarFila(fila, 'ATRASADAS', '').map((i) => i.parcela.id)).toEqual(['p1', 'p2']);
    expect(filtrarFila(fila, 'HOJE', '').map((i) => i.parcela.id)).toEqual(['p3']);
    expect(filtrarFila(fila, 'PROXIMOS', '').map((i) => i.parcela.id)).toEqual(['p4']);
    expect(filtrarFila(fila, 'TODAS', 'bruno').map((i) => i.parcela.id)).toEqual(['p2', 'p3']);
  });
});

describe('tela de cobranças', () => {
  const A = 'e1111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    supabaseFalso.reiniciar();
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.tabelas.linhas('configuracoes').push({ owner_id: 'dono', empresa_nome: 'Alfa Empréstimos', pix: { chave: 'pix@alfa.com' }, taxa_juros_padrao: 35 });
    supabaseFalso.tabelas.linhas('emprestimos_resumo').push(contrato(A, 5, 'Maria Souza', { parcelas_atrasadas: 1, dias_atraso: 12 }));
    supabaseFalso.tabelas.linhas('parcelas_situacao').push(parcela('pa', A, 1, adicionarDias(hoje(), -12), { dias: 12, multa: 12000, juros: 0 }));
  });

  it('lista a atrasada, abre a mensagem pronta, envia no WhatsApp e registra', async () => {
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
    renderizarApp(rotas, '/cobrancas');
    const lista = within(await screen.findByRole('list', { name: 'Parcelas para cobrar' }));
    expect(lista.getByText('Maria Souza')).toBeInTheDocument();
    expect(lista.getByText('12 dias de atraso')).toBeInTheDocument();
    expect(lista.getByText('R$ 795,00')).toBeInTheDocument();

    await userEvent.click(lista.getByRole('button', { name: 'Cobrar' }));
    const modal = within(await screen.findByRole('dialog', { name: 'Cobrar Maria Souza' }));
    expect(modal.getByLabelText('Modelo')).toHaveDisplayValue('Atrasada');
    const texto = (modal.getByLabelText('Mensagem') as HTMLTextAreaElement).value;
    expect(texto).toContain('Olá, Maria.');
    expect(texto).toContain('*R$ 795,00*');
    expect(texto).toContain('Chave PIX: pix@alfa.com');

    await userEvent.type(modal.getByLabelText(/Promessa de pagamento/), adicionarDias(hoje(), 3));
    await userEvent.click(modal.getByRole('button', { name: 'Enviar no WhatsApp' }));

    expect(abrir).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/wa\.me\/5511912345678\?text=Ol%C3%A1%2C%20Maria/), '_blank', 'noopener');
    await waitFor(() => expect(supabaseFalso.tabelas.linhas('cobranca_registros')).toHaveLength(1));
    expect(supabaseFalso.tabelas.linhas('cobranca_registros')[0]).toMatchObject({
      parcela_id: 'pa',
      emprestimo_id: A,
      canal: 'WHATSAPP',
      total_devido: 79500,
      dias_atraso: 12,
      promessa_pagamento: adicionarDias(hoje(), 3),
    });
    abrir.mockRestore();
  });

  it('registrar ligação sem abrir o WhatsApp', async () => {
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
    renderizarApp(rotas, '/cobrancas');
    const lista = within(await screen.findByRole('list', { name: 'Parcelas para cobrar' }));
    await userEvent.click(lista.getByRole('button', { name: 'Cobrar' }));
    const modal = within(await screen.findByRole('dialog', { name: /Cobrar/ }));
    await userEvent.type(modal.getByLabelText(/Resultado/), 'Não atendeu');
    await userEvent.click(modal.getByRole('button', { name: 'Registrar contato' }));
    await waitFor(() => expect(supabaseFalso.tabelas.linhas('cobranca_registros')).toHaveLength(1));
    expect(supabaseFalso.tabelas.linhas('cobranca_registros')[0]).toMatchObject({ canal: 'LIGACAO', resultado: 'Não atendeu', mensagem: null });
    expect(abrir).not.toHaveBeenCalled();
    abrir.mockRestore();
  });

  it('modelos: personalizar um pronto salva a versão do usuário', async () => {
    renderizarApp(rotas, '/cobrancas');
    await userEvent.click(await screen.findByRole('button', { name: 'Modelos de mensagem' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Editar Lembrete' }));
    const modal = within(await screen.findByRole('dialog', { name: 'Novo modelo' }));
    const campo = modal.getByLabelText(/Mensagem/);
    await userEvent.clear(campo);
    await userEvent.type(campo, 'Oi ');
    await userEvent.click(modal.getByRole('button', { name: 'Nome do cliente' }));
    await userEvent.click(modal.getByRole('button', { name: 'Salvar modelo' }));
    await waitFor(() => expect(supabaseFalso.tabelas.linhas('cobranca_modelos')).toHaveLength(1));
    expect(supabaseFalso.tabelas.linhas('cobranca_modelos')[0]).toMatchObject({ nome: 'Lembrete', categoria: 'ANTES_VENCIMENTO', mensagem: 'Oi {NOME_CLIENTE}' });
  });
});
