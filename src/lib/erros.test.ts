import { codigoDoErro, mensagemDeErro } from './erros';

describe('mensagemDeErro', () => {
  it('traduz erros do login', () => {
    expect(mensagemDeErro({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toBe('E-mail ou senha incorretos.');
    expect(mensagemDeErro({ code: 'email_not_confirmed' })).toMatch(/Confirme seu e-mail/);
  });

  it('usa a mensagem em português das RPCs', () => {
    const erro = { code: 'P0001', message: 'O valor devido mudou. Confira o novo valor e tente de novo.', hint: 'VALOR_DIVERGENTE' };
    expect(mensagemDeErro(erro)).toBe(erro.message);
    expect(codigoDoErro(erro)).toBe('VALOR_DIVERGENTE');
  });

  it('nunca mostra mensagem técnica em inglês', () => {
    expect(mensagemDeErro({ code: 'XX000', message: 'internal error at line 4' })).toBe('Não foi possível concluir. Tente de novo.');
    expect(mensagemDeErro({ code: '42501', message: 'permission denied for table clientes' })).toBe('Você não tem permissão para esta ação.');
  });

  it('reconhece falta de internet', () => {
    expect(mensagemDeErro(new TypeError('Failed to fetch'))).toMatch(/Sem conexão/);
    expect(mensagemDeErro({ name: 'AuthRetryableFetchError', message: '' })).toMatch(/Sem conexão/);
  });
});
