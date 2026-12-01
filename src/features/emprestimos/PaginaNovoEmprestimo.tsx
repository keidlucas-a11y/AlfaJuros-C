import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertTriangle, ArrowLeft, Ban } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoArea, CampoMoeda, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import { CabecalhoPagina, Cartao, Esqueleto, EstadoErro, Valor } from '@/components/ui/Exibicao';
import { useAvisos } from '@/components/ui/Feedback';
import { gerarVencimentos, ROTULO_PERIODICIDADE, type Periodicidade } from '@/lib/cronograma';
import { adicionarDias, adicionarMeses, ehDataISOValida, formatarDataBR, hoje, type DataISO } from '@/lib/datas';
import { centavos, formatarBRL, type Centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { formatarPercentual, parsePercentualBR, percentualParaCampo } from '@/lib/formatacao';
import { calcularContrato, type ContratoCalculado } from '@/lib/juros';
import { useListaClientes } from '@/features/clientes/api';
import type { Cliente } from '@/features/clientes/esquema';
import { SeletorCliente } from '@/features/clientes/SeletorCliente';
import { useConfiguracoes, type Configuracoes } from '@/features/configuracoes/api';
import { useCriarEmprestimo, useResumosDoCliente } from './api';
import { FORMAS_PAGAMENTO } from './rotulos';

const PERIODICIDADES = Object.entries(ROTULO_PERIODICIDADE).map(([valor, rotulo]) => ({ valor, rotulo }));

const percentual = (nome: string, max: number) =>
  z.string().refine((t) => {
    const v = parsePercentualBR(t);
    return v !== null && v <= max;
  }, `${nome}: use um número de 0 a ${max}, com até 4 casas (ex.: 35 ou 2,5).`);

const esquema = z
  .object({
    cliente_id: z.string().min(1, 'Escolha o cliente.'),
    valor: z.number().int().positive('Informe o valor emprestado.').max(100_000_000_00, 'Valor alto demais.'),
    taxa: percentual('Taxa', 1000),
    parcelas: z.number({ error: 'Informe a quantidade de parcelas.' }).int('Use um número inteiro.').min(1, 'Mínimo 1 parcela.').max(360, 'Máximo 360 parcelas.'),
    periodicidade: z.enum(['DIARIO', 'SEMANAL', 'QUINZENAL', 'MENSAL']),
    data_emprestimo: z.string().refine((d) => ehDataISOValida(d) && d <= hoje(), 'Data inválida ou no futuro.'),
    primeiro_vencimento: z.string().refine((d): boolean => ehDataISOValida(d), 'Data inválida.'),
    forma_liberacao: z.enum(FORMAS_PAGAMENTO.map((f) => f.valor) as [string, ...string[]]),
    multa_tipo: z.enum(['VALOR', 'PERCENTUAL']),
    multa_valor: z.number().int().nonnegative(),
    multa_percentual: percentual('Multa', 100),
    mesma_taxa_atraso: z.boolean(),
    juros_atraso: z.string(),
    finalidade: z.string().trim().max(200),
    observacoes: z.string().trim().max(2000),
    em_analise: z.boolean(),
  })
  .refine((d) => d.primeiro_vencimento >= d.data_emprestimo, {
    path: ['primeiro_vencimento'],
    message: 'O primeiro vencimento não pode ser antes da data do empréstimo.',
  })
  .refine((d) => d.mesma_taxa_atraso || (parsePercentualBR(d.juros_atraso) ?? -1) >= 0, {
    path: ['juros_atraso'],
    message: 'Informe a taxa de atraso (ex.: 35).',
  });

type Formulario = z.infer<typeof esquema>;

/** Vencimento padrão: um período depois da data do empréstimo. */
export function primeiroVencimentoPadrao(data: DataISO, periodicidade: Periodicidade): DataISO {
  switch (periodicidade) {
    case 'DIARIO':
      return adicionarDias(data, 1);
    case 'SEMANAL':
      return adicionarDias(data, 7);
    case 'QUINZENAL':
      return adicionarDias(data, 15);
    case 'MENSAL':
      return adicionarMeses(data, 1);
  }
}

const PERIODICIDADES_VALIDAS = ['DIARIO', 'SEMANAL', 'QUINZENAL', 'MENSAL'] as const;

/** Valores iniciais: padrões da conta, sobrescritos pelo que veio do Simulador na URL (?valor=&taxa=&parcelas=&periodicidade=). */
function valoresIniciais(cfg: Configuracoes | null, parametros: URLSearchParams): Formulario {
  const data = hoje();
  const valor = Number(parametros.get('valor'));
  const taxa = parsePercentualBR(parametros.get('taxa') ?? '');
  const parcelas = Number(parametros.get('parcelas'));
  const per = parametros.get('periodicidade');
  const periodicidade: Periodicidade = PERIODICIDADES_VALIDAS.includes(per as Periodicidade) ? (per as Periodicidade) : 'MENSAL';
  return {
    cliente_id: parametros.get('cliente') ?? '',
    valor: Number.isInteger(valor) && valor > 0 ? valor : 0,
    taxa: percentualParaCampo(taxa ?? Number(cfg?.taxa_juros_padrao ?? 35)),
    parcelas: Number.isInteger(parcelas) && parcelas >= 1 && parcelas <= 360 ? parcelas : 1,
    periodicidade,
    data_emprestimo: data,
    primeiro_vencimento: primeiroVencimentoPadrao(data, periodicidade),
    forma_liberacao: 'PIX',
    multa_tipo: cfg?.multa_tipo_padrao === 'PERCENTUAL' ? 'PERCENTUAL' : 'VALOR',
    multa_valor: Number(cfg?.multa_valor_padrao ?? 1000),
    multa_percentual: percentualParaCampo(Number(cfg?.multa_percentual_padrao ?? 0)),
    mesma_taxa_atraso: cfg?.juros_atraso_padrao === null || cfg?.juros_atraso_padrao === undefined,
    juros_atraso: cfg?.juros_atraso_padrao !== null && cfg?.juros_atraso_padrao !== undefined ? percentualParaCampo(Number(cfg.juros_atraso_padrao)) : '',
    finalidade: '',
    observacoes: '',
    em_analise: false,
  };
}

export function PaginaNovoEmprestimo() {
  const [parametros] = useSearchParams();
  const configuracoes = useConfiguracoes();

  if (configuracoes.isPending) {
    return (
      <div className="flex flex-col gap-4" role="status" aria-label="Carregando">
        <Esqueleto className="h-10 w-64" />
        <Esqueleto className="h-96 w-full" />
      </div>
    );
  }
  if (configuracoes.isError) return <EstadoErro mensagem={mensagemDeErro(configuracoes.error)} aoTentarDeNovo={() => configuracoes.refetch()} />;
  return <FormularioEmprestimo iniciais={valoresIniciais(configuracoes.data, parametros)} />;
}

function FormularioEmprestimo({ iniciais }: { iniciais: Formulario }) {
  const navegar = useNavigate();
  const avisos = useAvisos();
  const criar = useCriarEmprestimo();
  const clientes = useListaClientes();
  // Uma chave por tentativa de criação: repetir o envio (duplo clique, rede) não cria dois contratos.
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [vencimentoEditado, setVencimentoEditado] = useState(false);

  const { register, control, handleSubmit, setValue, formState } = useForm<Formulario>({
    resolver: zodResolver(esquema),
    defaultValues: iniciais,
  });
  const erros = formState.errors;
  const v = useWatch({ control });

  const cliente = clientes.data?.find((c) => c.id === v.cliente_id) ?? null;
  const taxa = parsePercentualBR(v.taxa ?? '');
  const simulacao = useMemo<{ contrato: ContratoCalculado; vencimentos: DataISO[] } | null>(() => {
    if (!v.valor || v.valor <= 0 || taxa === null || !v.parcelas || v.parcelas < 1 || v.parcelas > 360) return null;
    if (!v.primeiro_vencimento || !ehDataISOValida(v.primeiro_vencimento)) return null;
    try {
      return {
        contrato: calcularContrato(centavos(v.valor), taxa, v.parcelas),
        vencimentos: gerarVencimentos(v.primeiro_vencimento, v.parcelas, (v.periodicidade ?? 'MENSAL') as Periodicidade),
      };
    } catch {
      return null;
    }
  }, [v.valor, taxa, v.parcelas, v.primeiro_vencimento, v.periodicidade]);

  const ajustarVencimento = (data: string | undefined, periodicidade: string | undefined) => {
    if (vencimentoEditado || !data || !ehDataISOValida(data)) return;
    setValue('primeiro_vencimento', primeiroVencimentoPadrao(data, (periodicidade ?? 'MENSAL') as Periodicidade), { shouldValidate: true });
  };

  const bloqueado = cliente?.status === 'BLOQUEADO';

  const enviar = handleSubmit(async (d) => {
    if (bloqueado) return;
    try {
      const r = await criar.mutateAsync({
        p_chave: chave,
        p_cliente_id: d.cliente_id,
        p_valor: d.valor,
        p_taxa: parsePercentualBR(d.taxa)!,
        p_quantidade_parcelas: d.parcelas,
        p_periodicidade: d.periodicidade,
        p_primeiro_vencimento: d.primeiro_vencimento,
        p_data_emprestimo: d.data_emprestimo,
        p_forma_liberacao: d.forma_liberacao,
        p_multa_tipo: d.multa_tipo,
        p_multa_valor: d.multa_valor,
        p_multa_percentual: parsePercentualBR(d.multa_percentual) ?? 0,
        ...(d.mesma_taxa_atraso ? {} : { p_juros_atraso: parsePercentualBR(d.juros_atraso)! }),
        ...(d.finalidade ? { p_finalidade: d.finalidade } : {}),
        ...(d.observacoes ? { p_observacoes: d.observacoes } : {}),
        p_em_analise: d.em_analise,
      });
      setChave(crypto.randomUUID());
      avisos.sucesso(d.em_analise ? `Proposta nº ${r.numero} salva para análise.` : `Contrato nº ${r.numero} criado.`);
      navegar(`/emprestimos/${r.emprestimo_id}`, { replace: true });
    } catch (erro) {
      avisos.erro(mensagemDeErro(erro));
    }
  });

  return (
    <>
      <Link to="/emprestimos" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-texto-suave hover:text-texto">
        <ArrowLeft className="size-4" aria-hidden /> Empréstimos
      </Link>
      <CabecalhoPagina titulo="Novo empréstimo" descricao="Confira a simulação ao lado antes de confirmar." />

      <form onSubmit={enviar} noValidate className="grid gap-5 lg:grid-cols-[1fr_380px] lg:items-start">
        <div className="flex flex-col gap-5">
          <Cartao className="flex flex-col gap-4">
            <Controller
              control={control}
              name="cliente_id"
              render={({ field, fieldState }) => (
                <SeletorCliente obrigatorio valor={field.value || null} aoMudar={(c) => field.onChange(c?.id ?? '')} erro={fieldState.error?.message} />
              )}
            />
            {cliente && <AvisosCliente cliente={cliente} valor={v.valor ?? 0} />}
          </Cartao>

          <Cartao className="flex flex-col gap-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-texto-suave">Contrato</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={control}
                name="valor"
                render={({ field, fieldState }) => (
                  <CampoMoeda
                    rotulo="Valor emprestado"
                    obrigatorio
                    valor={field.value ? centavos(field.value) : null}
                    aoMudar={(x) => field.onChange(x ?? 0)}
                    onBlur={field.onBlur}
                    erro={fieldState.error?.message}
                  />
                )}
              />
              <CampoTexto
                rotulo="Taxa de juros (%)"
                obrigatorio
                inputMode="decimal"
                ajuda="Taxa fechada sobre o valor emprestado."
                erro={erros.taxa?.message}
                {...register('taxa')}
              />
              <CampoTexto
                rotulo="Quantidade de parcelas"
                obrigatorio
                type="number"
                inputMode="numeric"
                min={1}
                max={360}
                erro={erros.parcelas?.message}
                {...register('parcelas', { valueAsNumber: true })}
              />
              <CampoSelecao
                rotulo="Periodicidade"
                opcoes={PERIODICIDADES}
                {...register('periodicidade', { onChange: (e) => ajustarVencimento(v.data_emprestimo, e.target.value) })}
              />
              <CampoTexto
                rotulo="Data do empréstimo"
                type="date"
                max={hoje()}
                erro={erros.data_emprestimo?.message}
                {...register('data_emprestimo', { onChange: (e) => ajustarVencimento(e.target.value, v.periodicidade) })}
              />
              <CampoTexto
                rotulo="Primeiro vencimento"
                type="date"
                min={v.data_emprestimo}
                erro={erros.primeiro_vencimento?.message}
                {...register('primeiro_vencimento', { onChange: () => setVencimentoEditado(true) })}
              />
              <CampoSelecao rotulo="Forma de liberação" opcoes={FORMAS_PAGAMENTO} {...register('forma_liberacao')} />
            </div>
          </Cartao>

          <Cartao className="flex flex-col gap-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-texto-suave">Em caso de atraso</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoSelecao
                rotulo="Multa diária"
                opcoes={[
                  { valor: 'VALOR', rotulo: 'Valor fixo por dia' },
                  { valor: 'PERCENTUAL', rotulo: '% do saldo por dia' },
                ]}
                {...register('multa_tipo')}
              />
              {v.multa_tipo === 'PERCENTUAL' ? (
                <CampoTexto rotulo="% por dia" inputMode="decimal" erro={erros.multa_percentual?.message} {...register('multa_percentual')} />
              ) : (
                <Controller
                  control={control}
                  name="multa_valor"
                  render={({ field }) => (
                    <CampoMoeda rotulo="Valor por dia" valor={centavos(field.value ?? 0)} aoMudar={(x) => field.onChange(x ?? 0)} onBlur={field.onBlur} />
                  )}
                />
              )}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-[var(--marca)]" {...register('mesma_taxa_atraso')} />
              Juros de atraso iguais à taxa do contrato (a cada 30 dias, sobre o total acumulado)
            </label>
            {!v.mesma_taxa_atraso && (
              <CampoTexto rotulo="Juros de atraso a cada 30 dias (%)" inputMode="decimal" erro={erros.juros_atraso?.message} {...register('juros_atraso')} />
            )}
          </Cartao>

          <Cartao className="flex flex-col gap-4">
            <CampoTexto rotulo="Finalidade" placeholder="Ex.: capital de giro, reforma…" {...register('finalidade')} />
            <CampoArea rotulo="Observações" {...register('observacoes')} />
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--marca)]" {...register('em_analise')} />
              <span>
                Salvar como <strong>proposta em análise</strong>
                <span className="block text-texto-suave">O dinheiro só sai do caixa quando você aprovar.</span>
              </span>
            </label>
          </Cartao>
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6">
          <Simulacao simulacao={simulacao} taxa={taxa} />
          <Botao type="submit" tamanho="lg" larguraTotal carregando={formState.isSubmitting} disabled={bloqueado}>
            {v.em_analise ? 'Salvar proposta' : 'Confirmar empréstimo'}
          </Botao>
        </aside>
      </form>
    </>
  );
}

function AvisosCliente({ cliente, valor }: { cliente: Cliente; valor: number }) {
  const contratos = useResumosDoCliente(cliente.id);
  const atrasados = (contratos.data ?? []).filter((c) => c.status === 'ATIVO' && c.parcelas_atrasadas > 0);
  const emAberto = (contratos.data ?? []).filter((c) => c.status === 'ATIVO').reduce((s, c) => s + c.saldo_principal, 0);
  const avisos: { tom: 'perigo' | 'alerta'; texto: string }[] = [];
  if (cliente.status === 'BLOQUEADO') avisos.push({ tom: 'perigo', texto: 'Cliente bloqueado: não pode receber novos empréstimos.' });
  if (atrasados.length > 0) {
    avisos.push({
      tom: 'alerta',
      texto: `Tem ${atrasados.length === 1 ? '1 contrato atrasado' : `${atrasados.length} contratos atrasados`} (${formatarBRL(centavos(atrasados.reduce((s, c) => s + c.total_devido, 0)))} devidos hoje).`,
    });
  }
  if (cliente.limite_credito > 0 && emAberto + valor > cliente.limite_credito) {
    avisos.push({
      tom: 'alerta',
      texto: `Passa do limite de crédito (${formatarBRL(centavos(cliente.limite_credito))}): já tem ${formatarBRL(centavos(emAberto))} emprestados em aberto.`,
    });
  }
  if (avisos.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {avisos.map((a) => (
        <li
          key={a.texto}
          role={a.tom === 'perigo' ? 'alert' : 'status'}
          className={a.tom === 'perigo' ? 'flex gap-2 rounded-xl bg-perigo-suave px-3 py-2 text-sm text-perigo' : 'flex gap-2 rounded-xl bg-alerta-suave px-3 py-2 text-sm text-alerta'}
        >
          {a.tom === 'perigo' ? <Ban className="mt-0.5 size-4 shrink-0" aria-hidden /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />}
          {a.texto}
        </li>
      ))}
    </ul>
  );
}

function Simulacao({ simulacao, taxa }: { simulacao: { contrato: ContratoCalculado; vencimentos: DataISO[] } | null; taxa: number | null }) {
  if (!simulacao) {
    return (
      <Cartao>
        <h2 className="font-bold">Simulação</h2>
        <p className="mt-2 text-sm text-texto-suave">Preencha valor, taxa e parcelas para ver o contrato.</p>
      </Cartao>
    );
  }
  const { contrato, vencimentos } = simulacao;
  const primeira = contrato.parcelas[0]!;
  const ultima = contrato.parcelas[contrato.parcelas.length - 1]!;
  const MOSTRAR = 12;
  return (
    <Cartao className="flex flex-col gap-4" >
      <h2 className="font-bold">Simulação</h2>
      <dl className="grid grid-cols-2 gap-y-2 text-sm">
        <dt className="text-texto-suave">Valor emprestado</dt>
        <dd className="text-right">
          <Valor centavos={contrato.principal} />
        </dd>
        <dt className="text-texto-suave">Juros ({taxa !== null ? formatarPercentual(taxa) : '—'})</dt>
        <dd className="text-right">
          <Valor centavos={contrato.juros} />
        </dd>
        <dt className="font-semibold">Total a receber</dt>
        <dd className="text-right text-lg">
          <Valor centavos={contrato.total} forte />
        </dd>
      </dl>
      <p className="rounded-xl bg-marca-suave px-3 py-2 text-center text-sm text-marca-forte">
        {contrato.parcelas.length === 1 ? (
          <>
            1 parcela de <strong className="valor">{formatarBRL(primeira.valor)}</strong>
          </>
        ) : primeira.valor === ultima.valor ? (
          <>
            {contrato.parcelas.length} parcelas de <strong className="valor">{formatarBRL(primeira.valor)}</strong>
          </>
        ) : (
          <>
            {contrato.parcelas.length - 1} × <strong className="valor">{formatarBRL(primeira.valor)}</strong> + 1 ×{' '}
            <strong className="valor">{formatarBRL(ultima.valor)}</strong>
          </>
        )}
      </p>
      <div>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-texto-suave">Vencimentos</h3>
        <ol className="flex max-h-72 flex-col divide-y divide-borda overflow-y-auto text-sm">
          {contrato.parcelas.slice(0, MOSTRAR).map((p, i) => (
            <li key={p.numero} className="flex justify-between py-1.5">
              <span>
                <span className="text-texto-suave">{p.numero}ª</span> {formatarDataBR(vencimentos[i]!)}
              </span>
              <Valor centavos={p.valor as Centavos} />
            </li>
          ))}
          {contrato.parcelas.length > MOSTRAR && (
            <li className="py-1.5 text-texto-suave">
              … até {formatarDataBR(vencimentos[vencimentos.length - 1]!)} ({contrato.parcelas.length} parcelas)
            </li>
          )}
        </ol>
      </div>
    </Cartao>
  );
}
