import type { LinhaView } from '@/lib/banco.tipos';

export type ResumoEmprestimo = LinhaView<'emprestimos_resumo'>;
export type ParcelaSituacao = LinhaView<'parcelas_situacao'>;

type Tom = 'neutro' | 'marca' | 'sucesso' | 'alerta' | 'perigo';

export const STATUS_EMPRESTIMO: Record<string, { rotulo: string; tom: Tom }> = {
  EM_ANALISE: { rotulo: 'Em análise', tom: 'marca' },
  ATIVO: { rotulo: 'Ativo', tom: 'sucesso' },
  QUITADO: { rotulo: 'Quitado', tom: 'neutro' },
  RENEGOCIADO: { rotulo: 'Renegociado', tom: 'neutro' },
  PERDA: { rotulo: 'Perda', tom: 'perigo' },
  REJEITADO: { rotulo: 'Rejeitado', tom: 'neutro' },
};

export const FORMAS_PAGAMENTO = [
  { valor: 'PIX', rotulo: 'PIX' },
  { valor: 'DINHEIRO', rotulo: 'Dinheiro' },
  { valor: 'TRANSFERENCIA', rotulo: 'Transferência' },
  { valor: 'DEBITO', rotulo: 'Cartão de débito' },
  { valor: 'CREDITO', rotulo: 'Cartão de crédito' },
  { valor: 'BOLETO', rotulo: 'Boleto' },
  { valor: 'OUTRO', rotulo: 'Outro' },
] as const;

export type FormaPagamento = (typeof FORMAS_PAGAMENTO)[number]['valor'];

export const ROTULO_FORMA: Record<string, string> = Object.fromEntries(FORMAS_PAGAMENTO.map((f) => [f.valor, f.rotulo]));

/** Situação "de cobrança" do contrato para a lista: em dia, atrasado, vence hoje… */
export function situacaoContrato(r: Pick<ResumoEmprestimo, 'status' | 'parcelas_atrasadas' | 'dias_atraso' | 'proximo_vencimento'>, hoje: string): {
  rotulo: string;
  tom: Tom;
} {
  if (r.status !== 'ATIVO') return STATUS_EMPRESTIMO[r.status] ?? { rotulo: r.status, tom: 'neutro' };
  if (r.parcelas_atrasadas > 0) return { rotulo: r.dias_atraso === 1 ? '1 dia de atraso' : `${r.dias_atraso} dias de atraso`, tom: 'perigo' };
  if (r.proximo_vencimento === hoje) return { rotulo: 'Vence hoje', tom: 'alerta' };
  return { rotulo: 'Em dia', tom: 'sucesso' };
}

/** "Contrato nº 12" / "Acordo nº 13" */
export function nomeContrato(r: { numero: number; tipo: string }): string {
  return `${r.tipo === 'ACORDO' ? 'Acordo' : 'Contrato'} nº ${r.numero}`;
}
