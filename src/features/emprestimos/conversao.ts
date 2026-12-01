import { centavos } from '@/lib/dinheiro';
import { dataISO, paraDataISO } from '@/lib/datas';
import type { ParcelaParaPagamento, RegraAtraso } from '@/lib/juros';
import type { Emprestimo } from './api';
import type { ParcelaSituacao } from './rotulos';

/** Parcela do banco → formato do cálculo em TypeScript (mesmas regras do SQL). */
export function parcelaParaCalculo(p: ParcelaSituacao): ParcelaParaPagamento {
  const saldoJuros = centavos(p.valor_juros - p.pago_juros);
  const saldoPrincipal = centavos(p.valor_principal - p.pago_principal);
  return {
    vencimento: dataISO(paraDataISO(p.vencimento)!),
    vencimentoOriginal: dataISO(paraDataISO(p.vencimento_original)!),
    encargosDesde: paraDataISO(p.encargos_desde),
    encargosAbatidos: centavos(p.encargos_abatidos),
    rolagens: p.rolagens,
    jurosParcela: centavos(p.valor_juros),
    saldoJuros,
    saldoPrincipal,
    saldo: centavos(saldoJuros + saldoPrincipal),
  };
}

export function regraDoContrato(c: Pick<Emprestimo, 'multa_tipo' | 'multa_valor' | 'multa_percentual' | 'juros_atraso_percentual'>): RegraAtraso {
  return {
    multaTipo: c.multa_tipo === 'PERCENTUAL' ? 'PERCENTUAL' : 'VALOR',
    multaValor: centavos(c.multa_valor),
    multaPercentual: Number(c.multa_percentual),
    jurosAtrasoPercentual: Number(c.juros_atraso_percentual),
  };
}
