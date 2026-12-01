import { gerarVencimentos, ROTULO_PERIODICIDADE, type Periodicidade } from '@/lib/cronograma';
import { adicionarDias, formatarDataBR, type DataISO } from '@/lib/datas';
import { formatarBRL, type Centavos } from '@/lib/dinheiro';
import { formatarPercentual } from '@/lib/formatacao';
import { calcularContrato, calcularEncargos, type ContratoCalculado, type Encargos, type RegraAtraso } from '@/lib/juros';

export interface EntradaSimulacao {
  valor: Centavos;
  taxa: number;
  parcelas: number;
  periodicidade: Periodicidade;
  primeiroVencimento: DataISO;
}

export interface Simulacao {
  contrato: ContratoCalculado;
  vencimentos: DataISO[];
}

/** Mesma conta do contrato real (taxa fechada); devolve null se a entrada estiver incompleta. */
export function simular(e: EntradaSimulacao): Simulacao | null {
  if (e.valor <= 0 || !Number.isInteger(e.parcelas) || e.parcelas < 1 || e.parcelas > 360) return null;
  try {
    return {
      contrato: calcularContrato(e.valor, e.taxa, e.parcelas),
      vencimentos: gerarVencimentos(e.primeiroVencimento, e.parcelas, e.periodicidade),
    };
  } catch {
    return null;
  }
}

/** "3 parcelas de R$ 450,00" / "2 × R$ 333,33 + 1 × R$ 333,34" */
export function textoParcelas(contrato: ContratoCalculado): string {
  const primeira = contrato.parcelas[0]!;
  const ultima = contrato.parcelas[contrato.parcelas.length - 1]!;
  const n = contrato.parcelas.length;
  if (n === 1) return `1 parcela de ${formatarBRL(primeira.valor)}`;
  if (primeira.valor === ultima.valor) return `${n} parcelas de ${formatarBRL(primeira.valor)}`;
  return `${n - 1} × ${formatarBRL(primeira.valor)} + 1 × ${formatarBRL(ultima.valor)}`;
}

/** Opções rápidas de parcelamento para mostrar ao cliente (o total não muda: a taxa é fechada). */
export const OPCOES_PARCELAS = [1, 2, 3, 4, 5, 6, 8, 10, 12] as const;

/** Quanto a primeira parcela fica se atrasar `dias` (mesma regra de multa e juros de atraso do contrato). */
export function atrasoDaParcela(s: Simulacao, regra: RegraAtraso, dias: number): Encargos & { totalDevido: Centavos } {
  const p = s.contrato.parcelas[0]!;
  const vencimento = s.vencimentos[0]!;
  const e = calcularEncargos({ vencimento, encargosDesde: null, encargosAbatidos: 0 as Centavos, saldo: p.valor }, regra, adicionarDias(vencimento, dias));
  return { ...e, totalDevido: (p.valor + e.total) as Centavos };
}

/** Texto da proposta para copiar ou mandar no WhatsApp. */
export function textoProposta(s: Simulacao, e: EntradaSimulacao, empresa: string, regra: RegraAtraso): string {
  const { contrato, vencimentos } = s;
  const linhas = [
    `*Proposta de empréstimo*${empresa ? ` — ${empresa}` : ''}`,
    '',
    `Valor liberado: *${formatarBRL(contrato.principal)}*`,
    `Pagamento: *${textoParcelas(contrato)}* (${ROTULO_PERIODICIDADE[e.periodicidade].toLowerCase()})`,
    `Total a pagar: ${formatarBRL(contrato.total)}`,
    `Taxa: ${formatarPercentual(e.taxa)}`,
    '',
  ];
  if (vencimentos.length === 1) {
    linhas.push(`Vencimento: ${formatarDataBR(vencimentos[0]!)}`);
  } else {
    linhas.push(`1º vencimento: ${formatarDataBR(vencimentos[0]!)}`);
    linhas.push(`Último vencimento: ${formatarDataBR(vencimentos[vencimentos.length - 1]!)}`);
  }
  const multa = regra.multaTipo === 'VALOR' ? `${formatarBRL(regra.multaValor)} por dia` : `${formatarPercentual(regra.multaPercentual)} do saldo por dia`;
  linhas.push('', `Em caso de atraso: multa de ${multa} + ${formatarPercentual(regra.jurosAtrasoPercentual)} a cada 30 dias.`);
  linhas.push('', '_Simulação sujeita a análise._');
  return linhas.join('\n');
}
