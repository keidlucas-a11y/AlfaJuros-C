import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabase } from '@/lib/supabase';

export type EstadoSessao =
  | { estado: 'carregando' }
  | { estado: 'anonimo' }
  | {
      estado: 'logado';
      sessao: Session;
      usuario: User;
      /** Entrou pelo link de "esqueci a senha": precisa criar a nova senha antes de usar o sistema. */
      recuperandoSenha: boolean;
    };

const ContextoSessao = createContext<EstadoSessao | null>(null);

/**
 * Fonte única da sessão: lê a sessão salva pelo Supabase e acompanha login,
 * logout, renovação de token e o link de "redefinir senha".
 */
export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoSessao>({ estado: 'carregando' });
  const clienteQuery = useQueryClient();

  useEffect(() => {
    const supabase = getSupabase();
    let ativo = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!ativo) return;
      setEstado((atual) =>
        atual.estado !== 'carregando'
          ? atual
          : data.session
            ? { estado: 'logado', sessao: data.session, usuario: data.session.user, recuperandoSenha: false }
            : { estado: 'anonimo' },
      );
    });

    const { data } = supabase.auth.onAuthStateChange((evento, sessao) => {
      if (!ativo) return;
      if (evento === 'SIGNED_OUT' || !sessao) {
        // Nada de dados de uma conta pode sobrar na memória para a próxima.
        clienteQuery.clear();
        setEstado({ estado: 'anonimo' });
        return;
      }
      setEstado((atual) => ({
        estado: 'logado',
        sessao,
        usuario: sessao.user,
        recuperandoSenha:
          evento === 'PASSWORD_RECOVERY' || (evento !== 'USER_UPDATED' && atual.estado === 'logado' && atual.recuperandoSenha),
      }));
    });

    return () => {
      ativo = false;
      data.subscription.unsubscribe();
    };
  }, [clienteQuery]);

  return <ContextoSessao.Provider value={estado}>{children}</ContextoSessao.Provider>;
}

export function useSessao(): EstadoSessao {
  const contexto = useContext(ContextoSessao);
  if (!contexto) throw new Error('useSessao precisa estar dentro de <ProvedorSessao>.');
  return contexto;
}

/** Usuário logado (use apenas dentro de rotas protegidas). */
export function useUsuario(): User {
  const sessao = useSessao();
  if (sessao.estado !== 'logado') throw new Error('useUsuario usado fora de uma rota protegida.');
  return sessao.usuario;
}

/** Nome para exibição: o informado no cadastro ou a parte inicial do e-mail. */
export function useNomeUsuario(): string {
  const usuario = useUsuario();
  return useMemo(() => {
    const nome = usuario.user_metadata?.nome;
    if (typeof nome === 'string' && nome.trim()) return nome.trim();
    return (usuario.email ?? '').split('@')[0] ?? '';
  }, [usuario]);
}

export async function sair(): Promise<void> {
  await getSupabase().auth.signOut();
}
