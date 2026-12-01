import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import JSZip from 'jszip';
import { rotas } from '@/app/App';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import { gerarZip, leiaMe, planilhas, TABELAS, type DadosBackup } from './backup';

vi.mock('@/lib/supabase', () => import('@/test/supabaseFalso').then((m) => m.moduloSupabase));

function dados(): DadosBackup {
  const d = Object.fromEntries(TABELAS.map((t) => [t, []])) as unknown as DadosBackup;
  d.clientes = [{ id: 'c1', nome: 'Maria; "Souza"', telefone: '11912345678', limite_credito: 50000 }];
  d.emprestimos = [{ id: 'e1', numero: 7, tipo: 'NORMAL', cliente_id: 'c1', status: 'ATIVO', valor_principal: 100000, taxa_juros: 35.5, valor_total: 135500 }];
  d.parcelas = [{ emprestimo_id: 'e1', numero: 1, vencimento: '2026-12-10', valor: 135500, pago_principal: 0, pago_juros: 0, status: 'EM_ABERTO' }];
  d.lancamentos_caixa = [
    { id: 'b', data: '2026-11-20', tipo: 'SAIDA', categoria: 'EMPRESTIMO_LIBERADO', valor: 100000, descricao: 'Empréstimo nº 7', excluido_em: null },
    { id: 'a', data: '2026-11-01', tipo: 'ENTRADA', categoria: 'APORTE', valor: 500000, descricao: 'Aporte', excluido_em: null },
  ];
  return d;
}

describe('conteúdo do backup', () => {
  it('planilhas para Excel: nomes ligados, valores em reais e ordem por data', () => {
    const p = Object.fromEntries(planilhas(dados()).map((x) => [x.nome, x.conteudo.replace('﻿', '').split('\r\n')]));
    expect(p['planilhas/clientes.csv']![1]).toBe('"Maria; ""Souza""";;11912345678;;;;500,00;;');
    expect(p['planilhas/emprestimos.csv']![1]).toBe('7;NORMAL;"Maria; ""Souza""";ATIVO;;1000,00;35,5;;1355,00;;;');
    expect(p['planilhas/parcelas.csv']![1]).toBe('7;1;2026-12-10;1355,00;0,00;0,00;EM_ABERTO');
    expect(p['planilhas/caixa.csv']!.slice(1).map((l) => l.split(';')[0])).toEqual(['2026-11-01', '2026-11-20']);
  });

  it('zip com um JSON por tabela, planilhas, manifesto e leia-me', async () => {
    const z = await JSZip.loadAsync(await gerarZip(dados(), new Date('2026-12-01T12:00:00Z')));
    for (const t of TABELAS) expect(z.file(`dados/${t}.json`)).not.toBeNull();
    expect(JSON.parse(await z.file('dados/emprestimos.json')!.async('string'))).toHaveLength(1);
    const manifesto = JSON.parse(await z.file('manifesto.json')!.async('string'));
    expect(manifesto.tabelas.find((t: { tabela: string }) => t.tabela === 'lancamentos_caixa').linhas).toBe(2);
    expect(leiaMe(dados(), new Date())).toContain('Saldo em caixa na hora do backup: R$ 4.000,00');
  });
});

describe('tela de backup', () => {
  beforeEach(() => {
    supabaseFalso.reiniciar();
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.tabelas.linhas('clientes').push({ id: 'c1', nome: 'Ana' });
    localStorage.clear();
  });

  it('gera o arquivo, mostra o que foi salvo e lembra a data', async () => {
    const criarUrl = vi.fn(() => 'blob:teste');
    URL.createObjectURL = criarUrl;
    URL.revokeObjectURL = vi.fn();
    const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    renderizarApp(rotas, '/backup');
    expect(await screen.findByText(/ainda não fez backup/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Baixar backup agora' }));

    const salvo = within(await screen.findByRole('list', { name: 'Conteúdo do backup' }));
    expect(salvo.getByText('Clientes').nextSibling).toHaveTextContent('1');
    expect(criarUrl).toHaveBeenCalledTimes(1);
    expect(clique).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByText(/Último backup neste aparelho/)).toBeInTheDocument());
    clique.mockRestore();
  });
});
