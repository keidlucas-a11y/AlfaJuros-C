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
import { hoje } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { gravarPreferencia, lerPreferencia } from '@/lib/preferencias';
import { useNomeUsuario } from '@/features/auth/sessao';
import { useLancamentos } from '@/features/caixa/api';
import { useParcelasAbertas } from '@/features/cobrancas/api';
import { usePagamentosTodos, useResumosEmprestimos } from '@/features/emprestimos/api';
import { nomeContrato } from '@/features/emprestimos/rotulos';
import { GraficoRecebido } from './GraficoRecebido';
import { calcularIndicadores } from './indicadores';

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
  const dataHoje = hoje();
  const [mostrarValores, setMostrarValoresEstado] = useState(() => lerPreferencia<boolean>('painel.mostrarValores', true));
  const setMostrarValores = (v: boolean) => {
    setMostrarValoresEstado(v);
    gravarPreferencia('painel.mostrarValores', v);
  };
  const oculto = !mostrarValores;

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

  const nome = nomeCompleto.split(' ')[0];
  const iniciais = nomeCompleto
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  const hora = Number(new Intl.DateTimeFormat('pt-BR', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' }).format(new Date()));
  const saudacao = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';

  if (erro) return <EstadoErro mensagem={mensagemDeErro(erro)} aoTentarDeNovo={() => consultas.forEach((c) => void c.refetch())} />;

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {/* 1. Saudação + atalhos */}
      <Cartao className="surgir flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <span className="brilho-neon flex size-12 shrink-0 items-center justify-center rounded-2xl border-2 border-marca/40 bg-gradient-to-tr from-marca/30 via-cyan-500/15 to-marca/10 text-lg font-black sm:size-14 sm:text-xl">
            {iniciais || '?'}
          </span>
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

            {/* Meu lucro (destaque) */}
            <div className="borda-viva relative overflow-hidden rounded-2xl border border-marca/25 bg-gradient-to-r from-superficie-2 via-superficie-2 to-marca/10 p-4 sm:p-5">
              <div className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-marca/15 blur-3xl" aria-hidden />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider">Meu lucro</span>
                  <span className="ponto-vivo size-2 rounded-full bg-marca" aria-hidden />
                </div>
                <span className="flex items-center gap-2 rounded-xl border border-marca/30 bg-superficie px-3 py-1.5 text-xs">
                  <span className="text-texto-suave">Recebido no mês:</span>
                  <span className="font-mono font-black text-marca">{oculto ? 'R$ •••' : <Dinheiro valor={ind.mes.recebido} />}</span>
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-baseline gap-2">
                <p className="texto-neon font-mono text-3xl font-black tracking-tight text-marca sm:text-5xl" aria-label="Lucro este mês">
                  {oculto ? 'R$ •••' : <Dinheiro valor={ind.mes.lucro} />}
                </p>
                <span className="rounded-lg border border-marca/25 bg-marca/10 px-2.5 py-0.5 text-xs font-extrabold text-marca">este mês</span>
              </div>
              <p className="mt-1 text-xs text-texto-suave">Juros e multas recebidos (capital devolvido não conta como lucro).</p>
              <Link to="/relatorios" className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-marca hover:underline">
                Ver relatório <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>

            <div className="cascata grid grid-cols-2 gap-3 lg:grid-cols-4">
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
            </div>
          </Cartao>

          <div className="surgir grid gap-5 lg:grid-cols-[1fr_340px]" style={ordem(3)}>
            <Cartao className="flex flex-col gap-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-black">Recebido por mês</h2>
                  <p className="text-xs text-texto-suave">Pagamentos de parcelas nos últimos 6 meses (estornos não contam)</p>
                </div>
              </div>
              <GraficoRecebido serie={ind.serie} />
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
                <p className="text-xs text-texto-suave">
                  Próximos 7 dias: <Valor centavos={centavos(ind.proximos7Dias.valor)} /> em {plural(ind.proximos7Dias.quantidade, 'parcela', 'parcelas')}
                </p>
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
                        <div className="text-right">
                          <Valor centavos={centavos(c.total_devido)} forte />
                          <div>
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
