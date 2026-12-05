import { useMemo, useState } from 'react';
import { Ban, BadgeCheck, CalendarPlus, Copy, Filter, Hourglass, MessageCircle, Search, ShieldCheck, UserX, Users, Wallet } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoMoeda, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import { CabecalhoPagina, Cartao, EstadoErro, EstadoVazio, Etiqueta, EsqueletoLista, Indicador } from '@/components/ui/Exibicao';
import { useAvisos, useConfirmar } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { Tabela, type Coluna } from '@/components/ui/Tabela';
import { cn } from '@/lib/cn';
import { formatarDataHoraBR } from '@/lib/datas';
import { centavos, formatarBRL, type Centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { TEMPOS_ACESSO, ROTULO_TEMPO, useEhAdmin, useLiberarAcesso, type PlanoLiberacao } from './liberacoes';
import {
  ROTULO_GRUPO, funilDeUsuarios, grupoDoUsuario, linkWhatsappUsuario, naoComecou, nomeDoEvento, receitaMensal, situacaoDoUsuario, ultimoAcesso,
  useAtualizarUsuarios, useBloquearUsuario, useDetalheUsuario, useUsuarios,
  type Grupo, type UsuarioPlataforma,
} from './usuarios';

type Filtro = 'TODOS' | Grupo | 'NAO_COMECOU';
const FILTROS: Filtro[] = ['TODOS', 'PAGANDO', 'TESTE', 'VENCIDO', 'BLOQUEADO', 'NAO_COMECOU'];
const ROTULO_FILTRO: Record<Filtro, string> = { TODOS: 'Todos', ...ROTULO_GRUPO, NAO_COMECOU: 'Não começaram' };

function passaNoFiltro(u: UsuarioPlataforma, f: Filtro) {
  if (f === 'TODOS') return true;
  if (f === 'NAO_COMECOU') return naoComecou(u);
  return grupoDoUsuario(u) === f;
}

const dia = (iso: string) => formatarDataHoraBR(iso).slice(0, 10);

function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;
}

/** "há 3 dias", "hoje", "nunca": leitura rápida de quem anda sumido. */
export function haQuanto(iso: string | null, agora: number): string {
  if (!iso) return 'nunca';
  const dias = Math.floor((agora - Date.parse(iso)) / 86_400_000);
  if (dias <= 0) return 'hoje';
  if (dias === 1) return 'ontem';
  if (dias < 30) return `há ${dias} dias`;
  const meses = Math.floor(dias / 30);
  return meses === 1 ? 'há 1 mês' : `há ${meses} meses`;
}

function SituacaoEtiqueta({ u }: { u: UsuarioPlataforma }) {
  const s = situacaoDoUsuario(u);
  const fim = u.acesso.termina_em && u.acesso.motivo !== 'VITALICIA' ? ` até ${dia(u.acesso.termina_em)}` : '';
  return (
    <Etiqueta tom={s.tom}>
      {s.texto}
      {fim}
    </Etiqueta>
  );
}

// ---------------------------------------------------------------------------
// Detalhe de um usuário (modal)

function DarAcesso({ u }: { u: UsuarioPlataforma }) {
  const avisos = useAvisos();
  const liberar = useLiberarAcesso();
  const atualizar = useAtualizarUsuarios();
  const [plano, setPlano] = useState<PlanoLiberacao>('MENSAL');
  const [valor, setValor] = useState<Centavos | null>(centavos(0));

  async function dar() {
    try {
      const r = await liberar.mutateAsync({ email: u.email, plano, valor: valor ?? 0, observacao: 'Pelo painel de usuários' });
      await atualizar();
      avisos.sucesso(`Acesso liberado${r.termina_em ? ` até ${formatarDataHoraBR(r.termina_em)}` : ' (vitalício)'}.`);
    } catch (erro) {
      avisos.erro(mensagemDeErro(erro));
    }
  }

  return (
    <section aria-label="Dar ou estender acesso" className="flex flex-col gap-3 rounded-2xl border border-borda p-4">
      <h3 className="flex items-center gap-2 font-bold">
        <CalendarPlus className="size-4 text-marca" aria-hidden /> Dar ou estender acesso
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoSelecao rotulo="Tempo de acesso" value={plano} onChange={(e) => setPlano(e.target.value as PlanoLiberacao)} opcoes={TEMPOS_ACESSO} />
        <CampoMoeda rotulo="Valor recebido" valor={valor} aoMudar={setValor} ajuda="Deixe R$ 0,00 se for cortesia." />
      </div>
      <p className="text-xs text-texto-suave">Se a conta ainda tem acesso, o tempo é somado ao que falta.</p>
      <Botao onClick={() => void dar()} carregando={liberar.isPending} icone={<BadgeCheck className="size-4" />}>
        Liberar {ROTULO_TEMPO[plano]}
      </Botao>
    </section>
  );
}

function Bloqueio({ u }: { u: UsuarioPlataforma }) {
  const avisos = useAvisos();
  const confirmar = useConfirmar();
  const bloquear = useBloquearUsuario();
  const [motivo, setMotivo] = useState('');
  const bloqueada = Boolean(u.bloqueada_em);

  if (u.admin) return null;

  async function alternar() {
    const ok = await confirmar(
      bloqueada
        ? { titulo: 'Desbloquear conta?', mensagem: `${u.email} volta a ter o acesso que tinha antes do bloqueio.`, confirmar: 'Desbloquear', cancelar: 'Voltar' }
        : {
            titulo: 'Bloquear conta?',
            mensagem: `${u.email} perde o acesso agora, mesmo se pagar. Os dados dele continuam guardados e você pode desbloquear quando quiser.`,
            confirmar: 'Bloquear',
            cancelar: 'Voltar',
            perigoso: true,
          },
    );
    if (!ok) return;
    try {
      await bloquear.mutateAsync({ id: u.id, bloquear: !bloqueada, motivo: motivo.trim() });
      avisos.sucesso(bloqueada ? 'Conta desbloqueada.' : 'Conta bloqueada.');
      setMotivo('');
    } catch (erro) {
      avisos.erro(mensagemDeErro(erro));
    }
  }

  return (
    <section aria-label={bloqueada ? 'Desbloquear conta' : 'Bloquear conta'} className="flex flex-col gap-3 rounded-2xl border border-perigo/30 p-4">
      <h3 className="flex items-center gap-2 font-bold">
        <Ban className="size-4 text-perigo" aria-hidden /> {bloqueada ? 'Conta bloqueada' : 'Bloquear conta'}
      </h3>
      {bloqueada ? (
        <p className="text-sm text-texto-suave">
          Bloqueada em {formatarDataHoraBR(u.bloqueada_em!)}
          {u.bloqueio_motivo ? ` · Motivo: ${u.bloqueio_motivo}` : ''}
        </p>
      ) : (
        <CampoTexto rotulo="Motivo (só você vê)" placeholder="Ex.: pediu reembolso fora da Cakto" maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      )}
      <Botao variante={bloqueada ? 'secundario' : 'perigo'} onClick={() => void alternar()} carregando={bloquear.isPending} icone={bloqueada ? <ShieldCheck className="size-4" /> : <Ban className="size-4" />}>
        {bloqueada ? 'Desbloquear' : 'Bloquear'}
      </Botao>
    </section>
  );
}

function Historico({ id }: { id: string }) {
  const detalhe = useDetalheUsuario(id);
  if (detalhe.isPending) return <EsqueletoLista linhas={2} />;
  if (detalhe.isError) return <EstadoErro mensagem={mensagemDeErro(detalhe.error)} aoTentarDeNovo={() => detalhe.refetch()} />;
  const { pagamentos, liberacoes } = detalhe.data;
  return (
    <section aria-label="Histórico de pagamentos" className="flex flex-col gap-2">
      <h3 className="font-bold">Histórico de pagamentos</h3>
      {pagamentos.length === 0 && liberacoes.length === 0 ? (
        <p className="text-sm text-texto-suave">Nenhum pagamento ainda.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-borda rounded-2xl border border-borda text-sm">
          {pagamentos.map((p, i) => (
            <li key={`p${i}`} className="flex items-center justify-between gap-3 px-3 py-2">
              <span>
                <span className="font-semibold">{nomeDoEvento(p.tipo)}</span>
                <span className="text-texto-suave"> · Cakto · {formatarDataHoraBR(p.recebido_em)}</span>
              </span>
              {p.valor != null && Number(p.valor) > 0 && <span className="valor">{formatarBRL(centavos(Math.round(Number(p.valor) * 100)))}</span>}
            </li>
          ))}
          {liberacoes.map((l) => (
            <li key={l.id} className={cn('flex items-center justify-between gap-3 px-3 py-2', l.status === 'CANCELADA' && 'text-texto-suave line-through')}>
              <span>
                <span className="font-semibold">Liberação manual · {ROTULO_TEMPO[l.plano]}</span>
                <span className="text-texto-suave">
                  {' '}
                  · {formatarDataHoraBR(l.criada_em)}
                  {l.observacao ? ` · ${l.observacao}` : ''}
                </span>
              </span>
              <span className="valor">{formatarBRL(centavos(l.valor))}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DetalheUsuario({ u, agora, aoFechar }: { u: UsuarioPlataforma; agora: number; aoFechar: () => void }) {
  const avisos = useAvisos();
  const whatsapp = linkWhatsappUsuario(u);
  return (
    <Modal aberto aoFechar={aoFechar} titulo={u.nome || u.email} descricao={u.nome ? u.email : undefined} largura="lg">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <SituacaoEtiqueta u={u} />
          {u.admin && <Etiqueta tom="marca">Administrador</Etiqueta>}
          {naoComecou(u) && <Etiqueta tom="alerta">Não lançou nenhum cliente</Etiqueta>}
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-texto-suave">Cadastro</dt>
            <dd className="font-semibold">{dia(u.criado_em)}</dd>
          </div>
          <div>
            <dt className="text-xs text-texto-suave">Último acesso</dt>
            <dd className="font-semibold">{haQuanto(ultimoAcesso(u), agora)}</dd>
          </div>
          <div>
            <dt className="text-xs text-texto-suave">Clientes</dt>
            <dd className="font-semibold">{u.clientes}</dd>
          </div>
          <div>
            <dt className="text-xs text-texto-suave">Contratos</dt>
            <dd className="font-semibold">
              {u.contratos} <span className="font-normal text-texto-suave">({u.contratos_ativos} ativos)</span>
            </dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-2">
          {whatsapp ? (
            <a
              href={whatsapp}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-sucesso/40 bg-sucesso-suave px-3 py-2 text-sm font-bold text-sucesso"
            >
              <MessageCircle className="size-4" aria-hidden /> Chamar no WhatsApp
            </a>
          ) : (
            <p className="text-xs text-texto-suave">Sem WhatsApp cadastrado (ele preenche em Configurações › Empresa).</p>
          )}
          <Botao
            variante="secundario"
            tamanho="sm"
            icone={<Copy className="size-4" />}
            onClick={() => {
              void navigator.clipboard.writeText(u.email).then(
                () => avisos.sucesso('E-mail copiado.'),
                () => avisos.erro('Não consegui copiar.'),
              );
            }}
          >
            Copiar e-mail
          </Botao>
        </div>
        <DarAcesso u={u} />
        <Bloqueio u={u} />
        <Historico id={u.id} />
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Funil: onde as pessoas desistem

function Funil({ dados, parados, aoVerParados }: { dados: UsuarioPlataforma[]; parados: number; aoVerParados: () => void }) {
  const etapas = funilDeUsuarios(dados);
  return (
    <Cartao className="flex flex-col gap-4">
      <div>
        <h2 className="font-bold">Funil da plataforma</h2>
        <p className="text-xs text-texto-suave">De cada 100 cadastros, quantos chegam em cada etapa. Onde a barra cai mais é onde as pessoas desistem.</p>
      </div>
      <ol className="flex flex-col gap-3" aria-label="Funil da plataforma">
        {etapas.map((e, i) => {
          const anterior = etapas[i - 1];
          const perdeu = anterior ? anterior.total - e.total : 0;
          return (
            <li key={e.chave} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold">{e.rotulo}</span>
                <span>
                  <span className="valor font-bold">{e.total}</span>
                  <span className="text-texto-suave"> · {e.pct}%</span>
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
                <div className="h-full rounded-full bg-marca" style={{ width: `${e.pct}%` }} />
              </div>
              {perdeu > 0 && <p className="text-xs text-texto-suave">{plural(perdeu, 'conta parou', 'contas pararam')} antes desta etapa</p>}
            </li>
          );
        })}
      </ol>
      {parados > 0 && (
        <div className="flex flex-col gap-2 rounded-2xl border border-alerta/40 bg-alerta-suave p-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">
            <span className="font-bold">{parados === 1 ? '1 conta se cadastrou e não lançou nenhum cliente.' : `${parados} contas se cadastraram e não lançaram nenhum cliente.`}</span>{' '}
            <span className="text-texto-suave">É o lead mais fácil de recuperar: chame no WhatsApp e ajude a lançar os primeiros.</span>
          </p>
          <Botao variante="secundario" tamanho="sm" icone={<Filter className="size-4" />} onClick={aoVerParados}>
            Ver quem não começou
          </Botao>
        </div>
      )}
    </Cartao>
  );
}

// ---------------------------------------------------------------------------
// Página

function ListaUsuarios() {
  const lista = useUsuarios();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('TODOS');
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const [agora] = useState(() => Date.now());

  const dados = useMemo(() => lista.data ?? [], [lista.data]);
  const contagem = useMemo(() => {
    const c: Record<Filtro, number> = { TODOS: dados.length, PAGANDO: 0, TESTE: 0, VENCIDO: 0, BLOQUEADO: 0, NAO_COMECOU: 0 };
    for (const u of dados) {
      c[grupoDoUsuario(u)] += 1;
      if (naoComecou(u)) c.NAO_COMECOU += 1;
    }
    return c;
  }, [dados]);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return dados.filter(
      (u) =>
        passaNoFiltro(u, filtro) &&
        (!termo || u.email.toLowerCase().includes(termo) || (u.nome ?? '').toLowerCase().includes(termo)),
    );
  }, [dados, busca, filtro]);

  if (lista.isPending) return <EsqueletoLista />;
  if (lista.isError) return <EstadoErro mensagem={mensagemDeErro(lista.error)} aoTentarDeNovo={() => lista.refetch()} />;

  const seteDias = agora - 7 * 86_400_000;
  const novos = dados.filter((u) => Date.parse(u.criado_em) >= seteDias).length;
  const aberto = dados.find((u) => u.id === abertoId) ?? null;

  const colunas: Coluna<UsuarioPlataforma>[] = [
    {
      chave: 'usuario',
      titulo: 'Usuário',
      principal: true,
      render: (u) => (
        <div className="min-w-0">
          <p className="truncate font-semibold">{u.nome || u.email}</p>
          {u.nome && <p className="truncate text-xs text-texto-suave">{u.email}</p>}
        </div>
      ),
    },
    { chave: 'situacao', titulo: 'Situação', render: (u) => <SituacaoEtiqueta u={u} /> },
    {
      chave: 'uso',
      titulo: 'Uso',
      render: (u) => (
        naoComecou(u) ? (
          <Etiqueta tom="alerta">Não começou</Etiqueta>
        ) : (
          <span className="text-sm">
            {plural(u.clientes, 'cliente', 'clientes')} · {plural(u.contratos, 'contrato', 'contratos')}
          </span>
        )
      ),
    },
    { chave: 'cadastro', titulo: 'Cadastro', ocultarNoCelular: true, render: (u) => dia(u.criado_em) },
    { chave: 'acesso', titulo: 'Último acesso', render: (u) => haQuanto(ultimoAcesso(u), agora) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Indicador rotulo="Contas" icone={<Users className="size-4" aria-hidden />} valor={String(dados.length)} detalhe={`${novos} nos últimos 7 dias`} />
        <Indicador rotulo="Pagando" cor="esmeralda" icone={<BadgeCheck className="size-4" aria-hidden />} valor={String(contagem.PAGANDO)} />
        <Indicador rotulo="Em teste" cor="ciano" icone={<Hourglass className="size-4" aria-hidden />} valor={String(contagem.TESTE)} />
        <Indicador rotulo="Vencidos / bloqueados" cor="rosa" icone={<UserX className="size-4" aria-hidden />} valor={String(contagem.VENCIDO + contagem.BLOQUEADO)} />
        <Indicador
          rotulo="Receita por mês"
          cor="ambar"
          icone={<Wallet className="size-4" aria-hidden />}
          valor={formatarBRL(centavos(receitaMensal(dados)))}
          detalhe="Estimada: Mensal + Anual ÷ 12"
        />
      </div>

      <Funil dados={dados} parados={contagem.NAO_COMECOU} aoVerParados={() => setFiltro('NAO_COMECOU')} />

      <Cartao className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por situação">
            {FILTROS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filtro === f}
                onClick={() => setFiltro(f)}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-xs font-bold transition-colors',
                  filtro === f ? 'border-marca bg-marca text-sobre-marca' : 'border-borda bg-superficie-2 text-texto-suave hover:border-marca/40',
                )}
              >
                {ROTULO_FILTRO[f]} ({contagem[f]})
              </button>
            ))}
          </div>
          <label className="relative lg:w-72">
            <span className="sr-only">Buscar usuário</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-texto-suave" aria-hidden />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por e-mail ou nome"
              className="h-10 w-full rounded-xl border border-borda bg-superficie pl-9 pr-3 text-sm outline-none focus:border-marca"
            />
          </label>
        </div>
        {filtrados.length === 0 ? (
          <EstadoVazio titulo="Ninguém encontrado" descricao={busca ? 'Confira o e-mail ou nome digitado.' : 'Nenhuma conta nessa situação.'} />
        ) : (
          <Tabela rotulo="Usuários" colunas={colunas} linhas={filtrados} chaveLinha={(u) => u.id} aoClicarLinha={(u) => setAbertoId(u.id)} />
        )}
      </Cartao>

      {aberto && <DetalheUsuario u={aberto} agora={agora} aoFechar={() => setAbertoId(null)} />}
    </div>
  );
}

export function PaginaUsuarios() {
  const admin = useEhAdmin();
  if (admin.isPending) return <EsqueletoLista />;
  if (!admin.data) {
    return <EstadoVazio titulo="Área do administrador" descricao="Só o dono do sistema vê os usuários da plataforma." />;
  }
  return (
    <>
      <CabecalhoPagina titulo="Usuários" descricao="Todas as contas da plataforma. Clique em uma para ver detalhes, liberar acesso ou bloquear." />
      <ListaUsuarios />
    </>
  );
}
