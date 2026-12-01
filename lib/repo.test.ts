import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  addIncomplete,
  counts,
  createCategory,
  deleteBookmark,
  deleteCategory,
  listBookmarks,
  listCategories,
  markRemovedOnX,
  addToCategory,
  removeFromCategory,
  normalizeName,
  pruneEmptyCategories,
  renameCategory,
  setCategoryIcon,
  reorder,
  reorderCategory,
  setLiked,
  setReposted,
  setPinned,
  setTags,
  setThread,
  subscribe,
  upsertBookmarks,
} from './repo';
import type { Tweet } from './types';

function tweet(id: string, over: Partial<Tweet> = {}): Tweet {
  return {
    id,
    url: `https://x.com/someone/status/${id}`,
    author: { id: 'u1', name: 'Someone', handle: 'someone', avatarUrl: 'https://pbs.twimg.com/a.jpg' },
    text: `tweet ${id}`,
    createdAt: 1_700_000_000_000,
    media: [],
    conversationId: id,
    ...over,
  };
}

const ids = async (filter: Parameters<typeof listBookmarks>[0] = {}) => (await listBookmarks(filter)).map((b) => b.id);
const get = async (id: string) => (await db.bookmarks.get(id))!;

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('upsertBookmarks', () => {
  it('puts a new bookmark saved with "top" first', async () => {
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await upsertBookmarks([tweet('b')], { position: 'top' });
    expect(await ids({ categoryId: null })).toEqual(['b', 'a']);
    expect(await ids()).toEqual(['b', 'a']);
  });

  it('keeps list order when several bookmarks are appended at the bottom', async () => {
    await upsertBookmarks([tweet('a'), tweet('b')], { position: 'bottom' });
    await upsertBookmarks([tweet('c'), tweet('d')], { position: 'bottom' });
    expect(await ids({ categoryId: null })).toEqual(['a', 'b', 'c', 'd']);
    expect(await ids()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('reports only newly added ids', async () => {
    await upsertBookmarks([tweet('a')], { position: 'top' });
    expect(await upsertBookmarks([tweet('a'), tweet('b')], { position: 'bottom' })).toEqual({ added: ['b'] });
  });

  it('refreshes content but keeps the user state of a bookmark captured again', async () => {
    const cat = await createCategory('Design');
    await upsertBookmarks([tweet('a'), tweet('b')], { position: 'bottom' });
    await addToCategory(['a'], cat.id, 'manual');
    await setPinned('a', true);
    await setTags('a', ['hero'], 'manual');
    const before = await get('a');

    const result = await upsertBookmarks([tweet('a', { text: 'edited' })], { position: 'top' });

    const after = await get('a');
    expect(result.added).toEqual([]);
    expect(after.text).toBe('edited');
    expect(after).toMatchObject({
      categoryIds: [cat.id],
      categorySource: 'manual',
      order: before.order,
      pinned: true,
      tags: ['hero'],
      savedAt: before.savedAt,
    });
    expect(await db.bookmarks.count()).toBe(2);
  });

  it('completes a bookmark that was first known only by id', async () => {
    await addIncomplete('a');
    expect((await get('a')).incomplete).toBe(true);
    const result = await upsertBookmarks([tweet('a')], { position: 'bottom' });
    expect(result.added).toEqual([]);
    expect(await get('a')).toMatchObject({ incomplete: false, text: 'tweet a' });
  });

  it('never lets a partly read copy replace a fully read one', async () => {
    await upsertBookmarks([tweet('1', { text: 'full', stats: { replies: 1, reposts: 2, likes: 3, bookmarks: 4, views: 5 } })], { position: 'top' });
    await upsertBookmarks([tweet('1', { text: 'partial', partial: true })], { position: 'top' });
    const [kept] = await listBookmarks({});
    expect(kept!.text).toBe('full');
    expect(kept!.stats?.likes).toBe(3);
    expect(kept!.partial).toBeUndefined();
  });

  it('completes a partly read bookmark with the next full copy', async () => {
    const added = await upsertBookmarks([tweet('1', { text: 'partial', partial: true })], { position: 'top' });
    expect(added.added).toEqual(['1']);
    expect((await listBookmarks({}))[0]!.partial).toBe(true);
    await upsertBookmarks([tweet('1', { text: 'full' })], { position: 'top' });
    const [done] = await listBookmarks({});
    expect(done!.text).toBe('full');
    expect(done!.partial).toBeUndefined();
  });

  it('files a new bookmark into the given category as a manual placement', async () => {
    const cat = await createCategory('Folder');
    await upsertBookmarks([tweet('a')], { position: 'bottom', categoryId: cat.id });
    expect(await get('a')).toMatchObject({ categoryIds: [cat.id], categorySource: 'manual' });
  });

  it('adds an existing bookmark to the given category and keeps the ones it has', async () => {
    const folder = await createCategory('Folder');
    const mine = await createCategory('Mine');
    await upsertBookmarks([tweet('a'), tweet('b')], { position: 'bottom' });
    await addToCategory(['b'], mine.id, 'manual');

    await upsertBookmarks([tweet('a'), tweet('b')], { position: 'bottom', categoryId: folder.id });

    expect((await get('a')).categoryIds).toEqual([folder.id]);
    expect((await get('b')).categoryIds).toEqual([mine.id, folder.id]);
  });

  it('lets a bookmark sit in several categories and counts it in each', async () => {
    const design = await createCategory('Design');
    const video = await createCategory('Video');
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await addToCategory(['a'], design.id, 'manual');
    await addToCategory(['a'], video.id, 'manual');
    expect(await ids({ categoryId: design.id })).toEqual(['a']);
    expect(await ids({ categoryId: video.id })).toEqual(['a']);
    expect(await ids({ categoryId: null })).toEqual([]);
    expect(await counts()).toMatchObject({ all: 1, inbox: 0, byCategory: { [design.id]: 1, [video.id]: 1 } });
    await removeFromCategory(['a'], design.id);
    expect((await get('a')).categoryIds).toEqual([video.id]);
    expect(await get('a')).toMatchObject({ categorySource: 'manual' });
  });

  it('stores and clears a category icon, and refuses an oversized one', async () => {
    const cat = await createCategory('Design');
    await setCategoryIcon(cat.id, '🎨');
    expect((await listCategories())[0]!.icon).toBe('🎨');
    await expect(setCategoryIcon(cat.id, 'not an emoji at all')).rejects.toThrow();
    await setCategoryIcon(cat.id, null);
    expect((await listCategories())[0]!.icon).toBeUndefined();
  });
});

describe('ordering and pinning', () => {
  it('moves a bookmark between two neighbours', async () => {
    await upsertBookmarks([tweet('a'), tweet('b'), tweet('c')], { position: 'bottom' });
    await reorder('c', 'a', 'b');
    expect(await ids({ categoryId: null })).toEqual(['a', 'c', 'b']);
  });

  it('moves a bookmark to the very top and bottom', async () => {
    await upsertBookmarks([tweet('a'), tweet('b'), tweet('c')], { position: 'bottom' });
    await reorder('c', null, 'a');
    expect(await ids({ categoryId: null })).toEqual(['c', 'a', 'b']);
    await reorder('c', 'b', null);
    expect(await ids({ categoryId: null })).toEqual(['a', 'b', 'c']);
  });

  it('lists pinned bookmarks first', async () => {
    await upsertBookmarks([tweet('a'), tweet('b'), tweet('c')], { position: 'bottom' });
    await setPinned('c', true);
    expect(await ids({ categoryId: null })).toEqual(['c', 'a', 'b']);
    expect(await ids()).toEqual(['c', 'a', 'b']);
  });
});

describe('addToCategory', () => {
  it('files a bookmark without moving it, in this category or any other', async () => {
    const design = await createCategory('Design');
    const video = await createCategory('Video');
    await upsertBookmarks([tweet('a'), tweet('b'), tweet('c')], { position: 'bottom' });
    await addToCategory(['a', 'b', 'c'], design.id, 'manual');
    await addToCategory(['c'], video.id, 'manual');
    expect(await ids({ categoryId: design.id })).toEqual(['a', 'b', 'c']);
    expect(await ids()).toEqual(['a', 'b', 'c']);
    expect(await ids({ categoryId: null })).toEqual([]);
  });

  it('records an automatic placement as "ai"', async () => {
    const cat = await createCategory('Design');
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await addToCategory(['a'], cat.id, 'ai');
    expect(await get('a')).toMatchObject({ categoryIds: [cat.id], categorySource: 'ai' });
  });

  it('never lets an automatic move touch a bookmark that already has a category', async () => {
    const design = await createCategory('Design');
    const video = await createCategory('Video');
    await upsertBookmarks([tweet('a'), tweet('b')], { position: 'bottom' });
    await addToCategory(['a'], design.id, 'manual');
    await addToCategory(['b'], design.id, 'ai');

    await addToCategory(['a', 'b'], video.id, 'ai');

    expect((await get('a')).categoryIds).toEqual([design.id]);
    expect((await get('b')).categoryIds).toEqual([design.id]);
  });

  it('clears the source when the user moves a bookmark back to the inbox', async () => {
    const cat = await createCategory('Design');
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await addToCategory(['a'], cat.id, 'manual');
    await removeFromCategory(['a'], cat.id);
    expect(await get('a')).toMatchObject({ categoryIds: [], categorySource: null });
  });
});

describe('tags', () => {
  it('normalises tags', async () => {
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await setTags('a', ['#Hero ', 'hero', '', 'Grid'], 'manual');
    expect((await get('a')).tags).toEqual(['hero', 'grid']);
  });

  it('adds automatic tags without dropping the ones the user chose', async () => {
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await setTags('a', ['mine'], 'manual');
    await setTags('a', ['auto', 'mine'], 'ai');
    expect(await get('a')).toMatchObject({ tags: ['mine', 'auto'], manualTags: ['mine'] });
  });

  it('filters by tag', async () => {
    await upsertBookmarks([tweet('a'), tweet('b')], { position: 'bottom' });
    await setTags('b', ['hero'], 'manual');
    expect(await ids({ tag: 'hero' })).toEqual(['b']);
  });
});

describe('categories', () => {
  it('treats names that differ only by case and spacing as one category', async () => {
    const first = await createCategory('Site Tasarımı');
    const second = await createCategory('  site  tasarımı ');
    expect(second.id).toBe(first.id);
    expect(await listCategories()).toHaveLength(1);
    expect(first.name).toBe('Site Tasarımı');
  });

  it('rejects an empty name', async () => {
    await expect(createCategory('   ')).rejects.toThrow();
  });

  it('remembers the X folder a category came from, also when merging by name', async () => {
    await createCategory('Design');
    const merged = await createCategory('design', 'folder-1');
    expect(merged.xFolderId).toBe('folder-1');
    expect((await listCategories())[0]!.xFolderId).toBe('folder-1');
  });

  it('refuses to rename onto another category', async () => {
    const a = await createCategory('Design');
    await createCategory('Video');
    await expect(renameCategory(a.id, ' video ')).rejects.toThrow();
    await renameCategory(a.id, 'Web Design');
    expect((await listCategories()).map((c) => c.name)).toEqual(['Video', 'Web Design']);
  });

  it('returns the contents of a deleted category to the inbox with their tags', async () => {
    const cat = await createCategory('Design');
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await addToCategory(['a'], cat.id, 'manual');
    await setTags('a', ['hero'], 'manual');

    await deleteCategory(cat.id);

    expect(await listCategories()).toEqual([]);
    expect(await get('a')).toMatchObject({ categoryIds: [], categorySource: null, tags: ['hero'] });
  });

  it('puts a new category, and the one filed in last, at the top', async () => {
    const a = await createCategory('A');
    await createCategory('B');
    await upsertBookmarks([tweet('p')], { position: 'top' });
    expect((await listCategories()).map((x) => x.name)).toEqual(['B', 'A']);
    await addToCategory(['p'], a.id, 'manual');
    expect((await listCategories()).map((x) => x.name)).toEqual(['A', 'B']);
  });

  it('reorders categories', async () => {
    const a = await createCategory('A');
    const b = await createCategory('B');
    const c = await createCategory('C');
    // Newest first: C, B, A. A goes between C and B.
    await reorderCategory(a.id, c.id, b.id);
    expect((await listCategories()).map((x) => x.name)).toEqual(['C', 'A', 'B']);
  });

  it('counts bookmarks per view', async () => {
    const cat = await createCategory('Design');
    await upsertBookmarks([tweet('a'), tweet('b'), tweet('c')], { position: 'bottom' });
    await addToCategory(['a'], cat.id, 'manual');
    expect(await counts()).toEqual({ all: 3, inbox: 2, byCategory: { [cat.id]: 1 } });
  });
});

describe('other writes', () => {
  it('keeps a bookmark that was removed on X and marks it', async () => {
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await markRemovedOnX('a');
    expect((await get('a')).removedOnX).toBe(true);
  });

  it('clears the removed mark when the bookmark shows up on X again', async () => {
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await markRemovedOnX('a');
    await upsertBookmarks([tweet('a')], { position: 'top' });
    expect((await get('a')).removedOnX).toBe(false);
  });

  it('stores a thread only for archived bookmarks', async () => {
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await setThread('a', [tweet('a2')]);
    await setThread('missing', [tweet('x')]);
    expect((await get('a')).thread.map((t) => t.id)).toEqual(['a2']);
    expect(await db.bookmarks.count()).toBe(1);
  });

  it('deletes a bookmark from the archive', async () => {
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await deleteBookmark('a');
    expect(await ids()).toEqual([]);
  });

  it('does not bring a deleted bookmark back when the list is captured again', async () => {
    await upsertBookmarks([tweet('a'), tweet('b')], { position: 'bottom' });
    await deleteBookmark('a');
    const result = await upsertBookmarks([tweet('a'), tweet('b'), tweet('c')], { position: 'bottom' });
    expect(result.added).toEqual(['c']);
    expect(await ids()).toEqual(['b', 'c']);
  });

  it('brings a deleted bookmark back when the user bookmarks it again', async () => {
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await deleteBookmark('a');
    const result = await upsertBookmarks([tweet('a')], { position: 'top', revive: true });
    expect(result.added).toEqual(['a']);
    expect(await ids()).toEqual(['a']);
    // ...and it stays from then on.
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    expect(await ids()).toEqual(['a']);
  });

  it('records an id-only bookmark again after the user deleted and re-bookmarked it', async () => {
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await deleteBookmark('a');
    await addIncomplete('a');
    expect(await ids()).toEqual(['a']);
  });

  it('ignores writes to bookmarks that do not exist', async () => {
    await expect(setPinned('nope', true)).resolves.toBeUndefined();
    await expect(markRemovedOnX('nope')).resolves.toBeUndefined();
    await expect(reorder('nope', null, null)).resolves.toBeUndefined();
    expect(await db.bookmarks.count()).toBe(0);
  });

  it('tells subscribers which tables changed', async () => {
    const seen: string[][] = [];
    const stop = subscribe((tables) => seen.push(tables));
    await createCategory('Design');
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    stop();
    await upsertBookmarks([tweet('b')], { position: 'bottom' });
    expect(seen).toEqual([['categories'], ['bookmarks']]);
  });
});

describe('normalizeName', () => {
  it('trims, collapses spaces and lower-cases', () => {
    expect(normalizeName('  Site   Tasarımı ')).toBe('site tasarımı');
    expect(normalizeName('İstanbul')).toBe(normalizeName('istanbul'));
  });
});

describe('setLiked', () => {
  const stats = { replies: 0, reposts: 0, likes: 10, bookmarks: 0, views: null };

  it('remembers a like and moves the count with it, once', async () => {
    await upsertBookmarks([tweet('a', { stats })], { position: 'bottom' });
    await setLiked('a', true);
    await setLiked('a', true);
    expect((await db.bookmarks.get('a'))!.stats).toMatchObject({ likes: 11, liked: true });
    await setLiked('a', false);
    const after = (await db.bookmarks.get('a'))!.stats!;
    expect(after.likes).toBe(10);
    expect(after.liked).toBeUndefined();
  });

  it('does the same for a repost', async () => {
    await upsertBookmarks([tweet('a', { stats: { ...stats, reposts: 2 } })], { position: 'bottom' });
    await setReposted('a', true);
    expect((await db.bookmarks.get('a'))!.stats).toMatchObject({ reposts: 3, reposted: true, likes: 10 });
    await setReposted('a', false);
    expect((await db.bookmarks.get('a'))!.stats!.reposts).toBe(2);
  });

  it('ignores a post it does not know', async () => {
    await expect(setLiked('nope', true)).resolves.toBeUndefined();
  });
});

describe('the category for adult content', () => {
  it('is always listed last, whenever it was made', async () => {
    await createCategory('NSFW');
    await createCategory('Design');
    await createCategory('Later');
    const names = (await listCategories()).map((c) => c.name);
    expect(names).toHaveLength(3);
    expect(names.at(-1)).toBe('NSFW');
  });
});

describe('a category left empty', () => {
  const age = (id: string, ms: number) => db.categories.update(id, { createdAt: Date.now() - ms });

  it('closes when its last post is taken out or deleted', async () => {
    const travel = await createCategory('Travel');
    const food = await createCategory('Food');
    await upsertBookmarks([tweet('a'), tweet('b')], { position: 'top' });
    await addToCategory(['a'], travel.id, 'manual');
    await addToCategory(['b'], food.id, 'manual');
    await age(travel.id, 60 * 60_000);
    await age(food.id, 60 * 60_000);
    await removeFromCategory(['a'], travel.id);
    await deleteBookmark('b');
    expect(await listCategories()).toEqual([]);
  });

  it('stays while it still holds a post, or while it is new', async () => {
    const travel = await createCategory('Travel');
    await upsertBookmarks([tweet('a'), tweet('b')], { position: 'top' });
    await addToCategory(['a', 'b'], travel.id, 'manual');
    await age(travel.id, 60 * 60_000);
    await removeFromCategory(['a'], travel.id);
    expect((await listCategories()).map((c) => c.name)).toEqual(['Travel']);

    // Just made, then emptied again at once: kept, it is about to be filled.
    const fresh = await createCategory('Fresh');
    await addToCategory(['a'], fresh.id, 'manual');
    await removeFromCategory(['a'], fresh.id);
    expect((await listCategories()).map((c) => c.name)).toContain('Fresh');
  });

  it('left empty from before is closed after a day', async () => {
    const old = await createCategory('Old');
    const today = await createCategory('Today');
    await age(old.id, 2 * 86_400_000);
    await pruneEmptyCategories();
    expect((await listCategories()).map((c) => c.name)).toEqual(['Today']);
  });
});
