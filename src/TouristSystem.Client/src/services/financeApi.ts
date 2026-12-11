import { api } from './api';
import type { ListingType } from '../types/partner';

// ============================================================
// Types — mirror the DTOs in TouristSystem.Application/Features/Partner/Finance and /Expenses.
// Money is always in TJS (somoni) with up to 2 decimals (diram).
// Dates without time ("yyyy-MM-dd") are calendar days in Dushanbe time (UTC+5).
// ============================================================

export type FinancePeriodKey =
  | 'today' | 'yesterday' | 'last7days' | 'thisWeek' | 'lastWeek'
  | 'thisMonth' | 'lastMonth' | 'thisYear' | 'lastYear' | 'custom';

export const FINANCE_PERIODS: FinancePeriodKey[] = [
  'today', 'yesterday', 'last7days', 'thisWeek', 'lastWeek',
  'thisMonth', 'lastMonth', 'thisYear', 'lastYear', 'custom',
];

export type FinanceGroupBy = 'hour' | 'day' | 'week' | 'month';
export type FinanceBreakdownBy = 'listing' | 'category' | 'status' | 'type';

/** What the period picker produces; `from` / `to` are used only for `custom`. */
export interface FinanceRange {
  period: FinancePeriodKey;
  from?: string;
  to?: string;
}

export interface FinancePeriodDto {
  key: string;
  from: string;
  to: string;
  days: number;
  timezone: string;
}

export interface FinanceMetric {
  value: number;
  previous: number;
  /** null when the previous value was 0 (no meaningful percentage). */
  changePercent: number | null;
}

export interface PartnerTypeKpis {
  occupancyRate: number | null;
  adr: number | null;
  revPar: number | null;
  roomNightsSold: number | null;
  availableRoomNights: number | null;
  seatLoadFactor: number | null;
  seatsSold: number | null;
  seatsOffered: number | null;
  covers: number | null;
  guideBookedDays: number | null;
  guideUtilization: number | null;
}

export interface FinanceSummary {
  period: FinancePeriodDto;
  previousPeriod: FinancePeriodDto;
  currency: string;
  grossRevenue: FinanceMetric;
  refunds: FinanceMetric;
  netRevenue: FinanceMetric;
  expenses: FinanceMetric;
  profit: FinanceMetric;
  profitMargin: number | null;
  previousProfitMargin: number | null;
  expectedRevenue: number;
  pendingValue: number;
  bookingsCount: FinanceMetric;
  completedCount: FinanceMetric;
  cancellationRate: number | null;
  averageBookingValue: number | null;
  noShowCount: number;
  listingTypes: ListingType[];
  typeSpecific: PartnerTypeKpis;
  generatedAtUtc: string;
}

export interface FinanceTimeseriesPoint {
  /** "yyyy-MM-dd", or "yyyy-MM-ddTHH:00" when grouped by hour (Dushanbe time). */
  bucket: string;
  revenue: number;
  expenses: number;
  profit: number;
  bookings: number;
}

export interface FinanceTimeseries {
  period: FinancePeriodDto;
  groupBy: FinanceGroupBy;
  currency: string;
  points: FinanceTimeseriesPoint[];
}

export interface FinanceBreakdownItem {
  key: string;
  label: string;
  listingType: ListingType | null;
  amount: number;
  count: number;
  sharePercent: number | null;
  /** Filled only for by=listing. */
  revenue: number | null;
  expenses: number | null;
  profit: number | null;
}

export interface FinanceBreakdown {
  period: FinancePeriodDto;
  by: FinanceBreakdownBy;
  currency: string;
  total: number;
  items: FinanceBreakdownItem[];
}

export const EXPENSE_CATEGORIES = [
  'Salaries', 'Rent', 'Utilities', 'Maintenance', 'Supplies', 'Food',
  'Fuel', 'Marketing', 'Taxes', 'AgencyFees', 'Other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface PartnerExpense {
  id: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  description: string | null;
  listingType: ListingType | null;
  listingId: string | null;
  listingName: string | null;
  isRecurring: boolean;
  hasReceipt: boolean;
  createdAt: string;
}

export interface PartnerExpenseList {
  items: PartnerExpense[];
  totalCount: number;
  pageNumber: number;
  pageSize: number;
  totalAmount: number;
  currency: string;
}

export interface PartnerExpenseInput {
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  description: string | null;
  listingId: string | null;
  isRecurring: boolean;
}

export interface PartnerExpenseFilters {
  from?: string;
  to?: string;
  category?: ExpenseCategory | '';
  listingId?: string;
  pageNumber?: number;
  pageSize?: number;
}

/** Receipt limits — same as the server (PartnerExpenseFeature.MaxReceiptBytes and the magic-byte check). */
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
export const RECEIPT_ACCEPT = 'image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf';
export const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

/** A downloaded file (CSV export or a receipt). */
export interface DownloadedFile {
  blob: Blob;
  fileName: string;
}

// ============================================================
// Helpers
// ============================================================

/** Sends only the parameters that have a value. */
function clean(params: object): Record<string, string | number> {
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  ) as Record<string, string | number>;
}

function rangeParams(range: FinanceRange) {
  return range.period === 'custom'
    ? { period: 'custom', from: range.from, to: range.to }
    : { period: range.period };
}

/** Reads the file name from Content-Disposition (prefers the RFC 5987 filename*=UTF-8'' form). */
function fileNameFrom(disposition: string | undefined, fallback: string): string {
  if (!disposition) return fallback;
  const star = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      /* fall through to the plain form */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(disposition);
  return plain ? plain[1].trim() : fallback;
}

/**
 * Blob requests return errors as Blobs too; turn the body back into JSON so that
 * getApiErrorMessage can read (and translate) the server's message.
 */
async function rethrowBlobError(err: unknown): Promise<never> {
  const e = err as { response?: { data?: unknown } };
  if (e?.response?.data instanceof Blob) {
    try {
      e.response.data = JSON.parse(await e.response.data.text());
    } catch {
      /* not JSON — keep the original error */
    }
  }
  throw err;
}

async function getFile(url: string, params: object | undefined, fallbackName: string): Promise<DownloadedFile> {
  try {
    const res = await api.get<Blob>(url, { params, responseType: 'blob' });
    const disposition = res.headers['content-disposition'] as string | undefined;
    return { blob: res.data, fileName: fileNameFrom(disposition, fallbackName) };
  } catch (err) {
    return rethrowBlobError(err);
  }
}

/** Saves a Blob through a temporary <a download> link. */
export function saveFile({ blob, fileName }: DownloadedFile): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before freeing the memory
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ============================================================
// API — the partner is always identified by the JWT; no owner id is ever sent from here.
// ============================================================

export const financeApi = {
  getSummary: (range: FinanceRange) =>
    api.get<FinanceSummary>('/partner/finance/summary', { params: clean(rangeParams(range)) }).then((r) => r.data),

  getTimeseries: (range: FinanceRange, groupBy?: FinanceGroupBy) =>
    api
      .get<FinanceTimeseries>('/partner/finance/timeseries', { params: clean({ ...rangeParams(range), groupBy }) })
      .then((r) => r.data),

  getBreakdown: (range: FinanceRange, by: FinanceBreakdownBy) =>
    api
      .get<FinanceBreakdown>('/partner/finance/breakdown', { params: clean({ ...rangeParams(range), by }) })
      .then((r) => r.data),

  /**
   * `fallbackName` is used when the browser hides Content-Disposition (cross-origin in development:
   * the server does not list it in Access-Control-Expose-Headers).
   */
  exportCsv: (range: FinanceRange, fallbackName = 'finance.csv') =>
    getFile('/partner/finance/export', clean(rangeParams(range)), fallbackName),
};

export const expensesApi = {
  list: (filters: PartnerExpenseFilters) =>
    api.get<PartnerExpenseList>('/partner/expenses', { params: clean(filters) }).then((r) => r.data),

  create: (input: PartnerExpenseInput) =>
    api.post<PartnerExpense>('/partner/expenses', input).then((r) => r.data),

  update: (id: string, input: PartnerExpenseInput) =>
    api.put<PartnerExpense>(`/partner/expenses/${id}`, input).then((r) => r.data),

  remove: (id: string) => api.delete(`/partner/expenses/${id}`),

  uploadReceipt: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    // Overrides the JSON default (which would make axios serialize the FormData as JSON);
    // in the browser axios then drops the header so the boundary is added automatically.
    return api
      .post<PartnerExpense>(`/partner/expenses/${id}/receipt`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
      .then((r) => r.data);
  },

  getReceipt: (id: string) => getFile(`/partner/expenses/${id}/receipt`, undefined, `receipt-${id}`),

  deleteReceipt: (id: string) => api.delete(`/partner/expenses/${id}/receipt`),
};
