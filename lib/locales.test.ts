import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { addMessages, LOCALE_FILES, setLocale, t } from './i18n';

const dir = join(process.cwd(), 'public', 'i18n');
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>;
const source = read(join(process.cwd(), 'scripts', 'i18n-en.json'));
const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(',');

afterEach(() => setLocale('en'));

describe('translations', () => {
  it('has one file for every language on the list, and no others', () => {
    expect(
      readdirSync(dir)
        .map((file) => file.replace(/\.json$/, ''))
        .sort(),
    ).toEqual([...LOCALE_FILES].sort());
  });

  it('were made from the English text the interface uses now', () => {
    setLocale('en');
    for (const [key, text] of Object.entries(source)) expect(t(key as Parameters<typeof t>[0], {}), key).toBe(text.replace(/\{\w+\}/g, ''));
  });

  it.each([...LOCALE_FILES])('%s has every line, with the same placeholders', (code) => {
    const messages = read(join(dir, `${code}.json`));
    expect(Object.keys(messages).sort()).toEqual(Object.keys(source).sort());
    for (const [key, text] of Object.entries(source)) {
      expect(messages[key]!.trim(), key).not.toBe('');
      expect(holes(messages[key]!), key).toBe(holes(text));
    }
    expect(messages['app.name']).toBe('Better Bookmarks for X');
    addMessages(code, messages);
    setLocale(code);
    expect(t('ui.settings')).toBe(messages['ui.settings']);
  });
});
