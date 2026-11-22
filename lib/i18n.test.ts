import { afterEach, describe, expect, it } from 'vitest';
import { addMessages, getLocale, isRtl, languageName, localeOf, setLocale, t } from './i18n';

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
  it('files X’s language codes under the names it keeps them by', () => {
    expect(localeOf('en-GB')).toBe('en');
    expect(localeOf('zh-Hant')).toBe('zh-hant');
    expect(localeOf('zh-TW')).toBe('zh-hant');
    expect(localeOf('zh')).toBe('zh');
    expect(localeOf('msa')).toBe('ms');
    expect(localeOf('no')).toBe('nb');
    expect(localeOf('pt-BR')).toBe('pt');
    expect(localeOf('xx')).toBe('en');
    expect(localeOf(undefined)).toBe('en');
  });
  it('speaks a language once its text has been added, falling back to English per line', () => {
    addMessages('ar', { 'ui.settings': 'الإعدادات', 'ui.done': 7, bogus: 'x' });
    setLocale('ar');
    expect(getLocale()).toBe('ar');
    expect(isRtl()).toBe(true);
    expect(t('ui.settings')).toBe('الإعدادات');
    expect(t('ui.done')).toBe('Done');
    setLocale('en');
    expect(isRtl()).toBe(false);
  });
  it('does not accept text for a language it does not know', () => {
    addMessages('xx', { 'ui.settings': 'nope' });
    setLocale('xx');
    expect(getLocale()).toBe('en');
  });
});
