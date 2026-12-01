import { useDeferredValue, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, HandCoins, Handshake, Plus, Search, Target } from 'lucide-react';
import { CabecalhoPagina, EsqueletoLista, EstadoErro, EstadoVazio, Etiqueta, Indicador, Valor, ValorAnimado } from '@/components/ui/Exibicao';
import { cn } from '@/lib/cn';
import { formatarDataBR, hoje, paraDataISO } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { useResumosEmprestimos } from '@/features/emprestimos/api';
import { filtrarEmprestimos, type FiltroEmprestimos } from '@/features/emprestimos/PaginaEmprestimos';
import { situacaoContrato, type ResumoEmprestimo } from '@/features/emprestimos/rotulos';

const FILTROS: { valor: FiltroEmprestimos; rotulo: string }[] = [
  { valor: 'ATIVOS', rotulo: 'Ativos' },
  { valor: 'ATRASADOS', rotulo: 'Atrasados' },
  { valor: 'ENCERRADOS', rotulo: 'Encerrados' },
  { valor: 'TODOS', rotulo: 'Todos' },
];

const botaoNovo = 'reflexo inline-flex h-10 items-center gap-2 rounded-xl bg-marca px-4 text-sm font-semibold text-sobre-marca shadow-[0_0_20px_-6px_rgb(var(--neon)/0.6)] hover:bg-marca-forte';

function CartaoAcordo({ e, hoje: dataHoje }: { e: ResumoEmprestimo; hoje: string }) {
  const s = situacaoContrato(e, dataHoje);
  const total = e.valor_total + e.entrada;
  const pago = e.total_recebido + e.entrada;
  const pct = total > 0 ? Math.min(100, (pago / total) * 100) : 0;
  const ativo = e.status === 'ATIVO';
  const atrasado = ativo && e.parcelas_atrasadas > 0;
  return (
    <li>
      <Link
        to={`/emprestimos/${e.id}`}
        className={cn('vidro cartao-neon flex h-full flex-col gap-3 rounded-2xl border bg-superficie p-4 shadow-cartao', atrasado ? 'border-perigo/35' : 'border-borda')}
      >
        <div className="flex items-start gap-3">
          <span
            className={cn(
              'flex size-11 shrink-0 items-center justify-center rounded-xl border',
              atrasado ? 'border-perigo/40 bg-perigo/10 text-perigo' : 'border-amber-500/30 bg-amber-500/10 text-amber-500',
            )}
            aria-hidden
          >
            {e.status === 'QUITADO' ? <CheckCircle2 className="size-5" /> : <Handshake className="size-5" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold">{e.cliente_nome}</p>
            <p className="text-xs text-texto-suave">
              Acordo nº {e.numero} · {formatarDataBR(paraDataISO(e.data_emprestimo)!)}
            </p>
            <div className="mt-1.5">
              <Etiqueta tom={s.tom}>{e.status === 'QUITADO' ? 'Acordo quitado' : s.rotulo}</Etiqueta>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-texto-suave">Total acordado</p>
            <p className="valor text-lg font-black">
              <Valor centavos={centavos(total)} />
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-2 rounded-xl border border-borda bg-superficie-2 px-3 py-2 text-xs">
          <div>
            <dt className="text-texto-suave">Entrada</dt>
            <dd className="valor font-semibold">
              <Valor centavos={centavos(e.entrada)} />
            </dd>
          </div>
          <div>
            <dt className="text-texto-suave">Já pago</dt>
            <dd className="valor font-semibold text-marca">
              <Valor centavos={centavos(pago)} />
            </dd>
          </div>
          <div>
            <dt className="text-texto-suave">{ativo ? 'Devido hoje' : 'Restante'}</dt>
            <dd className={cn('valor font-semibold', atrasado && 'text-perigo')}>
              <Valor centavos={centavos(ativo ? e.total_devido : 0)} />
            </dd>
          </div>
        </dl>
        <div>
          <div className="mb-1 flex justify-between text-xs text-texto-suave">
            <span>
              {e.parcelas_pagas} de {e.quantidade_parcelas} parcelas pagas
            </span>
            <span className="valor font-bold text-texto">{Math.round(pct)}% cumprido</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
            <div className={cn('h-full rounded-full', atrasado ? 'bg-perigo' : 'bg-gradient-to-r from-amber-500 to-marca')} style={{ width: `${pct}%` }} />
          </div>
        </div>
      </Link>
    </li>
  );
}

export function PaginaAcordos() {
  const consulta = useResumosEmprestimos();
  const [busca, setBusca] = useState('');
  const buscaAdiada = useDeferredValue(busca);
  const [filtro, setFiltro] = useState<FiltroEmprestimos>('ATIVOS');
  const dataHoje = hoje();

  const acordos = useMemo(() => (consulta.data ?? []).filter((e) => e.tipo === 'ACORDO'), [consulta.data]);
  const lista = useMemo(() => filtrarEmprestimos(acordos, filtro, buscaAdiada), [acordos, filtro, buscaAdiada]);
  const totais = useMemo(() => {
    const ativos = acordos.filter((e) => e.status === 'ATIVO');
    const atrasados = ativos.filter((e) => e.parcelas_atrasadas > 0);
    return {
      ativos: ativos.length,
      aReceber: ativos.reduce((s, e) => s + e.total_devido, 0),
      recebido: acordos.reduce((s, e) => s + e.total_recebido + e.entrada, 0),
      atrasados: atrasados.length,
      emAtraso: atrasados.reduce((s, e) => s + e.total_devido, 0),
      acordado: acordos.filter((e) => e.status !== 'RENEGOCIADO').reduce((s, e) => s + e.valor_total + e.entrada, 0),
      contagem: Object.fromEntries(FILTROS.map((f) => [f.valor, filtrarEmprestimos(acordos, f.valor, '').length])) as Record<FiltroEmprestimos, number>,
    };
  }, [acordos]);

  return (
    <>
      <CabecalhoPagina
        titulo="Acordos"
        descricao="Renegociações que juntam contratos ativos de um cliente em parcelas novas."
        acoes={
          <Link to="/acordos/novo" className={botaoNovo}>
            <Plus className="size-4" aria-hidden /> Novo acordo
          </Link>
        }
      />

      {acordos.length > 0 && (
        <div className="cascata mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Indicador
            rotulo="A receber em acordos"
            cor="ambar"
            icone={<Handshake />}
            valor={<><ValorAnimado centavos={centavos(totais.aReceber)} /></>}
            detalhe={<>{totais.ativos === 1 ? '1 acordo ativo' : `${totais.ativos} acordos ativos`}</>}
          />
          <Indicador
            rotulo="Já recebido"
            cor="lima"
            icone={<HandCoins />}
            valor={<><ValorAnimado centavos={centavos(totais.recebido)} /></>}
            detalhe={<>Entradas + parcelas pagas</>}
          />
          <Indicador
            rotulo="Cumprimento"
            cor="violeta"
            icone={<Target />}
            valor={<span className="valor">{totais.acordado > 0 ? Math.round((totais.recebido / totais.acordado) * 100) : 0}%</span>}
            detalhe="Do total acordado já foi pago"
          />
          <Indicador
            rotulo="Acordos em atraso"
            cor="rosa"
            icone={<AlertTriangle />}
            destaque={totais.atrasados > 0 ? 'perigo' : undefined}
            valor={<><ValorAnimado centavos={centavos(totais.emAtraso)} /></>}
            detalhe={<>{totais.atrasados === 1 ? '1 acordo' : `${totais.atrasados} acordos`} com multa e juros de hoje</>}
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
            placeholder="Buscar por cliente ou nº do acordo"
            aria-label="Buscar acordos"
            className="h-10 w-full rounded-xl border border-borda bg-superficie pl-9 pr-3 text-sm focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/25"
          />
        </div>
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-superficie-2 p-1" role="group" aria-label="Filtrar acordos">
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
      ) : acordos.length === 0 ? (
        <EstadoVazio
          titulo="Nenhum acordo ainda"
          descricao="Quando um cliente não consegue pagar, junte os contratos dele num acordo com entrada e parcelas novas."
          acao={
            <Link to="/acordos/novo" className="text-sm font-semibold text-marca hover:underline">
              Fazer um acordo
            </Link>
          }
        />
      ) : lista.length === 0 ? (
        <EstadoVazio titulo="Nenhum acordo neste filtro" descricao="Confira a busca ou escolha outro filtro." />
      ) : (
        <ul className="cascata grid gap-3 lg:grid-cols-2" aria-label="Acordos">
          {lista.map((e) => (
            <CartaoAcordo key={e.id} e={e} hoje={dataHoje} />
          ))}
        </ul>
      )}
    </>
  );
}
