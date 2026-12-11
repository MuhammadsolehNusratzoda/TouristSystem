import { z } from 'zod';
import { EXPENSE_CATEGORIES, RECEIPT_MAX_BYTES, RECEIPT_TYPES } from '../../../services/financeApi';
import { dushanbeToday } from './financeUtils';

/** Same limit as the server (PartnerExpenseFeature.MaxAmount — numeric(12,2)). */
const MAX_AMOUNT = 9_999_999_999.99;

/**
 * Accepts what people actually type: "1 500,50", "1500.5", Arabic-Indic digits "١٥٠٠٫٥".
 * Returns a plain "1500.50"-style string (or the trimmed input when it is not a number).
 */
export function normalizeAmount(raw: string): string {
  return raw
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)) // Arabic-Indic digits
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)) // Persian digits
    .replace(/[\s  '٬]/g, '') // thousands separators
    .replace(/[٫,]/g, '.'); // decimal separators
}

const tenYearsAgo = () => {
  const today = dushanbeToday();
  return `${Number(today.slice(0, 4)) - 10}${today.slice(4)}`;
};

/**
 * Client-side checks mirror the server's rules, so the user sees the problem next to the field
 * before sending. The server still validates everything — this is only for a better experience.
 * Messages are translation keys.
 */
export const expenseSchema = z.object({
  category: z
    .string()
    .refine((v) => (EXPENSE_CATEGORIES as readonly string[]).includes(v), 'expenses.validation.categoryRequired'),
  amount: z
    .string()
    .min(1, 'expenses.validation.amountRequired')
    .superRefine((raw, ctx) => {
      const value = normalizeAmount(raw);
      if (!/^\d+(\.\d+)?$/.test(value)) {
        ctx.addIssue({ code: 'custom', message: 'expenses.validation.amountInvalid' });
        return;
      }
      const amount = Number(value);
      if (amount <= 0) ctx.addIssue({ code: 'custom', message: 'expenses.validation.amountPositive' });
      else if ((value.split('.')[1] ?? '').length > 2)
        ctx.addIssue({ code: 'custom', message: 'expenses.validation.amountDecimals' });
      else if (amount > MAX_AMOUNT) ctx.addIssue({ code: 'custom', message: 'expenses.validation.amountTooLarge' });
    }),
  expenseDate: z
    .string()
    .min(1, 'expenses.validation.dateRequired')
    .refine((v) => v <= dushanbeToday(), 'expenses.validation.dateFuture')
    .refine((v) => v >= tenYearsAgo(), 'expenses.validation.dateTooOld'),
  description: z.string().max(500, 'expenses.validation.descriptionLong'),
  listingId: z.string(),
  isRecurring: z.boolean(),
});

export type ExpenseFormValues = z.infer<typeof expenseSchema>;

/** Checks a receipt before uploading; returns a translation key or null. */
export function receiptProblem(file: File): string | null {
  const extensionOk = /\.(jpe?g|png|pdf)$/i.test(file.name);
  if (!RECEIPT_TYPES.includes(file.type) && !extensionOk) return 'expenses.validation.fileType';
  if (file.size > RECEIPT_MAX_BYTES) return 'expenses.validation.fileSize';
  return null;
}
