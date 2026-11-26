import { db } from './db';
import { touch } from './repo';
import { decodeShare, type SavedShare, type SharedCategory, shareId, syndicationUrl, tweetFromSyndication } from './share';
import type { Tweet } from './types';

// Categories other people shared. Keeping one stores its link, nothing more:
// its posts do not become the user's bookmarks.

/** The most posts looked up in one go; the view asks for more as it needs them. */
export const SHARED_PAGE = 20;

export async function listShared(): Promise<SavedShare[]> {
  return (await db.shared.toArray()).sort((a, b) => a.savedAt - b.savedAt);
}

/** What a link holds, read from the link itself: nothing is asked of any server. */
export async function readShare(payload: string): Promise<SharedCategory | null> {
  if (typeof payload !== 'string') return null;
  return decodeShare(payload);
}


/** Short links are gone; the keys this browser kept for them are forgotten. */
export const forgetShortLinks = () => browser.storage.local.remove('shareTokens');

/** Keeps a shared category in the user's list. The link is read again here; what the page says about it is not trusted. */
export async function saveShared(payload: string): Promise<SavedShare | null> {
  const category = await readShare(payload);
  if (!category) return null;
  const id = shareId(payload);
  const saved: SavedShare = { ...category, id, payload, savedAt: (await db.shared.get(id))?.savedAt ?? Date.now() };
  await db.shared.put(saved);
  touch('categories');
  return saved;
}

export async function removeShared(id: string): Promise<void> {
  await db.shared.delete(id);
  touch('categories');
}

type Fetch = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/**
 * The content of shared posts, in the order asked. A post the user has
 * bookmarked themselves comes from their archive; the rest are read from X's
 * public "embedded post" service, which needs no login, and kept for next time.
 */
export async function sharedPosts(ids: string[], get: Fetch = (url) => fetch(url, { credentials: 'omit' })): Promise<{ posts: Tweet[]; missing: string[] }> {
  const wanted = [...new Set(ids.filter((id) => typeof id === 'string' && /^\d{1,20}$/.test(id)))].slice(0, SHARED_PAGE);
  const [own, kept] = await Promise.all([db.bookmarks.bulkGet(wanted), db.sharedPosts.bulkGet(wanted)]);
  const found = new Map<string, Tweet>();
  wanted.forEach((id, i) => {
    const mine = own[i];
    const known = mine && !mine.incomplete ? mine : kept[i];
    if (known) found.set(id, known);
  });
  const fresh: Tweet[] = [];
  await Promise.all(
    wanted
      .filter((id) => !found.has(id))
      .map(async (id) => {
        try {
          const response = await get(syndicationUrl(id));
          const tweet = response.ok ? tweetFromSyndication(await response.json()) : null;
          if (tweet && tweet.id === id) {
            found.set(id, tweet);
            fresh.push(tweet);
          }
        } catch {
          // Unreachable or unreadable: reported as missing.
        }
      }),
  );
  if (fresh.length > 0) await db.sharedPosts.bulkPut(fresh);
  return { posts: wanted.flatMap((id) => found.get(id) ?? []), missing: wanted.filter((id) => !found.has(id)) };
}
