import { isNewClient, listColumn, pageSettled, postsIn } from './page';

/**
 * One place for "can this extension understand X's bookmarks page?". When it
 * cannot, the extension puts nothing into X's page but one small notice (see
 * SafeNotice), so a change on X's side never costs the user a working X.
 */

/** Which of X's web clients the page is: the new one (late 2026), the old one, or one this extension does not know. */
export type Client = 'new' | 'old' | 'unknown';

export function clientOf(doc: Document = document): Client {
  if (isNewClient(doc)) return 'new';
  // The old client marks up its page with data-testid; a page without any is not one this extension knows.
  if (doc.querySelector('[data-testid]')) return 'old';
  return 'unknown';
}

/**
 * What came of X's answers with the bookmark list on this page, as the bridge
 * read them (see bridge.content.ts): how many were read, and how many could
 * not be (an answer in a shape the parser does not know).
 */
export type CaptureHealth = { ok: number; failed: number };

export const NO_CAPTURES: CaptureHealth = { ok: 0, failed: 0 };

export type PageCheck = {
  client: Client;
  /** X's list column (the old client's centre column, the new one's <main>) is there. */
  column: boolean;
  /** Posts on X's list, each with its row of buttons (where the bookmark button is). */
  posts: number;
  captured: CaptureHealth;
};

export function checkPage(doc: Document = document, captured: CaptureHealth = NO_CAPTURES): PageCheck {
  const client = clientOf(doc);
  // While the new client is still swapping pages, <main> holds the page the user left (Home has posts too).
  const column = client === 'unknown' || !pageSettled(doc) ? null : listColumn(doc);
  return { client, column: column !== null, posts: column ? postsIn(column, client === 'new').length : 0, captured };
}

export type Verdict = 'ok' | 'waiting' | 'broken';

/** How long X gets to draw its bookmarks page, and send the list, before the page counts as not understood. */
export const HEALTH_DEADLINE_MS = 15_000;

/** Why the page is not understood (yet), or [] when it is. Kept for the console, never sent anywhere. */
export function problemsOf(check: PageCheck): string[] {
  const problems: string[] = [];
  if (check.client === 'unknown') problems.push('client');
  if (!check.column) problems.push('column');
  // The bookmarks themselves: on X's list, or in an answer from X that could be read. An empty
  // list still comes as an answer that can be read, so an account without bookmarks is fine.
  if (check.posts === 0 && check.captured.ok === 0) problems.push('bookmarks');
  // X answered with the list, but in a shape the parser does not know, and none was read:
  // what the archive would show is no longer what X has.
  if (check.captured.failed > 0 && check.captured.ok === 0) problems.push('format');
  return problems;
}

/**
 * Whether the page is understood. Until the deadline a page not understood is
 * only still loading; after it, it is broken.
 */
export function verdictOf(check: PageCheck, elapsedMs: number, deadlineMs = HEALTH_DEADLINE_MS): Verdict {
  if (problemsOf(check).length === 0) return 'ok';
  return elapsedMs >= deadlineMs ? 'broken' : 'waiting';
}

type WatchOptions = {
  /** Looks at the page now. */
  check: () => PageCheck;
  /** The page is not understood by the deadline. */
  onBroken: (check: PageCheck) => void;
  /** The page is understood, at first or after X finished drawing it late. */
  onOk?: () => void;
  deadlineMs?: number;
  everyMs?: number;
  /** How often a broken page is looked at again, and for how long, in case X was only slow. */
  recheckMs?: number;
  giveUpMs?: number;
  now?: () => number;
};

/**
 * Looks at the page every so often until it is understood (onOk) or the
 * deadline has passed (onBroken). A broken page is still looked at now and
 * then, so a page X was only slow to draw comes back (onOk). Gives back a
 * function that stops watching. A check that throws counts as a page not
 * understood, never as an error on X's page.
 */
export function watchHealth({
  check,
  onBroken,
  onOk,
  deadlineMs = HEALTH_DEADLINE_MS,
  everyMs = 1000,
  recheckMs = 5000,
  giveUpMs = 10 * 60_000,
  now = Date.now,
}: WatchOptions): () => void {
  const start = now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let broken = false;
  const unknown: PageCheck = { client: 'unknown', column: false, posts: 0, captured: NO_CAPTURES };
  const report = (work: () => void) => {
    try {
      work();
    } catch {
      // Whatever the extension does next, X's page is not affected.
    }
  };
  const look = () => {
    if (stopped) return;
    let found: PageCheck;
    try {
      found = check();
    } catch {
      found = unknown;
    }
    const elapsed = now() - start;
    const verdict = verdictOf(found, elapsed, deadlineMs);
    if (verdict === 'ok') {
      stopped = true;
      if (onOk) report(onOk);
      return;
    }
    if (verdict === 'broken' && !broken) {
      broken = true;
      report(() => onBroken(found));
    }
    if (broken && elapsed >= giveUpMs) return;
    timer = setTimeout(look, broken ? recheckMs : everyMs);
  };
  look();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
