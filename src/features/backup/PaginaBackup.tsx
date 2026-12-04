import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileArchive,
  FileJson,
  FileSpreadsheet,
  History,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoTexto } from '@/components/ui/Campo';
import { CabecalhoPagina, Cartao, IconeCor, Rotulo } from '@/components/ui/Exibicao';
import { useAvisos } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/cn';
import { formatarDataHoraBR } from '@/lib/datas';
import { centavos, formatarBRL } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { gravarPreferencia, lerPreferencia } from '@/lib/preferencias';
import { useUsuario } from '@/features/auth/sessao';
import {
  backupDaConta,
  coletarDados,
  ErroArquivoBackup,
  gerarZip,
  lerArquivoBackup,
  NOME_TABELA,
  nomeArquivo,
  restaurarNoServidor,
  resumoArquivo,
  resumoBackup,
  TABELAS,
  zerarDadosNoServidor,
  type ArquivoBackup,
  type Tabela,
} from './backup';

const CHAVE_ULTIMO = 'backup.ultimo';
const PALAVRA = 'RESTAURAR';

function baixarArquivo(nome: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function BarraProgresso({ rotulo, texto, valor }: { rotulo: string; texto: string; valor: number }) {
  return (
    <div className="flex flex-col gap-1.5" aria-live="polite">
      <div className="flex justify-between text-xs text-texto-suave">
        <span>{texto}</span>
        <span className="font-mono">{valor}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-superficie-2" role="progressbar" aria-valuenow={valor} aria-valuemin={0} aria-valuemax={100} aria-label={rotulo}>
        <div className="h-full rounded-full bg-marca shadow-[0_0_12px_rgb(var(--neon)/0.7)] transition-[width] duration-300" style={{ width: `${valor}%` }} />
      </div>
    </div>
  );
}

function Numero({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-borda bg-superficie-2 px-3 py-2">
      <dt className="text-[11px] font-bold uppercase tracking-wider text-texto-suave">{rotulo}</dt>
      <dd className="whitespace-nowrap font-mono text-lg font-black">{children}</dd>
    </div>
  );
}

function Passo({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-marca/40 bg-marca/10 font-mono text-[11px] font-black text-marca">{n}</span>
      <span className="text-texto-suave">{children}</span>
    </li>
  );
}

export function PaginaBackup() {
  const avisos = useAvisos();
  const usuario = useUsuario();
  const clienteQuery = useQueryClient();
  const entrada = useRef<HTMLInputElement>(null);

  // --- Fazer backup ---
  const [ultimo, setUltimo] = useState<string | null>(() => lerPreferencia<string | null>(CHAVE_ULTIMO, null));
  const [andamento, setAndamento] = useState<{ atual: Tabela; feitas: number } | null>(null);
  const [resultado, setResultado] = useState<{ tabela: Tabela; linhas: number }[] | null>(null);

  const [abertoEm] = useState(() => Date.now());
  const diasDesde = ultimo ? Math.max(0, Math.floor((abertoEm - Date.parse(ultimo)) / 86_400_000)) : null;
  const atrasado = diasDesde === null || diasDesde >= 7;

  const fazerBackup = async () => {
    setResultado(null);
    try {
      const dados = await coletarDados((atual, feitas) => setAndamento({ atual, feitas }));
      setAndamento({ atual: TABELAS[TABELAS.length - 1]!, feitas: TABELAS.length });
      const agora = new Date();
      baixarArquivo(nomeArquivo(agora), await gerarZip(dados, agora));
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

  // --- Restaurar ---
  const [arquivo, setArquivo] = useState<{ nome: string; conteudo: ArquivoBackup } | null>(null);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [palavra, setPalavra] = useState('');
  const [etapa, setEtapa] = useState<{ texto: string; valor: number } | null>(null);
  const [restaurado, setRestaurado] = useState<Record<string, number> | null>(null);

  const daConta = arquivo ? backupDaConta(arquivo.conteudo.dados, usuario.id) : false;
  const resumo = arquivo ? resumoArquivo(arquivo.conteudo.dados) : null;

  const escolher = async (f: File | undefined) => {
    if (!f) return;
    setArquivo(null);
    setErroArquivo(null);
    setRestaurado(null);
    setLendo(true);
    try {
      setArquivo({ nome: f.name, conteudo: await lerArquivoBackup(f) });
    } catch (e) {
      setErroArquivo(e instanceof ErroArquivoBackup ? e.message : 'Não foi possível ler este arquivo.');
    } finally {
      setLendo(false);
      if (entrada.current) entrada.current.value = '';
    }
  };

  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setArrastando(false);
    void escolher(e.dataTransfer.files[0]);
  };

  const limpar = () => {
    setArquivo(null);
    setErroArquivo(null);
  };

  const fecharConfirmacao = () => {
    if (etapa) return;
    setConfirmando(false);
    setPalavra('');
  };

  const restaurar = async () => {
    if (!arquivo) return;
    try {
      // 1. Cópia de segurança do que existe hoje (se a restauração não era o que queria, dá para voltar).
      const atuais = await coletarDados((_, feitas) => setEtapa({ texto: 'Salvando uma cópia dos dados de agora…', valor: Math.round((feitas / TABELAS.length) * 50) }));
      const agora = new Date();
      baixarArquivo(nomeArquivo(agora, 'alfajuros-antes-de-restaurar'), await gerarZip(atuais, agora));
      // 2. Troca tudo pelo backup, no servidor (tudo ou nada).
      setEtapa({ texto: 'Restaurando o backup…', valor: 75 });
      const r = await restaurarNoServidor(arquivo.conteudo.dados);
      setEtapa({ texto: 'Atualizando as telas…', valor: 95 });
      await clienteQuery.invalidateQueries();
      setRestaurado(r.restaurado);
      setArquivo(null);
      setConfirmando(false);
      setPalavra('');
      avisos.sucesso('Backup restaurado. Seus dados voltaram para o estado do arquivo.');
    } catch (e) {
      avisos.erro(mensagemDeErro(e));
    } finally {
      setEtapa(null);
    }
  };

  // --- Zerar dados ---
  const [zerando, setZerando] = useState(false);
  const [etapaZerar, setEtapaZerar] = useState<{ texto: string; valor: number } | null>(null);
  const [zerado, setZerado] = useState<Record<string, number> | null>(null);

  const fecharZerar = () => {
    if (!etapaZerar) setZerando(false);
  };

  const zerar = async () => {
    try {
      // 1. Cópia de segurança de tudo, antes de apagar (se foi sem querer, dá para restaurar).
      const atuais = await coletarDados((_, feitas) => setEtapaZerar({ texto: 'Salvando uma cópia de segurança…', valor: Math.round((feitas / TABELAS.length) * 60) }));
      const agora = new Date();
      baixarArquivo(nomeArquivo(agora, 'alfajuros-antes-de-zerar'), await gerarZip(atuais, agora));
      // 2. Apaga no servidor (tudo ou nada).
      setEtapaZerar({ texto: 'Apagando os dados…', valor: 80 });
      const r = await zerarDadosNoServidor();
      setEtapaZerar({ texto: 'Atualizando as telas…', valor: 95 });
      await clienteQuery.invalidateQueries();
      setZerado(r.apagado);
      setZerando(false);
      avisos.sucesso('Dados zerados. A conta está limpa e o próximo contrato será o nº 1.');
    } catch (e) {
      avisos.erro(mensagemDeErro(e));
    } finally {
      setEtapaZerar(null);
    }
  };

  return (
    <>
      <CabecalhoPagina titulo="Backup" descricao="Guarde uma cópia de todos os seus dados, restaure quando precisar ou zere a conta." />

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        {/* Fazer backup */}
        <div className="flex flex-col gap-5">
          <Cartao className="borda-viva relative flex flex-col gap-4 overflow-clip">
            <div className="pointer-events-none absolute -right-20 -top-20 size-56 rounded-full bg-marca/10 blur-3xl" aria-hidden />
            <div className="flex items-start gap-3">
              <IconeCor cor="lima" className="size-11 shrink-0 rounded-xl [&>svg]:size-5">
                <DatabaseBackup />
              </IconeCor>
              <div>
                <h2 className="text-lg font-black">Fazer backup</h2>
                <p className="text-sm text-texto-suave">Clientes, contratos, parcelas, pagamentos, caixa, brique, cobranças, configurações e o histórico, num arquivo .zip.</p>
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

            {andamento && <BarraProgresso rotulo="Progresso do backup" texto={`Lendo ${NOME_TABELA[andamento.atual]}…`} valor={progresso} />}

            <Botao tamanho="lg" icone={<Download className="size-5" />} onClick={fazerBackup} carregando={andamento !== null} disabled={etapa !== null} className="self-start">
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

        {/* Restaurar backup */}
        <div className="flex flex-col gap-5">
          <Cartao className="relative flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <IconeCor cor="ciano" className="size-11 shrink-0 rounded-xl [&>svg]:size-5">
                <ArchiveRestore />
              </IconeCor>
              <div>
                <h2 className="text-lg font-black">Restaurar backup</h2>
                <p className="text-sm text-texto-suave">Volta a conta para como estava no dia do arquivo. Use se apagou algo sem querer ou lançou errado.</p>
              </div>
            </div>

            {!arquivo && (
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setArrastando(true);
                }}
                onDragLeave={() => setArrastando(false)}
                onDrop={soltar}
                className={cn(
                  'flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition-all focus-within:border-marca',
                  arrastando ? 'border-marca bg-marca/10' : 'border-borda bg-superficie-2/50 hover:border-marca/50',
                )}
              >
                <Upload className={cn('size-7', arrastando ? 'text-marca' : 'text-texto-suave')} aria-hidden />
                <span className="text-sm font-bold">{lendo ? 'Abrindo o arquivo…' : 'Arraste o arquivo .zip aqui ou clique para escolher'}</span>
                <span className="text-xs text-texto-suave">O arquivo "alfajuros-backup-….zip" que você baixou aqui.</span>
                <input
                  ref={entrada}
                  type="file"
                  accept=".zip,application/zip"
                  className="sr-only"
                  aria-label="Escolher arquivo de backup"
                  onChange={(e) => void escolher(e.target.files?.[0])}
                />
              </label>
            )}

            {erroArquivo && (
              <p className="flex gap-2 rounded-xl border border-perigo/40 bg-perigo-suave px-3 py-2 text-sm text-perigo" role="alert">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {erroArquivo}
              </p>
            )}

            {arquivo && resumo && (
              <div className="surgir flex flex-col gap-3">
                <div className="flex items-center gap-3 rounded-xl border border-borda bg-superficie-2 px-3 py-2.5">
                  <FileArchive className="size-5 shrink-0 text-marca" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{arquivo.nome}</p>
                    <p className="text-xs text-texto-suave">
                      {arquivo.conteudo.geradoEm ? `Backup de ${formatarDataHoraBR(arquivo.conteudo.geradoEm)}` : 'Data do backup desconhecida'}
                    </p>
                  </div>
                  <button type="button" onClick={limpar} className="rounded-lg p-1.5 text-texto-suave hover:bg-superficie hover:text-texto" aria-label="Trocar arquivo">
                    <X className="size-4" />
                  </button>
                </div>

                <dl className="grid grid-cols-2 gap-2 xl:grid-cols-3" aria-label="Conteúdo do arquivo">
                  <Numero rotulo="Clientes">{resumo.clientes}</Numero>
                  <Numero rotulo="Contratos">
                    {resumo.contratos}
                    <span className="ml-1 text-xs font-bold text-texto-suave">({resumo.ativos} ativos)</span>
                  </Numero>
                  <Numero rotulo="Pagamentos">{resumo.pagamentos}</Numero>
                  <Numero rotulo="Lançamentos">{resumo.lancamentos}</Numero>
                  <Numero rotulo="Saldo em caixa">{formatarBRL(centavos(resumo.saldoCaixa))}</Numero>
                  <Numero rotulo="Brique">{resumo.brique}</Numero>
                </dl>

                {daConta ? (
                  <>
                    <p className="flex gap-2 rounded-xl border border-alerta/40 bg-alerta-suave px-3 py-2 text-sm text-alerta">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                      <span>
                        Tudo que está hoje na conta será <strong>trocado</strong> pelo que está neste arquivo. O que você lançou depois dele some (antes, o sistema baixa uma cópia dos dados de agora).
                      </span>
                    </p>
                    <Botao variante="perigo" icone={<RotateCcw className="size-4" />} onClick={() => setConfirmando(true)} disabled={andamento !== null} className="self-start">
                      Restaurar este backup
                    </Botao>
                  </>
                ) : (
                  <p className="flex gap-2 rounded-xl border border-perigo/40 bg-perigo-suave px-3 py-2 text-sm text-perigo" role="alert">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                    Este backup é de outra conta. Só dá para restaurar um backup feito nesta mesma conta.
                  </p>
                )}
              </div>
            )}
          </Cartao>

          {restaurado && (
            <Cartao className="surgir flex flex-col gap-3">
              <h2 className="flex items-center gap-2 font-black">
                <CheckCircle2 className="size-5 text-marca" aria-hidden /> Backup restaurado
              </h2>
              <p className="text-sm text-texto-suave">A cópia dos dados de antes foi baixada como "alfajuros-antes-de-restaurar-….zip". Guarde até ter certeza de que está tudo certo.</p>
              <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2" aria-label="Dados restaurados">
                {Object.entries(restaurado).map(([t, n]) => (
                  <li key={t} className="flex justify-between border-b border-borda/60 py-1">
                    <span className="text-texto-suave">{NOME_TABELA[t as Tabela] ?? t}</span>
                    <span className="font-mono font-bold">{n}</span>
                  </li>
                ))}
              </ul>
            </Cartao>
          )}
        </div>
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-3">
        <Cartao className="flex flex-col gap-3 text-sm">
          <Rotulo>O que vem no arquivo</Rotulo>
          <p className="flex gap-2">
            <FileJson className="mt-0.5 size-4 shrink-0 text-marca" aria-hidden />
            <span>
              <strong>Cópia fiel</strong> de cada tabela (JSON), usada para restaurar.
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
        <Cartao className="flex flex-col gap-3 text-sm">
          <Rotulo>Como a restauração funciona</Rotulo>
          <ol className="flex flex-col gap-2">
            <Passo n={1}>Você escolhe o .zip e confere o que tem nele.</Passo>
            <Passo n={2}>O sistema baixa uma cópia dos dados de agora, por segurança.</Passo>
            <Passo n={3}>Troca tudo pelo backup de uma vez: se algo der errado, nada muda.</Passo>
          </ol>
          <p className="text-xs text-texto-suave">Sua assinatura e o histórico não voltam no tempo: a restauração fica registrada nele.</p>
        </Cartao>
        <Cartao className="flex flex-col gap-2 text-sm">
          <Rotulo>Bom saber</Rotulo>
          <p className="flex gap-2 text-texto-suave">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-marca" aria-hidden />O arquivo tem dados pessoais dos seus clientes: guarde em lugar seguro (Drive, pendrive) e não mande para ninguém.
          </p>
          <p className="text-texto-suave">Faça backup toda semana. Só dá para restaurar um backup desta mesma conta.</p>
        </Cartao>
      </div>

      {/* Zerar dados */}
      <Cartao className="mt-5 flex flex-col gap-4 border-perigo/40">
        <div className="flex flex-wrap items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-perigo/30 bg-perigo-suave text-perigo">
            <Trash2 className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-black">Zerar dados</h2>
            <p className="text-sm text-texto-suave">
              Apaga clientes, contratos, pagamentos, caixa, brique e cobranças, e deixa a conta limpa para começar do zero. Antes, o sistema baixa um backup automático.
            </p>
          </div>
          <Botao variante="perigo" icone={<Trash2 className="size-4" />} onClick={() => setZerando(true)} disabled={andamento !== null || etapa !== null}>
            Zerar todos os dados
          </Botao>
        </div>
        {zerado && (
          <div className="surgir rounded-xl border border-borda bg-superficie-2 px-3 py-2.5 text-sm" role="status">
            <p className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="size-4 text-sucesso" aria-hidden /> Dados zerados
            </p>
            <p className="mt-1 text-texto-suave">
              Foram apagados {zerado.clientes ?? 0} cliente(s), {zerado.emprestimos ?? 0} contrato(s) e {zerado.pagamentos ?? 0} pagamento(s). A cópia de antes foi baixada como
              "alfajuros-antes-de-zerar-….zip": para desfazer, é só restaurar esse arquivo acima.
            </p>
          </div>
        )}
      </Cartao>

      <Modal
        aberto={zerando}
        aoFechar={fecharZerar}
        bloqueado={etapaZerar !== null}
        titulo="Zerar todos os dados?"
        descricao="Tem certeza? Esta ação apaga a operação inteira da conta."
        rodape={
          <>
            <Botao variante="secundario" disabled={etapaZerar !== null} onClick={fecharZerar}>
              NÃO
            </Botao>
            <Botao variante="perigo" icone={<Trash2 className="size-4" />} carregando={etapaZerar !== null} onClick={zerar}>
              SIM, zerar tudo
            </Botao>
          </>
        }
      >
        <div className="flex flex-col gap-4 text-sm">
          <div>
            <p className="font-bold text-perigo">Vai ser apagado:</p>
            <p className="text-texto-suave">clientes, contratos e parcelas, acordos, pagamentos e recibos, lançamentos do caixa, brique e histórico de cobranças.</p>
          </div>
          <div>
            <p className="font-bold">Continua como está:</p>
            <p className="text-texto-suave">sua conta e assinatura, as configurações (empresa, PIX, padrões), os modelos de mensagem e o histórico de auditoria.</p>
          </div>
          <p className="text-texto-suave">A numeração recomeça: o próximo contrato será o nº 1. Antes de apagar, um backup é baixado no aparelho.</p>
          {etapaZerar && <BarraProgresso rotulo="Progresso" texto={etapaZerar.texto} valor={etapaZerar.valor} />}
        </div>
      </Modal>

      <Modal
        aberto={confirmando}
        aoFechar={fecharConfirmacao}
        bloqueado={etapa !== null}
        titulo="Restaurar backup?"
        descricao={arquivo?.conteudo.geradoEm ? `A conta volta para ${formatarDataHoraBR(arquivo.conteudo.geradoEm)}.` : 'A conta volta para o estado do arquivo.'}
        rodape={
          <>
            <Botao variante="secundario" disabled={etapa !== null} onClick={fecharConfirmacao}>
              Cancelar
            </Botao>
            <Botao variante="perigo" icone={<RotateCcw className="size-4" />} disabled={palavra.trim().toUpperCase() !== PALAVRA} carregando={etapa !== null} onClick={restaurar}>
              Restaurar agora
            </Botao>
          </>
        }
      >
        <div className="flex flex-col gap-4 text-sm">
          <ul className="flex flex-col gap-1.5 text-texto-suave">
            <li>• Primeiro é baixada uma cópia dos dados de agora.</li>
            <li>• Depois, clientes, contratos, pagamentos, caixa, brique, cobranças e configurações são trocados pelos do arquivo.</li>
            <li>• Tudo que foi lançado depois do backup deixa de existir.</li>
          </ul>
          {etapa ? (
            <BarraProgresso rotulo="Progresso da restauração" texto={etapa.texto} valor={etapa.valor} />
          ) : (
            <CampoTexto rotulo={`Digite ${PALAVRA} para confirmar`} value={palavra} onChange={(e) => setPalavra(e.target.value)} autoComplete="off" />
          )}
        </div>
      </Modal>
    </>
  );
}
