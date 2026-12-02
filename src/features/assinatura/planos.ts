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

/** Os mesmos três planos e links de checkout da Cakto do sistema anterior. */
export const PLANOS: readonly DetalhesPlano[] = [
  {
    plano: 'MENSAL',
    nome: 'Mensal',
    preco: centavos(2990),
    periodo: '/mês',
    checkout: 'https://pay.cakto.com.br/m2xgmyr_1132544',
  },
  {
    plano: 'ANUAL',
    nome: 'Anual',
    preco: centavos(29990),
    periodo: '/ano',
    destaque: 'Mais econômico',
    observacao: 'Equivale a R$ 24,99/mês — economia de R$ 58,90 no ano.',
    checkout: 'https://pay.cakto.com.br/fvrdvxb_1132529',
  },
  {
    plano: 'VITALICIO',
    nome: 'Vitalício',
    preco: centavos(59990),
    periodo: 'pagamento único',
    observacao: 'Sem mensalidade e sem renovação.',
    checkout: 'https://pay.cakto.com.br/t6dv94b_1132551',
  },
];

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
// Venda pelo X1 no WhatsApp (Pix direto). O acesso é liberado à mão na tela
// "Liberar acesso" (só o administrador vê). A Cakto fica para quando escalar.

/** Oferta mostrada quando o acesso vence (e valor/tempo sugeridos na liberação). */
export const OFERTA = { preco: centavos(3700), plano: 'ANUAL' as Plano, tempo: '12 meses' } as const;

/** WhatsApp de vendas: DDI + DDD + número, só dígitos (ex.: 5511999999999). Vazio = sem botão. */
export const WHATSAPP_VENDAS = '5511967126376';

/** Link do WhatsApp com a mensagem já escrita (inclui o e-mail da conta, para liberar a conta certa). */
export function linkWhatsappVendas(email?: string, numero: string = WHATSAPP_VENDAS): string | null {
  const digitos = numero.replace(/\D/g, '');
  if (!digitos) return null;
  const texto = `Olá! Quero liberar meu acesso ao AlfaJuros.${email ? ` Meu e-mail de cadastro é ${email}.` : ''}`;
  return `https://wa.me/${digitos}?text=${encodeURIComponent(texto)}`;
}
