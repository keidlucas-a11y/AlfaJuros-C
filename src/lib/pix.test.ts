import { crc16, gerarPixCopiaECola, lerConfigPix, normalizarChavePix, validarChavePix } from './pix';

/** Lê os campos de um BR Code (id + tamanho + valor). */
function campos(codigo: string): Record<string, string> {
  const r: Record<string, string> = {};
  for (let i = 0; i < codigo.length; ) {
    const id = codigo.slice(i, i + 2);
    const tam = Number(codigo.slice(i + 2, i + 4));
    r[id] = codigo.slice(i + 4, i + 4 + tam);
    i += 4 + tam;
  }
  return r;
}

describe('PIX copia e cola', () => {
  it('CRC16-CCITT: vetor padrão e exemplo do manual do Banco Central', () => {
    expect(crc16('123456789')).toBe('29B1');
    const exemplo =
      '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
    expect(crc16(exemplo)).toBe('1D3D');
  });

  it('monta os campos certos, com valor, nome sem acento e CRC válido', () => {
    const c = gerarPixCopiaECola({ tipo: 'TELEFONE', chave: '(11) 91234-5678', nome: 'João Empréstimos Ltda — Filial Centro', cidade: 'São Paulo', valor: 79500, txid: 'AJ5-P1' })!;
    const f = campos(c);
    expect(f['00']).toBe('01');
    expect(campos(f['26']!)).toEqual({ '00': 'br.gov.bcb.pix', '01': '+5511912345678' });
    expect(f['53']).toBe('986');
    expect(f['54']).toBe('795.00');
    expect(f['58']).toBe('BR');
    expect(f['59']).toBe('JOAO EMPRESTIMOS LTDA FIL');
    expect(f['60']).toBe('SAO PAULO');
    expect(campos(f['62']!)).toEqual({ '05': 'AJ5P1' });
    expect(c.slice(-4)).toBe(crc16(c.slice(0, -4)));
  });

  it('sem valor o campo 54 não vai; sem chave/nome/cidade não gera', () => {
    expect(campos(gerarPixCopiaECola({ tipo: 'EMAIL', chave: 'A@B.COM', nome: 'Ana', cidade: 'Rio' })!)['54']).toBeUndefined();
    expect(gerarPixCopiaECola({ tipo: 'EMAIL', chave: '', nome: 'Ana', cidade: 'Rio' })).toBeNull();
    expect(gerarPixCopiaECola({ tipo: 'EMAIL', chave: 'a@b.com', nome: '', cidade: 'Rio' })).toBeNull();
  });

  it('normaliza e valida cada tipo de chave', () => {
    expect(normalizarChavePix('CPF', '123.456.789-09')).toBe('12345678909');
    expect(normalizarChavePix('TELEFONE', '+55 11 91234-5678')).toBe('+5511912345678');
    expect(normalizarChavePix('EMAIL', ' Ana@Email.COM ')).toBe('ana@email.com');
    expect(validarChavePix('CPF', '123')).toMatch(/11 dígitos/);
    expect(validarChavePix('CNPJ', '12.345.678/0001-90')).toBeNull();
    expect(validarChavePix('ALEATORIA', '123e4567-e12b-12d1-a456-426655440000')).toBeNull();
    expect(validarChavePix(undefined, 'x')).toMatch(/tipo/);
  });

  it('lê a configuração salva com segurança', () => {
    expect(lerConfigPix(null)).toEqual({});
    expect(lerConfigPix({ tipo: 'XYZ', chave: 1, cidade: 'Rio' })).toEqual({ tipo: undefined, chave: undefined, nome_recebedor: undefined, cidade: 'Rio' });
  });
});
