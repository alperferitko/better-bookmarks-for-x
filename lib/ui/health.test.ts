// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkPage, clientOf, HEALTH_DEADLINE_MS, NO_CAPTURES, problemsOf, verdictOf, watchHealth, type PageCheck } from './health';

const read = (name: string) => readFileSync(resolve(import.meta.dirname, 'fixtures', name), 'utf8');
/** X's new client: an anonymised copy of a real /i/history page. */
const NEW_PAGE = read('new-client.html');
/** X's old client, reduced by hand to what the extension relies on. */
const OLD_PAGE = read('old-client.html');
/** A page this extension does not know: what X might serve after its next change. */
const UNKNOWN_PAGE = `<!doctype html><html lang="en"><body><div id="app"><div class="a1"><div class="b2">
  <section><div class="post"><p>Some post</p><button aria-label="Bookmark"></button></div></section>
</div></div></body></html>`;

const load = (html: string): Document => {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.replaceChild(document.importNode(parsed.documentElement, true), document.documentElement);
  return document;
};

afterEach(() => {
  vi.useRealTimers();
});

describe('clientOf', () => {
  it('tells the new client, the old one and a page it does not know apart', () => {
    expect(clientOf(load(NEW_PAGE))).toBe('new');
    expect(clientOf(load(OLD_PAGE))).toBe('old');
    expect(clientOf(load(UNKNOWN_PAGE))).toBe('unknown');
  });
});

describe('checkPage', () => {
  it('understands the new client’s bookmarks page', () => {
    const check = checkPage(load(NEW_PAGE));
    expect(check).toMatchObject({ client: 'new', column: true, posts: 2 });
    expect(problemsOf(check)).toEqual([]);
    expect(verdictOf(check, 0)).toBe('ok');
  });

  it('understands the old client’s bookmarks page', () => {
    const check = checkPage(load(OLD_PAGE));
    expect(check).toMatchObject({ client: 'old', column: true, posts: 2 });
    expect(verdictOf(check, 0)).toBe('ok');
  });

  it('does not understand a page it does not know, and says so once X has had time to draw it', () => {
    const check = checkPage(load(UNKNOWN_PAGE));
    expect(check).toMatchObject({ client: 'unknown', column: false, posts: 0 });
    expect(problemsOf(check)).toEqual(['client', 'column', 'bookmarks']);
    expect(verdictOf(check, 1000)).toBe('waiting');
    expect(verdictOf(check, HEALTH_DEADLINE_MS)).toBe('broken');
  });

  it('does not understand the new client once its list column is gone', () => {
    const doc = load(NEW_PAGE);
    // The list stays on the page, but no longer in a <main>.
    const main = doc.querySelector('main')!;
    const div = doc.createElement('div');
    div.append(...main.childNodes);
    main.replaceWith(div);
    const check = checkPage(doc);
    expect(check).toMatchObject({ client: 'new', column: false, posts: 0 });
    expect(verdictOf(check, HEALTH_DEADLINE_MS)).toBe('broken');
  });

  it('does not understand the new client once its posts lose their row of buttons', () => {
    const doc = load(NEW_PAGE);
    for (const el of doc.querySelectorAll('[data-engagement-action]')) el.removeAttribute('data-engagement-action');
    const check = checkPage(doc);
    expect(check.posts).toBe(0);
    expect(problemsOf(check)).toEqual(['bookmarks']);
    // A bookmark list read from X's own answer is enough: the list may simply be empty.
    expect(problemsOf(checkPage(doc, { ok: 1, failed: 0 }))).toEqual([]);
  });

  it('does not understand the old client once its marks are gone', () => {
    const doc = load(OLD_PAGE);
    for (const el of doc.querySelectorAll('[data-testid]')) el.removeAttribute('data-testid');
    expect(problemsOf(checkPage(doc))).toEqual(['client', 'column', 'bookmarks']);
  });

  it('counts an answer from X that could not be read as a change in X’s format', () => {
    const check = checkPage(load(NEW_PAGE), { ok: 0, failed: 1 });
    expect(problemsOf(check)).toEqual(['format']);
    expect(verdictOf(check, HEALTH_DEADLINE_MS)).toBe('broken');
    // One answer read is enough: a later page of the list failing is not a change.
    expect(problemsOf(checkPage(load(NEW_PAGE), { ok: 1, failed: 1 }))).toEqual([]);
  });

  it('waits while the new client still shows the page the user left', () => {
    const doc = load(NEW_PAGE);
    for (const link of doc.querySelectorAll('a[href="/i/history"]')) link.removeAttribute('aria-current');
    const home = doc.createElement('a');
    home.setAttribute('href', '/i/history');
    doc.body.append(home);
    expect(checkPage(doc).column).toBe(false);
  });
});

describe('watchHealth', () => {
  const broken: PageCheck = { client: 'unknown', column: false, posts: 0, captured: NO_CAPTURES };
  const fine: PageCheck = { client: 'new', column: true, posts: 3, captured: NO_CAPTURES };

  it('reports a page that is understood at once, and stops', () => {
    vi.useFakeTimers();
    const check = vi.fn(() => fine);
    const onOk = vi.fn();
    const onBroken = vi.fn();
    watchHealth({ check, onOk, onBroken });
    expect(onOk).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(HEALTH_DEADLINE_MS * 2);
    expect(check).toHaveBeenCalledTimes(1);
    expect(onBroken).not.toHaveBeenCalled();
  });

  it('reports a page not understood by the deadline once, and a late recovery after it', () => {
    vi.useFakeTimers();
    let page = broken;
    const onOk = vi.fn();
    const onBroken = vi.fn();
    watchHealth({ check: () => page, onOk, onBroken, now: Date.now });
    vi.advanceTimersByTime(HEALTH_DEADLINE_MS - 1000);
    expect(onBroken).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);
    expect(onBroken).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20_000);
    expect(onBroken).toHaveBeenCalledTimes(1);
    expect(onOk).not.toHaveBeenCalled();
    page = fine;
    vi.advanceTimersByTime(5000);
    expect(onOk).toHaveBeenCalledTimes(1);
  });

  it('takes a check that throws as a page not understood, without throwing itself', () => {
    vi.useFakeTimers();
    const onBroken = vi.fn(() => {
      throw new Error('the notice failed');
    });
    expect(() =>
      watchHealth({
        check: () => {
          throw new Error('X changed');
        },
        onBroken,
      }),
    ).not.toThrow();
    expect(() => vi.advanceTimersByTime(HEALTH_DEADLINE_MS)).not.toThrow();
    expect(onBroken).toHaveBeenCalledTimes(1);
  });

  it('stops when asked', () => {
    vi.useFakeTimers();
    const check = vi.fn(() => broken);
    const onBroken = vi.fn();
    const stop = watchHealth({ check, onBroken });
    stop();
    vi.advanceTimersByTime(HEALTH_DEADLINE_MS * 2);
    expect(check).toHaveBeenCalledTimes(1);
    expect(onBroken).not.toHaveBeenCalled();
  });
});
