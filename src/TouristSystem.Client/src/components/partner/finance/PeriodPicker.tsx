import { useEffect, useId, useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { useTranslation } from '../../../hooks/useTranslation';
import { FINANCE_PERIODS, type FinancePeriodKey, type FinanceRange } from '../../../services/financeApi';
import { addDays, daysInclusive, dushanbeToday, MAX_CUSTOM_DAYS } from './financeUtils';

interface PeriodPickerProps {
  value: FinanceRange;
  onChange: (range: FinanceRange) => void;
}

const inputClass =
  'rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/40';

/**
 * Preset periods (today, this month, …) plus a custom from/to range.
 * A custom range is applied only with the button, so the reports are not reloaded on every keystroke.
 */
export default function PeriodPicker({ value, onChange }: PeriodPickerProps) {
  const { t } = useTranslation();
  const id = useId();
  const today = dushanbeToday();

  const [mode, setMode] = useState<FinancePeriodKey>(value.period);
  const [from, setFrom] = useState(value.from ?? addDays(today, -29));
  const [to, setTo] = useState(value.to ?? today);

  // Keep in sync when the range changes from outside (e.g. browser back button)
  useEffect(() => {
    setMode(value.period);
    if (value.from) setFrom(value.from);
    if (value.to) setTo(value.to);
  }, [value.period, value.from, value.to]);

  const rangeError =
    !from || !to
      ? null
      : from > to
        ? t('finance.period.invalidRange')
        : daysInclusive(from, to) > MAX_CUSTOM_DAYS
          ? t('finance.period.tooLong')
          : null;

  const selectPreset = (key: FinancePeriodKey) => {
    setMode(key);
    if (key !== 'custom') onChange({ period: key });
  };

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-period`} className="text-[10px] font-extrabold uppercase tracking-widest text-gray-400">
          {t('finance.period.label')}
        </label>
        <div className="relative">
          <CalendarRange className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <select
            id={`${id}-period`}
            value={mode}
            onChange={(e) => selectPreset(e.target.value as FinancePeriodKey)}
            className={`${inputClass} ps-9 pe-8 min-w-[11rem] cursor-pointer`}
          >
            {FINANCE_PERIODS.map((key) => (
              <option key={key} value={key}>
                {t(`finance.period.${key}`)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {mode === 'custom' && (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (from && to && !rangeError) onChange({ period: 'custom', from, to });
          }}
        >
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-from`} className="text-[10px] font-extrabold uppercase tracking-widest text-gray-400">
              {t('finance.period.from')}
            </label>
            <input id={`${id}-from`} type="date" required value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-to`} className="text-[10px] font-extrabold uppercase tracking-widest text-gray-400">
              {t('finance.period.to')}
            </label>
            <input id={`${id}-to`} type="date" required value={to} onChange={(e) => setTo(e.target.value)} className={inputClass} />
          </div>
          <button
            type="submit"
            disabled={!from || !to || rangeError !== null}
            className="px-4 py-2 rounded-xl text-sm font-bold bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {t('finance.period.apply')}
          </button>
          {rangeError && (
            <p role="alert" className="basis-full text-xs font-semibold text-red-500">
              {rangeError}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
