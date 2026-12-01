import { useId, useMemo, useRef, useState } from 'react';
import { ChevronsUpDown, UserPlus, X } from 'lucide-react';
import { CampoBase } from '@/components/ui/Campo';
import { cn } from '@/lib/cn';
import { mascaraCPF } from '@/lib/formatacao';
import { useListaClientes } from './api';
import type { Cliente } from './esquema';
import { FormularioCliente } from './FormularioCliente';
import { filtrarClientes } from './PaginaClientes';

/**
 * Campo para escolher um cliente digitando parte do nome, CPF ou telefone.
 * Teclado: ↑/↓ navegam, Enter escolhe, Esc fecha. Permite cadastrar um novo ali mesmo.
 */
export function SeletorCliente({
  valor,
  aoMudar,
  erro,
  rotulo = 'Cliente',
  obrigatorio,
}: {
  valor: string | null;
  aoMudar: (cliente: Cliente | null) => void;
  erro?: string;
  rotulo?: string;
  obrigatorio?: boolean;
}) {
  const lista = useListaClientes();
  const idLista = useId();
  const [texto, setTexto] = useState('');
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const [cadastrando, setCadastrando] = useState(false);
  // Ao fechar o cadastro, o modal devolve o foco ao campo; não reabrir a lista nessa hora.
  const ignorarFoco = useRef(false);

  const selecionado = lista.data?.find((c) => c.id === valor) ?? null;
  const opcoes = useMemo(
    () => filtrarClientes((lista.data ?? []).filter((c) => c.status !== 'INATIVO' || c.id === valor), texto, 'TODOS').slice(0, 8),
    [lista.data, texto, valor],
  );

  const escolher = (c: Cliente) => {
    aoMudar(c);
    setTexto('');
    setAberto(false);
  };

  return (
    <>
      <CampoBase rotulo={rotulo} erro={erro} obrigatorio={obrigatorio}>
        {(a11y) => (
          <div className="relative">
            <input
              {...a11y}
              role="combobox"
              aria-expanded={aberto}
              aria-controls={idLista}
              aria-autocomplete="list"
              aria-activedescendant={aberto && opcoes[ativo] ? `${idLista}-${opcoes[ativo].id}` : undefined}
              autoComplete="off"
              placeholder={lista.isPending ? 'Carregando clientes…' : 'Digite nome, CPF ou telefone'}
              value={aberto ? texto : (selecionado?.nome ?? '')}
              onFocus={() => {
                if (ignorarFoco.current) {
                  ignorarFoco.current = false;
                  return;
                }
                setAberto(true);
                setAtivo(0);
              }}
              onBlur={() => setTimeout(() => setAberto(false), 150)}
              onChange={(e) => {
                setTexto(e.target.value);
                setAberto(true);
                setAtivo(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setAberto(true);
                  setAtivo((a) => Math.min(a + 1, opcoes.length - 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setAtivo((a) => Math.max(a - 1, 0));
                } else if (e.key === 'Enter' && aberto && opcoes[ativo]) {
                  e.preventDefault();
                  escolher(opcoes[ativo]);
                } else if (e.key === 'Escape') {
                  setAberto(false);
                }
              }}
              className={cn(
                'h-10 w-full rounded-xl border border-borda bg-superficie pl-3 pr-16 text-sm transition-colors',
                'focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/25 aria-[invalid=true]:border-perigo',
              )}
            />
            <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
              {selecionado && !aberto && (
                <button type="button" onClick={() => aoMudar(null)} className="rounded-lg p-1.5 text-texto-suave hover:text-texto" aria-label="Limpar cliente">
                  <X className="size-4" />
                </button>
              )}
              <ChevronsUpDown className="mr-2 size-4 text-texto-suave" aria-hidden />
            </div>
            {aberto && (
              <ul
                id={idLista}
                role="listbox"
                className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-borda bg-superficie-solida p-1 shadow-xl"
              >
                {opcoes.map((c, i) => (
                  <li
                    key={c.id}
                    id={`${idLista}-${c.id}`}
                    role="option"
                    aria-selected={c.id === valor}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => escolher(c)}
                    onMouseEnter={() => setAtivo(i)}
                    className={cn('flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm', i === ativo && 'bg-superficie-2')}
                  >
                    <span className="truncate font-medium">{c.nome}</span>
                    <span className="valor shrink-0 text-xs text-texto-suave">
                      {c.status === 'BLOQUEADO' ? 'Bloqueado' : c.cpf ? mascaraCPF(c.cpf) : ''}
                    </span>
                  </li>
                ))}
                {opcoes.length === 0 && !lista.isPending && <li className="px-3 py-2 text-sm text-texto-suave">Nenhum cliente encontrado.</li>}
                <li
                  role="option"
                  aria-selected={false}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setAberto(false);
                    setCadastrando(true);
                  }}
                  className="mt-1 flex cursor-pointer items-center gap-2 rounded-lg border-t border-borda px-3 py-2 text-sm font-semibold text-marca hover:bg-superficie-2"
                >
                  <UserPlus className="size-4" aria-hidden /> Cadastrar novo cliente
                </li>
              </ul>
            )}
          </div>
        )}
      </CampoBase>
      <FormularioCliente aberto={cadastrando} aoFechar={() => setCadastrando(false)} aoSalvar={(c) => {
          ignorarFoco.current = true;
          setTimeout(() => (ignorarFoco.current = false), 500);
          setTexto('');
          setAberto(false);
          aoMudar(c);
        }}
      />
    </>
  );
}
