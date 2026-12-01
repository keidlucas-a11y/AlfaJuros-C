import { useDeferredValue, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Plus, Search, TrendingUp, Wallet } from 'lucide-react';
import { CabecalhoPagina, EsqueletoLista, EstadoErro, EstadoVazio, Etiqueta, Indicador, Valor, ValorAnimado } from '@/components/ui/Exibicao';
import { Tabela, type Coluna } from '@/components/ui/Tabela';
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

export function PaginaEmprestimos() {
  const navegar = useNavigate();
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

  const colunas: Coluna<ResumoEmprestimo>[] = [
    {
      chave: 'cliente',
      titulo: 'Contrato',
      principal: true,
      render: (e) => (
        <div className="min-w-0">
          <p className="truncate font-semibold">{e.cliente_nome}</p>
          <p className="text-xs font-normal text-texto-suave">
            {nomeContrato(e)} · {formatarDataBR(paraDataISO(e.data_emprestimo)!)}
          </p>
        </div>
      ),
    },
    { chave: 'valor', titulo: 'Emprestado', alinhamento: 'direita', ocultarNoCelular: true, render: (e) => <Valor centavos={centavos(e.valor_principal)} /> },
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
      chave: 'vencimento',
      titulo: 'Próx. vencimento',
      render: (e) => (e.proximo_vencimento && e.status === 'ATIVO' ? formatarDataBR(paraDataISO(e.proximo_vencimento)!) : <span className="text-texto-suave">—</span>),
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
        titulo="Empréstimos"
        acoes={
          <Link
            to="/emprestimos/novo"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-marca px-4 text-sm font-semibold text-sobre-marca shadow-sm hover:bg-marca-forte"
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
        <Tabela rotulo="Empréstimos" colunas={colunas} linhas={lista} chaveLinha={(e) => e.id} aoClicarLinha={(e) => navegar(`/emprestimos/${e.id}`)} />
      )}
    </>
  );
}
