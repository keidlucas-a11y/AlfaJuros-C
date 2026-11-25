import { adicionarDias, adicionarMeses, type DataISO } from './datas';

export type Periodicidade = 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL';

export const ROTULO_PERIODICIDADE: Record<Periodicidade, string> = {
  DIARIO: 'Diária',
  SEMANAL: 'Semanal',
  QUINZENAL: 'Quinzenal',
  MENSAL: 'Mensal',
};

/**
 * Datas de vencimento das parcelas a partir do primeiro vencimento.
 * Mensal: cada data é calculada a partir do PRIMEIRO vencimento (e não da parcela
 * anterior), então 31/01 → 28/02 → 31/03 sem "escorregar" o dia.
 */
export function gerarVencimentos(primeiro: DataISO, quantidade: number, periodicidade: Periodicidade): DataISO[] {
  if (!Number.isInteger(quantidade) || quantidade < 1) {
    throw new RangeError(`Quantidade de parcelas inválida: ${quantidade}`);
  }
  return Array.from({ length: quantidade }, (_, i) => {
    switch (periodicidade) {
      case 'DIARIO':
        return adicionarDias(primeiro, i);
      case 'SEMANAL':
        return adicionarDias(primeiro, i * 7);
      case 'QUINZENAL':
        return adicionarDias(primeiro, i * 15);
      case 'MENSAL':
        return adicionarMeses(primeiro, i);
    }
  });
}
