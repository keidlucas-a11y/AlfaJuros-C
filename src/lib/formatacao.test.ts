import {
  formatarPercentual, mascaraCEP, mascaraCPF, mascaraTelefone, telefoneParaWhatsApp, validarCPF, validarTelefone,
} from './formatacao';

describe('CPF', () => {
  it('máscara progressiva', () => {
    expect(mascaraCPF('123')).toBe('123');
    expect(mascaraCPF('1234')).toBe('123.4');
    expect(mascaraCPF('1234567')).toBe('123.456.7');
    expect(mascaraCPF('1234567890')).toBe('123.456.789-0');
    expect(mascaraCPF('12345678909')).toBe('123.456.789-09');
    expect(mascaraCPF('123.456.789-0999')).toBe('123.456.789-09');
  });
  it('validação', () => {
    expect(validarCPF('529.982.247-25')).toBe(true);
    expect(validarCPF('52998224725')).toBe(true);
    expect(validarCPF('529.982.247-24')).toBe(false);
    expect(validarCPF('111.111.111-11')).toBe(false);
    expect(validarCPF('00000000000')).toBe(false);
    expect(validarCPF('123')).toBe(false);
  });
});

describe('telefone', () => {
  it('máscara', () => {
    expect(mascaraTelefone('')).toBe('');
    expect(mascaraTelefone('11')).toBe('(11');
    expect(mascaraTelefone('119123')).toBe('(11) 9123');
    expect(mascaraTelefone('1191234567')).toBe('(11) 9123-4567');
    expect(mascaraTelefone('11912345678')).toBe('(11) 91234-5678');
  });
  it('validação e WhatsApp', () => {
    expect(validarTelefone('(11) 91234-5678')).toBe(true);
    expect(validarTelefone('1234')).toBe(false);
    expect(telefoneParaWhatsApp('(11) 91234-5678')).toBe('5511912345678');
    expect(telefoneParaWhatsApp('5511912345678')).toBe('5511912345678');
    expect(telefoneParaWhatsApp('123')).toBeNull();
  });
});

describe('outros', () => {
  it('CEP', () => {
    expect(mascaraCEP('01310100')).toBe('01310-100');
    expect(mascaraCEP('01310')).toBe('01310');
  });
  it('percentual', () => {
    expect(formatarPercentual(35)).toBe('35%');
    expect(formatarPercentual(2.5)).toBe('2,5%');
  });
});

describe('percentual', () => {
  it('lê percentuais em pt-BR com até 4 casas', async () => {
    const { parsePercentualBR, percentualParaCampo } = await import('./formatacao');
    expect(parsePercentualBR('35')).toBe(35);
    expect(parsePercentualBR('2,75%')).toBe(2.75);
    expect(parsePercentualBR(' 0,1234 ')).toBe(0.1234);
    expect(parsePercentualBR('1,23456')).toBeNull();
    expect(parsePercentualBR('abc')).toBeNull();
    expect(parsePercentualBR('')).toBeNull();
    expect(percentualParaCampo(2.5)).toBe('2,5');
    expect(percentualParaCampo(1000)).toBe('1000');
  });
});
