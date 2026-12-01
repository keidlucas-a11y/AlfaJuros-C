import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface Coluna<T> {
  chave: string;
  titulo: string;
  render: (linha: T) => ReactNode;
  /** Valores numéricos/monetários ficam alinhados à direita. */
  alinhamento?: 'esquerda' | 'direita' | 'centro';
  /** Não aparece no cartão do celular. */
  ocultarNoCelular?: boolean;
  /** Usado como título do cartão no celular. */
  principal?: boolean;
}

export interface TabelaProps<T> {
  colunas: Coluna<T>[];
  linhas: T[];
  chaveLinha: (linha: T) => string;
  aoClicarLinha?: (linha: T) => void;
  rotulo: string;
}

const ALINHAMENTO = { esquerda: 'text-left', direita: 'text-right', centro: 'text-center' };

/** Tabela no computador; lista de cartões no celular. */
export function Tabela<T>({ colunas, linhas, chaveLinha, aoClicarLinha, rotulo }: TabelaProps<T>) {
  const principal = colunas.find((c) => c.principal) ?? colunas[0];
  const secundarias = colunas.filter((c) => c !== principal && !c.ocultarNoCelular);

  return (
    <>
      <div className="hidden overflow-x-auto rounded-2xl border border-borda bg-superficie shadow-cartao md:block">
        <table className="w-full text-sm" aria-label={rotulo}>
          <thead>
            <tr className="border-b border-borda bg-superficie-2 text-[11px] uppercase tracking-wider text-texto-suave">
              {colunas.map((c) => (
                <th key={c.chave} scope="col" className={cn('px-4 py-3 font-extrabold', ALINHAMENTO[c.alinhamento ?? 'esquerda'])}>
                  {c.titulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((linha) => (
              <tr
                key={chaveLinha(linha)}
                onClick={aoClicarLinha ? () => aoClicarLinha(linha) : undefined}
                onKeyDown={
                  aoClicarLinha
                    ? (e) => {
                        if (e.key === 'Enter') aoClicarLinha(linha);
                      }
                    : undefined
                }
                tabIndex={aoClicarLinha ? 0 : undefined}
                className={cn('border-b border-borda last:border-0', aoClicarLinha && 'cursor-pointer transition-colors hover:bg-superficie-2')}
              >
                {colunas.map((c) => (
                  <td key={c.chave} className={cn('px-4 py-3', ALINHAMENTO[c.alinhamento ?? 'esquerda'])}>
                    {c.render(linha)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="flex flex-col gap-2 md:hidden" aria-label={rotulo}>
        {linhas.map((linha) => {
          const conteudo = (
            <>
              {principal && <div className="font-semibold">{principal.render(linha)}</div>}
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
                {secundarias.map((c) => (
                  <div key={c.chave} className="contents">
                    <dt className="text-texto-suave">{c.titulo}</dt>
                    <dd className="text-right">{c.render(linha)}</dd>
                  </div>
                ))}
              </dl>
            </>
          );
          return (
            <li key={chaveLinha(linha)}>
              {aoClicarLinha ? (
                <button
                  type="button"
                  onClick={() => aoClicarLinha(linha)}
                  className="w-full rounded-2xl border border-borda bg-superficie p-4 text-left shadow-cartao transition-colors hover:border-marca/40 active:bg-superficie-2"
                >
                  {conteudo}
                </button>
              ) : (
                <div className="rounded-2xl border border-borda bg-superficie p-4 shadow-cartao">{conteudo}</div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
