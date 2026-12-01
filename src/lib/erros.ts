/**
 * Converte qualquer erro (Supabase Auth, PostgREST/RPC, rede) numa mensagem em
 * português pronta para a tela, e expõe o código estável (HINT das RPCs) para
 * quem precisa reagir a um erro específico.
 */

/** Erro de regra de negócio do próprio app: a mensagem já é para a tela. */
export class ErroDeNegocio extends Error {
  override name = 'ErroDeNegocio';
}

interface ErroComCampos {
  message?: unknown;
  code?: unknown;
  hint?: unknown;
  details?: unknown;
  status?: unknown;
  name?: unknown;
}

/** Erros do Supabase Auth (campo `code`). */
const ERROS_AUTH: Record<string, string> = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  email_not_confirmed: 'Confirme seu e-mail antes de entrar. Procure a mensagem que enviamos (veja também o spam).',
  user_already_exists: 'Já existe uma conta com este e-mail. Entre ou recupere a senha.',
  email_exists: 'Já existe uma conta com este e-mail. Entre ou recupere a senha.',
  weak_password: 'Senha fraca. Use pelo menos 8 caracteres, com letras e números.',
  same_password: 'A nova senha precisa ser diferente da atual.',
  over_email_send_rate_limit: 'Muitos e-mails enviados em pouco tempo. Aguarde alguns minutos e tente de novo.',
  over_request_rate_limit: 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.',
  email_address_invalid: 'E-mail inválido.',
  signup_disabled: 'Novos cadastros estão desativados no momento.',
  session_not_found: 'Sua sessão expirou. Entre novamente.',
  refresh_token_not_found: 'Sua sessão expirou. Entre novamente.',
  otp_expired: 'O link expirou ou já foi usado. Peça um novo.',
  user_not_found: 'Conta não encontrada.',
};

const SEM_CONEXAO = 'Sem conexão com o servidor. Verifique sua internet e tente de novo.';

function campos(erro: unknown): ErroComCampos {
  return erro && typeof erro === 'object' ? (erro as ErroComCampos) : {};
}

/** Código estável do erro: HINT das RPCs (ex.: VALOR_DIVERGENTE) ou código do Auth. */
export function codigoDoErro(erro: unknown): string | null {
  const { hint, code } = campos(erro);
  if (typeof hint === 'string' && /^[A-Z_]+$/.test(hint)) return hint;
  if (typeof code === 'string') return code;
  return null;
}

export function ehErroDeRede(erro: unknown): boolean {
  const { message, name } = campos(erro);
  const texto = typeof message === 'string' ? message : '';
  return (
    name === 'AuthRetryableFetchError' ||
    (erro instanceof TypeError && /fetch|network|Load failed/i.test(texto)) ||
    /Failed to fetch|NetworkError|Load failed/i.test(texto)
  );
}

export function mensagemDeErro(erro: unknown, padrao = 'Não foi possível concluir. Tente de novo.'): string {
  if (!erro) return padrao;
  if (typeof erro === 'string') return erro;
  if (erro instanceof ErroDeNegocio) return erro.message;
  if (ehErroDeRede(erro)) return SEM_CONEXAO;

  const { code, message, hint } = campos(erro);
  if (typeof code === 'string' && ERROS_AUTH[code]) return ERROS_AUTH[code];

  // Erros de regra das nossas RPCs já vêm em português (ERRCODE P0001 ou 28000).
  if ((code === 'P0001' || code === '28000') && typeof message === 'string') return message;
  if (code === '42501') return 'Você não tem permissão para esta ação.';
  if (code === '23505') return 'Já existe um registro com estes dados.';
  if (code === '23503') return 'Este registro está ligado a outros e não pode ser alterado assim.';
  if (code === '23514') return 'Algum valor informado é inválido.';
  if (code === 'PGRST301' || code === 'PGRST303') return ERROS_AUTH.session_not_found!;
  if (typeof hint === 'string' && hint === 'SEM_ACESSO' && typeof message === 'string') return message;

  return padrao;
}
