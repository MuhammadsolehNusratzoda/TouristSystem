import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft, ChevronRight, Eye, Loader2, Paperclip, Pencil, Plus, Receipt, Repeat, Trash2, Upload, Wallet, X,
} from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import ErrorState from '../../components/common/ErrorState';
import ActionDialog from '../../components/partner/ActionDialog';
import ExpenseFormModal from '../../components/partner/finance/ExpenseFormModal';
import ReceiptViewer from '../../components/partner/finance/ReceiptViewer';
import { receiptProblem } from '../../components/partner/finance/expenseForm';
import { parseLocalDate } from '../../components/partner/finance/financeUtils';
import {
  EXPENSE_CATEGORIES, RECEIPT_ACCEPT, expensesApi,
  type ExpenseCategory, type PartnerExpense, type PartnerExpenseFilters, type PartnerExpenseList,
} from '../../services/financeApi';
import { apiErrorMessage, partnerApi } from '../../services/partnerApi';
import type { IPartnerListing } from '../../types/partner';

const PAGE_SIZE = 20;
const cardClass = 'bg-white dark:bg-[#0d1627] border border-gray-100 dark:border-slate-800/40 rounded-2xl shadow-sm';
const inputClass =
  'w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/40';
const filterLabel = 'block text-[10px] font-extrabold uppercase tracking-widest text-gray-400 mb-1';

type Confirm = { kind: 'expense' | 'receipt'; expense: PartnerExpense } | null;
type Notice = { tone: 'success' | 'warning'; text: string } | null;

/** Partner expenses: list with filters, create / edit / delete, receipts (upload, view, delete). */
export default function PartnerExpensesPage() {
  const { t, tp, tc, formatCurrency, formatDate } = useTranslation();
  const id = useId();

  const [filters, setFilters] = useState<PartnerExpenseFilters>({ pageNumber: 1, pageSize: PAGE_SIZE });
  const [result, setResult] = useState<PartnerExpenseList | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [listings, setListings] = useState<IPartnerListing[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PartnerExpense | null>(null);
  const [viewing, setViewing] = useState<PartnerExpense | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const uploadInput = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<PartnerExpense | null>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++request.current;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await expensesApi.list(filters);
      if (requestId !== request.current) return;
      // Deleting the last row of a page: go back one page
      if (data.items.length === 0 && (filters.pageNumber ?? 1) > 1) {
        setFilters((f) => ({ ...f, pageNumber: (f.pageNumber ?? 2) - 1 }));
        return;
      }
      setResult(data);
    } catch (err) {
      if (requestId === request.current) setLoadError(apiErrorMessage(err, t('errors.serverErrorSub')));
    } finally {
      if (requestId === request.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  // Listings for the filter and the form (a failure here only hides the listing choice)
  useEffect(() => {
    partnerApi.getListings().then(setListings).catch(() => setListings([]));
  }, []);

  // Success messages disappear by themselves; warnings stay until closed
  useEffect(() => {
    if (notice?.tone !== 'success') return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const setFilter = (patch: Partial<PartnerExpenseFilters>) => setFilters((f) => ({ ...f, ...patch, pageNumber: 1 }));
  const hasFilters = !!(filters.from || filters.to || filters.category || filters.listingId);
  const totalPages = result ? Math.max(1, Math.ceil(result.totalCount / result.pageSize)) : 1;

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (expense: PartnerExpense) => {
    setEditing(expense);
    setFormOpen(true);
  };

  const onSaved = (_expense: PartnerExpense, receiptError?: string) => {
    setFormOpen(false);
    setNotice(
      receiptError
        ? { tone: 'warning', text: t('expenses.form.receiptFailed', { error: receiptError }) }
        : { tone: 'success', text: t('expenses.saved') }
    );
    load();
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      if (confirm.kind === 'expense') {
        await expensesApi.remove(confirm.expense.id);
        setNotice({ tone: 'success', text: t('expenses.deleted') });
      } else {
        await expensesApi.deleteReceipt(confirm.expense.id);
        setNotice({ tone: 'success', text: t('expenses.receipt.deleted') });
      }
      setConfirm(null);
      load();
    } catch (err) {
      setConfirmError(apiErrorMessage(err, t('partner.actionFailed')));
    } finally {
      setConfirmBusy(false);
    }
  };

  const startUpload = (expense: PartnerExpense) => {
    uploadTarget.current = expense;
    uploadInput.current?.click();
  };

  const upload = async (file: File | undefined) => {
    const expense = uploadTarget.current;
    if (uploadInput.current) uploadInput.current.value = '';
    if (!file || !expense) return;
    const problem = receiptProblem(file);
    if (problem) {
      setNotice({ tone: 'warning', text: t(problem) });
      return;
    }
    setUploadingId(expense.id);
    try {
      await expensesApi.uploadReceipt(expense.id, file);
      setNotice({ tone: 'success', text: t('expenses.receipt.uploaded') });
      load();
    } catch (err) {
      setNotice({ tone: 'warning', text: apiErrorMessage(err, t('partner.actionFailed')) });
    } finally {
      setUploadingId(null);
    }
  };

  const listingLabel = (e: PartnerExpense) => (e.listingName ? tc(e.listingName) : t('expenses.general'));
  const date = (e: PartnerExpense) => formatDate(parseLocalDate(e.expenseDate), { day: 'numeric', month: 'short', year: 'numeric' });

  /** Receipt actions — shared by the table and the mobile cards. */
  const receiptActions = (e: PartnerExpense) =>
    uploadingId === e.id ? (
      <Loader2 className="h-4 w-4 animate-spin text-gray-400" aria-label={t('common.loading', 'Loading')} />
    ) : e.hasReceipt ? (
      <div className="flex items-center gap-1">
        <IconButton label={t('expenses.receipt.view')} onClick={() => setViewing(e)} icon={Eye} tone="text-blue-500" />
        <IconButton label={t('expenses.receipt.replace')} onClick={() => startUpload(e)} icon={Upload} />
        <IconButton
          label={t('expenses.receipt.delete')}
          onClick={() => { setConfirmError(null); setConfirm({ kind: 'receipt', expense: e }); }}
          icon={X}
          tone="text-red-500"
        />
      </div>
    ) : (
      <button onClick={() => startUpload(e)} className="inline-flex items-center gap-1 text-xs font-semibold text-gray-500 hover:text-blue-500">
        <Paperclip className="h-3.5 w-3.5" />
        {t('expenses.receipt.upload')}
      </button>
    );

  const rowActions = (e: PartnerExpense) => (
    <div className="flex items-center gap-1">
      <IconButton label={t('expenses.edit')} onClick={() => openEdit(e)} icon={Pencil} />
      <IconButton
        label={t('expenses.delete.confirm')}
        onClick={() => { setConfirmError(null); setConfirm({ kind: 'expense', expense: e }); }}
        icon={Trash2}
        tone="text-red-500"
      />
    </div>
  );

  const categoryBadge = (e: PartnerExpense) => (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400">
        {t(`expenses.categories.${e.category}`, e.category)}
      </span>
      {e.isRecurring && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-500/10 text-blue-600 dark:text-sky-400" title={t('expenses.recurringHint')}>
          <Repeat className="h-3 w-3" />
          {t('expenses.recurring')}
        </span>
      )}
    </span>
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900 dark:text-white">{t('expenses.title')}</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">{t('expenses.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/partner/finance"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800"
          >
            <Wallet className="h-4 w-4" />
            <span>{t('finance.title')}</span>
          </Link>
          <button onClick={openCreate} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold bg-blue-600 hover:bg-blue-500 text-white">
            <Plus className="h-4 w-4" />
            <span>{t('expenses.add')}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          role={notice.tone === 'success' ? 'status' : 'alert'}
          className={`flex items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm font-semibold border ${
            notice.tone === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-100 dark:border-emerald-900/40 text-emerald-700 dark:text-emerald-300'
              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-100 dark:border-amber-900/40 text-amber-700 dark:text-amber-300'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label={t('common.cancel')} className="shrink-0 opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className={`${cardClass} p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end`}>
        <div>
          <label htmlFor={`${id}-from`} className={filterLabel}>{t('finance.period.from')}</label>
          <input id={`${id}-from`} type="date" value={filters.from ?? ''} max={filters.to || undefined} onChange={(e) => setFilter({ from: e.target.value || undefined })} className={inputClass} />
        </div>
        <div>
          <label htmlFor={`${id}-to`} className={filterLabel}>{t('finance.period.to')}</label>
          <input id={`${id}-to`} type="date" value={filters.to ?? ''} min={filters.from || undefined} onChange={(e) => setFilter({ to: e.target.value || undefined })} className={inputClass} />
        </div>
        <div>
          <label htmlFor={`${id}-category`} className={filterLabel}>{t('expenses.col.category')}</label>
          <select id={`${id}-category`} value={filters.category ?? ''} onChange={(e) => setFilter({ category: e.target.value as ExpenseCategory | '' })} className={inputClass}>
            <option value="">{t('expenses.filters.allCategories')}</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{t(`expenses.categories.${c}`)}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-listing`} className={filterLabel}>{t('expenses.col.listing')}</label>
          <select id={`${id}-listing`} value={filters.listingId ?? ''} onChange={(e) => setFilter({ listingId: e.target.value || undefined })} className={inputClass}>
            <option value="">{t('expenses.filters.allListings')}</option>
            {listings.map((l) => (
              <option key={l.id} value={l.id}>{tc(l.name)}</option>
            ))}
          </select>
        </div>
        <button
          onClick={() => setFilters({ pageNumber: 1, pageSize: PAGE_SIZE })}
          disabled={!hasFilters}
          className="px-4 py-2 rounded-xl text-sm font-semibold border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 disabled:opacity-40"
        >
          {t('expenses.filters.reset')}
        </button>
      </div>

      {/* Total for the current filters */}
      {result && (
        <div className={`${cardClass} p-4 flex flex-wrap items-center justify-between gap-3`}>
          <span className="flex flex-wrap items-center gap-2 text-sm text-gray-500 dark:text-slate-400">
            {t('expenses.total')}
            <span className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-slate-800 text-xs font-bold text-gray-600 dark:text-slate-300">
              {tp('expenses.count', result.totalCount)}
            </span>
          </span>
          <span className="text-xl font-extrabold text-gray-900 dark:text-white">{formatCurrency(result.totalAmount)}</span>
        </div>
      )}

      {loadError && !loading ? (
        <ErrorState message={loadError} onRetry={load} />
      ) : loading && !result ? (
        <div className={`${cardClass} h-64 animate-pulse`} />
      ) : result && result.items.length === 0 ? (
        <div className={`${cardClass} py-16 px-6 text-center`}>
          <Receipt className="h-10 w-10 mx-auto text-gray-300 dark:text-slate-600" />
          <p className="mt-3 text-sm text-gray-500 dark:text-slate-400">{hasFilters ? t('expenses.emptyFiltered') : t('expenses.empty')}</p>
          {!hasFilters && (
            <button onClick={openCreate} className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold bg-blue-600 hover:bg-blue-500 text-white">
              <Plus className="h-4 w-4" />
              {t('expenses.add')}
            </button>
          )}
        </div>
      ) : (
        result && (
          <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'} aria-busy={loading}>
            {/* Desktop: table */}
            <div className={`${cardClass} hidden md:block overflow-x-auto`}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[11px] font-extrabold uppercase tracking-wider text-gray-400 border-b border-gray-100 dark:border-slate-800">
                    <th scope="col" className="px-4 py-3 text-start">{t('expenses.col.date')}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t('expenses.col.category')}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t('expenses.col.description')}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t('expenses.col.listing')}</th>
                    <th scope="col" className="px-4 py-3 text-end">{t('expenses.col.amount')}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t('expenses.col.receipt')}</th>
                    <th scope="col" className="px-4 py-3 text-end"><span className="sr-only">{t('expenses.col.actions')}</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                  {result.items.map((e) => (
                    <tr key={e.id} className="hover:bg-gray-50/60 dark:hover:bg-slate-900/40">
                      <td className="px-4 py-3 whitespace-nowrap text-gray-700 dark:text-slate-200">{date(e)}</td>
                      <td className="px-4 py-3">{categoryBadge(e)}</td>
                      <td className="px-4 py-3 max-w-xs text-gray-600 dark:text-slate-300">
                        <span className="line-clamp-2 break-words" title={e.description ?? undefined}>{e.description || '—'}</span>
                      </td>
                      <td className="px-4 py-3 text-gray-600 dark:text-slate-300">{listingLabel(e)}</td>
                      <td className="px-4 py-3 text-end font-bold whitespace-nowrap text-gray-900 dark:text-white">{formatCurrency(e.amount)}</td>
                      <td className="px-4 py-3">{receiptActions(e)}</td>
                      <td className="px-4 py-3"><div className="flex justify-end">{rowActions(e)}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phone: cards */}
            <ul className="md:hidden space-y-3">
              {result.items.map((e) => (
                <li key={e.id} className={`${cardClass} p-4`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      {categoryBadge(e)}
                      <p className="mt-1.5 text-xs text-gray-500 dark:text-slate-400">{date(e)} · {listingLabel(e)}</p>
                    </div>
                    <span className="text-base font-extrabold text-gray-900 dark:text-white whitespace-nowrap">{formatCurrency(e.amount)}</span>
                  </div>
                  {e.description && <p className="mt-2 text-sm text-gray-600 dark:text-slate-300 break-words">{e.description}</p>}
                  <div className="mt-3 pt-3 border-t border-gray-100 dark:border-slate-800 flex items-center justify-between gap-3">
                    {receiptActions(e)}
                    {rowActions(e)}
                  </div>
                </li>
              ))}
            </ul>

            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between text-sm text-gray-500">
                <span>{t('partner.pageOf')} {result.pageNumber} / {totalPages}</span>
                <div className="flex gap-2">
                  <button
                    disabled={result.pageNumber <= 1}
                    onClick={() => setFilters((f) => ({ ...f, pageNumber: (f.pageNumber ?? 1) - 1 }))}
                    className="p-2 rounded-lg border border-gray-200 dark:border-slate-700 disabled:opacity-40"
                    aria-label={t('providerReg.previous', 'Previous')}
                  >
                    <ChevronLeft className="rtl:-scale-x-100 h-4 w-4" />
                  </button>
                  <button
                    disabled={result.pageNumber >= totalPages}
                    onClick={() => setFilters((f) => ({ ...f, pageNumber: (f.pageNumber ?? 1) + 1 }))}
                    className="p-2 rounded-lg border border-gray-200 dark:border-slate-700 disabled:opacity-40"
                    aria-label={t('providerReg.next', 'Next')}
                  >
                    <ChevronRight className="rtl:-scale-x-100 h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      )}

      {/* One hidden file input shared by every "upload receipt" button */}
      <input ref={uploadInput} type="file" accept={RECEIPT_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => upload(e.target.files?.[0])} />

      <ExpenseFormModal open={formOpen} expense={editing} listings={listings} onClose={() => setFormOpen(false)} onSaved={onSaved} />
      <ReceiptViewer expense={viewing} onClose={() => setViewing(null)} />
      <ActionDialog
        open={confirm !== null}
        title={confirm?.kind === 'receipt' ? t('expenses.receipt.deleteTitle') : t('expenses.delete.title')}
        message={
          confirm
            ? `${t(`expenses.categories.${confirm.expense.category}`)} · ${formatCurrency(confirm.expense.amount)} · ${date(confirm.expense)}` +
              (confirm.kind === 'expense' ? `. ${t('expenses.delete.note')}` : '')
            : ''
        }
        confirmLabel={confirm?.kind === 'receipt' ? t('expenses.receipt.delete') : t('expenses.delete.confirm')}
        danger
        busy={confirmBusy}
        error={confirmError}
        onConfirm={runConfirm}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}

function IconButton({
  label, onClick, icon: Icon, tone = 'text-gray-500',
}: { label: string; onClick: () => void; icon: typeof Eye; tone?: string }) {
  return (
    <button onClick={onClick} title={label} aria-label={label} className={`p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 ${tone}`}>
      <Icon className="h-4 w-4" />
    </button>
  );
}
