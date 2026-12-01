import { somenteDigitos } from './formatacao';

export interface EnderecoCEP {
  logradouro: string;
  bairro: string;
  cidade: string;
  uf: string;
}

export class ErroCEP extends Error {}

/**
 * Busca o endereço de um CEP no ViaCEP. Retorna null se o CEP não existe;
 * lança ErroCEP se o serviço estiver fora do ar (o formulário continua
 * funcionando: a pessoa digita o endereço à mão).
 */
export async function buscarCEP(cep: string, tempoLimiteMs = 6000): Promise<EnderecoCEP | null> {
  const digitos = somenteDigitos(cep);
  if (digitos.length !== 8) return null;
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), tempoLimiteMs);
  try {
    const resposta = await fetch(`https://viacep.com.br/ws/${digitos}/json/`, { signal: controle.signal });
    if (!resposta.ok) {
      if (resposta.status === 400) return null;
      throw new ErroCEP('Serviço de CEP indisponível.');
    }
    const dados = (await resposta.json()) as Record<string, unknown>;
    if (dados.erro) return null;
    const texto = (v: unknown) => (typeof v === 'string' ? v : '');
    return { logradouro: texto(dados.logradouro), bairro: texto(dados.bairro), cidade: texto(dados.localidade), uf: texto(dados.uf) };
  } catch (erro) {
    if (erro instanceof ErroCEP) throw erro;
    throw new ErroCEP('Não foi possível consultar o CEP agora. Preencha o endereço manualmente.');
  } finally {
    clearTimeout(timer);
  }
}
