import React, { useState, useMemo, useRef } from 'react';
import {
  TrendingUp,
  Award,
  Clock,
  ChevronDown,
  LineChart as LineChartIcon,
  Check
} from 'lucide-react';
import { Loan, OverdueSettings } from '../types/fortecred';
import { safeNumber } from '../lib/fortecredCalculations';

export type ChartPeriod = '6m' | '12m' | 'year';
export type ChartMetricMode = 'REALIZADO' | 'PREVISTO';

interface Props {
  loans: Loan[];
  settings?: OverdueSettings;
  showValues?: boolean;
}

interface MonthPoint {
  key: string;
  shortName: string;
  fullName: string;
  year: number;
  total: number;
  totalRecebido: number;
  totalPrevisto: number;
  isCurrent: boolean;
}

export const FortecredReceiptsChart: React.FC<Props> = ({
  loans,
  showValues = true,
}) => {
  const [period, setPeriod] = useState<ChartPeriod>('6m');
  const [metricMode, setMetricMode] = useState<ChartMetricMode>('REALIZADO');
  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Formatação monetária segura no padrão brasileiro
  const formatCurrency = (value: number) => {
    if (!showValues) return 'R$ •••••';
    return safeNumber(value).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });
  };

  // 1. Gera a lista de meses conforme o período selecionado
  const monthsData = useMemo<MonthPoint[]>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const currentYear = today.getFullYear();
    const currentMonth = today.getMonth(); // 0 a 11
    const currentKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;

    const points: MonthPoint[] = [];

    if (period === '6m') {
      for (let i = 5; i >= 0; i--) {
        const d = new Date(currentYear, currentMonth - i, 1);
        const mShort = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
        const mFull = d.toLocaleDateString('pt-BR', { month: 'long' });
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        points.push({
          key,
          shortName: mShort.charAt(0).toUpperCase() + mShort.slice(1),
          fullName: mFull.charAt(0).toUpperCase() + mFull.slice(1),
          year: d.getFullYear(),
          total: 0,
          totalRecebido: 0,
          totalPrevisto: 0,
          isCurrent: key === currentKey,
        });
      }
    } else if (period === '12m') {
      for (let i = 11; i >= 0; i--) {
        const d = new Date(currentYear, currentMonth - i, 1);
        const mShort = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
        const mFull = d.toLocaleDateString('pt-BR', { month: 'long' });
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        points.push({
          key,
          shortName: mShort.charAt(0).toUpperCase() + mShort.slice(1),
          fullName: mFull.charAt(0).toUpperCase() + mFull.slice(1),
          year: d.getFullYear(),
          total: 0,
          totalRecebido: 0,
          totalPrevisto: 0,
          isCurrent: key === currentKey,
        });
      }
    } else if (period === 'year') {
      // De Janeiro a Dezembro do ano atual
      for (let m = 0; m < 12; m++) {
        const d = new Date(currentYear, m, 1);
        const mShort = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
        const mFull = d.toLocaleDateString('pt-BR', { month: 'long' });
        const key = `${currentYear}-${String(m + 1).padStart(2, '0')}`;
        points.push({
          key,
          shortName: mShort.charAt(0).toUpperCase() + mShort.slice(1),
          fullName: mFull.charAt(0).toUpperCase() + mFull.slice(1),
          year: currentYear,
          total: 0,
          totalRecebido: 0,
          totalPrevisto: 0,
          isCurrent: key === currentKey,
        });
      }
    }

    // 2. Acumula os valores reais de recebimentos e previstos dos empréstimos
    loans.forEach((loan) => {
      if (!loan.installments || loan.status === 'PERDA') return;

      loan.installments.forEach((inst) => {
        if (inst.status === 'CANCELADA') return;

        const paidVal = safeNumber(inst.paid_amount, 0);
        const finePaidVal = safeNumber(inst.fine_paid_amount, 0);
        const interestPaidVal = safeNumber(inst.interest_paid_amount, 0);
        const amountVal = safeNumber(inst.amount, 0);
        const totalActuallyPaid = (inst.status === 'PAGA' ? (paidVal > 0 ? paidVal : amountVal) : paidVal) + finePaidVal + interestPaidVal;

        // A) VALOR EFETIVAMENTE RECEBIDO (Data do pagamento)
        if (totalActuallyPaid > 0) {
          let paidDateRef = inst.paid_at ? inst.paid_at.slice(0, 10) : inst.last_fine_paid_date;
          if (!paidDateRef) {
            paidDateRef = inst.due_date;
          }
          if (paidDateRef) {
            const paidMonthKey = paidDateRef.slice(0, 7);
            const pointPaid = points.find((p) => p.key === paidMonthKey);
            if (pointPaid) {
              pointPaid.totalRecebido += totalActuallyPaid;
            }
          }
        }

        // B) FATURAMENTO PREVISTO / CRONOGRAMA DE VENCIMENTO (Data de Vencimento)
        if (inst.due_date) {
          const dueMonthKey = inst.due_date.slice(0, 7);
          const pointDue = points.find((p) => p.key === dueMonthKey);
          if (pointDue) {
            pointDue.totalPrevisto += amountVal;
          }
        }
      });
    });

    // Define o 'total' exibido conforme o modo selecionado (Recebido vs Previsto)
    points.forEach((p) => {
      p.total = metricMode === 'REALIZADO' ? p.totalRecebido : p.totalPrevisto;
    });

    return points;
  }, [loans, period, metricMode]);

  // 3. Indicadores Principais
  const totalPeriodo = useMemo(() => {
    return monthsData.reduce((acc, m) => acc + m.total, 0);
  }, [monthsData]);

  const mesDePico = useMemo(() => {
    if (monthsData.length === 0) return { name: 'N/D', shortName: 'N/D', total: 0 };
    return monthsData.reduce(
      (prev, curr) => (curr.total > prev.total ? curr : prev),
      monthsData[0]
    );
  }, [monthsData]);

  const mediaMensal = useMemo(() => {
    if (monthsData.length === 0) return 0;
    return totalPeriodo / monthsData.length;
  }, [monthsData, totalPeriodo]);

  const mesAtualData = useMemo(() => {
    const current = monthsData.find((m) => m.isCurrent);
    return current || monthsData[monthsData.length - 1] || { shortName: 'Mês', total: 0 };
  }, [monthsData]);

  // 4. Cálculos para o Gráfico SVG (Linha e Área)
  const svgWidth = 800;
  const svgHeight = 220;
  const paddingLeft = 50;
  const paddingRight = 30;
  const paddingTop = 25;
  const paddingBottom = 30;

  const chartW = svgWidth - paddingLeft - paddingRight;
  const chartH = svgHeight - paddingTop - paddingBottom;

  // Escala dinâmica com arredondamento inteligente do valor máximo
  const maxVal = useMemo(() => {
    const rawMax = Math.max(...monthsData.map((m) => m.total), 0);
    if (rawMax <= 0) return 1000;
    // Arredonda para um múltiplo agradável
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
    const multiplier = rawMax / magnitude;
    let roundedMultiplier = Math.ceil(multiplier * 1.15);
    if (roundedMultiplier === multiplier) roundedMultiplier += 1;
    return roundedMultiplier * magnitude;
  }, [monthsData]);

  // Linhas de Grade no Eixo Y
  const gridSteps = 4;
  const yGridLines = useMemo(() => {
    const lines = [];
    for (let i = 0; i <= gridSteps; i++) {
      const value = (maxVal / gridSteps) * (gridSteps - i);
      const y = paddingTop + (chartH / gridSteps) * i;
      lines.push({ value, y });
    }
    return lines;
  }, [maxVal, chartH, paddingTop, gridSteps]);

  // Coordenadas (x, y) de cada ponto
  const pointsCoords = useMemo(() => {
    const count = monthsData.length;
    if (count === 0) return [];
    return monthsData.map((m, idx) => {
      const x = count === 1 ? paddingLeft + chartW / 2 : paddingLeft + (idx / (count - 1)) * chartW;
      const y = paddingTop + chartH - (Math.min(m.total, maxVal) / maxVal) * chartH;
      return { x, y, point: m, index: idx };
    });
  }, [monthsData, maxVal, chartW, chartH, paddingLeft, paddingTop]);

  // Geração da Curva Suave (Bézier Spline)
  const { linePath, areaPath } = useMemo(() => {
    if (pointsCoords.length === 0) return { linePath: '', areaPath: '' };
    if (pointsCoords.length === 1) {
      const p = pointsCoords[0];
      return {
        linePath: `M ${p.x - 20} ${p.y} L ${p.x + 20} ${p.y}`,
        areaPath: `M ${p.x - 20} ${p.y} L ${p.x + 20} ${p.y} L ${p.x + 20} ${paddingTop + chartH} L ${p.x - 20} ${paddingTop + chartH} Z`,
      };
    }

    // Algoritmo de Bézier com suavização proporcional
    let d = `M ${pointsCoords[0].x} ${pointsCoords[0].y}`;

    for (let i = 0; i < pointsCoords.length - 1; i++) {
      const current = pointsCoords[i];
      const next = pointsCoords[i + 1];
      const prev = pointsCoords[i - 1] || current;
      const nextNext = pointsCoords[i + 2] || next;

      // Fator de curvatura (tensão)
      const tension = 0.28;

      const cp1x = current.x + (next.x - prev.x) * tension;
      const cp1y = current.y + (next.y - prev.y) * tension;

      const cp2x = next.x - (nextNext.x - current.x) * tension;
      const cp2y = next.y - (nextNext.y - current.y) * tension;

      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${next.x.toFixed(1)} ${next.y.toFixed(1)}`;
    }

    const first = pointsCoords[0];
    const last = pointsCoords[pointsCoords.length - 1];
    const baseY = paddingTop + chartH;
    const aPath = `${d} L ${last.x.toFixed(1)} ${baseY} L ${first.x.toFixed(1)} ${baseY} Z`;

    return { linePath: d, areaPath: aPath };
  }, [pointsCoords, paddingTop, chartH]);

  // Manipulação de interação de mouse/touch
  const handlePointerMove = (e: React.MouseEvent<SVGSVGElement> | React.TouchEvent<SVGSVGElement>) => {
    if (!containerRef.current || pointsCoords.length === 0) return;
    const rect = containerRef.current.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const relativeX = clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, relativeX / rect.width));
    const targetSvgX = ratio * svgWidth;

    let closestIdx = 0;
    let minDistance = Infinity;
    pointsCoords.forEach((p, idx) => {
      const dist = Math.abs(p.x - targetSvgX);
      if (dist < minDistance) {
        minDistance = dist;
        closestIdx = idx;
      }
    });

    setHoveredIndex(closestIdx);
  };

  const handlePointerLeave = () => {
    setHoveredIndex(null);
  };

  // Label do seletor
  const periodLabels: Record<ChartPeriod, string> = {
    '6m': 'Últimos 6 Meses',
    '12m': 'Últimos 12 Meses',
    year: 'Este ano',
  };

  const activePoint = hoveredIndex !== null ? pointsCoords[hoveredIndex] : null;

  return (
    <div className="bg-gradient-to-b from-[#090f1d] via-[#091122] to-[#070b16] border border-slate-800/90 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-5 overflow-hidden relative group">
      {/* Luz ambiente sutil em ciano e azul no fundo */}
      <div className="absolute -top-20 -right-20 w-60 h-60 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-20 -left-20 w-60 h-60 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

      {/* 1. CABEÇALHO DO GRÁFICO: TÍTULO, SUBTÍTULO E SELETORES */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-20">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shadow-[0_0_15px_rgba(6,182,212,0.15)] shrink-0">
            <LineChartIcon className="w-5 h-5 stroke-[2.2]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-extrabold text-white text-base sm:text-lg tracking-tight leading-tight">
                Recebimentos
              </h2>
            </div>
            <p className="text-xs text-slate-400 font-medium mt-0.5">
              {metricMode === 'REALIZADO'
                ? 'Evolução dos pagamentos efetivamente recebidos'
                : 'Projeção do cronograma de parcelas e vencimentos'}
            </p>
          </div>
        </div>

        {/* Seletores: Modo (Recebido vs Previsto) + Período + Total */}
        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
          {/* Seletor de Modo: Realizado vs Previsto */}
          <div className="flex items-center p-0.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-bold">
            <button
              onClick={() => setMetricMode('REALIZADO')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                metricMode === 'REALIZADO'
                  ? 'bg-cyan-500 text-slate-950 font-black shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Apenas valores que já foram pagos/recebidos"
            >
              Recebido (Pago)
            </button>
            <button
              onClick={() => setMetricMode('PREVISTO')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                metricMode === 'PREVISTO'
                  ? 'bg-cyan-500 text-slate-950 font-black shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Cronograma de parcelas a vencer/previstas"
            >
              Previsto
            </button>
          </div>

          {/* Dropdown de Período [ Últimos 6 Meses ▼ ] */}
          <div className="relative">
            <button
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/90 hover:bg-slate-900 border border-cyan-500/30 hover:border-cyan-400/60 text-cyan-300 hover:text-cyan-200 text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer"
            >
              <span>{periodLabels[period]}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isDropdownOpen ? 'rotate-180 text-cyan-400' : 'text-cyan-500/70'
                }`}
              />
            </button>

            {/* Menu Dropdown de Opções */}
            {isDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setIsDropdownOpen(false)}
                />
                <div className="absolute right-0 mt-1.5 w-44 rounded-2xl bg-[#091122] border border-cyan-500/30 shadow-2xl shadow-cyan-950/80 py-1.5 z-40 animate-in fade-in zoom-in-95 duration-150">
                  {(['6m', '12m', 'year'] as ChartPeriod[]).map((pOption) => (
                    <button
                      key={pOption}
                      onClick={() => {
                        setPeriod(pOption);
                        setIsDropdownOpen(false);
                        setHoveredIndex(null);
                      }}
                      className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center justify-between transition-colors ${
                        period === pOption
                          ? 'bg-cyan-500/15 text-cyan-300 font-bold'
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      }`}
                    >
                      <span>{periodLabels[pOption]}</span>
                      {period === pOption && <Check className="w-3.5 h-3.5 text-cyan-400" />}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Total Acumulado */}
          <div className="text-right pl-2 border-l border-slate-800/80">
            <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">
              {metricMode === 'REALIZADO' ? 'Total Recebido' : 'Total Previsto'}
            </span>
            <span className="font-black text-cyan-400 text-sm sm:text-base font-mono">
              {formatCurrency(totalPeriodo)}
            </span>
          </div>
        </div>
      </div>

      {/* 2. ÁREA DO GRÁFICO DE LINHA/ÁREA MODERNO EM SVG */}
      <div
        ref={containerRef}
        className="pt-2 pb-2 relative z-10 select-none cursor-crosshair touch-pan-y"
      >
        <div className="w-full relative">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full h-auto overflow-visible"
            onMouseMove={handlePointerMove}
            onMouseLeave={handlePointerLeave}
            onTouchStart={handlePointerMove}
            onTouchMove={handlePointerMove}
            onTouchEnd={handlePointerLeave}
          >
            <defs>
              {/* Gradiente Ciano Transparente para a Área */}
              <linearGradient id="receiptsCyanGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.35" />
                <stop offset="65%" stopColor="#06b6d4" stopOpacity="0.08" />
                <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.0" />
              </linearGradient>

              {/* Filtro de Glow Suave para a Linha Ciano */}
              <filter id="receiptsCyanGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#06b6d4" floodOpacity="0.45" />
              </filter>
            </defs>

            {/* Linhas de Grade Horizontais e Eixo Y */}
            {yGridLines.map((grid, idx) => (
              <g key={idx} className="opacity-70">
                <line
                  x1={paddingLeft}
                  y1={grid.y}
                  x2={svgWidth - paddingRight}
                  y2={grid.y}
                  stroke="#1e293b"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
                <text
                  x={paddingLeft - 8}
                  y={grid.y + 3.5}
                  textAnchor="end"
                  fill="#64748b"
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="monospace"
                >
                  {showValues
                    ? grid.value >= 1000
                      ? `R$ ${(grid.value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k`
                      : `R$ ${Math.round(grid.value)}`
                    : 'R$ ••'}
                </text>
              </g>
            ))}

            {/* Área Preenchida com Gradiente Ciano */}
            {areaPath && (
              <path
                d={areaPath}
                fill="url(#receiptsCyanGradient)"
                className="transition-all duration-300"
              />
            )}

            {/* Linha Principal em Ciano com Glow */}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#06b6d4"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter="url(#receiptsCyanGlow)"
                className="transition-all duration-300"
              />
            )}

            {/* Linha Vertical de Foco e Destaque ao Passar o Mouse */}
            {activePoint && (
              <g className="transition-all duration-150">
                <line
                  x1={activePoint.x}
                  y1={paddingTop}
                  x2={activePoint.x}
                  y2={paddingTop + chartH}
                  stroke="#22d3ee"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                  strokeOpacity="0.7"
                />
              </g>
            )}

            {/* Pontos em Ciano ao Longo do Gráfico */}
            {pointsCoords.map((p, idx) => {
              const isHovered = hoveredIndex === idx;
              return (
                <g key={p.point.key} className="cursor-pointer">
                  {/* Halo Pulsante no Ponto Hovered */}
                  {isHovered && (
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r="12"
                      fill="#06b6d4"
                      fillOpacity="0.25"
                      className="animate-pulse"
                    />
                  )}

                  {/* Anel Externo */}
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={isHovered ? 6.5 : p.point.isCurrent ? 5.5 : 4}
                    fill={isHovered ? '#22d3ee' : p.point.isCurrent ? '#06b6d4' : '#0891b2'}
                    stroke="#070c18"
                    strokeWidth={isHovered ? 2.5 : 2}
                    className="transition-all duration-200"
                  />

                  {/* Ponto Central Branco quando ativo */}
                  {isHovered && (
                    <circle cx={p.x} cy={p.y} r="2.2" fill="#ffffff" />
                  )}
                </g>
              );
            })}

            {/* Rótulos dos Meses no Eixo X */}
            {pointsCoords.map((p, idx) => {
              const isHovered = hoveredIndex === idx;
              return (
                <text
                  key={`label-${p.point.key}`}
                  x={p.x}
                  y={paddingTop + chartH + 20}
                  textAnchor="middle"
                  fill={
                    isHovered
                      ? '#ffffff'
                      : p.point.isCurrent
                      ? '#22d3ee'
                      : '#94a3b8'
                  }
                  fontSize={isHovered || p.point.isCurrent ? '11' : '10'}
                  fontWeight={isHovered || p.point.isCurrent ? '800' : '600'}
                  className="transition-colors duration-150"
                >
                  {p.point.shortName}
                </text>
              );
            })}
          </svg>

          {/* TOOLTIP FLUTUANTE ESTILIZADO SEGUINDO A IDENTIDADE ALFAJUROS */}
          {activePoint && (
            <div
              style={{
                left: `${(activePoint.x / svgWidth) * 100}%`,
                top: `${Math.max(10, (activePoint.y / svgHeight) * 100 - 32)}%`,
                transform:
                  activePoint.index === 0
                    ? 'translate(0%, -100%)'
                    : activePoint.index === pointsCoords.length - 1
                    ? 'translate(-100%, -100%)'
                    : 'translate(-50%, -100%)',
              }}
              className="absolute pointer-events-none z-30 transition-all duration-150 mb-2"
            >
              <div className="bg-[#070c18] border border-cyan-500/50 rounded-2xl p-2.5 sm:p-3 shadow-2xl shadow-cyan-950/80 min-w-[130px] sm:min-w-[150px] backdrop-blur-md">
                {/* Mês */}
                <p className="text-xs font-bold text-white tracking-tight flex items-center justify-between">
                  <span>{activePoint.point.fullName}</span>
                  <span className="text-[10px] text-cyan-400/80 font-mono font-normal">
                    {activePoint.point.year}
                  </span>
                </p>

                {/* Rótulo */}
                <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider mt-1">
                  {metricMode === 'REALIZADO' ? 'Valor Recebido' : 'Faturamento Previsto'}
                </p>

                {/* Valor Formatado em Real */}
                <p className="text-sm sm:text-base font-black text-cyan-400 font-mono mt-0.5 tracking-tight">
                  {formatCurrency(activePoint.point.total)}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. RESUMO COM OS 3 INDICADORES OBRIGATÓRIOS ABAIXO DO GRÁFICO */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-slate-800/80 text-xs relative z-10">
        {/* MÊS DE PICO */}
        <div className="bg-[#070c18]/90 p-3.5 rounded-2xl border border-slate-800/80 flex items-center gap-3.5 hover:border-cyan-500/30 transition-colors shadow-sm">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/10 text-cyan-400 flex items-center justify-center shrink-0 border border-cyan-500/20 shadow-inner">
            <Award className="w-4 h-4 stroke-[2.3]" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 block font-bold uppercase tracking-wider">
              {metricMode === 'REALIZADO' ? 'Mês de Maior Recebimento' : 'Mês de Maior Vencimento'}
            </span>
            <span className="font-extrabold text-white font-mono text-xs sm:text-sm truncate block mt-0.5">
              {mesDePico.shortName} •{' '}
              <span className="text-cyan-400">{formatCurrency(mesDePico.total)}</span>
            </span>
          </div>
        </div>

        {/* MÉDIA MENSAL */}
        <div className="bg-[#070c18]/90 p-3.5 rounded-2xl border border-slate-800/80 flex items-center gap-3.5 hover:border-emerald-500/30 transition-colors shadow-sm">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/20 shadow-inner">
            <TrendingUp className="w-4 h-4 stroke-[2.3]" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 block font-bold uppercase tracking-wider">
              Média Mensal
            </span>
            <span className="font-extrabold text-emerald-400 font-mono text-xs sm:text-sm block mt-0.5">
              {formatCurrency(mediaMensal)}
            </span>
          </div>
        </div>

        {/* MÊS ATUAL */}
        <div className="bg-[#070c18]/90 p-3.5 rounded-2xl border border-slate-800/80 flex items-center gap-3.5 hover:border-blue-500/30 transition-colors shadow-sm">
          <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center shrink-0 border border-blue-500/20 shadow-inner">
            <Clock className="w-4 h-4 stroke-[2.3]" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 block font-bold uppercase tracking-wider">
              Mês Atual ({mesAtualData.shortName.toUpperCase()})
            </span>
            <span className="font-extrabold text-white font-mono text-xs sm:text-sm block mt-0.5">
              {formatCurrency(mesAtualData.total)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
