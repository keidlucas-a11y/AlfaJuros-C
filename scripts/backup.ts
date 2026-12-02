/**
 * Backup completo do banco (todas as contas), um arquivo JSON por tabela.
 *
 *   $env:SUPABASE_URL = "https://xxxx.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY = "chave service_role (Project Settings → API)"
 *   npm run backup
 *
 * Grava em backups/AAAA-MM-DD_HHMMSS/ (pasta ignorada pelo git) e um manifesto
 * com a quantidade de linhas de cada tabela. A chave service_role ignora o RLS:
 * NUNCA coloque essa chave no .env do app nem no repositório.
 *
 * Rode SEMPRE antes de aplicar uma migration em produção.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** Tabela → coluna(s) usadas para ordenar a paginação de forma estável. */
export const TABELAS_BACKUP: Record<string, string[]> = {
  perfis: ['id'],
  configuracoes: ['owner_id'],
  assinaturas: ['owner_id'],
  eventos_webhook: ['id'],
  liberacoes: ['id'],
  sequencias: ['owner_id', 'nome'],
  operacoes: ['owner_id', 'chave'],
  clientes: ['id'],
  emprestimos: ['id'],
  parcelas: ['id'],
  acordo_origens: ['acordo_id', 'emprestimo_id'],
  pagamentos: ['id'],
  brique_produtos: ['id'],
  brique_vendas: ['id'],
  brique_parcelas: ['id'],
  brique_recebimentos: ['id'],
  lancamentos_caixa: ['id'],
  cobranca_modelos: ['id'],
  cobranca_registros: ['id'],
  notificacoes: ['id'],
  auditoria: ['id'],
};

const TAMANHO_PAGINA = 1000;

export async function exportarTabela(cliente: SupabaseClient, tabela: string, ordem: string[]): Promise<unknown[]> {
  const linhas: unknown[] = [];
  for (let inicio = 0; ; inicio += TAMANHO_PAGINA) {
    let consulta = cliente.from(tabela).select('*');
    for (const coluna of ordem) consulta = consulta.order(coluna, { ascending: true });
    const { data, error } = await consulta.range(inicio, inicio + TAMANHO_PAGINA - 1);
    if (error) throw new Error(`Falha ao exportar ${tabela}: ${error.message}`);
    linhas.push(...data);
    if (data.length < TAMANHO_PAGINA) return linhas;
  }
}

async function principal() {
  const url = process.env.SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) {
    console.error('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no terminal antes de rodar o backup.');
    process.exit(1);
  }
  const cliente = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
  const carimbo = new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
  const pasta = join(process.cwd(), 'backups', carimbo);
  mkdirSync(pasta, { recursive: true });

  const manifesto: Record<string, number> = {};
  for (const [tabela, ordem] of Object.entries(TABELAS_BACKUP)) {
    const linhas = await exportarTabela(cliente, tabela, ordem);
    writeFileSync(join(pasta, `${tabela}.json`), JSON.stringify(linhas, null, 1), 'utf8');
    manifesto[tabela] = linhas.length;
    console.warn(`${tabela.padEnd(22)} ${String(linhas.length).padStart(7)} linhas`);
  }
  writeFileSync(
    join(pasta, 'manifesto.json'),
    JSON.stringify({ criado_em: new Date().toISOString(), origem: new URL(url).host, linhas: manifesto }, null, 2),
    'utf8',
  );
  console.warn(`\nBackup concluído em ${pasta}`);
}

// Só executa quando chamado por `npm run backup` (os testes importam as funções sem rodar).
if (process.argv[1]?.endsWith('backup.ts')) {
  await principal();
}
