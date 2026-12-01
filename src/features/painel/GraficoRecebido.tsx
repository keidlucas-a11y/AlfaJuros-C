import { useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, BarChart3, CalendarClock, Crown, EyeOff, Minus, Sparkles, Table2, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { DataISO } from '@/lib/datas';
import { centavos, formatarBRL } from '@/lib/dinheiro';
import { gravarPreferencia, lerPreferencia } from '@/lib/preferencias';
import type { Pagamento } from '@/features/emprestimos/api';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';
import { AGRUPAMENTOS, agruparFluxo, type Agrupamento, type Coluna } from './fluxo';

const brl = (c: number) => formatarBRL(centavos(Math.round(c)));

/** Escala "redonda" para o eixo: 0, passo, 2×passo… acima do máximo. */
function escala(maximo: number): { topo: number; ticks: number[] } {
  if (maximo <= 0) return { topo: 100000, ticks: [0, 50000, 100000] };
  const bruto = maximo / 4;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((f) => f * pot).find((p) => p >= bruto)!;
  const topo = Math.ceil(maximo / passo) * passo;
  return { topo, ticks: Array.from({ length: Math.round(topo / passo) + 1 }, (_, i) => i * passo) };
}

/** Eixo em reais, compacto a partir de mil: R$ 0 / R$ 500 / R$ 1 mil / R$ 2,5 mil. */
function reaisCurto(c: number): string {
  const r = c / 100;
  if (r >= 1000) return `R$ ${(r / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return `R$ ${r.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
}

const COR = { lucro: 'var(--grafico-1)', principal: 'var(--grafico-2)', previsto: 'rgb(var(--neon))' };
const NOME: Record<Agrupamento, { um: string; varios: string; este: string }> = {
  DIA: { um: 'dia', varios: 'dias', este: 'hoje' },
  SEMANA: { um: 'semana', varios: 'semanas', este: 'esta semana' },
  MES: { um: 'mês', varios: 'meses', este: 'este mês' },
  ANO: { um: 'mês', varios: 'meses', este: 'este mês' },
};

function Destaque({ rotulo, valor, detalhe, icone, tom }: { rotulo: string; valor: ReactNode; detalhe?: ReactNode; icone: ReactNode; tom?: 'marca' }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-xl border border-borda bg-superficie-2 px-3 py-2.5">
      <span className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-texto-suave">
        <span className="[&>svg]:size-3.5" aria-hidden>
          {icone}
        </span>
        {rotulo}
      </span>
      <span className={cn('valor truncate text-base font-black', tom === 'marca' && 'text-marca')}>{valor}</span>
      {detalhe && <span className="truncate text-[11px] text-texto-suave">{detalhe}</span>}
    </div>
  );
}

/**
 * Fluxo de recebimentos por dia, semana ou mês: colunas empilhadas do que entrou (capital
 * embaixo, lucro em cima), o que ainda vai vencer (tracejado) e a média. Uma escala só,
 * legenda, dica ao passar o mouse e tabela como alternativa.
 */
export function GraficoRecebido({
  pagamentos,
  parcelas,
  contratos,
  hoje,
}: {
  pagamentos: Pagamento[];
  parcelas: ParcelaSituacao[];
  contratos: ResumoEmprestimo[];
  hoje: DataISO;
}) {
  const [tabela, setTabela] = useState(false);
  const [foco, setFoco] = useState<number | null>(null);
  const [ag, setAgEstado] = useState<Agrupamento>(() => lerPreferencia<Agrupamento>('painel.agrupamento', 'MES'));
  const setAg = (a: Agrupamento) => {
    setAgEstado(a);
    setFoco(null);
    gravarPreferencia('painel.agrupamento', a);
  };
  const [comPrevisao, setComPrevisao] = useState(true);
  const [esconderZerados, setEsconderZerados] = useState(false);

  const conf = AGRUPAMENTOS.find((a) => a.valor === ag)!;
  const nome = NOME[ag];
  const colunas = agruparFluxo(ag, { pagamentos, parcelas, contratos }, hoje, { previsao: comPrevisao });
  const passado = colunas.filter((c) => !c.futuro);

  // Números do período (só o que já entrou).
  const totais = passado.map((c) => c.lucro + c.principal);
  const recebido = totais.reduce((s, v) => s + v, 0);
  const lucro = passado.reduce((s, c) => s + c.lucro, 0);
  const comMovimento = totais.filter((v) => v > 0).length;
  const media = comMovimento > 0 ? recebido / passado.length : 0;
  const melhorIdx = totais.reduce((mi, v, i) => (v > totais[mi]! ? i : mi), 0);
  const atual = totais.at(-1) ?? 0;
  const anterior = totais.at(-2) ?? 0;
  const variacao = anterior > 0 ? ((atual - anterior) / anterior) * 100 : null;
  const aReceber = colunas.reduce((s, c) => s + c.previsto, 0);
  const IconeVar = variacao === null ? Minus : variacao >= 0 ? ArrowUpRight : ArrowDownRight;

  // Geometria
  const L = 680;
  const A = 250;
  const margem = { esq: 64, dir: 10, topo: 22, base: 30 };
  const largura = L - margem.esq - margem.dir;
  const altura = A - margem.topo - margem.base;
  const { topo, ticks } = escala(Math.max(...colunas.map((c) => c.lucro + c.principal + c.previsto), 0));
  const y = (v: number) => margem.topo + altura - (v / topo) * altura;
  const faixa = largura / Math.max(1, colunas.length);
  const barra = Math.min(34, faixa * 0.58);
  const GAP = 2;
  const vazio = colunas.every((c) => c.lucro + c.principal + c.previsto === 0);
  const muitas = colunas.length > 14;

  /** Coluna com cantos arredondados só no topo (base reta). */
  const caminho = (x: number, yTopo: number, yBase: number, arredondar: boolean) => {
    const h = yBase - yTopo;
    if (h <= 0.5) return '';
    const r = arredondar ? Math.min(5, h, barra / 2) : 0;
    return `M${x},${yBase}V${yTopo + r}Q${x},${yTopo} ${x + r},${yTopo}H${x + barra - r}Q${x + barra},${yTopo} ${x + barra},${yTopo + r}V${yBase}Z`;
  };

  const ativo = foco !== null ? colunas[foco] : null;
  const maiorLinha = Math.max(1, ...colunas.map((c) => c.lucro + c.principal + c.previsto));
  const linhasTabela = esconderZerados ? colunas.filter((c) => c.lucro + c.principal + c.previsto > 0) : colunas;

  return (
    <div className="flex flex-col gap-4">
      {/* Controles */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-superficie-2 p-1" role="group" aria-label="Agrupar por">
          {AGRUPAMENTOS.map((a) => (
            <button
              key={a.valor}
              type="button"
              aria-pressed={ag === a.valor}
              onClick={() => setAg(a.valor)}
              className={cn(
                'whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold transition-colors',
                ag === a.valor ? 'bg-marca text-sobre-marca shadow-[0_0_14px_-5px_rgb(var(--neon)/0.8)]' : 'text-texto-suave hover:text-texto',
              )}
            >
              {a.rotulo}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-texto-suave">
            <input type="checkbox" className="size-3.5 accent-[var(--marca)]" checked={comPrevisao} onChange={(e) => setComPrevisao(e.target.checked)} />
            Previsão
          </label>
          <div className="flex gap-1 rounded-xl bg-superficie-2 p-1" role="group" aria-label="Forma de ver">
            {(
              [
                [false, 'Gráfico', BarChart3],
                [true, 'Tabela', Table2],
              ] as const
            ).map(([eTabela, rotulo, Icone]) => (
              <button
                key={rotulo}
                type="button"
                aria-pressed={tabela === eTabela}
                onClick={() => setTabela(eTabela)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors',
                  tabela === eTabela ? 'bg-superficie text-marca shadow-sm' : 'text-texto-suave hover:text-texto',
                )}
              >
                <Icone className="size-3.5" aria-hidden /> {rotulo}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Números do período */}
      <div className="cascata grid grid-cols-2 gap-2 2xl:grid-cols-4">
        <Destaque
          rotulo={`Recebido · ${conf.descricao}`}
          icone={<TrendingUp />}
          valor={brl(recebido)}
          detalhe={
            <span className={cn('inline-flex items-center gap-0.5', variacao !== null && (variacao >= 0 ? 'text-sucesso' : 'text-perigo'))}>
              <IconeVar className="size-3" aria-hidden />
              {variacao === null ? `lucro ${brl(lucro)}` : `${variacao >= 0 ? '+' : ''}${variacao.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}% ${nome.este} vs. anterior`}
            </span>
          }
        />
        <Destaque rotulo={`Média por ${nome.um}`} icone={<BarChart3 />} valor={brl(media)} detalhe={`lucro no período ${brl(lucro)}`} />
        <Destaque
          rotulo={`Melhor ${nome.um}`}
          icone={<Crown />}
          valor={totais[melhorIdx] ? brl(totais[melhorIdx]!) : '—'}
          detalhe={totais[melhorIdx] ? passado[melhorIdx]!.rotuloLongo : 'Ainda sem recebimentos'}
        />
        <Destaque
          rotulo="A receber"
          icone={<Sparkles />}
          tom="marca"
          valor={comPrevisao ? brl(aReceber) : '—'}
          detalhe={comPrevisao ? `${nome.este} e ${conf.futuro} ${conf.futuro === 1 ? nome.um : nome.varios} à frente` : 'Previsão desligada'}
        />
      </div>

      {/* Legenda */}
      <ul className="flex flex-wrap gap-4 text-xs text-texto-suave" aria-label="Legenda">
        <li className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm" style={{ background: COR.lucro }} aria-hidden />
          Juros e multas (lucro)
        </li>
        <li className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm" style={{ background: COR.principal }} aria-hidden />
          Capital devolvido
        </li>
        {comPrevisao && (
          <li className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-sm border border-dashed" style={{ borderColor: COR.previsto, background: 'rgb(var(--neon) / 0.15)' }} aria-hidden />
            Previsto (a vencer)
          </li>
        )}
        {media > 0 && !tabela && (
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-0 w-4 border-t-2 border-dashed border-texto-suave" aria-hidden />
            Média
          </li>
        )}
      </ul>

      {tabela ? (
        <TabelaFluxo
          linhas={linhasTabela}
          maior={maiorLinha}
          nome={nome}
          esconderZerados={esconderZerados}
          setEsconderZerados={setEsconderZerados}
          totalLucro={lucro}
          totalPrincipal={passado.reduce((s, c) => s + c.principal, 0)}
          totalPrevisto={aReceber}
        />
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${L} ${A}`}
            className="h-auto w-full overflow-visible"
            role="img"
            aria-label={`Gráfico do recebido por ${nome.um} · ${conf.descricao}${comPrevisao ? ', com previsão' : ''}`}
            onMouseLeave={() => setFoco(null)}
          >
            <defs>
              <linearGradient id="grad-lucro" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={COR.lucro} stopOpacity={1} />
                <stop offset="100%" stopColor={COR.lucro} stopOpacity={0.75} />
              </linearGradient>
              <linearGradient id="grad-principal" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={COR.principal} stopOpacity={0.95} />
                <stop offset="100%" stopColor={COR.principal} stopOpacity={0.55} />
              </linearGradient>
              <pattern id="hachura-previsto" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill="rgb(var(--neon) / 0.08)" />
                <line x1="0" y1="0" x2="0" y2="6" stroke="rgb(var(--neon) / 0.35)" strokeWidth="2" />
              </pattern>
              <filter id="brilho-barra" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="4" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {ticks.map((t) => (
              <g key={t}>
                <line x1={margem.esq} x2={L - margem.dir} y1={y(t)} y2={y(t)} stroke="var(--borda)" strokeWidth={1} strokeDasharray={t === 0 ? undefined : '2 4'} />
                <text x={margem.esq - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--texto-suave)">
                  {reaisCurto(t)}
                </text>
              </g>
            ))}

            {colunas.map((c, i) => {
              const x = margem.esq + faixa * i + (faixa - barra) / 2;
              const base = y(0);
              const yPrincipal = y(c.principal);
              const yRecebido = y(c.principal + c.lucro);
              const yPrevisto = y(c.principal + c.lucro + c.previsto);
              const temLucro = c.lucro > 0;
              const temRecebido = c.principal + c.lucro > 0;
              const focado = foco === i;
              const mostrarRotulo = !muitas || i % 2 === (colunas.length - 1) % 2 || c.atual;
              return (
                <g key={c.inicio} opacity={foco === null || focado ? 1 : 0.4} style={{ transition: 'opacity 200ms' }}>
                  {focado && <rect x={margem.esq + faixa * i + 1} y={margem.topo - 6} width={faixa - 2} height={altura + 6} rx={8} fill="rgb(var(--neon) / 0.06)" stroke="rgb(var(--neon) / 0.25)" />}
                  {c.principal > 0 && <path className="crescer" style={{ '--i': i * 0.4 } as CSSProperties} d={caminho(x, yPrincipal, base, !temLucro && c.previsto === 0)} fill="url(#grad-principal)" />}
                  {temLucro && (
                    <path
                      className="crescer"
                      style={{ '--i': i * 0.4 + 0.3 } as CSSProperties}
                      d={caminho(x, yRecebido, c.principal > 0 ? yPrincipal - GAP : base, c.previsto === 0)}
                      fill="url(#grad-lucro)"
                      filter={focado || c.atual ? 'url(#brilho-barra)' : undefined}
                    />
                  )}
                  {c.previsto > 0 && (
                    <path
                      className="crescer"
                      style={{ '--i': i * 0.4 + 0.5 } as CSSProperties}
                      d={caminho(x, yPrevisto, temRecebido ? yRecebido - GAP : base, true)}
                      fill="url(#hachura-previsto)"
                      stroke={COR.previsto}
                      strokeOpacity={0.7}
                      strokeDasharray="4 3"
                      strokeWidth={1.2}
                    />
                  )}
                  {(c.atual || focado) && c.principal + c.lucro + c.previsto > 0 && (
                    <text x={x + barra / 2} y={yPrevisto - 7} textAnchor="middle" fontSize={11} fontWeight={800} fill={c.futuro ? 'var(--texto-suave)' : 'var(--texto)'}>
                      {reaisCurto(c.principal + c.lucro + c.previsto)}
                    </text>
                  )}
                  {mostrarRotulo && (
                    <text x={x + barra / 2} y={A - 10} textAnchor="middle" fontSize={muitas ? 10 : 11} fontWeight={c.atual ? 800 : 500} fill={c.atual ? 'rgb(var(--neon))' : 'var(--texto-suave)'}>
                      {c.rotulo}
                    </text>
                  )}
                  {c.atual && <circle cx={x + barra / 2} cy={A - 3} r={2} fill="rgb(var(--neon))" />}
                  <rect x={margem.esq + faixa * i} y={margem.topo} width={faixa} height={altura} fill="transparent" onMouseEnter={() => setFoco(i)} onClick={() => setFoco(i)} />
                </g>
              );
            })}

            {comPrevisao && colunas.some((c) => c.futuro) && (
              <g>
                <line x1={margem.esq + faixa * passado.length} x2={margem.esq + faixa * passado.length} y1={margem.topo - 10} y2={y(0)} stroke="var(--borda)" strokeDasharray="3 3" />
                <text x={margem.esq + faixa * passado.length + 6} y={margem.topo - 4} fontSize={10} fontWeight={700} fill="var(--texto-suave)">
                  PREVISÃO
                </text>
              </g>
            )}

            {media > 0 && (
              <g>
                <line x1={margem.esq} x2={margem.esq + faixa * passado.length} y1={y(media)} y2={y(media)} stroke="var(--texto-suave)" strokeWidth={1.5} strokeDasharray="6 4" opacity={0.7} />
                <text x={margem.esq + 4} y={y(media) - 5} fontSize={10} fontWeight={700} fill="var(--texto-suave)">
                  média {reaisCurto(media)}
                </text>
              </g>
            )}
          </svg>

          {vazio && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center">
              <BarChart3 className="size-8 text-texto-suave/60" aria-hidden />
              <p className="text-sm font-semibold">Nada neste período</p>
              <p className="text-xs text-texto-suave">Os pagamentos aparecem aqui assim que você der baixa nas parcelas.</p>
            </div>
          )}

          {ativo && foco !== null && !vazio && (
            <div
              role="status"
              className="cair pointer-events-none absolute top-0 z-10 min-w-48 rounded-xl border border-marca/30 bg-superficie-solida px-3 py-2 text-xs shadow-[0_0_24px_-8px_rgb(var(--neon)/0.5)]"
              style={{ left: `${((margem.esq + faixa * foco + faixa / 2) / L) * 100}%`, transform: `translateX(${foco > colunas.length / 2 ? 'calc(-100% - 12px)' : '12px'})` }}
            >
              <p className="mb-1 font-bold">
                {ativo.rotuloLongo} {ativo.atual && <span className="text-marca">· {nome.este}</span>}
                {ativo.futuro && <span className="text-texto-suave"> · previsão</span>}
              </p>
              {!ativo.futuro && (
                <>
                  <p className="flex items-center gap-1.5 text-texto-suave">
                    <span className="inline-block size-2 rounded-sm" style={{ background: COR.lucro }} aria-hidden />
                    Lucro: <span className="valor text-texto">{brl(ativo.lucro)}</span>
                  </p>
                  <p className="flex items-center gap-1.5 text-texto-suave">
                    <span className="inline-block size-2 rounded-sm" style={{ background: COR.principal }} aria-hidden />
                    Capital: <span className="valor text-texto">{brl(ativo.principal)}</span>
                  </p>
                </>
              )}
              {ativo.previsto > 0 && (
                <p className="flex items-center gap-1.5 text-texto-suave">
                  <span className="inline-block size-2 rounded-sm border border-dashed" style={{ borderColor: COR.previsto }} aria-hidden />
                  A vencer: <span className="valor text-texto">{brl(ativo.previsto)}</span>
                </p>
              )}
              <p className="mt-1 border-t border-borda pt-1 font-bold">
                {ativo.futuro ? 'Previsto' : 'Total'}: {brl(ativo.lucro + ativo.principal + ativo.previsto)}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Tabela do fluxo: cada período com barrinha, lucro, capital, recebido e a vencer. */
function TabelaFluxo({
  linhas,
  maior,
  nome,
  esconderZerados,
  setEsconderZerados,
  totalLucro,
  totalPrincipal,
  totalPrevisto,
}: {
  linhas: Coluna[];
  maior: number;
  nome: { um: string; varios: string };
  esconderZerados: boolean;
  setEsconderZerados: (v: boolean) => void;
  totalLucro: number;
  totalPrincipal: number;
  totalPrevisto: number;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label className="flex cursor-pointer items-center gap-1.5 self-end text-xs font-semibold text-texto-suave">
        <EyeOff className="size-3.5" aria-hidden />
        <input type="checkbox" className="size-3.5 accent-[var(--marca)]" checked={esconderZerados} onChange={(e) => setEsconderZerados(e.target.checked)} />
        Esconder {nome.varios} sem movimento
      </label>
      <div className="overflow-x-auto rounded-xl border border-borda">
        <table className="w-full text-sm" aria-label="Recebimentos por período">
          <thead>
            <tr className="bg-superficie-2 text-left text-[10px] font-extrabold uppercase tracking-wider text-texto-suave">
              <th className="px-3 py-2">Período</th>
              <th className="whitespace-nowrap px-2.5 py-2 text-right">Recebido</th>
              <th className="whitespace-nowrap px-2.5 py-2 text-right">A vencer</th>
            </tr>
          </thead>
          <tbody>
            {linhas.length === 0 && (
              <tr>
                <td colSpan={3} className="px-3 py-8 text-center text-texto-suave">
                  Nenhum movimento no período.
                </td>
              </tr>
            )}
            {linhas.map((c) => {
              const recebido = c.lucro + c.principal;
              const zerado = recebido + c.previsto === 0;
              return (
                <tr
                  key={c.inicio}
                  className={cn(
                    'border-t border-borda transition-colors hover:bg-superficie-2/60',
                    c.atual && 'bg-marca/5 shadow-[inset_3px_0_0_rgb(var(--neon))]',
                    zerado && 'text-texto-suave',
                  )}
                >
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className={cn('font-semibold', c.atual && 'text-marca')}>{c.rotuloLongo}</span>
                      {c.atual && <span className="rounded-md bg-marca px-1.5 py-0.5 text-[9px] font-black uppercase text-sobre-marca">atual</span>}
                      {c.futuro && (
                        <span className="inline-flex items-center gap-0.5 rounded-md border border-dashed border-marca/50 px-1.5 py-0.5 text-[9px] font-black uppercase text-marca">
                          <CalendarClock className="size-2.5" aria-hidden /> previsão
                        </span>
                      )}
                    </div>
                    {!zerado && (
                      <div className="mt-1 flex h-1.5 max-w-48 gap-px overflow-hidden rounded-full bg-superficie-2" aria-hidden>
                        <span className="h-full" style={{ width: `${(c.principal / maior) * 100}%`, background: COR.principal }} />
                        <span className="h-full" style={{ width: `${(c.lucro / maior) * 100}%`, background: COR.lucro }} />
                        <span className="h-full" style={{ width: `${(c.previsto / maior) * 100}%`, background: 'rgb(var(--neon) / 0.35)' }} />
                      </div>
                    )}
                  </td>
                  <td className="valor whitespace-nowrap px-2.5 py-2 text-right">
                    {c.futuro ? (
                      '—'
                    ) : (
                      <>
                        <span className={cn('block font-bold', recebido > 0 && 'text-texto')}>{brl(recebido)}</span>
                        {recebido > 0 && (
                          <span className="block text-[11px] text-texto-suave">
                            <span style={{ color: COR.lucro }}>●</span> {brl(c.lucro)} · <span style={{ color: COR.principal }}>●</span> {brl(c.principal)}
                          </span>
                        )}
                      </>
                    )}
                  </td>
                  <td className={cn('valor whitespace-nowrap px-2.5 py-2 text-right', c.previsto > 0 && 'font-semibold text-marca')}>{c.previsto > 0 ? brl(c.previsto) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-borda bg-superficie-2 font-black">
              <td className="px-3 py-2">Total</td>
              <td className="valor whitespace-nowrap px-2.5 py-2 text-right">
                <span className="block">{brl(totalLucro + totalPrincipal)}</span>
                <span className="block text-[11px] font-semibold text-texto-suave">
                  lucro {brl(totalLucro)} · capital {brl(totalPrincipal)}
                </span>
              </td>
              <td className="valor whitespace-nowrap px-2.5 py-2 text-right text-marca">{brl(totalPrevisto)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
