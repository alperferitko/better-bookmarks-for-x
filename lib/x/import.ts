/**
 * Brings every bookmark into the archive by doing what a person would do:
 * scrolling X's own bookmark list to its end. X loads the list a page at a
 * time as it is scrolled, and the interceptor copies each page as it arrives.
 * No request of our own is made, so this needs no token and no login.
 */

/** One page of X's bookmark list, as far as the import cares. */
export type ImportPage = { status: number; empty: boolean; /** The posts on the page, in X's order. */ ids: string[] };

/**
 * A shorter run, to catch up with bookmarks made elsewhere (on the phone):
 * it ends at the first page with a post that `known` already has, or after
 * `maxPages` pages.
 */
export type CatchUp = { known: (id: string) => boolean; maxPages: number };

/** done: the end of the list. paused: X asked us to slow down. stopped: the user, or leaving the page. */
export type ImportOutcome = 'done' | 'paused' | 'stopped';

export type ImportDeps = {
  /** Scrolls X's list to its end; `nudge` wiggles it first, for when X did not react. */
  scroll: (nudge: boolean) => void;
  /** Calls back for every page of bookmarks X loads; returns how to stop listening. */
  listen: (onPage: (page: ImportPage) => void) => () => void;
  wait: (ms: number) => Promise<void>;
  onPages?: (pages: number) => void;
};

/** How long X gets to answer one scroll. */
export const PAGE_WAIT_MS = 5000;
/** A breath between pages, so X is asked no faster than a quick reader would. */
export const PAGE_GAP_MS = 400;
/** This many scrolls in a row without an answer means the list has ended. */
export const QUIET_ROUNDS = 3;

export function createImport({ scroll, listen, wait, onPages }: ImportDeps) {
  let stopped = false;
  let wake: (() => void) | null = null;

  return {
    async run(catchUp?: CatchUp): Promise<ImportOutcome> {
      stopped = false;
      const queue: ImportPage[] = [];
      const stopListening = listen((page) => {
        queue.push(page);
        wake?.();
      });
      try {
        let pages = 0;
        let quiet = 0;
        while (!stopped) {
          scroll(quiet > 0);
          if (queue.length === 0) {
            // Whichever comes first: a page from X, a stop, or the time running out.
            await Promise.race([new Promise<void>((resolve) => (wake = resolve)), wait(PAGE_WAIT_MS)]);
            wake = null;
          }
          if (stopped) break;
          const page = queue.shift();
          if (!page) {
            if (++quiet >= QUIET_ROUNDS) return 'done';
            continue;
          }
          if (page.status !== 200) return 'paused';
          if (page.empty) return 'done';
          quiet = 0;
          onPages?.(++pages);
          if (catchUp && (page.ids.some(catchUp.known) || pages >= catchUp.maxPages)) return 'done';
          await wait(PAGE_GAP_MS);
        }
        return 'stopped';
      } finally {
        stopListening();
      }
    },
    stop(): void {
      stopped = true;
      wake?.();
    },
  };
}
