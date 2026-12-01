/**
 * Indicadores do Painel — UM cálculo só, testado (o sistema antigo calculava cada número
 * de um jeito em cada tela). Recebe os dados já carregados e devolve tudo que o Painel mostra.
 *
 * Definições:
 *  - Saldo em caixa: soma dos lançamentos não excluídos (entradas − saídas).
 *  - Capital na rua: principal ainda não devolvido dos contratos ativos.
 *  - A receber: total devido hoje dos contratos ativos (saldo + multa + juros de atraso).
 *  - Lucro do mês: juros do contrato + juros de rolagem + multa + juros de atraso RECEBIDOS
 *    em pagamentos do mês (estornados não contam). Principal devolvido não é lucro.
 */
import { adicionarDias, adicionarMeses, dataISO, mesDe, paraDataISO, type DataISO } from '@/lib/datas';
import type { Lancamento } from '@/features/caixa/caixa';
import type { Pagamento } from '@/features/emprestimos/api';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';

export interface EntradaIndicadores {
  contratos: ResumoEmprestimo[];
  parcelas: ParcelaSituacao[];
  pagamentos: Pagamento[];
  lancamentos: Lancamento[];
  hoje: DataISO;
}

export interface MesRecebido {
  mes: string;
  principal: number;
  lucro: number;
  /** Tudo que entrou no mês (capital + lucro). */
  recebido: number;
}

export interface VencimentoDoDia {
  parcela: ParcelaSituacao;
  contrato: ResumoEmprestimo;
}

export interface Indicadores {
  saldoCaixa: number;
  capitalNaRua: number;
  aReceber: number;
  contratosAtivos: number;
  emAtraso: { valor: number; contratos: number; clientes: number };
  /** Parte do "a receber" que é multa e juros de atraso. */
  encargosEmAtraso: number;
  venceHoje: { valor: number; itens: VencimentoDoDia[] };
  proximos7Dias: { valor: number; quantidade: number };
  mes: { recebido: number; lucro: number; emprestado: number; novosContratos: number };
  /** Desde o início (pagamentos não estornados). */
  acumulado: { lucro: number; recebido: number };
  /** Últimos 6 meses, do mais antigo ao atual. */
  serie: MesRecebido[];
  /** Os últimos 12 meses. */
  serieAno: MesRecebido[];
  /** Ainda a vencer: mês atual (de hoje em diante) e os 3 próximos. */
  previsao: { mes: string; valor: number }[];
  /** Devido em cada um dos próximos 7 dias (hoje incluído). */
  proximosDias: { data: DataISO; valor: number }[];
  piores: ResumoEmprestimo[];
  emAnalise: number;
}

export const lucroDoPagamento = (p: Pick<Pagamento, 'juros_contrato_pago' | 'juros_rolagem_pago' | 'multa_paga' | 'juros_atraso_pago'>) =>
  p.juros_contrato_pago + p.juros_rolagem_pago + p.multa_paga + p.juros_atraso_pago;

export function calcularIndicadores({ contratos, parcelas, pagamentos, lancamentos, hoje }: EntradaIndicadores): Indicadores {
  const ativos = contratos.filter((c) => c.status === 'ATIVO');
  const porId = new Map(ativos.map((c) => [c.id, c]));
  const atrasados = ativos.filter((c) => c.parcelas_atrasadas > 0);

  // Vencimentos de hoje e dos próximos 7 dias (parcelas abertas de contratos ativos).
  const itensHoje: VencimentoDoDia[] = [];
  let proximosValor = 0;
  let proximosQtd = 0;
  const limite = adicionarDias(hoje, 7);
  for (const p of parcelas) {
    if (p.status !== 'EM_ABERTO' && p.status !== 'PARCIAL') continue;
    const contrato = porId.get(p.emprestimo_id);
    if (!contrato) continue;
    const venc = paraDataISO(p.vencimento)!;
    if (venc === hoje) itensHoje.push({ parcela: p, contrato });
    else if (venc > hoje && venc <= limite) {
      proximosValor += p.total_devido;
      proximosQtd += 1;
    }
  }
  itensHoje.sort((a, b) => b.parcela.total_devido - a.parcela.total_devido);

  // Recebimentos por mês (últimos 12; o painel mostra 6 ou 12).
  const mesAtual = mesDe(hoje);
  const meses = Array.from({ length: 12 }, (_, i) => mesDe(adicionarMeses(dataISO(`${mesAtual}-01`), i - 11)));
  const serie = new Map<string, MesRecebido>(meses.map((m) => [m, { mes: m, principal: 0, lucro: 0, recebido: 0 }]));
  let recebidoMes = 0;
  const acumulado = { lucro: 0, recebido: 0 };
  for (const p of pagamentos) {
    if (p.estornado_em) continue;
    const m = p.data_pagamento.slice(0, 7);
    acumulado.lucro += lucroDoPagamento(p);
    acumulado.recebido += p.valor;
    const linha = serie.get(m);
    if (linha) {
      linha.lucro += lucroDoPagamento(p);
      linha.principal += p.principal_pago;
      linha.recebido += p.valor;
    }
    if (m === mesAtual) recebidoMes += p.valor;
  }

  // Previsto: o que ainda vai vencer neste mês (a partir de hoje) e nos 3 próximos.
  const mesesPrevisao = Array.from({ length: 4 }, (_, i) => mesDe(adicionarMeses(dataISO(`${mesAtual}-01`), i)));
  const previsao = new Map(mesesPrevisao.map((m) => [m, 0]));
  // Próximos 7 dias, dia a dia (hoje incluído).
  const dias = Array.from({ length: 7 }, (_, i) => adicionarDias(hoje, i));
  const porDia = new Map(dias.map((d) => [d as string, 0]));
  for (const p of parcelas) {
    if (p.status !== 'EM_ABERTO' && p.status !== 'PARCIAL') continue;
    if (!porId.has(p.emprestimo_id)) continue;
    const venc = paraDataISO(p.vencimento)!;
    if (venc < hoje) continue;
    const m = venc.slice(0, 7);
    if (previsao.has(m)) previsao.set(m, previsao.get(m)! + p.total_devido);
    if (porDia.has(venc)) porDia.set(venc, porDia.get(venc)! + p.total_devido);
  }

  // Dinheiro novo emprestado no mês (acordo não é dinheiro novo; proposta e rejeitado não saíram do caixa).
  const novos = contratos.filter((c) => c.tipo !== 'ACORDO' && !['EM_ANALISE', 'REJEITADO'].includes(c.status) && c.data_emprestimo.startsWith(mesAtual));

  return {
    saldoCaixa: lancamentos.filter((l) => !l.excluido_em).reduce((s, l) => s + (l.tipo === 'ENTRADA' ? l.valor : -l.valor), 0),
    capitalNaRua: ativos.reduce((s, c) => s + c.saldo_principal, 0),
    aReceber: ativos.reduce((s, c) => s + c.total_devido, 0),
    contratosAtivos: ativos.length,
    emAtraso: {
      valor: atrasados.reduce((s, c) => s + c.total_devido, 0),
      contratos: atrasados.length,
      clientes: new Set(atrasados.map((c) => c.cliente_id)).size,
    },
    encargosEmAtraso: ativos.reduce((s, c) => s + c.encargos, 0),
    venceHoje: { valor: itensHoje.reduce((s, i) => s + i.parcela.total_devido, 0), itens: itensHoje },
    proximos7Dias: { valor: proximosValor, quantidade: proximosQtd },
    mes: {
      recebido: recebidoMes,
      lucro: serie.get(mesAtual)!.lucro,
      emprestado: novos.reduce((s, c) => s + c.valor_principal, 0),
      novosContratos: novos.length,
    },
    acumulado,
    serie: [...serie.values()].slice(-6),
    serieAno: [...serie.values()],
    previsao: mesesPrevisao.map((m) => ({ mes: m, valor: previsao.get(m)! })),
    proximosDias: dias.map((d) => ({ data: d, valor: porDia.get(d)! })),
    piores: [...atrasados].sort((a, b) => b.total_devido - a.total_devido || b.dias_atraso - a.dias_atraso).slice(0, 5),
    emAnalise: contratos.filter((c) => c.status === 'EM_ANALISE').length,
  };
}
