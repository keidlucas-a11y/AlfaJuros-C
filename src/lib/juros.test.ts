import { centavos, ZERO, type Centavos } from './dinheiro';
import { dataISO } from './datas';
import {
  aplicarTaxa,
  calcularContrato,
  calcularEncargos,
  calcularPagamento,
  ErroPagamento,
  type ParcelaParaPagamento,
  type RegraAtraso,
} from './juros';

const c = (v: number) => centavos(v);
const d = dataISO;

const REGRA_PADRAO: RegraAtraso = {
  multaTipo: 'VALOR',
  multaValor: c(1000),
  multaPercentual: 0,
  jurosAtrasoPercentual: 35,
};

function parcela(extra: Partial<ParcelaParaPagamento> = {}): ParcelaParaPagamento {
  const saldoJuros = extra.saldoJuros ?? c(35000);
  const saldoPrincipal = extra.saldoPrincipal ?? c(100000);
  return {
    vencimento: d('2026-01-10'),
    vencimentoOriginal: d('2026-01-10'),
    encargosDesde: null,
    encargosAbatidos: ZERO,
    rolagens: 0,
    jurosParcela: c(35000),
    saldoJuros,
    saldoPrincipal,
    saldo: centavos(saldoJuros + saldoPrincipal),
    ...extra,
  };
}

describe('aplicarTaxa', () => {
  it('calcula percentuais exatos com arredondamento meio para cima', () => {
    expect(aplicarTaxa(c(100000), 35)).toBe(35000);
    expect(aplicarTaxa(c(145000), 35)).toBe(50750);
    expect(aplicarTaxa(c(1), 50)).toBe(1); // 0,5 centavo → 1
    expect(aplicarTaxa(c(333), 33.3333)).toBe(111);
  });

  it('recusa taxa com mais de 4 casas ou negativa', () => {
    expect(() => aplicarTaxa(c(100), 1.23456)).toThrow(RangeError);
    expect(() => aplicarTaxa(c(100), -1)).toThrow(RangeError);
  });

  it('não perde precisão em valores grandes', () => {
    expect(aplicarTaxa(c(9_000_000_000_000), 12.3456)).toBe(1_111_104_000_000);
  });
});

describe('calcularContrato (taxa fechada)', () => {
  it('R$ 1.000 a 35% = R$ 1.350 em qualquer prazo', () => {
    for (const n of [1, 3, 10]) {
      const contrato = calcularContrato(c(100000), 35, n);
      expect(contrato.total).toBe(135000);
      expect(contrato.juros).toBe(35000);
    }
  });

  it('soma das parcelas == total do contrato, centavos na última', () => {
    const contrato = calcularContrato(c(100000), 35, 3);
    expect(contrato.parcelas.map((p) => p.valor)).toEqual([45000, 45000, 45000]);
    const quebrado = calcularContrato(c(100001), 33.3333, 7);
    const soma = quebrado.parcelas.reduce((a, p) => a + p.valor, 0);
    expect(soma).toBe(quebrado.total);
    expect(quebrado.parcelas.reduce((a, p) => a + p.principal, 0)).toBe(100001);
    expect(quebrado.parcelas.reduce((a, p) => a + p.juros, 0)).toBe(quebrado.juros);
    const ultima = quebrado.parcelas.at(-1)!;
    expect(ultima.valor).toBeGreaterThanOrEqual(quebrado.parcelas[0]!.valor);
  });

  it('recusa valor zero', () => {
    expect(() => calcularContrato(ZERO, 35, 1)).toThrow();
  });
});

describe('calcularEncargos', () => {
  const base = { vencimento: d('2026-01-10'), encargosDesde: null, encargosAbatidos: ZERO, saldo: c(100000) };

  it('sem atraso no dia do vencimento', () => {
    expect(calcularEncargos(base, REGRA_PADRAO, d('2026-01-10')).total).toBe(0);
    expect(calcularEncargos(base, REGRA_PADRAO, d('2026-01-01')).total).toBe(0);
  });

  it('exemplo combinado: R$ 1.000, 45 dias → R$ 1.957,50', () => {
    const e = calcularEncargos(base, REGRA_PADRAO, d('2026-02-24'));
    expect(e.dias).toBe(45);
    expect(e.meses).toBe(1);
    expect(e.multa).toBe(45000);
    expect(e.juros).toBe(50750);
    expect(100000 + e.total).toBe(195750);
  });

  it('29 dias: só multa; 30 dias: primeiro mês de juros', () => {
    expect(calcularEncargos(base, REGRA_PADRAO, d('2026-02-08')).juros).toBe(0);
    const trinta = calcularEncargos(base, REGRA_PADRAO, d('2026-02-09'));
    expect(trinta.dias).toBe(30);
    expect(trinta.juros).toBe(aplicarTaxa(c(130000), 35));
  });

  it('juros compostos: 2º mês incide sobre o total já com os juros do 1º', () => {
    const e = calcularEncargos(base, REGRA_PADRAO, d('2026-03-11')); // 60 dias
    const mes1 = 160000 + aplicarTaxa(c(160000), 35); // 1.600 → 2.160
    const mes2 = mes1 + aplicarTaxa(c(mes1), 35); // 2.160 → 2.916
    expect(e.meses).toBe(2);
    expect(100000 + e.total).toBe(mes2);
    expect(mes2).toBe(291600);
  });

  it('multa percentual: % do saldo por dia', () => {
    const regra: RegraAtraso = { ...REGRA_PADRAO, multaTipo: 'PERCENTUAL', multaPercentual: 1, jurosAtrasoPercentual: 0 };
    const e = calcularEncargos(base, regra, d('2026-01-20'));
    expect(e.multa).toBe(10 * 1000);
    expect(e.juros).toBe(0);
  });

  it('conta a partir da última quitação de encargos e desconta abatimentos (multa primeiro)', () => {
    const e = calcularEncargos({ ...base, encargosDesde: d('2026-01-20'), encargosAbatidos: c(3000) }, REGRA_PADRAO, d('2026-01-25'));
    expect(e.dias).toBe(5);
    expect(e.multaBruta).toBe(5000);
    expect(e.multa).toBe(2000);
  });

  it('parcela quitada não gera encargo', () => {
    expect(calcularEncargos({ ...base, saldo: ZERO }, REGRA_PADRAO, d('2027-01-01')).total).toBe(0);
  });
});

describe('calcularPagamento', () => {
  const emDia = d('2026-01-10');
  const atraso45 = d('2026-02-24');

  it('TOTAL em dia quita a parcela', () => {
    const r = calcularPagamento(parcela(), REGRA_PADRAO, emDia, { modo: 'TOTAL' });
    expect(r.valor).toBe(135000);
    expect(r.jurosContratoPago).toBe(35000);
    expect(r.principalPago).toBe(100000);
    expect(r.depois.quitada).toBe(true);
  });

  it('TOTAL com 45 dias de atraso cobra multa + juros de atraso', () => {
    const r = calcularPagamento(parcela(), REGRA_PADRAO, atraso45, { modo: 'TOTAL' });
    // saldo 1.350 + 450 = 1.800 × 1,35 = 2.430
    expect(r.valor).toBe(243000);
    expect(r.multaPaga).toBe(45000);
    expect(r.jurosAtrasoPago).toBe(63000);
    expect(r.depois.quitada).toBe(true);
  });

  it('isenções zeram a parte isenta e ficam registradas', () => {
    const r = calcularPagamento(parcela(), REGRA_PADRAO, atraso45, { modo: 'TOTAL', isentarMulta: true, isentarJuros: true });
    expect(r.valor).toBe(135000);
    expect(r.multaIsenta).toBe(45000);
    expect(r.jurosIsento).toBe(63000);
  });

  it('TOTAL recusa valor diferente do devido (tela desatualizada)', () => {
    expect(() => calcularPagamento(parcela(), REGRA_PADRAO, atraso45, { modo: 'TOTAL', valor: c(135000) })).toThrow(ErroPagamento);
  });

  it('JUROS (rolagem) em dia: paga os juros, saldo fica, vencimento +1 mês', () => {
    const r = calcularPagamento(parcela(), REGRA_PADRAO, d('2026-01-05'), { modo: 'JUROS' });
    expect(r.valor).toBe(35000);
    expect(r.jurosRolagemPago).toBe(35000);
    expect(r.principalPago).toBe(0);
    expect(r.depois.saldoJuros + r.depois.saldoPrincipal).toBe(135000);
    expect(r.depois.vencimento).toBe('2026-02-10');
    expect(r.depois.rolagens).toBe(1);
  });

  it('JUROS atrasado: cobra encargos + juros e o atraso volta a contar da data do pagamento', () => {
    const r = calcularPagamento(parcela(), REGRA_PADRAO, atraso45, { modo: 'JUROS' });
    expect(r.valor).toBe(45000 + 63000 + 35000);
    expect(r.depois.vencimento).toBe('2026-02-10'); // +1 mês sobre o vencimento atual (Q7)
    expect(r.depois.encargosDesde).toBe('2026-02-24');
    // Sem cobrar de novo o período já pago (B26): no dia seguinte, só 1 dia de multa.
    const depois = calcularEncargos(
      { vencimento: r.depois.vencimento, encargosDesde: r.depois.encargosDesde, encargosAbatidos: r.depois.encargosAbatidos, saldo: c(135000) },
      REGRA_PADRAO,
      d('2026-02-25'),
    );
    expect(depois.total).toBe(1000);
  });

  it('rolagens sucessivas não "escorregam" o dia (31/01 → 28/02 → 31/03)', () => {
    const p = parcela({ vencimento: d('2026-01-31'), vencimentoOriginal: d('2026-01-31') });
    const r1 = calcularPagamento(p, REGRA_PADRAO, d('2026-01-20'), { modo: 'JUROS' });
    expect(r1.depois.vencimento).toBe('2026-02-28');
    const r2 = calcularPagamento({ ...p, vencimento: r1.depois.vencimento, rolagens: r1.depois.rolagens }, REGRA_PADRAO, d('2026-02-20'), {
      modo: 'JUROS',
    });
    expect(r2.depois.vencimento).toBe('2026-03-31');
  });

  it('PARCIAL abate multa → juros de atraso → juros do contrato → principal', () => {
    const r = calcularPagamento(parcela(), REGRA_PADRAO, atraso45, { modo: 'PARCIAL', valor: c(150000) });
    expect(r.multaPaga).toBe(45000);
    expect(r.jurosAtrasoPago).toBe(63000);
    expect(r.jurosContratoPago).toBe(35000);
    expect(r.principalPago).toBe(7000);
    expect(r.depois.saldoPrincipal).toBe(93000);
    expect(r.depois.quitada).toBe(false);
    expect(r.depois.encargosDesde).toBe('2026-02-24');
  });

  it('PARCIAL que só cobre parte da multa acumula abatimento sem mudar a data', () => {
    const r = calcularPagamento(parcela(), REGRA_PADRAO, atraso45, { modo: 'PARCIAL', valor: c(20000) });
    expect(r.multaPaga).toBe(20000);
    expect(r.depois.encargosDesde).toBeNull();
    expect(r.depois.encargosAbatidos).toBe(20000);
    const restante = calcularEncargos(
      { vencimento: d('2026-01-10'), encargosDesde: null, encargosAbatidos: r.depois.encargosAbatidos, saldo: c(135000) },
      REGRA_PADRAO,
      atraso45,
    );
    expect(restante.multa).toBe(25000);
  });

  it('PARCIAL recusa valor acima do devido e valor zero', () => {
    expect(() => calcularPagamento(parcela(), REGRA_PADRAO, emDia, { modo: 'PARCIAL', valor: c(135001) })).toThrow(ErroPagamento);
    expect(() => calcularPagamento(parcela(), REGRA_PADRAO, emDia, { modo: 'PARCIAL', valor: ZERO as Centavos })).toThrow(ErroPagamento);
  });

  it('não aceita pagamento em parcela quitada', () => {
    expect(() =>
      calcularPagamento(parcela({ saldoJuros: ZERO, saldoPrincipal: ZERO }), REGRA_PADRAO, emDia, { modo: 'TOTAL' }),
    ).toThrow(ErroPagamento);
  });
});
