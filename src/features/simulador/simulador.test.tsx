import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rotas } from '@/app/App';
import { adicionarMeses, dataISO, hoje } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import type { RegraAtraso } from '@/lib/juros';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import { atrasoDaParcela, simular, textoParcelas, textoProposta } from './simulacao';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

const REGRA: RegraAtraso = { multaTipo: 'VALOR', multaValor: centavos(1000), multaPercentual: 0, jurosAtrasoPercentual: 35 };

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
});

describe('cálculo do simulador', () => {
  const entrada = { valor: centavos(100000), taxa: 35, parcelas: 3, periodicidade: 'MENSAL' as const, primeiroVencimento: dataISO('2027-01-31') };

  it('mesma conta do contrato: R$ 1.000 a 35% em 3× = 3 de R$ 450', () => {
    const s = simular(entrada)!;
    expect(s.contrato.total).toBe(135000);
    expect(textoParcelas(s.contrato)).toBe('3 parcelas de R$ 450,00');
    expect(s.vencimentos).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
    expect(textoParcelas(simular({ ...entrada, parcelas: 7 })!.contrato)).toBe('6 × R$ 192,85 + 1 × R$ 192,90');
  });

  it('entrada incompleta não simula', () => {
    expect(simular({ ...entrada, valor: centavos(0) })).toBeNull();
    expect(simular({ ...entrada, parcelas: 0 })).toBeNull();
  });

  it('atraso da 1ª parcela segue a regra do contrato (45 dias)', () => {
    const s = simular({ ...entrada, parcelas: 1 })!;
    // 1.350 + 450 de multa = 1.800 × 1,35 = 2.430
    expect(atrasoDaParcela(s, REGRA, 45)).toMatchObject({ multa: 45000, juros: 63000, totalDevido: 243000, meses: 1 });
  });

  it('texto da proposta tem valor, parcelas, datas e regra de atraso', () => {
    const s = simular(entrada)!;
    const t = textoProposta(s, entrada, 'Alfa Empréstimos', REGRA);
    expect(t).toContain('*Proposta de empréstimo* — Alfa Empréstimos');
    expect(t).toContain('Valor liberado: *R$ 1.000,00*');
    expect(t).toContain('*3 parcelas de R$ 450,00* (mensal)');
    expect(t).toContain('1º vencimento: 31/01/2027');
    expect(t).toContain('Último vencimento: 31/03/2027');
    expect(t).toContain('multa de R$ 10,00 por dia + 35% a cada 30 dias');
  });
});

describe('tela do simulador', () => {
  it('simula ao vivo, troca parcelas pelas opções e leva ao novo empréstimo com os valores', async () => {
    const { roteador } = renderizarApp(rotas, '/simulador');
    expect(await screen.findByRole('heading', { name: 'Simulador' })).toBeInTheDocument();
    const resultado = screen.getByRole('heading', { name: 'Resultado' }).closest('section')!;
    expect(within(resultado).getByText('1 parcela de R$ 1.350,00')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'R$ 2.000' }));
    await userEvent.click(within(screen.getByRole('list', { name: 'Opções de parcelamento' })).getByRole('button', { name: /^3×/ }));
    expect(within(resultado).getByText('3 parcelas de R$ 900,00')).toBeInTheDocument();
    expect(within(resultado).getByText('R$ 2.700,00')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Uma parcela a mais' }));
    expect(within(resultado).getByText('4 parcelas de R$ 675,00')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: /Criar empréstimo com estes valores/ }));
    await waitFor(() => expect(roteador.state.location.pathname).toBe('/emprestimos/novo'));
    await waitFor(() => expect(screen.getByLabelText(/Valor emprestado/)).toHaveValue('2.000,00'));
    expect(screen.getByLabelText(/Quantidade de parcelas/)).toHaveValue(4);
    expect(screen.getByLabelText(/Primeiro vencimento/)).toHaveValue(adicionarMeses(hoje(), 1));
  });

  it('mostra quanto fica se atrasar', async () => {
    renderizarApp(rotas, '/simulador');
    const atraso = within(await screen.findByLabelText('Atraso simulado'));
    // 30 dias: 1.350 + 300 = 1.650 × 1,35 = 2.227,50
    expect(atraso.getByText('1ª parcela fica').nextSibling).toHaveTextContent('R$ 2.227,50');
  });
});
