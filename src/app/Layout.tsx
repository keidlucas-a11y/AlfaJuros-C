import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Banknote, CalendarDays, CreditCard, Download, HandCoins, Handshake, KeyRound, LogOut, Menu, MessageCircle, Moon, Plus, ShoppingBag, Sun, UserCircle, UserPlus, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { aplicarTema, assinarTema, temaAtual } from '@/lib/preferencias';
import { useConfirmar } from '@/components/ui/Feedback';
import { Logo } from '@/components/ui/Logo';
import { sair, useNomeUsuario, useUsuario } from '@/features/auth/sessao';
import { AvisoAssinatura, SeloPlano } from '@/features/assinatura/paginas';
import { linkWhatsappSuporte } from '@/features/assinatura/planos';
import { AvatarUsuario } from '@/features/perfil/AvatarUsuario';
import { GRUPO_ADMIN, NAVEGACAO, TODOS_ITENS } from './navegacao';
import { useEhAdmin } from '@/features/admin/liberacoes';
import { AvisoInstalarApp, useInstalarApp } from '@/features/instalacao/InstalarApp';
import { useUsarCaixa } from '@/features/configuracoes/api';

const botaoIcone =
  'rounded-xl border border-borda bg-superficie p-2 text-texto-suave shadow-sm transition-all hover:border-marca/50 hover:text-marca active:scale-95';

function BotaoTema() {
  const tema = useSyncExternalStore(assinarTema, temaAtual, () => 'escuro' as const);
  const escuro = tema === 'escuro';
  return (
    <button
      type="button"
      onClick={() => aplicarTema(escuro ? 'claro' : 'escuro')}
      className={botaoIcone}
      aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'}
      title={escuro ? 'Tema claro' : 'Tema escuro'}
    >
      {escuro ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </button>
  );
}

/** Botão "Suporte no WhatsApp": abre a conversa com a mensagem e o e-mail da conta já escritos. */
function LinkSuporte({ className, aoClicar }: { className?: string; aoClicar?: () => void }) {
  const usuario = useUsuario();
  const link = linkWhatsappSuporte(usuario.email ?? undefined);
  if (!link) return null;
  return (
    <a href={link} target="_blank" rel="noreferrer" className={className} onClick={aoClicar}>
      <MessageCircle className="size-4" aria-hidden /> Suporte no WhatsApp
    </a>
  );
}

function useSair() {
  const confirmar = useConfirmar();
  return async () => {
    if (await confirmar({ titulo: 'Sair da conta?', mensagem: 'Você vai precisar entrar de novo com e-mail e senha.', confirmar: 'Sair' })) {
      await sair();
    }
  };
}

/** Avatar com iniciais + menu (perfil, assinatura, sair), como na versão antiga. */
function MenuPerfil() {
  const usuario = useUsuario();
  const nome = useNomeUsuario();
  const pedirSaida = useSair();
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAberto(false);
    };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  const admin = useEhAdmin();
  const app = useInstalarApp();
  const item = 'flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-texto-suave hover:bg-superficie-2 hover:text-texto';

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-label="Menu da conta"
        aria-expanded={aberto}
        className="rounded-xl transition-transform hover:scale-105 active:scale-95"
      >
        <AvatarUsuario className="shadow-[0_0_16px_-6px_rgb(var(--neon)/0.6)]" />
      </button>
      {aberto && (
        <div className="cair absolute right-0 z-50 mt-2 w-64 rounded-2xl border border-borda bg-superficie-solida p-2 shadow-2xl sm:w-72">
          <div className="flex items-center gap-3 border-b border-borda px-2 pb-3 pt-1">
            <AvatarUsuario />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-black">{nome}</p>
              <p className="truncate text-xs text-texto-suave">{usuario.email}</p>
            </div>
          </div>
          <div className="flex flex-col gap-0.5 pt-2">
            <Link to="/perfil" className={item} onClick={() => setAberto(false)}>
              <UserCircle className="size-4" aria-hidden /> Meu perfil
            </Link>
            <Link to="/assinatura" className={item} onClick={() => setAberto(false)}>
              <CreditCard className="size-4" aria-hidden /> Assinatura
            </Link>
            {admin.data && (
              <Link to="/admin" className={cn(item, 'text-marca hover:text-marca')} onClick={() => setAberto(false)}>
                <KeyRound className="size-4" aria-hidden /> Liberar acesso (admin)
              </Link>
            )}
            <LinkSuporte className={cn(item, 'text-sucesso hover:text-sucesso')} aoClicar={() => setAberto(false)} />
            {app.disponivel && (
              <button
                type="button"
                className={item}
                onClick={() => {
                  setAberto(false);
                  void app.instalar();
                }}
              >
                <Download className="size-4" aria-hidden /> Instalar app
              </button>
            )}
            <button
              type="button"
              className={cn(item, 'hover:bg-perigo-suave hover:text-perigo')}
              onClick={() => {
                setAberto(false);
                void pedirSaida();
              }}
            >
              <LogOut className="size-4" aria-hidden /> Sair da conta
            </button>
          </div>
        </div>
      )}
      {app.guia}
    </div>
  );
}

function ListaNavegacao({ aoNavegar }: { aoNavegar?: () => void }) {
  const admin = useEhAdmin();
  const usarCaixa = useUsarCaixa();
  const todos = admin.data ? [...NAVEGACAO, GRUPO_ADMIN] : NAVEGACAO;
  const grupos = usarCaixa ? todos : todos.map((g) => ({ ...g, itens: g.itens.filter((i) => i.caminho !== '/caixa') }));
  return (
    <nav aria-label="Menu principal" className="flex flex-col gap-5">
      {grupos.map((grupo) => (
        <div key={grupo.titulo}>
          <p className="mb-2 px-3 text-[10px] font-extrabold uppercase tracking-wider text-texto-suave">{grupo.titulo}</p>
          <ul className="flex flex-col gap-1">
            {grupo.itens.map((item, i) => (
              <li key={item.caminho} className="surgir" style={{ '--i': i } as CSSProperties}>
                <NavLink
                  to={item.caminho}
                  end={item.caminho === '/' || item.caminho === '/admin'}
                  onClick={aoNavegar}
                  className={({ isActive }) =>
                    cn(
                      'group flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm font-bold transition-all',
                      isActive
                        ? 'brilho-neon border-marca/40 bg-marca-suave text-marca'
                        : 'border-transparent text-texto-suave hover:border-borda hover:bg-superficie-2 hover:text-texto',
                    )
                  }
                >
                  <item.icone className="size-[18px] transition-transform group-hover:scale-110" aria-hidden />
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

/** Rodapé do menu lateral: quem está logado + sair. */
function RodapeMenu() {
  const usuario = useUsuario();
  const nome = useNomeUsuario();
  const pedirSaida = useSair();
  return (
    <div className="mt-auto flex items-center gap-3 rounded-2xl border border-borda bg-superficie-2 px-3 py-2.5">
      <AvatarUsuario tamanho="sm" />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-bold">{nome}</p>
        <p className="truncate text-xs text-texto-suave">{usuario.email}</p>
      </div>
      <button type="button" onClick={pedirSaida} className="rounded-xl p-2 text-texto-suave hover:bg-perigo-suave hover:text-perigo" aria-label="Sair da conta" title="Sair">
        <LogOut className="size-4" />
      </button>
    </div>
  );
}

const ACOES_CRIAR = [
  { para: '/emprestimos/novo', rotulo: 'Novo empréstimo', icone: Banknote, cor: 'border-marca/30 bg-marca/10 text-marca' },
  { para: '/clientes?novo=1', rotulo: 'Novo cliente', icone: UserPlus, cor: 'border-violet-500/25 bg-violet-500/10 text-violet-500' },
  { para: '/cobrancas', rotulo: 'Receber / cobrar', icone: HandCoins, cor: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-500' },
  { para: '/acordos/novo', rotulo: 'Novo acordo', icone: Handshake, cor: 'border-amber-500/25 bg-amber-500/10 text-amber-500' },
  { para: '/brique', rotulo: 'Vender no brique', icone: ShoppingBag, cor: 'border-rose-500/25 bg-rose-500/10 text-rose-500' },
  { para: '/calendario', rotulo: 'Calendário', icone: CalendarDays, cor: 'border-blue-500/25 bg-blue-500/10 text-blue-500' },
];

function ItemAtalho({ item }: { item: (typeof TODOS_ITENS)[number] }) {
  return (
    <li>
      <NavLink
        to={item.caminho}
        end={item.caminho === '/'}
        className={({ isActive }) => cn('flex flex-col items-center gap-0.5 py-2 text-[11px] font-bold transition-colors', isActive ? 'texto-neon text-marca' : 'text-texto-suave')}
      >
        <item.icone className="size-5" aria-hidden />
        {item.rotulo}
      </NavLink>
    </li>
  );
}

/**
 * Estrutura da aplicação no estilo da versão antiga: barra superior escura com ☰, logo,
 * selo do plano e perfil; o menu completo abre pela esquerda. No celular, atalhos embaixo.
 */
export function Layout() {
  const [menuAberto, setMenuAberto] = useState(false);
  const [criarAberto, setCriarAberto] = useState(false);
  const local = useLocation();
  const atalhos = TODOS_ITENS.filter((i) => i.atalhoCelular);

  useEffect(() => {
    document.body.style.overflow = menuAberto ? 'hidden' : '';
    if (!menuAberto) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuAberto(false);
    };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [menuAberto]);

  return (
    <div className="min-h-dvh">
      <div className="fundo-futurista" aria-hidden>
        <div className="grade" />
      </div>
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-superficie focus:px-3 focus:py-2">
        Pular para o conteúdo
      </a>

      <header className="vidro nao-imprimir sticky top-0 z-30 border-b border-borda bg-cabecalho">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-2 sm:h-16 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-1 sm:gap-4">
            <button
              type="button"
              onClick={() => setMenuAberto(true)}
              className="rounded-xl p-2 text-texto-suave transition-all hover:bg-superficie-2 hover:text-texto active:scale-95"
              aria-label="Abrir menu"
              aria-expanded={menuAberto}
            >
              <Menu className="size-6" strokeWidth={2.2} />
            </button>
            <Link to="/" aria-label="AlfaJuros — Painel" className="min-w-0 transition-transform hover:scale-[1.02]">
              <Logo />
            </Link>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <SeloPlano />
            <span className="hidden sm:block">
              <BotaoTema />
            </span>
            <MenuPerfil />
          </div>
        </div>
        <div className="linha-luz absolute inset-x-0 -bottom-px h-px" aria-hidden />
      </header>

      <main id="conteudo" className="mx-auto w-full max-w-7xl px-3 pb-28 pt-5 sm:px-6 lg:pb-12 lg:pt-8">
        <AvisoAssinatura />
        <AvisoInstalarApp />
        <div key={local.pathname} className="entrar-pagina">
          <Outlet />
        </div>
      </main>

      {/* Atalhos no celular, com o botão "+" de criar no meio */}
      <nav aria-label="Atalhos" className="vidro nao-imprimir fixed inset-x-0 bottom-0 z-30 border-t border-borda bg-cabecalho pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="grid grid-cols-5 items-end">
          {atalhos.slice(0, 2).map((item) => (
            <ItemAtalho key={item.caminho} item={item} />
          ))}
          <li className="flex justify-center">
            <button
              type="button"
              onClick={() => setCriarAberto(true)}
              aria-label="Criar"
              aria-expanded={criarAberto}
              className="brilho-neon -mt-6 mb-1 flex size-14 items-center justify-center rounded-2xl border-4 border-fundo bg-marca text-sobre-marca shadow-[0_0_24px_-4px_rgb(var(--neon)/0.8)] transition-transform active:scale-95"
            >
              <Plus className="size-7" strokeWidth={2.6} aria-hidden />
            </button>
          </li>
          {atalhos.slice(2, 4).map((item) => (
            <ItemAtalho key={item.caminho} item={item} />
          ))}
        </ul>
      </nav>

      {/* Folha "Criar" (botão + do celular) */}
      {criarAberto && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Criar">
          <button type="button" className="aparecer absolute inset-0 bg-black/60 backdrop-blur-sm" aria-label="Fechar" onClick={() => setCriarAberto(false)} />
          <div className="surgir absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-marca/30 bg-superficie-solida p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-[0_-10px_60px_-10px_rgb(var(--neon)/0.35)]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-borda" aria-hidden />
            <p className="mb-3 px-1 text-xs font-extrabold uppercase tracking-wider text-texto-suave">O que você quer fazer?</p>
            <ul className="grid grid-cols-3 gap-2">
              {ACOES_CRIAR.map((a) => (
                <li key={a.para}>
                  <Link
                    to={a.para}
                    onClick={() => setCriarAberto(false)}
                    className="flex h-full flex-col items-center gap-2 rounded-2xl border border-borda bg-superficie-2 p-3 text-center text-xs font-bold transition-colors hover:border-marca/50 active:scale-[0.98]"
                  >
                    <span className={cn('flex size-10 items-center justify-center rounded-xl border [&>svg]:size-5', a.cor)}>
                      <a.icone aria-hidden />
                    </span>
                    {a.rotulo}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Menu completo (abre pela esquerda, em qualquer tela) */}
      {menuAberto && (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="aparecer absolute inset-0 bg-black/60 backdrop-blur-sm" aria-label="Fechar menu" onClick={() => setMenuAberto(false)} />
          <div className="deslizar-esquerda absolute inset-y-0 left-0 flex w-[min(320px,86vw)] flex-col gap-6 overflow-y-auto border-r border-marca/20 bg-superficie-solida px-3 py-4 shadow-[0_0_60px_-10px_rgb(var(--neon)/0.35)]">
            <div className="flex items-center justify-between px-1">
              <Logo />
              <button type="button" onClick={() => setMenuAberto(false)} className="rounded-xl p-2 text-texto-suave hover:bg-superficie-2 hover:text-texto" aria-label="Fechar menu">
                <X className="size-5" />
              </button>
            </div>
            <ListaNavegacao key={local.pathname} aoNavegar={() => setMenuAberto(false)} />
            <div className="flex items-center justify-between rounded-2xl border border-borda px-3 py-2 sm:hidden">
              <span className="text-sm font-bold text-texto-suave">Tema</span>
              <BotaoTema />
            </div>
            <LinkSuporte className="flex items-center justify-center gap-2 rounded-2xl border border-sucesso/40 bg-sucesso-suave px-3 py-2.5 text-sm font-bold text-sucesso transition-colors hover:border-sucesso" />
            <RodapeMenu />
          </div>
        </div>
      )}
    </div>
  );
}
