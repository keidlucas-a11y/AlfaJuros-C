import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CalendarClock,
  Eye,
  EyeOff,
  Handshake,
  Landmark,
  Megaphone,
  PlusCircle,
  ShoppingBag,
  TrendingUp,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { Cartao, Esqueleto, EstadoErro, EstadoVazio, Etiqueta, IconeCor, Indicador, Rotulo, Valor, ValorAnimado } from '@/components/ui/Exibicao';
import { cn } from '@/lib/cn';
import { formatarDataBR, hoje } from '@/lib/datas';
import { centavos, formatarBRL } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { gravarPreferencia, lerPreferencia } from '@/lib/preferencias';
import { useNomeUsuario } from '@/features/auth/sessao';
import { AvatarUsuario } from '@/features/perfil/AvatarUsuario';
import { useLancamentos } from '@/features/caixa/api';
import { useSalvarConfiguracoes, useUsarCaixa } from '@/features/configuracoes/api';
import { useAvisos } from '@/components/ui/Feedback';
import { useParcelasAbertas } from '@/features/cobrancas/api';
import { usePagamentosTodos, useResumosEmprestimos } from '@/features/emprestimos/api';
import { nomeContrato } from '@/features/emprestimos/rotulos';
import { CobrancasPainel } from './BlocoCobrancas';
import { ExtratoLucro } from './ExtratoLucro';
import { GraficoRecebido } from './GraficoRecebido';
import { calcularIndicadores } from './indicadores';

const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeDoMes = (mes: string) => NOMES_MES[Number(mes.slice(5, 7)) - 1]!;
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** "R$ 1.350" — sem centavos, para caber nos botões de mês. */
const compacto = (v: number) => formatarBRL(centavos(Math.round(v / 100) * 100)).replace(/,00$/, '');
const plural = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);

function Dinheiro({ valor }: { valor: number }) {
  return (
    <>
      {valor < 0 && '− '}
      <ValorAnimado centavos={centavos(Math.abs(valor))} />
    </>
  );
}

/** Ordem de entrada em cascata. */
const ordem = (i: number) => ({ '--i': i }) as CSSProperties;

/** Atalho redondo do topo (acordos, simulador, brique) — como na versão antiga. */
function Atalho({ para, rotulo, children, cor }: { para: string; rotulo: string; children: ReactNode; cor: string }) {
  return (
    <Link
      to={para}
      title={rotulo}
      aria-label={rotulo}
      className={cn(
        'group flex size-10 items-center justify-center rounded-xl border border-borda bg-superficie-2 shadow-sm transition-all hover:-translate-y-0.5 active:scale-95 [&>svg]:size-5 [&>svg]:transition-transform group-hover:[&>svg]:scale-110',
        cor,
      )}
    >
      {children}
    </Link>
  );
}

/** Botão grande de ação rápida (criar cliente / criar empréstimo). */
function AcaoRapida({ para, icone, children }: { para: string; icone: ReactNode; children: ReactNode }) {
  return (
    <Link
      to={para}
      className="vidro cartao-neon group flex items-center justify-center gap-2 rounded-xl border border-marca/35 bg-superficie p-2.5 text-xs font-bold shadow-cartao active:scale-[0.99] sm:gap-3 sm:rounded-2xl sm:p-4 sm:text-base"
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-marca/30 bg-marca/10 text-marca transition-all group-hover:scale-110 group-hover:shadow-[0_0_18px_-4px_rgb(var(--neon)/0.7)] sm:size-9 sm:rounded-xl [&>svg]:size-4 sm:[&>svg]:size-5">
        {icone}
      </span>
      <span className="truncate">{children}</span>
    </Link>
  );
}

export function PaginaPainel() {
  const nomeCompleto = useNomeUsuario();
  const contratos = useResumosEmprestimos();
  const parcelas = useParcelasAbertas();
  const pagamentos = usePagamentosTodos();
  const lancamentos = useLancamentos();
  const usarCaixa = useUsarCaixa();
  const salvarConfig = useSalvarConfiguracoes();
  const avisos = useAvisos();
  const alternarCaixa = async () => {
    try {
      await salvarConfig.mutateAsync({ usar_caixa: !usarCaixa });
    } catch (e) {
      avisos.erro(mensagemDeErro(e));
    }
  };
  const dataHoje = hoje();
  const [mostrarValores, setMostrarValoresEstado] = useState(() => lerPreferencia<boolean>('painel.mostrarValores', true));
  const setMostrarValores = (v: boolean) => {
    setMostrarValoresEstado(v);
    gravarPreferencia('painel.mostrarValores', v);
  };
  const oculto = !mostrarValores;
  const [extratoAberto, setExtratoAberto] = useState(false);
  /** Mês escolhido no "Meu lucro" ('YYYY-MM'), 'TODOS', ou null = mês atual. */
  const [mesLucro, setMesLucro] = useState<string | null>(null);

  const consultas = [contratos, parcelas, pagamentos, lancamentos];
  const erro = consultas.find((c) => c.isError)?.error;
  const pronto = contratos.data && parcelas.data && pagamentos.data && lancamentos.data;

  const ind = useMemo(
    () =>
      pronto
        ? calcularIndicadores({ contratos: contratos.data!, parcelas: parcelas.data!, pagamentos: pagamentos.data!, lancamentos: lancamentos.data!, hoje: dataHoje })
        : null,
    [pronto, contratos.data, parcelas.data, pagamentos.data, lancamentos.data, dataHoje],
  );

  const mesAtual = ind?.serie.at(-1)?.mes ?? '';
  const filtroLucro = mesLucro ?? mesAtual;
  const lucroEscolhido = !ind
    ? null
    : filtroLucro === 'TODOS'
      ? { lucro: ind.acumulado.lucro, recebido: ind.acumulado.recebido, selo: 'todos os meses', rotuloRecebido: 'Recebido total', aria: 'Lucro de todos os meses' }
      : {
          ...(ind.serieAno.find((m) => m.mes === filtroLucro) ?? { lucro: 0, recebido: 0 }),
          selo: filtroLucro === mesAtual ? 'este mês' : `${nomeDoMes(filtroLucro)}/${filtroLucro.slice(2, 4)}`,
          rotuloRecebido: filtroLucro === mesAtual ? 'Recebido no mês' : `Recebido em ${nomeDoMes(filtroLucro).slice(0, 3)}`,
          aria: filtroLucro === mesAtual ? 'Lucro este mês' : `Lucro em ${nomeDoMes(filtroLucro)}`,
        };

  const nome = nomeCompleto.split(' ')[0];
  const hora = Number(new Intl.DateTimeFormat('pt-BR', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' }).format(new Date()));
  const saudacao = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';

  if (erro) return <EstadoErro mensagem={mensagemDeErro(erro)} aoTentarDeNovo={() => consultas.forEach((c) => void c.refetch())} />;

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {/* 1. Saudação + atalhos */}
      <Cartao className="surgir flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <Link to="/perfil" aria-label="Meu perfil" className="transition-transform hover:scale-105">
            <AvatarUsuario tamanho="lg" className="brilho-neon" />
          </Link>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-texto-suave">{saudacao},</p>
            <h1 className="truncate text-xl font-black tracking-tight sm:text-2xl">{nome || 'bem-vindo'} 👋</h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Atalho para="/acordos" rotulo="Acordos" cor="text-amber-500 hover:border-amber-500/40 dark:text-amber-400">
            <Handshake />
          </Atalho>
          <Atalho para="/simulador" rotulo="Simulador" cor="text-cyan-600 hover:border-cyan-500/40 dark:text-cyan-400">
            <Calculator />
          </Atalho>
          <Atalho para="/brique" rotulo="Brique" cor="text-violet-600 hover:border-violet-500/40 dark:text-violet-400">
            <ShoppingBag />
          </Atalho>
        </div>
      </Cartao>

      {/* 2. Ações rápidas */}
      <div className="surgir grid grid-cols-2 gap-2.5 sm:gap-4" style={ordem(1)}>
        <AcaoRapida para="/clientes?novo=1" icone={<UserPlus />}>
          Criar novo cliente
        </AcaoRapida>
        <AcaoRapida para="/emprestimos/novo" icone={<PlusCircle />}>
          Criar novo empréstimo
        </AcaoRapida>
      </div>

      {!ind ? (
        <div className="flex flex-col gap-4" role="status" aria-label="Carregando">
          <Esqueleto className="h-64" />
          <Esqueleto className="h-72" />
        </div>
      ) : ind.contratosAtivos === 0 && ind.serie.every((m) => m.lucro + m.principal === 0) && ind.saldoCaixa === 0 ? (
        <EstadoVazio
          titulo="Tudo pronto para começar"
          descricao="Lance seu dinheiro inicial no Caixa (aporte) e crie o primeiro empréstimo. O painel se preenche sozinho."
          acao={
            <div className="flex gap-4">
              <Link to="/caixa" className="text-sm font-bold text-marca hover:underline">
                Lançar aporte
              </Link>
              <Link to="/emprestimos/novo" className="text-sm font-bold text-marca hover:underline">
                Novo empréstimo
              </Link>
            </div>
          }
        />
      ) : (
        <>
          {/* 3. Resumo financeiro */}
          <Cartao className="surgir flex flex-col gap-4" style={ordem(2)}>
            <div className="flex items-center justify-between border-b border-borda pb-3">
              <Rotulo>Resumo financeiro</Rotulo>
              <div className="flex items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={usarCaixa}
                aria-label="Mostrar saldo em caixa"
                title={usarCaixa ? 'Esconder o saldo em caixa' : 'Mostrar o saldo em caixa'}
                disabled={salvarConfig.isPending}
                onClick={() => void alternarCaixa()}
                className={cn(
                  'flex h-8 items-center gap-2 rounded-lg border px-2.5 text-xs font-bold transition-all disabled:opacity-60',
                  usarCaixa ? 'border-marca/40 bg-marca-suave text-marca' : 'border-borda bg-superficie-2 text-texto-suave hover:text-texto',
                )}
              >
                <Landmark className="size-4" aria-hidden />
                Caixa
                <span className={cn('flex h-4 w-7 items-center rounded-full p-0.5', usarCaixa ? 'justify-end bg-marca' : 'justify-start bg-borda')} aria-hidden>
                  <span className={cn('size-3 rounded-full', usarCaixa ? 'bg-sobre-marca' : 'bg-superficie-solida')} />
                </span>
              </button>
              <button
                type="button"
                onClick={() => setMostrarValores(!mostrarValores)}
                className="flex size-8 items-center justify-center rounded-lg border border-borda bg-superficie-2 text-texto-suave transition-all hover:text-texto"
                aria-label={mostrarValores ? 'Ocultar valores' : 'Mostrar valores'}
                aria-pressed={!mostrarValores}
              >
                {mostrarValores ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
              </button>
              </div>
            </div>

            {/* Meu lucro (destaque) */}
            <div className="borda-viva relative overflow-clip rounded-2xl border border-marca/25 bg-gradient-to-r from-superficie-2 via-superficie-2 to-marca/10 p-4 sm:p-5">
              <div className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-marca/15 blur-3xl" aria-hidden />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider">Meu lucro</span>
                  <span className="ponto-vivo size-2 rounded-full bg-marca" aria-hidden />
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="flex items-center gap-2 rounded-xl border border-borda bg-superficie px-3 py-1.5 text-xs">
                    <span className="text-texto-suave">{lucroEscolhido!.rotuloRecebido}:</span>
                    <span className="font-mono font-black">{oculto ? 'R$ •••' : <Dinheiro valor={lucroEscolhido!.recebido} />}</span>
                  </span>
                  <span className="flex items-center gap-2 rounded-xl border border-marca/30 bg-superficie px-3 py-1.5 text-xs" aria-label="Lucro acumulado total">
                    <span className="text-texto-suave">Acumulado total:</span>
                    <span className="font-mono font-black text-marca">{oculto ? 'R$ •••' : <Dinheiro valor={ind.acumulado.lucro} />}</span>
                  </span>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-baseline gap-2">
                <p className="texto-neon font-mono text-3xl font-black tracking-tight text-marca sm:text-5xl" aria-label={lucroEscolhido!.aria}>
                  {oculto ? 'R$ •••' : <Dinheiro valor={lucroEscolhido!.lucro} />}
                </p>
                <span className="rounded-lg border border-marca/25 bg-marca/10 px-2.5 py-0.5 text-xs font-extrabold text-marca">{lucroEscolhido!.selo}</span>
              </div>
              <p className="mt-1 text-xs text-texto-suave">Juros e multas recebidos (capital devolvido não conta como lucro).</p>
              <div className="mt-2 flex flex-wrap gap-4">
                <button type="button" onClick={() => setExtratoAberto(true)} className="inline-flex items-center gap-1 text-xs font-bold text-marca hover:underline">
                  Ver extrato <ArrowRight className="size-3.5" aria-hidden />
                </button>
                <Link to="/relatorios" className="inline-flex items-center gap-1 text-xs font-bold text-marca hover:underline">
                  Ver relatório <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </div>

              {/* Lucro por mês: escolhe o mês mostrado acima */}
              <div className="mt-4 flex flex-col gap-2 border-t border-borda pt-3 sm:flex-row sm:items-start">
                <span className="shrink-0 text-[11px] sm:pt-1.5 font-extrabold uppercase tracking-wider text-texto-suave">Lucro por mês</span>
                <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0" role="group" aria-label="Lucro por mês">
                  {[...ind.serie].reverse().map((m) => {
                    const ativo = filtroLucro === m.mes;
                    return (
                      <button
                        key={m.mes}
                        type="button"
                        aria-pressed={ativo}
                        onClick={() => setMesLucro(m.mes)}
                        className={cn(
                          'shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-bold transition-all active:scale-95',
                          ativo
                            ? 'border-marca bg-marca text-sobre-marca shadow-[0_0_16px_-6px_rgb(var(--neon)/0.8)]'
                            : 'border-borda bg-superficie text-texto-suave hover:border-marca/40 hover:text-texto',
                        )}
                      >
                        {maiuscula(nomeDoMes(m.mes))}: <span className="font-mono">{oculto ? 'R$ •••' : compacto(m.lucro)}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={filtroLucro === 'TODOS'}
                    onClick={() => setMesLucro('TODOS')}
                    className={cn(
                      'shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-bold transition-all active:scale-95',
                      filtroLucro === 'TODOS'
                        ? 'border-marca bg-marca text-sobre-marca shadow-[0_0_16px_-6px_rgb(var(--neon)/0.8)]'
                        : 'border-borda bg-superficie text-texto-suave hover:border-marca/40 hover:text-texto',
                    )}
                  >
                    Todos os meses
                  </button>
                </div>
              </div>
            </div>

            <div className={cn('cascata grid grid-cols-2 gap-3', usarCaixa ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
              <Link to="/emprestimos" className="block">
                <Indicador
                  rotulo="Capital na rua"
                  cor="azul"
                  icone={<Wallet />}
                  oculto={oculto}
                  valor={<Dinheiro valor={ind.capitalNaRua} />}
                  detalhe={plural(ind.contratosAtivos, 'contrato ativo', 'contratos ativos')}
                  className="transition-colors hover:border-blue-500/40"
                />
              </Link>
              <Indicador
                rotulo="A receber"
                cor="ciano"
                icone={<TrendingUp />}
                oculto={oculto}
                valor={<Dinheiro valor={ind.aReceber} />}
                detalhe={ind.encargosEmAtraso > 0 ? <>inclui {oculto ? '•••' : <Valor centavos={centavos(ind.encargosEmAtraso)} />} de multa e juros</> : 'Saldo dos contratos ativos'}
              />
              <Link to="/cobrancas" className="block">
                <Indicador
                  rotulo="Em atraso"
                  cor="rosa"
                  icone={<AlertTriangle />}
                  oculto={oculto}
                  destaque={ind.emAtraso.valor > 0 ? 'perigo' : undefined}
                  valor={<Dinheiro valor={ind.emAtraso.valor} />}
                  detalhe={ind.emAtraso.contratos > 0 ? `${plural(ind.emAtraso.contratos, 'contrato', 'contratos')} de ${plural(ind.emAtraso.clientes, 'cliente', 'clientes')}` : 'Ninguém atrasado'}
                  className="transition-colors hover:border-rose-500/40"
                />
              </Link>
              {usarCaixa && (
              <Link to="/caixa" className="block">
                <Indicador
                  rotulo="Saldo em caixa"
                  cor="lima"
                  icone={<Landmark />}
                  oculto={oculto}
                  destaque={ind.saldoCaixa < 0 ? 'perigo' : undefined}
                  valor={<Dinheiro valor={ind.saldoCaixa} />}
                  detalhe={ind.saldoCaixa < 0 ? 'Negativo: lance seus aportes' : 'Disponível para emprestar'}
                  className="hover:border-marca/40"
                />
              </Link>
              )}
            </div>
          </Cartao>

          <ExtratoLucro
            key={extratoAberto ? 'aberto' : 'fechado'}
            mesInicial={filtroLucro === 'TODOS' ? undefined : filtroLucro}
            aberto={extratoAberto} aoFechar={() => setExtratoAberto(false)} pagamentos={pagamentos.data!} contratos={contratos.data!} hoje={dataHoje} />

          {/* 4. Cobranças a receber (período, totais, cobrar e receber direto daqui) */}
          <div className="surgir" style={ordem(3)}>
            <CobrancasPainel parcelas={parcelas.data!} contratos={contratos.data!} pagamentos={pagamentos.data!} hoje={dataHoje} oculto={oculto} />
          </div>

          <div className="surgir grid gap-5 lg:grid-cols-[1fr_340px]" style={ordem(4)}>
            <Cartao className="relative flex flex-col gap-4 overflow-hidden">
              <div className="pointer-events-none absolute -left-24 -top-24 size-64 rounded-full bg-marca/10 blur-3xl" aria-hidden />
              <div className="relative flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 font-black">
                    <IconeCor cor="lima" className="size-7">
                      <TrendingUp />
                    </IconeCor>
                    Recebimentos
                  </h2>
                  <p className="text-xs text-texto-suave">O que entrou (estornos não contam) e o que ainda vai vencer</p>
                </div>
              </div>
              <GraficoRecebido pagamentos={pagamentos.data!} parcelas={parcelas.data!} contratos={contratos.data!} hoje={dataHoje} />
              <p className="text-xs text-texto-suave">
                Emprestado este mês: <Valor centavos={centavos(ind.mes.emprestado)} /> em {plural(ind.mes.novosContratos, 'contrato novo', 'contratos novos')}.
                {ind.emAnalise > 0 && (
                  <>
                    {' '}
                    <Link to="/emprestimos" className="font-bold text-marca hover:underline">
                      {plural(ind.emAnalise, 'proposta', 'propostas')} em análise
                    </Link>
                    .
                  </>
                )}
              </p>
            </Cartao>

            <div className="flex flex-col gap-5">
              <Cartao className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-black">
                    <IconeCor cor="ambar" className="size-7">
                      <CalendarClock />
                    </IconeCor>
                    Vence hoje
                  </h2>
                  <span className="text-sm font-bold">
                    <Valor centavos={centavos(ind.venceHoje.valor)} />
                  </span>
                </div>
                {ind.venceHoje.itens.length === 0 ? (
                  <p className="text-sm text-texto-suave">Nenhuma parcela vence hoje.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-borda text-sm" aria-label="Vencem hoje">
                    {ind.venceHoje.itens.slice(0, 5).map(({ parcela, contrato }) => (
                      <li key={parcela.id} className="flex items-center justify-between gap-2 py-1.5">
                        <Link to={`/emprestimos/${contrato.id}`} className="min-w-0 truncate font-semibold hover:underline">
                          {contrato.cliente_nome}
                        </Link>
                        <Valor centavos={centavos(parcela.total_devido)} />
                      </li>
                    ))}
                  </ul>
                )}
                <div className="rounded-xl border border-borda bg-superficie-2 p-2.5">
                  <p className="mb-2 flex justify-between text-[11px] text-texto-suave">
                    <span className="font-bold uppercase tracking-wider">Próximos 7 dias</span>
                    <span>
                      <Valor centavos={centavos(ind.proximos7Dias.valor + ind.venceHoje.valor)} />
                    </span>
                  </p>
                  <ol className="grid grid-cols-7 items-end gap-1" aria-label="Vencimentos dos próximos 7 dias">
                    {ind.proximosDias.map((d, i) => {
                      const maior = Math.max(1, ...ind.proximosDias.map((x) => x.valor));
                      const dia = new Date(`${d.data}T12:00:00Z`);
                      return (
                        <li key={d.data} className="flex flex-col items-center gap-1" title={`${formatarDataBR(d.data)}: ${d.valor ? formatarBRL(centavos(d.valor)) : 'nada vence'}`}>
                          <div className="flex h-12 w-full items-end justify-center">
                            <div
                              className={cn('w-full max-w-5 rounded-t-md', d.valor > 0 ? (i === 0 ? 'bg-alerta shadow-[0_0_10px_-2px_var(--alerta)]' : 'bg-marca') : 'bg-borda')}
                              style={{ height: d.valor > 0 ? `${Math.max(12, (d.valor / maior) * 100)}%` : '3px' }}
                            />
                          </div>
                          <span className={cn('text-[10px] font-bold', i === 0 ? 'text-alerta' : 'text-texto-suave')}>{i === 0 ? 'hoje' : DIAS_SEMANA[dia.getUTCDay()]}</span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </Cartao>

              <Cartao className="flex flex-col gap-3">
                <h2 className="flex items-center gap-2 font-black">
                  <IconeCor cor="rosa" className="size-7">
                    <AlertTriangle />
                  </IconeCor>
                  Maiores atrasos
                </h2>
                {ind.piores.length === 0 ? (
                  <p className="text-sm text-texto-suave">Nenhum contrato atrasado.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-borda text-sm" aria-label="Maiores atrasos">
                    {ind.piores.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-2 py-1.5">
                        <Link to={`/emprestimos/${c.id}`} className="min-w-0 hover:underline">
                          <span className="block truncate font-semibold">{c.cliente_nome}</span>
                          <span className="text-xs text-texto-suave">{nomeContrato(c)}</span>
                        </Link>
                        <div className="flex flex-col items-end gap-1">
                          <Valor centavos={centavos(c.total_devido)} forte />
                          <div className="flex items-center gap-1.5">
                            <span className="h-1.5 w-16 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
                              <span className="block h-full rounded-full bg-perigo" style={{ width: `${Math.min(100, (c.dias_atraso / 90) * 100)}%` }} />
                            </span>
                            <Etiqueta tom="perigo">{c.dias_atraso} dias</Etiqueta>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {ind.emAtraso.contratos > 0 && (
                  <Link to="/cobrancas" className="inline-flex items-center gap-1 text-sm font-bold text-marca hover:underline">
                    <Megaphone className="size-4" aria-hidden /> Ir para cobranças
                  </Link>
                )}
              </Cartao>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
