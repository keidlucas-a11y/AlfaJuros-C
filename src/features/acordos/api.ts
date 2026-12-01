import { useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import type { ArgsRpc } from '@/lib/banco.tipos';
import { centavos, type Centavos } from '@/lib/dinheiro';
import type { DataISO } from '@/lib/datas';
import { calcularEncargos } from '@/lib/juros';
import { getSupabase } from '@/lib/supabase';
import { chamarRpc, CHAVES_EMPRESTIMOS, useEmprestimosAoVivo, useInvalidarFinanceiro, type Emprestimo } from '@/features/emprestimos/api';
import { parcelaParaCalculo, regraDoContrato } from '@/features/emprestimos/conversao';
import type { ParcelaSituacao } from '@/features/emprestimos/rotulos';

/** Contratos e parcelas abertas de vários contratos (para montar o acordo). */
export function useContratosParaAcordo(ids: string[]) {
  useEmprestimosAoVivo();
  const ordenados = [...ids].sort();
  return useQuery({
    queryKey: [...CHAVES_EMPRESTIMOS.todos, 'acordo', ordenados] as const,
    enabled: ordenados.length > 0,
    queryFn: async (): Promise<{ contratos: Emprestimo[]; parcelas: ParcelaSituacao[] }> => {
      const [contratos, parcelas] = await Promise.all([
        getSupabase().from('emprestimos').select('*').in('id', ordenados),
        getSupabase().from('parcelas_situacao').select('*').in('emprestimo_id', ordenados).order('numero'),
      ]);
      if (contratos.error) throw contratos.error;
      if (parcelas.error) throw parcelas.error;
      return { contratos: contratos.data, parcelas: parcelas.data };
    },
  });
}

export interface DividaContrato {
  id: string;
  numero: number;
  /** Saldo das parcelas abertas (juros do contrato + principal). */
  saldo: Centavos;
  /** Multa + juros de atraso na data do acordo. */
  encargos: Centavos;
  /** Principal ainda não devolvido. */
  capital: Centavos;
  total: Centavos;
}

/** Dívida atualizada de cada contrato na data — a mesma conta que a RPC `criar_acordo` faz. */
export function dividaNaData(contratos: Emprestimo[], parcelas: ParcelaSituacao[], data: DataISO): DividaContrato[] {
  return contratos.map((c) => {
    const regra = regraDoContrato(c);
    let saldo = 0;
    let encargos = 0;
    let capital = 0;
    for (const p of parcelas) {
      if (p.emprestimo_id !== c.id || (p.status !== 'EM_ABERTO' && p.status !== 'PARCIAL')) continue;
      const base = parcelaParaCalculo(p);
      saldo += base.saldo;
      encargos += calcularEncargos(base, regra, data).total;
      capital += base.saldoPrincipal;
    }
    return {
      id: c.id,
      numero: c.numero,
      saldo: centavos(saldo),
      encargos: centavos(encargos),
      capital: centavos(capital),
      total: centavos(saldo + encargos),
    };
  });
}

const esquemaAcordo = z.object({ emprestimo_id: z.string(), numero: z.number(), divida_original: z.number() });

export function useCriarAcordo() {
  const invalidar = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: (args: ArgsRpc<'criar_acordo'>) => chamarRpc('criar_acordo', args, esquemaAcordo),
    onSettled: () => invalidar(),
  });
}
