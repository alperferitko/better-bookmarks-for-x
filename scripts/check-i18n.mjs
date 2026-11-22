// Checks every translation in public/i18n against the English text:
// same keys, same {placeholders}, nothing empty. Run with `pnpm i18n:check`.
import { readdirSync, readFileSync } from 'node:fs';

const en = JSON.parse(readFileSync(new URL('./i18n-en.json', import.meta.url), 'utf8'));
const dir = new URL('../public/i18n/', import.meta.url);
const holes = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join(',');
let bad = 0;
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
for (const file of files) {
  let data;
  try {
    data = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
  } catch (error) {
    console.error(`${file}: not valid JSON (${error.message})`);
    bad += 1;
    continue;
  }
  for (const key of Object.keys(en)) {
    const value = data[key];
    if (typeof value !== 'string' || !value.trim()) {
      console.error(`${file}: missing ${key}`);
      bad += 1;
    } else if (holes(value) !== holes(en[key])) {
      console.error(`${file}: placeholders differ in ${key}`);
      bad += 1;
    }
  }
  for (const key of Object.keys(data)) {
    if (!(key in en)) {
      console.error(`${file}: unknown key ${key}`);
      bad += 1;
    }
  }
}
console.log(`${files.length} languages checked, ${bad} problems`);
process.exit(bad ? 1 : 0);
