import { en } from './en';
import { ru } from './ru';
import { tj } from './tj';
import { ar } from './ar';
import type { Dictionary } from './en';
import type { Language } from './types';

/**
 * Single entry point of the translation system.
 * UI texts live in one dictionary per language (en.ts, ru.ts, tj.ts, ar.ts);
 * database content translations live in content.ts.
 */
export const translations: Record<Language, Dictionary> = { en, ru, tj, ar };

export { contentTranslations } from './content';
export type { Dictionary } from './en';
export type { Language, ContentLanguage, LanguageMeta, TextDirection } from './types';
export { LANGUAGES, DEFAULT_LANGUAGE, getLanguageMeta, isLanguage } from './types';
