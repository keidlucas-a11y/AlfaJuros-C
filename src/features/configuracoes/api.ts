import { useQuery } from '@tanstack/react-query';
import type { Linha } from '@/lib/banco.tipos';
import { getSupabase } from '@/lib/supabase';

export type Configuracoes = Linha<'configuracoes'>;

export const CHAVE_CONFIGURACOES = ['configuracoes'] as const;

/** Padrões da conta (taxa, multa, dados da empresa). Criados no cadastro. */
export function useConfiguracoes() {
  return useQuery({
    queryKey: CHAVE_CONFIGURACOES,
    queryFn: async (): Promise<Configuracoes | null> => {
      const { data, error } = await getSupabase().from('configuracoes').select('*').maybeSingle();
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60_000,
  });
}
