import { useEffect, useState, useSyncExternalStore } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { aplicarTema, assinarTema, temaAtual } from '@/lib/preferencias';
import { useConfirmar } from '@/components/ui/Feedback';
import { sair, useNomeUsuario, useUsuario } from '@/features/auth/sessao';
import { AvisoAssinatura } from '@/features/assinatura/paginas';
import { NAVEGACAO, TODOS_ITENS } from './navegacao';

function Marca() {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/alfajuros_logo.svg" alt="" className="size-9 rounded-xl" />
      <div className="leading-tight">
        <p className="text-base font-extrabold tracking-tight">AlfaJuros</p>
        <p className="text-[11px] text-texto-suave">Gestão de empréstimos</p>
      </div>
    </div>
  );
}

function BotaoTema() {
  const tema = useSyncExternalStore(assinarTema, temaAtual, () => 'claro' as const);
  const escuro = tema === 'escuro';
  return (
    <button
      type="button"
      onClick={() => aplicarTema(escuro ? 'claro' : 'escuro')}
      className="rounded-xl p-2 text-texto-suave hover:bg-superficie-2 hover:text-texto"
      aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'}
      title={escuro ? 'Tema claro' : 'Tema escuro'}
    >
      {escuro ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </button>
  );
}

function MenuUsuario() {
  const usuario = useUsuario();
  const nome = useNomeUsuario();
  const confirmar = useConfirmar();
  const iniciais = nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  const pedirSaida = async () => {
    if (await confirmar({ titulo: 'Sair da conta?', mensagem: 'Você vai precisar entrar de novo com e-mail e senha.', confirmar: 'Sair' })) {
      await sair();
    }
  };
  return (
    <div className="mt-auto flex items-center gap-3 rounded-2xl border border-borda px-3 py-2.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-marca-suave text-sm font-bold text-marca-forte" aria-hidden>
        {iniciais || '?'}
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-semibold">{nome}</p>
        <p className="truncate text-xs text-texto-suave">{usuario.email}</p>
      </div>
      <button type="button" onClick={pedirSaida} className="rounded-xl p-2 text-texto-suave hover:bg-superficie-2 hover:text-perigo" aria-label="Sair da conta" title="Sair">
        <LogOut className="size-4" />
      </button>
    </div>
  );
}

function ListaNavegacao({ aoNavegar }: { aoNavegar?: () => void }) {
  return (
    <nav aria-label="Menu principal" className="flex flex-col gap-5">
      {NAVEGACAO.map((grupo) => (
        <div key={grupo.titulo}>
          <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-texto-suave">{grupo.titulo}</p>
          <ul className="flex flex-col gap-0.5">
            {grupo.itens.map((item) => (
              <li key={item.caminho}>
                <NavLink
                  to={item.caminho}
                  end={item.caminho === '/'}
                  onClick={aoNavegar}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                      isActive ? 'bg-marca-suave text-marca-forte' : 'text-texto-suave hover:bg-superficie-2 hover:text-texto',
                    )
                  }
                >
                  <item.icone className="size-[18px]" aria-hidden />
                  {item.rotulo}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** Estrutura da aplicação: menu lateral no computador; barra inferior + gaveta no celular. */
export function Layout() {
  const [gavetaAberta, setGavetaAberta] = useState(false);
  const local = useLocation();
  const atalhos = TODOS_ITENS.filter((i) => i.atalhoCelular);

  useEffect(() => {
    document.body.style.overflow = gavetaAberta ? 'hidden' : '';
  }, [gavetaAberta]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[260px_1fr]">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-superficie focus:px-3 focus:py-2">
        Pular para o conteúdo
      </a>

      {/* Menu lateral (computador) */}
      <aside className="nao-imprimir sticky top-0 hidden h-dvh flex-col gap-6 overflow-y-auto border-r border-borda bg-superficie px-3 py-5 lg:flex">
        <div className="flex items-center justify-between px-2">
          <Marca />
          <BotaoTema />
        </div>
        <ListaNavegacao />
        <MenuUsuario />
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Barra superior (celular/tablet) */}
        <header className="nao-imprimir sticky top-0 z-30 flex items-center justify-between border-b border-borda bg-superficie/90 px-4 py-3 backdrop-blur lg:hidden">
          <Marca />
          <div className="flex items-center gap-1">
            <BotaoTema />
            <button
              type="button"
              onClick={() => setGavetaAberta(true)}
              className="rounded-xl p-2 text-texto-suave hover:bg-superficie-2"
              aria-label="Abrir menu"
              aria-expanded={gavetaAberta}
            >
              <Menu className="size-5" />
            </button>
          </div>
        </header>

        <main id="conteudo" className="mx-auto w-full max-w-7xl flex-1 px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:py-8">
          <AvisoAssinatura />
          <Outlet />
        </main>

        {/* Barra inferior (celular) */}
        <nav aria-label="Atalhos" className="nao-imprimir fixed inset-x-0 bottom-0 z-30 border-t border-borda bg-superficie/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
          <ul className="grid grid-cols-5">
            {atalhos.map((item) => (
              <li key={item.caminho}>
                <NavLink
                  to={item.caminho}
                  end={item.caminho === '/'}
                  className={({ isActive }) =>
                    cn('flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium', isActive ? 'text-marca' : 'text-texto-suave')
                  }
                >
                  <item.icone className="size-5" aria-hidden />
                  {item.rotulo}
                </NavLink>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={() => setGavetaAberta(true)}
                className="flex w-full flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-texto-suave"
              >
                <Menu className="size-5" aria-hidden />
                Mais
              </button>
            </li>
          </ul>
        </nav>
      </div>

      {/* Gaveta (celular) */}
      {gavetaAberta && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="absolute inset-0 bg-black/50" aria-label="Fechar menu" onClick={() => setGavetaAberta(false)} />
          <div className="absolute inset-y-0 right-0 flex w-[min(320px,85vw)] flex-col gap-6 overflow-y-auto bg-superficie px-3 py-5 shadow-2xl">
            <div className="flex items-center justify-between px-2">
              <Marca />
              <button type="button" onClick={() => setGavetaAberta(false)} className="rounded-xl p-2 text-texto-suave" aria-label="Fechar menu">
                <X className="size-5" />
              </button>
            </div>
            <ListaNavegacao key={local.pathname} aoNavegar={() => setGavetaAberta(false)} />
            <MenuUsuario />
          </div>
        </div>
      )}
    </div>
  );
}
