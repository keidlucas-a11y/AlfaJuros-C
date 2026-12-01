import { useDeferredValue, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, HandCoins, Handshake, Plus, Search } from 'lucide-react';
import { CabecalhoPagina, EsqueletoLista, EstadoErro, EstadoVazio, Etiqueta, Indicador, Valor, ValorAnimado } from '@/components/ui/Exibicao';
import { Tabela, type Coluna } from '@/components/ui/Tabela';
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

const botaoNovo = 'inline-flex h-10 items-center gap-2 rounded-xl bg-marca px-4 text-sm font-semibold text-sobre-marca shadow-sm hover:bg-marca-forte';

export function PaginaAcordos() {
  const navegar = useNavigate();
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
      contagem: Object.fromEntries(FILTROS.map((f) => [f.valor, filtrarEmprestimos(acordos, f.valor, '').length])) as Record<FiltroEmprestimos, number>,
    };
  }, [acordos]);

  const colunas: Coluna<ResumoEmprestimo>[] = [
    {
      chave: 'cliente',
      titulo: 'Acordo',
      principal: true,
      render: (e) => (
        <div className="min-w-0">
          <p className="truncate font-semibold">{e.cliente_nome}</p>
          <p className="text-xs font-normal text-texto-suave">
            Acordo nº {e.numero} · {formatarDataBR(paraDataISO(e.data_emprestimo)!)}
          </p>
        </div>
      ),
    },
    {
      chave: 'valor',
      titulo: 'Valor do acordo',
      alinhamento: 'direita',
      ocultarNoCelular: true,
      render: (e) => (
        <div>
          <Valor centavos={centavos(e.valor_total + e.entrada)} />
          {e.entrada > 0 && (
            <p className="text-xs text-texto-suave">
              entrada <Valor centavos={centavos(e.entrada)} />
            </p>
          )}
        </div>
      ),
    },
    {
      chave: 'parcelas',
      titulo: 'Parcelas',
      alinhamento: 'centro',
      ocultarNoCelular: true,
      render: (e) => (
        <span className="valor">
          {e.parcelas_pagas}/{e.quantidade_parcelas}
        </span>
      ),
    },
    {
      chave: 'devido',
      titulo: 'Devido hoje',
      alinhamento: 'direita',
      render: (e) => (e.status === 'ATIVO' ? <Valor centavos={centavos(e.total_devido)} forte /> : <span className="text-texto-suave">—</span>),
    },
    {
      chave: 'situacao',
      titulo: 'Situação',
      render: (e) => {
        const s = situacaoContrato(e, dataHoje);
        return <Etiqueta tom={s.tom}>{s.rotulo}</Etiqueta>;
      },
    },
  ];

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
        <div className="cascata mb-5 grid gap-3 sm:grid-cols-3">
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
                filtro === f.valor ? 'bg-superficie text-texto shadow-sm' : 'text-texto-suave hover:text-texto',
              )}
            >
              {f.rotulo} <span className="text-texto-suave">({totais.contagem[f.valor] ?? 0})</span>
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
        <Tabela rotulo="Acordos" colunas={colunas} linhas={lista} chaveLinha={(e) => e.id} aoClicarLinha={(e) => navegar(`/emprestimos/${e.id}`)} />
      )}
    </>
  );
}
