import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import type { ArgsRpc } from '@/lib/banco.tipos';
import { buscarTodas } from '@/lib/consultas';
import { useRealtime } from '@/lib/realtime';
import { getSupabase } from '@/lib/supabase';
import { useUsuario } from '@/features/auth/sessao';
import { chamarRpc, useInvalidarFinanceiro } from '@/features/emprestimos/api';
import type { Lancamento } from './caixa';

export const CHAVE_CAIXA = ['caixa'] as const;

/** Todos os lançamentos (inclusive excluídos, para o histórico). O saldo é calculado na tela. */
export function useLancamentos() {
  const usuario = useUsuario();
  const cliente = useQueryClient();
  useRealtime('lancamentos_caixa', `owner_id=eq.${usuario.id}`, () => void cliente.invalidateQueries({ queryKey: CHAVE_CAIXA }));
  return useQuery({
    queryKey: [...CHAVE_CAIXA, 'lancamentos'] as const,
    queryFn: () =>
      buscarTodas<Lancamento>(() => getSupabase().from('lancamentos_caixa').select('*').order('data').order('criado_em').order('id')),
  });
}

export function useLancarCaixa() {
  const invalidar = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: (args: ArgsRpc<'lancar_caixa'>) => chamarRpc('lancar_caixa', args, z.object({ lancamento_id: z.string() })),
    onSettled: () => invalidar(),
  });
}

export function useExcluirLancamento() {
  const invalidar = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: (args: ArgsRpc<'excluir_lancamento'>) => chamarRpc('excluir_lancamento', args, z.object({ lancamento_id: z.string() })),
    onSettled: () => invalidar(),
  });
}
