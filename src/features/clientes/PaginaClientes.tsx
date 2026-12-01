import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, X } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CabecalhoPagina, EsqueletoLista, EstadoErro, EstadoVazio, Etiqueta } from '@/components/ui/Exibicao';
import { Tabela, type Coluna } from '@/components/ui/Tabela';
import { cn } from '@/lib/cn';
import { mensagemDeErro } from '@/lib/erros';
import { mascaraCPF, mascaraTelefone, somenteDigitos } from '@/lib/formatacao';
import { gravarPreferencia, lerPreferencia } from '@/lib/preferencias';
import { normalizarBusca } from '@/lib/texto';
import { useListaClientes } from './api';
import { RISCO_CLIENTE, STATUS_CLIENTE, type Cliente } from './esquema';
import { FormularioCliente } from './FormularioCliente';

type FiltroStatus = 'TODOS' | keyof typeof STATUS_CLIENTE;

export const TOM_STATUS = { ATIVO: 'sucesso', INATIVO: 'neutro', BLOQUEADO: 'perigo' } as const;
export const TOM_RISCO = { BAIXO: 'sucesso', MEDIO: 'alerta', ALTO: 'perigo' } as const;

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

const colunas: Coluna<Cliente>[] = [
  {
    chave: 'nome',
    titulo: 'Cliente',
    principal: true,
    render: (c) => (
      <div className="min-w-0">
        <p className="truncate font-semibold">{c.nome}</p>
        {c.cpf && <p className="valor text-xs font-normal text-texto-suave">{mascaraCPF(c.cpf)}</p>}
      </div>
    ),
  },
  {
    chave: 'contato',
    titulo: 'Telefone',
    render: (c) => {
      const tel = c.whatsapp ?? c.telefone;
      return tel ? <span className="valor">{mascaraTelefone(tel)}</span> : <span className="text-texto-suave">—</span>;
    },
  },
  {
    chave: 'cidade',
    titulo: 'Cidade',
    ocultarNoCelular: true,
    render: (c) => (c.cidade ? `${c.cidade}${c.uf ? `/${c.uf}` : ''}` : <span className="text-texto-suave">—</span>),
  },
  {
    chave: 'risco',
    titulo: 'Risco',
    ocultarNoCelular: true,
    render: (c) => <Etiqueta tom={TOM_RISCO[c.risco as keyof typeof TOM_RISCO]}>{RISCO_CLIENTE[c.risco as keyof typeof RISCO_CLIENTE]}</Etiqueta>,
  },
  {
    chave: 'status',
    titulo: 'Status',
    render: (c) => <Etiqueta tom={TOM_STATUS[c.status as keyof typeof TOM_STATUS]}>{STATUS_CLIENTE[c.status as keyof typeof STATUS_CLIENTE]}</Etiqueta>,
  },
];

export function PaginaClientes() {
  const navegar = useNavigate();
  const lista = useListaClientes();
  const [busca, setBusca] = useState('');
  const buscaAdiada = useDeferredValue(busca);
  const [status, setStatusEstado] = useState<FiltroStatus>(() => lerPreferencia<FiltroStatus>('clientes.status', 'TODOS'));
  // ?novo=1 (atalho do Painel) já abre o cadastro.
  const [parametros, setParametros] = useSearchParams();
  const [novoAberto, setNovoAbertoEstado] = useState(() => parametros.get('novo') === '1');
  const setNovoAberto = (v: boolean) => {
    setNovoAbertoEstado(v);
    if (!v && parametros.has('novo')) setParametros({}, { replace: true });
  };

  const setStatus = (s: FiltroStatus) => {
    setStatusEstado(s);
    gravarPreferencia('clientes.status', s);
  };

  const filtrados = useMemo(() => filtrarClientes(lista.data ?? [], buscaAdiada, status), [lista.data, buscaAdiada, status]);
  const contagem = useMemo(() => {
    const c = { TODOS: 0, ATIVO: 0, INATIVO: 0, BLOQUEADO: 0 };
    for (const cl of lista.data ?? []) {
      c.TODOS++;
      c[cl.status as keyof typeof STATUS_CLIENTE]++;
    }
    return c;
  }, [lista.data]);

  return (
    <>
      <CabecalhoPagina
        titulo="Clientes"
        descricao={lista.data ? `${contagem.TODOS} ${contagem.TODOS === 1 ? 'cliente cadastrado' : 'clientes cadastrados'}` : undefined}
        acoes={
          <Botao icone={<Plus className="size-4" />} onClick={() => setNovoAberto(true)}>
            Novo cliente
          </Botao>
        }
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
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
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-superficie-2 p-1" role="group" aria-label="Filtrar por status">
          {(['TODOS', 'ATIVO', 'INATIVO', 'BLOQUEADO'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={cn(
                'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                status === s ? 'bg-superficie text-texto shadow-sm' : 'text-texto-suave hover:text-texto',
              )}
            >
              {s === 'TODOS' ? 'Todos' : STATUS_CLIENTE[s]} <span className="text-texto-suave">({contagem[s]})</span>
            </button>
          ))}
        </div>
      </div>

      {lista.isPending ? (
        <EsqueletoLista />
      ) : lista.isError ? (
        <EstadoErro mensagem={mensagemDeErro(lista.error)} aoTentarDeNovo={() => lista.refetch()} />
      ) : lista.data.length === 0 ? (
        <EstadoVazio
          titulo="Nenhum cliente ainda"
          descricao="Cadastre seu primeiro cliente para começar a registrar empréstimos."
          acao={
            <Botao icone={<Plus className="size-4" />} onClick={() => setNovoAberto(true)}>
              Cadastrar cliente
            </Botao>
          }
        />
      ) : filtrados.length === 0 ? (
        <EstadoVazio titulo="Nenhum cliente encontrado" descricao="Confira a busca ou o filtro de status." />
      ) : (
        <Tabela rotulo="Clientes" colunas={colunas} linhas={filtrados} chaveLinha={(c) => c.id} aoClicarLinha={(c) => navegar(`/clientes/${c.id}`)} />
      )}

      <FormularioCliente aberto={novoAberto} aoFechar={() => setNovoAberto(false)} aoSalvar={(c) => navegar(`/clientes/${c.id}`)} />
    </>
  );
}
