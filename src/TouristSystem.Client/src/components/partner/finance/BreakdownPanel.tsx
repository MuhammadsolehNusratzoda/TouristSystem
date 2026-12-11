import { Loader2 } from 'lucide-react';
import { useTranslation } from '../../../hooks/useTranslation';
import type { FinanceBreakdown, FinanceBreakdownBy, FinanceBreakdownItem } from '../../../services/financeApi';

const TABS: FinanceBreakdownBy[] = ['listing', 'category', 'status', 'type'];

const BAR_COLORS: Record<FinanceBreakdownBy, string> = {
  listing: 'bg-blue-500',
  category: 'bg-amber-500',
  status: 'bg-indigo-500',
  type: 'bg-sky-500',
};

const STATUS_COLORS: Record<string, string> = {
  Completed: 'bg-emerald-500',
  Confirmed: 'bg-blue-500',
  Pending: 'bg-amber-500',
  NoShow: 'bg-orange-500',
  Cancelled: 'bg-red-500',
  Rejected: 'bg-red-400',
  Expired: 'bg-gray-400',
};

interface BreakdownPanelProps {
  by: FinanceBreakdownBy;
  onByChange: (by: FinanceBreakdownBy) => void;
  data: FinanceBreakdown | null;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}

/** Shares of revenue / expenses per listing, expense category, booking status or listing type. */
export default function BreakdownPanel({ by, onByChange, data, loading, error, onRetry }: BreakdownPanelProps) {
  const { t, tp, tc, formatCurrency, formatNumber } = useTranslation();

  // The server sends English keys; show them in the user's language
  const label = (item: FinanceBreakdownItem): string => {
    switch (by) {
      case 'listing':
        return item.key === 'general' ? t('finance.breakdown.general') : tc(item.label);
      case 'category':
        return t(`expenses.categories.${item.key}`, item.label);
      case 'status':
        return t(`partner.status.${item.key}`, item.label);
      default:
        return t(`bookings.types.${item.key}`, item.label);
    }
  };

  const items = data?.items ?? [];
  const isEmpty = items.length === 0 || items.every((i) => i.amount === 0 && (i.expenses ?? 0) === 0);

  return (
    <div>
      <div role="tablist" aria-label={t('finance.breakdown.title')} className="flex flex-wrap gap-2 mb-5">
        {TABS.map((tab) => (
          <button
            key={tab}
            role="tab"
            aria-selected={by === tab}
            onClick={() => onByChange(tab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              by === tab
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 dark:bg-slate-800/70 text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700'
            }`}
          >
            {t(`finance.breakdown.by.${tab}`)}
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-busy={loading}>
        {error ? (
          <div className="py-8 text-center text-sm text-gray-500">
            <p>{t('errors.serverErrorSub')}</p>
            <button onClick={onRetry} className="mt-3 text-blue-500 font-semibold hover:underline">
              {t('errors.tryAgain')}
            </button>
          </div>
        ) : loading && !data ? (
          <div className="py-10 flex justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
          </div>
        ) : isEmpty ? (
          <p className="py-10 text-center text-sm text-gray-400 dark:text-slate-500">{t('finance.breakdown.empty')}</p>
        ) : (
          <div className={loading ? 'opacity-50 transition-opacity' : 'transition-opacity'}>
            <ul className="space-y-4">
              {items.map((item) => {
                const share = Math.max(0, Math.min(100, item.sharePercent ?? 0));
                const color = by === 'status' ? STATUS_COLORS[item.key] ?? BAR_COLORS.status : BAR_COLORS[by];
                return (
                  <li key={item.key}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="font-semibold text-gray-800 dark:text-slate-100 truncate">{label(item)}</span>
                      <span className="shrink-0 font-bold text-gray-900 dark:text-white">{formatCurrency(item.amount)}</span>
                    </div>
                    {/* Logical layout: the bar grows from the start side, so it mirrors in Arabic automatically */}
                    <div className="mt-1.5 h-2 rounded-full bg-gray-100 dark:bg-slate-800 overflow-hidden">
                      <div className={`h-full rounded-full ${color}`} style={{ width: `${share}%` }} />
                    </div>
                    <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs text-gray-400 dark:text-slate-500">
                      <span>
                        {tp('finance.breakdown.records', item.count)}
                        {item.sharePercent !== null && <> · {formatNumber(item.sharePercent / 100, { style: 'percent', maximumFractionDigits: 1 })}</>}
                      </span>
                      {by === 'listing' && (
                        <span>
                          {t('finance.kpi.expenses')}: {formatCurrency(item.expenses ?? 0)} ·{' '}
                          <span className={(item.profit ?? 0) < 0 ? 'text-red-500 font-semibold' : 'text-emerald-600 dark:text-emerald-400 font-semibold'}>
                            {t('finance.kpi.profit')}: {formatCurrency(item.profit ?? 0)}
                          </span>
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="mt-5 pt-4 border-t border-gray-100 dark:border-slate-800 flex justify-between text-sm">
              <span className="font-bold text-gray-500 dark:text-slate-400">{t('finance.breakdown.total')}</span>
              <span className="font-extrabold text-gray-900 dark:text-white">{formatCurrency(data?.total ?? 0)}</span>
            </div>
            {by === 'status' && <p className="mt-3 text-xs text-gray-400 dark:text-slate-500">{t('finance.breakdown.statusNote')}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
