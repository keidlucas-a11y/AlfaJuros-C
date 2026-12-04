// @vitest-environment node
import { segredosIguais, tratarWebhookCakto } from '../../supabase/functions/cakto-webhook/processar';

const SEGREDO = 'segredo-de-teste-123';

function requisicao(corpo: unknown, init: RequestInit = {}) {
  return new Request('https://exemplo.supabase.co/functions/v1/cakto-webhook', {
    method: 'POST',
    body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
    ...init,
  });
}

function deps(retorno: unknown = { ok: true, resultado: 'ATIVADA_MENSAL' }) {
  const processar = vi.fn(async () => {
    if (retorno instanceof Error) throw retorno;
    return retorno;
  });
  return { segredo: SEGREDO, processar, registrarErro: vi.fn() };
}

describe('webhook da Cakto', () => {
  it('aceita o segredo certo, remove o segredo e repassa o evento', async () => {
    const d = deps();
    const r = await tratarWebhookCakto(requisicao({ secret: SEGREDO, event: 'purchase_approved', data: { id: '1' } }), d);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, resultado: 'ATIVADA_MENSAL' });
    expect(d.processar).toHaveBeenCalledWith({ event: 'purchase_approved', data: { id: '1' } });
  });

  it('aceita o segredo no cabeçalho', async () => {
    const r = await tratarWebhookCakto(requisicao({ event: 'x', data: { id: '1' } }, { headers: { 'x-cakto-secret': SEGREDO } }), deps());
    expect(r.status).toBe(200);
  });

  it('recusa segredo errado ou ausente sem chamar o banco', async () => {
    for (const corpo of [{ secret: 'errado', data: {} }, { data: {} }, { secret: '', data: {} }]) {
      const d = deps();
      const r = await tratarWebhookCakto(requisicao(corpo), d);
      expect(r.status).toBe(401);
      expect(d.processar).not.toHaveBeenCalled();
    }
  });

  it('não aceita o segredo pela URL (ficaria em logs)', async () => {
    const d = deps();
    const r = await tratarWebhookCakto(
      new Request(`https://x.co/f?secret=${SEGREDO}`, { method: 'POST', body: JSON.stringify({ data: {} }) }),
      d,
    );
    expect(r.status).toBe(401);
  });

  it('sem segredo configurado, recusa tudo (falha fechada)', async () => {
    const d = { ...deps(), segredo: undefined };
    const r = await tratarWebhookCakto(requisicao({ secret: '', data: {} }), d);
    expect(r.status).toBe(500);
    expect(d.processar).not.toHaveBeenCalled();
  });

  it('método errado e JSON inválido', async () => {
    expect((await tratarWebhookCakto(new Request('https://x.co', { method: 'GET' }), deps())).status).toBe(405);
    expect((await tratarWebhookCakto(requisicao('{nao é json'), deps())).status).toBe(400);
    expect((await tratarWebhookCakto(requisicao([1, 2]), deps())).status).toBe(400);
  });

  it('evento não aplicável → 422; falha do banco → 500 (a Cakto reenvia)', async () => {
    const naoAplicavel = await tratarWebhookCakto(
      requisicao({ secret: SEGREDO, data: { id: '1' } }),
      deps({ ok: false, erro: 'Plano não identificado no evento da Cakto.' }),
    );
    expect(naoAplicavel.status).toBe(422);
    const falha = await tratarWebhookCakto(requisicao({ secret: SEGREDO, data: { id: '1' } }), deps(new Error('conexão caiu')));
    expect(falha.status).toBe(500);
    expect(await falha.json()).toEqual({ erro: 'Falha ao processar o evento.' });
  });

  it('segredosIguais', () => {
    expect(segredosIguais('abc', 'abc')).toBe(true);
    expect(segredosIguais('abc', 'abd')).toBe(false);
    expect(segredosIguais('abc', 'abcd')).toBe(false);
    expect(segredosIguais('', '')).toBe(false);
  });
});

describe('arquivo único para colar no painel do Supabase', () => {
  it('está em dia com index.ts + processar.ts (rode: node scripts/gerar-webhook-painel.ts)', async () => {
    const { readFileSync } = await import('node:fs');
    const { montarWebhookPainel, DESTINO } = await import('../../scripts/gerar-webhook-painel.ts');
    const gerado = readFileSync(DESTINO, 'utf8');
    expect(gerado).toBe(montarWebhookPainel());
    expect(gerado).not.toContain("from './processar.ts'");
    expect(gerado).toContain('Deno.serve(');
    expect(gerado).toContain('export async function tratarWebhookCakto');
  });
});
