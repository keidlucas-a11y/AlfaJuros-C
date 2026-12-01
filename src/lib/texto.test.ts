import { capitalizarNome, iniciais, normalizarBusca } from './texto';
import { buscarCEP, ErroCEP } from './viacep';

it('normalizarBusca ignora acentos, caixa e espaços', () => {
  expect(normalizarBusca('  JOÃO   Conceição ')).toBe('joao conceicao');
});

it('capitalizarNome', () => {
  expect(capitalizarNome('  maria  DA silva ')).toBe('Maria da Silva');
  expect(capitalizarNome('josé dos santos e souza')).toBe('José dos Santos e Souza');
});

it('iniciais', () => {
  expect(iniciais('Maria da Silva')).toBe('MS');
  expect(iniciais('Lucas')).toBe('L');
});

describe('buscarCEP', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('devolve o endereço', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' }))),
    );
    expect(await buscarCEP('01001-000')).toEqual({ logradouro: 'Praça da Sé', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP' });
  });

  it('CEP inexistente → null; incompleto nem consulta', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ erro: 'true' })));
    vi.stubGlobal('fetch', fetch);
    expect(await buscarCEP('99999999')).toBeNull();
    expect(await buscarCEP('123')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('serviço fora do ar → ErroCEP com mensagem em português', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(buscarCEP('01001000')).rejects.toBeInstanceOf(ErroCEP);
  });
});
