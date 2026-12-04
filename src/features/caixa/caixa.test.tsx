import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { hoje, mesDe } from '@/lib/datas';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import { lancamentosDoMes, mesAnterior, nomeDoMes, proximoMes, resumoDoMes, saldosAcumulados, type Lancamento } from './caixa';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

let seq = 0;
function lanc(extra: Partial<Lancamento>): Lancamento {
  seq += 1;
  return {
    id: `l${String(seq).padStart(3, '0')}`,
    owner_id: 'dono',
    tipo: 'ENTRADA',
    categoria: 'APORTE',
    valor: 100000,
    data: '2026-10-05',
    descricao: 'Lançamento',
    forma: 'PIX',
    automatico: false,
    cliente_id: null,
    emprestimo_id: null,
    pagamento_id: null,
    brique_produto_id: null,
    brique_venda_id: null,
    brique_recebimento_id: null,
    excluido_em: null,
    excluido_motivo: null,
    criado_em: `2026-10-05T10:00:${String(seq).padStart(2, '0')}Z`,
    ...extra,
  };
}

const LISTA = [
  lanc({ descricao: 'Aporte inicial', valor: 500000, data: '2026-10-01' }),
  lanc({ tipo: 'SAIDA', categoria: 'EMPRESTIMO_LIBERADO', valor: 100000, data: '2026-10-10', automatico: true, descricao: 'Empréstimo nº 1 — Ana' }),
  lanc({ categoria: 'PAGAMENTO_PARCELA', valor: 135000, data: '2026-11-10', automatico: true, descricao: 'Parcela 1/1 — Ana' }),
  lanc({ tipo: 'SAIDA', categoria: 'DESPESA', valor: 5000, data: '2026-11-12', descricao: 'Gasolina' }),
  lanc({ tipo: 'SAIDA', categoria: 'DESPESA', valor: 99900, data: '2026-11-13', descricao: 'Lançado errado', excluido_em: '2026-11-13T12:00:00Z', excluido_motivo: 'engano' }),
];

describe('contas do caixa', () => {
  it('resumo do mês: saldo inicial, entradas, saídas e por categoria (sem excluídos)', () => {
    const r = resumoDoMes(LISTA, '2026-11');
    expect(r).toMatchObject({ saldoInicial: 400000, entradas: 135000, saidas: 5000, resultado: 130000, saldoFinal: 530000 });
    expect(r.porCategoria).toEqual([
      { categoria: 'PAGAMENTO_PARCELA', tipo: 'ENTRADA', total: 135000, quantidade: 1 },
      { categoria: 'DESPESA', tipo: 'SAIDA', total: -5000, quantidade: 1 },
    ]);
  });

  it('saldo acumulado em ordem cronológica', () => {
    const s = saldosAcumulados(LISTA);
    expect([...s.values()]).toEqual([500000, 400000, 535000, 530000]);
    expect(s.has(LISTA[4]!.id)).toBe(false);
  });

  it('lista do mês: mais recentes primeiro, filtros e busca', () => {
    expect(lancamentosDoMes(LISTA, '2026-11', 'TODOS', '', false).map((l) => l.descricao)).toEqual(['Gasolina', 'Parcela 1/1 — Ana']);
    expect(lancamentosDoMes(LISTA, '2026-11', 'TODOS', '', true)).toHaveLength(3);
    expect(lancamentosDoMes(LISTA, '2026-11', 'SAIDA', '', false).map((l) => l.descricao)).toEqual(['Gasolina']);
    expect(lancamentosDoMes(LISTA, '2026-11', 'TODOS', 'gasolina', false)).toHaveLength(1);
  });

  it('navegação de meses', () => {
    expect(mesAnterior('2026-01')).toBe('2025-12');
    expect(proximoMes('2026-12')).toBe('2027-01');
    expect(nomeDoMes('2026-03')).toBe('março de 2026');
  });
});

describe('tela do caixa', () => {
  beforeEach(() => {
    supabaseFalso.reiniciar();
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.tabelas.linhas('configuracoes').push({ owner_id: supabaseFalso.sessao.user.id, usar_caixa: true });
    const mes = mesDe(hoje());
    supabaseFalso.tabelas
      .linhas('lancamentos_caixa')
      .push(
        lanc({ descricao: 'Aporte inicial', valor: 500000, data: `${mes}-01` }),
        lanc({ tipo: 'SAIDA', categoria: 'EMPRESTIMO_LIBERADO', valor: 100000, data: `${mes}-01`, automatico: true, emprestimo_id: 'e1', descricao: 'Empréstimo nº 1 — Ana' }),
      );
  });

  it('mostra saldo e lança uma despesa com os valores certos', async () => {
    let args: Record<string, unknown> = {};
    supabaseFalso.respostasRpc.lancar_caixa = (a) => {
      args = a;
      return { data: { lancamento_id: 'novo' }, error: null };
    };
    renderizarApp(rotas, '/caixa');
    expect(await screen.findByLabelText('Saldo em caixa hoje')).toHaveTextContent('R$ 4.000,00');
    const lista = within(screen.getByRole('list', { name: 'Lançamentos do mês' }));
    // Automático (vindo do empréstimo) não tem botão de excluir; o manual tem.
    expect(lista.queryByRole('button', { name: /Excluir Empréstimo/ })).not.toBeInTheDocument();
    expect(lista.getByRole('button', { name: 'Excluir Aporte inicial' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Saída' }));
    const modal = within(await screen.findByRole('dialog', { name: 'Nova saída' }));
    expect(modal.getByRole('button', { name: 'Lançar' })).toBeDisabled();
    await userEvent.type(modal.getByLabelText(/Valor/), '5000');
    await userEvent.type(modal.getByLabelText(/Descrição/), 'Gasolina');
    await userEvent.click(modal.getByRole('button', { name: 'Lançar' }));
    await waitFor(() =>
      expect(args).toMatchObject({ p_tipo: 'SAIDA', p_categoria: 'DESPESA', p_valor: 5000, p_descricao: 'Gasolina', p_data: hoje(), p_forma: 'PIX' }),
    );
  });

  it('excluir pede motivo e chama a função do banco', async () => {
    let args: Record<string, unknown> = {};
    supabaseFalso.respostasRpc.excluir_lancamento = (a) => {
      args = a;
      return { data: { lancamento_id: a.p_lancamento_id }, error: null };
    };
    renderizarApp(rotas, '/caixa');
    await userEvent.click(await screen.findByRole('button', { name: 'Excluir Aporte inicial' }));
    const modal = within(await screen.findByRole('dialog', { name: 'Excluir lançamento' }));
    await userEvent.type(modal.getByLabelText(/Motivo/), 'lancei em dobro');
    await userEvent.click(modal.getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(args).toMatchObject({ p_motivo: 'lancei em dobro' }));
  });
});
