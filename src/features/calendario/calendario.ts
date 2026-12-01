/**
 * Calendário de cobranças: para cada dia do mês, o que vence (em aberto, atrasado ou já pago),
 * o que foi recebido e o que foi emprestado. Valores em centavos.
 */
import { adicionarDias, dataISO, paraDataISO, ultimoDiaDoMes, type DataISO } from '@/lib/datas';
import type { Pagamento } from '@/features/emprestimos/api';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';

export type SituacaoDia = 'PAGA' | 'ATRASADA' | 'HOJE' | 'FUTURA';

export interface VencimentoDia {
  parcela: ParcelaSituacao;
  contrato: ResumoEmprestimo;
  situacao: SituacaoDia;
}

export interface Dia {
  data: DataISO;
  doMes: boolean;
  vencimentos: VencimentoDia[];
  /** Devido hoje das parcelas que vencem no dia e ainda estão em aberto. */
  previsto: number;
  recebido: number;
  emprestado: number;
}

const ABERTAS = ['EM_ABERTO', 'PARCIAL'];

export function situacaoDaParcela(p: ParcelaSituacao, hoje: DataISO): SituacaoDia {
  if (!ABERTAS.includes(p.status)) return 'PAGA';
  const v = paraDataISO(p.vencimento)!;
  return v < hoje ? 'ATRASADA' : v === hoje ? 'HOJE' : 'FUTURA';
}

/** Semanas completas (domingo a sábado) que cobrem o mês "AAAA-MM". */
export function diasDaGrade(mes: string): DataISO[] {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const primeiro = dataISO(`${mes}-01`);
  const ultimo = dataISO(`${mes}-${String(ultimoDiaDoMes(a, m)).padStart(2, '0')}`);
  const semanaInicio = new Date(`${primeiro}T12:00:00Z`).getUTCDay();
  const semanaFim = new Date(`${ultimo}T12:00:00Z`).getUTCDay();
  const inicio = adicionarDias(primeiro, -semanaInicio);
  const fim = adicionarDias(ultimo, 6 - semanaFim);
  const dias: DataISO[] = [];
  for (let d = inicio; d <= fim; d = adicionarDias(d, 1)) dias.push(d);
  return dias;
}

export function montarCalendario(
  mes: string,
  d: { parcelas: ParcelaSituacao[]; contratos: ResumoEmprestimo[]; pagamentos: Pagamento[] },
  hoje: DataISO,
): Dia[] {
  // Parcelas de contratos válidos (ativos ou já encerrados normalmente); propostas e rejeitados não.
  const contratos = new Map(d.contratos.filter((c) => !['EM_ANALISE', 'REJEITADO'].includes(c.status)).map((c) => [c.id, c]));
  const porDia = new Map<string, Dia>();
  for (const data of diasDaGrade(mes)) porDia.set(data, { data, doMes: data.startsWith(mes), vencimentos: [], previsto: 0, recebido: 0, emprestado: 0 });

  for (const p of d.parcelas) {
    const contrato = contratos.get(p.emprestimo_id);
    const dia = porDia.get(paraDataISO(p.vencimento)!);
    if (!contrato || !dia) continue;
    // Parcela aberta de contrato encerrado (renegociado/perda) não é cobrança.
    if (ABERTAS.includes(p.status) && contrato.status !== 'ATIVO') continue;
    const situacao = situacaoDaParcela(p, hoje);
    dia.vencimentos.push({ parcela: p, contrato, situacao });
    if (situacao !== 'PAGA') dia.previsto += p.total_devido;
  }
  for (const pg of d.pagamentos) {
    if (pg.estornado_em) continue;
    const dia = porDia.get(paraDataISO(pg.data_pagamento)!);
    if (dia) dia.recebido += pg.valor;
  }
  for (const c of contratos.values()) {
    if (c.tipo === 'ACORDO') continue;
    const dia = porDia.get(paraDataISO(c.data_emprestimo)!);
    if (dia) dia.emprestado += c.valor_principal;
  }
  const ordem: Record<SituacaoDia, number> = { ATRASADA: 0, HOJE: 1, FUTURA: 2, PAGA: 3 };
  for (const dia of porDia.values()) dia.vencimentos.sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || a.contrato.cliente_nome.localeCompare(b.contrato.cliente_nome));
  return [...porDia.values()];
}

export function totaisDoMes(dias: Dia[]) {
  const doMes = dias.filter((d) => d.doMes);
  return {
    previsto: doMes.reduce((s, d) => s + d.previsto, 0),
    recebido: doMes.reduce((s, d) => s + d.recebido, 0),
    emprestado: doMes.reduce((s, d) => s + d.emprestado, 0),
    parcelas: doMes.reduce((s, d) => s + d.vencimentos.length, 0),
    atrasadas: doMes.reduce((s, d) => s + d.vencimentos.filter((v) => v.situacao === 'ATRASADA').length, 0),
  };
}

export function mesVizinho(mes: string, delta: number): string {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const total = a * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}
