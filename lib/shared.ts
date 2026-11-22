import { db } from './db';
import { touch } from './repo';
import { decodeShare, type SavedShare, type SharedCategory, shareId, syndicationUrl, tweetFromSyndication } from './share';
import { createShort, fetchShort, longLinkVia, SHARE_SERVICE, shortId, shortLink } from './short';
import type { Tweet } from './types';

// Categories other people shared. Keeping one stores its link, nothing more:
// its posts do not become the user's bookmarks.

/** The most posts looked up in one go; the view asks for more as it needs them. */
export const SHARED_PAGE = 20;

export async function listShared(): Promise<SavedShare[]> {
  return (await db.shared.toArray()).sort((a, b) => a.savedAt - b.savedAt);
}

/** What a link holds: read from the link itself, or asked from the service when the link is a short one. */
export async function readShare(payload: string): Promise<SharedCategory | null> {
  if (typeof payload !== 'string') return null;
  const id = shortId(payload);
  return id ? fetchShort(id) : decodeShare(payload);
}

const TOKENS = 'shareTokens';

/**
 * Makes a short link for a category by storing it, as it is now, on the
 * project's service. The key to remove it again stays in this browser.
 * `null` when there is no service or it did not answer.
 */
export async function makeShortLink(category: SharedCategory): Promise<string | null> {
  if (!SHARE_SERVICE) return null;
  const made = await createShort(category);
  if (!made) return null;
  if (made.token) {
    const kept = ((await browser.storage.local.get(TOKENS))[TOKENS] ?? {}) as Record<string, string>;
    await browser.storage.local.set({ [TOKENS]: { ...kept, [made.id]: made.token } });
  }
  return shortLink(made.id, SHARE_SERVICE);
}

/** A link that carries the whole list in itself. It goes through the service's page when there is one, else straight to X. */
export const longLink = (payload: string, fallback: string): string => (SHARE_SERVICE ? longLinkVia(payload, SHARE_SERVICE) : fallback);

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
