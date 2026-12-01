/**
 * Ferramentas do MCP do AlfaJuros contra o Supabase falso: consultas, contas iguais às da
 * tela e, principalmente, a regra de ouro — nada é gravado sem confirmar_operacao.
 */
import { dataISO } from '@/lib/datas';
import { criarFerramentas, rodar, type Ferramenta } from '../../mcp/ferramentas';
import { sessaoFalsa, supabaseFalso } from './supabaseFalso';

const HOJE = dataISO('2026-12-01');
const CLIENTE = { id: 'c1', owner_id: 'dono', nome: 'Maria Souza', status: 'ATIVO', cpf: null, telefone: '11912345678', limite_credito: 0 };

function resumo(extra: Record<string, unknown> = {}) {
  return {
    id: 'e1', owner_id: 'dono', numero: 7, cliente_id: 'c1', cliente_nome: 'Maria Souza', cliente_telefone: '11912345678', tipo: 'NORMAL', status: 'ATIVO',
    data_emprestimo: '2026-09-17', valor_principal: 100000, taxa_juros: 35, valor_juros: 35000, valor_total: 135000, entrada: 0, quantidade_parcelas: 1,
    periodicidade: 'MENSAL', primeiro_vencimento: '2026-10-17', encerrado_em: null, renegociado_para: null, criado_em: '2026-09-17T10:00:00Z',
    parcelas_pagas: 0, parcelas_abertas: 1, parcelas_atrasadas: 1, proximo_vencimento: '2026-10-17', dias_atraso: 45, saldo: 135000,
    saldo_principal: 100000, encargos: 108000, total_devido: 243000, total_recebido: 0, ...extra,
  };
}

let f: Record<string, Ferramenta>;
const chamar = (nome: string, args: Record<string, unknown> = {}) => rodar(f[nome]!, args);
const codigo = (texto: string) => /Código: ([0-9a-f-]{36})/.exec(texto)![1]!;

beforeEach(() => {
  supabaseFalso.reiniciar();
  supabaseFalso.sessao = sessaoFalsa();
  supabaseFalso.tabelas.linhas('configuracoes').push({ owner_id: 'dono', taxa_juros_padrao: 35, multa_tipo_padrao: 'VALOR', multa_valor_padrao: 1000 });
  supabaseFalso.tabelas.linhas('clientes').push({ ...CLIENTE });
  supabaseFalso.tabelas.linhas('emprestimos_resumo').push(resumo());
  supabaseFalso.tabelas.linhas('emprestimos').push({
    id: 'e1', numero: 7, cliente_id: 'c1', tipo: 'NORMAL', status: 'ATIVO', data_emprestimo: '2026-09-17', multa_tipo: 'VALOR', multa_valor: 1000,
    multa_percentual: 0, juros_atraso_percentual: 35, valor_principal: 100000, entrada: 0,
  });
  // Vencida há 45 dias: 1.350 + 450 de multa = 1.800 × 1,35 = 2.430 (regra do contrato).
  supabaseFalso.tabelas.linhas('parcelas_situacao').push({
    id: 'p1', emprestimo_id: 'e1', numero: 1, vencimento: '2026-10-17', vencimento_original: '2026-10-17', rolagens: 0, valor: 135000,
    valor_principal: 100000, valor_juros: 35000, pago_principal: 0, pago_juros: 0, desconto: 0, encargos_desde: null, encargos_abatidos: 0,
    status: 'EM_ABERTO', saldo: 135000, atrasada: true, dias_atraso: 45, multa: 45000, juros_atraso: 63000, total_devido: 243000,
  });
  f = Object.fromEntries(criarFerramentas(supabaseFalso as never, { hoje: () => HOJE }).map((x) => [x.nome, x]));
});

describe('consultas', () => {
  it('quem cobrar e ver contrato mostram o devido hoje com multa e juros', async () => {
    const fila = await chamar('quem_cobrar', { filtro: 'ATRASADAS' });
    expect(fila.texto).toContain('Maria Souza (11912345678)');
    expect(fila.texto).toContain('45 dias de atraso · devido R$ 2.430,00');
    const c = await chamar('ver_contrato', { numero: 7 });
    expect(c.texto).toContain('Contrato nº 7 — Maria Souza');
    expect(c.texto).toContain('multa R$ 450,00 + juros R$ 630,00');
  });

  it('simulação usa a taxa das configurações', async () => {
    const s = await chamar('simular_emprestimo', { valor: '1.000,00', parcelas: 3 });
    expect(s.texto).toContain('total R$ 1.350,00');
    expect(s.texto).toContain('3 parcelas de R$ 450,00');
  });

  it('contrato inexistente: erro claro', async () => {
    expect(await chamar('ver_contrato', { numero: 99 })).toEqual({ texto: 'Erro: Não achei o contrato nº 99.', erro: true });
  });
});

describe('operações em duas etapas', () => {
  it('pagamento: preparar NÃO grava; confirmar grava com o valor calculado igual à tela', async () => {
    const rpc = vi.fn(() => ({ data: { pagamento_id: 'pg', recibo: 12, valor: 243000, parcela_quitada: true, contrato_quitado: true, vencimento: '2026-10-17' }, error: null }));
    supabaseFalso.respostasRpc.registrar_pagamento = rpc;

    const prep = await chamar('preparar_pagamento', { contrato: 7, modo: 'TOTAL' });
    expect(prep.erro).toBe(false);
    expect(prep.texto).toContain('Receber R$ 2.430,00 de Maria Souza');
    expect(prep.texto).toContain('NADA FOI GRAVADO');
    expect(rpc).not.toHaveBeenCalled();

    const ok = await chamar('confirmar_operacao', { codigo: codigo(prep.texto) });
    expect(ok.texto).toContain('Pagamento de R$ 2.430,00 registrado (recibo nº 12). Contrato quitado!');
    expect(rpc).toHaveBeenCalledWith(expect.objectContaining({ p_parcela_id: 'p1', p_modo: 'TOTAL', p_valor: 243000, p_data: HOJE, p_chave: codigo(prep.texto) }));

    // Repetir o mesmo código não grava de novo.
    expect((await chamar('confirmar_operacao', { codigo: codigo(prep.texto) })).texto).toMatch(/já foi feita, cancelada ou expirou/);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('só os juros: mostra o novo vencimento (+1 mês sobre o atual)', async () => {
    const prep = await chamar('preparar_pagamento', { contrato: 7, modo: 'JUROS', forma: 'DINHEIRO' });
    expect(prep.texto).toContain('Receber R$ 1.430,00');
    expect(prep.texto).toContain('A parcela passa a vencer em 17/11/2026.');
  });

  it('parcial acima do devido é recusado antes de preparar', async () => {
    const r = await chamar('preparar_pagamento', { contrato: 7, modo: 'PARCIAL', valor: 5000 });
    expect(r).toEqual({ texto: 'Erro: O valor é maior que o total devido na parcela.', erro: true });
  });

  it('empréstimo: resumo com parcelas e avisos; cancelar descarta', async () => {
    const rpc = vi.fn(() => ({ data: { emprestimo_id: 'n', numero: 8 }, error: null }));
    supabaseFalso.respostasRpc.criar_emprestimo = rpc;
    const prep = await chamar('preparar_emprestimo', { cliente: 'maria', valor: 1000, parcelas: 3 });
    expect(prep.texto).toContain('Empréstimo para Maria Souza');
    expect(prep.texto).toContain('3 parcelas de R$ 450,00');
    expect(prep.texto).toContain('1º vencimento 01/01/2027');
    expect(prep.texto).toContain('Tem 1 contrato atrasado');
    expect((await chamar('cancelar_operacao', { codigo: codigo(prep.texto) })).texto).toContain('Nada foi gravado');
    expect((await chamar('confirmar_operacao', { codigo: codigo(prep.texto) })).erro).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('empréstimo confirmado envia os valores em centavos', async () => {
    const rpc = vi.fn(() => ({ data: { emprestimo_id: 'n', numero: 8 }, error: null }));
    supabaseFalso.respostasRpc.criar_emprestimo = rpc;
    const prep = await chamar('preparar_emprestimo', { cliente: 'Maria Souza', valor: '2.500,50', parcelas: 2, periodicidade: 'QUINZENAL' });
    const ok = await chamar('confirmar_operacao', { codigo: codigo(prep.texto) });
    expect(ok.texto).toContain('Contrato nº 8 criado para Maria Souza');
    expect(rpc).toHaveBeenCalledWith(
      expect.objectContaining({ p_cliente_id: 'c1', p_valor: 250050, p_taxa: 35, p_quantidade_parcelas: 2, p_periodicidade: 'QUINZENAL', p_primeiro_vencimento: '2026-12-16', p_em_analise: false }),
    );
  });

  it('acordo pela dívida atualizada, com entrada', async () => {
    const rpc = vi.fn(() => ({ data: { emprestimo_id: 'a', numero: 9, divida_original: 243000 }, error: null }));
    supabaseFalso.respostasRpc.criar_acordo = rpc;
    const prep = await chamar('preparar_acordo', { contratos: [7], parcelas: 3, valor_total: 2000, entrada: 200 });
    expect(prep.texto).toContain('Dívida atualizada hoje: R$ 2.430,00 → valor do acordo R$ 2.000,00 (desconto de R$ 430,00)');
    expect(prep.texto).toContain('3 de R$ 600,00');
    await chamar('confirmar_operacao', { codigo: codigo(prep.texto) });
    expect(rpc).toHaveBeenCalledWith(expect.objectContaining({ p_emprestimo_ids: ['e1'], p_valor_total: 200000, p_entrada: 20000, p_quantidade_parcelas: 3 }));
  });

  it('caixa: categoria precisa combinar com o tipo', async () => {
    expect((await chamar('preparar_lancamento_caixa', { tipo: 'ENTRADA', categoria: 'DESPESA', valor: 10, descricao: 'x y' })).erro).toBe(true);
    const prep = await chamar('preparar_lancamento_caixa', { tipo: 'ENTRADA', categoria: 'APORTE', valor: 5000, descricao: 'Capital inicial' });
    expect(prep.texto).toContain('+ R$ 5.000,00 · Aporte');
  });

  it('cadastro de cliente: valida e só insere ao confirmar', async () => {
    expect((await chamar('preparar_cadastro_cliente', { nome: 'João', telefone: '123' })).texto).toMatch(/telefone: Telefone inválido/);
    const prep = await chamar('preparar_cadastro_cliente', { nome: 'joão da silva', telefone: '(11) 98888-7777' });
    expect(prep.texto).toContain('Cadastrar cliente: João da Silva');
    expect(supabaseFalso.tabelas.linhas('clientes')).toHaveLength(1);
    await chamar('confirmar_operacao', { codigo: codigo(prep.texto) });
    expect(supabaseFalso.tabelas.linhas('clientes')).toHaveLength(2);
    expect(supabaseFalso.tabelas.linhas('clientes')[1]).toMatchObject({ nome: 'João da Silva', telefone: '11988887777' });
  });

  it('preparação expira em 15 minutos', async () => {
    let t = 0;
    const g = Object.fromEntries(criarFerramentas(supabaseFalso as never, { hoje: () => HOJE, agora: () => t }).map((x) => [x.nome, x]));
    const prep = await rodar(g.preparar_lancamento_caixa!, { tipo: 'SAIDA', categoria: 'DESPESA', valor: 50, descricao: 'Gasolina' });
    t = 16 * 60_000;
    expect((await rodar(g.confirmar_operacao!, { codigo: codigo(prep.texto) })).texto).toMatch(/expirou/);
  });
});
