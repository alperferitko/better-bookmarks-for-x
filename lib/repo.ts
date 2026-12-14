import { db } from './db';
import type { Bookmark, Category, TableName, Tweet } from './types';

// --- change notifications -------------------------------------------------

type Listener = (tables: TableName[]) => void;
const listeners = new Set<Listener>();

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function changed(...tables: TableName[]): void {
  for (const listener of listeners) listener(tables);
  if (tables.includes('categories')) filed();
}

const filingListeners = new Set<() => void>();

/** Runs `listener` when categories change or a post is filed differently: what sync cares about. */
export function onFiling(listener: () => void): () => void {
  filingListeners.add(listener);
  return () => filingListeners.delete(listener);
}

function filed(): void {
  for (const listener of filingListeners) listener();
}

/** Tells every open view that something it shows has changed. */
export const touch = changed;

// --- helpers --------------------------------------------------------------

/** Comparison form of a category name: case and spacing do not make a new category. */
export function normalizeName(name: string): string {
  return name
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/̇/g, ''); // "İ".toLowerCase() leaves a combining dot behind
}

function displayName(name: string): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) throw new Error('Category name is empty');
  return clean;
}

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  for (const raw of tags) {
    const tag = raw.trim().replace(/^#+/, '').trim().toLowerCase();
    if (tag) seen.add(tag);
  }
  return [...seen];
}

function midpoint(before: number | undefined, after: number | undefined): number {
  if (before !== undefined && after !== undefined) return (before + after) / 2;
  if (before !== undefined) return before + 1;
  if (after !== undefined) return after - 1;
  return 0;
}

/** Tracks the top and bottom `order` while a batch is written. */
class OrderBook {
  private min = 0;
  private max = 0;
  private empty = true;

  constructor(bookmarks: Pick<Bookmark, 'order'>[]) {
    for (const b of bookmarks) this.note(b.order);
  }

  private note(order: number): void {
    if (this.empty) {
      this.min = this.max = order;
      this.empty = false;
    } else {
      this.min = Math.min(this.min, order);
      this.max = Math.max(this.max, order);
    }
  }

  top(): number {
    const order = this.empty ? 0 : this.min - 1;
    this.note(order);
    return order;
  }

  bottom(): number {
    const order = this.empty ? 0 : this.max + 1;
    this.note(order);
    return order;
  }
}

// --- bookmarks ------------------------------------------------------------

/**
 * When the posts of one page of X's bookmark list that the archive does not
 * have yet were saved, judged by where X lists them: X's list is newest first
 * and complete, so a new post goes right between the posts around it there.
 *
 * - Above the first known post of the first page: newer than everything, on top.
 *   These are bookmarks made elsewhere, such as on the phone.
 * - Between two known posts: between their times.
 * - Under a known post with none below it on the page: just under it.
 * - A page with no known post at all: on top for the first page, else (an
 *   import reaching further back) under everything.
 *
 * `page` is in X's order; `known` gives the save time of the posts the archive has.
 */
export function listSavedAt(
  page: string[],
  known: (id: string) => number | undefined,
  first: boolean,
  bounds: { newest: number; oldest: number; now: number },
): Map<string, number> {
  const result = new Map<string, number>();
  let top = Math.max(bounds.now, bounds.newest + 1);
  let bottom = bounds.oldest;
  let i = 0;
  while (i < page.length) {
    if (known(page[i]!) !== undefined) {
      i += 1;
      continue;
    }
    // A run of new posts, with the known posts just above and just below it.
    let end = i;
    while (end < page.length && known(page[end]!) === undefined) end += 1;
    const run = page.slice(i, end);
    const above = i > 0 ? known(page[i - 1]!) : undefined;
    const below = end < page.length ? known(page[end]!) : undefined;
    const k = run.length;
    run.forEach((id, n) => {
      let at: number;
      if (above !== undefined && below !== undefined && above > below) at = above - ((above - below) * (n + 1)) / (k + 1);
      else if (above !== undefined) at = above - (n + 1) / (k + 1);
      else if (first) at = top + (k - n);
      else if (below !== undefined) at = below + (k - n) / (k + 1);
      else at = bottom - (n + 1);
      result.set(id, at);
    });
    if (above === undefined && first) top += k + 1;
    if (above === undefined && below === undefined && !first) bottom -= k;
    i = end;
  }
  return result;
}

export async function upsertBookmarks(
  tweets: Tweet[],
  /** `list`: a page of X's bookmark list, placed by listSavedAt; `first` for its first page. */
  opts: { position: 'top' | 'bottom' | 'list'; first?: boolean; categoryId?: string; revive?: boolean },
): Promise<{ added: string[] }> {
  const added: string[] = [];
  if (tweets.length === 0) return { added };
  /** Something a view shows other than counts changed. */
  let touched = false;
  /** A post went into a category. */
  let refiled = false;

  await db.transaction('rw', db.bookmarks, db.removed, async () => {
    // Bookmarks the user deleted here stay deleted, unless they bookmark them again on X.
    const ids = tweets.map((t) => t.id);
    if (opts.revive) await db.removed.bulkDelete(ids);
    const removed = new Set(opts.revive ? [] : (await db.removed.bulkGet(ids)).filter((r) => r !== undefined).map((r) => r.id));
    const all = await db.bookmarks.toArray();
    const existing = new Map(all.map((b) => [b.id, b]));
    const orders = new OrderBook(all);
    let newest = all.reduce((max, b) => Math.max(max, b.savedAt), 0);
    let oldest = all.reduce((min, b) => Math.min(min, b.savedAt), Date.now() + 1);

    // X's first page is the newest part of the list, in order. A post it lists above another that
    // the archive has as newer was put too low (an older version put bookmarks made on the phone
    // at the very end): it is moved up to where X has it.
    if (opts.position === 'list' && opts.first) {
      let floor = -Infinity;
      for (const tweet of [...tweets].reverse()) {
        const current = existing.get(tweet.id);
        if (!current || removed.has(tweet.id)) continue;
        if (current.savedAt <= floor) {
          const moved = { ...current, savedAt: floor + 1 };
          existing.set(tweet.id, moved);
          await db.bookmarks.update(tweet.id, { savedAt: moved.savedAt });
          newest = Math.max(newest, moved.savedAt);
          touched = true;
        }
        floor = existing.get(tweet.id)!.savedAt;
      }
    }
    const listed =
      opts.position === 'list'
        ? listSavedAt(
            tweets.filter((t) => !removed.has(t.id)).map((t) => t.id),
            (id) => existing.get(id)?.savedAt,
            opts.first ?? false,
            { newest, oldest, now: Date.now() },
          )
        : null;
    /** Posts of a list page that go above everything there was. */
    const onTop = (id: string) => listed !== null && (listed.get(id) ?? 0) > newest;
    // Places in a category's own order: top ones are handed out last-to-first, so the first tweet ends up on top.
    const orderOf = new Map<string, number>();
    if (listed) {
      for (const tweet of [...tweets].reverse()) if (listed.has(tweet.id) && onTop(tweet.id)) orderOf.set(tweet.id, orders.top());
      for (const tweet of tweets) if (listed.has(tweet.id) && !onTop(tweet.id)) orderOf.set(tweet.id, orders.bottom());
    }

    // "top" batches are written last-to-first so the first tweet ends up on top.
    const batch = opts.position === 'top' ? [...tweets].reverse() : tweets;
    for (const tweet of batch) {
      if (removed.has(tweet.id)) continue;
      const current = existing.get(tweet.id);
      if (current) {
        const next: Bookmark = { ...current, ...tweet, incomplete: false, removedOnX: false };
        if (opts.categoryId !== undefined) {
          if (!current.categoryIds.includes(opts.categoryId)) {
            next.categoryIds = [...current.categoryIds, opts.categoryId];
            next.order = orders.top();
            refiled = true;
          }
          next.categorySource = 'manual';
        }
        existing.set(tweet.id, next);
        // Seeing a post again usually brings nothing new: then nothing is written and no view reloads.
        // New counts alone are written, but are not worth reloading every open view for.
        const { stats: _was, ...before } = current;
        const { stats: _now, ...after } = next;
        if (JSON.stringify(before) !== JSON.stringify(after)) touched = true;
        else if (JSON.stringify(current.stats) === JSON.stringify(next.stats)) continue;
        await db.bookmarks.put(next);
        continue;
      }

      const categoryIds = opts.categoryId === undefined ? [] : [opts.categoryId];
      const savedAt = listed?.get(tweet.id) ?? (opts.position === 'top' ? Math.max(Date.now(), newest + 1) : oldest - 1);
      newest = Math.max(newest, savedAt);
      oldest = Math.min(oldest, savedAt);
      const bookmark: Bookmark = {
        ...tweet,
        thread: [],
        savedAt,
        categoryIds,
        categorySource: categoryIds.length === 0 ? null : 'manual',
        tags: [],
        manualTags: [],
        pinned: false,
        order: orderOf.get(tweet.id) ?? (opts.position === 'top' ? orders.top() : orders.bottom()),
        tagStatus: 'pending',
        removedOnX: false,
        incomplete: false,
      };
      existing.set(tweet.id, bookmark);
      await db.bookmarks.put(bookmark);
      added.push(tweet.id);
      if (categoryIds.length > 0) refiled = true;
    }
  });

  if (opts.position === 'top') added.reverse();
  if (touched || added.length > 0) changed('bookmarks');
  if (refiled) filed();
  return { added };
}

/** Records a bookmark whose content has not been seen yet. */
export async function addIncomplete(tweetId: string): Promise<void> {
  if (await db.bookmarks.get(tweetId)) return;
  const placeholder: Tweet = {
    id: tweetId,
    url: `https://x.com/i/status/${tweetId}`,
    author: { id: '', name: '', handle: '', avatarUrl: '' },
    text: '',
    createdAt: 0,
    media: [],
    conversationId: tweetId,
  };
  await upsertBookmarks([placeholder], { position: 'top', revive: true });
  await db.bookmarks.update(tweetId, { incomplete: true });
  changed('bookmarks');
}

async function patch(id: string, changes: Partial<Bookmark>): Promise<void> {
  if ((await db.bookmarks.update(id, changes)) > 0) changed('bookmarks');
}

/** Keeps the follow-up posts seen when the user opened a post; opening it again with nothing new writes nothing. */
export async function setThread(tweetId: string, thread: Tweet[]): Promise<void> {
  const bookmark = await db.bookmarks.get(tweetId);
  if (!bookmark || JSON.stringify(bookmark.thread) === JSON.stringify(thread)) return;
  await patch(tweetId, { thread });
}
export const markRemovedOnX = (tweetId: string) => patch(tweetId, { removedOnX: true });
export const setPinned = (id: string, pinned: boolean) => patch(id, { pinned });

/** Records that the user liked a post here, or took the like back, and moves the count with it. */
export const setLiked = (id: string, liked: boolean) => setReaction(id, 'liked', 'likes', liked);

/** The same for a repost. */
export const setReposted = (id: string, reposted: boolean) => setReaction(id, 'reposted', 'reposts', reposted);

async function setReaction(id: string, flag: 'liked' | 'reposted', count: 'likes' | 'reposts', on: boolean): Promise<void> {
  const bookmark = await db.bookmarks.get(id);
  if (!bookmark?.stats || Boolean(bookmark.stats[flag]) === on) return;
  const { [flag]: _was, ...stats } = bookmark.stats;
  await patch(id, { stats: { ...stats, [count]: Math.max(0, stats[count] + (on ? 1 : -1)), ...(on ? { [flag]: true } : {}) } });
}

export async function setTagStatus(ids: string[], tagStatus: Bookmark['tagStatus']): Promise<void> {
  if (ids.length === 0) return;
  await db.bookmarks.where('id').anyOf(ids).modify({ tagStatus });
  changed('bookmarks');
}

/** How far the automatic tagging has got. */
export async function tagProgress(): Promise<{ pending: number; done: number }> {
  const result = { pending: 0, done: 0 };
  await db.bookmarks.each((b) => {
    if (b.tagStatus === 'pending' && !b.incomplete) result.pending += 1;
    else if (b.tagStatus === 'done') result.done += 1;
  });
  return result;
}

export async function listBookmarks(filter: { categoryId?: string | null; tag?: string } = {}): Promise<Bookmark[]> {
  let bookmarks = await db.bookmarks.toArray();
  const { categoryId, tag } = filter;
  // `null` asks for the bookmarks that are in no category.
  if (categoryId === null) bookmarks = bookmarks.filter((b) => b.categoryIds.length === 0);
  else if (categoryId !== undefined) bookmarks = bookmarks.filter((b) => b.categoryIds.includes(categoryId));
  if (tag !== undefined) bookmarks = bookmarks.filter((b) => b.tags.includes(tag));
  // One category has a manual order; the combined view is newest first.
  const byPosition =
    categoryId !== undefined
      ? (a: Bookmark, b: Bookmark) => a.order - b.order
      : (a: Bookmark, b: Bookmark) => b.savedAt - a.savedAt;
  return bookmarks.sort((a, b) => Number(b.pinned) - Number(a.pinned) || byPosition(a, b));
}

/**
 * Files bookmarks under a category, keeping the categories they already have.
 * Their place is left alone: the order is shared by every view, so moving a post
 * up for the new category would move it in the one it is being looked at in too.
 */
export async function addToCategory(ids: string[], categoryId: string, source: 'manual' | 'ai'): Promise<void> {
  let wrote = false;
  for (const id of ids) {
    const bookmark = await db.bookmarks.get(id);
    if (!bookmark) continue;
    // A bookmark that already sits in a category is never filed automatically.
    if (source === 'ai' && bookmark.categoryIds.length > 0) continue;
    if (bookmark.categoryIds.includes(categoryId)) {
      if (source === 'manual' && bookmark.categorySource !== 'manual') {
        await db.bookmarks.update(id, { categorySource: 'manual' });
        wrote = true;
      }
      continue;
    }
    await db.bookmarks.update(id, {
      categoryIds: [...bookmark.categoryIds, categoryId],
      categorySource: source === 'manual' ? 'manual' : (bookmark.categorySource ?? 'ai'),
    });
    wrote = true;
  }
  if (wrote) {
    changed('bookmarks');
    filed();
  }
  if (wrote && source === 'manual') await bumpCategory(categoryId);
}

/** The category the user filed something in last goes to the top of the list: the next post usually goes there too. */
export async function bumpCategory(id: string): Promise<void> {
  const categories = await db.categories.toArray();
  const category = categories.find((c) => c.id === id);
  if (!category) return;
  const top = Math.min(...categories.map((c) => c.order));
  await db.categories.update(id, { usedAt: Date.now(), ...(category.order > top || categories.filter((c) => c.order === top).length > 1 ? { order: top - 1 } : {}) });
  changed('categories');
}

/** A category this new, or filed into this recently, is left alone even while empty: it is about to be filled. */
const FRESH_MS = 10 * 60_000;
/** An empty category that was never filled is closed once it is this old. */
const UNUSED_MS = 86_400_000;

/** Closes the categories among these that no longer hold any post. */
async function dropIfEmpty(categoryIds: Iterable<string>, olderThan = FRESH_MS): Promise<void> {
  let dropped = false;
  for (const id of new Set(categoryIds)) {
    const category = await db.categories.get(id);
    if (!category || Date.now() - category.createdAt < olderThan) continue;
    if ((await db.bookmarks.where('categoryIds').equals(id).count()) > 0) continue;
    await db.categories.delete(id);
    dropped = true;
  }
  if (dropped) changed('categories');
}

/** Closes every category that has been empty for a while, such as one emptied before this rule existed. */
export async function pruneEmptyCategories(): Promise<void> {
  await dropIfEmpty((await db.categories.toArray()).map((c) => c.id), UNUSED_MS);
}

export async function removeFromCategory(ids: string[], categoryId: string): Promise<void> {
  let wrote = false;
  for (const id of ids) {
    const bookmark = await db.bookmarks.get(id);
    if (!bookmark?.categoryIds.includes(categoryId)) continue;
    const categoryIds = bookmark.categoryIds.filter((c) => c !== categoryId);
    await db.bookmarks.update(id, { categoryIds, ...(categoryIds.length === 0 ? { categorySource: null } : {}) });
    wrote = true;
  }
  if (wrote) {
    changed('bookmarks');
    filed();
  }
  // A category whose last post was taken out closes.
  if (wrote) await dropIfEmpty([categoryId]);
}

export async function reorder(id: string, beforeId: string | null, afterId: string | null): Promise<void> {
  const before = beforeId ? await db.bookmarks.get(beforeId) : undefined;
  const after = afterId ? await db.bookmarks.get(afterId) : undefined;
  await patch(id, { order: midpoint(before?.order, after?.order) });
}

export async function setTags(id: string, tags: string[], by: 'manual' | 'ai'): Promise<void> {
  const bookmark = await db.bookmarks.get(id);
  if (!bookmark) return;
  const clean = normalizeTags(tags);
  if (by === 'manual') await patch(id, { tags: clean, manualTags: clean });
  else await patch(id, { tags: normalizeTags([...bookmark.manualTags, ...clean]) });
}

/** Removes a bookmark from the archive and remembers that, so it does not reappear on the next capture. */
export async function deleteBookmark(id: string): Promise<void> {
  const categoryIds = (await db.bookmarks.get(id))?.categoryIds ?? [];
  await db.transaction('rw', db.bookmarks, db.removed, async () => {
    await db.bookmarks.delete(id);
    await db.removed.put({ id });
  });
  changed('bookmarks');
  await dropIfEmpty(categoryIds);
}

// --- categories -----------------------------------------------------------

export async function listCategories(): Promise<Category[]> {
  const last = (c: Category) => (c.name === 'NSFW' ? 1 : 0);
  return (await db.categories.toArray()).sort((a, b) => last(a) - last(b) || a.order - b.order);
}

/** Creates a category, or returns the existing one with the same name. */
export async function createCategory(name: string, xFolderId?: string): Promise<Category> {
  const clean = displayName(name);
  const categories = await listCategories();
  const existing = categories.find((c) => normalizeName(c.name) === normalizeName(clean));
  if (existing) {
    if (xFolderId === undefined || existing.xFolderId === xFolderId) return existing;
    const merged = { ...existing, xFolderId };
    await db.categories.put(merged);
    changed('categories');
    return merged;
  }
  const category: Category = {
    id: crypto.randomUUID(),
    name: clean,
    // A folder from X keeps X's order; one the user makes goes to the top, where it is about to be used.
    order: categories.length === 0 ? 0 : xFolderId !== undefined ? Math.max(...categories.map((c) => c.order)) + 1 : Math.min(...categories.map((c) => c.order)) - 1,
    createdAt: Date.now(),
    ...(xFolderId !== undefined ? { xFolderId } : {}),
  };
  await db.categories.put(category);
  changed('categories');
  return category;
}

export async function renameCategory(id: string, name: string): Promise<void> {
  const clean = displayName(name);
  const clash = (await listCategories()).find((c) => c.id !== id && normalizeName(c.name) === normalizeName(clean));
  if (clash) throw new Error('A category with this name already exists');
  if ((await db.categories.update(id, { name: clean })) > 0) changed('categories');
}

const MAX_ICON_LENGTH = 40_000;

/** Sets a category's icon: an emoji or a small picture as a data URL. `null` clears it. */
export async function setCategoryIcon(id: string, icon: string | null): Promise<void> {
  const category = await db.categories.get(id);
  if (!category) return;
  const { icon: _old, ...rest } = category;
  if (icon === null || icon === '') {
    await db.categories.put(rest);
  } else {
    const picture = icon.startsWith('data:image/');
    if (icon.length > MAX_ICON_LENGTH || (!picture && [...icon].length > 8)) throw new Error('Icon is not valid');
    await db.categories.put({ ...rest, icon });
  }
  changed('categories');
}

export async function deleteCategory(id: string): Promise<void> {
  await db.transaction('rw', db.bookmarks, db.categories, db.deletedCategories, async () => {
    const members = await db.bookmarks.where('categoryIds').equals(id).toArray();
    for (const bookmark of members) {
      const categoryIds = bookmark.categoryIds.filter((c) => c !== id);
      await db.bookmarks.update(bookmark.id, { categoryIds, ...(categoryIds.length === 0 ? { categorySource: null } : {}) });
    }
    await db.categories.delete(id);
    // Unlike one that closed because it was empty, a deleted category is deleted on the user's other computers too.
    await db.deletedCategories.put({ id, at: Date.now() });
  });
  changed('bookmarks', 'categories');
}

export async function reorderCategory(id: string, beforeId: string | null, afterId: string | null): Promise<void> {
  const before = beforeId ? await db.categories.get(beforeId) : undefined;
  const after = afterId ? await db.categories.get(afterId) : undefined;
  if ((await db.categories.update(id, { order: midpoint(before?.order, after?.order) })) > 0) changed('categories');
}

export async function counts(): Promise<{ all: number; inbox: number; byCategory: Record<string, number> }> {
  const result = { all: 0, inbox: 0, byCategory: {} as Record<string, number> };
  await db.bookmarks.each((b) => {
    result.all += 1;
    if (b.categoryIds.length === 0) result.inbox += 1;
    for (const id of b.categoryIds) result.byCategory[id] = (result.byCategory[id] ?? 0) + 1;
  });
  return result;
}
