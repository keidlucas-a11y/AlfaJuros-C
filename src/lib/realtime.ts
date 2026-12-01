import { useEffect, useRef } from 'react';
import { getSupabase } from './supabase';

/**
 * Escuta mudanças de uma tabela (Supabase Realtime) e chama `aoMudar`.
 *
 * Cuidados que evitam o erro "cannot add postgres_changes callbacks after subscribe()":
 *  - cada montagem usa um canal com nome ÚNICO (o Supabase reaproveita canais de
 *    mesmo nome, e o React monta os componentes duas vezes em desenvolvimento);
 *  - falha no tempo real nunca derruba a tela: os dados continuam vindo pelas
 *    consultas normais (que também se atualizam ao voltar para a aba).
 */
export function useRealtime(tabela: string, filtro: string | null, aoMudar: () => void): void {
  const callback = useRef(aoMudar);
  useEffect(() => {
    callback.current = aoMudar;
  });

  useEffect(() => {
    if (filtro === null) return;
    const supabase = getSupabase();
    let canal: ReturnType<typeof supabase.channel> | null = null;
    try {
      canal = supabase
        .channel(`${tabela}:${filtro}:${crypto.randomUUID()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: tabela, filter: filtro }, () => callback.current())
        .subscribe();
    } catch (erro) {
      console.warn(`Tempo real indisponível para ${tabela}; os dados seguem atualizando pelas consultas.`, erro);
    }
    return () => {
      if (canal) void supabase.removeChannel(canal);
    };
  }, [tabela, filtro]);
}
