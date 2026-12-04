import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BadgePercent,
  HandCoins,
  Minus,
  Receipt,
  ShoppingBag,
  Skull,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { Cartao, IconeCor, Rotulo, Valor, ValorAnimado } from '@/components/ui/Exibicao';
import { cn } from '@/lib/cn';
import { centavos } from '@/lib/dinheiro';
import { textoPeriodo, variacao, type Periodo, type ResultadoPeriodo } from './relatorios';
import { useUsarCaixa } from '@/features/configuracoes/api';

type Cor = Parameters<typeof IconeCor>[0]['cor'];

function Dinheiro({ valor, animado }: { valor: number; animado?: boolean }) {
  return (
    <>
      {valor < 0 && '− '}
      {animado ? <ValorAnimado centavos={centavos(Math.abs(valor))} /> : <Valor centavos={centavos(Math.abs(valor))} />}
    </>
  );
}

/** Selo "+12% vs. período anterior" com seta (nunca só cor). */
function Comparacao({ atual, anterior }: { atual: number; anterior: number }) {
  const v = variacao(atual, anterior);
  if (v === null) return <span className="text-xs text-texto-suave">Sem base para comparar com o período anterior</span>;
  const sobe = v > 0.05;
  const desce = v < -0.05;
  const Icone = sobe ? ArrowUpRight : desce ? ArrowDownRight : Minus;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-bold',
        sobe && 'border-sucesso/30 bg-sucesso-suave text-sucesso',
        desce && 'border-perigo/30 bg-perigo-suave text-perigo',
        !sobe && !desce && 'border-borda bg-superficie-2 text-texto-suave',
      )}
    >
      <Icone className="size-3.5" aria-hidden />
      {sobe ? '+' : ''}
      {v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}% vs. período anterior
    </span>
  );
}

interface ItemComposicao {
  rotulo: string;
  detalhe?: string;
  valor: number;
  sinal: '+' | '−';
  icone: ReactNode;
  cor: Cor;
}

/** Uma linha da composição: ícone, nome, barra proporcional e valor com sinal. */
function BarraComposicao({ item, maior }: { item: ItemComposicao; maior: number }) {
  const largura = item.valor === 0 ? 0 : Math.max(2, (Math.abs(item.valor) / maior) * 100);
  const negativo = item.sinal === '−';
  return (
    <li className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1.5" title={`${item.rotulo}: ${item.sinal} R$ ${(Math.abs(item.valor) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}>
      <IconeCor cor={item.cor}>{item.icone}</IconeCor>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{item.rotulo}</p>
        {item.detalhe && <p className="truncate text-xs text-texto-suave">{item.detalhe}</p>}
      </div>
      <p className={cn('valor text-right text-sm font-bold', item.valor === 0 && 'text-texto-suave')} aria-label={item.rotulo}>
        {item.valor !== 0 && `${item.sinal} `}
        <Valor centavos={centavos(Math.abs(item.valor))} />
      </p>
      <div className="col-span-3 h-2 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
        <div
          className={cn('h-full rounded-full transition-[width] duration-700 ease-out', negativo ? 'bg-perigo' : 'bg-marca shadow-[0_0_12px_-2px_rgb(var(--neon)/0.7)]')}
          style={{ width: `${largura}%` }}
        />
      </div>
    </li>
  );
}

/** Bloco de entrada ou saída de dinheiro. */
function Fluxo({ rotulo, valor, icone, cor, children }: { rotulo: string; valor: number; icone: ReactNode; cor: Cor; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-borda bg-superficie-2 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <Rotulo>{rotulo}</Rotulo>
        <IconeCor cor={cor}>{icone}</IconeCor>
      </div>
      <p className="font-mono text-2xl font-black tracking-tight">
        <Dinheiro valor={valor} animado />
      </p>
      <dl className="flex flex-col gap-1.5 border-t border-borda pt-2.5 text-xs">{children}</dl>
    </div>
  );
}

function LinhaFluxo({ rotulo, valor, detalhe }: { rotulo: string; valor: number; detalhe?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-texto-suave">
        {rotulo}
        {detalhe && <span className="text-texto-suave/70"> · {detalhe}</span>}
      </dt>
      <dd className="valor font-semibold" aria-label={rotulo}>
        <Valor centavos={centavos(valor)} />
      </dd>
    </div>
  );
}

export function PainelResultado({ r, anterior, periodo }: { r: ResultadoPeriodo; anterior: ResultadoPeriodo; periodo: Periodo }) {
  const usarCaixa = useUsarCaixa();
  const ganhos = r.recebido.juros + r.recebido.multas + Math.max(0, r.lucroBrique);
  const itens: ItemComposicao[] = [
    { rotulo: 'Juros recebidos', detalhe: r.recebido.pagamentos === 1 ? '1 pagamento' : `${r.recebido.pagamentos} pagamentos`, valor: r.recebido.juros, sinal: '+', icone: <HandCoins />, cor: 'lima' },
    { rotulo: 'Multas e juros de atraso', valor: r.recebido.multas, sinal: '+', icone: <BadgePercent />, cor: 'ambar' },
    { rotulo: 'Lucro do brique', valor: r.lucroBrique, sinal: r.lucroBrique >= 0 ? '+' : '−', icone: <ShoppingBag />, cor: 'violeta' },
    { rotulo: 'Despesas', detalhe: 'Lançadas no Caixa', valor: r.despesas, sinal: '−', icone: <Receipt />, cor: 'rosa' },
    {
      rotulo: 'Perdas',
      detalhe: r.perdas.contratos > 0 ? `Capital não devolvido de ${r.perdas.contratos} contrato(s)` : 'Nenhum contrato baixado como perda',
      valor: r.perdas.valor,
      sinal: '−',
      icone: <Skull />,
      cor: 'rosa',
    },
  ];
  const maior = Math.max(1, ...itens.map((i) => Math.abs(i.valor)));
  // Quanto do que entrou de lucro sobrou depois de despesas e perdas.
  const margem = ganhos > 0 ? Math.max(0, Math.min(100, (r.lucroLiquido / ganhos) * 100)) : null;

  const entrou = r.recebido.total + r.entradasAcordo;
  const saiu = r.emprestado.valor + r.despesas;
  const saldo = entrou - saiu;
  const totalFluxo = Math.max(1, entrou + saiu);
  const tudoZerado = entrou === 0 && saiu === 0 && r.lucroBrique === 0 && r.perdas.valor === 0;

  return (
    <div className="cascata flex flex-col gap-5">
      {/* Lucro líquido em destaque */}
      <div className="borda-viva vidro relative overflow-hidden rounded-2xl border border-marca/25 bg-gradient-to-br from-superficie via-superficie to-marca/10 p-5 shadow-cartao sm:p-6">
        <div className="pointer-events-none absolute -right-20 -top-20 size-64 rounded-full bg-marca/15 blur-3xl" aria-hidden />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-marca" aria-hidden />
              <span className="text-xs font-extrabold uppercase tracking-wider">Lucro líquido</span>
              <span className="ponto-vivo size-2 rounded-full bg-marca" aria-hidden />
            </div>
            <p
              className={cn('mt-2 font-mono text-4xl font-black tracking-tight sm:text-6xl', r.lucroLiquido < 0 ? 'text-perigo' : 'texto-neon text-marca')}
              aria-label="Lucro líquido"
            >
              <Dinheiro valor={r.lucroLiquido} animado />
            </p>
            <p className="mt-1 text-xs text-texto-suave">{textoPeriodo(periodo)} · juros + multas + brique − despesas − perdas</p>
          </div>
          <div className="flex flex-col gap-2 lg:items-end">
            <Comparacao atual={r.lucroLiquido} anterior={anterior.lucroLiquido} />
            <span className="text-xs text-texto-suave">
              Período anterior: <Dinheiro valor={anterior.lucroLiquido} />
            </span>
          </div>
        </div>
        {margem !== null && (
          <div className="relative mt-5">
            <div className="mb-1.5 flex justify-between text-xs">
              <span className="text-texto-suave">Do que entrou de lucro, ficou com você</span>
              <span className="valor font-bold">{margem.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-superficie-2" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(margem)} aria-label="Lucro que ficou">
              <div className="h-full rounded-full bg-gradient-to-r from-marca/70 to-marca shadow-[0_0_14px_-2px_rgb(var(--neon)/0.8)]" style={{ width: `${margem}%` }} />
            </div>
          </div>
        )}
      </div>

      {tudoZerado && (
        <p className="rounded-xl border border-dashed border-borda px-4 py-3 text-center text-sm text-texto-suave">
          Nenhum movimento neste período ainda. Os números aparecem aqui conforme você recebe parcelas, lança no Caixa e vende no brique.
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* De onde veio o lucro */}
        <Cartao className="flex flex-col gap-4">
          <div>
            <h2 className="font-black">De onde veio o lucro</h2>
            <p className="text-xs text-texto-suave">Verde soma, vermelho desconta.</p>
          </div>
          <ul className="flex flex-col gap-4" aria-label="Composição do lucro">
            {itens.map((i) => (
              <BarraComposicao key={i.rotulo} item={i} maior={maior} />
            ))}
          </ul>
          <div className="flex items-center justify-between border-t border-borda pt-3">
            <span className="font-bold">Resultado</span>
            <span className={cn('valor text-lg font-black', r.lucroLiquido < 0 ? 'text-perigo' : 'text-marca')}>
              {r.lucroLiquido >= 0 ? '= ' : '= − '}
              <Valor centavos={centavos(Math.abs(r.lucroLiquido))} />
            </span>
          </div>
        </Cartao>

        {/* Movimento de dinheiro */}
        <Cartao className="flex flex-col gap-4">
          <div>
            <h2 className="font-black">Movimento de dinheiro</h2>
            <p className="text-xs text-texto-suave">Não é lucro: mostra o que entrou e saiu do seu bolso.</p>
          </div>

          <div>
            <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
              {entrou > 0 && <div className="h-full rounded-full bg-marca" style={{ width: `${(entrou / totalFluxo) * 100}%` }} />}
              {saiu > 0 && <div className="h-full rounded-full bg-cyan-500" style={{ width: `${(saiu / totalFluxo) * 100}%` }} />}
            </div>
            <div className="mt-1.5 flex justify-between text-xs text-texto-suave">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-marca" aria-hidden /> Entrou
              </span>
              <span className="flex items-center gap-1.5">
                Saiu <span className="size-2 rounded-full bg-cyan-500" aria-hidden />
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Fluxo rotulo="Entrou" valor={entrou} icone={<ArrowDownLeft />} cor="lima">
              <LinhaFluxo rotulo="Capital devolvido pelos clientes" valor={r.recebido.principal} />
              <LinhaFluxo rotulo="Juros e multas" valor={r.recebido.juros + r.recebido.multas} />
              <LinhaFluxo rotulo="Entradas de acordo" valor={r.entradasAcordo} />
            </Fluxo>
            <Fluxo rotulo="Saiu" valor={saiu} icone={<ArrowUpRight />} cor="ciano">
              <LinhaFluxo
                rotulo="Dinheiro novo emprestado"
                valor={r.emprestado.valor}
                detalhe={r.emprestado.contratos === 1 ? '1 contrato' : `${r.emprestado.contratos} contratos`}
              />
              <LinhaFluxo rotulo="Despesas" valor={r.despesas} />
            </Fluxo>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-borda bg-superficie-2 px-3.5 py-2.5">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Undo2 className="size-4 text-texto-suave" aria-hidden />
              Saldo do período
            </span>
            <span className={cn('valor font-black', saldo < 0 ? 'text-perigo' : 'text-marca')} aria-label="Saldo do período">
              {saldo > 0 && '+ '}
              <Dinheiro valor={saldo} />
            </span>
          </div>
          <p className="-mt-2 text-xs text-texto-suave">
            Total recebido em parcelas: <Valor centavos={centavos(r.recebido.total)} />.{' '}
            {usarCaixa && (
              <Link to="/caixa" className="inline-flex items-center gap-0.5 font-bold text-marca hover:underline">
                Ver o Caixa <ArrowRight className="size-3" aria-hidden />
              </Link>
            )}
          </p>
        </Cartao>
      </div>
    </div>
  );
}
