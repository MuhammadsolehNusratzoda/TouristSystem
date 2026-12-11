import { useTranslation } from '../../hooks/useTranslation';

interface LocalizedTextProps {
  /** API object that holds the text (hotel, place, guide ...). */
  value: unknown;
  /** Field name, e.g. "description" or "bio". */
  field: string;
}

/**
 * Shows a database text in the user's language.
 * When no translation exists, the original (English) text is shown — marked with an
 * "Original text" badge and lang="en" / dir="ltr", so it is never passed off as a translation
 * and reads correctly inside an Arabic (RTL) page.
 */
export default function LocalizedText({ value, field }: LocalizedTextProps) {
  const { t, getLocalizedInfo } = useTranslation();
  const { text, isOriginal } = getLocalizedInfo(value, field);
  if (!text) return null;
  if (!isOriginal) return <>{text}</>;

  return (
    <>
      <span
        className="me-1.5 inline-block rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-px align-middle text-[9px] font-bold uppercase text-amber-500 not-italic"
        title={t('original.tooltip')}
      >
        {t('original.badge')}
      </span>
      <span lang="en" dir="ltr">{text}</span>
    </>
  );
}
