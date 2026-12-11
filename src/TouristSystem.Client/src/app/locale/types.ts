/**
 * Supported interface languages.
 * 'tj' is kept as the internal code for Tajik (it is already saved in users' browsers),
 * while the standard BCP-47 code 'tg' is used for <html lang> and Intl.
 */
export type Language = 'tj' | 'ru' | 'en' | 'ar';

/** Languages that need translated database content ('en' is the original content language). */
export type ContentLanguage = Exclude<Language, 'en'>;

export type TextDirection = 'ltr' | 'rtl';

export interface LanguageMeta {
  code: Language;
  /** Name of the language written in that language (shown in the selector). */
  nativeName: string;
  /** Short label for compact buttons. */
  shortLabel: string;
  /** BCP-47 tag for <html lang>. */
  htmlLang: string;
  /** Locale for Intl number formatting (prices, counts). */
  numberLocale: string;
  /** Locale for Intl date formatting. */
  dateLocale: string;
  dir: TextDirection;
  /** Country whose flag represents the language in the selector. */
  flagCountry: 'tj' | 'ru' | 'us' | 'sa';
}

export const LANGUAGES: readonly LanguageMeta[] = [
  { code: 'tj', nativeName: 'Тоҷикӣ', shortLabel: 'TJ', htmlLang: 'tg', numberLocale: 'ru-RU', dateLocale: 'ru-RU', dir: 'ltr', flagCountry: 'tj' },
  { code: 'ru', nativeName: 'Русский', shortLabel: 'RU', htmlLang: 'ru', numberLocale: 'ru-RU', dateLocale: 'ru-RU', dir: 'ltr', flagCountry: 'ru' },
  { code: 'en', nativeName: 'English', shortLabel: 'EN', htmlLang: 'en', numberLocale: 'en-US', dateLocale: 'en-US', dir: 'ltr', flagCountry: 'us' },
  // Gregorian calendar on purpose: booking dates must match what partners and travelers see in other languages
  { code: 'ar', nativeName: 'العربية', shortLabel: 'AR', htmlLang: 'ar', numberLocale: 'ar-u-nu-arab', dateLocale: 'ar-u-ca-gregory-nu-arab', dir: 'rtl', flagCountry: 'sa' },
] as const;

export const DEFAULT_LANGUAGE: Language = 'en';

export function getLanguageMeta(code: string | null | undefined): LanguageMeta {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES.find((l) => l.code === DEFAULT_LANGUAGE)!;
}

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && LANGUAGES.some((l) => l.code === value);
}
