import { useState, type CSSProperties } from 'react';
import { Table2, BarChart3 } from 'lucide-react';
import { formatarBRL, centavos } from '@/lib/dinheiro';
import type { MesRecebido } from './indicadores';

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotuloMes = (m: string) => MESES_CURTOS[Number(m.slice(5, 7)) - 1]!;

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

const SERIES = [
  { chave: 'lucro' as const, rotulo: 'Juros e multas (lucro)', cor: 'var(--grafico-1)' },
  { chave: 'principal' as const, rotulo: 'Capital devolvido', cor: 'var(--grafico-2)' },
];

/**
 * Recebido por mês: colunas empilhadas (capital embaixo, lucro em cima), uma escala só.
 * Legenda sempre visível, dica ao passar o mouse/tocar e alternativa em tabela.
 */
export function GraficoRecebido({ serie }: { serie: MesRecebido[] }) {
  const [tabela, setTabela] = useState(false);
  const [foco, setFoco] = useState<number | null>(null);

  const L = 640;
  const A = 220;
  const margem = { esq: 64, dir: 8, topo: 12, base: 28 };
  const largura = L - margem.esq - margem.dir;
  const altura = A - margem.topo - margem.base;
  const { topo, ticks } = escala(Math.max(...serie.map((m) => m.lucro + m.principal)));
  const y = (v: number) => margem.topo + altura - (v / topo) * altura;
  const faixa = largura / serie.length;
  const barra = Math.min(24, faixa * 0.5);
  const GAP = 2;
  const vazio = serie.every((m) => m.lucro + m.principal === 0);

  /** Coluna com 4px arredondados só no topo (base reta na linha zero). */
  const caminho = (x: number, yTopo: number, yBase: number, arredondar: boolean) => {
    const h = yBase - yTopo;
    if (h <= 0) return '';
    const r = arredondar ? Math.min(4, h, barra / 2) : 0;
    return `M${x},${yBase}V${yTopo + r}Q${x},${yTopo} ${x + r},${yTopo}H${x + barra - r}Q${x + barra},${yTopo} ${x + barra},${yTopo + r}V${yBase}Z`;
  };

  const ativo = foco !== null ? serie[foco] : null;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap gap-4 text-xs text-texto-suave" aria-label="Legenda">
          {SERIES.map((s) => (
            <li key={s.chave} className="flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm" style={{ background: s.cor }} aria-hidden />
              {s.rotulo}
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => setTabela((t) => !t)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-marca hover:underline"
        >
          {tabela ? <BarChart3 className="size-3.5" aria-hidden /> : <Table2 className="size-3.5" aria-hidden />}
          {tabela ? 'Ver gráfico' : 'Ver tabela'}
        </button>
      </div>

      {tabela ? (
        <table className="w-full text-sm" aria-label="Recebido por mês">
          <thead>
            <tr className="text-left text-xs text-texto-suave">
              <th className="py-1 font-medium">Mês</th>
              <th className="py-1 text-right font-medium">Juros e multas</th>
              <th className="py-1 text-right font-medium">Capital devolvido</th>
              <th className="py-1 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody className="valor">
            {serie.map((m) => (
              <tr key={m.mes} className="border-t border-borda">
                <td className="py-1.5">
                  {rotuloMes(m.mes)}/{m.mes.slice(2, 4)}
                </td>
                <td className="py-1.5 text-right">{formatarBRL(centavos(m.lucro))}</td>
                <td className="py-1.5 text-right">{formatarBRL(centavos(m.principal))}</td>
                <td className="py-1.5 text-right font-semibold">{formatarBRL(centavos(m.lucro + m.principal))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${L} ${A}`} className="h-auto w-full" role="img" aria-label="Gráfico do recebido por mês nos últimos 6 meses" onMouseLeave={() => setFoco(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={margem.esq} x2={L - margem.dir} y1={y(t)} y2={y(t)} stroke="var(--borda)" strokeWidth={1} />
                <text x={margem.esq - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--texto-suave)">
                  {reaisCurto(t)}
                </text>
              </g>
            ))}
            {serie.map((m, i) => {
              const x = margem.esq + faixa * i + (faixa - barra) / 2;
              const base = y(0);
              const yPrincipal = y(m.principal);
              const yTotal = y(m.principal + m.lucro);
              const temLucro = m.lucro > 0;
              return (
                <g key={m.mes} opacity={foco === null || foco === i ? 1 : 0.45}>
                  {m.principal > 0 && <path className="crescer" style={{ '--i': i } as CSSProperties} d={caminho(x, yPrincipal, base, !temLucro)} fill={SERIES[1]!.cor} />}
                  {temLucro && <path className="crescer" style={{ '--i': i + 0.5 } as CSSProperties} d={caminho(x, yTotal, m.principal > 0 ? yPrincipal - GAP : base, true)} fill={SERIES[0]!.cor} />}
                  <text x={x + barra / 2} y={A - 8} textAnchor="middle" fontSize={11} fill="var(--texto-suave)">
                    {rotuloMes(m.mes)}
                  </text>
                  {/* Área de toque maior que a coluna. */}
                  <rect
                    x={margem.esq + faixa * i}
                    y={margem.topo}
                    width={faixa}
                    height={altura}
                    fill="transparent"
                    onMouseEnter={() => setFoco(i)}
                    onClick={() => setFoco(i)}
                  />
                </g>
              );
            })}
          </svg>
          {vazio && <p className="absolute inset-0 flex items-center justify-center text-sm text-texto-suave">Nenhum recebimento nos últimos 6 meses.</p>}
          {ativo && foco !== null && !vazio && (
            <div
              role="status"
              className="cair pointer-events-none absolute top-0 rounded-xl border border-marca/30 bg-superficie-solida px-3 py-2 text-xs shadow-[0_0_24px_-8px_rgb(var(--neon)/0.5)]"
              style={{ left: `${((margem.esq + faixa * foco + faixa / 2) / L) * 100}%`, transform: `translateX(${foco > serie.length / 2 ? '-100%' : '0'})` }}
            >
              <p className="mb-1 font-semibold">
                {rotuloMes(ativo.mes)}/{ativo.mes.slice(0, 4)}
              </p>
              {SERIES.map((s) => (
                <p key={s.chave} className="flex items-center gap-1.5 text-texto-suave">
                  <span className="inline-block size-2 rounded-sm" style={{ background: s.cor }} aria-hidden />
                  {s.rotulo}: <span className="valor text-texto">{formatarBRL(centavos(ativo[s.chave]))}</span>
                </p>
              ))}
              <p className="mt-1 border-t border-borda pt-1 font-semibold">Total: {formatarBRL(centavos(ativo.lucro + ativo.principal))}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
