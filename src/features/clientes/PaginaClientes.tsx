import { useDeferredValue, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CalendarClock, Copy, HandCoins, MessageCircle, Plus, Search, SlidersHorizontal, UserCheck, Users, Wallet, X } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoSelecao } from '@/components/ui/Campo';
import { CabecalhoPagina, EsqueletoLista, EstadoErro, EstadoVazio, Etiqueta, Indicador, Valor, ValorAnimado } from '@/components/ui/Exibicao';
import { useAvisos } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { formatarDataBR, hoje } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { mascaraCPF, mascaraTelefone, somenteDigitos, telefoneParaWhatsApp } from '@/lib/formatacao';
import { gravarPreferencia, lerPreferencia } from '@/lib/preferencias';
import { iniciais, normalizarBusca } from '@/lib/texto';
import { useParcelasAbertas } from '@/features/cobrancas/api';
import { useResumosEmprestimos } from '@/features/emprestimos/api';
import { useListaClientes } from './api';
import { STATUS_CLIENTE, type Cliente } from './esquema';
import { FormularioCliente } from './FormularioCliente';
import {
  FAIXAS_DIVIDA,
  filtrarPorDivida,
  filtrarPorVencimento,
  ordenarClientes,
  resumoClientes,
  ROTULO_SITUACAO,
  situacaoDosClientes,
  type ClienteComSituacao,
  type FaixaDivida,
  type FiltroVencimento,
  type OrdemClientes,
  type SituacaoFinanceira,
} from './situacao';

type FiltroStatus = 'TODOS' | keyof typeof STATUS_CLIENTE;
type FiltroSituacao = 'TODAS' | SituacaoFinanceira;

export const TOM_STATUS = { ATIVO: 'sucesso', INATIVO: 'neutro', BLOQUEADO: 'perigo' } as const;
export const TOM_RISCO = { BAIXO: 'sucesso', MEDIO: 'alerta', ALTO: 'perigo' } as const;
const TOM_SITUACAO = { EM_ATRASO: 'perigo', EM_DIA: 'sucesso', QUITADO: 'marca', SEM_EMPRESTIMO: 'neutro' } as const;

/** Filtra por nome, CPF, telefone, WhatsApp, e-mail ou cidade (sem acento, sem máscara). */
export function filtrarClientes(clientes: Cliente[], busca: string, status: FiltroStatus): Cliente[] {
  const termo = normalizarBusca(busca);
  const digitos = somenteDigitos(busca);
  return clientes.filter((c) => {
    if (status !== 'TODOS' && c.status !== status) return false;
    if (!termo) return true;
    if (normalizarBusca(c.nome).includes(termo)) return true;
    if (c.email && c.email.includes(termo)) return true;
    if (c.cidade && normalizarBusca(c.cidade).includes(termo)) return true;
    if (digitos.length >= 3 && [c.cpf, c.telefone, c.whatsapp].some((d) => d?.includes(digitos))) return true;
    return false;
  });
}

const VENCIMENTOS: { valor: FiltroVencimento; rotulo: string }[] = [
  { valor: 'QUALQUER', rotulo: 'Qualquer data' },
  { valor: 'HOJE', rotulo: 'Vence hoje' },
  { valor: 'AMANHA', rotulo: 'Vence amanhã' },
  { valor: 'SETE', rotulo: 'Próximos 7 dias' },
  { valor: 'TRINTA', rotulo: 'Próximos 30 dias' },
];
const ORDENS: { valor: OrdemClientes; rotulo: string }[] = [
  { valor: 'NOME', rotulo: 'Nome (A–Z)' },
  { valor: 'DIVIDA', rotulo: 'Maior dívida' },
  { valor: 'ATRASO', rotulo: 'Mais atrasado' },
  { valor: 'VENCIMENTO', rotulo: 'Próximo vencimento' },
];

function textoVencimento(d: number | null) {
  if (d === null) return null;
  if (d < 0) return d === -1 ? 'venceu ontem' : `venceu há ${-d} dias`;
  if (d === 0) return 'vence hoje';
  if (d === 1) return 'vence amanhã';
  return `vence em ${d} dias`;
}

function CartaoCliente({ item }: { item: ClienteComSituacao }) {
  const avisos = useAvisos();
  const { cliente: c, situacao } = item;
  const telefone = c.whatsapp ?? c.telefone;
  const zap = telefone ? telefoneParaWhatsApp(telefone) : null;
  const atrasado = situacao === 'EM_ATRASO';

  const copiar = async () => {
    if (!telefone) return;
    try {
      await navigator.clipboard.writeText(mascaraTelefone(telefone));
      avisos.sucesso('Telefone copiado.');
    } catch {
      avisos.erro('Não foi possível copiar.');
    }
  };

  return (
    <li className={cn('vidro cartao-neon flex flex-col gap-3 rounded-2xl border bg-superficie p-4 shadow-cartao', atrasado ? 'border-perigo/35' : 'border-borda')}>
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'flex size-11 shrink-0 items-center justify-center rounded-xl border text-sm font-black',
            atrasado ? 'border-perigo/40 bg-perigo/10 text-perigo' : situacao === 'EM_DIA' ? 'border-marca/30 bg-marca/10 text-marca' : 'border-borda bg-superficie-2 text-texto-suave',
          )}
          aria-hidden
        >
          {iniciais(c.nome)}
        </span>
        <div className="min-w-0 flex-1">
          <Link to={`/clientes/${c.id}`} className="block truncate font-bold hover:underline">
            {c.nome}
          </Link>
          <p className="valor truncate text-xs text-texto-suave">
            {[c.cpf && mascaraCPF(c.cpf), telefone && mascaraTelefone(telefone)].filter(Boolean).join(' · ') || 'Sem CPF e telefone'}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Etiqueta tom={TOM_SITUACAO[situacao]}>{atrasado && item.maiorAtraso > 0 ? `${item.maiorAtraso} dias de atraso` : ROTULO_SITUACAO[situacao]}</Etiqueta>
            {c.status !== 'ATIVO' && <Etiqueta tom={TOM_STATUS[c.status as keyof typeof TOM_STATUS]}>{STATUS_CLIENTE[c.status as keyof typeof STATUS_CLIENTE]}</Etiqueta>}
          </div>
        </div>
        {item.emAberto > 0 && (
          <div className="text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-texto-suave">Em aberto</p>
            <p className={cn('valor text-base font-black sm:text-lg', atrasado && 'text-perigo')}>
              <Valor centavos={centavos(item.emAberto)} />
            </p>
            {item.emAtraso > 0 && (
              <p className="valor text-xs text-perigo">
                <Valor centavos={centavos(item.emAtraso)} /> atrasado
              </p>
            )}
          </div>
        )}
      </div>

      {(item.contratosAtivos > 0 || item.proximoVencimento) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-borda bg-superficie-2 px-3 py-2 text-xs text-texto-suave">
          <span>{item.contratosAtivos === 1 ? '1 contrato ativo' : `${item.contratosAtivos} contratos ativos`}</span>
          {item.proximoVencimento && (
            <span className={cn('flex items-center gap-1', item.diasParaVencer !== null && item.diasParaVencer <= 0 && 'font-semibold text-texto')}>
              <CalendarClock className="size-3.5" aria-hidden />
              Próx. parcela {formatarDataBR(item.proximoVencimento)} · {textoVencimento(item.diasParaVencer)}
            </span>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {zap && (
          <a
            href={`https://wa.me/${zap}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-borda bg-superficie-2 px-3 text-sm font-medium hover:border-marca/50 hover:text-marca"
          >
            <MessageCircle className="size-4" aria-hidden /> WhatsApp
          </a>
        )}
        {telefone && (
          <Botao tamanho="sm" variante="secundario" icone={<Copy className="size-4" />} onClick={copiar} aria-label={`Copiar telefone de ${c.nome}`}>
            Copiar
          </Botao>
        )}
        {atrasado && (
          <Link
            to="/cobrancas"
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-perigo/40 bg-perigo/10 px-3 text-sm font-medium text-perigo hover:bg-perigo/15"
          >
            <HandCoins className="size-4" aria-hidden /> Cobrar
          </Link>
        )}
        {c.status !== 'BLOQUEADO' && (
          <Link
            to={`/emprestimos/novo?cliente=${c.id}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-marca/40 bg-marca/10 px-3 text-sm font-semibold text-marca hover:bg-marca/15"
          >
            <Plus className="size-4" aria-hidden /> Empréstimo
          </Link>
        )}
      </div>
    </li>
  );
}

/** Estado que o sistema lembra entre visitas (filtros e ordem). */
function usePreferencia<T>(chave: string, padrao: T) {
  const [valor, setValor] = useState<T>(() => lerPreferencia<T>(`clientes.${chave}`, padrao));
  const mudar = (novo: T) => {
    setValor(novo);
    gravarPreferencia(`clientes.${chave}`, novo);
  };
  return [valor, mudar] as const;
}

export function PaginaClientes() {
  const navegar = useNavigate();
  const lista = useListaClientes();
  const contratos = useResumosEmprestimos();
  const parcelas = useParcelasAbertas();
  const dataHoje = hoje();
  const [busca, setBusca] = useState('');
  const buscaAdiada = useDeferredValue(busca);
  const [status, setStatus] = usePreferencia<FiltroStatus>('status', 'TODOS');
  const [situacao, setSituacao] = usePreferencia<FiltroSituacao>('situacao', 'TODAS');
  const [vencimento, setVencimento] = usePreferencia<FiltroVencimento>('vencimento', 'QUALQUER');
  const [divida, setDivida] = usePreferencia<FaixaDivida>('divida', 'TODAS');
  const [ordem, setOrdem] = usePreferencia<OrdemClientes>('ordem', 'NOME');
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);

  // ?novo=1 (atalho do Painel) já abre o cadastro.
  const [parametros, setParametros] = useSearchParams();
  const [novoAberto, setNovoAbertoEstado] = useState(() => parametros.get('novo') === '1');
  const setNovoAberto = (v: boolean) => {
    setNovoAbertoEstado(v);
    if (!v && parametros.has('novo')) setParametros({}, { replace: true });
  };

  const comSituacao = useMemo(
    () => situacaoDosClientes(lista.data ?? [], contratos.data ?? [], parcelas.data ?? [], dataHoje),
    [lista.data, contratos.data, parcelas.data, dataHoje],
  );
  const resumo = useMemo(() => resumoClientes(comSituacao), [comSituacao]);
  const filtrados = useMemo(() => {
    const ids = new Set(filtrarClientes(lista.data ?? [], buscaAdiada, status).map((c) => c.id));
    let itens = comSituacao.filter((i) => ids.has(i.cliente.id));
    if (situacao !== 'TODAS') itens = itens.filter((i) => i.situacao === situacao);
    itens = filtrarPorDivida(filtrarPorVencimento(itens, vencimento), divida);
    return ordenarClientes(itens, ordem);
  }, [lista.data, comSituacao, buscaAdiada, status, situacao, vencimento, divida, ordem]);

  const filtrosAtivos = [status !== 'TODOS', situacao !== 'TODAS', vencimento !== 'QUALQUER', divida !== 'TODAS'].filter(Boolean).length;
  const limparFiltros = () => {
    setStatus('TODOS');
    setSituacao('TODAS');
    setVencimento('QUALQUER');
    setDivida('TODAS');
    setBusca('');
  };

  const carregando = lista.isPending || contratos.isPending || parcelas.isPending;
  const erro = lista.error ?? contratos.error ?? parcelas.error;

  return (
    <>
      <CabecalhoPagina
        titulo="Clientes"
        descricao={lista.data ? `${resumo.total} ${resumo.total === 1 ? 'cliente cadastrado' : 'clientes cadastrados'}` : undefined}
        acoes={
          <Botao icone={<Plus className="size-4" />} onClick={() => setNovoAberto(true)}>
            Novo cliente
          </Botao>
        }
      />

      {carregando ? (
        <EsqueletoLista />
      ) : erro ? (
        <EstadoErro mensagem={mensagemDeErro(erro)} aoTentarDeNovo={() => void Promise.all([lista.refetch(), contratos.refetch(), parcelas.refetch()])} />
      ) : lista.data!.length === 0 ? (
        <EstadoVazio
          titulo="Nenhum cliente ainda"
          descricao="Cadastre seu primeiro cliente para começar a registrar empréstimos."
          acao={
            <Botao icone={<Plus className="size-4" />} onClick={() => setNovoAberto(true)}>
              Cadastrar cliente
            </Botao>
          }
        />
      ) : (
        <>
          <div className="cascata mb-5 grid grid-cols-2 gap-3 lg:grid-cols-6">
            <Indicador rotulo="Clientes" cor="violeta" icone={<Users />} valor={<span className="valor">{resumo.total}</span>} detalhe="Cadastrados" />
            <Indicador rotulo="Ativos" cor="lima" icone={<UserCheck />} valor={<span className="valor">{resumo.ativos}</span>} detalhe="Podem pegar empréstimo" />
            <button type="button" className="text-left" onClick={() => setSituacao(situacao === 'EM_ATRASO' ? 'TODAS' : 'EM_ATRASO')}>
              <Indicador
                rotulo="Em atraso"
                cor="rosa"
                icone={<AlertTriangle />}
                destaque={resumo.emAtraso > 0 ? 'perigo' : undefined}
                valor={<span className="valor">{resumo.emAtraso}</span>}
                detalhe="Toque para filtrar"
                className={cn(situacao === 'EM_ATRASO' && 'brilho-neon border-marca/50')}
              />
            </button>
            <button type="button" className="text-left" onClick={() => setVencimento(vencimento === 'HOJE' ? 'QUALQUER' : 'HOJE')}>
              <Indicador
                rotulo="Cobrança hoje"
                cor="ambar"
                icone={<CalendarClock />}
                valor={<span className="valor">{resumo.cobrancaHoje}</span>}
                detalhe="Toque para filtrar"
                className={cn(vencimento === 'HOJE' && 'brilho-neon border-marca/50')}
              />
            </button>
            <Indicador rotulo="Total em aberto" cor="ciano" icone={<Wallet />} valor={<ValorAnimado centavos={centavos(resumo.totalEmAberto)} />} detalhe="Contratos ativos" />
            <Indicador
              rotulo="Total em atraso"
              cor="rosa"
              icone={<HandCoins />}
              destaque={resumo.totalEmAtraso > 0 ? 'perigo' : undefined}
              valor={<ValorAnimado centavos={centavos(resumo.totalEmAtraso)} />}
              detalhe="Parcelas vencidas"
            />
          </div>

          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-texto-suave" aria-hidden />
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nome, CPF, telefone, e-mail ou cidade"
                aria-label="Buscar clientes"
                className="h-10 w-full rounded-xl border border-borda bg-superficie pl-9 pr-9 text-sm focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/25"
              />
              {busca && (
                <button
                  type="button"
                  onClick={() => setBusca('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-texto-suave hover:text-texto"
                  aria-label="Limpar busca"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <Botao
                variante="secundario"
                icone={<SlidersHorizontal className="size-4" />}
                onClick={() => setFiltrosAbertos(!filtrosAbertos)}
                aria-expanded={filtrosAbertos}
                className={cn(filtrosAtivos > 0 && 'border-marca/50 text-marca')}
              >
                Filtros{filtrosAtivos > 0 && ` (${filtrosAtivos})`}
              </Botao>
              <select
                aria-label="Ordenar clientes"
                value={ordem}
                onChange={(e) => setOrdem(e.target.value as OrdemClientes)}
                className="h-10 min-w-0 flex-1 rounded-xl border border-borda bg-superficie px-3 text-sm focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/25 sm:w-48 sm:flex-none"
              >
                {ORDENS.map((o) => (
                  <option key={o.valor} value={o.valor}>
                    Ordenar: {o.rotulo}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filtrosAbertos && (
            <div className="vidro surgir mb-4 grid gap-3 rounded-2xl border border-borda bg-superficie p-4 sm:grid-cols-2 lg:grid-cols-4">
              <CampoSelecao
                rotulo="Status cadastral"
                value={status}
                onChange={(e) => setStatus(e.target.value as FiltroStatus)}
                opcoes={[{ valor: 'TODOS', rotulo: 'Todos' }, ...Object.entries(STATUS_CLIENTE).map(([valor, rotulo]) => ({ valor, rotulo }))]}
              />
              <CampoSelecao
                rotulo="Situação financeira"
                value={situacao}
                onChange={(e) => setSituacao(e.target.value as FiltroSituacao)}
                opcoes={[{ valor: 'TODAS', rotulo: 'Todas' }, ...Object.entries(ROTULO_SITUACAO).map(([valor, rotulo]) => ({ valor, rotulo }))]}
              />
              <CampoSelecao rotulo="Vencimento da parcela" value={vencimento} onChange={(e) => setVencimento(e.target.value as FiltroVencimento)} opcoes={VENCIMENTOS} />
              <CampoSelecao
                rotulo="Faixa de dívida"
                value={divida}
                onChange={(e) => setDivida(e.target.value as FaixaDivida)}
                opcoes={FAIXAS_DIVIDA.map((f) => ({ valor: f.valor, rotulo: f.rotulo }))}
              />
              {filtrosAtivos > 0 && (
                <button type="button" onClick={limparFiltros} className="justify-self-start text-sm font-bold text-marca hover:underline sm:col-span-2 lg:col-span-4">
                  Limpar filtros
                </button>
              )}
            </div>
          )}

          <p className="mb-3 text-xs text-texto-suave">
            {filtrados.length === resumo.total ? `Mostrando todos os ${resumo.total}` : `Mostrando ${filtrados.length} de ${resumo.total}`}
          </p>

          {filtrados.length === 0 ? (
            <EstadoVazio
              titulo="Nenhum cliente encontrado"
              descricao="Confira a busca ou os filtros."
              acao={
                <button type="button" onClick={limparFiltros} className="text-sm font-bold text-marca hover:underline">
                  Limpar filtros
                </button>
              }
            />
          ) : (
            <ul className="cascata grid gap-3 lg:grid-cols-2" aria-label="Clientes">
              {filtrados.map((item) => (
                <CartaoCliente key={item.cliente.id} item={item} />
              ))}
            </ul>
          )}
        </>
      )}

      <FormularioCliente aberto={novoAberto} aoFechar={() => setNovoAberto(false)} aoSalvar={(c) => navegar(`/clientes/${c.id}`)} />
    </>
  );
}
