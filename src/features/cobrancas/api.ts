import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Database, Linha } from '@/lib/banco.tipos';
import { buscarTodas } from '@/lib/consultas';
import { useRealtime } from '@/lib/realtime';
import { getSupabase } from '@/lib/supabase';
import { useUsuario } from '@/features/auth/sessao';
import { CHAVES_EMPRESTIMOS, useEmprestimosAoVivo } from '@/features/emprestimos/api';
import type { ParcelaSituacao } from '@/features/emprestimos/rotulos';
import { MODELOS_PADRAO, type CategoriaModelo, type Modelo } from './mensagens';

export type RegistroCobranca = Linha<'cobranca_registros'>;
type NovoRegistro = Database['public']['Tables']['cobranca_registros']['Insert'];

const CHAVES = {
  registros: ['cobrancas', 'registros'] as const,
  modelos: ['cobrancas', 'modelos'] as const,
};

/** Todas as parcelas em aberto (a fila de cobrança filtra por contrato ativo). */
export function useParcelasAbertas() {
  useEmprestimosAoVivo();
  return useQuery({
    queryKey: [...CHAVES_EMPRESTIMOS.todos, 'parcelas-abertas'] as const,
    queryFn: () =>
      buscarTodas<ParcelaSituacao>(() =>
        getSupabase().from('parcelas_situacao').select('*').in('status', ['EM_ABERTO', 'PARCIAL']).order('vencimento').order('id'),
      ),
  });
}

export function useRegistrosCobranca() {
  const usuario = useUsuario();
  const cliente = useQueryClient();
  useRealtime('cobranca_registros', `owner_id=eq.${usuario.id}`, () => void cliente.invalidateQueries({ queryKey: CHAVES.registros }));
  return useQuery({
    queryKey: CHAVES.registros,
    queryFn: async (): Promise<RegistroCobranca[]> => {
      const { data, error } = await getSupabase().from('cobranca_registros').select('*').order('criado_em', { ascending: false }).limit(500);
      if (error) throw error;
      return data;
    },
  });
}

export function useRegistrarCobranca() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: async (registro: NovoRegistro) => {
      const { error } = await getSupabase().from('cobranca_registros').insert(registro);
      if (error) throw error;
    },
    onSettled: () => cliente.invalidateQueries({ queryKey: CHAVES.registros }),
  });
}

/** Modelos do usuário; enquanto ele não personalizar uma categoria, vale o modelo pronto dela. */
export function useModelos() {
  return useQuery({
    queryKey: CHAVES.modelos,
    queryFn: async (): Promise<Modelo[]> => {
      const { data, error } = await getSupabase().from('cobranca_modelos').select('*').eq('ativo', true).order('nome');
      if (error) throw error;
      const proprios: Modelo[] = data.map((m) => ({ id: m.id, nome: m.nome, categoria: m.categoria as CategoriaModelo, mensagem: m.mensagem }));
      const categoriasProprias = new Set(proprios.map((m) => m.categoria));
      return [...MODELOS_PADRAO.filter((m) => !categoriasProprias.has(m.categoria)), ...proprios];
    },
  });
}

export function useSalvarModelo() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: async (m: Modelo) => {
      const linha = { nome: m.nome.trim(), categoria: m.categoria, mensagem: m.mensagem };
      const { error } = m.padrao || !m.id
        ? await getSupabase().from('cobranca_modelos').insert(linha)
        : await getSupabase().from('cobranca_modelos').update(linha).eq('id', m.id);
      if (error) throw error;
    },
    onSettled: () => cliente.invalidateQueries({ queryKey: CHAVES.modelos }),
  });
}

/** Desativa o modelo (fica no banco, some da lista; a categoria volta ao modelo pronto). */
export function useDesativarModelo() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await getSupabase().from('cobranca_modelos').update({ ativo: false }).eq('id', id);
      if (error) throw error;
    },
    onSettled: () => cliente.invalidateQueries({ queryKey: CHAVES.modelos }),
  });
}
