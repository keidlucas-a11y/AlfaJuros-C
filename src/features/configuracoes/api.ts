import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Linha } from '@/lib/banco.tipos';
import { getSupabase } from '@/lib/supabase';
import { useUsuario } from '@/features/auth/sessao';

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

type AtualizacaoConfiguracoes = Partial<
  Pick<
    Configuracoes,
    | 'taxa_juros_padrao'
    | 'multa_tipo_padrao'
    | 'multa_valor_padrao'
    | 'multa_percentual_padrao'
    | 'juros_atraso_padrao'
    | 'empresa_nome'
    | 'empresa_documento'
    | 'empresa_endereco'
    | 'empresa_telefone'
    | 'empresa_email'
    | 'pix'
    | 'usar_caixa'
  >
>;

/** O Caixa está ligado? (padrão: sim; enquanto carrega também conta como sim, para nada piscar). */
export function useUsarCaixa(): boolean {
  const cfg = useConfiguracoes();
  return cfg.data?.usar_caixa !== false;
}

export function useSalvarConfiguracoes() {
  const usuario = useUsuario();
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: async (dados: AtualizacaoConfiguracoes) => {
      const { error } = await getSupabase().from('configuracoes').update(dados).eq('owner_id', usuario.id);
      if (error) throw error;
    },
    onSettled: () => cliente.invalidateQueries({ queryKey: CHAVE_CONFIGURACOES }),
  });
}
