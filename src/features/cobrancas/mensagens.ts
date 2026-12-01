import { diferencaEmDias, formatarDataBR, paraDataISO, type DataISO } from '@/lib/datas';
import { centavos, formatarBRL } from '@/lib/dinheiro';
import { normalizarBusca } from '@/lib/texto';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';

export type CategoriaModelo = 'ANTES_VENCIMENTO' | 'NO_VENCIMENTO' | 'APOS_VENCIMENTO' | 'AVANCADO' | 'PAGAMENTO' | 'PERSONALIZADO';

export const ROTULO_CATEGORIA: Record<CategoriaModelo, string> = {
  ANTES_VENCIMENTO: 'Lembrete (antes de vencer)',
  NO_VENCIMENTO: 'Vence hoje',
  APOS_VENCIMENTO: 'Atrasada',
  AVANCADO: 'Atraso longo (30+ dias)',
  PAGAMENTO: 'Agradecimento de pagamento',
  PERSONALIZADO: 'Personalizado',
};

export const CANAIS = [
  { valor: 'WHATSAPP', rotulo: 'WhatsApp' },
  { valor: 'LIGACAO', rotulo: 'Ligação' },
  { valor: 'VISITA', rotulo: 'Visita' },
  { valor: 'SMS', rotulo: 'SMS' },
  { valor: 'EMAIL', rotulo: 'E-mail' },
] as const;
export type Canal = (typeof CANAIS)[number]['valor'];
export const ROTULO_CANAL: Record<string, string> = Object.fromEntries(CANAIS.map((c) => [c.valor, c.rotulo]));

/** Variáveis que podem ser usadas nos modelos (mesmos nomes do sistema antigo). */
export const VARIAVEIS = [
  { tag: '{NOME_CLIENTE}', rotulo: 'Nome do cliente' },
  { tag: '{VALOR_PARCELA}', rotulo: 'Valor da parcela' },
  { tag: '{VALOR_TOTAL_ATUALIZADO}', rotulo: 'Total devido hoje' },
  { tag: '{DIAS_ATRASO}', rotulo: 'Dias de atraso' },
  { tag: '{VALOR_MULTA}', rotulo: 'Multa' },
  { tag: '{VALOR_JUROS}', rotulo: 'Juros de atraso' },
  { tag: '{DATA_VENCIMENTO}', rotulo: 'Vencimento' },
  { tag: '{NUMERO_CONTRATO}', rotulo: 'Nº do contrato' },
  { tag: '{NUMERO_PARCELA}', rotulo: 'Nº da parcela' },
  { tag: '{CHAVE_PIX}', rotulo: 'Chave PIX' },
  { tag: '{PIX_COPIA_E_COLA}', rotulo: 'PIX copia e cola (valor exato)' },
  { tag: '{NOME_EMPRESA}', rotulo: 'Sua empresa' },
] as const;

export interface Modelo {
  id: string;
  nome: string;
  categoria: CategoriaModelo;
  mensagem: string;
  /** Modelo que vem pronto no sistema (ainda não personalizado pelo usuário). */
  padrao?: boolean;
}

export const MODELOS_PADRAO: Modelo[] = [
  {
    id: 'padrao-lembrete',
    nome: 'Lembrete',
    categoria: 'ANTES_VENCIMENTO',
    padrao: true,
    mensagem:
      'Olá, {NOME_CLIENTE}! Passando para lembrar que a parcela {NUMERO_PARCELA} de {VALOR_PARCELA} vence em {DATA_VENCIMENTO}.\n\nChave PIX: {CHAVE_PIX}\nPIX copia e cola: {PIX_COPIA_E_COLA}\n\n{NOME_EMPRESA}',
  },
  {
    id: 'padrao-hoje',
    nome: 'Vence hoje',
    categoria: 'NO_VENCIMENTO',
    padrao: true,
    mensagem: 'Olá, {NOME_CLIENTE}! Sua parcela {NUMERO_PARCELA} de {VALOR_PARCELA} vence *hoje*.\n\nChave PIX: {CHAVE_PIX}\nPIX copia e cola: {PIX_COPIA_E_COLA}\n\nQualquer dúvida, estou à disposição. {NOME_EMPRESA}',
  },
  {
    id: 'padrao-atraso',
    nome: 'Atrasada',
    categoria: 'APOS_VENCIMENTO',
    padrao: true,
    mensagem:
      'Olá, {NOME_CLIENTE}. A parcela {NUMERO_PARCELA} venceu em {DATA_VENCIMENTO} e está com {DIAS_ATRASO} dias de atraso.\n\nValor atualizado hoje: *{VALOR_TOTAL_ATUALIZADO}* (multa {VALOR_MULTA} + juros {VALOR_JUROS}).\n\nChave PIX: {CHAVE_PIX}\nPIX copia e cola: {PIX_COPIA_E_COLA}\n\nPode me passar uma previsão de pagamento? {NOME_EMPRESA}',
  },
  {
    id: 'padrao-atraso-longo',
    nome: 'Atraso longo',
    categoria: 'AVANCADO',
    padrao: true,
    mensagem:
      '{NOME_CLIENTE}, o contrato nº {NUMERO_CONTRATO} está com {DIAS_ATRASO} dias de atraso e o valor já chega a *{VALOR_TOTAL_ATUALIZADO}*, crescendo todo dia.\n\nVamos conversar hoje para resolver? Dá para fazer um acordo. {NOME_EMPRESA}',
  },
];

export interface DadosMensagem {
  nomeCliente: string;
  numeroContrato: number;
  numeroParcela: string;
  vencimento: DataISO;
  valorParcela: number;
  totalDevido: number;
  diasAtraso: number;
  multa: number;
  juros: number;
  chavePix: string;
  /** BR Code já gerado com o valor devido (vazio se o PIX não estiver configurado). */
  pixCopiaECola: string;
  empresa: string;
}

/** Troca as variáveis do modelo pelos dados da parcela. Variável sem dado (ex.: sem chave PIX) some com a linha dela. */
export function preencherMensagem(texto: string, d: DadosMensagem): string {
  const valores: Record<string, string> = {
    '{NOME_CLIENTE}': d.nomeCliente.split(' ')[0] ?? d.nomeCliente,
    '{VALOR_PARCELA}': formatarBRL(centavos(d.valorParcela)),
    '{VALOR_TOTAL_ATUALIZADO}': formatarBRL(centavos(d.totalDevido)),
    '{DIAS_ATRASO}': String(d.diasAtraso),
    '{VALOR_MULTA}': formatarBRL(centavos(d.multa)),
    '{VALOR_JUROS}': formatarBRL(centavos(d.juros)),
    '{DATA_VENCIMENTO}': formatarDataBR(d.vencimento),
    '{NUMERO_CONTRATO}': String(d.numeroContrato),
    '{NUMERO_PARCELA}': d.numeroParcela,
    '{CHAVE_PIX}': d.chavePix.trim(),
    '{PIX_COPIA_E_COLA}': d.pixCopiaECola.trim(),
    '{NOME_EMPRESA}': d.empresa.trim(),
  };
  return texto
    .split('\n')
    .filter((linha) => !Object.entries(valores).some(([tag, v]) => v === '' && linha.includes(tag) && linha.replaceAll(tag, '').trim().replace(/[:\-–—]$/, '').trim().length < 20))
    .map((linha) => Object.entries(valores).reduce((acc, [tag, v]) => acc.replaceAll(tag, v), linha).trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ---------------------------------------------------------------------------
// Fila de cobrança

export interface ItemCobranca {
  parcela: ParcelaSituacao;
  contrato: ResumoEmprestimo;
  /** Dias até o vencimento (negativo = atrasada). */
  diasParaVencer: number;
}

export type FiltroCobranca = 'ATRASADAS' | 'HOJE' | 'PROXIMOS' | 'TODAS';

export const DIAS_PROXIMOS = 7;

export function montarFila(parcelas: ParcelaSituacao[], contratos: ResumoEmprestimo[], hoje: DataISO): ItemCobranca[] {
  const ativos = new Map(contratos.filter((c) => c.status === 'ATIVO').map((c) => [c.id, c]));
  const itens: ItemCobranca[] = [];
  for (const p of parcelas) {
    if (p.status !== 'EM_ABERTO' && p.status !== 'PARCIAL') continue;
    const contrato = ativos.get(p.emprestimo_id);
    if (!contrato) continue;
    itens.push({ parcela: p, contrato, diasParaVencer: diferencaEmDias(hoje, paraDataISO(p.vencimento)!) });
  }
  // Mais atrasadas primeiro, depois as que vencem antes.
  return itens.sort((a, b) => a.diasParaVencer - b.diasParaVencer || a.contrato.cliente_nome.localeCompare(b.contrato.cliente_nome));
}

export function filtrarFila(fila: ItemCobranca[], filtro: FiltroCobranca, busca: string): ItemCobranca[] {
  const termo = normalizarBusca(busca);
  return fila.filter((i) => {
    const passa =
      filtro === 'TODAS' ||
      (filtro === 'ATRASADAS' && i.diasParaVencer < 0) ||
      (filtro === 'HOJE' && i.diasParaVencer === 0) ||
      (filtro === 'PROXIMOS' && i.diasParaVencer > 0 && i.diasParaVencer <= DIAS_PROXIMOS);
    if (!passa) return false;
    return !termo || normalizarBusca(i.contrato.cliente_nome).includes(termo) || String(i.contrato.numero) === termo;
  });
}

/** Modelo mais adequado para a situação da parcela. */
export function categoriaSugerida(item: ItemCobranca): CategoriaModelo {
  if (item.diasParaVencer > 0) return 'ANTES_VENCIMENTO';
  if (item.diasParaVencer === 0) return 'NO_VENCIMENTO';
  return item.parcela.dias_atraso >= 30 ? 'AVANCADO' : 'APOS_VENCIMENTO';
}
