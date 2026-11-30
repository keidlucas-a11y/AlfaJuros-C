import type { BancoLocal } from './bancoLocal';

export const chave = () => crypto.randomUUID();

export interface ParcelaBanco {
  id: string;
  numero: number;
  vencimento: string;
  vencimento_original: string;
  valor: number;
  valor_principal: number;
  valor_juros: number;
  pago_principal: number;
  pago_juros: number;
  encargos_desde: string | null;
  encargos_abatidos: number;
  rolagens: number;
  status: string;
}

export async function criarCliente(b: BancoLocal, usuario: string, nome = 'Cliente Teste'): Promise<string> {
  const [linha] = await b.consultar<{ id: string }>(usuario, 'INSERT INTO clientes (nome) VALUES ($1) RETURNING id', [nome]);
  return linha!.id;
}

export interface OpcoesEmprestimo {
  valor?: number;
  taxa?: number;
  parcelas?: number;
  periodicidade?: string;
  data?: string;
  primeiroVencimento?: string;
  extra?: Record<string, unknown>;
}

export async function criarEmprestimo(
  b: BancoLocal,
  usuario: string,
  clienteId: string,
  o: OpcoesEmprestimo = {},
): Promise<{ emprestimo_id: string; numero: number }> {
  return b.rpc(usuario, 'criar_emprestimo', {
    p_chave: chave(),
    p_cliente_id: clienteId,
    p_valor: o.valor ?? 100000,
    p_taxa: o.taxa ?? 35,
    p_quantidade_parcelas: o.parcelas ?? 1,
    p_periodicidade: o.periodicidade ?? 'MENSAL',
    p_data_emprestimo: o.data ?? '2025-01-10',
    p_primeiro_vencimento: o.primeiroVencimento ?? '2025-02-10',
    ...o.extra,
  });
}

export async function parcelas(b: BancoLocal, usuario: string, emprestimoId: string): Promise<ParcelaBanco[]> {
  return b.consultar<ParcelaBanco>(
    usuario,
    `SELECT id, numero, vencimento::text, vencimento_original::text, valor, valor_principal, valor_juros,
            pago_principal, pago_juros, encargos_desde::text, encargos_abatidos, rolagens, status
     FROM parcelas WHERE emprestimo_id = $1 ORDER BY numero`,
    [emprestimoId],
  );
}

export async function statusEmprestimo(b: BancoLocal, usuario: string, emprestimoId: string): Promise<string> {
  const [linha] = await b.consultar<{ status: string }>(usuario, 'SELECT status FROM emprestimos WHERE id = $1', [emprestimoId]);
  return linha!.status;
}

export async function saldoCaixa(b: BancoLocal, usuario: string): Promise<number> {
  const [linha] = await b.consultar<{ saldo: number }>(
    usuario,
    `SELECT coalesce(sum(CASE WHEN tipo = 'ENTRADA' THEN valor ELSE -valor END), 0)::bigint AS saldo
     FROM lancamentos_caixa WHERE excluido_em IS NULL`,
  );
  return Number(linha!.saldo);
}

export async function pagar(
  b: BancoLocal,
  usuario: string,
  parcelaId: string,
  modo: 'TOTAL' | 'JUROS' | 'PARCIAL',
  data: string,
  extra: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  return b.rpc(usuario, 'registrar_pagamento', {
    p_chave: chave(),
    p_parcela_id: parcelaId,
    p_modo: modo,
    p_forma: 'PIX',
    p_data: data,
    ...extra,
  });
}
