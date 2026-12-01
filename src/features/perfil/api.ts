import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Linha } from '@/lib/banco.tipos';
import { getSupabase } from '@/lib/supabase';
import { useUsuario } from '@/features/auth/sessao';

export type Perfil = Linha<'perfis'>;
const CHAVE_PERFIL = ['perfil'] as const;

export function usePerfil() {
  const usuario = useUsuario();
  return useQuery({
    queryKey: CHAVE_PERFIL,
    queryFn: async (): Promise<Perfil | null> => {
      const { data, error } = await getSupabase().from('perfis').select('*').eq('id', usuario.id).maybeSingle();
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60_000,
  });
}

/** Salva nome e avatar. O nome vai também para a conta (é o que aparece na saudação e no menu). */
export function useSalvarPerfil() {
  const usuario = useUsuario();
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: async ({ nome, avatar }: { nome: string; avatar: string | null }) => {
      const { error } = await getSupabase().from('perfis').update({ nome, avatar }).eq('id', usuario.id);
      if (error) throw error;
      if (nome !== (usuario.user_metadata?.nome ?? '')) {
        const r = await getSupabase().auth.updateUser({ data: { nome } });
        if (r.error) throw r.error;
      }
    },
    onSettled: () => cliente.invalidateQueries({ queryKey: CHAVE_PERFIL }),
  });
}

export class SenhaAtualErrada extends Error {
  constructor() {
    super('A senha atual não confere.');
  }
}

/** Troca a senha confirmando a atual antes (evita troca num aparelho esquecido aberto). */
export async function trocarSenha(email: string, atual: string, nova: string) {
  const conferir = await getSupabase().auth.signInWithPassword({ email, password: atual });
  if (conferir.error) throw new SenhaAtualErrada();
  const { error } = await getSupabase().auth.updateUser({ password: nova });
  if (error) throw error;
}

/** Encerra a sessão em todos os aparelhos (inclusive este). */
export async function sairDeTodos() {
  const { error } = await getSupabase().auth.signOut({ scope: 'global' });
  if (error) throw error;
}
