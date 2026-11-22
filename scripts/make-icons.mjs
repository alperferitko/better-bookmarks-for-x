// Renders assets/logo.svg into the PNG sizes Chrome asks for.
// Run with `pnpm icons` after changing the logo.
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const svg = await readFile(new URL('../assets/logo.svg', import.meta.url));
const out = new URL('../public/icon/', import.meta.url);
await mkdir(out, { recursive: true });

for (const size of [16, 32, 48, 128]) {
  await sharp(svg, { density: 72 * (size / 128) * 4 })
    .resize(size, size)
    .png()
    .toFile(fileURLToPath(new URL(`${size}.png`, out)));
}
console.log('icons written to public/icon');
