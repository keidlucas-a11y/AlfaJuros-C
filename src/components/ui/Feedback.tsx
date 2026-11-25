import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Botao } from './Botao';
import { Modal } from './Modal';

/* ----------------------------------------------------------------- Toast -- */

type TipoAviso = 'sucesso' | 'erro' | 'alerta' | 'info';
interface Aviso {
  id: number;
  tipo: TipoAviso;
  mensagem: string;
}

interface ApiAvisos {
  sucesso: (mensagem: string) => void;
  erro: (mensagem: string) => void;
  alerta: (mensagem: string) => void;
  info: (mensagem: string) => void;
}

/* ----------------------------------------------------------- Confirmação -- */

export interface OpcoesConfirmacao {
  titulo: string;
  mensagem: ReactNode;
  confirmar?: string;
  cancelar?: string;
  perigoso?: boolean;
}

type FuncaoConfirmar = (opcoes: OpcoesConfirmacao) => Promise<boolean>;

const ContextoAvisos = createContext<ApiAvisos | null>(null);
const ContextoConfirmar = createContext<FuncaoConfirmar | null>(null);

const ICONES: Record<TipoAviso, ReactNode> = {
  sucesso: <CheckCircle2 className="size-5 text-sucesso" aria-hidden />,
  erro: <XCircle className="size-5 text-perigo" aria-hidden />,
  alerta: <AlertTriangle className="size-5 text-alerta" aria-hidden />,
  info: <Info className="size-5 text-marca" aria-hidden />,
};

/** Provedor de avisos (toast) e diálogo de confirmação, que substituem alert()/confirm(). */
export function ProvedorFeedback({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const proximoId = useRef(1);

  const remover = useCallback((id: number) => setAvisos((lista) => lista.filter((a) => a.id !== id)), []);
  const adicionar = useCallback(
    (tipo: TipoAviso, mensagem: string) => {
      const id = proximoId.current++;
      setAvisos((lista) => [...lista.slice(-3), { id, tipo, mensagem }]);
      window.setTimeout(() => remover(id), tipo === 'erro' ? 8000 : 5000);
    },
    [remover],
  );
  const api = useMemo<ApiAvisos>(
    () => ({
      sucesso: (m) => adicionar('sucesso', m),
      erro: (m) => adicionar('erro', m),
      alerta: (m) => adicionar('alerta', m),
      info: (m) => adicionar('info', m),
    }),
    [adicionar],
  );

  const [pedido, setPedido] = useState<(OpcoesConfirmacao & { resolver: (ok: boolean) => void }) | null>(null);
  const confirmar = useCallback<FuncaoConfirmar>(
    (opcoes) => new Promise<boolean>((resolver) => setPedido({ ...opcoes, resolver })),
    [],
  );
  const responder = (ok: boolean) => {
    pedido?.resolver(ok);
    setPedido(null);
  };

  return (
    <ContextoAvisos.Provider value={api}>
      <ContextoConfirmar.Provider value={confirmar}>
        {children}

        <Modal
          aberto={pedido !== null}
          aoFechar={() => responder(false)}
          titulo={pedido?.titulo ?? ''}
          largura="sm"
          rodape={
            <>
              <Botao variante="secundario" onClick={() => responder(false)}>
                {pedido?.cancelar ?? 'Cancelar'}
              </Botao>
              <Botao variante={pedido?.perigoso ? 'perigo' : 'primario'} onClick={() => responder(true)} autoFocus>
                {pedido?.confirmar ?? 'Confirmar'}
              </Botao>
            </>
          }
        >
          <div className="text-sm text-texto-suave">{pedido?.mensagem}</div>
        </Modal>

        <div
          aria-live="polite"
          className="nao-imprimir pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end"
        >
          {avisos.map((a) => (
            <div
              key={a.id}
              role={a.tipo === 'erro' ? 'alert' : 'status'}
              className={cn(
                'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-borda bg-superficie p-3.5 shadow-lg',
              )}
            >
              {ICONES[a.tipo]}
              <p className="flex-1 text-sm">{a.mensagem}</p>
              <button
                type="button"
                onClick={() => remover(a.id)}
                className="rounded p-0.5 text-texto-suave hover:text-texto"
                aria-label="Fechar aviso"
              >
                <X className="size-4" />
              </button>
            </div>
          ))}
        </div>
      </ContextoConfirmar.Provider>
    </ContextoAvisos.Provider>
  );
}

export function useAvisos(): ApiAvisos {
  const ctx = useContext(ContextoAvisos);
  if (!ctx) throw new Error('useAvisos precisa estar dentro de <ProvedorFeedback>.');
  return ctx;
}

export function useConfirmar(): FuncaoConfirmar {
  const ctx = useContext(ContextoConfirmar);
  if (!ctx) throw new Error('useConfirmar precisa estar dentro de <ProvedorFeedback>.');
  return ctx;
}
