/**
 * Cálculos dos relatórios (puros e testados). Mesmas definições do Painel:
 * lucro = juros (contrato + rolagem) + multa + juros de atraso RECEBIDOS; estornos não contam;
 * "emprestado" = dinheiro novo (acordo e proposta não contam).
 */
import { adicionarDias, adicionarMeses, dataISO, diferencaEmDias, formatarDataBR, mesDe, paraDataISO, type DataISO } from '@/lib/datas';
import type { Lancamento } from '@/features/caixa/caixa';
import type { Venda } from '@/features/brique/brique';
import { lucroDaVenda } from '@/features/brique/brique';
import type { Pagamento } from '@/features/emprestimos/api';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';

export interface Periodo {
  de: DataISO;
  ate: DataISO;
}

export type AtalhoPeriodo = 'ESTE_MES' | 'MES_PASSADO' | 'ULTIMOS_3' | 'ESTE_ANO' | 'PERSONALIZADO';

export const ATALHOS: { valor: AtalhoPeriodo; rotulo: string }[] = [
  { valor: 'ESTE_MES', rotulo: 'Este mês' },
  { valor: 'MES_PASSADO', rotulo: 'Mês passado' },
  { valor: 'ULTIMOS_3', rotulo: 'Últimos 3 meses' },
  { valor: 'ESTE_ANO', rotulo: 'Este ano' },
  { valor: 'PERSONALIZADO', rotulo: 'Escolher datas' },
];

export function periodoDoAtalho(a: Exclude<AtalhoPeriodo, 'PERSONALIZADO'>, hoje: DataISO): Periodo {
  const inicioMes = dataISO(`${mesDe(hoje)}-01`);
  switch (a) {
    case 'ESTE_MES':
      return { de: inicioMes, ate: hoje };
    case 'MES_PASSADO': {
      const de = adicionarMeses(inicioMes, -1);
      return { de, ate: adicionarDias(inicioMes, -1) };
    }
    case 'ULTIMOS_3':
      return { de: adicionarMeses(inicioMes, -2), ate: hoje };
    case 'ESTE_ANO':
      return { de: dataISO(`${hoje.slice(0, 4)}-01-01`), ate: hoje };
  }
}

/**
 * Período de comparação: o mesmo trecho no mês/ano anterior (ex.: 1 a 15 deste mês →
 * 1 a 15 do mês passado); para datas escolhidas, os mesmos dias logo antes.
 */
export function periodoAnterior(p: Periodo, atalho: AtalhoPeriodo): Periodo {
  switch (atalho) {
    case 'ESTE_MES':
    case 'MES_PASSADO':
      return { de: adicionarMeses(p.de, -1), ate: atalho === 'MES_PASSADO' ? adicionarDias(p.de, -1) : adicionarMeses(p.ate, -1) };
    case 'ULTIMOS_3':
      return { de: adicionarMeses(p.de, -3), ate: adicionarMeses(p.ate, -3) };
    case 'ESTE_ANO':
      return { de: adicionarMeses(p.de, -12), ate: adicionarMeses(p.ate, -12) };
    case 'PERSONALIZADO': {
      const dias = diferencaEmDias(p.de, p.ate) + 1;
      return { de: adicionarDias(p.de, -dias), ate: adicionarDias(p.de, -1) };
    }
  }
}

/** Variação % (null quando não há base para comparar). */
export function variacao(atual: number, anterior: number): number | null {
  if (anterior === 0) return null;
  return ((atual - anterior) / Math.abs(anterior)) * 100;
}

const dentro = (data: string | null | undefined, p: Periodo) => !!data && data.slice(0, 10) >= p.de && data.slice(0, 10) <= p.ate;

const lucroPagamento = (p: Pagamento) => p.juros_contrato_pago + p.juros_rolagem_pago + p.multa_paga + p.juros_atraso_pago;

// ---------------------------------------------------------------------------
// Resultado do período

export interface ResultadoPeriodo {
  recebido: { principal: number; juros: number; multas: number; total: number; pagamentos: number };
  entradasAcordo: number;
  emprestado: { valor: number; contratos: number };
  lucroBrique: number;
  despesas: number;
  perdas: { valor: number; contratos: number };
  /** juros + multas + lucro do brique − despesas − perdas */
  lucroLiquido: number;
}

export function resultadoDoPeriodo(
  d: { contratos: ResumoEmprestimo[]; pagamentos: Pagamento[]; lancamentos: Lancamento[]; vendas: Venda[] },
  p: Periodo,
): ResultadoPeriodo {
  const validos = d.pagamentos.filter((x) => !x.estornado_em);
  const doPeriodo = validos.filter((x) => dentro(x.data_pagamento, p));
  const principal = doPeriodo.reduce((s, x) => s + x.principal_pago, 0);
  const juros = doPeriodo.reduce((s, x) => s + x.juros_contrato_pago + x.juros_rolagem_pago, 0);
  const multas = doPeriodo.reduce((s, x) => s + x.multa_paga + x.juros_atraso_pago, 0);

  const novos = d.contratos.filter((c) => c.tipo !== 'ACORDO' && !['EM_ANALISE', 'REJEITADO'].includes(c.status) && dentro(c.data_emprestimo, p));

  // Perda = capital que não voltou de contratos baixados no período.
  const principalPorContrato = new Map<string, number>();
  for (const x of validos) principalPorContrato.set(x.emprestimo_id, (principalPorContrato.get(x.emprestimo_id) ?? 0) + x.principal_pago);
  const baixados = d.contratos.filter((c) => c.status === 'PERDA' && dentro(c.encerrado_em, p));
  const perdas = baixados.reduce((s, c) => s + Math.max(0, c.valor_principal - (principalPorContrato.get(c.id) ?? 0)), 0);

  const lanc = d.lancamentos.filter((l) => !l.excluido_em && dentro(l.data, p));
  const despesas = lanc.filter((l) => l.tipo === 'SAIDA' && l.categoria === 'DESPESA').reduce((s, l) => s + l.valor, 0);
  const entradasAcordo = lanc.filter((l) => l.categoria === 'ENTRADA_ACORDO').reduce((s, l) => s + l.valor, 0);
  const lucroBrique = d.vendas.filter((v) => v.status === 'CONCLUIDA' && dentro(v.data_venda, p)).reduce((s, v) => s + lucroDaVenda(v), 0);

  return {
    recebido: { principal, juros, multas, total: principal + juros + multas, pagamentos: doPeriodo.length },
    entradasAcordo,
    emprestado: { valor: novos.reduce((s, c) => s + c.valor_principal, 0), contratos: novos.length },
    lucroBrique,
    despesas,
    perdas: { valor: perdas, contratos: baixados.length },
    lucroLiquido: juros + multas + lucroBrique - despesas - perdas,
  };
}

// ---------------------------------------------------------------------------
// Por cliente (desde o início)

export interface LinhaCliente {
  clienteId: string;
  nome: string;
  contratos: number;
  emprestado: number;
  recebido: number;
  lucro: number;
  emAberto: number;
  maiorAtraso: number;
}

export function porCliente(contratos: ResumoEmprestimo[], pagamentos: Pagamento[]): LinhaCliente[] {
  const clienteDoContrato = new Map(contratos.map((c) => [c.id, c.cliente_id]));
  const linhas = new Map<string, LinhaCliente>();
  const linha = (c: ResumoEmprestimo) => {
    let l = linhas.get(c.cliente_id);
    if (!l) {
      l = { clienteId: c.cliente_id, nome: c.cliente_nome, contratos: 0, emprestado: 0, recebido: 0, lucro: 0, emAberto: 0, maiorAtraso: 0 };
      linhas.set(c.cliente_id, l);
    }
    return l;
  };
  for (const c of contratos) {
    if (['EM_ANALISE', 'REJEITADO'].includes(c.status)) continue;
    const l = linha(c);
    l.contratos += 1;
    if (c.tipo !== 'ACORDO') l.emprestado += c.valor_principal;
    if (c.status === 'ATIVO') {
      l.emAberto += c.total_devido;
      l.maiorAtraso = Math.max(l.maiorAtraso, c.dias_atraso);
    }
  }
  for (const p of pagamentos) {
    if (p.estornado_em) continue;
    const l = linhas.get(clienteDoContrato.get(p.emprestimo_id) ?? '');
    if (!l) continue;
    l.recebido += p.valor;
    l.lucro += lucroPagamento(p);
  }
  return [...linhas.values()].sort((a, b) => b.emAberto - a.emAberto || b.lucro - a.lucro || a.nome.localeCompare(b.nome));
}

// ---------------------------------------------------------------------------
// Inadimplência por faixa de atraso

export const FAIXAS = [
  { rotulo: '1 a 15 dias', de: 1, ate: 15 },
  { rotulo: '16 a 30 dias', de: 16, ate: 30 },
  { rotulo: '31 a 60 dias', de: 31, ate: 60 },
  { rotulo: '61 a 90 dias', de: 61, ate: 90 },
  { rotulo: 'Mais de 90 dias', de: 91, ate: Infinity },
] as const;

export interface Inadimplencia {
  faixas: { rotulo: string; parcelas: number; saldo: number; total: number }[];
  atrasado: number;
  aReceber: number;
  /** atrasado ÷ a receber, em % (0 se não há nada a receber). */
  taxa: number;
}

export function inadimplencia(parcelas: ParcelaSituacao[], contratos: ResumoEmprestimo[], hoje: DataISO): Inadimplencia {
  const ativos = new Set(contratos.filter((c) => c.status === 'ATIVO').map((c) => c.id));
  const faixas = FAIXAS.map((f) => ({ rotulo: f.rotulo, parcelas: 0, saldo: 0, total: 0 }));
  let aReceber = 0;
  for (const p of parcelas) {
    if (!ativos.has(p.emprestimo_id) || (p.status !== 'EM_ABERTO' && p.status !== 'PARCIAL')) continue;
    aReceber += p.total_devido;
    const dias = diferencaEmDias(paraDataISO(p.vencimento)!, hoje);
    if (dias <= 0) continue;
    const i = FAIXAS.findIndex((f) => dias >= f.de && dias <= f.ate);
    faixas[i]!.parcelas += 1;
    faixas[i]!.saldo += p.saldo;
    faixas[i]!.total += p.total_devido;
  }
  const atrasado = faixas.reduce((s, f) => s + f.total, 0);
  return { faixas, atrasado, aReceber, taxa: aReceber > 0 ? (atrasado / aReceber) * 100 : 0 };
}

// ---------------------------------------------------------------------------
// Exportação (CSV que o Excel em português abre direto: ";" e vírgula decimal)

export const reaisCSV = (c: number) => (c / 100).toFixed(2).replace('.', ',');

export function gerarCSV(linhas: (string | number)[][]): string {
  const celula = (v: string | number) => {
    const t = String(v);
    return /[;"\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
  };
  return '﻿' + linhas.map((l) => l.map(celula).join(';')).join('\r\n');
}

export function baixarCSV(nome: string, conteudo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const textoPeriodo = (p: Periodo) => `${formatarDataBR(p.de)} a ${formatarDataBR(p.ate)}`;
