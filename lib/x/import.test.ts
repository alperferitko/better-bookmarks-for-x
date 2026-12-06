import { describe, expect, it } from 'vitest';
import { createImport, type ImportPage, QUIET_ROUNDS } from './import';

/** A fake X list: each scroll delivers the next scripted page, or nothing for `null`. */
function fakeList(script: (ImportPage | null)[]) {
  let onPage: ((page: ImportPage) => void) | null = null;
  const log = { scrolls: 0, nudges: 0, listening: false, pages: [] as number[] };
  const deps = {
    scroll: (nudge: boolean) => {
      log.scrolls += 1;
      if (nudge) log.nudges += 1;
      const page = script.shift();
      if (page) queueMicrotask(() => onPage?.(page));
    },
    listen: (cb: (page: ImportPage) => void) => {
      onPage = cb;
      log.listening = true;
      return () => {
        onPage = null;
        log.listening = false;
      };
    },
    // Time passes at once, but only after any page that is already on its way.
    wait: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
    onPages: (n: number) => log.pages.push(n),
  };
  return { deps, log };
}

const page = (over: Partial<ImportPage> = {}): ImportPage => ({ status: 200, empty: false, ids: [], ...over });

describe('import', () => {
  it('scrolls until X sends a page without bookmarks', async () => {
    const { deps, log } = fakeList([page(), page(), page({ empty: true })]);
    expect(await createImport(deps).run()).toBe('done');
    expect(log.pages).toEqual([1, 2]);
    expect(log.scrolls).toBe(3);
    expect(log.listening).toBe(false);
  });

  it('takes a few unanswered scrolls as the end of the list, nudging each time', async () => {
    const { deps, log } = fakeList([page()]);
    expect(await createImport(deps).run()).toBe('done');
    expect(log.scrolls).toBe(1 + QUIET_ROUNDS);
    expect(log.nudges).toBe(QUIET_ROUNDS - 1);
  });

  it('carries on after one slow answer', async () => {
    const { deps, log } = fakeList([page(), null, page(), page({ empty: true })]);
    expect(await createImport(deps).run()).toBe('done');
    expect(log.pages).toEqual([1, 2]);
  });

  it('catching up, stops at the first page with a post it already has', async () => {
    const { deps, log } = fakeList([page({ ids: ['9', '8'] }), page({ ids: ['7', '3'] }), page({ ids: ['2'] })]);
    const known = new Set(['3', '2']);
    expect(await createImport(deps).run({ known: (id) => known.has(id), maxPages: 10 })).toBe('done');
    expect(log.pages).toEqual([1, 2]);
  });

  it('catching up, stops after a few pages at most', async () => {
    const { deps, log } = fakeList([page({ ids: ['9'] }), page({ ids: ['8'] }), page({ ids: ['7'] })]);
    expect(await createImport(deps).run({ known: () => false, maxPages: 2 })).toBe('done');
    expect(log.pages).toEqual([1, 2]);
  });

  it('pauses when X refuses a page', async () => {
    const { deps, log } = fakeList([page(), page({ status: 429 })]);
    expect(await createImport(deps).run()).toBe('paused');
    expect(log.pages).toEqual([1]);
    expect(log.listening).toBe(false);
  });

  it('stops when asked to', async () => {
    const { deps } = fakeList(Array.from({ length: 50 }, () => page()));
    const job = createImport({
      ...deps,
      onPages: (n) => {
        if (n === 2) job.stop();
      },
    });
    expect(await job.run()).toBe('stopped');
  });
});
