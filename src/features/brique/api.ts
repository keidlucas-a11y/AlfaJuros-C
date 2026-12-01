import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import type { ArgsRpc } from '@/lib/banco.tipos';
import { buscarTodas } from '@/lib/consultas';
import { useRealtime } from '@/lib/realtime';
import { getSupabase } from '@/lib/supabase';
import { useUsuario } from '@/features/auth/sessao';
import { chamarRpc, useInvalidarFinanceiro } from '@/features/emprestimos/api';
import type { ParcelaBrique, Produto, Venda } from './brique';

export const CHAVE_BRIQUE = ['brique'] as const;

/** Produtos, vendas e parcelas de uma vez (volume pequeno; a tela cruza os dados). */
export function useBrique() {
  const usuario = useUsuario();
  const cliente = useQueryClient();
  const atualizar = () => void cliente.invalidateQueries({ queryKey: CHAVE_BRIQUE });
  const filtro = `owner_id=eq.${usuario.id}`;
  useRealtime('brique_produtos', filtro, atualizar);
  useRealtime('brique_vendas', filtro, atualizar);
  useRealtime('brique_parcelas', filtro, atualizar);
  return useQuery({
    queryKey: CHAVE_BRIQUE,
    queryFn: async () => {
      const sb = getSupabase();
      const [produtos, vendas, parcelas] = await Promise.all([
        buscarTodas<Produto>(() => sb.from('brique_produtos').select('*').order('codigo', { ascending: false })),
        buscarTodas<Venda>(() => sb.from('brique_vendas').select('*').order('data_venda', { ascending: false }).order('criado_em', { ascending: false })),
        buscarTodas<ParcelaBrique>(() => sb.from('brique_parcelas').select('*').order('vencimento').order('numero')),
      ]);
      return { produtos, vendas, parcelas };
    },
  });
}

function useInvalidar() {
  const cliente = useQueryClient();
  const financeiro = useInvalidarFinanceiro();
  return () => Promise.all([cliente.invalidateQueries({ queryKey: CHAVE_BRIQUE }), financeiro()]);
}

export function useCriarProduto() {
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (args: ArgsRpc<'criar_produto_brique'>) => chamarRpc('criar_produto_brique', args, z.object({ produto_id: z.string(), codigo: z.number() })),
    onSettled: () => invalidar(),
  });
}

export function useVenderProduto() {
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (args: ArgsRpc<'vender_brique'>) => chamarRpc('vender_brique', args, z.object({ venda_id: z.string(), valor_total: z.number() })),
    onSettled: () => invalidar(),
  });
}

export function useReceberParcela() {
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (args: ArgsRpc<'receber_brique'>) =>
      chamarRpc('receber_brique', args, z.object({ recebimento_id: z.string(), parcela_quitada: z.boolean() })),
    onSettled: () => invalidar(),
  });
}
