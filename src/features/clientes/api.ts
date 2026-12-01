import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { codigoDoErro, ErroDeNegocio } from '@/lib/erros';
import { useRealtime } from '@/lib/realtime';
import { getSupabase } from '@/lib/supabase';
import { useUsuario } from '@/features/auth/sessao';
import { paraBanco, type Cliente, type FormCliente } from './esquema';

export const CHAVES_CLIENTES = {
  todos: ['clientes'] as const,
  lista: ['clientes', 'lista'] as const,
  um: (id: string) => ['clientes', 'um', id] as const,
};

/** Mantém as telas de clientes em dia quando algo muda (outra aba, outro aparelho). */
export function useClientesAoVivo() {
  const usuario = useUsuario();
  const cliente = useQueryClient();
  useRealtime('clientes', `owner_id=eq.${usuario.id}`, () => {
    void cliente.invalidateQueries({ queryKey: CHAVES_CLIENTES.todos });
  });
}

export function useListaClientes() {
  useClientesAoVivo();
  return useQuery({
    queryKey: CHAVES_CLIENTES.lista,
    queryFn: async (): Promise<Cliente[]> => {
      const { data, error } = await getSupabase().from('clientes').select('*').order('nome');
      if (error) throw error;
      return data;
    },
  });
}

export function useCliente(id: string) {
  useClientesAoVivo();
  return useQuery({
    queryKey: CHAVES_CLIENTES.um(id),
    queryFn: async (): Promise<Cliente | null> => {
      const { data, error } = await getSupabase().from('clientes').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** Erros de gravação de cliente com mensagem específica. */
export class ErroCliente extends ErroDeNegocio {}

function traduzir(erro: unknown): never {
  const codigo = codigoDoErro(erro);
  const mensagem = String((erro as { message?: string })?.message ?? '');
  if (codigo === '23505' && mensagem.includes('cpf')) throw new ErroCliente('Já existe um cliente com este CPF.');
  if (codigo === '23503') throw new ErroCliente('Este cliente tem empréstimos ou vendas registrados e não pode ser excluído. Marque-o como inativo.');
  throw erro;
}

export function useSalvarCliente() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dados }: { id?: string; dados: FormCliente }): Promise<Cliente> => {
      const linha = paraBanco(dados);
      const consulta = id
        ? getSupabase().from('clientes').update(linha).eq('id', id).select().single()
        : getSupabase().from('clientes').insert(linha).select().single();
      const { data, error } = await consulta;
      if (error) traduzir(error);
      return data!;
    },
    onSuccess: (salvo) => {
      cliente.setQueryData(CHAVES_CLIENTES.um(salvo.id), salvo);
      void cliente.invalidateQueries({ queryKey: CHAVES_CLIENTES.lista });
    },
  });
}

export function useExcluirCliente() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error, count } = await getSupabase().from('clientes').delete({ count: 'exact' }).eq('id', id);
      if (error) traduzir(error);
      if (count === 0) throw new ErroCliente('Cliente não encontrado (talvez já tenha sido excluído).');
    },
    onSuccess: (_r, id) => {
      cliente.removeQueries({ queryKey: CHAVES_CLIENTES.um(id) });
      void cliente.invalidateQueries({ queryKey: CHAVES_CLIENTES.lista });
    },
  });
}
