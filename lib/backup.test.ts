import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { exportBackup, importBackup } from './backup';
import { db } from './db';
import { addToCategory, createCategory, deleteBookmark, listCategories, setPinned, upsertBookmarks } from './repo';
import { setSettings } from './settings';
import type { Tweet } from './types';

function tweet(id: string): Tweet {
  return {
    id,
    url: `https://x.com/someone/status/${id}`,
    author: { id: 'u1', name: 'Someone', handle: 'someone', avatarUrl: '' },
    text: `tweet ${id}`,
    createdAt: 1,
    media: [],
    conversationId: id,
  };
}

const get = async (id: string) => (await db.bookmarks.get(id))!;

beforeEach(async () => {
  fakeBrowser.reset();
  await db.delete();
  await db.open();
});

/** Everything as it would be in a browser where the extension was just installed. */
const freshBrowser = async () => {
  await db.delete();
  await db.open();
};

describe('backup', () => {
  it('brings back posts, categories, pins and tags in a new browser', async () => {
    await upsertBookmarks([tweet('11'), tweet('12')], { position: 'top' });
    const design = await createCategory('Design');
    await addToCategory(['11'], design.id, 'manual');
    await setPinned('12', true);
    const file = JSON.parse(JSON.stringify(await exportBackup()));

    await freshBrowser();
    expect(await importBackup(file)).toEqual({ bookmarks: 2, categories: 1, shared: 0 });
    expect((await listCategories()).map((c) => c.name)).toEqual(['Design']);
    expect((await get('11')).categoryIds).toEqual([design.id]);
    expect((await get('12')).pinned).toBe(true);
  });

  it('never puts the AI key in the file', async () => {
    await setSettings({ apiKey: 'sk-secret' });
    expect(JSON.stringify(await exportBackup())).not.toContain('sk-secret');
  });

  it('adds to what is there and takes nothing away', async () => {
    await upsertBookmarks([tweet('11')], { position: 'top' });
    const file = JSON.parse(JSON.stringify(await exportBackup()));
    await upsertBookmarks([tweet('13')], { position: 'top' });
    const video = await createCategory('Video');
    await addToCategory(['11'], video.id, 'manual');

    expect(await importBackup(file)).toEqual({ bookmarks: 0, categories: 0, shared: 0 });
    expect(await get('13')).toBeDefined();
    expect((await get('11')).categoryIds).toEqual([video.id]);
  });

  it('files into the category with the same name when it already exists here', async () => {
    await upsertBookmarks([tweet('11')], { position: 'top' });
    const old = await createCategory('Design');
    await addToCategory(['11'], old.id, 'manual');
    const file = JSON.parse(JSON.stringify(await exportBackup()));

    await freshBrowser();
    const here = await createCategory('design');
    await importBackup(file);
    expect((await listCategories()).map((c) => c.id)).toEqual([here.id]);
    expect((await get('11')).categoryIds).toEqual([here.id]);
  });

  it('keeps deleted posts deleted', async () => {
    await upsertBookmarks([tweet('11'), tweet('12')], { position: 'top' });
    await deleteBookmark('12');
    const file = JSON.parse(JSON.stringify(await exportBackup()));
    await freshBrowser();
    await importBackup(file);
    expect(await db.removed.get('12')).toBeDefined();
    expect(await db.bookmarks.get('12')).toBeUndefined();
  });

  it('refuses a file that is not a backup, and skips entries that are not posts', async () => {
    await expect(importBackup({ hello: 1 })).rejects.toThrow();
    await expect(importBackup(null)).rejects.toThrow();
    const file = { app: 'better-bookmarks-for-x', version: 1, exportedAt: 0, bookmarks: [{ id: 'x' }, { ...tweet('14'), categoryIds: [] }, 'junk'], categories: [{ id: 1 }], removed: [], shared: [] };
    expect(await importBackup(file)).toEqual({ bookmarks: 1, categories: 0, shared: 0 });
  });
});
