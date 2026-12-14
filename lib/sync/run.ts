import { browser } from 'wxt/browser';
import { db } from '../db';
import { touch } from '../repo';
import { getSettings } from '../settings';
import type { Bookmark, Category } from '../types';
import { type Base, fit, merge, type Plan } from './merge';
import { decodeState, encodeState, fromChunks, keyPrefix, STATE_LIMIT, toChunks } from './state';

const baseKey = (account: string) => `sync.${account}`;
type StoredBase = { state: string; local: Record<string, string[]> };

async function readBase(account: string): Promise<Base | null> {
  const stored = (await browser.storage.local.get(baseKey(account)))[baseKey(account)] as StoredBase | undefined;
  const state = stored ? decodeState(stored.state) : null;
  return stored && state ? { state, local: stored.local ?? {} } : null;
}

async function apply(plan: Plan): Promise<boolean> {
  const { putCats, dropCats, setPosts } = plan;
  if (putCats.length === 0 && dropCats.length === 0 && Object.keys(setPosts).length === 0) return false;
  await db.transaction('rw', db.bookmarks, db.categories, async () => {
    const pictures = new Map<string, string>();
    for (const { id, into } of dropCats) {
      const icon = (await db.categories.get(id))?.icon;
      if (into && icon?.startsWith('data:')) pictures.set(into, icon);
    }
    for (const c of putCats) {
      const existing = await db.categories.get(c.id);
      const picture = existing?.icon?.startsWith('data:') ? existing.icon : pictures.get(c.id);
      const icon = picture ?? (c.icon || undefined);
      const { icon: _old, ...rest }: Category = existing ?? { id: c.id, name: c.name, order: c.order, createdAt: Date.now() };
      await db.categories.put({ ...rest, name: c.name, order: c.order, ...(icon ? { icon } : {}) });
    }
    for (const [id, { c, ai }] of Object.entries(setPosts)) {
      const patch: Partial<Bookmark> = { categoryIds: c, categorySource: c.length === 0 ? null : ai ? 'ai' : 'manual' };
      await db.bookmarks.update(id, patch);
    }
    for (const { id } of dropCats) {
      for (const bookmark of await db.bookmarks.where('categoryIds').equals(id).toArray()) {
        const categoryIds = bookmark.categoryIds.filter((c) => c !== id);
        await db.bookmarks.update(bookmark.id, { categoryIds, ...(categoryIds.length === 0 ? { categorySource: null } : {}) });
      }
      await db.categories.delete(id);
    }
  });
  return true;
}

let writes = 0;

/**
 * Brings this computer's categories and the copy in Chrome sync together, both ways.
 * Runs inside `withAccount`, against that account's archive.
 */
export async function syncCategories(account: string): Promise<void> {
  if (!(await getSettings()).syncCategories) return;
  const items = await browser.storage.sync.get(null);
  const text = fromChunks(account, items);
  // Part of a write from another computer has arrived and the rest is on its way.
  if (text === undefined) return;
  const remote = text === null ? null : decodeState(text);

  const [categories, bookmarks, deleted] = await Promise.all([db.categories.toArray(), db.bookmarks.toArray(), db.deletedCategories.toArray()]);
  const plan = merge(
    {
      cats: categories,
      posts: Object.fromEntries(bookmarks.map((b) => [b.id, { c: b.categoryIds, ai: b.categorySource === 'ai' }])),
      deleted: Object.fromEntries(deleted.map((d) => [d.id, d.at])),
    },
    await readBase(account),
    remote,
    Date.now(),
  );
  const next = fit(plan.next, STATE_LIMIT);
  const nextText = encodeState(next);

  if (await apply(plan)) touch('bookmarks', 'categories');
  await db.deletedCategories.bulkDelete(deleted.map((d) => d.id));
  await browser.storage.local.set({ [baseKey(account)]: { state: nextText, local: plan.local } satisfies StoredBase });

  if (nextText === text) return;
  const chunks = toChunks(account, nextText, `${Date.now().toString(36)}${(writes++).toString(36)}`);
  const stale = Object.keys(items).filter((key) => key.startsWith(keyPrefix(account)) && !(key in chunks));
  await browser.storage.sync.set(chunks);
  if (stale.length > 0) await browser.storage.sync.remove(stale);
}
