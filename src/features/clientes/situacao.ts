/**
 * Situação financeira de cada cliente (para a lista de Clientes): quanto deve, quanto está
 * atrasado, próximo vencimento. Valores em centavos. Só contratos ATIVOS contam como dívida.
 */
import { diferencaEmDias, paraDataISO, type DataISO } from '@/lib/datas';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';
import type { Cliente } from './esquema';

export type SituacaoFinanceira = 'EM_ATRASO' | 'EM_DIA' | 'QUITADO' | 'SEM_EMPRESTIMO';
export type FiltroVencimento = 'QUALQUER' | 'HOJE' | 'AMANHA' | 'SETE' | 'TRINTA';
export type FaixaDivida = 'TODAS' | 'ZERO' | 'ATE_500' | 'ATE_1000' | 'ATE_5000' | 'ACIMA_5000';
export type OrdemClientes = 'NOME' | 'DIVIDA' | 'ATRASO' | 'VENCIMENTO';

export const ROTULO_SITUACAO: Record<SituacaoFinanceira, string> = {
  EM_ATRASO: 'Em atraso',
  EM_DIA: 'Em dia',
  QUITADO: 'Quitado',
  SEM_EMPRESTIMO: 'Sem empréstimo',
};

export const FAIXAS_DIVIDA: { valor: FaixaDivida; rotulo: string; de: number; ate: number }[] = [
  { valor: 'TODAS', rotulo: 'Qualquer valor', de: -Infinity, ate: Infinity },
  { valor: 'ZERO', rotulo: 'Sem dívida', de: 0, ate: 0 },
  { valor: 'ATE_500', rotulo: 'Até R$ 500', de: 1, ate: 50000 },
  { valor: 'ATE_1000', rotulo: 'R$ 500 a R$ 1.000', de: 50001, ate: 100000 },
  { valor: 'ATE_5000', rotulo: 'R$ 1.000 a R$ 5.000', de: 100001, ate: 500000 },
  { valor: 'ACIMA_5000', rotulo: 'Acima de R$ 5.000', de: 500001, ate: Infinity },
];

export interface ClienteComSituacao {
  cliente: Cliente;
  situacao: SituacaoFinanceira;
  contratosAtivos: number;
  /** Devido hoje em contratos ativos (com multa e juros de atraso). */
  emAberto: number;
  /** Devido hoje só das parcelas vencidas. */
  emAtraso: number;
  maiorAtraso: number;
  proximoVencimento: DataISO | null;
  /** Dias até o próximo vencimento (negativo = já venceu). */
  diasParaVencer: number | null;
}

export function situacaoDosClientes(clientes: Cliente[], contratos: ResumoEmprestimo[], parcelas: ParcelaSituacao[], hoje: DataISO): ClienteComSituacao[] {
  const porCliente = new Map<string, ResumoEmprestimo[]>();
  for (const c of contratos) {
    if (['EM_ANALISE', 'REJEITADO'].includes(c.status)) continue;
    const l = porCliente.get(c.cliente_id) ?? [];
    l.push(c);
    porCliente.set(c.cliente_id, l);
  }
  const ativos = new Map(contratos.filter((c) => c.status === 'ATIVO').map((c) => [c.id, c.cliente_id]));
  const atraso = new Map<string, number>();
  const proximo = new Map<string, DataISO>();
  for (const p of parcelas) {
    const clienteId = ativos.get(p.emprestimo_id);
    if (!clienteId || (p.status !== 'EM_ABERTO' && p.status !== 'PARCIAL')) continue;
    const venc = paraDataISO(p.vencimento)!;
    if (venc < hoje) atraso.set(clienteId, (atraso.get(clienteId) ?? 0) + p.total_devido);
    const atual = proximo.get(clienteId);
    if (!atual || venc < atual) proximo.set(clienteId, venc);
  }

  return clientes.map((cliente) => {
    const seus = porCliente.get(cliente.id) ?? [];
    const ativosDele = seus.filter((c) => c.status === 'ATIVO');
    const emAberto = ativosDele.reduce((s, c) => s + c.total_devido, 0);
    const maiorAtraso = ativosDele.reduce((m, c) => Math.max(m, c.dias_atraso), 0);
    const emAtraso = atraso.get(cliente.id) ?? 0;
    const situacao: SituacaoFinanceira =
      seus.length === 0 ? 'SEM_EMPRESTIMO' : ativosDele.length === 0 ? 'QUITADO' : emAtraso > 0 || maiorAtraso > 0 ? 'EM_ATRASO' : 'EM_DIA';
    const prox = proximo.get(cliente.id) ?? null;
    return {
      cliente,
      situacao,
      contratosAtivos: ativosDele.length,
      emAberto,
      emAtraso,
      maiorAtraso,
      proximoVencimento: prox,
      diasParaVencer: prox ? diferencaEmDias(hoje, prox) : null,
    };
  });
}

export function filtrarPorVencimento(itens: ClienteComSituacao[], filtro: FiltroVencimento): ClienteComSituacao[] {
  if (filtro === 'QUALQUER') return itens;
  return itens.filter((i) => {
    const d = i.diasParaVencer;
    if (d === null) return false;
    if (filtro === 'HOJE') return d === 0;
    if (filtro === 'AMANHA') return d === 1;
    return d >= 0 && d <= (filtro === 'SETE' ? 7 : 30);
  });
}

export function filtrarPorDivida(itens: ClienteComSituacao[], faixa: FaixaDivida): ClienteComSituacao[] {
  const f = FAIXAS_DIVIDA.find((x) => x.valor === faixa)!;
  return itens.filter((i) => i.emAberto >= f.de && i.emAberto <= f.ate);
}

export function ordenarClientes(itens: ClienteComSituacao[], ordem: OrdemClientes): ClienteComSituacao[] {
  const nome = (a: ClienteComSituacao, b: ClienteComSituacao) => a.cliente.nome.localeCompare(b.cliente.nome, 'pt-BR');
  const copia = [...itens];
  switch (ordem) {
    case 'NOME':
      return copia.sort(nome);
    case 'DIVIDA':
      return copia.sort((a, b) => b.emAberto - a.emAberto || nome(a, b));
    case 'ATRASO':
      return copia.sort((a, b) => b.maiorAtraso - a.maiorAtraso || b.emAtraso - a.emAtraso || nome(a, b));
    case 'VENCIMENTO':
      // Sem vencimento vai para o fim.
      return copia.sort((a, b) => (a.proximoVencimento ?? '9999').localeCompare(b.proximoVencimento ?? '9999') || nome(a, b));
  }
}

export function resumoClientes(itens: ClienteComSituacao[]) {
  return {
    total: itens.length,
    ativos: itens.filter((i) => i.cliente.status === 'ATIVO').length,
    emAtraso: itens.filter((i) => i.situacao === 'EM_ATRASO').length,
    cobrancaHoje: itens.filter((i) => i.diasParaVencer === 0).length,
    totalEmAberto: itens.reduce((s, i) => s + i.emAberto, 0),
    totalEmAtraso: itens.reduce((s, i) => s + i.emAtraso, 0),
  };
}
