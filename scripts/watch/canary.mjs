#!/usr/bin/env node
/**
 * Logged-in canary: does the built extension still work on today's x.com?
 *
 * Opens a Chromium profile kept only for the demo account, with the built
 * extension (.output/chrome-mv3) loaded, goes to the bookmarks page and checks
 * that the extension's grid appears with posts in it and that a capture of
 * the bookmarks list reached the extension's background.
 *
 *   node scripts/watch/canary.mjs --login     once: opens the profile so you sign in by hand, then close the window
 *   node scripts/watch/canary.mjs             one check (skipped if the last one was < 55 min ago)
 *   node scripts/watch/canary.mjs --force     check now anyway
 *
 * A check opens a Chromium window for about half a minute: X refuses headless
 * browsers, so the canary is a plain window you will see come and go.
 *
 * Exit codes: 0 works, 1 broken (report in .state/canary-report.txt and a
 * screenshot in .state/canary-failure.png), 2 could not run (no build, no
 * browser, offline), 3 the profile is not signed in (run --login).
 *
 * The script never types anything into X: signing in is done by you, once.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { REPO_DIR, markRun, statePath, waitLeft, writeText } from './lib/common.mjs';

const args = new Set(process.argv.slice(2));
const LOGIN = args.has('--login');
const FORCE = args.has('--force');
const MIN_MINUTES = 55;

const EXTENSION = path.resolve(process.env.BBX_EXTENSION_DIR || path.join(REPO_DIR, '.output', 'chrome-mv3'));
const PROFILE = statePath('canary-profile');
const REPORT = statePath('canary-report.txt');
const SCREENSHOT = statePath('canary-failure.png');

/** The address the extension's toolbar button opens (lib/open-bookmarks.ts); the new client shows it at /i/history. */
const BOOKMARKS_URL = 'https://x.com/i/bookmarks';
/** lib/rpc.ts CAPTURE_TYPE: what the content scripts send the background with each capture. */
const CAPTURE_TYPE = 'bbx-capture';
/** entrypoints/ui.content.tsx HOST_ID, and components/Card.tsx: the grid and its cards, in an open shadow root. */
const GRID_CARD = '#bbx-host article.card';
const SIGN_IN = /\/(login|i\/flow\/login|i\/jf\/onboarding)/;

class NotSignedIn extends Error {}
class CannotRun extends Error {}

async function launch() {
  if (!fs.existsSync(path.join(EXTENSION, 'manifest.json'))) {
    throw new CannotRun(`No built extension at ${EXTENSION}. Run "pnpm build" first.`);
  }
  fs.mkdirSync(PROFILE, { recursive: true });
  try {
    // Playwright's own Chromium: Google Chrome no longer loads an unpacked extension from the command line.
    return await chromium.launchPersistentContext(PROFILE, {
      channel: 'chromium',
      // X answers headless Chromium with 403, so the canary is an ordinary browser window.
      headless: false,
      viewport: { width: 1400, height: 900 },
      args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    });
  } catch (error) {
    const hint = /Executable doesn't exist/.test(String(error)) ? ' Run "pnpm exec playwright install chromium".' : '';
    throw new CannotRun(`Chromium did not start: ${String(error).split('\n')[0]}.${hint}`);
  }
}

async function backgroundOf(context) {
  const worker = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  return worker ?? (await context.waitForEvent('serviceworker', { timeout: 20_000 }));
}

async function login() {
  const context = await launch();
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto('https://x.com/login');
  console.log(
    [
      'A Chromium window is open with the canary profile.',
      'Sign in to the demo account there yourself, open your bookmarks once to see the grid,',
      'then close the window. The sign-in stays in this profile for the hourly checks.',
    ].join('\n'),
  );
  await new Promise((resolve) => context.on('close', resolve));
  console.log(`Profile saved: ${PROFILE}`);
}

async function check() {
  const started = Date.now();
  const steps = [];
  const step = (ok, text) => steps.push(`${ok ? 'ok  ' : 'FAIL'} ${text}`);
  const context = await launch();
  const page = context.pages()[0] ?? (await context.newPage());
  try {
    // Every capture the content scripts send the background, as the background receives it.
    const worker = await backgroundOf(context);
    await worker.evaluate((type) => {
      globalThis.__bbxCanary = [];
      chrome.runtime.onMessage.addListener((message) => {
        if (message?.type !== type || !message.event) return;
        const e = message.event;
        globalThis.__bbxCanary.push({ kind: e.kind, posts: Array.isArray(e.tweets) ? e.tweets.length : null, operation: e.operation, ok: e.ok, status: e.status });
      });
    }, CAPTURE_TYPE);
    step(true, `extension loaded (${worker.url().split('/')[2]})`);

    await page.goto(BOOKMARKS_URL, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForTimeout(1500);
    if (SIGN_IN.test(new URL(page.url()).pathname)) throw new NotSignedIn(`X sent the canary to ${page.url()}`);
    const appVersion = await page.evaluate(() => document.documentElement.getAttribute('data-app-version'));
    step(true, `bookmarks page ${new URL(page.url()).pathname}, ${appVersion ? `new client ${appVersion.slice(0, 10)}` : 'old client (no data-app-version)'}`);

    let cards = 0;
    try {
      await page.locator(GRID_CARD).first().waitFor({ state: 'visible', timeout: 45_000 });
      cards = await page.locator(GRID_CARD).count();
    } catch {
      // Counted as 0 below.
    }
    const host = await page.locator('#bbx-host').count();
    step(cards > 0, `grid shown with ${cards} cards${host ? '' : ' (no #bbx-host in the page)'}`);

    // The bookmarks list may come from the page's streamed HTML or a request; either is a capture.
    let captures = [];
    for (let waited = 0; waited < 30_000; waited += 1000) {
      captures = await worker.evaluate(() => globalThis.__bbxCanary ?? []);
      if (captures.some((c) => c.kind === 'bookmarks' && c.posts > 0)) break;
      await page.waitForTimeout(1000);
    }
    const list = captures.filter((c) => c.kind === 'bookmarks');
    const posts = list.reduce((n, c) => n + (c.posts ?? 0), 0);
    step(posts > 0, `bookmarks capture reached the background: ${list.length} captures, ${posts} posts`);
    const failing = captures.filter((c) => c.kind === 'health' && c.ok === false);
    step(failing.length === 0, failing.length ? `X refused: ${failing.map((c) => `${c.operation} HTTP ${c.status}`).join(', ')}` : 'no failed requests reported');
  } finally {
    const ok = steps.every((s) => s.startsWith('ok'));
    if (!ok) await page.screenshot({ path: SCREENSHOT, fullPage: false }).catch(() => {});
    await context.close();
    const report = [`X logged-in canary, ${new Date().toISOString()} (${Math.round((Date.now() - started) / 1000)} s)`, ...steps];
    if (!ok) report.push('', `Screenshot: ${SCREENSHOT}`);
    writeText(REPORT, `${report.join('\n')}\n`);
    console.log(report.join('\n'));
  }
  return steps.every((s) => s.startsWith('ok')) ? 0 : 1;
}

async function main() {
  if (LOGIN) return login().then(() => 0);
  if (!fs.existsSync(PROFILE)) throw new NotSignedIn('the canary profile does not exist yet');
  const wait = FORCE ? 0 : waitLeft('canary', MIN_MINUTES);
  if (wait) {
    console.log(`Skipped: the last canary ran less than ${MIN_MINUTES} minutes ago (next in ~${wait} min). --force runs it anyway.`);
    return 0;
  }
  markRun('canary');
  return check();
}

main().then(
  (code) => process.exit(code),
  (error) => {
    if (error instanceof NotSignedIn) {
      console.error(`The canary profile is not signed in to X (${error.message}). Run: node scripts/watch/canary.mjs --login`);
      writeText(REPORT, `Not signed in: ${error.message}\n`);
      process.exit(3);
    }
    console.error(error instanceof CannotRun ? error.message : error);
    process.exit(2);
  },
);
