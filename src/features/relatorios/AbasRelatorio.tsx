import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, HandCoins, Megaphone, Search, ShieldAlert, TrendingUp, Users, Wallet } from 'lucide-react';
import { Cartao, EstadoVazio, Etiqueta, Indicador, Valor, ValorAnimado } from '@/components/ui/Exibicao';
import { cn } from '@/lib/cn';
import { centavos } from '@/lib/dinheiro';
import { iniciais, normalizarBusca } from '@/lib/texto';
import type { Inadimplencia, LinhaCliente } from './relatorios';

const plural = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);
const pct = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

function Grupo<T extends string>({ valor, opcoes, aoMudar, rotulo }: { valor: T; opcoes: { valor: T; rotulo: string }[]; aoMudar: (v: T) => void; rotulo: string }) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-xl bg-superficie-2 p-1" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          onClick={() => aoMudar(o.valor)}
          className={cn(
            'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
            valor === o.valor ? 'bg-marca text-sobre-marca shadow-[0_0_16px_-6px_rgb(var(--neon)/0.8)]' : 'text-texto-suave hover:text-texto',
          )}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Por cliente

type Ordem = 'ABERTO' | 'LUCRO' | 'NOME';

function Metrica({ rotulo, children, destaque }: { rotulo: string; children: ReactNode; destaque?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-texto-suave">{rotulo}</dt>
      <dd className={cn('valor truncate text-sm font-bold', destaque && 'text-marca')}>{children}</dd>
    </div>
  );
}

export function PainelClientes({ clientes }: { clientes: LinhaCliente[] }) {
  const [busca, setBusca] = useState('');
  const buscaAdiada = useDeferredValue(busca);
  const [ordem, setOrdem] = useState<Ordem>('ABERTO');

  const totais = useMemo(
    () =>
      clientes.reduce(
        (t, c) => ({
          emprestado: t.emprestado + c.emprestado,
          recebido: t.recebido + c.recebido,
          lucro: t.lucro + c.lucro,
          aberto: t.aberto + c.emAberto,
          atrasados: t.atrasados + (c.maiorAtraso > 0 ? 1 : 0),
        }),
        { emprestado: 0, recebido: 0, lucro: 0, aberto: 0, atrasados: 0 },
      ),
    [clientes],
  );

  const lista = useMemo(() => {
    const termo = normalizarBusca(buscaAdiada);
    const filtrados = termo ? clientes.filter((c) => normalizarBusca(c.nome).includes(termo)) : clientes;
    if (ordem === 'ABERTO') return filtrados; // já vem ordenado por quem deve mais
    return [...filtrados].sort((a, b) => (ordem === 'LUCRO' ? b.lucro - a.lucro : a.nome.localeCompare(b.nome)));
  }, [clientes, buscaAdiada, ordem]);
  const maiorLucro = Math.max(1, ...clientes.map((c) => c.lucro));

  if (clientes.length === 0) return <EstadoVazio titulo="Nenhum cliente com contrato" descricao="Os clientes aparecem aqui depois do primeiro empréstimo." />;

  return (
    <div className="flex flex-col gap-5">
      <div className="cascata grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador rotulo="Clientes" cor="violeta" icone={<Users />} valor={<span className="valor">{clientes.length}</span>} detalhe={totais.atrasados > 0 ? `${totais.atrasados} com atraso` : 'Ninguém atrasado'} />
        <Indicador rotulo="Emprestado" cor="azul" icone={<Wallet />} valor={<ValorAnimado centavos={centavos(totais.emprestado)} />} detalhe="Desde o início" />
        <Indicador rotulo="Lucro" cor="lima" icone={<TrendingUp />} valor={<ValorAnimado centavos={centavos(totais.lucro)} />} detalhe="Juros e multas recebidos" />
        <Indicador
          rotulo="Em aberto"
          cor="ciano"
          icone={<HandCoins />}
          destaque={totais.atrasados > 0 ? 'perigo' : undefined}
          valor={<ValorAnimado centavos={centavos(totais.aberto)} />}
          detalhe="Devido hoje, com encargos"
        />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-texto-suave" aria-hidden />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar cliente"
            aria-label="Buscar cliente"
            className="h-10 w-full rounded-xl border border-borda bg-superficie pl-9 pr-3 text-sm focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/25"
          />
        </div>
        <Grupo
          rotulo="Ordenar clientes"
          valor={ordem}
          aoMudar={setOrdem}
          opcoes={[
            { valor: 'ABERTO', rotulo: 'Quem deve mais' },
            { valor: 'LUCRO', rotulo: 'Mais lucro' },
            { valor: 'NOME', rotulo: 'A–Z' },
          ]}
        />
      </div>

      {lista.length === 0 ? (
        <p className="py-6 text-center text-sm text-texto-suave">Nenhum cliente encontrado.</p>
      ) : (
        <ul className="cascata flex flex-col gap-2.5" aria-label="Clientes">
          {lista.map((c) => {
            const atrasado = c.maiorAtraso > 0;
            const retorno = c.emprestado > 0 ? (c.recebido / c.emprestado) * 100 : 0;
            return (
              <li key={c.clienteId}>
                <Cartao className={cn('cartao-neon flex flex-col gap-3', atrasado && 'border-perigo/35')}>
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        'flex size-11 shrink-0 items-center justify-center rounded-xl border text-sm font-black',
                        atrasado ? 'border-perigo/40 bg-perigo/10 text-perigo' : 'border-marca/30 bg-marca/10 text-marca',
                      )}
                      aria-hidden
                    >
                      {iniciais(c.nome)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link to={`/clientes/${c.clienteId}`} className="block truncate font-bold hover:underline">
                        {c.nome}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-texto-suave">
                        {plural(c.contratos, 'contrato', 'contratos')}
                        {atrasado ? <Etiqueta tom="perigo">{c.maiorAtraso === 1 ? '1 dia de atraso' : `${c.maiorAtraso} dias de atraso`}</Etiqueta> : c.emAberto > 0 && <Etiqueta tom="sucesso">Em dia</Etiqueta>}
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-texto-suave">Em aberto</p>
                      <p className={cn('valor text-lg font-black', atrasado && 'text-perigo')}>
                        <Valor centavos={centavos(c.emAberto)} />
                      </p>
                    </div>
                  </div>

                  <dl className="grid grid-cols-3 gap-3 rounded-xl border border-borda bg-superficie-2 px-3 py-2.5">
                    <Metrica rotulo="Emprestado">
                      <Valor centavos={centavos(c.emprestado)} />
                    </Metrica>
                    <Metrica rotulo="Recebido">
                      <Valor centavos={centavos(c.recebido)} />
                    </Metrica>
                    <Metrica rotulo="Lucro" destaque>
                      <Valor centavos={centavos(c.lucro)} />
                    </Metrica>
                  </dl>

                  <div className="grid gap-2 sm:grid-cols-2 sm:gap-5">
                    <div>
                      <div className="mb-1 flex justify-between text-xs text-texto-suave">
                        <span>Já voltou do emprestado</span>
                        <span className="valor font-bold text-texto">{pct(retorno)}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
                        <div className="h-full rounded-full bg-cyan-500" style={{ width: `${Math.min(100, retorno)}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-xs text-texto-suave">
                        <span>Lucro comparado ao melhor cliente</span>
                        <span className="valor font-bold text-texto">{pct((c.lucro / maiorLucro) * 100)}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
                        <div className="h-full rounded-full bg-marca shadow-[0_0_10px_-2px_rgb(var(--neon)/0.7)]" style={{ width: `${(c.lucro / maiorLucro) * 100}%` }} />
                      </div>
                    </div>
                  </div>
                </Cartao>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Inadimplência

/** Meio-círculo com a taxa: verde até 5%, âmbar até 15%, vermelho acima (sempre com texto). */
function Medidor({ taxa }: { taxa: number }) {
  const t = Math.max(0, Math.min(100, taxa));
  const raio = 80;
  const comprimento = Math.PI * raio;
  const nivel = taxa <= 5 ? 'saudavel' : taxa <= 15 ? 'atencao' : 'critico';
  const cor = nivel === 'saudavel' ? 'rgb(var(--neon))' : nivel === 'atencao' ? 'var(--alerta)' : 'var(--perigo)';
  return (
    <div className="relative mx-auto w-full max-w-[260px]">
      <svg viewBox="0 0 200 112" className="w-full" aria-hidden>
        <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" stroke="currentColor" strokeWidth="14" strokeLinecap="round" className="text-superficie-2" />
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke={cor}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={comprimento}
          strokeDashoffset={comprimento * (1 - t / 100)}
          style={{ transition: 'stroke-dashoffset 900ms cubic-bezier(0.2,0.8,0.2,1)', filter: `drop-shadow(0 0 6px ${cor})` }}
        />
      </svg>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
        <p className={cn('font-mono text-4xl font-black tracking-tight', nivel === 'critico' ? 'text-perigo' : nivel === 'atencao' ? 'text-alerta' : 'text-marca')} aria-label="Taxa de inadimplência">
          {pct(taxa)}
        </p>
      </div>
    </div>
  );
}

const NIVEL = {
  saudavel: { rotulo: 'Saudável', icone: CheckCircle2, classe: 'border-sucesso/30 bg-sucesso-suave text-sucesso', texto: 'Quase tudo o que está na rua está em dia.' },
  atencao: { rotulo: 'Atenção', icone: AlertTriangle, classe: 'border-alerta/30 bg-alerta-suave text-alerta', texto: 'Uma parte da carteira está atrasada. Vale reforçar as cobranças.' },
  critico: { rotulo: 'Crítico', icone: ShieldAlert, classe: 'border-perigo/30 bg-perigo-suave text-perigo', texto: 'Muito dinheiro atrasado. Priorize as cobranças das faixas mais antigas.' },
} as const;

/** Intensidade crescente do mesmo tom conforme o atraso envelhece. */
const OPACIDADE_FAIXA = [0.45, 0.6, 0.75, 0.88, 1];

export function PainelInadimplencia({ inad }: { inad: Inadimplencia }) {
  const nivel = inad.taxa <= 5 ? 'saudavel' : inad.taxa <= 15 ? 'atencao' : 'critico';
  const N = NIVEL[nivel];
  const maiorFaixa = Math.max(1, ...inad.faixas.map((f) => f.total));
  const parcelasAtrasadas = inad.faixas.reduce((s, f) => s + f.parcelas, 0);
  const emDia = Math.max(0, inad.aReceber - inad.atrasado);

  return (
    <div className="cascata grid gap-5 lg:grid-cols-[340px_1fr]">
      <Cartao className="flex flex-col items-center gap-4 text-center">
        <h2 className="self-start font-black">Taxa de inadimplência</h2>
        <Medidor taxa={inad.taxa} />
        <span className={cn('inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold', N.classe)}>
          <N.icone className="size-3.5" aria-hidden /> {N.rotulo}
        </span>
        <p className="text-sm text-texto-suave">{N.texto}</p>
        <div className="grid w-full grid-cols-2 gap-2 text-left">
          <div className="rounded-xl border border-perigo/30 bg-perigo/5 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-texto-suave">Atrasado</p>
            <p className="valor font-black text-perigo">
              <ValorAnimado centavos={centavos(inad.atrasado)} />
            </p>
            <p className="text-xs text-texto-suave">{plural(parcelasAtrasadas, 'parcela', 'parcelas')}</p>
          </div>
          <div className="rounded-xl border border-borda bg-superficie-2 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-texto-suave">Em dia</p>
            <p className="valor font-black">
              <ValorAnimado centavos={centavos(emDia)} />
            </p>
            <p className="text-xs text-texto-suave">
              de <Valor centavos={centavos(inad.aReceber)} /> a receber
            </p>
          </div>
        </div>
        {inad.atrasado > 0 && (
          <Link to="/cobrancas" className="inline-flex items-center gap-1.5 text-sm font-bold text-marca hover:underline">
            <Megaphone className="size-4" aria-hidden /> Ir para cobranças <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        )}
      </Cartao>

      <Cartao className="flex flex-col gap-4">
        <div>
          <h2 className="font-black">Atraso por faixa</h2>
          <p className="text-xs text-texto-suave">Quanto mais antigo o atraso, mais difícil de receber. Cor mais forte = atraso mais velho.</p>
        </div>
        {parcelasAtrasadas === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
            <CheckCircle2 className="size-10 text-marca" aria-hidden />
            <p className="font-bold">Nenhuma parcela atrasada</p>
            <p className="text-sm text-texto-suave">Tudo em dia por aqui.</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-4" aria-label="Inadimplência por faixa">
            {inad.faixas.map((f, i) => {
              const parte = inad.atrasado > 0 ? (f.total / inad.atrasado) * 100 : 0;
              return (
                <li key={f.rotulo} className={cn('flex flex-col gap-1.5', f.parcelas === 0 && 'opacity-50')}>
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold">{f.rotulo}</p>
                      <p className="text-xs text-texto-suave">
                        {plural(f.parcelas, 'parcela', 'parcelas')} · saldo sem encargos <Valor centavos={centavos(f.saldo)} />
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="valor text-sm font-black" aria-label={`Devido hoje ${f.rotulo}`}>
                        <Valor centavos={centavos(f.total)} />
                      </p>
                      <p className="text-xs text-texto-suave">{pct(parte)} do atraso</p>
                    </div>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
                    <div
                      className="h-full rounded-full bg-perigo transition-[width] duration-700 ease-out"
                      style={{ width: `${f.total === 0 ? 0 : Math.max(2, (f.total / maiorFaixa) * 100)}%`, opacity: OPACIDADE_FAIXA[i] }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
