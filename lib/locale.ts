import { call } from './client';
import { addMessages, hasMessages, localeOf, setLocale } from './i18n';

/**
 * Makes the interface speak the language X is set to. English and Turkish are
 * built in; any other language is one small file fetched the first time it is
 * needed. If it cannot be fetched the interface stays in English.
 */
export async function loadLocale(lang: string | null | undefined): Promise<void> {
  const code = localeOf(lang);
  if (!hasMessages(code)) {
    try {
      addMessages(code, await call('messages', code));
    } catch {
      // English it is.
    }
  }
  setLocale(lang);
}
