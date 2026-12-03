import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ChevronLeft, Copy, Ellipsis, Plus, Share, Smartphone, X } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { useAvisos, useConfirmar } from '@/components/ui/Feedback';
import { lerPreferencia, gravarPreferencia } from '@/lib/preferencias';
import { abertoComoApp, ehIphone, instalarAgora, navegadorIphone, usePodeInstalarDireto } from '@/lib/instalarApp';

/* ---------------------------------------------------- peças que imitam o iPhone -- */

function Passo({ n, titulo, children }: { n: number; titulo: ReactNode; children?: ReactNode }) {
  return (
    <li className="surgir flex gap-3" style={{ animationDelay: `${n * 90}ms` }}>
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-marca text-sm font-black text-sobre-marca shadow-[0_0_14px_-4px_rgb(var(--neon)/0.8)]">
        {n}
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-sm font-bold leading-snug">{titulo}</p>
        {children && <div className="mt-2">{children}</div>}
      </div>
    </li>
  );
}

/** Barra de baixo do Safari (iOS 26), com o botão ⋯ aceso. */
function BarraSafari() {
  return (
    <div className="flex items-center gap-2 rounded-full border border-white/10 bg-[#1c1c1e] p-1.5 text-[#e5e5ea]" aria-hidden>
      <span className="grid size-8 place-items-center rounded-full bg-white/10">
        <ChevronLeft className="size-4" />
      </span>
      <span className="flex h-8 min-w-0 flex-1 items-center justify-center truncate rounded-full bg-white/10 px-3 text-xs">
        alfajurosc.netlify.app
      </span>
      <span className="relative grid size-8 place-items-center rounded-full bg-marca text-sobre-marca">
        <Ellipsis className="size-4" />
        <span className="ponto-vivo absolute inset-0 rounded-full ring-2 ring-marca" />
      </span>
    </div>
  );
}

function LinhaMenu({ icone, texto, destaque }: { icone: ReactNode; texto: string; destaque?: boolean }) {
  return (
    <div
      className={
        destaque
          ? 'flex items-center justify-between rounded-xl border border-marca/60 bg-[#2c2c2e] px-3 py-2.5 text-sm text-white shadow-[0_0_18px_-6px_rgb(var(--neon)/0.8)]'
          : 'flex items-center justify-between rounded-xl bg-[#2c2c2e] px-3 py-2.5 text-sm text-[#8e8e93]'
      }
      aria-hidden
    >
      <span>{texto}</span>
      {icone}
    </div>
  );
}

function ChaveLigada() {
  return (
    <div className="flex items-center justify-between rounded-xl bg-[#2c2c2e] px-3 py-2.5 text-sm text-white" aria-hidden>
      <span>Abrir como App Web</span>
      <span className="flex h-6 w-10 items-center justify-end rounded-full bg-[#34c759] p-0.5">
        <span className="size-5 rounded-full bg-white shadow" />
      </span>
    </div>
  );
}

/** Como o ícone vai ficar na tela de início. */
function IconeNaTela() {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-borda bg-superficie-2 p-3">
      <div className="flex flex-col items-center gap-1">
        <img src="/icons/apple-touch-icon.png" alt="" className="logo-brilho size-14 rounded-[14px]" />
        <span className="text-[11px] font-medium">AlfaJuros</span>
      </div>
      <p className="text-sm text-texto-suave">
        Pronto: o AlfaJuros fica <b className="text-texto">na sua tela de início</b> e abre em tela cheia, como um aplicativo.
      </p>
    </div>
  );
}

/* --------------------------------------------------------------- o guia -- */

function PassosSafari() {
  return (
    <ol className="flex flex-col gap-4">
      <Passo n={1} titulo={<>Toque nos <b className="text-marca">três pontinhos ⋯</b>, lá embaixo, à direita da barra de endereço</>}>
        <BarraSafari />
      </Passo>
      <Passo n={2} titulo={<>Toque em <b className="text-marca">Compartilhar</b></>}>
        <LinhaMenu destaque texto="Compartilhar" icone={<Share className="size-4 text-[#0a84ff]" />} />
      </Passo>
      <Passo
        n={3}
        titulo={<>Role a lista para baixo e toque em <b className="text-marca">Adicionar à Tela de Início</b></>}
      >
        <div className="flex flex-col gap-1.5">
          <LinhaMenu texto="Copiar" icone={<Copy className="size-4" />} />
          <LinhaMenu destaque texto="Adicionar à Tela de Início" icone={<Plus className="size-4 rounded border border-current" />} />
        </div>
      </Passo>
      <Passo n={4} titulo={<>Deixe <b>Abrir como App Web</b> ligado e toque em <b className="text-marca">Adicionar</b></>}>
        <ChaveLigada />
      </Passo>
      <p className="text-xs text-texto-suave">
        Não achou os três pontinhos? Se a barra do seu Safari fica em cima, toque direto no botão{' '}
        <Share className="inline size-3.5 align-[-2px]" aria-label="Compartilhar" /> e siga do passo 3.
      </p>
    </ol>
  );
}

function PassosChrome() {
  return (
    <ol className="flex flex-col gap-4">
      <Passo n={1} titulo={<>Toque no botão <b className="text-marca">Compartilhar</b> <Share className="inline size-4 align-[-3px]" aria-hidden />, ao lado do endereço, lá em cima</>} />
      <Passo n={2} titulo={<>Toque em <b className="text-marca">Adicionar à Tela de Início</b></>}>
        <LinhaMenu destaque texto="Adicionar à Tela de Início" icone={<Plus className="size-4 rounded border border-current" />} />
      </Passo>
      <Passo n={3} titulo={<>Toque em <b className="text-marca">Adicionar</b></>} />
    </ol>
  );
}

function AbrirNoSafari() {
  const avisos = useAvisos();
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      avisos.sucesso('Link copiado! Agora cole no Safari.');
    } catch {
      avisos.info(`Abra o Safari e digite: ${window.location.host}`);
    }
  };
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>
        Este navegador não deixa instalar. Abra o AlfaJuros no <b className="text-marca">Safari</b> (a bússola azul) e toque de novo em{' '}
        <b>Instalar app</b>.
      </p>
      <Botao variante="secundario" icone={<Copy className="size-4" />} onClick={() => void copiar()}>
        Copiar o link do site
      </Botao>
    </div>
  );
}

/** Tela inteira com o passo a passo do iPhone e uma seta pulando em direção ao botão ⋯ do Safari. */
export function GuiaInstalarIphone({ aoFechar }: { aoFechar: () => void }) {
  const navegador = navegadorIphone();

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar();
    document.addEventListener('keydown', esc);
    const rolagem = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', esc);
      document.body.style.overflow = rolagem;
    };
  }, [aoFechar]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="titulo-instalar" className="aparecer fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm">
      <div className="flex h-full flex-col overflow-y-auto px-3 pb-24 pt-[max(env(safe-area-inset-top),0.75rem)]">
        <div className="cair mx-auto w-full max-w-md rounded-3xl border border-marca/30 bg-superficie-solida p-5 text-texto shadow-[0_0_60px_-15px_rgb(var(--neon)/0.5)]">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-2xl bg-marca/15 text-marca">
                <Smartphone className="size-5" aria-hidden />
              </span>
              <div>
                <h2 id="titulo-instalar" className="text-lg font-black leading-tight">
                  Instalar no iPhone
                </h2>
                <p className="text-xs text-texto-suave">Leva 10 segundos. A Apple só permite por este caminho.</p>
              </div>
            </div>
            <button type="button" onClick={aoFechar} aria-label="Fechar" className="rounded-xl p-2 text-texto-suave hover:bg-superficie-2 hover:text-texto">
              <X className="size-5" />
            </button>
          </div>

          {navegador === 'safari' ? <PassosSafari /> : navegador === 'chrome' ? <PassosChrome /> : <AbrirNoSafari />}

          <div className="mt-5">
            <IconeNaTela />
          </div>
          <Botao className="mt-4" larguraTotal onClick={aoFechar}>
            Entendi
          </Botao>
        </div>
      </div>

      {navegador === 'safari' && (
        // Seta fora do cartão, apontando para onde fica o ⋯ do Safari (canto de baixo, à direita).
        <div className="pointer-events-none fixed bottom-[max(env(safe-area-inset-bottom),0.25rem)] right-3 flex flex-col items-center gap-1 text-marca" aria-hidden>
          <span className="rounded-full bg-marca px-2.5 py-1 text-xs font-black text-sobre-marca shadow-[0_0_18px_-2px_rgb(var(--neon)/0.9)]">
            toque no ⋯
          </span>
          <ArrowDown className="apontar size-9 drop-shadow-[0_0_10px_rgb(var(--neon)/0.9)]" strokeWidth={3} />
        </div>
      )}
    </div>,
    document.body,
  );
}

/* ------------------------------------------------- botão e aviso no sistema -- */

/** "Instalar app": um toque onde o navegador deixa (Android/Chrome/Edge); no iPhone, o guia visual. */
export function useInstalarApp() {
  const direto = usePodeInstalarDireto();
  const confirmar = useConfirmar();
  const [guiaIphone, setGuiaIphone] = useState(false);

  const instalar = async () => {
    if (direto) {
      await instalarAgora();
      return;
    }
    if (ehIphone()) {
      setGuiaIphone(true);
      return;
    }
    await confirmar({
      titulo: 'Instalar o AlfaJuros',
      mensagem: (
        <ol className="list-decimal space-y-1.5 pl-5 text-left">
          <li>Abra este site no <b>Chrome</b> (celular ou PC) ou no <b>Edge</b>.</li>
          <li>Use o sistema por alguns segundos e toque de novo em <b>Instalar app</b>.</li>
          <li>Se não abrir sozinho: menu <b>⋮</b> do navegador → <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li>
        </ol>
      ),
      confirmar: 'Entendi',
      cancelar: 'Fechar',
    });
  };

  const guia = guiaIphone ? <GuiaInstalarIphone aoFechar={() => setGuiaIphone(false)} /> : null;
  return { disponivel: !abertoComoApp(), instalar, guia };
}

const CHAVE_AVISO = 'alfajuros.avisoInstalar.dispensado';

/** Faixa no topo, só no celular e só enquanto não estiver instalado. Some para sempre ao fechar. */
export function AvisoInstalarApp() {
  const { instalar, guia } = useInstalarApp();
  const direto = usePodeInstalarDireto();
  const [dispensado, setDispensado] = useState(() => lerPreferencia(CHAVE_AVISO, false));
  const celular = ehIphone() || direto;
  if (dispensado || abertoComoApp() || !celular) return guia;

  const fechar = () => {
    gravarPreferencia(CHAVE_AVISO, true);
    setDispensado(true);
  };

  return (
    <>
      <div className="surgir cartao-neon mb-4 flex items-center gap-3 rounded-2xl border border-marca/40 p-3 lg:hidden">
        <img src="/icons/apple-touch-icon.png" alt="" className="size-10 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-sm font-black">Coloque o AlfaJuros na tela inicial</p>
          <p className="text-xs text-texto-suave">Abre com um toque, em tela cheia, como app.</p>
        </div>
        <Botao tamanho="sm" onClick={() => void instalar()}>
          Instalar
        </Botao>
        <button type="button" onClick={fechar} aria-label="Não mostrar mais" className="rounded-lg p-1 text-texto-suave hover:text-texto">
          <X className="size-4" />
        </button>
      </div>
      {guia}
    </>
  );
}
