import { useState } from 'react';
import { CheckCircle2, DatabaseBackup, Download, FileSpreadsheet, FileJson, History, ShieldCheck } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CabecalhoPagina, Cartao, IconeCor, Rotulo } from '@/components/ui/Exibicao';
import { useAvisos } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { formatarDataHoraBR } from '@/lib/datas';
import { mensagemDeErro } from '@/lib/erros';
import { gravarPreferencia, lerPreferencia } from '@/lib/preferencias';
import { gerarZip, lerTabela, NOME_TABELA, nomeArquivo, resumoBackup, TABELAS, type DadosBackup, type Tabela } from './backup';

const CHAVE_ULTIMO = 'backup.ultimo';

function baixarArquivo(nome: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function PaginaBackup() {
  const avisos = useAvisos();
  const [ultimo, setUltimo] = useState<string | null>(() => lerPreferencia<string | null>(CHAVE_ULTIMO, null));
  const [andamento, setAndamento] = useState<{ atual: Tabela; feitas: number } | null>(null);
  const [resultado, setResultado] = useState<{ tabela: Tabela; linhas: number }[] | null>(null);

  const [abertoEm] = useState(() => Date.now());
  const diasDesde = ultimo ? Math.max(0, Math.floor((abertoEm - Date.parse(ultimo)) / 86_400_000)) : null;
  const atrasado = diasDesde === null || diasDesde >= 7;

  const fazerBackup = async () => {
    setResultado(null);
    try {
      const dados = {} as DadosBackup;
      for (const [i, t] of TABELAS.entries()) {
        setAndamento({ atual: t, feitas: i });
        dados[t] = await lerTabela(t);
      }
      setAndamento({ atual: TABELAS[TABELAS.length - 1]!, feitas: TABELAS.length });
      const agora = new Date();
      const zip = await gerarZip(dados, agora);
      baixarArquivo(nomeArquivo(agora), zip);
      gravarPreferencia(CHAVE_ULTIMO, agora.toISOString());
      setUltimo(agora.toISOString());
      setResultado(resumoBackup(dados));
      avisos.sucesso('Backup baixado. Guarde o arquivo em lugar seguro.');
    } catch (e) {
      avisos.erro(mensagemDeErro(e));
    } finally {
      setAndamento(null);
    }
  };

  const progresso = andamento ? Math.round((andamento.feitas / TABELAS.length) * 100) : 0;

  return (
    <>
      <CabecalhoPagina titulo="Backup" descricao="Baixe uma cópia de todos os seus dados para guardar no seu computador ou no Drive." />
      <div className="grid gap-5 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="flex flex-col gap-5">
          <Cartao className="borda-viva relative flex flex-col gap-4 overflow-hidden">
            <div className="pointer-events-none absolute -right-20 -top-20 size-56 rounded-full bg-marca/10 blur-3xl" aria-hidden />
            <div className="flex items-start gap-3">
              <IconeCor cor="lima" className="size-11 rounded-xl [&>svg]:size-5">
                <DatabaseBackup />
              </IconeCor>
              <div>
                <h2 className="text-lg font-black">Backup completo</h2>
                <p className="text-sm text-texto-suave">Clientes, contratos, parcelas, pagamentos, caixa, brique, cobranças, configurações e o histórico — num arquivo .zip.</p>
              </div>
            </div>

            <div className={cn('rounded-xl border px-3 py-2 text-sm', atrasado ? 'border-alerta/40 bg-alerta-suave text-alerta' : 'border-marca/30 bg-marca-suave text-marca')} role="status">
              {ultimo ? (
                <>
                  Último backup neste aparelho: <strong>{formatarDataHoraBR(ultimo)}</strong>
                  {diasDesde !== null && diasDesde > 0 && ` (há ${diasDesde === 1 ? '1 dia' : `${diasDesde} dias`})`}.
                  {atrasado && ' Faça um novo: o ideal é toda semana.'}
                </>
              ) : (
                'Você ainda não fez backup neste aparelho. Faça o primeiro agora.'
              )}
            </div>

            {andamento && (
              <div className="flex flex-col gap-1.5" aria-live="polite">
                <div className="flex justify-between text-xs text-texto-suave">
                  <span>Lendo {NOME_TABELA[andamento.atual]}…</span>
                  <span className="font-mono">{progresso}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-superficie-2" role="progressbar" aria-valuenow={progresso} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso do backup">
                  <div className="h-full rounded-full bg-marca shadow-[0_0_12px_rgb(var(--neon)/0.7)] transition-[width] duration-300" style={{ width: `${progresso}%` }} />
                </div>
              </div>
            )}

            <Botao tamanho="lg" icone={<Download className="size-5" />} onClick={fazerBackup} carregando={andamento !== null} className="self-start">
              {andamento ? 'Gerando backup…' : 'Baixar backup agora'}
            </Botao>
          </Cartao>

          {resultado && (
            <Cartao className="surgir flex flex-col gap-3">
              <h2 className="flex items-center gap-2 font-black">
                <CheckCircle2 className="size-5 text-marca" aria-hidden /> O que foi salvo
              </h2>
              <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2" aria-label="Conteúdo do backup">
                {resultado.map((r) => (
                  <li key={r.tabela} className="flex justify-between border-b border-borda/60 py-1">
                    <span className="text-texto-suave">{NOME_TABELA[r.tabela]}</span>
                    <span className="font-mono font-bold">{r.linhas}</span>
                  </li>
                ))}
              </ul>
            </Cartao>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <Cartao className="flex flex-col gap-3 text-sm">
            <Rotulo>O que vem no arquivo</Rotulo>
            <p className="flex gap-2">
              <FileJson className="mt-0.5 size-4 shrink-0 text-marca" aria-hidden />
              <span>
                <strong>Cópia fiel</strong> de cada tabela (JSON), para restaurar se um dia precisar.
              </span>
            </p>
            <p className="flex gap-2">
              <FileSpreadsheet className="mt-0.5 size-4 shrink-0 text-marca" aria-hidden />
              <span>
                <strong>Planilhas</strong> de clientes, empréstimos, parcelas, pagamentos e caixa, que abrem direto no Excel.
              </span>
            </p>
            <p className="flex gap-2">
              <History className="mt-0.5 size-4 shrink-0 text-marca" aria-hidden />
              <span>
                O <strong>histórico</strong> completo (auditoria) de tudo que foi feito.
              </span>
            </p>
          </Cartao>
          <Cartao className="flex flex-col gap-2 text-sm">
            <Rotulo>Bom saber</Rotulo>
            <p className="flex gap-2 text-texto-suave">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-marca" aria-hidden />O arquivo tem dados pessoais dos seus clientes: guarde em lugar seguro e não mande para ninguém.
            </p>
            <p className="text-texto-suave">A restauração ainda não é feita pela tela. Se um dia precisar voltar um backup, peça ajuda ao suporte.</p>
          </Cartao>
        </aside>
      </div>
    </>
  );
}
