import {
  aplicarPercentual, centavos, deReais, distribuir, doBanco, formatarBRL, multiplicar, parseMoedaBR, paraReais, somar,
} from './dinheiro';

describe('doBanco (valores vindos do Postgres)', () => {
  it('lê string numeric canônica com ponto decimal (bug antigo: safeNumber("1500.50") = 150050)', () => {
    expect(doBanco('1500.50')).toBe(150050);
    expect(doBanco('1500.5')).toBe(150050);
    expect(doBanco('0.29')).toBe(29);
  });
  it('lê número', () => {
    expect(doBanco(1500.5)).toBe(150050);
    expect(doBanco(0.1 + 0.2)).toBe(30);
  });
  it('null, undefined e vazio viram zero', () => {
    expect(doBanco(null)).toBe(0);
    expect(doBanco(undefined)).toBe(0);
    expect(doBanco('')).toBe(0);
  });
  it('recusa formato pt-BR e lixo em vez de inventar um valor', () => {
    expect(() => doBanco('1.500,50')).toThrow();
    expect(() => doBanco('abc')).toThrow();
    expect(() => doBanco({})).toThrow();
  });
});

describe('parseMoedaBR (digitado pelo usuário)', () => {
  it.each([
    ['1.500,50', 150050],
    ['1500,50', 150050],
    ['R$ 1.500,50', 150050],
    ['R$1.234.567,89', 123456789],
    ['1500', 150000],
    ['1.500', 150000],
    ['1500,5', 150050],
    ['1500,', 150000],
    ['0,99', 99],
    ['1500.50', 150050],
    ['1500.5', 150050],
    ['-10,00', -1000],
  ])('%s → %i centavos', (entrada, esperado) => {
    expect(parseMoedaBR(entrada)).toBe(esperado);
  });
  it.each(['', 'abc', '1,2,3', '1.50,00', '12,345', '1.5000'])('"%s" é inválido', (entrada) => {
    expect(parseMoedaBR(entrada)).toBeNull();
  });
});

describe('conversões e operações', () => {
  it('deReais arredonda corretamente casos clássicos de ponto flutuante', () => {
    expect(deReais(1.005)).toBe(101);
    expect(deReais(1.115)).toBe(112);
    expect(deReais(-1.005)).toBe(-101);
  });
  it('paraReais', () => {
    expect(paraReais(centavos(150050))).toBe(1500.5);
  });
  it('centavos recusa fração', () => {
    expect(() => centavos(1.5)).toThrow();
  });
  it('formatarBRL', () => {
    expect(formatarBRL(centavos(150050))).toBe('R$ 1.500,50');
    expect(formatarBRL(centavos(0))).toBe('R$ 0,00');
    expect(formatarBRL(centavos(-990))).toBe('-R$ 9,90');
  });
  it('aplicarPercentual e multiplicar', () => {
    expect(aplicarPercentual(centavos(100000), 35)).toBe(35000);
    expect(aplicarPercentual(centavos(33333), 10)).toBe(3333);
    expect(aplicarPercentual(centavos(5), 50)).toBe(3); // 2,5 → 3 (meio para cima)
    expect(multiplicar(centavos(1000), 7)).toBe(7000);
  });
  it('somar', () => {
    expect(somar(centavos(10), centavos(20), centavos(30))).toBe(60);
  });
});

describe('distribuir (parcelas)', () => {
  it('diferença de centavos vai para a última parcela', () => {
    expect(distribuir(centavos(110000), 3)).toEqual([36666, 36666, 36668]);
    expect(distribuir(centavos(100), 3)).toEqual([33, 33, 34]);
  });
  it('soma das partes é sempre igual ao total', () => {
    for (let total = 0; total < 5000; total += 7) {
      for (let n = 1; n <= 48; n += 5) {
        const partes = distribuir(centavos(total), n);
        expect(partes).toHaveLength(n);
        expect(partes.reduce((a, b) => a + b, 0)).toBe(total);
        expect(partes.every((p) => p >= 0)).toBe(true);
      }
    }
  });
  it('recusa quantidade inválida', () => {
    expect(() => distribuir(centavos(100), 0)).toThrow();
    expect(() => distribuir(centavos(100), 1.5)).toThrow();
  });
});
