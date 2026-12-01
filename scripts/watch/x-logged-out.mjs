#!/usr/bin/env node
/**
 * Early warning for X changes that needs no account.
 *
 * Fetches what any visitor gets from x.com (the home page, one public profile,
 * and the two bookmarks addresses), runs the extension's own page code on that
 * HTML, reads the operation list out of X's JS bundles, and compares the result
 * with the snapshot saved by the last good run.
 *
 *   node scripts/watch/x-logged-out.mjs            one check (skipped if the last one was < 55 min ago)
 *   node scripts/watch/x-logged-out.mjs --force    check now anyway
 *   node scripts/watch/x-logged-out.mjs --accept   check, then take what X serves now as the new snapshot
 *   node scripts/watch/x-logged-out.mjs --full     read every bundle chunk instead of stopping once all operations are found
 *   node scripts/watch/x-logged-out.mjs --profile=NASA   another public profile to read posts from (default X)
 *
 * Exit codes: 0 all good (or skipped), 1 something the extension depends on
 * changed or is gone (report printed and saved to .state/x-report.txt),
 * 2 x.com could not be reached (offline, DNS, timeout).
 */
import './lib/ts-hooks.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { REPO_DIR, Unreachable, get, markRun, readJson, statePath, waitLeft, writeJson, writeText } from './lib/common.mjs';

const args = new Set(process.argv.slice(2).filter((a) => !a.includes('=')));
const option = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const FORCE = args.has('--force') || args.has('--accept');
const ACCEPT = args.has('--accept');
const FULL = args.has('--full');
const PROFILE = option('profile', 'X');
const MIN_MINUTES = 55;

/**
 * X's GraphQL operations the extension relies on, with what breaks without
 * them and, for the ones whose answers the parser reads, the root field it
 * looks for. Keep in step with lib/x/endpoints.ts (OPERATIONS),
 * lib/x/interceptor.ts (NEW_ACTIONS) and lib/x/ssr.ts (ROOT_NAMES).
 */
const OPERATIONS = {
  BookmarkTimeline: { why: 'the bookmarks list', root: 'bookmark_timeline_v2' },
  BookmarkAdd: { why: 'seeing a new bookmark' },
  BookmarkDelete: { why: 'seeing a removed bookmark, and Remove in the grid' },
  TweetDetail: { why: 'a post page and threads', root: 'threaded_conversation_with_injections_v2' },
  TweetResultByRestId: { why: 'a post page', root: 'tweet_result_by_rest_id' },
  UserOriginalsTimeline: { why: 'posts seen on a profile' },
  FavoriteTweet: { why: 'Like in the grid', action: true },
  likeButtonControlUnfavoriteMutation: { why: 'Unlike in the grid', action: true },
  CreateRetweet: { why: 'Repost in the grid', action: true },
  retweetButtonUnretweetMutation: { why: 'Undo repost in the grid', action: true },
};

const SNAPSHOT = statePath('x-snapshot.json');
const LATEST = statePath('x-latest.json');
const REPORT = statePath('x-report.txt');
const CHUNKS = statePath('chunks');

// --- the extension's own code ------------------------------------------------

async function loadExtension() {
  const lib = (file) => import(pathToFileURL(path.join(REPO_DIR, 'lib', file)).href);
  const [ssr, endpoints, parse, page, model] = await Promise.all([
    lib('x/ssr.ts'),
    lib('x/endpoints.ts'),
    lib('x/parse.ts'),
    lib('ui/page.ts'),
    lib('ui/model.ts'),
  ]);
  return { ...ssr, ...endpoints, ...parse, ...page, ...model };
}

// --- checks on the HTML -------------------------------------------------------

/** One thing that must hold for the extension to work. */
function check(list, id, label, ok, detail = '') {
  list.push({ id, label, ok: Boolean(ok), detail: String(detail) });
}

const ENTRY = /https:\/\/abs\.twimg\.com\/[\w./-]*?entry-client[\w-]*\.js/;

function checkHome(page, ext, checks) {
  check(checks, 'home.status', 'x.com/ answers 200', page.status === 200, `HTTP ${page.status}${page.location ? ` -> ${page.location}` : ''}`);
  if (page.status !== 200) return { appVersion: null, entry: null };
  const doc = new JSDOM(page.body).window.document;
  const appVersion = doc.documentElement.getAttribute('data-app-version');
  check(checks, 'home.new-client', 'x.com/ is the new client (<html data-app-version>, isNewClient)', ext.isNewClient(doc), appVersion ?? 'no data-app-version');
  const entry = ENTRY.exec(page.body)?.[0] ?? null;
  check(checks, 'home.entry', "x.com/ names its entry bundle on abs.twimg.com", entry, entry ?? 'none found');
  return { appVersion, entry };
}

const ACTIONS = ['bookmark', 'like', 'retweet'];

function checkProfile(page, ext, checks) {
  const where = `x.com/${PROFILE}`;
  check(checks, 'profile.status', `${where} answers 200`, page.status === 200, `HTTP ${page.status}${page.location ? ` -> ${page.location}` : ''}`);
  if (page.status !== 200) return;
  const doc = new JSDOM(page.body).window.document;
  check(checks, 'profile.new-client', `${where} is the new client`, ext.isNewClient(doc));

  // lib/ui/page.ts: the list is <main>, its posts are <article>s with a row of engagement buttons.
  const main = ext.listColumn(doc);
  check(checks, 'profile.main', `${where} has the list column (listColumn -> <main>)`, main);
  // The posts are streamed after the page, in a <div id="S:0"> at the end of <body> that X's
  // script moves into <main>. No page script runs here, so they are looked for in the whole body.
  const posts = ext.postsIn(doc.body, true);
  check(checks, 'profile.posts', `${where}: postsIn finds posts with their button row`, posts.length > 0, `${posts.length} posts`);

  // lib/ui/model.ts: a post's id comes from the [role=link][data-href*="/status/"] box around its <article>.
  const domIds = posts.map(({ article }) => ext.tweetIdOf(article)).filter(Boolean);
  check(checks, 'profile.post-ids', `${where}: tweetIdOf reads every post's id`, posts.length > 0 && domIds.length === posts.length, `${domIds.length} of ${posts.length}`);
  const inLinkBox = doc.querySelectorAll('[role="link"][data-href*="/status/"] article').length;
  check(checks, 'profile.post-link', `${where}: posts sit in a [role=link][data-href] box`, inLinkBox > 0, `${inLinkBox} articles`);

  // lib/x/command.ts and lib/ui/page.ts: X's own buttons, pressed for the user.
  for (const action of ACTIONS) {
    const count = doc.querySelectorAll(`article [data-engagement-action="${action}"] button[aria-pressed]`).length;
    check(checks, `profile.button.${action}`, `${where}: ${action} buttons (article [data-engagement-action="${action}"] button[aria-pressed])`, count > 0, `${count} found`);
  }
  const quick = [...doc.querySelectorAll('[data-engagement-action="bookmark"] > button, button[data-engagement-action="bookmark"]')];
  check(checks, 'profile.bookmark-button', `${where}: the bookmark button the quick window opens beside`, quick.some((b) => b.getAttribute('aria-pressed') === 'false'), `${quick.length} found`);

  // lib/x/ssr.ts: the first page's answers streamed in inline scripts, read and parsed as the extension does.
  const reader = ext.createSsrReader();
  const responses = [];
  for (const script of doc.querySelectorAll('script:not([src])')) {
    const text = script.textContent ?? '';
    if (text.includes('requestId:')) responses.push(...reader.read(text));
  }
  const names = [...new Set(responses.map((r) => r.name ?? '(unnamed)'))];
  check(checks, 'profile.ssr', `${where}: the SSR reader finds the streamed answers`, responses.length > 0, names.join(', ') || 'none');
  const ssrIds = new Set();
  for (const response of responses) {
    const url = `https://api.x.com/graphql/${response.queryId}/${response.name}`;
    if (ext.classifyRequest(url) !== 'Timeline') continue;
    for (const tweet of ext.parseTweetsDeep(ext.safeJson(response.responseText))) ssrIds.add(tweet.id);
  }
  check(checks, 'profile.ssr-parse', `${where}: parseTweetsDeep reads posts from the streamed timeline`, ssrIds.size > 0, `${ssrIds.size} posts`);
  const matched = domIds.filter((id) => ssrIds.has(id)).length;
  check(checks, 'profile.ssr-matches-dom', `${where}: the parsed posts are the ones on the page`, matched > 0, `${matched} of ${domIds.length}`);
}

function checkRoute(route, page, checks) {
  const login = page.status >= 300 && page.status < 400 && /onboarding|login/.test(page.location ?? '');
  const ok = page.status === 200 || login;
  const detail = `HTTP ${page.status}${page.location ? ` -> ${page.location.split('?')[0]}` : ''}`;
  check(checks, `route.${route}`, `x.com${route} exists (sends a visitor to sign in)`, ok, detail);
}

// --- operations, read out of X's bundles --------------------------------------

/**
 * X's web app is built with Relay: every operation is compiled into its chunk
 * as `params:{id:"<queryId>",metadata:{…},name:"<Name>",operationKind:"query"}`.
 * The chunks are fingerprinted and never change, so they are cached on disk and
 * fetched again only when X deploys new ones.
 */
const PARAMS = /params:\{id:(["'`])([\w-]+)\1,metadata:/g;
const NAME_KIND = /^[\s\S]*?name:(["'`])(\w+)\1,operationKind:(["'`])(\w+)\3/;
const CHUNK_REF = /["'`]((?:\.{1,2}\/)?(?:assets\/)?[\w-]+\.js)["'`]/g;
const CONCURRENCY = 4;
const MAX_CHUNKS = 4000;

function cacheFile(url, base) {
  return path.join(CHUNKS, url.slice(base.length).replace(/[^\w.-]/g, '_'));
}

async function loadChunk(url, base, stats) {
  const file = cacheFile(url, base);
  if (fs.existsSync(file)) {
    stats.cached++;
    const now = new Date();
    fs.utimesSync(file, now, now);
    return fs.readFileSync(file, 'utf8');
  }
  const response = await get(url, { accept: '*/*' });
  if (response.status !== 200) {
    stats.failed.push(`${url} (HTTP ${response.status})`);
    return '';
  }
  stats.fetched++;
  fs.mkdirSync(CHUNKS, { recursive: true });
  fs.writeFileSync(file, response.body);
  return response.body;
}

function readOperations(text, into) {
  for (const match of text.matchAll(PARAMS)) {
    const rest = NAME_KIND.exec(text.slice(match.index, match.index + 4000));
    if (!rest) continue;
    const name = rest[2];
    const op = (into[name] ??= { ids: [], kind: rest[4], roots: [] });
    if (!op.ids.includes(match[2])) op.ids.push(match[2]);
    // What the operation reads sits between its "fragment:{" and its params.
    const region = text.slice(Math.max(0, text.lastIndexOf('fragment:{', match.index)), match.index);
    const root = OPERATIONS[name]?.root;
    if (root && new RegExp(`name:["'\`]${root}["'\`]`).test(region) && !op.roots.includes(root)) op.roots.push(root);
  }
}

async function scanBundles(entry) {
  const base = entry.slice(0, entry.lastIndexOf('/') + 1);
  const stats = { fetched: 0, cached: 0, failed: [], complete: false };
  const found = {};
  const queue = [entry];
  const seen = new Set(queue);
  const wanted = Object.keys(OPERATIONS);
  let i = 0;
  while (i < queue.length) {
    const batch = queue.slice(i, i + CONCURRENCY);
    i += batch.length;
    const texts = await Promise.all(batch.map((url) => loadChunk(url, base, stats)));
    batch.forEach((url, k) => {
      readOperations(texts[k], found);
      for (const ref of texts[k].matchAll(CHUNK_REF)) {
        const next = ref[1].startsWith('assets/') ? base + ref[1] : new URL(ref[1], url).href;
        if (next.startsWith(base) && !seen.has(next) && seen.size < MAX_CHUNKS) {
          seen.add(next);
          queue.push(next);
        }
      }
    });
    if (!FULL && wanted.every((name) => found[name]?.ids.length && (!OPERATIONS[name].root || found[name].roots.length))) break;
  }
  stats.complete = i >= queue.length;
  stats.read = i;
  pruneCache();
  const operations = {};
  for (const name of wanted) if (found[name]) operations[name] = { ...found[name], ids: found[name].ids.sort() };
  return { operations, allOperations: Object.keys(found).length, stats };
}

/** Chunks no run has read for two days belong to old deploys (X deploys several times a day). */
function pruneCache() {
  if (!fs.existsSync(CHUNKS)) return;
  const cutoff = Date.now() - 2 * 24 * 3600_000;
  for (const name of fs.readdirSync(CHUNKS)) {
    const file = path.join(CHUNKS, name);
    if (fs.statSync(file).mtimeMs < cutoff) fs.rmSync(file);
  }
}

// --- comparing and reporting ---------------------------------------------------

function compare(current, baseline) {
  const broken = [];
  const changed = [];
  const info = [];
  for (const c of current.checks) if (!c.ok) broken.push(`${c.label}: ${c.detail || 'no'}`);
  for (const [name, spec] of Object.entries(OPERATIONS)) {
    const now = current.operations[name];
    const before = baseline?.operations?.[name];
    if (!now) {
      const where = current.scan.complete ? `in all ${current.scan.read} chunks` : `in the ${current.scan.read} chunks read`;
      broken.push(`operation ${name} is gone: not found ${where} (${spec.why})`);
      continue;
    }
    if (spec.root && !now.roots.includes(spec.root)) broken.push(`operation ${name} no longer reads "${spec.root}", which the parser looks for (${spec.why})`);
    if (before && before.ids.join() !== now.ids.join()) {
      changed.push(`operation ${name}: queryId ${before.ids.join(', ')} -> ${now.ids.join(', ')} (${spec.why}${spec.action ? '; the extension learns the new id from X\'s own requests' : '; the query changed, check its answer still parses'})`);
    }
    if (before && before.kind !== now.kind) changed.push(`operation ${name}: ${before.kind} -> ${now.kind}`);
  }
  if (baseline) {
    for (const c of current.checks) {
      const was = baseline.checks?.find((b) => b.id === c.id);
      if (was?.ok && c.ok && was.detail !== c.detail && /^(route|home\.status|profile\.status)/.test(c.id)) changed.push(`${c.label}: ${was.detail} -> ${c.detail}`);
    }
    if (baseline.appVersion !== current.appVersion) info.push(`X deployed: app version ${short(baseline.appVersion)} -> ${short(current.appVersion)}`);
    if (baseline.entry !== current.entry) info.push(`entry bundle ${path.basename(baseline.entry ?? '-')} -> ${path.basename(current.entry ?? '-')}`);
  } else {
    info.push('no snapshot yet: this run becomes the first one');
  }
  return { broken, changed, info };
}

const short = (v) => (v ? v.slice(0, 10) : 'none');

function format(current, { broken, changed, info }) {
  const lines = [`X logged-out check, ${current.checkedAt}`, `app version ${short(current.appVersion)}, entry ${path.basename(current.entry ?? '-')}`];
  if (broken.length) lines.push('', 'BROKEN (the extension depends on this):', ...broken.map((l) => `  - ${l}`));
  if (changed.length) lines.push('', 'CHANGED since the snapshot:', ...changed.map((l) => `  - ${l}`));
  if (info.length) lines.push('', ...info.map((l) => `  ${l}`));
  const s = current.scan;
  lines.push(
    '',
    `${current.checks.filter((c) => c.ok).length}/${current.checks.length} page checks passed; ` +
      `${Object.keys(current.operations).length}/${Object.keys(OPERATIONS).length} operations found ` +
      `(${s.read} chunks read, ${s.fetched} fetched, ${s.cached} from cache${s.failed.length ? `, ${s.failed.length} failed` : ''}).`,
  );
  if (broken.length || changed.length) {
    lines.push(
      '',
      'Next: run the logged-in canary (scripts/watch/canary.mjs) to see whether the extension still works.',
      'When this is understood or fixed: node scripts/watch/x-logged-out.mjs --accept',
    );
  }
  return `${lines.join('\n')}\n`;
}

// --- the run --------------------------------------------------------------------

async function main() {
  const wait = FORCE ? 0 : waitLeft('x-logged-out', MIN_MINUTES);
  if (wait) {
    console.log(`Skipped: the last check was less than ${MIN_MINUTES} minutes ago (next in ~${wait} min). --force runs it anyway.`);
    return 0;
  }
  markRun('x-logged-out');

  const ext = await loadExtension();
  const checks = [];
  const [home, profile, bookmarks, history] = [
    await get('https://x.com/'),
    await get(`https://x.com/${PROFILE}`),
    await get('https://x.com/i/bookmarks'),
    await get('https://x.com/i/history'),
  ];
  const { appVersion, entry } = checkHome(home, ext, checks);
  checkProfile(profile, ext, checks);
  checkRoute('/i/bookmarks', bookmarks, checks);
  checkRoute('/i/history', history, checks);

  const scan = entry ? await scanBundles(entry) : { operations: {}, allOperations: 0, stats: { fetched: 0, cached: 0, failed: [], complete: false, read: 0 } };
  const current = {
    checkedAt: new Date().toISOString(),
    appVersion,
    entry,
    profile: PROFILE,
    checks,
    operations: scan.operations,
    scan: { ...scan.stats, operationsInBundles: scan.allOperations },
  };
  const baseline = readJson(SNAPSHOT);
  const result = compare(current, baseline);
  const report = format(current, result);
  writeJson(LATEST, current);
  writeText(REPORT, report);
  process.stdout.write(report);

  // A good run, or one the user accepted, is the new snapshot: a plain deploy moves it along quietly.
  // A bad one leaves it as it was, so every run keeps reporting the change until it is accepted.
  const bad = result.broken.length > 0 || result.changed.length > 0;
  if (!bad || ACCEPT) writeJson(SNAPSHOT, current);
  if (ACCEPT) console.log(`Snapshot updated: ${SNAPSHOT}`);
  return bad && !ACCEPT ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    if (error instanceof Unreachable) {
      console.error(`x.com could not be reached: ${error.message}`);
      process.exit(2);
    }
    console.error('The check itself failed:', error);
    process.exit(1);
  },
);
