import { z } from 'zod';
import type { Linha, NovaLinha } from '@/lib/banco.tipos';
import { centavos, type Centavos } from '@/lib/dinheiro';
import { mascaraCEP, mascaraCPF, mascaraTelefone, somenteDigitos, validarCPF, validarTelefone } from '@/lib/formatacao';
import { capitalizarNome } from '@/lib/texto';

export type Cliente = Linha<'clientes'>;

export const UFS = [
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR',
  'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
] as const;

export const STATUS_CLIENTE = { ATIVO: 'Ativo', INATIVO: 'Inativo', BLOQUEADO: 'Bloqueado' } as const;
export const RISCO_CLIENTE = { BAIXO: 'Baixo', MEDIO: 'Médio', ALTO: 'Alto' } as const;
export const ESTADOS_CIVIS = ['Solteiro(a)', 'Casado(a)', 'União estável', 'Divorciado(a)', 'Viúvo(a)'] as const;
export const GENEROS = ['Feminino', 'Masculino', 'Outro'] as const;

const textoOpcional = (max: number) => z.string().trim().max(max, `Use no máximo ${max} caracteres.`);

const referencia = z.object({
  nome: textoOpcional(120),
  parentesco: textoOpcional(60),
  telefone: z.string().refine((t) => t.trim() === '' || validarTelefone(t), 'Telefone inválido.'),
});

/** Formulário do cliente: os campos ficam como o usuário vê (com máscara). */
export const esquemaCliente = z.object({
  nome: z.string().trim().min(2, 'Informe o nome completo.').max(150, 'Nome longo demais.'),
  cpf: z.string().refine((t) => somenteDigitos(t) === '' || validarCPF(t), 'CPF inválido.'),
  rg: textoOpcional(30),
  data_nascimento: z
    .string()
    .refine((d) => d === '' || (/^\d{4}-\d{2}-\d{2}$/.test(d) && d > '1900-01-01' && d < new Date().toISOString().slice(0, 10)), 'Data inválida.'),
  genero: textoOpcional(30),
  estado_civil: textoOpcional(30),
  profissao: textoOpcional(80),
  renda_mensal: z.number().int().nonnegative(),
  nome_mae: textoOpcional(150),
  nome_pai: textoOpcional(150),
  telefone: z.string().refine((t) => somenteDigitos(t) === '' || validarTelefone(t), 'Telefone inválido (DDD + número).'),
  whatsapp: z.string().refine((t) => somenteDigitos(t) === '' || validarTelefone(t), 'WhatsApp inválido (DDD + número).'),
  email: z.string().trim().max(254).refine((e) => e === '' || z.email().safeParse(e).success, 'E-mail inválido.'),
  cep: z.string().refine((t) => somenteDigitos(t) === '' || somenteDigitos(t).length === 8, 'CEP inválido.'),
  logradouro: textoOpcional(150),
  numero: textoOpcional(20),
  complemento: textoOpcional(80),
  bairro: textoOpcional(80),
  cidade: textoOpcional(80),
  uf: z.union([z.literal(''), z.enum(UFS)]),
  banco: textoOpcional(60),
  agencia: textoOpcional(20),
  conta: textoOpcional(30),
  chave_pix: textoOpcional(120),
  limite_credito: z.number().int().nonnegative(),
  score: z.number({ error: 'Informe um número de 0 a 1000.' }).int().min(0, 'Mínimo 0.').max(1000, 'Máximo 1000.'),
  risco: z.enum(['BAIXO', 'MEDIO', 'ALTO']),
  status: z.enum(['ATIVO', 'INATIVO', 'BLOQUEADO']),
  referencia_comercial: textoOpcional(300),
  observacoes: textoOpcional(2000),
  referencias: z.array(referencia).max(10),
});

export type FormCliente = z.infer<typeof esquemaCliente>;

export const CLIENTE_VAZIO: FormCliente = {
  nome: '', cpf: '', rg: '', data_nascimento: '', genero: '', estado_civil: '', profissao: '', renda_mensal: 0,
  nome_mae: '', nome_pai: '', telefone: '', whatsapp: '', email: '', cep: '', logradouro: '', numero: '',
  complemento: '', bairro: '', cidade: '', uf: '', banco: '', agencia: '', conta: '', chave_pix: '',
  limite_credito: 0, score: 500, risco: 'MEDIO', status: 'ATIVO', referencia_comercial: '', observacoes: '', referencias: [],
};

const vazioParaNulo = (t: string) => (t.trim() === '' ? null : t.trim());
const digitosOuNulo = (t: string) => {
  const d = somenteDigitos(t);
  return d === '' ? null : d;
};

interface ReferenciaBanco {
  nome?: unknown;
  parentesco?: unknown;
  telefone?: unknown;
}

/** Formulário → linha do banco (sem máscaras, vazio vira NULL). */
export function paraBanco(f: FormCliente): Omit<NovaLinha<'clientes'>, 'owner_id'> {
  return {
    nome: capitalizarNome(f.nome),
    cpf: digitosOuNulo(f.cpf),
    rg: vazioParaNulo(f.rg),
    data_nascimento: f.data_nascimento || null,
    genero: vazioParaNulo(f.genero),
    estado_civil: vazioParaNulo(f.estado_civil),
    profissao: vazioParaNulo(f.profissao),
    renda_mensal: f.renda_mensal,
    nome_mae: f.nome_mae.trim() ? capitalizarNome(f.nome_mae) : null,
    nome_pai: f.nome_pai.trim() ? capitalizarNome(f.nome_pai) : null,
    telefone: digitosOuNulo(f.telefone),
    whatsapp: digitosOuNulo(f.whatsapp),
    email: f.email.trim() ? f.email.trim().toLowerCase() : null,
    cep: digitosOuNulo(f.cep),
    logradouro: vazioParaNulo(f.logradouro),
    numero: vazioParaNulo(f.numero),
    complemento: vazioParaNulo(f.complemento),
    bairro: vazioParaNulo(f.bairro),
    cidade: vazioParaNulo(f.cidade),
    uf: f.uf || null,
    banco: vazioParaNulo(f.banco),
    agencia: vazioParaNulo(f.agencia),
    conta: vazioParaNulo(f.conta),
    chave_pix: vazioParaNulo(f.chave_pix),
    limite_credito: f.limite_credito,
    score: f.score,
    risco: f.risco,
    status: f.status,
    referencia_comercial: vazioParaNulo(f.referencia_comercial),
    observacoes: vazioParaNulo(f.observacoes),
    referencias: f.referencias
      .filter((r) => r.nome.trim() || r.telefone.trim())
      .map((r) => ({ nome: r.nome.trim(), parentesco: r.parentesco.trim(), telefone: somenteDigitos(r.telefone) })),
  };
}

/** Linha do banco → formulário (com máscaras). */
export function paraFormulario(c: Cliente): FormCliente {
  const t = (v: string | null) => v ?? '';
  const refs = Array.isArray(c.referencias) ? (c.referencias as ReferenciaBanco[]) : [];
  return {
    nome: c.nome,
    cpf: c.cpf ? mascaraCPF(c.cpf) : '',
    rg: t(c.rg),
    data_nascimento: t(c.data_nascimento),
    genero: t(c.genero),
    estado_civil: t(c.estado_civil),
    profissao: t(c.profissao),
    renda_mensal: c.renda_mensal,
    nome_mae: t(c.nome_mae),
    nome_pai: t(c.nome_pai),
    telefone: c.telefone ? mascaraTelefone(c.telefone) : '',
    whatsapp: c.whatsapp ? mascaraTelefone(c.whatsapp) : '',
    email: t(c.email),
    cep: c.cep ? mascaraCEP(c.cep) : '',
    logradouro: t(c.logradouro),
    numero: t(c.numero),
    complemento: t(c.complemento),
    bairro: t(c.bairro),
    cidade: t(c.cidade),
    uf: (UFS as readonly string[]).includes(c.uf ?? '') ? (c.uf as FormCliente['uf']) : '',
    banco: t(c.banco),
    agencia: t(c.agencia),
    conta: t(c.conta),
    chave_pix: t(c.chave_pix),
    limite_credito: c.limite_credito,
    score: c.score,
    risco: c.risco as FormCliente['risco'],
    status: c.status as FormCliente['status'],
    referencia_comercial: t(c.referencia_comercial),
    observacoes: t(c.observacoes),
    referencias: refs.map((r) => ({
      nome: typeof r.nome === 'string' ? r.nome : '',
      parentesco: typeof r.parentesco === 'string' ? r.parentesco : '',
      telefone: typeof r.telefone === 'string' ? mascaraTelefone(r.telefone) : '',
    })),
  };
}

export const centavosDe = (v: number): Centavos => centavos(v);

/** Endereço em uma linha: "Rua X, 123 – Bairro, Cidade/UF". */
export function enderecoResumido(c: Pick<Cliente, 'logradouro' | 'numero' | 'complemento' | 'bairro' | 'cidade' | 'uf'>): string {
  const rua = [c.logradouro, c.numero].filter(Boolean).join(', ');
  const local = [c.cidade, c.uf].filter(Boolean).join('/');
  return [[rua, c.complemento].filter(Boolean).join(' '), c.bairro, local].filter(Boolean).join(' – ');
}
