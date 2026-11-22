import { afterEach, describe, expect, it } from 'vitest';
import { getLocale, languageName, setLocale, t } from './i18n';

afterEach(() => setLocale('en'));

describe('i18n', () => {
  it('follows the language of the page', () => {
    setLocale('tr');
    expect(t('ui.settings')).toBe('Ayarlar');
    setLocale('en-GB');
    expect(t('ui.settings')).toBe('Settings');
  });
  it('falls back to English for languages it does not have', () => {
    setLocale('ja');
    expect(getLocale()).toBe('en');
    setLocale(null);
    expect(t('ui.settings')).toBe('Settings');
    setLocale('constructor');
    expect(getLocale()).toBe('en');
  });
  it('fills in placeholders', () => {
    setLocale('tr');
    expect(t('ui.translatedFrom', { lang: 'Çince' })).toBe('Çince dilinden çevrildi');
  });
  it('names languages in the interface language', () => {
    setLocale('tr');
    expect(languageName('zh')).toBe('Çince');
    setLocale('en');
    expect(languageName('zh')).toBe('Chinese');
    expect(languageName('')).toBe('');
  });
});
