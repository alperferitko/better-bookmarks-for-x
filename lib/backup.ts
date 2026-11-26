import { db } from './db';
import { touch } from './repo';
import { cleanShare, type SavedShare } from './share';
import type { Bookmark, Category } from './types';

// A backup is one file the user keeps: the archive, the categories and the
// shared lists they saved. Settings are left out, so the AI key never ends up
// in a file. Restoring adds to what is there and never deletes anything.

export const BACKUP_APP = 'better-bookmarks-for-x';

export type Backup = {
  app: typeof BACKUP_APP;
  version: 1;
  exportedAt: number;
  bookmarks: Bookmark[];
  categories: Category[];
  /** Posts deleted from the archive, so they stay deleted. */
  removed: string[];
  shared: SavedShare[];
};

export type Restored = { bookmarks: number; categories: number; shared: number };

export async function exportBackup(): Promise<Backup> {
  const [bookmarks, categories, removed, shared] = await Promise.all([db.bookmarks.toArray(), db.categories.toArray(), db.removed.toArray(), db.shared.toArray()]);
  return { app: BACKUP_APP, version: 1, exportedAt: Date.now(), bookmarks, categories, removed: removed.map((r) => r.id), shared };
}

const isText = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isPostId = (value: unknown): value is string => isText(value) && /^\d{1,20}$/.test(value);
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter(isText) : []);

/** A category from a file, or null when it is not one. Only its own fields are kept. */
function readCategory(raw: unknown): Category | null {
  const c = raw as Partial<Category> | null;
  if (!c || !isText(c.id) || !c.id || !isText(c.name) || !c.name.trim() || !isNumber(c.order)) return null;
  return {
    id: c.id,
    name: c.name.trim().slice(0, 60),
    order: c.order,
    createdAt: isNumber(c.createdAt) ? c.createdAt : Date.now(),
    ...(isNumber(c.usedAt) ? { usedAt: c.usedAt } : {}),
    ...(isText(c.xFolderId) ? { xFolderId: c.xFolderId } : {}),
    // An emoji, or a small picture the extension made itself.
    ...(isText(c.icon) && (c.icon.length <= 16 || /^data:image\/(webp|png|jpeg);base64,[\w+/=]+$/.test(c.icon)) ? { icon: c.icon } : {}),
  };
}

/** A bookmark from a file: it has to look like one the extension saved. */
function readBookmark(raw: unknown): Bookmark | null {
  const b = raw as Partial<Bookmark> | null;
  if (!b || !isPostId(b.id) || !isText(b.text) || !b.author || !isText(b.author.handle) || !Array.isArray(b.media)) return null;
  return {
    ...(b as Bookmark),
    thread: Array.isArray(b.thread) ? b.thread : [],
    savedAt: isNumber(b.savedAt) ? b.savedAt : Date.now(),
    categoryIds: texts(b.categoryIds),
    categorySource: b.categorySource === 'manual' || b.categorySource === 'ai' ? b.categorySource : null,
    tags: texts(b.tags),
    manualTags: texts(b.manualTags),
    pinned: b.pinned === true,
    order: isNumber(b.order) ? b.order : 0,
    tagStatus: b.tagStatus === 'done' || b.tagStatus === 'skipped' || b.tagStatus === 'error' ? b.tagStatus : 'pending',
    removedOnX: b.removedOnX === true,
    incomplete: b.incomplete === true,
  };
}

/** Throws when the file is not a backup of this extension. */
export async function importBackup(raw: unknown): Promise<Restored> {
  const file = raw as Partial<Backup> | null;
  if (!file || file.app !== BACKUP_APP || file.version !== 1) throw new Error('not a backup');

  const known = await db.categories.toArray();
  const byName = new Map(known.map((c) => [c.name.toLocaleLowerCase(), c]));
  const byId = new Map(known.map((c) => [c.id, c]));
  /** A category in the file becomes the one already here with the same id or name, or a new one. */
  const sameAs = new Map<string, string>();
  const newCategories: Category[] = [];
  for (const category of (Array.isArray(file.categories) ? file.categories : []).map(readCategory)) {
    if (!category) continue;
    const here = byId.get(category.id) ?? byName.get(category.name.toLocaleLowerCase());
    if (here) {
      sameAs.set(category.id, here.id);
      continue;
    }
    sameAs.set(category.id, category.id);
    byName.set(category.name.toLocaleLowerCase(), category);
    newCategories.push(category);
  }

  const incoming = (Array.isArray(file.bookmarks) ? file.bookmarks : []).map(readBookmark).filter((b): b is Bookmark => b !== null);
  const mine = new Map((await db.bookmarks.bulkGet(incoming.map((b) => b.id))).filter((b): b is Bookmark => b !== undefined).map((b) => [b.id, b]));
  const merged: Bookmark[] = [];
  let added = 0;
  for (const theirs of incoming) {
    const categoryIds = theirs.categoryIds.flatMap((id) => sameAs.get(id) ?? []);
    const here = mine.get(theirs.id);
    if (!here) {
      added++;
      merged.push({ ...theirs, categoryIds });
      continue;
    }
    // Already here: what the backup knows is added to it, nothing is taken away.
    merged.push({
      ...here,
      categoryIds: [...new Set([...here.categoryIds, ...categoryIds])],
      categorySource: here.categorySource === 'manual' || theirs.categorySource === 'manual' ? 'manual' : here.categorySource ?? theirs.categorySource,
      tags: [...new Set([...here.tags, ...theirs.tags])],
      manualTags: [...new Set([...here.manualTags, ...theirs.manualTags])],
      pinned: here.pinned || theirs.pinned,
    });
  }

  const shared = (Array.isArray(file.shared) ? file.shared : []).flatMap((raw): SavedShare[] => {
    const s = raw as Partial<SavedShare> | null;
    const clean = s ? cleanShare(s) : null;
    return clean && s && isText(s.id) && isText(s.payload) ? [{ ...clean, id: s.id, payload: s.payload, savedAt: isNumber(s.savedAt) ? s.savedAt : Date.now() }] : [];
  });
  const existingShared = new Set((await db.shared.bulkGet(shared.map((s) => s.id))).filter(Boolean).map((s) => s!.id));
  const addShared = shared.filter((s) => !existingShared.has(s.id));

  const restoredIds = new Set(merged.map((b) => b.id));
  const removed = texts(file.removed).filter((id) => isPostId(id) && !restoredIds.has(id) && !mine.has(id));

  await db.transaction('rw', [db.bookmarks, db.categories, db.removed, db.shared], async () => {
    await db.categories.bulkPut(newCategories);
    await db.bookmarks.bulkPut(merged);
    // A post in the backup was wanted when it was made, so an earlier delete here does not hide it.
    await db.removed.bulkDelete([...restoredIds]);
    await db.removed.bulkPut(removed.map((id) => ({ id })));
    await db.shared.bulkPut(addShared);
  });
  touch('bookmarks');
  touch('categories');
  return { bookmarks: added, categories: newCategories.length, shared: addShared.length };
}
