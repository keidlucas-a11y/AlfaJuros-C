import { PixConfiguration, PixKeyType } from '../types/fortecredCollections';

/**
 * Utilitário de Geração de PIX Estático Copia e Cola (EMV BR Code)
 * Padrão Banco Central do Brasil (BACEN)
 */

// Formata campo EMV: ID (2 dígitos) + Tamanho (2 dígitos) + Valor
function formatEmvField(id: string, value: string): string {
  const len = value.length.toString().padStart(2, '0');
  return `${id}${len}${value}`;
}

// Normaliza texto para o padrão EMV (sem acentos e caracteres especiais no merchant name/city)
function sanitizeEmvString(str: string, maxLength: number): string {
  const normalized = (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .trim()
    .toUpperCase();
  return normalized.substring(0, maxLength);
}

// Calcula o CRC16-CCITT (0xFFFF, Poly 0x1021) conforme especificação do BACEN
export function calculatePixCrc16(payload: string): string {
  let crc = 0xffff;
  const polynomial = 0x1021;

  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bitwise = 0; bitwise < 8; bitwise++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ polynomial) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }

  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface GeneratePixPayloadOptions {
  pixKey: string;
  merchantName?: string;
  merchantCity?: string;
  amount?: number;
  txId?: string;
  description?: string;
}

/**
 * Gera a string do PIX Copia e Cola válida no padrão do Banco Central
 */
export function generatePixCopyAndPaste(options: GeneratePixPayloadOptions): string {
  const key = (options.pixKey || '').trim();
  if (!key) return '';

  const merchantName = sanitizeEmvString(options.merchantName || 'ALFAJUROS', 25) || 'RECEBEDOR';
  const merchantCity = sanitizeEmvString(options.merchantCity || 'BRASILIA', 15) || 'BRASILIA';
  const txId = (options.txId || '***').replace(/[^a-zA-Z0-9]/g, '').substring(0, 25) || '***';

  // 00: Payload Format Indicator
  let payload = formatEmvField('00', '01');

  // 26: Merchant Account Information
  const gui = formatEmvField('00', 'br.gov.bcb.pix');
  const pixKeyField = formatEmvField('01', key);
  let merchantAccountInfo = gui + pixKeyField;

  if (options.description) {
    const desc = sanitizeEmvString(options.description, 40);
    if (desc) {
      merchantAccountInfo += formatEmvField('02', desc);
    }
  }
  payload += formatEmvField('26', merchantAccountInfo);

  // 52: Merchant Category Code (0000 = Not specified)
  payload += formatEmvField('52', '0000');

  // 53: Transaction Currency (986 = Real Brasileiro / BRL)
  payload += formatEmvField('53', '986');

  // 54: Transaction Amount (opcional)
  if (options.amount && options.amount > 0) {
    const formattedAmount = options.amount.toFixed(2);
    payload += formatEmvField('54', formattedAmount);
  }

  // 58: Country Code (BR)
  payload += formatEmvField('58', 'BR');

  // 59: Merchant Name
  payload += formatEmvField('59', merchantName);

  // 60: Merchant City
  payload += formatEmvField('60', merchantCity);

  // 62: Additional Data Field Template (TXID)
  const txIdField = formatEmvField('05', txId);
  payload += formatEmvField('62', txIdField);

  // 63: CRC16 (Payload parcial + '6304' para cálculo)
  const payloadWithCrcTag = payload + '6304';
  const crc = calculatePixCrc16(payloadWithCrcTag);

  return payloadWithCrcTag + crc;
}

/**
 * Detecta o tipo de chave PIX a partir do texto informado
 */
export function detectPixKeyType(key: string): PixKeyType {
  const clean = (key || '').trim();
  const digitsOnly = clean.replace(/\D/g, '');

  if (clean.includes('@') && clean.includes('.')) {
    return 'EMAIL';
  }
  if (digitsOnly.length === 11 && !clean.startsWith('+')) {
    return 'CPF';
  }
  if (digitsOnly.length === 14) {
    return 'CNPJ';
  }
  if ((digitsOnly.length === 10 || digitsOnly.length === 11 || digitsOnly.length === 12 || digitsOnly.length === 13) && (clean.startsWith('+') || clean.startsWith('(') || digitsOnly.length >= 10)) {
    return 'PHONE';
  }
  return 'RANDOM';
}

/**
 * Validação básica de chave PIX
 */
export function validatePixKey(key: string, type?: PixKeyType): { isValid: boolean; message?: string } {
  const clean = (key || '').trim();
  if (!clean) {
    return { isValid: false, message: 'A chave PIX não pode estar vazia.' };
  }

  const detectedType = type || detectPixKeyType(clean);

  if (detectedType === 'EMAIL') {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(clean)) {
      return { isValid: false, message: 'Formato de e-mail inválido.' };
    }
  }

  if (detectedType === 'CPF') {
    const digits = clean.replace(/\D/g, '');
    if (digits.length !== 11) {
      return { isValid: false, message: 'CPF deve conter 11 dígitos.' };
    }
  }

  if (detectedType === 'CNPJ') {
    const digits = clean.replace(/\D/g, '');
    if (digits.length !== 14) {
      return { isValid: false, message: 'CNPJ deve conter 14 dígitos.' };
    }
  }

  if (detectedType === 'PHONE') {
    const digits = clean.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 14) {
      return { isValid: false, message: 'Telefone deve conter DDD e número válido.' };
    }
  }

  return { isValid: true };
}
