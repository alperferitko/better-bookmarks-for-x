import type { Tweet } from '@/lib/types';
import { graphqlRequest, isFirstPage } from './endpoints';

/**
 * The user's likes, as X's History page loads them (its Likes tab), so the
 * view can show them in its own grid. They are only shown, never stored: the
 * list is what X has sent since the page was loaded.
 *
 * The old client asks for them with `Likes`, the new one with `likesQuery`.
 */
const LIKES_NAMES = new Set(['Likes', 'likesQuery']);

/** For one of X's requests for the likes: whether it asks for the first page. Null for any other request. */
export function likesPage(url: string): { first: boolean } | null {
  const request = graphqlRequest(url);
  return request && LIKES_NAMES.has(request.name) ? { first: isFirstPage(url) } : null;
}

export type LikesFeed = {
  /** In X's order, newest like first. */
  readonly tweets: readonly Tweet[];
  /** X sent a page with nothing new on it: the list is complete. */
  readonly done: boolean;
  /** How many pages X has sent; a page with nothing new still counts. */
  readonly pages: number;
  add(tweets: Tweet[], first: boolean): void;
  /** Marks a post on the list as (no longer) liked or reposted, once X has taken the user's press. */
  react(id: string, kind: 'liked' | 'reposted', on: boolean): void;
  subscribe(listener: () => void): () => void;
};

export function createLikesFeed(): LikesFeed {
  let tweets: Tweet[] = [];
  let done = false;
  let pages = 0;
  const listeners = new Set<() => void>();
  const changed = () => {
    for (const listener of listeners) listener();
  };
  return {
    get tweets() {
      return tweets;
    },
    get done() {
      return done;
    },
    get pages() {
      return pages;
    },
    add(page, first) {
      // A first page starts the list again: X sends it whenever it loads the tab afresh.
      const known = first ? new Set<string>() : new Set(tweets.map((t) => t.id));
      const added = page.filter((t) => !known.has(t.id) && known.add(t.id));
      tweets = first ? added : [...tweets, ...added];
      done = added.length === 0;
      pages = first ? 1 : pages + 1;
      changed();
    },
    react(id, kind, on) {
      const count = kind === 'liked' ? 'likes' : 'reposts';
      tweets = tweets.map((t) => {
        if (t.id !== id || !t.stats || Boolean(t.stats[kind]) === on) return t;
        return { ...t, stats: { ...t.stats, [kind]: on, [count]: Math.max(0, t.stats[count] + (on ? 1 : -1)) } };
      });
      changed();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
