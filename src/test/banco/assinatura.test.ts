// @vitest-environment node
import { criarBancoLocal, type BancoLocal } from './bancoLocal';
import { chave, criarCliente, criarEmprestimo } from './cenarios';

let b: BancoLocal;

beforeAll(async () => {
  b = await criarBancoLocal();
}, 60_000);

const novoEmail = () => `${crypto.randomUUID()}@teste.com`;

async function situacao(usuario: string) {
  const [linha] = await b.consultar<{ s: Record<string, unknown> }>(usuario, 'SELECT public.situacao_acesso() AS s');
  return linha!.s;
}

/** Simula a Edge Function: chama a RPC como service_role. */
async function webhook(payload: Record<string, unknown>) {
  return b.db.transaction(async (tx) => {
    await tx.exec('SET LOCAL ROLE service_role');
    const r = await tx.query<{ r: Record<string, unknown> }>('SELECT public.processar_evento_cakto($1::jsonb) AS r', [JSON.stringify(payload)]);
    return r.rows[0]!.r;
  });
}

function compra(email: string, opcoes: { evento?: string; pedido?: string; produto?: string; sck?: string } = {}) {
  return {
    secret: 'nao-deve-ser-gravado',
    event: opcoes.evento ?? 'purchase_approved',
    data: {
      id: opcoes.pedido ?? crypto.randomUUID(),
      status: 'paid',
      customer: { email, name: 'Fulano' },
      product: { id: opcoes.produto ?? 'm2xgmyr', name: 'AlfaJuros' },
      offer: { id: opcoes.produto ?? 'm2xgmyr' },
      ...(opcoes.sck ? { sck: opcoes.sck } : {}),
    },
  };
}

async function expirarTeste(usuario: string) {
  await b.db.query("UPDATE public.assinaturas SET teste_termina_em = now() - interval '1 minute' WHERE owner_id = $1", [usuario]);
}

describe('situação de acesso', () => {
  it('conta nova: sem teste grátis, nasce sem plano e sem acesso', async () => {
    const u = await b.criarUsuario(novoEmail(), { semAcesso: true });
    expect(await situacao(u)).toMatchObject({ tem_acesso: false, motivo: 'SEM_ASSINATURA' });
    expect(await b.db.query('SELECT 1 FROM public.assinaturas WHERE owner_id = $1', [u]).then((r) => r.rows)).toHaveLength(0);
  });

  it('teste grátis de quem já estava nele continua valendo', async () => {
    const u = await b.criarUsuario(novoEmail());
    const s = await situacao(u);
    expect(s).toMatchObject({ tem_acesso: true, motivo: 'TESTE', status: 'TESTE' });
  });

  it('teste vencido: somente leitura (lê, mas não grava nem opera)', async () => {
    const u = await b.criarUsuario(novoEmail());
    const cliente = await criarCliente(b, u);
    await expirarTeste(u);
    expect(await situacao(u)).toMatchObject({ tem_acesso: false, motivo: 'TESTE_EXPIRADO' });
    expect(await b.consultar(u, 'SELECT id FROM clientes')).toHaveLength(1);
    await expect(b.consultar(u, "INSERT INTO clientes (nome) VALUES ('Outro')")).rejects.toThrow(/row-level security/);
    const upd = await b.consultar(u, "UPDATE clientes SET nome = 'Mudou' RETURNING id");
    expect(upd).toHaveLength(0);
    await expect(criarEmprestimo(b, u, cliente)).rejects.toMatchObject({ hint: 'SEM_ACESSO' });
    // Perfil e configurações continuam editáveis.
    await b.consultar(u, "UPDATE perfis SET nome = 'Novo nome'");
  });
});

describe('webhook da Cakto', () => {
  it('compra aprovada do plano mensal libera 1 mês e não grava o segredo', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    await expirarTeste(u);
    const r = await webhook(compra(email));
    expect(r).toMatchObject({ ok: true, resultado: 'ATIVADA_MENSAL' });
    const s = await situacao(u);
    expect(s).toMatchObject({ tem_acesso: true, motivo: 'ATIVA', plano: 'MENSAL' });
    const dias = (Date.parse(String(s.termina_em)) - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(27);
    expect(dias).toBeLessThan(32);
    const [ev] = (await b.db.query<{ payload: Record<string, unknown> }>('SELECT payload FROM public.eventos_webhook ORDER BY recebido_em DESC LIMIT 1')).rows;
    expect(ev!.payload.secret).toBeUndefined();
  });

  it('o mesmo evento repetido não soma tempo de novo', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    const evento = compra(email, { produto: 'fvrdvxb', pedido: 'pedido-repetido' });
    await webhook(evento);
    const antes = await situacao(u);
    const r2 = await webhook(evento);
    expect(r2).toMatchObject({ ok: true, repetido: true });
    expect((await situacao(u)).termina_em).toBe(antes.termina_em);
    expect(antes).toMatchObject({ plano: 'ANUAL' });
  });

  it('renovação antecipada soma a partir do fim do período atual', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    await webhook(compra(email));
    const primeiro = Date.parse(String((await situacao(u)).termina_em));
    await webhook(compra(email, { evento: 'subscription_renewed' }));
    const segundo = Date.parse(String((await situacao(u)).termina_em));
    expect((segundo - primeiro) / 86_400_000).toBeGreaterThan(27);
  });

  it('vitalício não expira e reembolso corta o acesso na hora', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    await webhook(compra(email, { produto: 't6dv94b', pedido: 'pedido-vit' }));
    expect(await situacao(u)).toMatchObject({ tem_acesso: true, motivo: 'VITALICIA', termina_em: null });
    await webhook({ event: 'refund', data: { id: 'pedido-vit', status: 'refunded', customer: { email } } });
    expect(await situacao(u)).toMatchObject({ tem_acesso: false, motivo: 'CANCELADA' });
  });

  it('cancelar a recorrência mantém o acesso até o fim do período pago', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    await webhook(compra(email));
    await webhook({ event: 'subscription_canceled', data: { id: 'assinatura-x', customer: { email } } });
    expect(await situacao(u)).toMatchObject({ tem_acesso: true, motivo: 'CANCELADA_NO_FIM' });
  });

  it('renovação recusada marca pagamento atrasado (acesso até o fim do período)', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    await webhook(compra(email));
    await webhook({ event: 'subscription_renewal_refused', data: { id: 'renov-1', status: 'refused', customer: { email } } });
    expect(await situacao(u)).toMatchObject({ tem_acesso: true, motivo: 'PAGAMENTO_ATRASADO' });
  });

  it('compra antes do cadastro é aplicada quando a conta é criada', async () => {
    const email = novoEmail();
    const r = await webhook(compra(email.toUpperCase(), { produto: 'fvrdvxb' }));
    expect(r).toMatchObject({ ok: true, pendente: true });
    const u = await b.criarUsuario(email);
    expect(await situacao(u)).toMatchObject({ tem_acesso: true, motivo: 'ATIVA', plano: 'ANUAL' });
  });

  it('id de checkout (sck) de outra pessoa é ignorado: vale o e-mail do comprador', async () => {
    const vitima = await b.criarUsuario(novoEmail());
    await expirarTeste(vitima);
    const email = novoEmail();
    const comprador = await b.criarUsuario(email);
    await webhook(compra(email, { sck: vitima }));
    expect(await situacao(vitima)).toMatchObject({ tem_acesso: false });
    expect(await situacao(comprador)).toMatchObject({ tem_acesso: true, motivo: 'ATIVA' });
  });

  it('plano desconhecido fica registrado com erro e não libera acesso', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    await expirarTeste(u);
    const r = await webhook(compra(email, { produto: 'produto-que-nao-existe' }));
    expect(r).toMatchObject({ ok: false });
    expect(await situacao(u)).toMatchObject({ tem_acesso: false });
  });

  it('PIX gerado só é registrado', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    const r = await webhook({ event: 'pix_gerado', data: { id: 'pix-1', status: 'waiting_payment', customer: { email } } });
    expect(r).toMatchObject({ ok: true, resultado: 'IGNORADO' });
    expect(await situacao(u)).toMatchObject({ motivo: 'TESTE' });
  });

  it('assinatura nova: purchase_approved + subscription_created do MESMO pedido somam só 1 mês', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    await expirarTeste(u);
    await webhook(compra(email, { pedido: 'ped-mensal-1' }));
    const r2 = await webhook(compra(email, { pedido: 'ped-mensal-1', evento: 'subscription_created' }));
    expect(r2).toMatchObject({ ok: true, resultado: 'MESMO_PEDIDO' });
    const dias = (Date.parse(String((await situacao(u)).termina_em)) - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(27);
    expect(dias).toBeLessThan(32);
  });

  it('formato real da Cakto (webhook V2, data em lista, pago no Pix) com o link do app (sck)', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    await expirarTeste(u);
    const r = await webhook({
      secret: 'x',
      event: 'purchase_approved',
      data: [{
        id: 'ped-pix-anual', refId: 'ABC123', status: 'paid', paymentMethod: 'pix', amount: 97,
        customer: { name: 'Fulano', email: email.toUpperCase() },
        product: { id: 'prod-uuid', short_id: 'xyz', name: 'AlfaJuros | Plano Anual KS' },
        offer: { id: 'fvrdvxb', name: 'Plano Anual', price: 97 },
        checkoutUrl: 'https://pay.cakto.com.br/fvrdvxb_1132529', sck: u, subscription: null,
      }],
    });
    expect(r).toMatchObject({ ok: true, resultado: 'ATIVADA_ANUAL' });
    expect(await situacao(u)).toMatchObject({ tem_acesso: true, motivo: 'ATIVA', plano: 'ANUAL' });
  });

  it('comprador digitou outro e-mail na Cakto: o link do app (sck) libera a conta certa', async () => {
    const u = await b.criarUsuario(novoEmail());
    await expirarTeste(u);
    const r = await webhook(compra('outro-email-sem-conta@gmail.com', { sck: u, produto: 't6dv94b' }));
    expect(r).toMatchObject({ ok: true, resultado: 'ATIVADA_VITALICIO' });
    expect(await situacao(u)).toMatchObject({ tem_acesso: true, motivo: 'VITALICIA' });
  });

  it('assinatura atrasada (subscription_late) e depois paga volta ao normal', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    await webhook(compra(email, { pedido: 'ped-a' }));
    const fim1 = Date.parse(String((await situacao(u)).termina_em));
    await webhook({ event: 'subscription_late', data: { id: 'ped-b', status: 'waiting_payment', customer: { email } } });
    expect(await situacao(u)).toMatchObject({ tem_acesso: true, motivo: 'PAGAMENTO_ATRASADO' });
    await webhook(compra(email, { pedido: 'ped-b', evento: 'subscription_renewed' }));
    const s = await situacao(u);
    expect(s).toMatchObject({ tem_acesso: true, motivo: 'ATIVA' });
    expect((Date.parse(String(s.termina_em)) - fim1) / 86_400_000).toBeGreaterThan(27);
  });

  it('cartão recusado numa compra nova não mexe em quem já está ativo', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    await webhook(compra(email));
    await webhook({ event: 'purchase_refused', data: { id: 'ped-recusado', status: 'refused', customer: { email }, offer: { id: 'fvrdvxb' } } });
    expect(await situacao(u)).toMatchObject({ tem_acesso: true, motivo: 'ATIVA', plano: 'MENSAL' });
  });

  it('vitalício reembolsado e depois mensal: vira mensal (não volta a ser vitalício)', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    await webhook(compra(email, { produto: 't6dv94b', pedido: 'ped-vit-2' }));
    await webhook({ event: 'refund', data: { id: 'ped-vit-2', status: 'refunded', customer: { email } } });
    await webhook(compra(email, { pedido: 'ped-mensal-2' }));
    const s = await situacao(u);
    expect(s).toMatchObject({ tem_acesso: true, motivo: 'ATIVA', plano: 'MENSAL' });
    expect(s.termina_em).not.toBeNull();
  });

  it('o app (authenticated) não consegue chamar o webhook nem ler eventos', async () => {
    const u = await b.criarUsuario(novoEmail());
    await expect(b.consultar(u, "SELECT public.processar_evento_cakto('{}'::jsonb)")).rejects.toThrow(/permission denied/);
    await expect(b.consultar(u, 'SELECT 1 FROM eventos_webhook')).rejects.toThrow(/permission denied/);
    await expect(b.consultar(u, 'SELECT 1 FROM interno.planos_cakto')).rejects.toThrow(/permission denied/);
  });

  it('operações continuam funcionando com assinatura ativa', async () => {
    const email = novoEmail();
    const u = await b.criarUsuario(email);
    await expirarTeste(u);
    await webhook(compra(email));
    const cliente = await criarCliente(b, u);
    const r = await b.rpc<Record<string, unknown>>(u, 'lancar_caixa', {
      p_chave: chave(),
      p_tipo: 'ENTRADA',
      p_categoria: 'APORTE',
      p_valor: 100,
      p_descricao: 'aporte',
    });
    expect(r.lancamento_id).toBeTruthy();
    expect(cliente).toBeTruthy();
  });
});
