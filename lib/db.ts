import Dexie, { type Table } from 'dexie';
import type { Bookmark, Category } from './types';

/**
 * The archive. It lives in the extension's own storage, not in x.com's: X's
 * scripts cannot read it and clearing X's site data does not erase it.
 */
class RafDatabase extends Dexie {
  bookmarks!: Table<Bookmark, string>;
  categories!: Table<Category, string>;
  /** Bookmarks the user deleted from the archive, so a later capture does not bring them back. */
  removed!: Table<{ id: string }, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      bookmarks: 'id, categoryId, tagStatus, *tags',
      categories: 'id',
    });
    this.version(2).stores({ removed: 'id' });
    // A bookmark can sit in several categories.
    this.version(3)
      .stores({ bookmarks: 'id, *categoryIds, tagStatus, *tags' })
      .upgrade((tx) =>
        tx
          .table('bookmarks')
          .toCollection()
          .modify((bookmark: Record<string, unknown>) => {
            bookmark.categoryIds = typeof bookmark.categoryId === 'string' ? [bookmark.categoryId] : [];
            delete bookmark.categoryId;
          }),
      );
  }
}

/** The archive made before accounts were told apart; it belongs to the first account seen. */
export const LEGACY_DATABASE = 'raf';

const open = new Map<string, RafDatabase>();

function database(name: string): RafDatabase {
  let found = open.get(name);
  if (!found) open.set(name, (found = new RafDatabase(name)));
  return found;
}

/** The archive of the X account being served right now. See `withAccount`. */
export let db = database(LEGACY_DATABASE);

export function useDatabase(name: string): void {
  db = database(name);
}
