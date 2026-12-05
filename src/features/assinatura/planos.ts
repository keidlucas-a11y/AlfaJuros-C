import { centavos, type Centavos } from '@/lib/dinheiro';

export type Plano = 'MENSAL' | 'ANUAL' | 'VITALICIO';

export interface DetalhesPlano {
  plano: Plano;
  nome: string;
  preco: Centavos;
  periodo: string;
  destaque?: string;
  observacao?: string;
  checkout: string;
}

/** Planos à venda (preços iguais aos das ofertas na Cakto). Pix ou cartão no checkout da Cakto. */
export const PLANOS: readonly DetalhesPlano[] = [
  {
    plano: 'MENSAL',
    nome: 'Mensal',
    preco: centavos(1990),
    periodo: '/mês',
    observacao: 'Renova todo mês. Cancele quando quiser.',
    checkout: 'https://pay.cakto.com.br/m2xgmyr_1132544',
  },
  {
    plano: 'ANUAL',
    nome: 'Anual',
    preco: centavos(9700),
    periodo: '/ano',
    destaque: 'Mais escolhido',
    observacao: 'Sai por R$ 8,08/mês: economia de R$ 141,80 no ano.',
    checkout: 'https://pay.cakto.com.br/fvrdvxb_1132529',
  },
  {
    plano: 'VITALICIO',
    nome: 'Vitalício',
    preco: centavos(19700),
    periodo: 'pagamento único',
    observacao: 'Paga uma vez e usa para sempre.',
    checkout: 'https://pay.cakto.com.br/t6dv94b_1132551',
  },
];

export const planoPorId = (plano: Plano): DetalhesPlano => PLANOS.find((p) => p.plano === plano)!;

export const NOME_PLANO: Record<Plano, string> = { MENSAL: 'Mensal', ANUAL: 'Anual', VITALICIO: 'Vitalício' };

/**
 * Link do checkout já com o e-mail e o nome preenchidos e o id da conta (sck),
 * para o webhook liberar a conta certa. O e-mail na Cakto deve ser o mesmo da conta.
 */
export function linkCheckout(plano: DetalhesPlano, dados: { email?: string; nome?: string; usuarioId?: string }): string {
  const url = new URL(plano.checkout);
  if (dados.email) url.searchParams.set('email', dados.email.trim().toLowerCase());
  if (dados.nome) url.searchParams.set('name', dados.nome.trim());
  if (dados.usuarioId) url.searchParams.set('sck', dados.usuarioId);
  return url.toString();
}

// ---------------------------------------------------------------------------
// Venda pelo X1 no WhatsApp: além do checkout, o administrador pode liberar à mão
// na tela "Liberar acesso" (Pix recebido direto).

/** WhatsApp de vendas: DDI + DDD + número, só dígitos (ex.: 5511999999999). Vazio = sem botão. */
export const WHATSAPP_VENDAS = '5571993382822';

/** Link do WhatsApp com a mensagem já escrita (inclui o e-mail da conta, para liberar a conta certa). */
export function linkWhatsappVendas(email?: string, numero: string = WHATSAPP_VENDAS): string | null {
  const digitos = numero.replace(/\D/g, '');
  if (!digitos) return null;
  const texto = `Olá! Quero liberar meu acesso ao AlfaJuros.${email ? ` Meu e-mail de cadastro é ${email}.` : ''}`;
  return `https://wa.me/${digitos}?text=${encodeURIComponent(texto)}`;
}

/** WhatsApp de suporte (botão no menu, para qualquer usuário). Mesmo número das vendas. */
export const WHATSAPP_SUPORTE = WHATSAPP_VENDAS;

/** Link de suporte com a mensagem já escrita e o e-mail da conta, para achar quem está pedindo ajuda. */
export function linkWhatsappSuporte(email?: string, numero: string = WHATSAPP_SUPORTE): string | null {
  const digitos = numero.replace(/\D/g, '');
  if (!digitos) return null;
  const texto = `Olá! Preciso de ajuda com o AlfaJuros.${email ? ` Meu e-mail de cadastro é ${email}.` : ''}`;
  return `https://wa.me/${digitos}?text=${encodeURIComponent(texto)}`;
}
