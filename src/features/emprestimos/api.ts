import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import type { ArgsRpc, Database, Linha } from '@/lib/banco.tipos';
import { buscarTodas } from '@/lib/consultas';
import { useRealtime } from '@/lib/realtime';
import { getSupabase } from '@/lib/supabase';
import { useUsuario } from '@/features/auth/sessao';
import type { ParcelaSituacao, ResumoEmprestimo } from './rotulos';

export type Emprestimo = Linha<'emprestimos'>;
export type Pagamento = Linha<'pagamentos'>;

export const CHAVES_EMPRESTIMOS = {
  todos: ['emprestimos'] as const,
  resumos: ['emprestimos', 'resumos'] as const,
  doCliente: (clienteId: string) => ['emprestimos', 'cliente', clienteId] as const,
  um: (id: string) => ['emprestimos', 'um', id] as const,
  parcelas: (id: string) => ['emprestimos', 'parcelas', id] as const,
  pagamentos: (id: string) => ['emprestimos', 'pagamentos', id] as const,
};

/** Qualquer mudança em contratos, parcelas ou pagamentos atualiza as telas de empréstimo. */
export function useEmprestimosAoVivo() {
  const usuario = useUsuario();
  const cliente = useQueryClient();
  const atualizar = () => void cliente.invalidateQueries({ queryKey: CHAVES_EMPRESTIMOS.todos });
  const filtro = `owner_id=eq.${usuario.id}`;
  useRealtime('emprestimos', filtro, atualizar);
  useRealtime('parcelas', filtro, atualizar);
  useRealtime('pagamentos', filtro, atualizar);
}

export function useResumosEmprestimos() {
  useEmprestimosAoVivo();
  return useQuery({
    queryKey: CHAVES_EMPRESTIMOS.resumos,
    queryFn: () =>
      buscarTodas<ResumoEmprestimo>(() => getSupabase().from('emprestimos_resumo').select('*').order('numero', { ascending: false })),
  });
}

export function useResumosDoCliente(clienteId: string) {
  useEmprestimosAoVivo();
  return useQuery({
    queryKey: CHAVES_EMPRESTIMOS.doCliente(clienteId),
    queryFn: async (): Promise<ResumoEmprestimo[]> => {
      const { data, error } = await getSupabase()
        .from('emprestimos_resumo')
        .select('*')
        .eq('cliente_id', clienteId)
        .order('numero', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function useEmprestimo(id: string) {
  useEmprestimosAoVivo();
  return useQuery({
    queryKey: CHAVES_EMPRESTIMOS.um(id),
    queryFn: async () => {
      const { data, error } = await getSupabase().from('emprestimos_resumo').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const contrato = await getSupabase().from('emprestimos').select('*').eq('id', id).single();
      if (contrato.error) throw contrato.error;
      return { resumo: data, contrato: contrato.data };
    },
  });
}

export function useParcelas(emprestimoId: string) {
  return useQuery({
    queryKey: CHAVES_EMPRESTIMOS.parcelas(emprestimoId),
    queryFn: async (): Promise<ParcelaSituacao[]> => {
      const { data, error } = await getSupabase().from('parcelas_situacao').select('*').eq('emprestimo_id', emprestimoId).order('numero');
      if (error) throw error;
      return data;
    },
  });
}

export function usePagamentos(emprestimoId: string) {
  return useQuery({
    queryKey: CHAVES_EMPRESTIMOS.pagamentos(emprestimoId),
    queryFn: async (): Promise<Pagamento[]> => {
      const { data, error } = await getSupabase()
        .from('pagamentos')
        .select('*')
        .eq('emprestimo_id', emprestimoId)
        .order('criado_em', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

/** Todos os pagamentos da conta (painel e relatórios filtram estornos e período). */
export function usePagamentosTodos() {
  useEmprestimosAoVivo();
  return useQuery({
    queryKey: [...CHAVES_EMPRESTIMOS.todos, 'pagamentos-todos'] as const,
    queryFn: () => buscarTodas<Pagamento>(() => getSupabase().from('pagamentos').select('*').order('data_pagamento').order('id')),
  });
}

// ---------------------------------------------------------------------------
// Operações (RPCs)

type Funcoes = Database['public']['Functions'];

/** Chama uma RPC e valida a resposta. */
export async function chamarRpc<F extends keyof Funcoes, T>(nome: F, args: ArgsRpc<F>, esquema: z.ZodType<T>): Promise<T> {
  const { data, error } = await getSupabase().rpc(nome, args as never);
  if (error) throw error;
  return esquema.parse(data);
}

/** Depois de qualquer operação com dinheiro: tudo que mostra saldo é recarregado. */
function useInvalidarFinanceiro() {
  const cliente = useQueryClient();
  return () =>
    Promise.all([
      cliente.invalidateQueries({ queryKey: CHAVES_EMPRESTIMOS.todos }),
      cliente.invalidateQueries({ queryKey: ['caixa'] }),
      cliente.invalidateQueries({ queryKey: ['painel'] }),
    ]);
}

export const esquemaCriado = z.object({ emprestimo_id: z.string(), numero: z.number() });

export function useCriarEmprestimo() {
  const invalidar = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: (args: ArgsRpc<'criar_emprestimo'>) => chamarRpc('criar_emprestimo', args, esquemaCriado),
    onSuccess: () => invalidar(),
  });
}

const esquemaPagamento = z.object({
  pagamento_id: z.string(),
  recibo: z.number(),
  valor: z.number(),
  parcela_quitada: z.boolean(),
  contrato_quitado: z.boolean().optional(),
  vencimento: z.string(),
});
export type ResultadoPagamentoBanco = z.infer<typeof esquemaPagamento>;

export function useRegistrarPagamento() {
  const invalidar = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: (args: ArgsRpc<'registrar_pagamento'>) => chamarRpc('registrar_pagamento', args, esquemaPagamento),
    onSettled: () => invalidar(),
  });
}

export function useQuitarContrato() {
  const invalidar = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: (args: ArgsRpc<'quitar_contrato'>) =>
      chamarRpc('quitar_contrato', args, z.object({ valor: z.number(), pagamentos: z.array(esquemaPagamento.partial()) })),
    onSettled: () => invalidar(),
  });
}

export function useEstornarPagamento() {
  const invalidar = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: (args: ArgsRpc<'estornar_pagamento'>) => chamarRpc('estornar_pagamento', args, z.object({ pagamento_id: z.string() })),
    onSettled: () => invalidar(),
  });
}

const esquemaId = z.object({ emprestimo_id: z.string() });

/** Contrato cadastrado com 0%: informa o lucro (o cliente continua pagando o mesmo total). */
export function useDefinirLucro() {
  const invalidar = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: (args: ArgsRpc<'definir_lucro_emprestimo'>) =>
      chamarRpc(
        'definir_lucro_emprestimo',
        args,
        z.object({ valor_principal: z.number(), valor_juros: z.number(), taxa_juros: z.coerce.number(), lucro_ja_recebido: z.number() }).partial(),
      ),
    onSettled: () => invalidar(),
  });
}

export function useOperacaoContrato<F extends 'baixar_perda' | 'excluir_emprestimo' | 'aprovar_emprestimo' | 'rejeitar_emprestimo'>(nome: F) {
  const invalidar = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: (args: ArgsRpc<F>) => chamarRpc(nome, args, esquemaId),
    onSettled: () => invalidar(),
  });
}

export { useInvalidarFinanceiro };
