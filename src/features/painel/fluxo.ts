/**
 * Recebimentos agrupados por dia, semana ou mês, com a previsão do que ainda vai vencer.
 * Valores em centavos. Semana = segunda a domingo.
 */
import { adicionarDias, adicionarMeses, dataISO, mesDe, paraDataISO, type DataISO } from '@/lib/datas';
import type { Pagamento } from '@/features/emprestimos/api';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';
import { lucroDoPagamento } from './indicadores';

export type Agrupamento = 'DIA' | 'SEMANA' | 'MES' | 'ANO';

export const AGRUPAMENTOS: { valor: Agrupamento; rotulo: string; passado: number; futuro: number; descricao: string }[] = [
  { valor: 'DIA', rotulo: 'Diário', passado: 14, futuro: 7, descricao: 'últimos 14 dias' },
  { valor: 'SEMANA', rotulo: 'Semanal', passado: 8, futuro: 4, descricao: 'últimas 8 semanas' },
  { valor: 'MES', rotulo: 'Mensal', passado: 6, futuro: 3, descricao: 'últimos 6 meses' },
  { valor: 'ANO', rotulo: '12 meses', passado: 12, futuro: 3, descricao: 'últimos 12 meses' },
];

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export interface Coluna {
  /** Início do período (dia, segunda-feira da semana ou dia 1 do mês). */
  inicio: DataISO;
  fim: DataISO;
  /** Rótulo curto do eixo: "12", "seg", "02/12", "dez". */
  rotulo: string;
  /** Rótulo completo: "12/12/2026", "02/12 a 08/12", "dez/2026". */
  rotuloLongo: string;
  lucro: number;
  principal: number;
  /** Ainda a vencer no período (de hoje em diante). */
  previsto: number;
  futuro: boolean;
  atual: boolean;
}

const diaDaSemana = (d: DataISO) => new Date(`${d}T12:00:00Z`).getUTCDay();
const ddmm = (d: DataISO) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Segunda-feira da semana da data. */
export function inicioDaSemana(d: DataISO): DataISO {
  return adicionarDias(d, -((diaDaSemana(d) + 6) % 7));
}

function periodo(ag: Agrupamento, inicio: DataISO): { inicio: DataISO; fim: DataISO; rotulo: string; rotuloLongo: string } {
  if (ag === 'DIA') return { inicio, fim: inicio, rotulo: inicio.slice(8, 10), rotuloLongo: `${SEMANA[diaDaSemana(inicio)]}, ${ddmm(inicio)}/${inicio.slice(0, 4)}` };
  if (ag === 'SEMANA') {
    const fim = adicionarDias(inicio, 6);
    return { inicio, fim, rotulo: ddmm(inicio), rotuloLongo: `${ddmm(inicio)} a ${ddmm(fim)}` };
  }
  const fim = adicionarDias(adicionarMeses(inicio, 1), -1);
  const mes = MESES[Number(inicio.slice(5, 7)) - 1]!;
  return { inicio, fim, rotulo: mes, rotuloLongo: `${mes}/${inicio.slice(0, 4)}` };
}

/** Início de cada período: N para trás (o atual incluído) e M para frente. */
function inicios(ag: Agrupamento, hoje: DataISO, passado: number, futuro: number): DataISO[] {
  const lista: DataISO[] = [];
  for (let i = -(passado - 1); i <= futuro; i++) {
    if (ag === 'DIA') lista.push(adicionarDias(hoje, i));
    else if (ag === 'SEMANA') lista.push(adicionarDias(inicioDaSemana(hoje), i * 7));
    else lista.push(adicionarMeses(dataISO(`${mesDe(hoje)}-01`), i));
  }
  return lista;
}

export function agruparFluxo(
  ag: Agrupamento,
  d: { pagamentos: Pagamento[]; parcelas: ParcelaSituacao[]; contratos: ResumoEmprestimo[] },
  hoje: DataISO,
  opcoes: { previsao?: boolean } = {},
): Coluna[] {
  const conf = AGRUPAMENTOS.find((a) => a.valor === ag)!;
  const colunas: Coluna[] = inicios(ag, hoje, conf.passado, opcoes.previsao === false ? 0 : conf.futuro).map((ini) => {
    const p = periodo(ag, ini);
    return { ...p, lucro: 0, principal: 0, previsto: 0, futuro: p.inicio > hoje, atual: p.inicio <= hoje && hoje <= p.fim };
  });
  const achar = (data: DataISO) => colunas.find((c) => c.inicio <= data && data <= c.fim);

  for (const pg of d.pagamentos) {
    if (pg.estornado_em) continue;
    const c = achar(paraDataISO(pg.data_pagamento)!);
    if (!c) continue;
    c.lucro += lucroDoPagamento(pg);
    c.principal += pg.principal_pago;
  }
  if (opcoes.previsao !== false) {
    const ativos = new Set(d.contratos.filter((c) => c.status === 'ATIVO').map((c) => c.id));
    for (const p of d.parcelas) {
      if (!ativos.has(p.emprestimo_id) || (p.status !== 'EM_ABERTO' && p.status !== 'PARCIAL')) continue;
      const venc = paraDataISO(p.vencimento)!;
      if (venc < hoje) continue;
      const c = achar(venc);
      if (c) c.previsto += p.total_devido;
    }
  }
  return colunas;
}
