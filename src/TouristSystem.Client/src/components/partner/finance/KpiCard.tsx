import type { LucideIcon } from 'lucide-react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { useTranslation } from '../../../hooks/useTranslation';
import { changeTone } from './financeUtils';

interface KpiCardProps {
  label: string;
  value: string;
  icon: LucideIcon;
  /** Icon colours, e.g. "text-blue-500 bg-blue-500/10". */
  tone: string;
  /** Change vs the previous period; null = no comparison possible. */
  change: number | null;
  /** "%" for a percentage change, "pp" for percentage points (used for the margin). */
  changeUnit?: '%' | 'pp';
  /** false for expenses: going up is bad news. */
  higherIsBetter?: boolean;
  /** Already formatted value of the previous period (shown under the change). */
  previous?: string;
  /** Red value text (e.g. a loss). */
  negative?: boolean;
}

/** One headline number with its change vs the previous period. */
export default function KpiCard({
  label, value, icon: Icon, tone, change, changeUnit = '%', higherIsBetter = true, previous, negative = false,
}: KpiCardProps) {
  const { t, formatNumber } = useTranslation();

  const ChangeIcon = change === null || change === 0 ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight;
  // Intl adds the sign and the language's own percent sign ("+12%", "+12 %", "‎+١٢٪")
  const changeText =
    change === null
      ? t('finance.kpi.noComparison')
      : changeUnit === 'pp'
        ? t('finance.kpi.points', { value: formatNumber(change, { maximumFractionDigits: 1, signDisplay: 'exceptZero' }) })
        : formatNumber(change / 100, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });

  return (
    <div className="bg-white dark:bg-[#0d1627] border border-gray-100 dark:border-slate-800/40 rounded-2xl shadow-sm p-5 flex flex-col gap-3 min-w-0">
      <div className="flex items-start justify-between gap-3">
        <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-widest">{label}</span>
        <span className={`p-2.5 rounded-xl shrink-0 ${tone}`}>
          <Icon className="h-5 w-5" />
        </span>
      </div>
      <span
        className={`text-2xl sm:text-[1.6rem] font-extrabold leading-tight ${
          negative ? 'text-red-500 dark:text-red-400' : 'text-gray-900 dark:text-white'
        }`}
      >
        {value}
      </span>
      <div className="text-xs">
        <span className={`inline-flex items-center gap-1 font-bold ${changeTone(change, higherIsBetter)}`}>
          <ChangeIcon className="h-3.5 w-3.5 shrink-0" />
          {/* <bdi> keeps "+12%" in one piece inside Arabic text */}
          <bdi>{changeText}</bdi>
        </span>
        {change !== null && <span className="text-gray-400 dark:text-slate-500"> {t('finance.kpi.vsPrevious')}</span>}
        {previous && (
          <p className="mt-1 text-gray-400 dark:text-slate-500 truncate">{t('finance.kpi.previousValue', { value: previous })}</p>
        )}
      </div>
    </div>
  );
}
