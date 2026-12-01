/**
 * Backup da conta pelo app: baixa TODOS os dados do dono (o RLS garante que só os dele)
 * num .zip com um JSON por tabela (cópia fiel) e planilhas CSV das principais (para ler no Excel).
 */
import { buscarTodas } from '@/lib/consultas';
import { centavos, formatarBRL } from '@/lib/dinheiro';
import { getSupabase } from '@/lib/supabase';
import { gerarCSV, reaisCSV } from '@/features/relatorios/relatorios';

/** Tabelas que a conta pode ler, na ordem em que um restauro precisaria delas. */
export const TABELAS = [
  'perfis',
  'configuracoes',
  'assinaturas',
  'clientes',
  'emprestimos',
  'parcelas',
  'acordo_origens',
  'pagamentos',
  'lancamentos_caixa',
  'brique_produtos',
  'brique_vendas',
  'brique_parcelas',
  'brique_recebimentos',
  'cobranca_modelos',
  'cobranca_registros',
  'notificacoes',
  'auditoria',
] as const;
export type Tabela = (typeof TABELAS)[number];

/** Coluna de ordenação estável para a paginação. */
const ORDEM: Partial<Record<Tabela, string>> = {
  perfis: 'id',
  configuracoes: 'owner_id',
  assinaturas: 'owner_id',
  acordo_origens: 'acordo_id',
};

export const NOME_TABELA: Record<Tabela, string> = {
  perfis: 'Perfil',
  configuracoes: 'Configurações',
  assinaturas: 'Assinatura',
  clientes: 'Clientes',
  emprestimos: 'Empréstimos',
  parcelas: 'Parcelas',
  acordo_origens: 'Origens dos acordos',
  pagamentos: 'Pagamentos',
  lancamentos_caixa: 'Caixa',
  brique_produtos: 'Brique — produtos',
  brique_vendas: 'Brique — vendas',
  brique_parcelas: 'Brique — parcelas',
  brique_recebimentos: 'Brique — recebimentos',
  cobranca_modelos: 'Modelos de cobrança',
  cobranca_registros: 'Histórico de cobranças',
  notificacoes: 'Notificações',
  auditoria: 'Auditoria',
};

export type DadosBackup = Record<Tabela, Record<string, unknown>[]>;

export async function lerTabela(tabela: Tabela): Promise<Record<string, unknown>[]> {
  const coluna = ORDEM[tabela] ?? 'id';
  return buscarTodas<Record<string, unknown>>(() =>
    getSupabase()
      .from(tabela)
      .select('*')
      .order(coluna as never),
  );
}

type Linha = Record<string, unknown>;
const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const rs = (v: unknown) => (typeof v === 'number' ? reaisCSV(v) : '');

/** Planilhas legíveis (CSV para Excel) das tabelas principais. */
export function planilhas(d: DadosBackup): { nome: string; conteudo: string }[] {
  const clientes = new Map(d.clientes.map((c) => [txt(c.id), txt(c.nome)]));
  const contratos = new Map(d.emprestimos.map((e) => [txt(e.id), e]));
  const numero = (id: unknown) => txt(contratos.get(txt(id))?.numero);
  return [
    {
      nome: 'planilhas/clientes.csv',
      conteudo: gerarCSV([
        ['Nome', 'CPF', 'Telefone', 'WhatsApp', 'E-mail', 'Situação', 'Limite de crédito (R$)', 'Cidade', 'Observações'],
        ...[...d.clientes].sort((a, b) => txt(a.nome).localeCompare(txt(b.nome))).map((c: Linha) => [txt(c.nome), txt(c.cpf), txt(c.telefone), txt(c.whatsapp), txt(c.email), txt(c.status), rs(c.limite_credito), txt(c.cidade), txt(c.observacoes)]),
      ]),
    },
    {
      nome: 'planilhas/emprestimos.csv',
      conteudo: gerarCSV([
        ['Nº', 'Tipo', 'Cliente', 'Situação', 'Data', 'Emprestado (R$)', 'Taxa (%)', 'Juros (R$)', 'Total (R$)', 'Entrada (R$)', 'Parcelas', 'Periodicidade'],
        ...[...d.emprestimos].sort((a, b) => Number(a.numero) - Number(b.numero)).map((e: Linha) => [
          txt(e.numero),
          txt(e.tipo),
          clientes.get(txt(e.cliente_id)) ?? '',
          txt(e.status),
          txt(e.data_emprestimo),
          rs(e.valor_principal),
          txt(e.taxa_juros).replace('.', ','),
          rs(e.valor_juros),
          rs(e.valor_total),
          rs(e.entrada),
          txt(e.quantidade_parcelas),
          txt(e.periodicidade),
        ]),
      ]),
    },
    {
      nome: 'planilhas/parcelas.csv',
      conteudo: gerarCSV([
        ['Contrato nº', 'Parcela', 'Vencimento', 'Valor (R$)', 'Principal pago (R$)', 'Juros pagos (R$)', 'Situação'],
        ...[...d.parcelas].sort((a, b) => Number(numero(a.emprestimo_id)) - Number(numero(b.emprestimo_id)) || Number(a.numero) - Number(b.numero)).map((p: Linha) => [numero(p.emprestimo_id), txt(p.numero), txt(p.vencimento), rs(p.valor), rs(p.pago_principal), rs(p.pago_juros), txt(p.status)]),
      ]),
    },
    {
      nome: 'planilhas/pagamentos.csv',
      conteudo: gerarCSV([
        ['Recibo', 'Contrato nº', 'Data', 'Modo', 'Forma', 'Valor (R$)', 'Principal (R$)', 'Juros (R$)', 'Multa e juros de atraso (R$)', 'Estornado'],
        ...[...d.pagamentos].sort((a, b) => txt(a.data_pagamento).localeCompare(txt(b.data_pagamento))).map((p: Linha) => [
          txt(p.recibo),
          numero(p.emprestimo_id),
          txt(p.data_pagamento),
          txt(p.modo),
          txt(p.forma),
          rs(p.valor),
          rs(p.principal_pago),
          rs(Number(p.juros_contrato_pago ?? 0) + Number(p.juros_rolagem_pago ?? 0)),
          rs(Number(p.multa_paga ?? 0) + Number(p.juros_atraso_pago ?? 0)),
          p.estornado_em ? 'sim' : '',
        ]),
      ]),
    },
    {
      nome: 'planilhas/caixa.csv',
      conteudo: gerarCSV([
        ['Data', 'Tipo', 'Categoria', 'Descrição', 'Forma', 'Valor (R$)', 'Excluído'],
        ...[...d.lancamentos_caixa].sort((a, b) => txt(a.data).localeCompare(txt(b.data)) || txt(a.criado_em).localeCompare(txt(b.criado_em))).map((l: Linha) => [txt(l.data), txt(l.tipo), txt(l.categoria), txt(l.descricao), txt(l.forma), rs(l.valor), l.excluido_em ? `sim: ${txt(l.excluido_motivo)}` : '']),
      ]),
    },
  ];
}

export function resumoBackup(d: DadosBackup): { tabela: Tabela; linhas: number }[] {
  return TABELAS.map((t) => ({ tabela: t, linhas: d[t].length }));
}

export function leiaMe(d: DadosBackup, geradoEm: Date): string {
  const saldo = d.lancamentos_caixa.filter((l) => !l.excluido_em).reduce((s, l) => s + (l.tipo === 'ENTRADA' ? 1 : -1) * Number(l.valor ?? 0), 0);
  return [
    'BACKUP ALFAJUROS',
    `Gerado em: ${geradoEm.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`,
    '',
    'O que tem aqui:',
    '- dados/*.json: cópia fiel de cada tabela da sua conta (valores em centavos).',
    '- planilhas/*.csv: clientes, empréstimos, parcelas, pagamentos e caixa para abrir no Excel.',
    '- manifesto.json: quantas linhas cada tabela tinha.',
    '',
    `Clientes: ${d.clientes.length} · Contratos: ${d.emprestimos.length} · Pagamentos: ${d.pagamentos.length}`,
    `Saldo em caixa na hora do backup: ${formatarBRL(centavos(saldo))}`,
    '',
    'Guarde este arquivo em lugar seguro (Google Drive, pendrive). Ele contém dados pessoais dos seus clientes.',
  ].join('\r\n');
}

/** Gera o .zip (JSZip é carregado só quando precisa). */
export async function gerarZip(d: DadosBackup, geradoEm: Date): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const t of TABELAS) zip.file(`dados/${t}.json`, JSON.stringify(d[t], null, 2));
  for (const p of planilhas(d)) zip.file(p.nome, p.conteudo);
  zip.file('manifesto.json', JSON.stringify({ versao: 2, gerado_em: geradoEm.toISOString(), tabelas: resumoBackup(d) }, null, 2));
  zip.file('LEIA-ME.txt', leiaMe(d, geradoEm));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export function nomeArquivo(geradoEm: Date): string {
  const p = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(geradoEm);
  return `alfajuros-backup-${p.replace(' ', '_').replace(':', 'h')}.zip`;
}
