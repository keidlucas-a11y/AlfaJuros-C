/**
 * PIX "copia e cola" (BR Code estático, padrão EMV do Banco Central).
 * Gera o texto que o cliente cola no app do banco para pagar o valor exato.
 */
import { somenteDigitos } from './formatacao';

export type TipoChavePix = 'CPF' | 'CNPJ' | 'EMAIL' | 'TELEFONE' | 'ALEATORIA';

export const TIPOS_CHAVE_PIX: { valor: TipoChavePix; rotulo: string }[] = [
  { valor: 'CPF', rotulo: 'CPF' },
  { valor: 'CNPJ', rotulo: 'CNPJ' },
  { valor: 'TELEFONE', rotulo: 'Celular' },
  { valor: 'EMAIL', rotulo: 'E-mail' },
  { valor: 'ALEATORIA', rotulo: 'Chave aleatória' },
];

export interface ConfigPix {
  tipo?: TipoChavePix;
  chave?: string;
  nome_recebedor?: string;
  cidade?: string;
}

/** Lê o JSON `configuracoes.pix` com segurança. */
export function lerConfigPix(json: unknown): ConfigPix {
  if (!json || typeof json !== 'object') return {};
  const o = json as Record<string, unknown>;
  const texto = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : undefined);
  const tipo = texto('tipo');
  return {
    tipo: TIPOS_CHAVE_PIX.some((t) => t.valor === tipo) ? (tipo as TipoChavePix) : undefined,
    chave: texto('chave'),
    nome_recebedor: texto('nome_recebedor'),
    cidade: texto('cidade'),
  };
}

/** Chave no formato que o PIX exige (telefone com +55, documentos só com dígitos). */
export function normalizarChavePix(tipo: TipoChavePix | undefined, chave: string): string {
  const c = chave.trim();
  switch (tipo) {
    case 'CPF':
    case 'CNPJ':
      return somenteDigitos(c);
    case 'TELEFONE': {
      const d = somenteDigitos(c);
      return d.startsWith('55') && d.length >= 12 ? `+${d}` : `+55${d}`;
    }
    case 'EMAIL':
      return c.toLowerCase();
    default:
      return c;
  }
}

export function validarChavePix(tipo: TipoChavePix | undefined, chave: string): string | null {
  const c = normalizarChavePix(tipo, chave);
  if (!c) return 'Informe a chave.';
  switch (tipo) {
    case 'CPF':
      return c.length === 11 ? null : 'CPF precisa ter 11 dígitos.';
    case 'CNPJ':
      return c.length === 14 ? null : 'CNPJ precisa ter 14 dígitos.';
    case 'TELEFONE':
      return /^\+55\d{10,11}$/.test(c) ? null : 'Celular com DDD (ex.: 11 91234-5678).';
    case 'EMAIL':
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c) ? null : 'E-mail inválido.';
    case 'ALEATORIA':
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c) ? null : 'A chave aleatória tem o formato 1234abcd-…';
    default:
      return 'Escolha o tipo da chave.';
  }
}

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), exigido no campo 63 do BR Code. */
export function crc16(texto: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(texto)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Nome e cidade: sem acento, maiúsculas, só caracteres aceitos, no tamanho máximo do padrão. */
function limpar(texto: string, max: number): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, max);
}

const campo = (id: string, valor: string) => `${id}${String(valor.length).padStart(2, '0')}${valor}`;

export interface DadosPix {
  tipo?: TipoChavePix;
  chave: string;
  nome: string;
  cidade: string;
  /** Em centavos; sem valor o cliente digita no banco. */
  valor?: number;
  /** Identificador (até 25 letras/números). */
  txid?: string;
}

/** Monta o PIX copia e cola. Devolve null se faltar chave, nome ou cidade. */
export function gerarPixCopiaECola(d: DadosPix): string | null {
  const chave = normalizarChavePix(d.tipo, d.chave);
  const nome = limpar(d.nome, 25);
  const cidade = limpar(d.cidade, 15);
  if (!chave || !nome || !cidade) return null;
  const txid = (d.txid ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', chave);
  const partes = [
    campo('00', '01'),
    campo('26', conta),
    campo('52', '0000'),
    campo('53', '986'),
    d.valor && d.valor > 0 ? campo('54', (d.valor / 100).toFixed(2)) : '',
    campo('58', 'BR'),
    campo('59', nome),
    campo('60', cidade),
    campo('62', campo('05', txid)),
    '6304',
  ].join('');
  return partes + crc16(partes);
}
