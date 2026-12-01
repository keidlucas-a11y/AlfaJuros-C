import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import { agruparEventos, filtrarEventos, formatarCampo, mudancas, type RegistroAuditoria } from './auditoria';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

let seq = 0;
function reg(extra: Partial<RegistroAuditoria>): RegistroAuditoria {
  seq += 1;
  return { id: seq, owner_id: 'dono', tabela: 'clientes', registro_id: 'x', acao: 'INSERT', operacao: null, antes: null, depois: null, criado_em: '2026-11-30T10:00:00Z', ...extra };
}

const T1 = '2026-11-30T10:00:00Z';
const T2 = '2026-11-30T11:00:00Z';
const LINHAS = [
  // Pagamento: 3 linhas na mesma transação viram 1 evento.
  reg({ tabela: 'pagamentos', registro_id: 'pg1', operacao: 'registrar_pagamento', criado_em: T2, depois: { emprestimo_id: 'e1', valor: 243000, recibo: 4 } }),
  reg({ tabela: 'parcelas', registro_id: 'p1', acao: 'UPDATE', operacao: 'registrar_pagamento', criado_em: T2, antes: { status: 'EM_ABERTO' }, depois: { status: 'PAGA' } }),
  reg({ tabela: 'lancamentos_caixa', registro_id: 'l1', operacao: 'registrar_pagamento', criado_em: T2, depois: { tipo: 'ENTRADA', valor: 243000 } }),
  reg({ tabela: 'emprestimos', registro_id: 'e1', operacao: 'criar_emprestimo', criado_em: T1, depois: { numero: 7, tipo: 'NORMAL', valor_principal: 100000 } }),
  reg({ tabela: 'clientes', registro_id: 'c1', criado_em: T1, depois: { nome: 'Maria Souza', telefone: '11912345678', limite_credito: 0 } }),
  reg({ tabela: 'clientes', registro_id: 'c1', acao: 'UPDATE', criado_em: T1, antes: { telefone: '11912345678' }, depois: { telefone: '11999998888' } }),
];

describe('agrupamento e textos', () => {
  const eventos = agruparEventos(LINHAS, new Map([['e1', 7]]));

  it('uma operação com várias linhas vira um evento, com resumo', () => {
    expect(eventos.map((e) => e.titulo)).toEqual(['Pagamento recebido', 'Cliente alterado', 'Cliente cadastrado', 'Empréstimo criado']);
    expect(eventos[0]).toMatchObject({ categoria: 'DINHEIRO', detalhe: 'R$ 2.430,00 · contrato nº 7 · recibo nº 4', link: '/emprestimos/e1' });
    expect(eventos[0]!.registros).toHaveLength(3);
    expect(eventos.find((e) => e.titulo === 'Empréstimo criado')!.detalhe).toBe('Contrato nº 7 · R$ 1.000,00');
  });

  it('antes → depois com nomes e valores amigáveis', () => {
    const alteracao = eventos.find((e) => e.titulo === 'Cliente alterado')!;
    expect(mudancas(alteracao.registros[0]!)).toEqual([{ campo: 'Telefone', antes: '11912345678', depois: '11999998888' }]);
    expect(formatarCampo('valor', 12345)).toBe('R$ 123,45');
    expect(formatarCampo('vencimento', '2026-12-05')).toBe('05/12/2026');
    expect(formatarCampo('status', null)).toBe('—');
  });

  it('filtros por categoria e busca', () => {
    expect(filtrarEventos(eventos, 'CLIENTES', '').map((e) => e.titulo)).toEqual(['Cliente alterado', 'Cliente cadastrado']);
    expect(filtrarEventos(eventos, 'TODAS', 'recibo').map((e) => e.titulo)).toEqual(['Pagamento recebido']);
  });
});

describe('tela de auditoria', () => {
  beforeEach(() => {
    supabaseFalso.reiniciar();
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.tabelas.linhas('auditoria').push(...LINHAS);
  });

  it('lista os eventos e abre o detalhe', async () => {
    renderizarApp(rotas, '/auditoria');
    const lista = within(await screen.findByRole('list', { name: 'Histórico' }));
    expect(lista.getByText('Pagamento recebido')).toBeInTheDocument();
    await userEvent.click(lista.getByText('Cliente alterado'));
    expect(lista.getByText('11999998888')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Dinheiro' }));
    expect(lista.queryByText('Cliente cadastrado')).not.toBeInTheDocument();
  });
});
