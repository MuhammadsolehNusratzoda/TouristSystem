import { useAuthStore } from '../app/store';
import { translate, translateContent } from '../app/locale/i18n';
import { isLanguage, DEFAULT_LANGUAGE } from '../app/locale/types';

/** Reads the human-readable message from an ASP.NET Core error response (string, { message }, ProblemDetails). */
function serverMessage(data: unknown): string | undefined {
  if (typeof data === 'string' && data.trim()) return data.trim();
  if (data && typeof data === 'object') {
    const d = data as { message?: unknown; title?: unknown; errors?: unknown };
    if (typeof d.message === 'string' && d.message.trim()) return d.message.trim();
    if (d.errors && typeof d.errors === 'object') {
      const first = Object.values(d.errors as Record<string, unknown>).flat()[0];
      if (typeof first === 'string') return first;
    }
    if (typeof d.title === 'string' && d.title.trim()) return d.title.trim();
  }
  return undefined;
}

/**
 * Turns an axios error into a message in the user's language.
 * - A server message we have a translation for (content.ts) → the translation.
 * - English UI → the server message as is (the backend writes English).
 * - Otherwise a translated message chosen by the situation (no connection, 401, 403, 5xx)
 *   or the caller's translated fallback — so an English server sentence never appears inside
 *   a Russian, Tajik or Arabic page.
 */
export function getApiErrorMessage(err: unknown, fallback: string): string {
  const stored = useAuthStore.getState().lang;
  const lang = isLanguage(stored) ? stored : DEFAULT_LANGUAGE;
  const e = err as { response?: { status?: number; data?: unknown } } | undefined;

  const message = serverMessage(e?.response?.data);
  if (message) {
    const translated = translateContent(message, lang);
    if (translated) return translated;
    if (lang === 'en') return message;
  }

  if (!e?.response) return translate(lang, 'errors.networkError');
  const status = e.response.status ?? 0;
  if (status === 401) return translate(lang, 'errors.unauthorizedSub');
  if (status === 403) return translate(lang, 'errors.forbiddenSub');
  if (status >= 500) return translate(lang, 'errors.serverErrorSub');
  return fallback;
}
