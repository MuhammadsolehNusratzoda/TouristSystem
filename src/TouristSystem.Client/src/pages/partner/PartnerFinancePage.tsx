import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight, Banknote, Download, Loader2, Percent, Receipt, RefreshCw, TrendingUp, Wallet,
} from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import ErrorState from '../../components/common/ErrorState';
import PeriodPicker from '../../components/partner/finance/PeriodPicker';
import KpiCard from '../../components/partner/finance/KpiCard';
import FinanceChart from '../../components/partner/finance/FinanceChart';
import BreakdownPanel from '../../components/partner/finance/BreakdownPanel';
import { parseLocalDate } from '../../components/partner/finance/financeUtils';
import {
  financeApi, saveFile, FINANCE_PERIODS,
  type FinanceBreakdown, type FinanceBreakdownBy, type FinancePeriodKey, type FinanceRange,
  type FinanceSummary, type FinanceTimeseries, type PartnerTypeKpis,
} from '../../services/financeApi';
import { apiErrorMessage } from '../../services/partnerApi';

const BREAKDOWNS: FinanceBreakdownBy[] = ['listing', 'category', 'status', 'type'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const cardClass = 'bg-white dark:bg-[#0d1627] border border-gray-100 dark:border-slate-800/40 rounded-2xl shadow-sm';

/** Reads the period from the URL (?period=lastMonth or ?period=custom&from=…&to=…) so it survives reloads and can be shared. */
function rangeFromParams(params: URLSearchParams): FinanceRange {
  const period = params.get('period') as FinancePeriodKey | null;
  if (period === 'custom') {
    const from = params.get('from') ?? '';
    const to = params.get('to') ?? '';
    if (ISO_DATE.test(from) && ISO_DATE.test(to)) return { period, from, to };
  } else if (period && FINANCE_PERIODS.includes(period)) {
    return { period };
  }
  return { period: 'thisMonth' };
}

/**
 * Partner finance report: revenue, expenses and profit for a period, compared with the previous one,
 * a chart over time and breakdowns. All numbers come from the server (TJS, Dushanbe time).
 */
export default function PartnerFinancePage() {
  const { t, formatCurrency, formatNumber, formatDate } = useTranslation();
  const [params, setParams] = useSearchParams();

  const range = useMemo(() => rangeFromParams(params), [params]);
  const breakdownBy: FinanceBreakdownBy = BREAKDOWNS.includes(params.get('by') as FinanceBreakdownBy)
    ? (params.get('by') as FinanceBreakdownBy)
    : 'listing';

  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [series, setSeries] = useState<FinanceTimeseries | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [breakdown, setBreakdown] = useState<FinanceBreakdown | null>(null);
  const [breakdownLoading, setBreakdownLoading] = useState(true);
  const [breakdownError, setBreakdownError] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // Only the newest request may update the page (fast clicks between periods must not mix results)
  const mainRequest = useRef(0);
  const breakdownRequest = useRef(0);

  const rangeKey = `${range.period}|${range.from ?? ''}|${range.to ?? ''}`;

  const loadMain = useCallback(async () => {
    const id = ++mainRequest.current;
    setLoading(true);
    setError(null);
    try {
      const [s, ts] = await Promise.all([financeApi.getSummary(range), financeApi.getTimeseries(range)]);
      if (id !== mainRequest.current) return;
      setSummary(s);
      setSeries(ts);
    } catch (err) {
      if (id !== mainRequest.current) return;
      setError(apiErrorMessage(err, t('errors.serverErrorSub')));
    } finally {
      if (id === mainRequest.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey]);

  const loadBreakdown = useCallback(async () => {
    const id = ++breakdownRequest.current;
    setBreakdownLoading(true);
    setBreakdownError(false);
    try {
      const data = await financeApi.getBreakdown(range, breakdownBy);
      if (id === breakdownRequest.current) setBreakdown(data);
    } catch {
      if (id === breakdownRequest.current) setBreakdownError(true);
    } finally {
      if (id === breakdownRequest.current) setBreakdownLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey, breakdownBy]);

  useEffect(() => {
    loadMain();
  }, [loadMain]);

  useEffect(() => {
    loadBreakdown();
  }, [loadBreakdown]);

  const changeRange = (next: FinanceRange) => {
    const p = new URLSearchParams(params);
    p.set('period', next.period);
    if (next.period === 'custom' && next.from && next.to) {
      p.set('from', next.from);
      p.set('to', next.to);
    } else {
      p.delete('from');
      p.delete('to');
    }
    setParams(p);
  };

  const changeBreakdown = (by: FinanceBreakdownBy) => {
    const p = new URLSearchParams(params);
    p.set('by', by);
    setParams(p, { replace: true });
  };

  const exportCsv = async () => {
    setExporting(true);
    setExportError(null);
    try {
      // Same name the server sends: finance_<from>_<to>.csv
      const name = summary ? `finance_${summary.period.from}_${summary.period.to}.csv` : undefined;
      saveFile(await financeApi.exportCsv(range, name));
    } catch (err) {
      setExportError(apiErrorMessage(err, t('finance.exportFailed')));
    } finally {
      setExporting(false);
    }
  };

  const refresh = () => {
    loadMain();
    loadBreakdown();
  };

  const dateRange = (from: string, to: string) => {
    const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
    return from === to
      ? formatDate(parseLocalDate(from), options)
      : `${formatDate(parseLocalDate(from), options)} – ${formatDate(parseLocalDate(to), options)}`;
  };

  const percent = (value: number | null) =>
    value === null ? '—' : formatNumber(value / 100, { style: 'percent', maximumFractionDigits: 1 });

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900 dark:text-white">{t('finance.title')}</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">{t('finance.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={refresh}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('partner.refresh')}</span>
          </button>
          <button
            onClick={exportCsv}
            disabled={exporting || loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            <span>{t('finance.export')}</span>
          </button>
          <Link
            to="/partner/expenses"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold bg-blue-600 hover:bg-blue-500 text-white"
          >
            <Receipt className="h-4 w-4" />
            <span>{t('finance.manageExpenses')}</span>
          </Link>
        </div>
      </div>

      {exportError && (
        <p role="alert" className="text-sm font-semibold text-red-500">
          {exportError}
        </p>
      )}

      {/* Period */}
      <div className={`${cardClass} p-4 sm:p-5 flex flex-col md:flex-row md:items-end md:justify-between gap-4`}>
        <PeriodPicker value={range} onChange={changeRange} />
        {summary && (
          <div className="text-xs text-gray-500 dark:text-slate-400 md:text-end space-y-0.5">
            <p className="text-sm font-bold text-gray-800 dark:text-slate-100">{dateRange(summary.period.from, summary.period.to)}</p>
            <p>
              {t('finance.period.compareWith', {
                from: formatDate(parseLocalDate(summary.previousPeriod.from), { day: 'numeric', month: 'short' }),
                to: formatDate(parseLocalDate(summary.previousPeriod.to), { day: 'numeric', month: 'short', year: 'numeric' }),
              })}
            </p>
            <p className="text-gray-400 dark:text-slate-500">{t('finance.period.timezoneNote')}</p>
          </div>
        )}
      </div>

      {error && !loading ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : loading && !summary ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className={`${cardClass} h-36 animate-pulse`} />
            ))}
          </div>
          <div className={`${cardClass} h-80 animate-pulse`} />
        </>
      ) : (
        summary &&
        series && (
          <div className={`space-y-6 ${loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}`} aria-busy={loading}>
            {/* Headline numbers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <KpiCard
                label={t('finance.kpi.netRevenue')}
                value={formatCurrency(summary.netRevenue.value)}
                previous={formatCurrency(summary.netRevenue.previous)}
                change={summary.netRevenue.changePercent}
                icon={Banknote}
                tone="text-blue-500 bg-blue-500/10"
              />
              <KpiCard
                label={t('finance.kpi.expenses')}
                value={formatCurrency(summary.expenses.value)}
                previous={formatCurrency(summary.expenses.previous)}
                change={summary.expenses.changePercent}
                higherIsBetter={false}
                icon={Wallet}
                tone="text-amber-500 bg-amber-500/10"
              />
              <KpiCard
                label={t('finance.kpi.profit')}
                value={formatCurrency(summary.profit.value)}
                previous={formatCurrency(summary.profit.previous)}
                change={summary.profit.changePercent}
                negative={summary.profit.value < 0}
                icon={TrendingUp}
                tone="text-emerald-500 bg-emerald-500/10"
              />
              <KpiCard
                label={t('finance.kpi.margin')}
                value={percent(summary.profitMargin)}
                previous={summary.previousProfitMargin === null ? undefined : percent(summary.previousProfitMargin)}
                change={
                  summary.profitMargin === null || summary.previousProfitMargin === null
                    ? null
                    : Math.round((summary.profitMargin - summary.previousProfitMargin) * 10) / 10
                }
                changeUnit="pp"
                negative={(summary.profitMargin ?? 0) < 0}
                icon={Percent}
                tone="text-indigo-500 bg-indigo-500/10"
              />
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              {/* Chart */}
              <section className={`${cardClass} p-5 xl:col-span-2 min-w-0`}>
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-gray-500 mb-4">{t('finance.chart.title')}</h2>
                <FinanceChart data={series} />
              </section>

              {/* Bookings and revenue details */}
              <section className={`${cardClass} p-5`}>
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-gray-500 mb-4">{t('finance.stats.title')}</h2>
                <dl className="divide-y divide-gray-100 dark:divide-slate-800 text-sm">
                  <StatRow label={t('finance.stats.bookings')} value={formatNumber(summary.bookingsCount.value)} />
                  <StatRow label={t('finance.stats.completed')} value={formatNumber(summary.completedCount.value)} />
                  <StatRow label={t('finance.stats.cancellationRate')} value={percent(summary.cancellationRate)} />
                  <StatRow label={t('finance.stats.noShow')} value={formatNumber(summary.noShowCount)} />
                  <StatRow
                    label={t('finance.stats.averageBooking')}
                    value={summary.averageBookingValue === null ? '—' : formatCurrency(summary.averageBookingValue)}
                  />
                  <StatRow label={t('finance.stats.grossRevenue')} value={formatCurrency(summary.grossRevenue.value)} />
                  <StatRow label={t('finance.stats.refunds')} value={formatCurrency(summary.refunds.value)} />
                  <StatRow
                    label={t('finance.stats.expected')}
                    hint={t('finance.stats.expectedHint')}
                    value={formatCurrency(summary.expectedRevenue)}
                  />
                  <StatRow
                    label={t('finance.stats.pending')}
                    hint={t('finance.stats.pendingHint')}
                    value={formatCurrency(summary.pendingValue)}
                  />
                </dl>
                <p className="mt-4 text-xs text-gray-400 dark:text-slate-500">{t('finance.stats.revenueNote')}</p>
              </section>
            </div>

            <TypeKpis kpis={summary.typeSpecific} />

            {/* Breakdown */}
            <section className={`${cardClass} p-5`}>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-gray-500">{t('finance.breakdown.title')}</h2>
                {breakdownBy === 'category' && (
                  <Link to="/partner/expenses" className="text-sm font-semibold text-blue-500 hover:text-blue-400 inline-flex items-center gap-1">
                    <span>{t('finance.manageExpenses')}</span>
                    <ArrowRight className="rtl:-scale-x-100 h-4 w-4" />
                  </Link>
                )}
              </div>
              <BreakdownPanel
                by={breakdownBy}
                onByChange={changeBreakdown}
                data={breakdown}
                loading={breakdownLoading}
                error={breakdownError}
                onRetry={loadBreakdown}
              />
            </section>

            <p className="text-xs text-gray-400 dark:text-slate-500 text-end">
              {t('finance.updatedAt', { time: formatDate(summary.generatedAtUtc, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) })}
            </p>
          </div>
        )
      )}
    </div>
  );
}

function StatRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="py-2.5 flex items-start justify-between gap-4">
      <dt className="text-gray-500 dark:text-slate-400">
        {label}
        {hint && <span className="block text-[11px] text-gray-400 dark:text-slate-500 leading-snug">{hint}</span>}
      </dt>
      <dd className="font-bold text-gray-900 dark:text-white text-end shrink-0">{value}</dd>
    </div>
  );
}

/** Extra numbers that only make sense for one kind of business (hotel occupancy, bus seats, …). */
function TypeKpis({ kpis }: { kpis: PartnerTypeKpis }) {
  const { t, formatCurrency, formatNumber } = useTranslation();
  const pct = (v: number) => formatNumber(v / 100, { style: 'percent', maximumFractionDigits: 1 });
  const ofTotal = (sold: number | null, total: number | null) =>
    sold === null ? null : total === null ? formatNumber(sold) : t('finance.typeKpi.ofTotal', { sold: formatNumber(sold), total: formatNumber(total) });

  const items: { label: string; value: string | null }[] = [
    { label: t('finance.typeKpi.occupancy'), value: kpis.occupancyRate === null ? null : pct(kpis.occupancyRate) },
    { label: t('finance.typeKpi.adr'), value: kpis.adr === null ? null : formatCurrency(kpis.adr) },
    { label: t('finance.typeKpi.revpar'), value: kpis.revPar === null ? null : formatCurrency(kpis.revPar) },
    { label: t('finance.typeKpi.roomNights'), value: ofTotal(kpis.roomNightsSold, kpis.availableRoomNights) },
    { label: t('finance.typeKpi.seatLoad'), value: kpis.seatLoadFactor === null ? null : pct(kpis.seatLoadFactor) },
    { label: t('finance.typeKpi.seatsSold'), value: ofTotal(kpis.seatsSold, kpis.seatsOffered) },
    { label: t('finance.typeKpi.covers'), value: kpis.covers === null ? null : formatNumber(kpis.covers) },
    { label: t('finance.typeKpi.guideDays'), value: kpis.guideBookedDays === null ? null : formatNumber(kpis.guideBookedDays) },
    { label: t('finance.typeKpi.guideUtilization'), value: kpis.guideUtilization === null ? null : pct(kpis.guideUtilization) },
  ];
  const visible = items.filter((i): i is { label: string; value: string } => i.value !== null);
  if (visible.length === 0) return null;

  return (
    <section className={`${cardClass} p-5`}>
      <h2 className="text-sm font-extrabold uppercase tracking-wider text-gray-500 mb-4">{t('finance.typeKpi.title')}</h2>
      <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {visible.map((item) => (
          <div key={item.label} className="rounded-xl bg-gray-50 dark:bg-slate-900/60 border border-gray-100 dark:border-slate-800 p-4">
            <dt className="text-xs text-gray-500 dark:text-slate-400">{item.label}</dt>
            <dd className="mt-1 text-lg font-extrabold text-gray-900 dark:text-white">{item.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
