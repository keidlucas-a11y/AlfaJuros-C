import {
  adicionarDias, adicionarMeses, dataDoInstante, dataISO, diferencaEmDias, ehDataISOValida, formatarDataBR,
  formatarDataHoraBR, hoje, paraDataISO,
} from './datas';

describe('hoje() no fuso de São Paulo (os testes rodam com TZ=UTC)', () => {
  it('entre 21h e 23h59 no Brasil continua sendo o mesmo dia (bug do toISOString)', () => {
    // 24/11/2026 21:00 em Brasília = 25/11/2026 00:00 UTC
    expect(hoje(new Date('2026-11-25T00:00:00Z'))).toBe('2026-11-24');
    // 24/11/2026 23:59:59 em Brasília
    expect(hoje(new Date('2026-11-25T02:59:59Z'))).toBe('2026-11-24');
    // 25/11/2026 00:00 em Brasília
    expect(hoje(new Date('2026-11-25T03:00:00Z'))).toBe('2026-11-25');
  });
  it('virada de ano às 22h do dia 31/12', () => {
    expect(hoje(new Date('2027-01-01T01:00:00Z'))).toBe('2026-12-31');
  });
  it('dataDoInstante converte timestamps do banco', () => {
    expect(dataDoInstante('2026-11-25T01:30:00Z')).toBe('2026-11-24');
    expect(dataDoInstante('2026-11-25T01:30:00-03:00')).toBe('2026-11-25');
  });
});

describe('paraDataISO', () => {
  it.each([
    ['2026-11-24', '2026-11-24'],
    ['24/11/2026', '2026-11-24'],
    ['1/2/2026', '2026-02-01'],
    ['2026-11-24T10:00:00', '2026-11-24'],
    ['2026-11-25T01:00:00Z', '2026-11-24'],
    ['2026-11-25T01:00:00+00:00', '2026-11-24'],
  ])('%s → %s', (entrada, esperado) => {
    expect(paraDataISO(entrada)).toBe(esperado);
  });
  it.each(['', '2026-02-30', '31/02/2026', 'ontem', null, 123])('%s → null', (entrada) => {
    expect(paraDataISO(entrada)).toBeNull();
  });
});

describe('adicionarMeses (fim de mês)', () => {
  it.each([
    ['2026-01-31', 1, '2026-02-28'],
    ['2028-01-31', 1, '2028-02-29'],
    ['2026-01-31', 2, '2026-03-31'],
    ['2026-03-31', 1, '2026-04-30'],
    ['2026-01-15', 1, '2026-02-15'],
    ['2026-12-10', 1, '2027-01-10'],
    ['2026-11-30', 3, '2027-02-28'],
    ['2026-03-31', -1, '2026-02-28'],
    ['2026-01-31', 13, '2027-02-28'],
  ])('%s + %i mês(es) = %s', (data, meses, esperado) => {
    expect(adicionarMeses(dataISO(data), meses)).toBe(esperado);
  });
});

describe('dias', () => {
  it('adicionarDias cruza meses e anos bissextos', () => {
    expect(adicionarDias(dataISO('2028-02-28'), 1)).toBe('2028-02-29');
    expect(adicionarDias(dataISO('2026-12-31'), 1)).toBe('2027-01-01');
    expect(adicionarDias(dataISO('2026-03-01'), -1)).toBe('2026-02-28');
  });
  it('diferencaEmDias é exata', () => {
    expect(diferencaEmDias(dataISO('2026-01-01'), dataISO('2026-12-31'))).toBe(364);
    expect(diferencaEmDias(dataISO('2026-11-24'), dataISO('2026-11-20'))).toBe(-4);
    expect(diferencaEmDias(dataISO('2026-10-17'), dataISO('2026-10-19'))).toBe(2);
  });
});

describe('validação e formatação', () => {
  it('ehDataISOValida', () => {
    expect(ehDataISOValida('2028-02-29')).toBe(true);
    expect(ehDataISOValida('2026-02-29')).toBe(false);
    expect(ehDataISOValida('2026-13-01')).toBe(false);
  });
  it('formatarDataBR', () => {
    expect(formatarDataBR(dataISO('2026-02-05'))).toBe('05/02/2026');
  });
  it('formatarDataHoraBR usa o horário de Brasília', () => {
    expect(formatarDataHoraBR('2026-11-25T01:30:00Z')).toBe('24/11/2026 22:30');
  });
});
