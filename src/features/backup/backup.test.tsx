import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import JSZip from 'jszip';
import { rotas } from '@/app/App';
import { renderizarApp, sessaoFalsa, supabaseFalso } from '@/test/supabaseFalso';
import { gerarZip, leiaMe, lerArquivoBackup, planilhas, TABELAS, type DadosBackup } from './backup';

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

const DONO = '11111111-1111-4111-8111-111111111111';

/** Backup da conta logada (todas as linhas com owner_id do dono). */
function dadosDoDono(dono = DONO): DadosBackup {
  const d = dados();
  for (const t of TABELAS) d[t] = d[t].map((l) => ({ ...l, owner_id: dono }));
  return d;
}

describe('ler o arquivo para restaurar', () => {
  it('recusa o que não é zip e zip que não é backup', async () => {
    await expect(lerArquivoBackup(new Blob(['oi']))).rejects.toThrow(/não é um .zip válido/);
    const z = new JSZip();
    z.file('foto.jpg', 'x');
    await expect(lerArquivoBackup(await z.generateAsync({ type: 'blob' }))).rejects.toThrow(/não é um backup do AlfaJuros/);
  });

  it('lê o backup gerado pelo próprio sistema', async () => {
    const r = await lerArquivoBackup(await gerarZip(dadosDoDono(), new Date('2026-12-01T12:00:00Z')));
    expect(r.geradoEm).toBe('2026-12-01T12:00:00.000Z');
    expect(r.dados.clientes).toHaveLength(1);
    expect(r.dados.lancamentos_caixa).toHaveLength(2);
  });
});

describe('restaurar pela tela', () => {
  beforeEach(() => {
    supabaseFalso.reiniciar();
    supabaseFalso.sessao = sessaoFalsa();
    URL.createObjectURL = vi.fn(() => 'blob:teste');
    URL.revokeObjectURL = vi.fn();
  });

  it('confere o arquivo, pede confirmação, baixa a cópia de segurança e restaura', async () => {
    const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const rpc = vi.fn((_args: Record<string, unknown>) => ({ data: { restaurado: { clientes: 1, emprestimos: 1 } }, error: null }));
    supabaseFalso.respostasRpc.restaurar_backup = rpc;
    const zip = new File([await gerarZip(dadosDoDono(), new Date('2026-11-30T15:00:00Z'))], 'alfajuros-backup.zip', { type: 'application/zip' });

    renderizarApp(rotas, '/backup');
    await userEvent.upload(await screen.findByLabelText('Escolher arquivo de backup'), zip);

    const conteudo = within(await screen.findByLabelText('Conteúdo do arquivo'));
    expect(conteudo.getByText('Clientes').nextSibling).toHaveTextContent('1');
    expect(conteudo.getByText('Saldo em caixa').nextSibling).toHaveTextContent('R$ 4.000,00');

    await userEvent.click(screen.getByRole('button', { name: 'Restaurar este backup' }));
    const confirmar = screen.getByRole('button', { name: 'Restaurar agora' });
    expect(confirmar).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Digite RESTAURAR para confirmar'), 'restaurar');
    await userEvent.click(confirmar);

    expect(await screen.findByText('Backup restaurado')).toBeInTheDocument();
    expect(clique).toHaveBeenCalledTimes(1); // a cópia de segurança dos dados de agora
    expect(rpc).toHaveBeenCalledTimes(1);
    const args = rpc.mock.calls[0]![0] as { p_dados: Record<string, unknown[]> };
    expect(args.p_dados.clientes).toHaveLength(1);
    expect(args.p_dados).not.toHaveProperty('assinaturas');
    expect(args.p_dados).not.toHaveProperty('auditoria');
    clique.mockRestore();
  });

  it('backup de outra conta não pode ser restaurado', async () => {
    const zip = new File([await gerarZip(dadosDoDono('99999999-9999-4999-8999-999999999999'), new Date())], 'outro.zip');
    renderizarApp(rotas, '/backup');
    await userEvent.upload(await screen.findByLabelText('Escolher arquivo de backup'), zip);
    expect(await screen.findByText(/Este backup é de outra conta/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Restaurar este backup' })).not.toBeInTheDocument();
  });
});

describe('zerar dados pela tela', () => {
  beforeEach(() => {
    supabaseFalso.reiniciar();
    supabaseFalso.sessao = sessaoFalsa();
    supabaseFalso.tabelas.linhas('clientes').push({ id: 'c1', nome: 'Ana' });
    URL.createObjectURL = vi.fn(() => 'blob:teste');
    URL.revokeObjectURL = vi.fn();
  });

  it('NÃO fecha sem apagar nada', async () => {
    const rpc = vi.fn(() => ({ data: { apagado: {} }, error: null }));
    supabaseFalso.respostasRpc.resetar_dados = rpc;
    renderizarApp(rotas, '/backup');
    await userEvent.click(await screen.findByRole('button', { name: 'Zerar todos os dados' }));
    expect(screen.getByRole('dialog', { name: 'Zerar todos os dados?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'NÃO' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'SIM, zerar tudo' })).not.toBeInTheDocument());
    expect(rpc).not.toHaveBeenCalled();
  });

  it('SIM baixa a cópia de segurança, zera no servidor e mostra o resultado', async () => {
    const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const rpc = vi.fn((_args: Record<string, unknown>) => ({ data: { apagado: { clientes: 3, emprestimos: 5, pagamentos: 12 } }, error: null }));
    supabaseFalso.respostasRpc.resetar_dados = rpc;
    renderizarApp(rotas, '/backup');
    await userEvent.click(await screen.findByRole('button', { name: 'Zerar todos os dados' }));
    await userEvent.click(screen.getByRole('button', { name: 'SIM, zerar tudo' }));

    expect(await screen.findByText(/Foram apagados 3 cliente\(s\), 5 contrato\(s\) e 12 pagamento\(s\)/)).toBeInTheDocument();
    expect(clique).toHaveBeenCalledTimes(1); // backup automático antes de apagar
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0]![0]).toHaveProperty('p_chave');
    clique.mockRestore();
  });

  it('erro no servidor: avisa e não mostra como zerado', async () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    supabaseFalso.respostasRpc.resetar_dados = () => ({ data: null, error: { message: 'falhou', code: 'P0001', details: '', hint: '' } });
    renderizarApp(rotas, '/backup');
    await userEvent.click(await screen.findByRole('button', { name: 'Zerar todos os dados' }));
    await userEvent.click(screen.getByRole('button', { name: 'SIM, zerar tudo' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'SIM, zerar tudo' })).toBeEnabled());
    expect(screen.queryByText('Dados zerados')).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
