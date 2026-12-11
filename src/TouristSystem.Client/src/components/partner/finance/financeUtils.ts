/** Dushanbe is UTC+5 all year (no daylight saving) — the backend uses the same offset. */
const DUSHANBE_OFFSET_MS = 5 * 60 * 60 * 1000;

/** Today's date in Dushanbe as "yyyy-MM-dd" (the server rejects expenses dated after this). */
export function dushanbeToday(now: Date = new Date()): string {
  return new Date(now.getTime() + DUSHANBE_OFFSET_MS).toISOString().slice(0, 10);
}

/** Adds whole days to a "yyyy-MM-dd" date. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Number of calendar days from `from` to `to`, both included. */
export function daysInclusive(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

/**
 * "yyyy-MM-dd" or "yyyy-MM-ddTHH:mm" → a local Date with the same calendar values.
 * (new Date("2026-12-01") would be UTC midnight and can show the previous day in the Americas.)
 */
export function parseLocalDate(value: string): Date {
  const [datePart, timePart] = value.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh, mm] = (timePart ?? '00:00').split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
}

/** Same as the server's MaxCustomDays. */
export const MAX_CUSTOM_DAYS = 731;

/** Text colour for a change: green when it is good news, red when bad. */
export function changeTone(changePercent: number | null, higherIsBetter: boolean): string {
  if (changePercent === null || changePercent === 0) return 'text-gray-400 dark:text-slate-500';
  const good = changePercent > 0 === higherIsBetter;
  return good ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400';
}
