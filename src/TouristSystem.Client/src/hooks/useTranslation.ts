import { useCallback, useMemo } from 'react';
import { useAuthStore } from '../app/store';
import { getLanguageMeta, isLanguage, DEFAULT_LANGUAGE, type Language } from '../app/locale/types';
import {
  translate,
  translatePlural,
  translateContent,
  formatDate as formatDateFor,
  formatCurrency as formatCurrencyFor,
  formatNumber as formatNumberFor,
  formatRelativeTime as formatRelativeTimeFor,
  localizeField,
  type TranslationParams,
  type LocalizedText,
} from '../app/locale/i18n';

export type { Language } from '../app/locale/types';
export type { TranslationParams, LocalizedText } from '../app/locale/i18n';

/**
 * The one translation hook of the app.
 *
 *   t('partner.status.Pending')                       → "Pending" / "Ожидает" / "Интизорӣ" / "قيد الانتظار"
 *   t('partner.welcomeName', { name: user.fullName }) → "Welcome, Ali"
 *   tp('partner.nightCount', 3)                       → "3 nights" (correct plural form for every language)
 *   getLocalized(hotel, 'name')                       → translated database text, or the original
 */
export function useTranslation() {
  const storedLang = useAuthStore((state) => state.lang);
  const setLang = useAuthStore((state) => state.setLang);
  // Guard against an unknown value saved by an older version of the app
  const lang: Language = isLanguage(storedLang) ? storedLang : DEFAULT_LANGUAGE;
  const meta = getLanguageMeta(lang);

  const t = useCallback(
    (key: string, defaultOrParams?: string | TranslationParams, params?: TranslationParams) =>
      translate(lang, key, defaultOrParams, params),
    [lang]
  );

  const tp = useCallback(
    (key: string, count: number, params?: TranslationParams) => translatePlural(lang, key, count, params),
    [lang]
  );

  /** Translation of a database / API text; falls back to the original text. */
  const tc = useCallback((text: string | null | undefined) => (text ? translateContent(text, lang) ?? text : ''), [lang]);

  const formatDate = useCallback(
    (date: string | Date | null | undefined, options?: Intl.DateTimeFormatOptions) => formatDateFor(date, lang, options),
    [lang]
  );

  const formatCurrency = useCallback(
    (amount: number | null | undefined) => (amount === null || amount === undefined ? '' : formatCurrencyFor(amount, lang)),
    [lang]
  );

  const formatNumber = useCallback(
    (num: number | null | undefined, options?: Intl.NumberFormatOptions) =>
      num === null || num === undefined ? '' : formatNumberFor(num, lang, options),
    [lang]
  );

  const formatRelativeTime = useCallback(
    (value: number | string | Date) => formatRelativeTimeFor(value, lang),
    [lang]
  );

  const getLocalizedInfo = useCallback((obj: unknown, field: string): LocalizedText => localizeField(obj, field, lang), [lang]);

  const getLocalized = useCallback((obj: unknown, field: string): string => localizeField(obj, field, lang).text, [lang]);

  return useMemo(
    () => ({
      t,
      tp,
      tc,
      lang,
      setLang,
      dir: meta.dir,
      isRtl: meta.dir === 'rtl',
      languageMeta: meta,
      formatDate,
      formatCurrency,
      formatNumber,
      formatRelativeTime,
      getLocalized,
      getLocalizedInfo,
    }),
    [t, tp, tc, lang, setLang, meta, formatDate, formatCurrency, formatNumber, formatRelativeTime, getLocalized, getLocalizedInfo]
  );
}
