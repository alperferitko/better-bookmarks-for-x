import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const WATCH_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_DIR = path.resolve(WATCH_DIR, '..', '..');
/** Everything the watcher keeps between runs. Gitignored; BBX_WATCH_STATE moves it. */
export const STATE_DIR = path.resolve(process.env.BBX_WATCH_STATE || path.join(WATCH_DIR, '.state'));

/** A current desktop Chrome, so X serves what a visitor gets. Nothing else identifies the watcher. */
export const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

export function statePath(...parts) {
  return path.join(STATE_DIR, ...parts);
}

export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function writeText(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

/** Thrown when x.com could not be reached at all, as opposed to answering something unexpected. */
export class Unreachable extends Error {}

/** One GET, with the redirect left unfollowed so where X sends a visitor can be seen. */
export async function get(url, { accept = 'text/html', timeoutMs = 30_000 } = {}) {
  try {
    const response = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'user-agent': USER_AGENT, accept, 'accept-language': 'en-US,en;q=0.9' },
    });
    const body = response.status >= 300 && response.status < 400 ? '' : await response.text();
    return { status: response.status, location: response.headers.get('location'), body };
  } catch (error) {
    throw new Unreachable(`${url}: ${error?.cause?.code ?? error?.message ?? error}`);
  }
}

/**
 * Keeps the checks from running more often than X should see them: one run in
 * `minutes` at most. Returns the minutes left to wait, or 0 when a run may go.
 */
export function waitLeft(name, minutes) {
  const last = readJson(statePath('last-run.json'))?.[name];
  if (!last) return 0;
  const left = minutes - (Date.now() - Date.parse(last)) / 60_000;
  return left > 0 ? Math.ceil(left) : 0;
}

export function markRun(name) {
  const file = statePath('last-run.json');
  writeJson(file, { ...readJson(file), [name]: new Date().toISOString() });
}
