import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Loader2, X } from 'lucide-react';
import { useTranslation } from '../../../hooks/useTranslation';
import { expensesApi, saveFile, type DownloadedFile, type PartnerExpense } from '../../../services/financeApi';
import { apiErrorMessage } from '../../../services/partnerApi';
import { parseLocalDate } from './financeUtils';

interface ReceiptViewerProps {
  expense: PartnerExpense | null;
  onClose: () => void;
}

/**
 * Shows a receipt inside the page. The file is protected (JWT), so it cannot be a plain <img src>:
 * it is downloaded with the token, turned into a temporary blob: URL and freed again on close.
 */
export default function ReceiptViewer({ expense, onClose }: ReceiptViewerProps) {
  const { t, formatDate } = useTranslation();
  const id = useId();
  const [file, setFile] = useState<DownloadedFile | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!expense) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    setFile(null);
    setUrl(null);
    setError(null);

    expensesApi
      .getReceipt(expense.id)
      .then((downloaded) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(downloaded.blob);
        setFile(downloaded);
        setUrl(objectUrl);
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err, t('expenses.receipt.loadFailed')));
      });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);

    return () => {
      cancelled = true;
      document.removeEventListener('keydown', onKey);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expense?.id]);

  if (!expense) return null;

  const isPdf = file?.blob.type === 'application/pdf' || /\.pdf$/i.test(file?.fileName ?? '');
  const title = t('expenses.receipt.title', { date: formatDate(parseLocalDate(expense.expenseDate)) });

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-white dark:bg-[#0d1627] border border-gray-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-start"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-gray-100 dark:border-slate-800">
          <h2 id={`${id}-title`} className="font-extrabold text-gray-900 dark:text-white truncate">{title}</h2>
          <div className="flex items-center gap-2 shrink-0">
            {file && (
              <button
                onClick={() => saveFile(file)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800"
              >
                <Download className="h-4 w-4" />
                {t('expenses.receipt.download')}
              </button>
            )}
            <button onClick={onClose} autoFocus className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-slate-200" aria-label={t('common.cancel')}>
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-[16rem] overflow-auto bg-gray-50 dark:bg-slate-950 flex items-center justify-center">
          {error ? (
            <p role="alert" className="p-6 text-sm font-semibold text-red-500">{error}</p>
          ) : !url ? (
            <Loader2 className="h-7 w-7 animate-spin text-gray-400" />
          ) : isPdf ? (
            <object data={url} type="application/pdf" className="w-full h-[75vh]" aria-label={title}>
              <p className="p-6 text-sm text-gray-500">{t('expenses.receipt.pdfFallback')}</p>
            </object>
          ) : (
            <img src={url} alt={title} className="max-w-full max-h-[75vh] object-contain" />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
