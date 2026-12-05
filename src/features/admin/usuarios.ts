import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { getSupabase } from '@/lib/supabase';
import { chamarRpc } from '@/features/emprestimos/api';
import { esquemaSituacao } from '@/features/assinatura/acesso';
import { planoPorId } from '@/features/assinatura/planos';

const esquemaUsuario = z.object({
  id: z.string(),
  email: z.string(),
  nome: z.string().nullish(),
  criado_em: z.string(),
  ultimo_login: z.string().nullish(),
  ultima_atividade: z.string().nullish(),
  telefone: z.string().nullish(),
  admin: z.boolean(),
  status: z.string().nullish(),
  plano: z.enum(['MENSAL', 'ANUAL', 'VITALICIO']).nullish(),
  bloqueada_em: z.string().nullish(),
  bloqueio_motivo: z.string().nullish(),
  acesso: esquemaSituacao,
  clientes: z.number(),
  contratos: z.number(),
  contratos_ativos: z.number(),
});

export type UsuarioPlataforma = z.infer<typeof esquemaUsuario>;

const esquemaDetalhe = z.object({
  pagamentos: z.array(
    z.object({
      tipo: z.string(),
      recebido_em: z.string(),
      resultado: z.string().nullish(),
      erro: z.string().nullish(),
      valor: z.union([z.string(), z.number()]).nullish(),
    }),
  ),
  liberacoes: z.array(
    z.object({
      id: z.string(),
      plano: z.enum(['MENSAL', 'ANUAL', 'VITALICIO']),
      valor: z.number(),
      status: z.enum(['PENDENTE', 'APLICADA', 'CANCELADA']),
      observacao: z.string().nullish(),
      criada_em: z.string(),
    }),
  ),
});

export type DetalheUsuario = z.infer<typeof esquemaDetalhe>;

const CHAVE_USUARIOS = ['admin_usuarios'] as const;

export function useUsuarios() {
  return useQuery({
    queryKey: CHAVE_USUARIOS,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc('admin_listar_usuarios');
      if (error) throw error;
      return z.array(esquemaUsuario).parse(data);
    },
  });
}

export function useDetalheUsuario(id: string | null) {
  return useQuery({
    queryKey: [...CHAVE_USUARIOS, 'detalhe', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc('admin_detalhe_usuario', { p_id: id! });
      if (error) throw error;
      return esquemaDetalhe.parse(data);
    },
  });
}

export function useBloquearUsuario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: { id: string; bloquear: boolean; motivo?: string }) =>
      chamarRpc(
        'admin_bloquear_usuario',
        { p_chave: crypto.randomUUID(), p_id: d.id, p_bloquear: d.bloquear, p_motivo: d.motivo ?? '' },
        z.object({ bloqueada: z.boolean() }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_USUARIOS }),
  });
}

export function useAtualizarUsuarios() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: CHAVE_USUARIOS });
}

// ---------------------------------------------------------------------------
// Regras da tela

export type Grupo = 'PAGANDO' | 'TESTE' | 'VENCIDO' | 'BLOQUEADO';

export const ROTULO_GRUPO: Record<Grupo, string> = {
  PAGANDO: 'Pagando',
  TESTE: 'Em teste',
  VENCIDO: 'Vencidos',
  BLOQUEADO: 'Bloqueados',
};

/** Em que grupo a conta está, pela situação de acesso calculada no servidor. */
export function grupoDoUsuario(u: UsuarioPlataforma): Grupo {
  const m = u.acesso.motivo;
  if (m === 'BLOQUEADA') return 'BLOQUEADO';
  if (m === 'TESTE') return 'TESTE';
  if (u.acesso.tem_acesso) return 'PAGANDO';
  return 'VENCIDO';
}

export function situacaoDoUsuario(u: UsuarioPlataforma): { texto: string; tom: 'sucesso' | 'alerta' | 'perigo' | 'neutro' | 'marca' } {
  switch (u.acesso.motivo) {
    case 'BLOQUEADA':
      return { texto: 'Bloqueada', tom: 'perigo' };
    case 'TESTE':
      return { texto: 'Em teste', tom: 'marca' };
    case 'VITALICIA':
      return { texto: 'Vitalício', tom: 'sucesso' };
    case 'ATIVA':
      return { texto: `Ativo · ${u.plano === 'ANUAL' ? 'Anual' : 'Mensal'}`, tom: 'sucesso' };
    case 'PAGAMENTO_ATRASADO':
      return { texto: 'Renovação atrasada', tom: 'alerta' };
    case 'CANCELADA_NO_FIM':
      return { texto: 'Cancelou (usa até o fim)', tom: 'alerta' };
    case 'TESTE_EXPIRADO':
      return { texto: 'Teste acabou', tom: 'neutro' };
    case 'EXPIRADA':
      return { texto: 'Vencida', tom: 'perigo' };
    case 'CANCELADA':
      return { texto: 'Cancelada', tom: 'perigo' };
    case 'SEM_ASSINATURA':
      return { texto: 'Sem plano', tom: 'neutro' };
  }
}

/** Último sinal de vida da conta: login ou última operação registrada. */
export function ultimoAcesso(u: UsuarioPlataforma): string | null {
  const datas = [u.ultimo_login, u.ultima_atividade].filter((d): d is string => Boolean(d));
  if (datas.length === 0) return null;
  return datas.reduce((a, b) => (Date.parse(a) >= Date.parse(b) ? a : b));
}

/**
 * Receita recorrente por mês (estimada) em centavos: assinaturas Mensal e Anual em dia
 * (o Anual conta 1/12 por mês). Vitalício é pagamento único; administradores não contam.
 */
export function receitaMensal(lista: UsuarioPlataforma[]): number {
  return lista.reduce((soma, u) => {
    if (u.admin || !u.plano || u.plano === 'VITALICIO') return soma;
    if (u.acesso.motivo !== 'ATIVA' && u.acesso.motivo !== 'PAGAMENTO_ATRASADO') return soma;
    const preco = planoPorId(u.plano).preco;
    return soma + (u.plano === 'ANUAL' ? Math.round(preco / 12) : preco);
  }, 0);
}

/**
 * Conta que se cadastrou e ainda não lançou nenhum cliente: o lead mais fácil de recuperar.
 * Administradores e contas bloqueadas ficam de fora.
 */
export function naoComecou(u: UsuarioPlataforma): boolean {
  return !u.admin && u.clientes === 0 && grupoDoUsuario(u) !== 'BLOQUEADO';
}

export type EtapaFunil = { chave: string; rotulo: string; total: number; pct: number };

/**
 * Funil da plataforma: cadastrou → 1º cliente → 1º contrato → assinou (algum plano já
 * ativado, pela Cakto ou liberação manual). Cada etapa em % dos cadastros; admin não conta.
 */
export function funilDeUsuarios(lista: UsuarioPlataforma[]): EtapaFunil[] {
  const contas = lista.filter((u) => !u.admin);
  const base = contas.length;
  const etapa = (chave: string, rotulo: string, total: number): EtapaFunil => ({
    chave,
    rotulo,
    total,
    pct: base === 0 ? 0 : Math.round((total / base) * 100),
  });
  return [
    etapa('cadastro', 'Cadastraram', base),
    etapa('cliente', 'Cadastraram o 1º cliente', contas.filter((u) => u.clientes > 0).length),
    etapa('contrato', 'Criaram o 1º contrato', contas.filter((u) => u.contratos > 0).length),
    etapa('assinou', 'Assinaram', contas.filter((u) => Boolean(u.plano)).length),
  ];
}

const NOMES_EVENTO: Record<string, string> = {
  purchase_approved: 'Compra aprovada',
  purchase_refused: 'Compra recusada',
  subscription_created: 'Assinatura criada',
  subscription_renewed: 'Renovação paga',
  subscription_late: 'Renovação atrasada',
  subscription_late_recovered: 'Atraso pago',
  subscription_renewal_refused: 'Renovação recusada',
  subscription_canceled: 'Assinatura cancelada',
  subscription_cancelled: 'Assinatura cancelada',
  refund: 'Reembolso',
  purchase_refunded: 'Reembolso',
  chargeback: 'Chargeback',
  purchase_chargeback: 'Chargeback',
  pix_gerado: 'Pix gerado',
  boleto_gerado: 'Boleto gerado',
  checkout_abandonment: 'Abandonou o checkout',
};

export const nomeDoEvento = (tipo: string) => NOMES_EVENTO[tipo] ?? tipo;

/** WhatsApp da conta (telefone da empresa nas Configurações). Número sem DDI ganha o 55. */
export function linkWhatsappUsuario(u: UsuarioPlataforma): string | null {
  const digitos = (u.telefone ?? '').replace(/\D/g, '');
  if (digitos.length < 10) return null;
  const numero = digitos.length <= 11 ? `55${digitos}` : digitos;
  const primeiroNome = (u.nome ?? '').trim().split(/\s+/)[0] ?? '';
  const ola = primeiroNome ? `Oi, ${primeiroNome}! ` : 'Oi! ';
  const grupo = grupoDoUsuario(u);
  const texto = naoComecou(u)
    ? `${ola}Aqui é do AlfaJuros. Vi que você criou sua conta mas ainda não cadastrou nenhum cliente. Quer que eu te ajude a lançar os primeiros? Leva 2 minutos e já te mostra quem cobrar no dia.`
    : grupo === 'TESTE' || grupo === 'VENCIDO'
      ? `${ola}Aqui é do AlfaJuros. Vi que você testou o sistema: ficou alguma dúvida? Posso te ajudar a configurar e deixar tudo pronto pra controlar seus empréstimos.`
      : `${ola}Aqui é do AlfaJuros. Tudo certo com o sistema? Se precisar de qualquer coisa, é só me chamar por aqui.`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}
