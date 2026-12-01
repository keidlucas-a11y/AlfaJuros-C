import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface ModalProps {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  descricao?: string;
  children: ReactNode;
  rodape?: ReactNode;
  largura?: 'sm' | 'md' | 'lg' | 'xl';
  /** Impede fechar com Esc/clique fora (ex.: enquanto salva). */
  bloqueado?: boolean;
}

const LARGURAS = { sm: 'sm:max-w-sm', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' };

/**
 * Modal acessível baseado no <dialog> nativo: prende o foco, fecha com Esc,
 * devolve o foco ao elemento que o abriu. No celular vira uma "folha" inferior.
 * O conteúdo só é montado quando aberto (sem hooks condicionais).
 * Vai direto para o <body> (portal) e não deixa o "submit" vazar: assim um formulário
 * dentro do modal (ex.: novo cliente) funciona mesmo aberto de dentro de outro formulário.
 */
export function Modal({ aberto, aoFechar, titulo, descricao, children, rodape, largura = 'md', bloqueado }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const idDescricao = useId();

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (aberto && !dialogo.open) {
      if (typeof dialogo.showModal === 'function') dialogo.showModal();
      else dialogo.setAttribute('open', '');
    } else if (!aberto && dialogo.open) {
      if (typeof dialogo.close === 'function') dialogo.close();
      else dialogo.removeAttribute('open');
    }
  }, [aberto]);

  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={idTitulo}
      aria-describedby={descricao ? idDescricao : undefined}
      // No React o evento sobe pela árvore de componentes mesmo com portal: barra aqui
      // para o formulário de fora (ex.: Novo empréstimo) não ser enviado junto.
      onSubmit={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        if (!bloqueado) aoFechar();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !bloqueado) aoFechar();
      }}
      className={cn(
        'abrir-modal m-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-3xl border border-borda bg-superficie-solida p-0 text-texto shadow-2xl',
        'sm:m-auto sm:rounded-3xl',
        LARGURAS[largura],
      )}
    >
      {aberto && (
        <div className="flex max-h-[92dvh] flex-col">
          <header className="flex items-start justify-between gap-4 border-b border-borda px-5 py-4">
            <div>
              <h2 id={idTitulo} className="text-lg font-black tracking-tight">
                {titulo}
              </h2>
              {descricao && (
                <p id={idDescricao} className="mt-0.5 text-sm text-texto-suave">
                  {descricao}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={aoFechar}
              disabled={bloqueado}
              className="rounded-lg p-1.5 text-texto-suave hover:bg-superficie-2 hover:text-texto disabled:opacity-40"
              aria-label="Fechar"
            >
              <X className="size-5" />
            </button>
          </header>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {rodape && (
            <footer className="flex flex-col-reverse gap-2 border-t border-borda px-5 py-4 sm:flex-row sm:justify-end">
              {rodape}
            </footer>
          )}
        </div>
      )}
    </dialog>,
    document.body,
  );
}
