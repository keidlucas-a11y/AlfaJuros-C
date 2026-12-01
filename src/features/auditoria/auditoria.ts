/**
 * Histórico (auditoria): o banco grava cada mudança (antes → depois) com o nome da
 * operação. Aqui agrupamos as linhas de uma mesma operação (mesma transação = mesmo
 * instante + mesma operação) e escrevemos um resumo em português.
 */
import type { Linha } from '@/lib/banco.tipos';
import { formatarDataBR, paraDataISO } from '@/lib/datas';
import { centavos, formatarBRL } from '@/lib/dinheiro';
import { normalizarBusca } from '@/lib/texto';

export type RegistroAuditoria = Linha<'auditoria'>;
type Dados = Record<string, unknown>;

export type Categoria = 'DINHEIRO' | 'CONTRATOS' | 'CLIENTES' | 'BRIQUE' | 'SISTEMA';

export interface Evento {
  chave: string;
  quando: string;
  operacao: string | null;
  categoria: Categoria;
  titulo: string;
  detalhe: string | null;
  /** Link para o contrato/cliente envolvido. */
  link: string | null;
  registros: RegistroAuditoria[];
}

const NOMES_OPERACAO: Record<string, { titulo: string; categoria: Categoria }> = {
  criar_emprestimo: { titulo: 'Empréstimo criado', categoria: 'CONTRATOS' },
  aprovar_emprestimo: { titulo: 'Proposta aprovada', categoria: 'CONTRATOS' },
  rejeitar_emprestimo: { titulo: 'Proposta rejeitada', categoria: 'CONTRATOS' },
  registrar_pagamento: { titulo: 'Pagamento recebido', categoria: 'DINHEIRO' },
  quitar_contrato: { titulo: 'Contrato quitado', categoria: 'DINHEIRO' },
  estornar_pagamento: { titulo: 'Pagamento estornado', categoria: 'DINHEIRO' },
  criar_acordo: { titulo: 'Acordo fechado', categoria: 'CONTRATOS' },
  baixar_perda: { titulo: 'Contrato baixado como perda', categoria: 'CONTRATOS' },
  excluir_emprestimo: { titulo: 'Contrato excluído', categoria: 'CONTRATOS' },
  lancar_caixa: { titulo: 'Lançamento no caixa', categoria: 'DINHEIRO' },
  excluir_lancamento: { titulo: 'Lançamento do caixa excluído', categoria: 'DINHEIRO' },
  criar_produto_brique: { titulo: 'Compra no brique', categoria: 'BRIQUE' },
  vender_brique: { titulo: 'Venda no brique', categoria: 'BRIQUE' },
  receber_brique: { titulo: 'Parcela do brique recebida', categoria: 'BRIQUE' },
};

export const ROTULO_CATEGORIA: Record<Categoria, string> = {
  DINHEIRO: 'Dinheiro',
  CONTRATOS: 'Contratos',
  CLIENTES: 'Clientes',
  BRIQUE: 'Brique',
  SISTEMA: 'Configurações',
};

/** Nomes amigáveis dos campos mais comuns. */
const CAMPOS: Record<string, string> = {
  nome: 'Nome',
  cpf: 'CPF',
  telefone: 'Telefone',
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  status: 'Situação',
  limite_credito: 'Limite de crédito',
  observacoes: 'Observações',
  numero: 'Número',
  valor: 'Valor',
  valor_principal: 'Principal',
  valor_juros: 'Juros',
  valor_total: 'Total',
  taxa_juros: 'Taxa (%)',
  quantidade_parcelas: 'Parcelas',
  vencimento: 'Vencimento',
  pago_principal: 'Principal pago',
  pago_juros: 'Juros pagos',
  desconto: 'Desconto',
  entrada: 'Entrada',
  data: 'Data',
  data_pagamento: 'Data do pagamento',
  descricao: 'Descrição',
  categoria: 'Categoria',
  forma: 'Forma',
  estornado_em: 'Estornado em',
  estorno_motivo: 'Motivo do estorno',
  excluido_em: 'Excluído em',
  excluido_motivo: 'Motivo da exclusão',
  encerramento_motivo: 'Motivo',
  taxa_juros_padrao: 'Taxa padrão (%)',
  multa_valor_padrao: 'Multa por dia',
  empresa_nome: 'Nome da empresa',
  empresa_documento: 'CPF/CNPJ da empresa',
  empresa_telefone: 'Telefone da empresa',
  empresa_email: 'E-mail da empresa',
  empresa_endereco: 'Endereço da empresa',
  multa_tipo_padrao: 'Tipo de multa padrão',
  multa_percentual_padrao: 'Multa % padrão',
  juros_atraso_padrao: 'Juros de atraso padrão',
  mensagens: 'Mensagens',
  notificacoes: 'Notificações',
  cobranca_automatica: 'Cobrança automática',
  pix: 'PIX',
  estoque: 'Estoque',
  mensagem: 'Mensagem',
};

const EM_CENTAVOS = /^(valor|valor_.*|pago_.*|.*_pago|saldo|desconto|entrada|multa_valor.*|limite_credito|custo.*|preco.*|frete.*|outras_despesas|total_devido|encargos.*|divida_original|.*_isenta|.*_isento)$/;
const OCULTOS = new Set(['owner_id', 'id', 'criado_em', 'atualizado_em', 'estado_anterior', 'cliente_id', 'emprestimo_id', 'parcela_id', 'pagamento_id', 'venda_id', 'produto_id']);

export function nomeDoCampo(campo: string): string {
  return CAMPOS[campo] ?? campo.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
}

export function formatarCampo(campo: string, valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (typeof valor === 'number' && EM_CENTAVOS.test(campo)) return formatarBRL(centavos(valor));
  if (typeof valor === 'boolean') return valor ? 'Sim' : 'Não';
  if (typeof valor === 'string') {
    // Códigos internos (EM_ABERTO, ENTRADA_ACORDO) viram texto: "Em aberto", "Entrada acordo".
    if (/^[A-Z][A-Z_]+$/.test(valor)) return valor.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
    const data = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? paraDataISO(valor) : null;
    if (data) return formatarDataBR(data);
    if (/^\d{4}-\d{2}-\d{2}T/.test(valor)) return formatarDataBR(paraDataISO(valor.slice(0, 10))!);
    return valor.length > 120 ? `${valor.slice(0, 117)}…` : valor;
  }
  if (typeof valor === 'object') return JSON.stringify(valor);
  return String(valor);
}

/** Campos que mudaram num registro (para mostrar "antes → depois"). */
export function mudancas(r: RegistroAuditoria): { campo: string; antes: string; depois: string }[] {
  const antes = (r.antes ?? {}) as Dados;
  const depois = (r.depois ?? {}) as Dados;
  const campos = r.acao === 'INSERT' ? Object.keys(depois) : r.acao === 'DELETE' ? Object.keys(antes) : Object.keys({ ...antes, ...depois });
  return campos
    .filter((c) => !OCULTOS.has(c) && !/_id$|_para$|^automatico$/.test(c) && !(r.acao === 'INSERT' && (depois[c] === null || depois[c] === '' || depois[c] === 0)))
    .map((c) => ({ campo: nomeDoCampo(c), antes: r.acao === 'INSERT' ? '' : formatarCampo(c, antes[c]), depois: r.acao === 'DELETE' ? '' : formatarCampo(c, depois[c]) }));
}

const dinheiro = (v: unknown) => (typeof v === 'number' ? formatarBRL(centavos(v)) : '');
const linhaDe = (r: RegistroAuditoria): Dados => ((r.acao === 'DELETE' ? r.antes : r.depois) ?? {}) as Dados;

/** Resumo de um evento a partir das linhas gravadas. */
function descrever(registros: RegistroAuditoria[], operacao: string | null, contratos: Map<string, number>): Pick<Evento, 'titulo' | 'detalhe' | 'categoria' | 'link'> {
  const de = (tabela: string, acao?: string) => registros.find((r) => r.tabela === tabela && (!acao || r.acao === acao));
  const nomeContrato = (id: unknown) => (typeof id === 'string' && contratos.has(id) ? `contrato nº ${contratos.get(id)}` : 'contrato');

  if (operacao && NOMES_OPERACAO[operacao]) {
    const { titulo, categoria } = NOMES_OPERACAO[operacao];
    const emp = de('emprestimos', 'INSERT') ?? de('emprestimos');
    const pag = de('pagamentos', 'INSERT') ?? de('pagamentos');
    const caixa = de('lancamentos_caixa');
    let detalhe: string | null = null;
    let link: string | null = null;
    if (pag) {
      const p = linhaDe(pag);
      detalhe = `${dinheiro(p.valor)} · ${nomeContrato(p.emprestimo_id)}${p.recibo ? ` · recibo nº ${String(p.recibo)}` : ''}`;
      link = typeof p.emprestimo_id === 'string' ? `/emprestimos/${p.emprestimo_id}` : null;
    } else if (emp) {
      const e = linhaDe(emp);
      const id = emp.registro_id;
      const numero = (e.numero as number | undefined) ?? contratos.get(id);
      const valorInicial =
        emp.acao !== 'INSERT'
          ? null
          : e.tipo === 'ACORDO' && typeof e.valor_total === 'number'
            ? `dívida ${dinheiro(e.divida_original)} → ${dinheiro((e.valor_total as number) + ((e.entrada as number) ?? 0))}`
            : dinheiro(e.valor_principal);
      detalhe = [numero ? `${e.tipo === 'ACORDO' ? 'Acordo' : 'Contrato'} nº ${numero}` : null, valorInicial, (e.encerramento_motivo as string) ?? null]
        .filter(Boolean)
        .join(' · ');
      link = `/emprestimos/${id}`;
    } else if (caixa) {
      const c = linhaDe(caixa);
      detalhe = `${c.tipo === 'SAIDA' ? '−' : '+'} ${dinheiro(c.valor)} · ${String(c.descricao ?? '')}`;
    } else {
      const v = de('brique_vendas') ?? de('brique_produtos') ?? de('brique_recebimentos');
      if (v) {
        const d = linhaDe(v);
        detalhe = [d.nome ?? d.cliente_nome, dinheiro(d.valor_total ?? d.custo_total ?? d.valor)].filter(Boolean).join(' · ');
      }
    }
    return { titulo, categoria, detalhe: detalhe || null, link };
  }

  // Mudanças diretas (sem operação): clientes, configurações, modelos de cobrança.
  const r = registros[0]!;
  const d = linhaDe(r);
  const verbo = r.acao === 'INSERT' ? 'cadastrado' : r.acao === 'DELETE' ? 'excluído' : 'alterado';
  switch (r.tabela) {
    case 'clientes':
      return { titulo: `Cliente ${verbo}`, categoria: 'CLIENTES', detalhe: String(d.nome ?? ''), link: r.acao === 'DELETE' ? null : `/clientes/${r.registro_id}` };
    case 'configuracoes':
      return { titulo: 'Configurações alteradas', categoria: 'SISTEMA', detalhe: mudancas(r).map((m) => m.campo).join(', ') || null, link: '/configuracoes' };
    case 'cobranca_modelos':
      return { titulo: `Modelo de cobrança ${verbo}`, categoria: 'SISTEMA', detalhe: String(d.nome ?? ''), link: '/cobrancas' };
    case 'emprestimos':
      return { titulo: 'Contrato alterado', categoria: 'CONTRATOS', detalhe: mudancas(r).map((m) => m.campo).join(', ') || null, link: `/emprestimos/${r.registro_id}` };
    case 'brique_produtos':
      return { titulo: `Produto ${verbo}`, categoria: 'BRIQUE', detalhe: String(d.nome ?? ''), link: '/brique' };
    default:
      return { titulo: `${nomeDoCampo(r.tabela)} — ${verbo}`, categoria: 'SISTEMA', detalhe: null, link: null };
  }
}

/** Agrupa as linhas por transação (mesmo instante + mesma operação), mais recentes primeiro. */
export function agruparEventos(registros: RegistroAuditoria[], contratos: Map<string, number>): Evento[] {
  const grupos = new Map<string, RegistroAuditoria[]>();
  for (const r of registros) {
    // Mudança direta fora de operação: cada registro é um evento.
    const chave = r.operacao ? `${r.criado_em}|${r.operacao}` : `${r.criado_em}|${r.tabela}|${r.registro_id}|${r.id}`;
    const g = grupos.get(chave);
    if (g) g.push(r);
    else grupos.set(chave, [r]);
  }
  return [...grupos.entries()]
    .map(([chave, rs]) => ({ chave, quando: rs[0]!.criado_em, operacao: rs[0]!.operacao, registros: rs, ...descrever(rs, rs[0]!.operacao, contratos) }))
    .sort((a, b) => b.quando.localeCompare(a.quando) || b.registros[0]!.id - a.registros[0]!.id);
}

export function filtrarEventos(eventos: Evento[], categoria: Categoria | 'TODAS', busca: string): Evento[] {
  const termo = normalizarBusca(busca);
  return eventos.filter(
    (e) => (categoria === 'TODAS' || e.categoria === categoria) && (!termo || normalizarBusca(`${e.titulo} ${e.detalhe ?? ''}`).includes(termo)),
  );
}
