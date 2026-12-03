import { act, renderHook } from '@testing-library/react';
import { abertoComoApp, instalarAgora, prepararInstalacao, usePodeInstalarDireto } from './instalarApp';

describe('instalar app', () => {
  it('guarda o pedido do navegador e instala com um toque', async () => {
    prepararInstalacao();
    const { result } = renderHook(() => usePodeInstalarDireto());
    expect(result.current).toBe(false);

    const prompt = vi.fn().mockResolvedValue(undefined);
    const evento = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    });
    act(() => {
      window.dispatchEvent(evento);
    });
    expect(evento.defaultPrevented).toBe(true); // não mostra a barra do navegador sozinho
    expect(result.current).toBe(true);

    let aceitou = false;
    await act(async () => {
      aceitou = await instalarAgora();
    });
    expect(prompt).toHaveBeenCalledOnce();
    expect(aceitou).toBe(true);
    expect(result.current).toBe(false); // o pedido só vale uma vez
  });

  it('sem pedido do navegador, não instala direto', async () => {
    expect(await instalarAgora()).toBe(false);
    expect(abertoComoApp()).toBe(false);
  });
});
