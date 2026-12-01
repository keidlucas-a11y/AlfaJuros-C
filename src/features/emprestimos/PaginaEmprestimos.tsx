import { useDeferredValue, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Handshake, Plus, Search, TrendingUp, Wallet } from 'lucide-react';
import { CabecalhoPagina, EsqueletoLista, EstadoErro, EstadoVazio, Etiqueta, Indicador, Valor, ValorAnimado } from '@/components/ui/Exibicao';
import { cn } from '@/lib/cn';
import { formatarDataBR, hoje, paraDataISO } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { gravarPreferencia, lerPreferencia } from '@/lib/preferencias';
import { normalizarBusca } from '@/lib/texto';
import { useResumosEmprestimos } from './api';
import { nomeContrato, situacaoContrato, type ResumoEmprestimo } from './rotulos';

export type FiltroEmprestimos = 'ATIVOS' | 'ATRASADOS' | 'EM_ANALISE' | 'ENCERRADOS' | 'TODOS';

const FILTROS: { valor: FiltroEmprestimos; rotulo: string }[] = [
  { valor: 'ATIVOS', rotulo: 'Ativos' },
  { valor: 'ATRASADOS', rotulo: 'Atrasados' },
  { valor: 'EM_ANALISE', rotulo: 'Em análise' },
  { valor: 'ENCERRADOS', rotulo: 'Encerrados' },
  { valor: 'TODOS', rotulo: 'Todos' },
];

export function filtrarEmprestimos(lista: ResumoEmprestimo[], filtro: FiltroEmprestimos, busca: string): ResumoEmprestimo[] {
  const termo = normalizarBusca(busca);
  const numero = /^\d+$/.test(termo) ? Number(termo) : null;
  const resultado = lista.filter((e) => {
    const passaFiltro =
      filtro === 'TODOS' ||
      (filtro === 'ATIVOS' && e.status === 'ATIVO') ||
      (filtro === 'ATRASADOS' && e.status === 'ATIVO' && e.parcelas_atrasadas > 0) ||
      (filtro === 'EM_ANALISE' && e.status === 'EM_ANALISE') ||
      (filtro === 'ENCERRADOS' && ['QUITADO', 'RENEGOCIADO', 'PERDA', 'REJEITADO'].includes(e.status));
    if (!passaFiltro) return false;
    if (!termo) return true;
    return normalizarBusca(e.cliente_nome).includes(termo) || (numero !== null && e.numero === numero);
  });
  // Atrasados: os mais atrasados primeiro. Ativos: próximo vencimento primeiro.
  if (filtro === 'ATRASADOS') return [...resultado].sort((a, b) => b.dias_atraso - a.dias_atraso);
  if (filtro === 'ATIVOS') {
    return [...resultado].sort((a, b) => (a.proximo_vencimento ?? '9999').localeCompare(b.proximo_vencimento ?? '9999') || b.numero - a.numero);
  }
  return resultado;
}

function CartaoEmprestimo({ e, hoje: dataHoje }: { e: ResumoEmprestimo; hoje: string }) {
  const s = situacaoContrato(e, dataHoje);
  const ativo = e.status === 'ATIVO';
  const atrasado = ativo && e.parcelas_atrasadas > 0;
  const progresso = e.quantidade_parcelas > 0 ? (e.parcelas_pagas / e.quantidade_parcelas) * 100 : 0;
  const recebidoPct = e.valor_total > 0 ? Math.min(100, (e.total_recebido / e.valor_total) * 100) : 0;
  return (
    <li>
      <Link
        to={`/emprestimos/${e.id}`}
        className={cn(
          'vidro cartao-neon flex h-full flex-col gap-3 rounded-2xl border bg-superficie p-4 shadow-cartao',
          atrasado ? 'border-perigo/35' : 'border-borda',
          !ativo && e.status !== 'EM_ANALISE' && 'opacity-75',
        )}
      >
        <div className="flex items-start gap-3">
          <span
            className={cn(
              'flex size-11 shrink-0 flex-col items-center justify-center rounded-xl border text-[10px] font-bold leading-tight',
              atrasado ? 'border-perigo/40 bg-perigo/10 text-perigo' : ativo ? 'border-marca/30 bg-marca/10 text-marca' : 'border-borda bg-superficie-2 text-texto-suave',
            )}
            aria-hidden
          >
            {e.tipo === 'ACORDO' ? <Handshake className="size-4" /> : 'nº'}
            <span className="text-sm font-black">{e.numero}</span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold">{e.cliente_nome}</p>
            <p className="text-xs text-texto-suave">
              {nomeContrato(e)} · {formatarDataBR(paraDataISO(e.data_emprestimo)!)}
            </p>
            <div className="mt-1.5">
              <Etiqueta tom={s.tom}>{s.rotulo}</Etiqueta>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-texto-suave">{ativo ? 'Devido hoje' : 'Total'}</p>
            <p className={cn('valor text-lg font-black', atrasado && 'text-perigo')}>
              <Valor centavos={centavos(ativo ? e.total_devido : e.valor_total)} />
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-2 rounded-xl border border-borda bg-superficie-2 px-3 py-2 text-xs">
          <div>
            <dt className="text-texto-suave">Emprestado</dt>
            <dd className="valor font-semibold">
              <Valor centavos={centavos(e.valor_principal)} />
            </dd>
          </div>
          <div>
            <dt className="text-texto-suave">Recebido</dt>
            <dd className="valor font-semibold text-marca">
              <Valor centavos={centavos(e.total_recebido)} />
            </dd>
          </div>
          <div>
            <dt className="text-texto-suave">Próx. vencimento</dt>
            <dd className="valor font-semibold">{e.proximo_vencimento && ativo ? formatarDataBR(paraDataISO(e.proximo_vencimento)!) : '—'}</dd>
          </div>
        </dl>
        <div>
          <div className="mb-1 flex justify-between text-xs text-texto-suave">
            <span>
              {e.parcelas_pagas} de {e.quantidade_parcelas} parcelas pagas
            </span>
            <span className="valor">{Math.round(recebidoPct)}% recebido</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
            <div className={cn('h-full rounded-full', atrasado ? 'bg-perigo' : 'bg-marca')} style={{ width: `${Math.max(progresso, recebidoPct)}%` }} />
          </div>
        </div>
      </Link>
    </li>
  );
}

export function PaginaEmprestimos() {
  const consulta = useResumosEmprestimos();
  const [busca, setBusca] = useState('');
  const buscaAdiada = useDeferredValue(busca);
  const [filtro, setFiltroEstado] = useState<FiltroEmprestimos>(() => lerPreferencia<FiltroEmprestimos>('emprestimos.filtro', 'ATIVOS'));
  const setFiltro = (f: FiltroEmprestimos) => {
    setFiltroEstado(f);
    gravarPreferencia('emprestimos.filtro', f);
  };
  const dataHoje = hoje();

  const lista = useMemo(() => filtrarEmprestimos(consulta.data ?? [], filtro, buscaAdiada), [consulta.data, filtro, buscaAdiada]);
  const totais = useMemo(() => {
    const ativos = (consulta.data ?? []).filter((e) => e.status === 'ATIVO');
    const atrasados = ativos.filter((e) => e.parcelas_atrasadas > 0);
    return {
      ativos: ativos.length,
      aReceber: ativos.reduce((s, e) => s + e.total_devido, 0),
      capital: ativos.reduce((s, e) => s + e.saldo_principal, 0),
      atrasados: atrasados.length,
      emAtraso: atrasados.reduce((s, e) => s + e.total_devido, 0),
      contagem: Object.fromEntries(FILTROS.map((f) => [f.valor, filtrarEmprestimos(consulta.data ?? [], f.valor, '').length])) as Record<FiltroEmprestimos, number>,
    };
  }, [consulta.data]);

  return (
    <>
      <CabecalhoPagina
        titulo="Empréstimos"
        acoes={
          <Link
            to="/emprestimos/novo"
            className="reflexo inline-flex h-10 items-center gap-2 rounded-xl bg-marca px-4 text-sm font-semibold text-sobre-marca shadow-[0_0_20px_-6px_rgb(var(--neon)/0.6)] hover:bg-marca-forte"
          >
            <Plus className="size-4" aria-hidden /> Novo empréstimo
          </Link>
        }
      />

      {consulta.data && consulta.data.length > 0 && (
        <div className="cascata mb-5 grid gap-3 sm:grid-cols-3">
          <Indicador
            rotulo="A receber (contratos ativos)"
            cor="ciano"
            icone={<TrendingUp />}
            valor={<><ValorAnimado centavos={centavos(totais.aReceber)} /></>}
            detalhe={<>{totais.ativos} contratos</>}
          />
          <Indicador
            rotulo="Capital na rua"
            cor="azul"
            icone={<Wallet />}
            valor={<><ValorAnimado centavos={centavos(totais.capital)} /></>}
            detalhe={<>Principal ainda não devolvido</>}
          />
          <Indicador
            rotulo="Em atraso"
            cor="rosa"
            icone={<AlertTriangle />}
            destaque={totais.atrasados > 0 ? 'perigo' : undefined}
            valor={<><ValorAnimado centavos={centavos(totais.emAtraso)} /></>}
            detalhe={<>{totais.atrasados === 1 ? '1 contrato' : `${totais.atrasados} contratos`} com multa e juros de hoje</>}
          />
        </div>
      )}

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-texto-suave" aria-hidden />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por cliente ou nº do contrato"
            aria-label="Buscar empréstimos"
            className="h-10 w-full rounded-xl border border-borda bg-superficie pl-9 pr-3 text-sm focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/25"
          />
        </div>
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-superficie-2 p-1" role="group" aria-label="Filtrar empréstimos">
          {FILTROS.map((f) => (
            <button
              key={f.valor}
              type="button"
              aria-pressed={filtro === f.valor}
              onClick={() => setFiltro(f.valor)}
              className={cn(
                'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                filtro === f.valor ? 'bg-marca text-sobre-marca shadow-[0_0_16px_-6px_rgb(var(--neon)/0.8)]' : 'text-texto-suave hover:text-texto',
              )}
            >
              {f.rotulo} <span className="opacity-70">({totais.contagem[f.valor] ?? 0})</span>
            </button>
          ))}
        </div>
      </div>

      {consulta.isPending ? (
        <EsqueletoLista />
      ) : consulta.isError ? (
        <EstadoErro mensagem={mensagemDeErro(consulta.error)} aoTentarDeNovo={() => consulta.refetch()} />
      ) : consulta.data.length === 0 ? (
        <EstadoVazio
          titulo="Nenhum empréstimo ainda"
          descricao="Crie o primeiro contrato: a simulação mostra as parcelas antes de confirmar."
          acao={
            <Link to="/emprestimos/novo" className="text-sm font-semibold text-marca hover:underline">
              Novo empréstimo
            </Link>
          }
        />
      ) : lista.length === 0 ? (
        <EstadoVazio titulo="Nenhum contrato neste filtro" descricao="Confira a busca ou escolha outro filtro." />
      ) : (
        <ul className="cascata grid gap-3 lg:grid-cols-2" aria-label="Empréstimos">
          {lista.map((e) => (
            <CartaoEmprestimo key={e.id} e={e} hoje={dataHoje} />
          ))}
        </ul>
      )}
    </>
  );
}
