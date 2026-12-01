/** Máscaras e validações de documentos e contatos brasileiros. */

export function somenteDigitos(texto: string): string {
  return texto.replace(/\D/g, '');
}

/** Aplica a máscara progressivamente (serve para campo sendo digitado). */
export function mascaraCPF(texto: string): string {
  const d = somenteDigitos(texto).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
}

export function validarCPF(texto: string): boolean {
  const d = somenteDigitos(texto);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const digito = (ate: number): number => {
    let soma = 0;
    for (let i = 0; i < ate; i++) soma += Number(d[i]) * (ate + 1 - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return digito(9) === Number(d[9]) && digito(10) === Number(d[10]);
}

/** (11) 91234-5678 ou (11) 1234-5678 */
export function mascaraTelefone(texto: string): string {
  const d = somenteDigitos(texto).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  const ddd = d.slice(0, 2);
  const resto = d.slice(2);
  if (resto.length <= 4) return `(${ddd}) ${resto}`;
  const corte = d.length === 11 ? 5 : 4;
  return `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`;
}

export function validarTelefone(texto: string): boolean {
  const d = somenteDigitos(texto);
  return d.length === 10 || d.length === 11;
}

/** 00000-000 */
export function mascaraCEP(texto: string): string {
  const d = somenteDigitos(texto).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

/** Número de WhatsApp no formato do link wa.me (55 + DDD + número). */
export function telefoneParaWhatsApp(texto: string): string | null {
  const d = somenteDigitos(texto);
  if (d.length === 10 || d.length === 11) return `55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return d;
  return null;
}

const formatadorPercentual = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });

/** 35 → "35%"; 2.5 → "2,5%" */
export function formatarPercentual(valor: number): string {
  return `${formatadorPercentual.format(valor)}%`;
}

/**
 * Percentual digitado em pt-BR: "35", "35,5", "2,75%", "0,1234". Até 4 casas decimais.
 * Retorna null se inválido.
 */
export function parsePercentualBR(texto: string): number | null {
  const limpo = texto.replace('%', '').trim().replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,4})?$/.test(limpo)) return null;
  const valor = Number(limpo);
  return Number.isFinite(valor) ? valor : null;
}

/** 35 → "35"; 2.5 → "2,5" (para campos de edição). */
export function percentualParaCampo(valor: number): string {
  return formatadorPercentual.format(valor).replace(/\./g, '');
}
