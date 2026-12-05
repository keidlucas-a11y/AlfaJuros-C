import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { getSupabase } from '@/lib/supabase';
import { chamarRpc } from '@/features/emprestimos/api';
import { esquemaSituacao } from '@/features/assinatura/acesso';

export type PlanoLiberacao = 'MENSAL' | 'ANUAL' | 'VITALICIO';

/** Tempo de acesso como o administrador escolhe na tela. */
export const TEMPOS_ACESSO: ReadonlyArray<{ valor: PlanoLiberacao; rotulo: string }> = [
  { valor: 'ANUAL', rotulo: '12 meses' },
  { valor: 'VITALICIO', rotulo: 'Vitalício' },
  { valor: 'MENSAL', rotulo: '1 mês' },
];

export const ROTULO_TEMPO: Record<PlanoLiberacao, string> = { ANUAL: '12 meses', VITALICIO: 'Vitalício', MENSAL: '1 mês' };

const esquemaLiberacao = z.object({
  id: z.string(),
  email: z.string(),
  plano: z.enum(['MENSAL', 'ANUAL', 'VITALICIO']),
  valor: z.number(),
  observacao: z.string().nullish(),
  status: z.enum(['PENDENTE', 'APLICADA', 'CANCELADA']),
  criada_em: z.string(),
  aplicada_em: z.string().nullish(),
  nome: z.string().nullish(),
  acesso: esquemaSituacao.nullish(),
});

export type Liberacao = z.infer<typeof esquemaLiberacao>;

const CHAVE_ADMIN = ['eh_admin'] as const;
const CHAVE_LIBERACOES = ['liberacoes'] as const;

/** O app só mostra o menu de administrador se o SERVIDOR disser que é (as RPCs também conferem). */
export function useEhAdmin() {
  return useQuery({
    queryKey: CHAVE_ADMIN,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc('eh_admin');
      if (error) throw error;
      return data === true;
    },
    staleTime: 10 * 60_000,
  });
}

export function useLiberacoes() {
  return useQuery({
    queryKey: CHAVE_LIBERACOES,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc('admin_listar_liberacoes');
      if (error) throw error;
      return z.array(esquemaLiberacao).parse(data);
    },
  });
}

export interface DadosLiberacao {
  email: string;
  plano: PlanoLiberacao;
  valor: number;
  observacao?: string;
}

export function useLiberarAcesso() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: DadosLiberacao) =>
      chamarRpc(
        'admin_liberar_acesso',
        { p_chave: crypto.randomUUID(), p_email: d.email, p_plano: d.plano, p_valor: d.valor, p_observacao: d.observacao ?? '' },
        z.object({ liberacao_id: z.string(), aplicada: z.boolean(), termina_em: z.string().nullish() }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_LIBERACOES }),
  });
}

export function useCancelarLiberacao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      chamarRpc('admin_cancelar_liberacao', { p_chave: crypto.randomUUID(), p_id: id }, z.object({ cancelada: z.string() })),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_LIBERACOES }),
  });
}

/** Situação da conta do comprador, em poucas palavras, para a lista. */
export function situacaoDaLiberacao(l: Liberacao): { texto: string; tom: 'sucesso' | 'alerta' | 'perigo' | 'neutro' } {
  if (l.status === 'CANCELADA') return { texto: 'Cancelada', tom: 'perigo' };
  if (l.status === 'PENDENTE') return { texto: 'Aguardando cadastro', tom: 'alerta' };
  if (!l.acesso) return { texto: 'Conta excluída', tom: 'neutro' };
  if (l.acesso.motivo === 'BLOQUEADA') return { texto: 'Bloqueada', tom: 'perigo' };
  if (l.acesso.motivo === 'VITALICIA') return { texto: 'Ativo · vitalício', tom: 'sucesso' };
  if (l.acesso.tem_acesso) return { texto: 'Ativo', tom: 'sucesso' };
  return { texto: 'Vencido', tom: 'perigo' };
}
