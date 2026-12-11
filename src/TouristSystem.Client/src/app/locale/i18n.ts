import { translations, contentTranslations } from './translations';
import { getLanguageMeta, type Language } from './types';

/** Values that can be inserted into a text with {{name}} placeholders. */
export type TranslationParams = Record<string, string | number | null | undefined>;

// ISO 4217 code of the currency prices are stored in (the backend stores TJS since Phase 2)
export const CURRENCY: string = (import.meta.env.VITE_CURRENCY as string | undefined)?.trim().toUpperCase() || 'TJS';

function lookup(dictionary: unknown, key: string): string | undefined {
  let node: unknown = dictionary;
  for (const part of key.split('.')) {
    if (node && typeof node === 'object' && part in (node as Record<string, unknown>)) {
      node = (node as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof node === 'string' ? node : undefined;
}

/** Replaces {{name}} placeholders. Numbers are formatted for the language. */
export function interpolate(text: string, params: TranslationParams | undefined, lang: Language): string {
  if (!params) return text;
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) => {
    const value = params[name];
    if (value === null || value === undefined) return match;
    return typeof value === 'number' ? formatNumber(value, lang) : String(value);
  });
}

/** Translation of a database text (city, hotel, dish name ...), or undefined if there is none. */
export function translateContent(text: string, lang: Language): string | undefined {
  if (!text) return undefined;
  if (lang === 'en') return text;
  return contentTranslations[lang]?.[text] ?? contentTranslations[lang]?.[text.trim()];
}

/**
 * Translates a UI key ("partner.status.Pending"). If the key is not a UI key, it is treated as
 * database content / a known server message and looked up in content.ts.
 * Order: current language → English → content → defaultValue → key.
 */
export function translate(
  lang: Language,
  key: string,
  defaultOrParams?: string | TranslationParams,
  maybeParams?: TranslationParams
): string {
  if (!key) return '';
  const defaultValue = typeof defaultOrParams === 'string' ? defaultOrParams : undefined;
  const params = typeof defaultOrParams === 'object' ? defaultOrParams : maybeParams;

  const text =
    lookup(translations[lang], key) ??
    lookup(translations.en, key) ??
    translateContent(key, lang) ??
    defaultValue ??
    key;

  return interpolate(text, params, lang);
}

/**
 * Plural-aware translation. Looks for `${key}_${category}` where category comes from
 * Intl.PluralRules (Arabic has six: zero, one, two, few, many, other), then `${key}_other`.
 * {{count}} is available in the text.
 */
export function translatePlural(lang: Language, key: string, count: number, params?: TranslationParams): string {
  const meta = getLanguageMeta(lang);
  const category = new Intl.PluralRules(meta.htmlLang).select(count);
  const all = { count, ...params };
  const text =
    lookup(translations[lang], `${key}_${category}`) ??
    lookup(translations[lang], `${key}_other`) ??
    lookup(translations.en, `${key}_${new Intl.PluralRules('en').select(count)}`) ??
    lookup(translations.en, `${key}_other`) ??
    key;
  return interpolate(text, all, lang);
}

// ---------------------------------------------------------------------------
// Numbers, money, dates
// ---------------------------------------------------------------------------

export function formatNumber(value: number, lang: Language, options?: Intl.NumberFormatOptions): string {
  try {
    return new Intl.NumberFormat(getLanguageMeta(lang).numberLocale, options).format(value);
  } catch {
    return String(value);
  }
}

// Short currency names per language for the somoni (Intl has no good local symbol for TJS)
const TJS_SYMBOL: Record<Language, string> = { tj: 'сом.', ru: 'сом.', en: 'TJS', ar: 'سوموني' };

export function formatCurrency(amount: number, lang: Language, currency: string = CURRENCY): string {
  const digits = { minimumFractionDigits: 0, maximumFractionDigits: 2 };
  if (currency === 'TJS') {
    const number = formatNumber(amount, lang, digits);
    return lang === 'en' ? `${TJS_SYMBOL.en} ${number}` : `${number} ${TJS_SYMBOL[lang]}`;
  }
  try {
    return new Intl.NumberFormat(getLanguageMeta(lang).numberLocale, { style: 'currency', currency, ...digits }).format(amount);
  } catch {
    return `${formatNumber(amount, lang, digits)} ${currency}`;
  }
}

// Browsers ship no Tajik date data, so Tajik month and weekday names are provided here
const TJ_MONTHS = ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
const TJ_MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const TJ_WEEKDAYS = ['якшанбе', 'душанбе', 'сешанбе', 'чоршанбе', 'панҷшанбе', 'ҷумъа', 'шанбе'];
const TJ_WEEKDAYS_SHORT = ['яш', 'дш', 'сш', 'чш', 'пш', 'ҷм', 'шб'];

const DEFAULT_DATE_OPTIONS: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' };

export function formatDate(
  value: string | number | Date | null | undefined,
  lang: Language,
  options: Intl.DateTimeFormatOptions = DEFAULT_DATE_OPTIONS
): string {
  if (value === null || value === undefined || value === '') return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  try {
    const formatter = new Intl.DateTimeFormat(getLanguageMeta(lang).dateLocale, options);
    if (lang !== 'tj') return formatter.format(date);

    // Tajik: take the Russian layout (day month year, 24h) and swap in Tajik names
    return formatter
      .formatToParts(date)
      .map((part) => {
        if (part.type === 'month' && options.month === 'long') return TJ_MONTHS[date.getMonth()];
        if (part.type === 'month' && options.month === 'short') return TJ_MONTHS_SHORT[date.getMonth()];
        if (part.type === 'weekday') return options.weekday === 'long' ? TJ_WEEKDAYS[date.getDay()] : TJ_WEEKDAYS_SHORT[date.getDay()];
        if (part.type === 'literal') return part.value.replace(/\s?г\.?/g, '').replace(/\.$/, '');
        return part.value;
      })
      .join('')
      .trim();
  } catch {
    return date.toLocaleDateString();
  }
}

const TJ_RELATIVE: Record<'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year', string> = {
  second: 'сония', minute: 'дақиқа', hour: 'соат', day: 'рӯз', week: 'ҳафта', month: 'моҳ', year: 'сол',
};

/** "5 minutes ago", "через 2 дня", "3 соат пеш", "منذ ساعتين" (browsers have no Tajik data, so Tajik is built here). */
export function formatRelativeTime(value: number | string | Date, lang: Language, now: number = Date.now()): string {
  const time = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : new Date(value).getTime();
  if (Number.isNaN(time)) return '';
  const seconds = Math.round((time - now) / 1000);
  const abs = Math.abs(seconds);
  const [amount, unit]: [number, keyof typeof TJ_RELATIVE] =
    abs < 45 ? [0, 'second'] :
    abs < 3600 ? [Math.round(seconds / 60), 'minute'] :
    abs < 86400 ? [Math.round(seconds / 3600), 'hour'] :
    abs < 604800 ? [Math.round(seconds / 86400), 'day'] :
    abs < 2629800 ? [Math.round(seconds / 604800), 'week'] :
    abs < 31557600 ? [Math.round(seconds / 2629800), 'month'] :
    [Math.round(seconds / 31557600), 'year'];

  if (lang === 'tj') {
    if (amount === 0) return 'ҳозир';
    const n = formatNumber(Math.abs(amount), lang);
    return amount < 0 ? `${n} ${TJ_RELATIVE[unit]} пеш` : `баъди ${n} ${TJ_RELATIVE[unit]}`;
  }
  try {
    return new Intl.RelativeTimeFormat(getLanguageMeta(lang).dateLocale, { numeric: 'auto' }).format(amount, unit);
  } catch {
    return new Date(time).toLocaleString();
  }
}

// ---------------------------------------------------------------------------
// Localized fields of API objects
// ---------------------------------------------------------------------------

const FIELD_SUFFIX: Record<Language, string> = { en: 'En', ru: 'Ru', tj: 'Tj', ar: 'Ar' };

export interface LocalizedText {
  text: string;
  /** True when no translation exists and the original (English) text is shown. */
  isOriginal: boolean;
}

/**
 * Reads a translatable field of an API object (e.g. hotel.name or hotel.description).
 * 1. A per-language field from the API (nameRu, descriptionTj ...) if the backend sends one.
 * 2. A translation of the original text from content.ts.
 * 3. The original text, marked as isOriginal so the UI can say it is not translated.
 */
export function localizeField(obj: unknown, field: string, lang: Language): LocalizedText {
  if (!obj || typeof obj !== 'object') return { text: '', isOriginal: false };
  const record = obj as Record<string, unknown>;

  const perLanguage = record[`${field}${FIELD_SUFFIX[lang]}`];
  if (perLanguage !== undefined && perLanguage !== null && String(perLanguage).trim() !== '') {
    return { text: String(perLanguage), isOriginal: false };
  }

  const original = record[field] === undefined || record[field] === null ? '' : String(record[field]);
  if (!original) return { text: '', isOriginal: false };

  const translated = translateContent(original, lang);
  return translated !== undefined ? { text: translated, isOriginal: false } : { text: original, isOriginal: true };
}
