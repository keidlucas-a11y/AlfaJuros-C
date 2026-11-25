import { gerarVencimentos } from './cronograma';
import { dataISO } from './datas';

describe('gerarVencimentos', () => {
  it('mensal a partir de 31/01 não pula fevereiro nem escorrega o dia', () => {
    expect(gerarVencimentos(dataISO('2026-01-31'), 4, 'MENSAL')).toEqual([
      '2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30',
    ]);
  });
  it('semanal, quinzenal e diária', () => {
    expect(gerarVencimentos(dataISO('2026-12-28'), 2, 'SEMANAL')).toEqual(['2026-12-28', '2027-01-04']);
    expect(gerarVencimentos(dataISO('2026-02-20'), 2, 'QUINZENAL')).toEqual(['2026-02-20', '2026-03-07']);
    expect(gerarVencimentos(dataISO('2026-02-28'), 2, 'DIARIO')).toEqual(['2026-02-28', '2026-03-01']);
  });
  it('recusa quantidade inválida', () => {
    expect(() => gerarVencimentos(dataISO('2026-01-01'), 0, 'MENSAL')).toThrow();
  });
});
