import { useSyncExternalStore } from 'react';

/** Evento que o Chrome/Edge/Android disparam quando o site pode ser instalado. */
interface EventoInstalar extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let pedido: EventoInstalar | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

/** Chamar uma vez no início (main.tsx): o navegador dispara o evento cedo e só uma vez. */
export function prepararInstalacao() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // guarda para mostrar quando a pessoa tocar em "Instalar app"
    pedido = e as EventoInstalar;
    avisar();
  });
  window.addEventListener('appinstalled', () => {
    pedido = null;
    avisar();
  });
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* sem service worker o sistema funciona igual; só não fica instalável */
      });
    });
  }
}

/** Já está aberto como app (ícone na tela inicial)? */
export function abertoComoApp(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function ehIphone(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/i.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

/** true quando o navegador deixa instalar com um toque (Android/Chrome/Edge). */
export function usePodeInstalarDireto(): boolean {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => pedido !== null,
    () => false,
  );
}

/** Abre a janela do navegador para instalar. Retorna true se a pessoa aceitou. */
export async function instalarAgora(): Promise<boolean> {
  if (!pedido) return false;
  const atual = pedido;
  pedido = null;
  avisar();
  await atual.prompt();
  const { outcome } = await atual.userChoice;
  return outcome === 'accepted';
}

/** No iPhone, só o Safari (e o Chrome do iPhone) mostram "Adicionar à Tela de Início". */
export function navegadorIphone(): 'safari' | 'chrome' | 'outro' {
  const ua = navigator.userAgent;
  if (/CriOS/i.test(ua)) return 'chrome';
  if (/FxiOS|EdgiOS|OPiOS|FBAN|FBAV|Instagram|Line\//i.test(ua)) return 'outro';
  return 'safari';
}
