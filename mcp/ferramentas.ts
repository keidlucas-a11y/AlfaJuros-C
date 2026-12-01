/**
 * Ferramentas do MCP do AlfaJuros. Mesmas contas e mesmas funções do banco que a tela usa.
 *
 * Consultas: respondem direto.
 * Operações: SEMPRE em duas etapas. `preparar_*` calcula, valida e devolve um resumo com um
 * código; nada é gravado. Só `confirmar_operacao(codigo)` grava — e deve ser chamado apenas
 * depois que o usuário disser "sim" ao resumo. O código também é a chave de idempotência
 * da operação no banco (repetir a confirmação não duplica nada).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { z, type ZodRawShape } from 'zod';
import type { Database, Linha } from '@/lib/banco.tipos';
import { gerarVencimentos, ROTULO_PERIODICIDADE, type Periodicidade } from '@/lib/cronograma';
import { adicionarDias, adicionarMeses, ehDataISOValida, formatarDataBR, hoje, mesDe, paraDataISO, type DataISO } from '@/lib/datas';
import { centavos, deReais, formatarBRL, parseMoedaBR, type Centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { formatarPercentual } from '@/lib/formatacao';
import { calcularAcordo, calcularContrato, calcularEncargos, calcularPagamento, type ModoPagamento } from '@/lib/juros';
import { normalizarBusca } from '@/lib/texto';
import { resumoDoMes, ROTULO_CATEGORIA as ROTULO_CATEGORIA_CAIXA, type Lancamento } from '@/features/caixa/caixa';
import { CLIENTE_VAZIO, esquemaCliente, paraBanco } from '@/features/clientes/esquema';
import { filtrarFila, montarFila, type FiltroCobranca } from '@/features/cobrancas/mensagens';
import type { Emprestimo, Pagamento } from '@/features/emprestimos/api';
import { parcelaParaCalculo, regraDoContrato } from '@/features/emprestimos/conversao';
import { nomeContrato, ROTULO_FORMA, situacaoContrato, type ParcelaSituacao, type ResumoEmprestimo } from '@/features/emprestimos/rotulos';
import { calcularIndicadores } from '@/features/painel/indicadores';
import { simular, textoParcelas } from '@/features/simulador/simulacao';

type Sb = SupabaseClient<Database>;
type Cliente = Linha<'clientes'>;

export interface Ferramenta {
  nome: string;
  titulo: string;
  descricao: string;
  entrada: ZodRawShape;
  /** true = só lê; false = prepara ou grava. */
  somenteLeitura: boolean;
  executar: (args: Record<string, unknown>) => Promise<string>;
}

/** Erro de uso (mensagem para o usuário). */
export class ErroFerramenta extends Error {}

interface Pendente {
  descricao: string;
  expira: number;
  gravar: (chave: string) => Promise<string>;
}

const VALIDADE_MS = 15 * 60_000;
const FORMAS = ['PIX', 'DINHEIRO', 'TRANSFERENCIA', 'DEBITO', 'CREDITO', 'BOLETO', 'OUTRO'] as const;
const PERIODICIDADES = ['DIARIO', 'SEMANAL', 'QUINZENAL', 'MENSAL'] as const;

const brl = (c: number) => formatarBRL(centavos(c));
const dataBR = (d: string | null | undefined) => (d ? formatarDataBR(paraDataISO(d)!) : '—');
const plural = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);

/** Valor em reais: 1500, 1500.5 ou "1.500,50". */
const esquemaReais = z.union([z.number(), z.string()]).describe('Valor em reais (ex.: 1500, 1500.50 ou "1.500,50")');
function reais(v: unknown, campo: string): Centavos {
  const c = typeof v === 'number' ? (Number.isFinite(v) ? deReais(v) : null) : typeof v === 'string' ? parseMoedaBR(v) : null;
  if (c === null || c < 0) throw new ErroFerramenta(`${campo}: valor inválido.`);
  return c;
}
function dataOpcional(v: unknown, campo: string, padrao: DataISO): DataISO {
  if (v === undefined || v === null || v === '') return padrao;
  const t = String(v);
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  const iso = br ? `${br[3]}-${br[2]}-${br[1]}` : t;
  if (!ehDataISOValida(iso)) throw new ErroFerramenta(`${campo}: use AAAA-MM-DD ou DD/MM/AAAA.`);
  return iso;
}

export function primeiroVencimentoPadrao(data: DataISO, p: Periodicidade): DataISO {
  return p === 'DIARIO' ? adicionarDias(data, 1) : p === 'SEMANAL' ? adicionarDias(data, 7) : p === 'QUINZENAL' ? adicionarDias(data, 15) : adicionarMeses(data, 1);
}

export function criarFerramentas(sb: Sb, opcoes: { hoje?: () => DataISO; agora?: () => number } = {}): Ferramenta[] {
  const diaDeHoje = opcoes.hoje ?? (() => hoje());
  const agora = opcoes.agora ?? (() => Date.now());
  const pendentes = new Map<string, Pendente>();

  // ----------------------------------------------------------------- leitura
  async function todas<T>(tabela: string, ordem: string, filtro?: (q: ReturnType<Sb['from']>['select'] extends (...a: never[]) => infer R ? R : never) => unknown): Promise<T[]> {
    const linhas: T[] = [];
    for (let inicio = 0; ; inicio += 1000) {
      let q = sb.from(tabela as never).select('*').order(ordem as never);
      if (filtro) q = filtro(q as never) as typeof q;
      const { data, error } = await q.range(inicio, inicio + 999);
      if (error) throw error;
      linhas.push(...((data ?? []) as T[]));
      if ((data ?? []).length < 1000) return linhas;
    }
  }
  const resumos = () => todas<ResumoEmprestimo>('emprestimos_resumo', 'numero');
  const clientes = () => todas<Cliente>('clientes', 'nome');
  const parcelasAbertas = () => todas<ParcelaSituacao>('parcelas_situacao', 'vencimento', (q) => (q as unknown as { in: (c: string, v: string[]) => unknown }).in('status', ['EM_ABERTO', 'PARCIAL']));

  async function configuracoes() {
    const { data, error } = await sb.from('configuracoes').select('*').maybeSingle();
    if (error) throw error;
    return data;
  }

  async function contratoPorNumero(numero: number) {
    const { data: resumo, error } = await sb.from('emprestimos_resumo').select('*').eq('numero', numero).maybeSingle();
    if (error) throw error;
    if (!resumo) throw new ErroFerramenta(`Não achei o contrato nº ${numero}.`);
    const [contrato, parcelas] = await Promise.all([
      sb.from('emprestimos').select('*').eq('id', resumo.id).single(),
      sb.from('parcelas_situacao').select('*').eq('emprestimo_id', resumo.id).order('numero'),
    ]);
    if (contrato.error) throw contrato.error;
    if (parcelas.error) throw parcelas.error;
    return { resumo, contrato: contrato.data as Emprestimo, parcelas: (parcelas.data ?? []) as ParcelaSituacao[] };
  }

  async function resolverCliente(ref: string): Promise<Cliente> {
    const lista = await clientes();
    const porId = lista.find((c) => c.id === ref);
    if (porId) return porId;
    const termo = normalizarBusca(ref);
    const exatos = lista.filter((c) => normalizarBusca(c.nome) === termo);
    if (exatos.length === 1) return exatos[0]!;
    const achados = lista.filter((c) => normalizarBusca(c.nome).includes(termo) || (c.cpf && c.cpf === ref.replace(/\D/g, '')));
    if (achados.length === 1) return achados[0]!;
    if (achados.length === 0) throw new ErroFerramenta(`Não achei cliente com "${ref}". Cadastre antes com preparar_cadastro_cliente.`);
    throw new ErroFerramenta(`Mais de um cliente com "${ref}": ${achados.map((c) => c.nome).join(', ')}. Diga qual.`);
  }

  async function rpc(nome: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const { data, error } = await (sb.rpc as unknown as (n: string, a: object) => Promise<{ data: unknown; error: unknown }>)(nome, args);
    if (error) throw error;
    return (data ?? {}) as Record<string, unknown>;
  }

  /** Guarda a operação e devolve o resumo com o código de confirmação. */
  function preparar(descricao: string, gravar: Pendente['gravar']): string {
    for (const [k, p] of pendentes) if (p.expira < agora()) pendentes.delete(k);
    const codigo = crypto.randomUUID();
    pendentes.set(codigo, { descricao, expira: agora() + VALIDADE_MS, gravar });
    return `${descricao}\n\n⚠️ NADA FOI GRAVADO AINDA. Mostre este resumo ao usuário e só chame confirmar_operacao com o código abaixo se ele disser que sim.\nCódigo: ${codigo} (vale 15 minutos)`;
  }

  // ------------------------------------------------------------ ferramentas
  const ferramentas: Ferramenta[] = [
    {
      nome: 'resumo_do_negocio',
      titulo: 'Resumo do negócio',
      descricao: 'Números do painel: saldo em caixa, capital na rua, a receber, atrasos, lucro e recebido no mês, vencimentos de hoje e maiores atrasos.',
      entrada: {},
      somenteLeitura: true,
      async executar() {
        const [contratos, parcelas, pagamentos, lancamentos] = await Promise.all([
          resumos(),
          parcelasAbertas(),
          todas<Pagamento>('pagamentos', 'data_pagamento'),
          todas<Lancamento>('lancamentos_caixa', 'data'),
        ]);
        const i = calcularIndicadores({ contratos, parcelas, pagamentos, lancamentos, hoje: diaDeHoje() });
        return [
          `Resumo em ${dataBR(diaDeHoje())}:`,
          `- Saldo em caixa: ${brl(i.saldoCaixa)}`,
          `- Capital na rua: ${brl(i.capitalNaRua)} (${plural(i.contratosAtivos, 'contrato ativo', 'contratos ativos')})`,
          `- A receber hoje: ${brl(i.aReceber)} (inclui ${brl(i.encargosEmAtraso)} de multa e juros)`,
          `- Em atraso: ${brl(i.emAtraso.valor)} — ${plural(i.emAtraso.contratos, 'contrato', 'contratos')} de ${plural(i.emAtraso.clientes, 'cliente', 'clientes')}`,
          `- Lucro do mês (juros e multas recebidos): ${brl(i.mes.lucro)} · recebido no mês: ${brl(i.mes.recebido)}`,
          `- Emprestado no mês: ${brl(i.mes.emprestado)} em ${plural(i.mes.novosContratos, 'contrato novo', 'contratos novos')}`,
          `- Vence hoje: ${brl(i.venceHoje.valor)}${i.venceHoje.itens.length ? ` (${i.venceHoje.itens.map((x) => `${x.contrato.cliente_nome} ${brl(x.parcela.total_devido)}`).join('; ')})` : ''}`,
          `- Próximos 7 dias: ${brl(i.proximos7Dias.valor)} em ${plural(i.proximos7Dias.quantidade, 'parcela', 'parcelas')}`,
          i.piores.length ? `- Maiores atrasos: ${i.piores.map((c) => `${c.cliente_nome} (nº ${c.numero}, ${c.dias_atraso} dias, ${brl(c.total_devido)})`).join('; ')}` : '- Ninguém atrasado.',
        ].join('\n');
      },
    },
    {
      nome: 'buscar_clientes',
      titulo: 'Buscar clientes',
      descricao: 'Lista clientes (opcionalmente filtrando por parte do nome, CPF ou telefone) com o que cada um deve hoje.',
      entrada: { busca: z.string().optional().describe('Parte do nome, CPF ou telefone') },
      somenteLeitura: true,
      async executar({ busca }) {
        const termo = normalizarBusca(String(busca ?? ''));
        const [lista, contratos] = await Promise.all([clientes(), resumos()]);
        const achados = lista.filter(
          (c) => !termo || normalizarBusca(c.nome).includes(termo) || (c.cpf ?? '').includes(termo.replace(/\D/g, '') || '§') || (c.telefone ?? '').includes(termo.replace(/\D/g, '') || '§'),
        );
        if (achados.length === 0) return 'Nenhum cliente encontrado.';
        return achados
          .slice(0, 50)
          .map((c) => {
            const ativos = contratos.filter((e) => e.cliente_id === c.id && e.status === 'ATIVO');
            const devido = ativos.reduce((s, e) => s + e.total_devido, 0);
            const atraso = Math.max(0, ...ativos.map((e) => e.dias_atraso));
            return `- ${c.nome}${c.telefone ? ` · ${c.telefone}` : ''} · ${c.status} · ${plural(ativos.length, 'contrato ativo', 'contratos ativos')}${ativos.length ? ` · deve ${brl(devido)}` : ''}${atraso > 0 ? ` · ${atraso} dias de atraso` : ''}`;
          })
          .join('\n');
      },
    },
    {
      nome: 'listar_contratos',
      titulo: 'Listar contratos',
      descricao: 'Lista contratos e acordos por situação (ativos, atrasados, em análise, encerrados, todos), opcionalmente de um cliente.',
      entrada: {
        filtro: z.enum(['ATIVOS', 'ATRASADOS', 'EM_ANALISE', 'ENCERRADOS', 'TODOS']).default('ATIVOS'),
        cliente: z.string().optional().describe('Nome (ou parte) do cliente'),
      },
      somenteLeitura: true,
      async executar({ filtro, cliente }) {
        let lista = await resumos();
        if (cliente) {
          const c = await resolverCliente(String(cliente));
          lista = lista.filter((e) => e.cliente_id === c.id);
        }
        const f = String(filtro ?? 'ATIVOS');
        lista = lista.filter(
          (e) =>
            f === 'TODOS' ||
            (f === 'ATIVOS' && e.status === 'ATIVO') ||
            (f === 'ATRASADOS' && e.status === 'ATIVO' && e.parcelas_atrasadas > 0) ||
            (f === 'EM_ANALISE' && e.status === 'EM_ANALISE') ||
            (f === 'ENCERRADOS' && ['QUITADO', 'RENEGOCIADO', 'PERDA', 'REJEITADO'].includes(e.status)),
        );
        if (lista.length === 0) return 'Nenhum contrato nesse filtro.';
        return lista
          .map((e) => {
            const s = situacaoContrato(e, diaDeHoje());
            return `- ${nomeContrato(e)} · ${e.cliente_nome} · ${s.rotulo} · ${e.parcelas_pagas}/${e.quantidade_parcelas} pagas${e.status === 'ATIVO' ? ` · devido hoje ${brl(e.total_devido)} · próx. venc. ${dataBR(e.proximo_vencimento)}` : ''}`;
          })
          .join('\n');
      },
    },
    {
      nome: 'ver_contrato',
      titulo: 'Ver contrato',
      descricao: 'Detalhe de um contrato/acordo pelo número: condições, cada parcela com o devido hoje (multa e juros) e os últimos pagamentos.',
      entrada: { numero: z.number().int().positive().describe('Número do contrato ou acordo') },
      somenteLeitura: true,
      async executar({ numero }) {
        const { resumo, contrato, parcelas } = await contratoPorNumero(Number(numero));
        const pags = await sb.from('pagamentos').select('*').eq('emprestimo_id', resumo.id).order('criado_em', { ascending: false });
        if (pags.error) throw pags.error;
        const s = situacaoContrato(resumo, diaDeHoje());
        const linhas = [
          `${nomeContrato(resumo)} — ${resumo.cliente_nome} · ${s.rotulo}`,
          `Emprestado ${brl(resumo.valor_principal)} a ${formatarPercentual(Number(resumo.taxa_juros))} em ${dataBR(resumo.data_emprestimo)} · total ${brl(resumo.valor_total)} · ${resumo.quantidade_parcelas}× ${ROTULO_PERIODICIDADE[resumo.periodicidade as Periodicidade]?.toLowerCase() ?? resumo.periodicidade}`,
          `Atraso: multa ${contrato.multa_tipo === 'VALOR' ? `${brl(contrato.multa_valor)}/dia` : `${formatarPercentual(Number(contrato.multa_percentual))}/dia`} + ${formatarPercentual(Number(contrato.juros_atraso_percentual))} a cada 30 dias`,
          `Recebido até hoje: ${brl(resumo.total_recebido)} · devido hoje: ${brl(resumo.total_devido)}`,
          '',
          'Parcelas:',
          ...parcelas.map(
            (p) =>
              `- ${p.numero}/${resumo.quantidade_parcelas} · vence ${dataBR(p.vencimento)} · ${p.status}${p.status === 'EM_ABERTO' || p.status === 'PARCIAL' ? ` · devido hoje ${brl(p.total_devido)}${p.dias_atraso > 0 ? ` (${p.dias_atraso} dias de atraso: multa ${brl(p.multa)} + juros ${brl(p.juros_atraso)})` : ''}` : ''}`,
          ),
        ];
        const ultimos = (pags.data ?? []).slice(0, 5);
        if (ultimos.length) {
          linhas.push('', 'Últimos pagamentos:');
          for (const p of ultimos) linhas.push(`- ${dataBR(p.data_pagamento)} · ${brl(p.valor)} (${p.modo}, ${ROTULO_FORMA[p.forma] ?? p.forma}) · recibo nº ${p.recibo}${p.estornado_em ? ' · ESTORNADO' : ''}`);
        }
        return linhas.join('\n');
      },
    },
    {
      nome: 'quem_cobrar',
      titulo: 'Quem cobrar',
      descricao: 'Fila de cobrança: parcelas atrasadas, que vencem hoje, nos próximos 7 dias ou todas em aberto, com telefone e valor devido hoje.',
      entrada: { filtro: z.enum(['ATRASADAS', 'HOJE', 'PROXIMOS', 'TODAS']).default('ATRASADAS') },
      somenteLeitura: true,
      async executar({ filtro }) {
        const [parcelas, contratos] = await Promise.all([parcelasAbertas(), resumos()]);
        const fila = filtrarFila(montarFila(parcelas, contratos, diaDeHoje()), String(filtro ?? 'ATRASADAS') as FiltroCobranca, '');
        if (fila.length === 0) return 'Ninguém para cobrar nesse filtro.';
        const total = fila.reduce((s, i) => s + i.parcela.total_devido, 0);
        return [
          `${plural(fila.length, 'parcela', 'parcelas')} · total ${brl(total)}`,
          ...fila.map(
            (i) =>
              `- ${i.contrato.cliente_nome}${i.contrato.cliente_telefone ? ` (${i.contrato.cliente_telefone})` : ''} · ${nomeContrato(i.contrato)} parcela ${i.parcela.numero}/${i.contrato.quantidade_parcelas} · vence ${dataBR(i.parcela.vencimento)}${i.parcela.dias_atraso > 0 ? ` · ${i.parcela.dias_atraso} dias de atraso` : ''} · devido ${brl(i.parcela.total_devido)}`,
          ),
        ].join('\n');
      },
    },
    {
      nome: 'caixa_do_mes',
      titulo: 'Caixa do mês',
      descricao: 'Saldo em caixa hoje e o resumo de entradas e saídas de um mês (padrão: mês atual), por categoria.',
      entrada: { mes: z.string().regex(/^\d{4}-\d{2}$/).optional().describe('AAAA-MM') },
      somenteLeitura: true,
      async executar({ mes }) {
        const lancamentos = await todas<Lancamento>('lancamentos_caixa', 'data');
        const m = String(mes ?? mesDe(diaDeHoje()));
        const r = resumoDoMes(lancamentos, m);
        const saldo = lancamentos.filter((l) => !l.excluido_em).reduce((s, l) => s + (l.tipo === 'ENTRADA' ? l.valor : -l.valor), 0);
        return [
          `Saldo em caixa hoje: ${brl(saldo)}`,
          `Mês ${m}: entrou ${brl(r.entradas)}, saiu ${brl(r.saidas)}, resultado ${brl(r.resultado)} (saldo do início ${brl(r.saldoInicial)} → fim ${brl(r.saldoFinal)})`,
          ...r.porCategoria.map((c) => `- ${ROTULO_CATEGORIA_CAIXA[c.categoria] ?? c.categoria}: ${brl(c.total)} (${c.quantidade})`),
        ].join('\n');
      },
    },
    {
      nome: 'simular_emprestimo',
      titulo: 'Simular empréstimo',
      descricao: 'Simula um empréstimo com taxa fechada (mesma conta do contrato): total, valor e datas das parcelas. Não grava nada.',
      entrada: {
        valor: esquemaReais,
        parcelas: z.number().int().min(1).max(360),
        taxa: z.number().min(0).max(1000).optional().describe('Taxa fechada em %; padrão: a das configurações'),
        periodicidade: z.enum(PERIODICIDADES).default('MENSAL'),
        primeiro_vencimento: z.string().optional().describe('AAAA-MM-DD ou DD/MM/AAAA'),
      },
      somenteLeitura: true,
      async executar(a) {
        const cfg = await configuracoes();
        const per = (a.periodicidade ?? 'MENSAL') as Periodicidade;
        const taxa = a.taxa !== undefined ? Number(a.taxa) : Number(cfg?.taxa_juros_padrao ?? 35);
        const venc = dataOpcional(a.primeiro_vencimento, 'Primeiro vencimento', primeiroVencimentoPadrao(diaDeHoje(), per));
        const s = simular({ valor: reais(a.valor, 'Valor'), taxa, parcelas: Number(a.parcelas), periodicidade: per, primeiroVencimento: venc });
        if (!s) throw new ErroFerramenta('Simulação inválida: confira valor e parcelas.');
        return [
          `${brl(s.contrato.principal)} a ${formatarPercentual(taxa)} → total ${brl(s.contrato.total)} (juros ${brl(s.contrato.juros)})`,
          `${textoParcelas(s.contrato)} — ${ROTULO_PERIODICIDADE[per].toLowerCase()}`,
          `Vencimentos: ${s.vencimentos.slice(0, 12).map((d) => formatarDataBR(d)).join(', ')}${s.vencimentos.length > 12 ? '…' : ''}`,
        ].join('\n');
      },
    },

    // ------------------------------------------------------------ operações
    {
      nome: 'preparar_cadastro_cliente',
      titulo: 'Preparar cadastro de cliente',
      descricao: 'Prepara o cadastro de um cliente novo (não grava). Depois mostre o resumo e confirme com confirmar_operacao.',
      entrada: {
        nome: z.string().min(2),
        telefone: z.string().optional(),
        whatsapp: z.string().optional(),
        cpf: z.string().optional(),
        email: z.string().optional(),
        cidade: z.string().optional(),
        observacoes: z.string().optional(),
      },
      somenteLeitura: false,
      async executar(a) {
        const form = esquemaCliente.safeParse({
          ...CLIENTE_VAZIO,
          nome: String(a.nome ?? ''),
          telefone: String(a.telefone ?? ''),
          whatsapp: String(a.whatsapp ?? ''),
          cpf: String(a.cpf ?? ''),
          email: String(a.email ?? ''),
          cidade: String(a.cidade ?? ''),
          observacoes: String(a.observacoes ?? ''),
        });
        if (!form.success) throw new ErroFerramenta(form.error.issues.map((i) => `${String(i.path[0])}: ${i.message}`).join('; '));
        const linha = paraBanco(form.data);
        const lista = await clientes();
        const repetido = lista.find((c) => normalizarBusca(c.nome) === normalizarBusca(linha.nome) || (linha.cpf && c.cpf === linha.cpf));
        const resumo = [
          `Cadastrar cliente: ${linha.nome}`,
          linha.telefone ? `Telefone: ${linha.telefone}` : null,
          linha.whatsapp ? `WhatsApp: ${linha.whatsapp}` : null,
          linha.cpf ? `CPF: ${linha.cpf}` : null,
          linha.email ? `E-mail: ${linha.email}` : null,
          linha.cidade ? `Cidade: ${linha.cidade}` : null,
          repetido ? `⚠️ Já existe um cliente parecido: ${repetido.nome}.` : null,
        ]
          .filter(Boolean)
          .join('\n');
        return preparar(resumo, async () => {
          const { data, error } = await sb.from('clientes').insert(linha as never).select().single();
          if (error) throw error;
          return `Cliente ${(data as Cliente).nome} cadastrado.`;
        });
      },
    },
    {
      nome: 'preparar_emprestimo',
      titulo: 'Preparar empréstimo',
      descricao:
        'Prepara um empréstimo novo para um cliente já cadastrado (não grava): mostra total, parcelas, datas e avisos (bloqueado, atrasos, limite). Multa e juros de atraso seguem as configurações.',
      entrada: {
        cliente: z.string().describe('Nome (ou parte) do cliente'),
        valor: esquemaReais,
        parcelas: z.number().int().min(1).max(360),
        taxa: z.number().min(0).max(1000).optional().describe('Taxa fechada em %; padrão: a das configurações'),
        periodicidade: z.enum(PERIODICIDADES).default('MENSAL'),
        primeiro_vencimento: z.string().optional(),
        data: z.string().optional().describe('Data do empréstimo (padrão: hoje; não pode ser no futuro)'),
        forma_liberacao: z.enum(FORMAS).default('PIX'),
        em_analise: z.boolean().default(false).describe('true = proposta: o dinheiro só sai do caixa quando aprovar'),
      },
      somenteLeitura: false,
      async executar(a) {
        const c = await resolverCliente(String(a.cliente));
        const cfg = await configuracoes();
        const per = (a.periodicidade ?? 'MENSAL') as Periodicidade;
        const data = dataOpcional(a.data, 'Data', diaDeHoje());
        if (data > diaDeHoje()) throw new ErroFerramenta('A data do empréstimo não pode ser no futuro.');
        const venc = dataOpcional(a.primeiro_vencimento, 'Primeiro vencimento', primeiroVencimentoPadrao(data, per));
        if (venc < data) throw new ErroFerramenta('O primeiro vencimento não pode ser antes da data do empréstimo.');
        const taxa = a.taxa !== undefined ? Number(a.taxa) : Number(cfg?.taxa_juros_padrao ?? 35);
        const valor = reais(a.valor, 'Valor');
        if (valor <= 0) throw new ErroFerramenta('Informe o valor emprestado.');
        const qtd = Number(a.parcelas);
        const contrato = calcularContrato(valor, taxa, qtd);
        const vencs = gerarVencimentos(venc, qtd, per);
        const ativos = (await resumos()).filter((e) => e.cliente_id === c.id && e.status === 'ATIVO');
        const atrasados = ativos.filter((e) => e.parcelas_atrasadas > 0);
        const emAberto = ativos.reduce((s, e) => s + e.saldo_principal, 0);
        const avisos = [
          c.status === 'BLOQUEADO' ? '⛔ Cliente BLOQUEADO: o banco vai recusar.' : null,
          atrasados.length ? `⚠️ Tem ${plural(atrasados.length, 'contrato atrasado', 'contratos atrasados')} (${brl(atrasados.reduce((s, e) => s + e.total_devido, 0))} devidos hoje).` : null,
          c.limite_credito > 0 && emAberto + valor > c.limite_credito ? `⚠️ Passa do limite de crédito (${brl(c.limite_credito)}).` : null,
        ].filter(Boolean);
        const em = Boolean(a.em_analise);
        const resumo = [
          `${em ? 'Proposta de empréstimo (em análise)' : 'Empréstimo'} para ${c.nome}`,
          `Valor: ${brl(valor)} · taxa ${formatarPercentual(taxa)} · juros ${brl(contrato.juros)} · total ${brl(contrato.total)}`,
          `${textoParcelas(contrato)} — ${ROTULO_PERIODICIDADE[per].toLowerCase()} · 1º vencimento ${formatarDataBR(venc)}, último ${formatarDataBR(vencs[vencs.length - 1]!)}`,
          `Data ${formatarDataBR(data)} · liberado via ${ROTULO_FORMA[String(a.forma_liberacao ?? 'PIX')]}${em ? ' · o dinheiro só sai do caixa quando aprovar' : ` · sai do caixa: ${brl(valor)}`}`,
          ...avisos,
        ].join('\n');
        return preparar(resumo, async (chave) => {
          const r = await rpc('criar_emprestimo', {
            p_chave: chave,
            p_cliente_id: c.id,
            p_valor: valor,
            p_taxa: taxa,
            p_quantidade_parcelas: qtd,
            p_periodicidade: per,
            p_primeiro_vencimento: venc,
            p_data_emprestimo: data,
            p_forma_liberacao: String(a.forma_liberacao ?? 'PIX'),
            p_em_analise: em,
          });
          return `${em ? 'Proposta' : 'Contrato'} nº ${String(r.numero)} criado para ${c.nome}.`;
        });
      },
    },
    {
      nome: 'preparar_pagamento',
      titulo: 'Preparar recebimento de parcela',
      descricao:
        'Prepara o recebimento de uma parcela (não grava). Modos: TOTAL (quita a parcela com multa e juros), JUROS (só os juros: a parcela vai +1 período sobre o vencimento atual), PARCIAL (abate multa → juros de atraso → juros → principal). Sem número de parcela, usa a parcela em aberto mais antiga.',
      entrada: {
        contrato: z.number().int().positive().describe('Número do contrato ou acordo'),
        parcela: z.number().int().positive().optional(),
        modo: z.enum(['TOTAL', 'JUROS', 'PARCIAL']).default('TOTAL'),
        valor: esquemaReais.optional().describe('Obrigatório no modo PARCIAL'),
        forma: z.enum(FORMAS).default('PIX'),
        data: z.string().optional().describe('Data do pagamento (padrão: hoje)'),
        isentar_multa: z.boolean().default(false),
        isentar_juros: z.boolean().default(false),
      },
      somenteLeitura: false,
      async executar(a) {
        const { resumo, contrato, parcelas } = await contratoPorNumero(Number(a.contrato));
        if (resumo.status !== 'ATIVO') throw new ErroFerramenta(`${nomeContrato(resumo)} não está ativo (${resumo.status}).`);
        const abertas = parcelas.filter((p) => p.status === 'EM_ABERTO' || p.status === 'PARCIAL').sort((x, y) => x.vencimento.localeCompare(y.vencimento));
        const p = a.parcela ? parcelas.find((x) => x.numero === Number(a.parcela)) : abertas[0];
        if (!p) throw new ErroFerramenta('Parcela não encontrada.');
        if (p.status !== 'EM_ABERTO' && p.status !== 'PARCIAL') throw new ErroFerramenta(`A parcela ${p.numero} não está em aberto (${p.status}).`);
        const data = dataOpcional(a.data, 'Data', diaDeHoje());
        if (data > diaDeHoje()) throw new ErroFerramenta('A data do pagamento não pode ser no futuro.');
        const modo = String(a.modo ?? 'TOTAL') as ModoPagamento;
        const base = parcelaParaCalculo(p);
        const r = calcularPagamento(base, regraDoContrato(contrato), data, {
          modo,
          valor: modo === 'PARCIAL' ? (a.valor === undefined ? undefined : reais(a.valor, 'Valor')) : undefined,
          isentarMulta: Boolean(a.isentar_multa),
          isentarJuros: Boolean(a.isentar_juros),
        });
        const forma = String(a.forma ?? 'PIX');
        const partes = [
          r.multaPaga ? `multa ${brl(r.multaPaga)}` : null,
          r.jurosAtrasoPago ? `juros de atraso ${brl(r.jurosAtrasoPago)}` : null,
          r.jurosRolagemPago ? `juros do mês (rolagem) ${brl(r.jurosRolagemPago)}` : null,
          r.jurosContratoPago ? `juros do contrato ${brl(r.jurosContratoPago)}` : null,
          r.principalPago ? `principal ${brl(r.principalPago)}` : null,
          r.multaIsenta ? `multa isentada ${brl(r.multaIsenta)}` : null,
          r.jurosIsento ? `juros isentados ${brl(r.jurosIsento)}` : null,
        ].filter(Boolean);
        const resumoTxt = [
          `Receber ${brl(r.valor)} de ${resumo.cliente_nome} — ${nomeContrato(resumo)}, parcela ${p.numero}/${resumo.quantidade_parcelas} (vence ${dataBR(p.vencimento)}${p.dias_atraso > 0 ? `, ${p.dias_atraso} dias de atraso` : ''})`,
          `Modo: ${modo === 'TOTAL' ? 'pagar tudo' : modo === 'JUROS' ? 'só os juros' : 'parcial'} · ${ROTULO_FORMA[forma]} · data ${formatarDataBR(data)}`,
          partes.length ? `Composição: ${partes.join(' + ')}` : null,
          modo === 'JUROS' ? `A parcela passa a vencer em ${formatarDataBR(r.depois.vencimento)}.` : r.depois.quitada ? 'A parcela fica quitada.' : `Fica faltando ${brl(r.depois.saldoJuros + r.depois.saldoPrincipal)} na parcela.`,
        ]
          .filter(Boolean)
          .join('\n');
        return preparar(resumoTxt, async (chave) => {
          const res = await rpc('registrar_pagamento', {
            p_chave: chave,
            p_parcela_id: p.id,
            p_modo: modo,
            p_forma: forma,
            p_valor: r.valor,
            p_data: data,
            p_isentar_multa: Boolean(a.isentar_multa),
            p_isentar_juros: Boolean(a.isentar_juros),
          });
          return `Pagamento de ${brl(Number(res.valor ?? r.valor))} registrado (recibo nº ${String(res.recibo)}).${res.contrato_quitado ? ' Contrato quitado!' : ''}${modo === 'JUROS' ? ` Novo vencimento: ${dataBR(String(res.vencimento))}.` : ''}`;
        });
      },
    },
    {
      nome: 'preparar_quitacao',
      titulo: 'Preparar quitação do contrato',
      descricao: 'Prepara a quitação de todas as parcelas abertas de um contrato, com desconto opcional (abate primeiro os juros). Não grava.',
      entrada: {
        contrato: z.number().int().positive(),
        desconto: esquemaReais.optional(),
        forma: z.enum(FORMAS).default('PIX'),
        data: z.string().optional(),
        isentar_multa: z.boolean().default(false),
        isentar_juros: z.boolean().default(false),
      },
      somenteLeitura: false,
      async executar(a) {
        const { resumo, contrato, parcelas } = await contratoPorNumero(Number(a.contrato));
        if (resumo.status !== 'ATIVO') throw new ErroFerramenta(`${nomeContrato(resumo)} não está ativo (${resumo.status}).`);
        const data = dataOpcional(a.data, 'Data', diaDeHoje());
        if (data > diaDeHoje()) throw new ErroFerramenta('A data não pode ser no futuro.');
        const regra = regraDoContrato(contrato);
        let saldo = 0;
        let multa = 0;
        let juros = 0;
        const abertas = parcelas.filter((p) => p.status === 'EM_ABERTO' || p.status === 'PARCIAL');
        for (const p of abertas) {
          const base = parcelaParaCalculo(p);
          const e = calcularEncargos(base, regra, data);
          saldo += base.saldo;
          multa += e.multa;
          juros += e.juros;
        }
        const desconto = a.desconto === undefined ? 0 : reais(a.desconto, 'Desconto');
        if (desconto > saldo) throw new ErroFerramenta(`Desconto maior que o saldo (${brl(saldo)}).`);
        const total = saldo + (a.isentar_multa ? 0 : multa) + (a.isentar_juros ? 0 : juros) - desconto;
        const forma = String(a.forma ?? 'PIX');
        const resumoTxt = [
          `Quitar ${nomeContrato(resumo)} de ${resumo.cliente_nome}: ${plural(abertas.length, 'parcela', 'parcelas')}`,
          `Saldo ${brl(saldo)}${multa + juros ? ` + atraso ${brl((a.isentar_multa ? 0 : multa) + (a.isentar_juros ? 0 : juros))}` : ''}${desconto ? ` − desconto ${brl(desconto)}` : ''} = cliente paga ${brl(total)}`,
          `${ROTULO_FORMA[forma]} · data ${formatarDataBR(data)}`,
        ].join('\n');
        return preparar(resumoTxt, async (chave) => {
          await rpc('quitar_contrato', {
            p_chave: chave,
            p_emprestimo_id: resumo.id,
            p_forma: forma,
            p_valor_esperado: total,
            p_desconto: desconto,
            p_data: data,
            p_isentar_multa: Boolean(a.isentar_multa),
            p_isentar_juros: Boolean(a.isentar_juros),
          });
          return `${nomeContrato(resumo)} quitado (${brl(total)}).`;
        });
      },
    },
    {
      nome: 'preparar_acordo',
      titulo: 'Preparar acordo',
      descricao:
        'Prepara um acordo juntando contratos ativos de um cliente (não grava): mostra a dívida atualizada, desconto/acréscimo, entrada e parcelas novas. Sem valor_total, o acordo é pela dívida atualizada.',
      entrada: {
        contratos: z.array(z.number().int().positive()).min(1).describe('Números dos contratos que entram no acordo'),
        parcelas: z.number().int().min(1).max(360),
        valor_total: esquemaReais.optional().describe('Valor do acordo (padrão: dívida atualizada)'),
        entrada: esquemaReais.optional(),
        forma_entrada: z.enum(FORMAS).default('PIX'),
        periodicidade: z.enum(PERIODICIDADES).default('MENSAL'),
        primeiro_vencimento: z.string().optional(),
      },
      somenteLeitura: false,
      async executar(a) {
        const numeros = (a.contratos as number[]).map(Number);
        const detalhes = await Promise.all(numeros.map((n) => contratoPorNumero(n)));
        const clienteId = detalhes[0]!.resumo.cliente_id;
        if (detalhes.some((d) => d.resumo.cliente_id !== clienteId)) throw new ErroFerramenta('Todos os contratos do acordo precisam ser do mesmo cliente.');
        const inativo = detalhes.find((d) => d.resumo.status !== 'ATIVO');
        if (inativo) throw new ErroFerramenta(`${nomeContrato(inativo.resumo)} não está ativo.`);
        const data = diaDeHoje();
        let divida = 0;
        let capital = 0;
        for (const d of detalhes) {
          const regra = regraDoContrato(d.contrato);
          for (const p of d.parcelas) {
            if (p.status !== 'EM_ABERTO' && p.status !== 'PARCIAL') continue;
            const base = parcelaParaCalculo(p);
            divida += base.saldo + calcularEncargos(base, regra, data).total;
            capital += base.saldoPrincipal;
          }
        }
        const valorTotal = a.valor_total === undefined ? centavos(divida) : reais(a.valor_total, 'Valor do acordo');
        const entrada = a.entrada === undefined ? centavos(0) : reais(a.entrada, 'Entrada');
        if (entrada >= valorTotal) throw new ErroFerramenta('A entrada precisa ser menor que o valor do acordo.');
        const per = (a.periodicidade ?? 'MENSAL') as Periodicidade;
        const venc = dataOpcional(a.primeiro_vencimento, 'Primeiro vencimento', primeiroVencimentoPadrao(data, per));
        const qtd = Number(a.parcelas);
        const acordo = calcularAcordo(centavos(capital), valorTotal, entrada, qtd);
        const forma = String(a.forma_entrada ?? 'PIX');
        const dif = valorTotal - divida;
        const resumoTxt = [
          `Acordo para ${detalhes[0]!.resumo.cliente_nome} juntando ${detalhes.map((d) => nomeContrato(d.resumo)).join(', ')}`,
          `Dívida atualizada hoje: ${brl(divida)} → valor do acordo ${brl(valorTotal)}${dif < 0 ? ` (desconto de ${brl(-dif)})` : dif > 0 ? ` (acréscimo de ${brl(dif)})` : ''}`,
          entrada > 0 ? `Entrada: ${brl(entrada)} (${ROTULO_FORMA[forma]}, entra no caixa hoje)` : null,
          `Parcelas: ${acordo.parcelas.length === 1 ? `1 de ${brl(acordo.parcelas[0]!.valor)}` : `${acordo.parcelas.length} de ${brl(acordo.parcelas[0]!.valor)}${acordo.parcelas.at(-1)!.valor !== acordo.parcelas[0]!.valor ? ` (última ${brl(acordo.parcelas.at(-1)!.valor)})` : ''}`} — ${ROTULO_PERIODICIDADE[per].toLowerCase()}, 1º vencimento ${formatarDataBR(venc)}`,
          `Os contratos antigos ficam como RENEGOCIADOS.`,
        ]
          .filter(Boolean)
          .join('\n');
        return preparar(resumoTxt, async (chave) => {
          const r = await rpc('criar_acordo', {
            p_chave: chave,
            p_emprestimo_ids: detalhes.map((d) => d.resumo.id),
            p_valor_total: valorTotal,
            p_entrada: entrada,
            p_quantidade_parcelas: qtd,
            p_periodicidade: per,
            p_primeiro_vencimento: venc,
            p_forma_entrada: forma,
            p_data: data,
          });
          return `Acordo nº ${String(r.numero)} criado.`;
        });
      },
    },
    {
      nome: 'preparar_lancamento_caixa',
      titulo: 'Preparar lançamento no caixa',
      descricao: 'Prepara uma entrada (APORTE, OUTROS) ou saída (DESPESA, RETIRADA, OUTROS) manual no caixa. Não grava.',
      entrada: {
        tipo: z.enum(['ENTRADA', 'SAIDA']),
        categoria: z.enum(['APORTE', 'DESPESA', 'RETIRADA', 'OUTROS']),
        valor: esquemaReais,
        descricao: z.string().min(2),
        data: z.string().optional(),
        forma: z.enum(FORMAS).default('PIX'),
      },
      somenteLeitura: false,
      async executar(a) {
        const tipo = String(a.tipo);
        const cat = String(a.categoria);
        if ((tipo === 'ENTRADA' && !['APORTE', 'OUTROS'].includes(cat)) || (tipo === 'SAIDA' && !['DESPESA', 'RETIRADA', 'OUTROS'].includes(cat))) {
          throw new ErroFerramenta('Entrada aceita APORTE ou OUTROS; saída aceita DESPESA, RETIRADA ou OUTROS.');
        }
        const valor = reais(a.valor, 'Valor');
        if (valor <= 0) throw new ErroFerramenta('Informe um valor maior que zero.');
        const data = dataOpcional(a.data, 'Data', diaDeHoje());
        if (data > diaDeHoje()) throw new ErroFerramenta('A data não pode ser no futuro.');
        const forma = String(a.forma ?? 'PIX');
        const resumoTxt = `${tipo === 'ENTRADA' ? 'Entrada' : 'Saída'} no caixa: ${tipo === 'ENTRADA' ? '+' : '−'} ${brl(valor)} · ${ROTULO_CATEGORIA_CAIXA[cat]} · "${String(a.descricao).trim()}" · ${ROTULO_FORMA[forma]} · ${formatarDataBR(data)}`;
        return preparar(resumoTxt, async (chave) => {
          await rpc('lancar_caixa', { p_chave: chave, p_tipo: tipo, p_categoria: cat, p_valor: valor, p_descricao: String(a.descricao).trim(), p_data: data, p_forma: forma });
          return 'Lançamento registrado no caixa.';
        });
      },
    },
    {
      nome: 'preparar_registro_cobranca',
      titulo: 'Preparar registro de cobrança',
      descricao: 'Prepara o registro de um contato de cobrança (ligação, visita, WhatsApp) na parcela em aberto mais antiga do contrato, com resultado e promessa de pagamento. Não grava.',
      entrada: {
        contrato: z.number().int().positive(),
        canal: z.enum(['WHATSAPP', 'LIGACAO', 'VISITA', 'SMS', 'EMAIL']).default('LIGACAO'),
        resultado: z.string().optional().describe('Ex.: "disse que paga sexta"'),
        promessa_pagamento: z.string().optional().describe('Data prometida (AAAA-MM-DD ou DD/MM/AAAA)'),
      },
      somenteLeitura: false,
      async executar(a) {
        const { resumo, parcelas } = await contratoPorNumero(Number(a.contrato));
        const p = parcelas.filter((x) => x.status === 'EM_ABERTO' || x.status === 'PARCIAL').sort((x, y) => x.vencimento.localeCompare(y.vencimento))[0];
        if (!p) throw new ErroFerramenta(`${nomeContrato(resumo)} não tem parcela em aberto.`);
        const promessa = a.promessa_pagamento ? dataOpcional(a.promessa_pagamento, 'Promessa', diaDeHoje()) : null;
        if (promessa && promessa < diaDeHoje()) throw new ErroFerramenta('A promessa precisa ser hoje ou depois.');
        const resumoTxt = `Registrar ${String(a.canal ?? 'LIGACAO').toLowerCase()} com ${resumo.cliente_nome} (${nomeContrato(resumo)}, parcela ${p.numero}, devido ${brl(p.total_devido)})${a.resultado ? ` · resultado: "${String(a.resultado)}"` : ''}${promessa ? ` · prometeu pagar em ${formatarDataBR(promessa)}` : ''}`;
        return preparar(resumoTxt, async () => {
          const { error } = await sb.from('cobranca_registros').insert({
            cliente_id: resumo.cliente_id,
            emprestimo_id: resumo.id,
            parcela_id: p.id,
            canal: String(a.canal ?? 'LIGACAO'),
            status: 'ENVIADA',
            resultado: a.resultado ? String(a.resultado) : null,
            total_devido: p.total_devido,
            dias_atraso: p.dias_atraso,
            promessa_pagamento: promessa,
          } as never);
          if (error) throw error;
          return 'Contato de cobrança registrado.';
        });
      },
    },
    {
      nome: 'confirmar_operacao',
      titulo: 'Confirmar operação',
      descricao:
        'Grava uma operação preparada. SÓ chame depois de mostrar o resumo ao usuário e ele responder que sim, explicitamente. Nunca confirme por conta própria.',
      entrada: { codigo: z.string().uuid() },
      somenteLeitura: false,
      async executar({ codigo }) {
        const p = pendentes.get(String(codigo));
        if (!p) throw new ErroFerramenta('Código não encontrado: a operação já foi feita, cancelada ou expirou. Prepare de novo.');
        if (p.expira < agora()) {
          pendentes.delete(String(codigo));
          throw new ErroFerramenta('A preparação expirou (15 minutos). Prepare de novo para recalcular os valores.');
        }
        const resultado = await p.gravar(String(codigo));
        pendentes.delete(String(codigo));
        return `✅ ${resultado}`;
      },
    },
    {
      nome: 'cancelar_operacao',
      titulo: 'Cancelar operação preparada',
      descricao: 'Descarta uma operação preparada (nada é gravado).',
      entrada: { codigo: z.string() },
      somenteLeitura: true,
      async executar({ codigo }) {
        return pendentes.delete(String(codigo)) ? 'Operação descartada. Nada foi gravado.' : 'Não havia operação com esse código.';
      },
    },
  ];
  return ferramentas;
}

/** Executa uma ferramenta e transforma erros em mensagem em português. */
export async function rodar(f: Ferramenta, args: Record<string, unknown>): Promise<{ texto: string; erro: boolean }> {
  try {
    return { texto: await f.executar(args), erro: false };
  } catch (e) {
    const msg = e instanceof ErroFerramenta || (e instanceof Error && e.name === 'ErroPagamento') ? e.message : mensagemDeErro(e);
    return { texto: `Erro: ${msg}`, erro: true };
  }
}

export const INSTRUCOES = `MCP do AlfaJuros — gestão de empréstimos do usuário (valores em reais, datas no fuso de São Paulo).
Consultas respondem direto. Operações são em DUAS etapas: as ferramentas preparar_* não gravam nada; mostre o resumo ao usuário em português e só chame confirmar_operacao com o código se ele disser que sim. Nunca confirme sem um "sim" explícito do usuário para aquele resumo.
Estornos, exclusões e baixas como perda não estão disponíveis aqui: oriente o usuário a fazer pela tela do sistema.`;
