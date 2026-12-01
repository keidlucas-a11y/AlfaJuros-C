import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { getSupabase } from '@/lib/supabase';
import { useUsuario } from '@/features/auth/sessao';

export const esquemaSituacao = z.object({
  tem_acesso: z.boolean(),
  motivo: z.enum([
    'TESTE',
    'TESTE_EXPIRADO',
    'ATIVA',
    'VITALICIA',
    'PAGAMENTO_ATRASADO',
    'CANCELADA_NO_FIM',
    'EXPIRADA',
    'CANCELADA',
    'SEM_ASSINATURA',
  ]),
  status: z.string().nullish(),
  plano: z.enum(['MENSAL', 'ANUAL', 'VITALICIO']).nullish(),
  termina_em: z.string().nullish(),
  agora: z.string().nullish(),
});

export type SituacaoAcesso = z.infer<typeof esquemaSituacao>;

export const CHAVE_SITUACAO = ['situacao_acesso'] as const;

/** Dias inteiros que faltam (arredondado para cima: 2h restantes = "1 dia"). */
export function diasRestantes(situacao: SituacaoAcesso): number | null {
  if (!situacao.termina_em) return null;
  const agora = situacao.agora ? Date.parse(situacao.agora) : Date.now();
  return Math.max(0, Math.ceil((Date.parse(situacao.termina_em) - agora) / 86_400_000));
}

/**
 * Situação da assinatura, sempre consultada no SERVIDOR. Atualiza sozinha quando
 * o webhook da Cakto muda a assinatura (realtime) e a cada 5 minutos.
 */
export function useSituacaoAcesso() {
  const usuario = useUsuario();
  const clienteQuery = useQueryClient();

  useEffect(() => {
    const canal = getSupabase()
      .channel(`assinatura-${usuario.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assinaturas', filter: `owner_id=eq.${usuario.id}` }, () =>
        clienteQuery.invalidateQueries({ queryKey: CHAVE_SITUACAO }),
      )
      .subscribe();
    return () => {
      void getSupabase().removeChannel(canal);
    };
  }, [usuario.id, clienteQuery]);

  return useQuery({
    queryKey: CHAVE_SITUACAO,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc('situacao_acesso');
      if (error) throw error;
      return esquemaSituacao.parse(data);
    },
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
}
