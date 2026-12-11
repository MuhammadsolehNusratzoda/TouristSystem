import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { FileText, Loader2, Paperclip, X } from 'lucide-react';
import { useTranslation } from '../../../hooks/useTranslation';
import {
  EXPENSE_CATEGORIES, RECEIPT_ACCEPT, expensesApi,
  type ExpenseCategory, type PartnerExpense, type PartnerExpenseInput,
} from '../../../services/financeApi';
import type { IPartnerListing } from '../../../types/partner';
import { apiErrorMessage } from '../../../services/partnerApi';
import { dushanbeToday } from './financeUtils';
import { expenseSchema, normalizeAmount, receiptProblem, type ExpenseFormValues } from './expenseForm';

interface ExpenseFormModalProps {
  open: boolean;
  /** null = create a new expense. */
  expense: PartnerExpense | null;
  listings: IPartnerListing[];
  onClose: () => void;
  /** `receiptError` is set when the expense was saved but its receipt upload failed. */
  onSaved: (expense: PartnerExpense, receiptError?: string) => void;
}

const fieldClass =
  'w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900 px-3 py-2.5 text-sm text-gray-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/40 aria-[invalid=true]:border-red-400';
const labelClass = 'block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5';

function emptyValues(): ExpenseFormValues {
  return { category: '', amount: '', expenseDate: dushanbeToday(), description: '', listingId: '', isRecurring: false };
}

/** Create / edit an expense, with an optional receipt (uploaded right after the expense is saved). */
export default function ExpenseFormModal({ open, expense, listings, onClose, onSaved }: ExpenseFormModalProps) {
  const { t, tc, formatNumber } = useTranslation();
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register, handleSubmit, reset, watch, setFocus,
    formState: { errors, isSubmitting },
  } = useForm<ExpenseFormValues>({ resolver: zodResolver(expenseSchema), defaultValues: emptyValues() });

  // Fill the form each time it opens
  useEffect(() => {
    if (!open) return;
    reset(
      expense
        ? {
            category: expense.category,
            amount: String(expense.amount),
            expenseDate: expense.expenseDate,
            description: expense.description ?? '',
            listingId: expense.listingId ?? '',
            isRecurring: expense.isRecurring,
          }
        : emptyValues()
    );
    setFile(null);
    setFileError(null);
    setServerError(null);
    // Wait for the inputs to be mounted
    setTimeout(() => setFocus('category'), 0);
  }, [open, expense, reset, setFocus]);

  // Escape closes (but not in the middle of saving)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, isSubmitting, onClose]);

  if (!open) return null;

  const description = watch('description') ?? '';

  const pickFile = (picked: File | undefined) => {
    if (!picked) return;
    const problem = receiptProblem(picked);
    setFileError(problem ? t(problem) : null);
    setFile(problem ? null : picked);
    if (fileInput.current) fileInput.current.value = '';
  };

  const submit = async (values: ExpenseFormValues) => {
    setServerError(null);
    const input: PartnerExpenseInput = {
      category: values.category as ExpenseCategory,
      amount: Number(normalizeAmount(values.amount)),
      expenseDate: values.expenseDate,
      description: values.description.trim() || null,
      listingId: values.listingId || null,
      isRecurring: values.isRecurring,
    };

    let saved: PartnerExpense;
    try {
      saved = expense ? await expensesApi.update(expense.id, input) : await expensesApi.create(input);
    } catch (err) {
      setServerError(apiErrorMessage(err, t('partner.saveFailed')));
      return;
    }

    if (file) {
      try {
        saved = await expensesApi.uploadReceipt(saved.id, file);
      } catch (err) {
        onSaved(saved, apiErrorMessage(err, t('partner.actionFailed')));
        return;
      }
    }
    onSaved(saved);
  };

  const err = (key: keyof ExpenseFormValues) => {
    const message = errors[key]?.message;
    return message ? (
      <p id={`${id}-${key}-error`} className="mt-1 text-xs font-semibold text-red-500">
        {t(message)}
      </p>
    ) : null;
  };
  const describedBy = (key: keyof ExpenseFormValues, hint = false) =>
    [errors[key] ? `${id}-${key}-error` : '', hint ? `${id}-${key}-hint` : ''].filter(Boolean).join(' ') || undefined;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-[#0d1627] border border-gray-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-2xl text-start"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-6 py-4 bg-white dark:bg-[#0d1627] border-b border-gray-100 dark:border-slate-800">
          <h2 id={`${id}-title`} className="text-lg font-extrabold text-gray-900 dark:text-white">
            {expense ? t('expenses.edit') : t('expenses.add')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 disabled:opacity-40"
            aria-label={t('common.cancel')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit(submit)} noValidate className="px-6 py-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${id}-category`} className={labelClass}>{t('expenses.col.category')} *</label>
              <select
                id={`${id}-category`}
                {...register('category')}
                aria-invalid={!!errors.category}
                aria-describedby={describedBy('category')}
                className={fieldClass}
              >
                <option value="">—</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{t(`expenses.categories.${c}`)}</option>
                ))}
              </select>
              {err('category')}
            </div>

            <div>
              <label htmlFor={`${id}-amount`} className={labelClass}>{t('expenses.col.amount')} *</label>
              <div className="relative">
                <input
                  id={`${id}-amount`}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  {...register('amount')}
                  aria-invalid={!!errors.amount}
                  aria-describedby={describedBy('amount', true)}
                  className={`${fieldClass} pe-20`}
                />
                <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">{t('finance.currencyShort')}</span>
              </div>
              <p id={`${id}-amount-hint`} className="mt-1 text-[11px] text-gray-400">{t('expenses.form.amountHint')}</p>
              {err('amount')}
            </div>

            <div>
              <label htmlFor={`${id}-date`} className={labelClass}>{t('expenses.col.date')} *</label>
              <input
                id={`${id}-date`}
                type="date"
                max={dushanbeToday()}
                {...register('expenseDate')}
                aria-invalid={!!errors.expenseDate}
                aria-describedby={describedBy('expenseDate')}
                className={fieldClass}
              />
              {err('expenseDate')}
            </div>

            <div>
              <label htmlFor={`${id}-listing`} className={labelClass}>{t('expenses.col.listing')}</label>
              <select id={`${id}-listing`} {...register('listingId')} className={fieldClass}>
                <option value="">{t('expenses.form.listingNone')}</option>
                {listings.map((l) => (
                  <option key={l.id} value={l.id}>
                    {tc(l.name)} · {t(`bookings.types.${l.type}`, l.type)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <label htmlFor={`${id}-description`} className={labelClass}>{t('expenses.col.description')}</label>
              <span className={`text-[11px] ${description.length > 500 ? 'text-red-500 font-bold' : 'text-gray-400'}`}>
                {formatNumber(description.length)} / {formatNumber(500)}
              </span>
            </div>
            <textarea
              id={`${id}-description`}
              rows={3}
              placeholder={t('expenses.form.descriptionPlaceholder')}
              {...register('description')}
              aria-invalid={!!errors.description}
              aria-describedby={describedBy('description')}
              className={fieldClass}
            />
            {err('description')}
          </div>

          <label className="flex items-start gap-3 p-3 rounded-xl border border-gray-200 dark:border-slate-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-slate-900/60">
            <input type="checkbox" {...register('isRecurring')} className="mt-0.5 h-4 w-4 accent-blue-600" aria-describedby={`${id}-recurring-hint`} />
            <span>
              <span className="block text-sm font-semibold text-gray-800 dark:text-slate-100">{t('expenses.recurringLabel')}</span>
              <span id={`${id}-recurring-hint`} className="block text-xs text-gray-500 dark:text-slate-400 mt-0.5">{t('expenses.recurringHint')}</span>
            </span>
          </label>

          {/* Receipt: for an existing expense with a receipt, a new file replaces it */}
          <div>
            <span className={labelClass}>{t('expenses.form.receipt')}</span>
            <input
              ref={fileInput}
              id={`${id}-file`}
              type="file"
              accept={RECEIPT_ACCEPT}
              className="sr-only"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
            {file ? (
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/40">
                <span className="inline-flex items-center gap-2 min-w-0 text-sm text-gray-700 dark:text-slate-200">
                  <FileText className="h-4 w-4 shrink-0 text-blue-500" />
                  <bdi className="truncate">{file.name}</bdi>
                </span>
                <button type="button" onClick={() => setFile(null)} className="text-xs font-bold text-red-500 hover:underline shrink-0">
                  {t('expenses.form.removeFile')}
                </button>
              </div>
            ) : (
              <label
                htmlFor={`${id}-file`}
                className="flex items-center justify-center gap-2 p-3 rounded-xl border border-dashed border-gray-300 dark:border-slate-700 text-sm font-semibold text-gray-600 dark:text-slate-300 cursor-pointer hover:border-blue-400 hover:text-blue-500"
              >
                <Paperclip className="h-4 w-4" />
                {expense?.hasReceipt ? t('expenses.receipt.replace') : t('expenses.form.chooseFile')}
              </label>
            )}
            <p className="mt-1 text-[11px] text-gray-400">{t('expenses.form.receiptHint')}</p>
            {fileError && <p role="alert" className="mt-1 text-xs font-semibold text-red-500">{fileError}</p>}
          </div>

          {serverError && (
            <p role="alert" className="text-sm font-semibold text-red-500 bg-red-50 dark:bg-red-950/30 border border-red-100 dark:border-red-900/40 rounded-xl px-3 py-2">
              {serverError}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {t('expenses.save')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
