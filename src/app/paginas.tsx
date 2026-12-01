import { Link, useRouteError } from 'react-router-dom';
import { Hammer } from 'lucide-react';
import { CabecalhoPagina, Cartao } from '@/components/ui/Exibicao';
import type { ItemNavegacao } from './navegacao';

/** Tela provisória enquanto o módulo não é reconstruído. */
export function PaginaEmReconstrucao({ item }: { item: ItemNavegacao }) {
  return (
    <>
      <CabecalhoPagina titulo={item.rotulo} />
      <Cartao className="flex items-center gap-4">
        <span className="rounded-2xl bg-marca-suave p-3 text-marca-forte">
          <Hammer className="size-6" aria-hidden />
        </span>
        <div>
          <p className="font-semibold">Em reconstrução</p>
          <p className="text-sm text-texto-suave">Esta tela volta na etapa {item.etapa} do plano da v2.</p>
        </div>
      </Cartao>
    </>
  );
}

/** Erro inesperado de renderização: mensagem em português em vez da tela padrão do roteador. */
export function PaginaErro() {
  const erro = useRouteError();
  console.error(erro);
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-20 text-center">
      <p className="text-lg font-bold">Algo deu errado nesta tela</p>
      <p className="text-sm text-texto-suave">Nenhuma operação foi registrada. Recarregue a página e tente de novo.</p>
      {import.meta.env.DEV && (
        <pre className="max-w-full overflow-auto rounded-xl bg-superficie-2 p-3 text-left text-xs text-perigo">
          {erro instanceof Error ? `${erro.message}\n\n${erro.stack ?? ''}` : JSON.stringify(erro, null, 2)}
        </pre>
      )}
      <button type="button" onClick={() => window.location.reload()} className="text-sm font-semibold text-marca hover:underline">
        Recarregar
      </button>
    </div>
  );
}

/** Build sem as variáveis do Supabase: explica o que falta em vez de quebrar. */
export function PaginaSemConfiguracao() {
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-20 text-center">
      <p className="text-lg font-bold">Sistema sem configuração</p>
      <p className="text-sm text-texto-suave">
        Faltam VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no arquivo .env (veja .env.example). Depois de preencher, reinicie o servidor.
      </p>
    </div>
  );
}

export function PaginaNaoEncontrada() {
  return (
    <div className="flex flex-col items-center gap-3 py-20 text-center">
      <p className="text-5xl font-extrabold text-marca">404</p>
      <p className="font-semibold">Página não encontrada</p>
      <Link to="/" className="text-sm font-semibold text-marca hover:underline">
        Voltar ao painel
      </Link>
    </div>
  );
}
