import { z } from 'zod';

const email = z
  .string()
  .trim()
  .min(1, 'Informe o e-mail.')
  .max(254, 'E-mail longo demais.')
  .email('E-mail inválido.')
  .transform((v) => v.toLowerCase());

export const senhaNova = z
  .string()
  .min(8, 'Use pelo menos 8 caracteres.')
  .max(72, 'Use no máximo 72 caracteres.')
  .regex(/[A-Za-zÀ-ÿ]/, 'Inclua pelo menos uma letra.')
  .regex(/\d/, 'Inclua pelo menos um número.');

export const esquemaEntrar = z.object({
  email,
  senha: z.string().min(1, 'Informe a senha.'),
});

export const esquemaCadastro = z
  .object({
    nome: z.string().trim().min(2, 'Informe seu nome.').max(120, 'Nome longo demais.'),
    email,
    senha: senhaNova,
    confirmacao: z.string(),
  })
  .refine((d) => d.senha === d.confirmacao, { path: ['confirmacao'], message: 'As senhas não conferem.' });

export const esquemaRecuperar = z.object({ email });

export const esquemaRedefinir = z
  .object({ senha: senhaNova, confirmacao: z.string() })
  .refine((d) => d.senha === d.confirmacao, { path: ['confirmacao'], message: 'As senhas não conferem.' });

export type DadosEntrar = z.infer<typeof esquemaEntrar>;
export type DadosCadastro = z.input<typeof esquemaCadastro>;
export type DadosRecuperar = z.infer<typeof esquemaRecuperar>;
export type DadosRedefinir = z.infer<typeof esquemaRedefinir>;

/** Força da senha de 0 a 4, para a barrinha do cadastro. */
export function forcaSenha(senha: string): 0 | 1 | 2 | 3 | 4 {
  if (!senha) return 0;
  let pontos = 0;
  if (senha.length >= 8) pontos++;
  if (senha.length >= 12) pontos++;
  if (/[a-zà-ÿ]/.test(senha) && /[A-ZÀ-Ý]/.test(senha)) pontos++;
  if (/\d/.test(senha) && /[^A-Za-zÀ-ÿ0-9]/.test(senha)) pontos++;
  return Math.min(4, Math.max(1, pontos)) as 1 | 2 | 3 | 4;
}
