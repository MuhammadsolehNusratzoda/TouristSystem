import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from '../../../hooks/useTranslation';
import type { FinanceGroupBy, FinanceTimeseries, FinanceTimeseriesPoint } from '../../../services/financeApi';
import { parseLocalDate } from './financeUtils';

const HEIGHT = 280;
const PAD_TOP = 16;
const PAD_BOTTOM = 32; // room for the x-axis labels
const PAD_END = 12;
const MAX_X_LABELS = 8;

const COLORS = {
  revenue: '#3b82f6', // blue-500
  expenses: '#f59e0b', // amber-500
  profit: '#10b981', // emerald-500
};

/** Rounds the axis maximum up to 1, 2, 2.5 or 5 × 10ⁿ so the tick labels are readable. */
function niceStep(range: number, ticks: number): number {
  if (range <= 0) return 1;
  const raw = range / ticks;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  const nice = unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10;
  return nice * power;
}

interface FinanceChartProps {
  data: FinanceTimeseries;
}

/**
 * Revenue and expenses as bars, profit as a line, per hour / day / week / month.
 * Hand-made SVG (no chart library): it mirrors for Arabic (time runs right → left),
 * uses the language's digits, and has a keyboard-accessible tooltip plus a hidden data table
 * for screen readers.
 */
export default function FinanceChart({ data }: FinanceChartProps) {
  const { t, isRtl, formatCurrency, formatNumber, formatDate } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);

  // Follow the card width (sidebar open / closed, phone rotation…)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.floor(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const points = data.points;
  const hasMoney = points.some((p) => p.revenue !== 0 || p.expenses !== 0 || p.profit !== 0);

  const bucketLabel = (point: FinanceTimeseriesPoint, groupBy: FinanceGroupBy, long = false): string => {
    const date = parseLocalDate(point.bucket);
    switch (groupBy) {
      case 'hour':
        return long
          ? `${formatDate(date, { day: 'numeric', month: 'short' })}, ${formatDate(date, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`
          : formatDate(date, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      case 'week':
        return long
          ? t('finance.chart.weekOf', { date: formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' }) })
          : formatDate(date, { day: 'numeric', month: 'short' });
      case 'month':
        return formatDate(date, { month: long ? 'long' : 'short', year: 'numeric' });
      default:
        return formatDate(date, long ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short' });
    }
  };

  const scale = useMemo(() => {
    const values = points.flatMap((p) => [p.revenue, p.expenses, p.profit]);
    const max = Math.max(0, ...values);
    const min = Math.min(0, ...values);
    const step = niceStep(max - min || 1, 4);
    const top = Math.ceil(max / step) * step || step;
    const bottom = Math.floor(min / step) * step;
    const ticks: number[] = [];
    for (let v = bottom; v <= top + step / 2; v += step) ticks.push(Number(v.toFixed(2)));
    return { top, bottom, ticks };
  }, [points]);

  const axisLabel = (v: number) => formatNumber(v, { maximumFractionDigits: 0 });
  // The y-axis sits on the "start" side: left in LTR, right in RTL
  const axisWidth = Math.min(96, 14 + 7 * Math.max(...scale.ticks.map((v) => axisLabel(v).length)));
  const plotStart = isRtl ? PAD_END : axisWidth;
  const plotEnd = isRtl ? width - axisWidth : width - PAD_END;
  const plotWidth = Math.max(1, plotEnd - plotStart);
  const plotHeight = HEIGHT - PAD_TOP - PAD_BOTTOM;

  const band = plotWidth / Math.max(1, points.length);
  /** Centre of bucket i — mirrored for RTL so time flows in the reading direction. */
  const xOf = (i: number) => (isRtl ? plotEnd - (i + 0.5) * band : plotStart + (i + 0.5) * band);
  const yOf = (v: number) => PAD_TOP + ((scale.top - v) / (scale.top - scale.bottom)) * plotHeight;

  const barWidth = Math.max(2, Math.min(22, band * 0.32));
  const labelEvery = Math.max(1, Math.ceil(points.length / MAX_X_LABELS));
  const profitPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.profit).toFixed(1)}`).join(' ');

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (points.length === 0) return;
    const forward = isRtl ? 'ArrowLeft' : 'ArrowRight';
    const back = isRtl ? 'ArrowRight' : 'ArrowLeft';
    if (e.key === forward || e.key === back) {
      e.preventDefault();
      setActive((current) => {
        const start = current ?? (e.key === forward ? -1 : points.length);
        return Math.min(points.length - 1, Math.max(0, start + (e.key === forward ? 1 : -1)));
      });
    } else if (e.key === 'Escape') {
      setActive(null);
    }
  };

  const activePoint = active !== null ? points[active] : null;
  const tooltipWidth = 200;
  const tooltipLeft =
    active !== null ? Math.min(width - tooltipWidth, Math.max(0, xOf(active) - tooltipWidth / 2)) : 0;

  const legend = [
    { key: 'revenue', label: t('finance.chart.revenue'), color: COLORS.revenue, shape: 'bar' },
    { key: 'expenses', label: t('finance.kpi.expenses'), color: COLORS.expenses, shape: 'bar' },
    { key: 'profit', label: t('finance.kpi.profit'), color: COLORS.profit, shape: 'line' },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-3 text-xs font-semibold text-gray-500 dark:text-slate-400">
        {legend.map((item) => (
          <span key={item.key} className="inline-flex items-center gap-2">
            {item.shape === 'bar' ? (
              <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: item.color }} />
            ) : (
              <span className="h-0.5 w-4 rounded-full" style={{ backgroundColor: item.color }} />
            )}
            {item.label}
          </span>
        ))}
        <span className="ms-auto text-gray-400 dark:text-slate-500">{t(`finance.chart.groupBy.${data.groupBy}`)}</span>
      </div>

      <div
        ref={containerRef}
        className="relative w-full outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded-xl"
        tabIndex={points.length > 0 ? 0 : -1}
        role="group"
        aria-label={t('finance.chart.title')}
        onKeyDown={onKeyDown}
        onMouseLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
      >
        {!hasMoney && (
          <div className="absolute inset-0 z-10 flex items-center justify-center">
            <p className="text-sm text-gray-400 dark:text-slate-500 bg-white/80 dark:bg-[#0d1627]/80 px-4 py-2 rounded-xl">
              {t('finance.chart.empty')}
            </p>
          </div>
        )}

        {/* direction="ltr": every position below is already computed for the current language */}
        <svg width={width} height={HEIGHT} direction="ltr" aria-hidden="true" className="block select-none">
          {/* Grid and y-axis labels */}
          {scale.ticks.map((v) => (
            <g key={v}>
              <line
                x1={plotStart}
                x2={plotEnd}
                y1={yOf(v)}
                y2={yOf(v)}
                className={v === 0 ? 'stroke-gray-300 dark:stroke-slate-600' : 'stroke-gray-100 dark:stroke-slate-800'}
                strokeDasharray={v === 0 ? undefined : '3 4'}
              />
              <text
                x={isRtl ? plotEnd + 8 : plotStart - 8}
                y={yOf(v)}
                dy="0.32em"
                textAnchor={isRtl ? 'start' : 'end'}
                className="fill-gray-400 dark:fill-slate-500 text-[11px]"
              >
                {axisLabel(v)}
              </text>
            </g>
          ))}

          {/* Bars, hover areas and x-axis labels */}
          {points.map((p, i) => {
            const cx = xOf(i);
            // Revenue bar first in reading order
            const revenueX = isRtl ? cx + 1 : cx - barWidth - 1;
            const expensesX = isRtl ? cx - barWidth - 1 : cx + 1;
            const zero = yOf(0);
            return (
              <g key={p.bucket}>
                {active === i && (
                  <rect x={cx - band / 2} y={PAD_TOP} width={band} height={plotHeight} className="fill-blue-500/5 dark:fill-sky-400/5" />
                )}
                <rect
                  x={revenueX}
                  y={Math.min(yOf(p.revenue), zero)}
                  width={barWidth}
                  height={Math.abs(zero - yOf(p.revenue))}
                  rx={2}
                  fill={COLORS.revenue}
                  opacity={active === null || active === i ? 1 : 0.45}
                />
                <rect
                  x={expensesX}
                  y={Math.min(yOf(p.expenses), zero)}
                  width={barWidth}
                  height={Math.abs(zero - yOf(p.expenses))}
                  rx={2}
                  fill={COLORS.expenses}
                  opacity={active === null || active === i ? 1 : 0.45}
                />
                {i % labelEvery === 0 && (
                  <text x={cx} y={HEIGHT - 10} textAnchor="middle" className="fill-gray-400 dark:fill-slate-500 text-[11px]">
                    {bucketLabel(p, data.groupBy)}
                  </text>
                )}
                {/* Invisible full-height hit area for mouse and touch */}
                <rect
                  x={cx - band / 2}
                  y={0}
                  width={band}
                  height={HEIGHT}
                  fill="transparent"
                  onMouseEnter={() => setActive(i)}
                  onPointerDown={() => setActive(i)}
                />
              </g>
            );
          })}

          {/* Profit line on top of the bars */}
          {points.length > 0 && (
            <g pointerEvents="none">
              <path d={profitPath} fill="none" stroke={COLORS.profit} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
              {points.map((p, i) =>
                points.length <= 40 || active === i ? (
                  <circle
                    key={p.bucket}
                    cx={xOf(i)}
                    cy={yOf(p.profit)}
                    r={active === i ? 4.5 : 2.5}
                    fill={COLORS.profit}
                    className="stroke-white dark:stroke-[#0d1627]"
                    strokeWidth={1.5}
                  />
                ) : null
              )}
            </g>
          )}
        </svg>

        {activePoint && (
          <div
            className="pointer-events-none absolute top-2 z-20 rounded-xl border border-gray-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 shadow-lg p-3 text-xs text-start"
            style={{ left: tooltipLeft, width: tooltipWidth }}
            role="status"
          >
            <p className="font-bold text-gray-800 dark:text-slate-100 mb-1.5">{bucketLabel(activePoint, data.groupBy, true)}</p>
            <TooltipRow color={COLORS.revenue} label={t('finance.chart.revenue')} value={formatCurrency(activePoint.revenue)} />
            <TooltipRow color={COLORS.expenses} label={t('finance.kpi.expenses')} value={formatCurrency(activePoint.expenses)} />
            <TooltipRow
              color={COLORS.profit}
              label={t('finance.kpi.profit')}
              value={formatCurrency(activePoint.profit)}
              negative={activePoint.profit < 0}
            />
            <p className="mt-1.5 pt-1.5 border-t border-gray-100 dark:border-slate-800 text-gray-500 dark:text-slate-400">
              {t('finance.stats.bookings')}: <span className="font-bold">{formatNumber(activePoint.bookings)}</span>
            </p>
          </div>
        )}
      </div>

      {/* Same data as a table for screen readers. The wrapper is the sr-only element:
          a <table> itself ignores width: 1px and would widen the page on phones. */}
      <div className="sr-only">
      <table>
        <caption>{t('finance.chart.tableCaption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('finance.chart.date')}</th>
            <th scope="col">{t('finance.chart.revenue')}</th>
            <th scope="col">{t('finance.kpi.expenses')}</th>
            <th scope="col">{t('finance.kpi.profit')}</th>
            <th scope="col">{t('finance.stats.bookings')}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.bucket}>
              <th scope="row">{bucketLabel(p, data.groupBy, true)}</th>
              <td>{formatCurrency(p.revenue)}</td>
              <td>{formatCurrency(p.expenses)}</td>
              <td>{formatCurrency(p.profit)}</td>
              <td>{formatNumber(p.bookings)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}

function TooltipRow({ color, label, value, negative = false }: { color: string; label: string; value: string; negative?: boolean }) {
  return (
    <p className="flex items-center justify-between gap-3 py-0.5">
      <span className="inline-flex items-center gap-1.5 text-gray-500 dark:text-slate-400">
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
        {label}
      </span>
      <span className={`font-bold ${negative ? 'text-red-500' : 'text-gray-800 dark:text-slate-100'}`}>{value}</span>
    </p>
  );
}
