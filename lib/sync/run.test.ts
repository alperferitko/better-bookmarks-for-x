import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { db } from '../db';
import { addToCategory, createCategory, deleteCategory, listCategories, setCategoryIcon, upsertBookmarks } from '../repo';
import { setSettings } from '../settings';
import type { Tweet } from '../types';
import { syncCategories } from './run';

const ACCOUNT = '123';

function tweet(id: string): Tweet {
  return { id, url: `https://x.com/someone/status/${id}`, author: { id: 'u1', name: 'Someone', handle: 'someone', avatarUrl: '' }, text: id, createdAt: 1, media: [], conversationId: id };
}

const get = async (id: string) => (await db.bookmarks.get(id))!;

/** Another computer: the same Chrome sync storage, but its own archive and its own local storage. */
async function otherComputer() {
  const sync = await browser.storage.sync.get(null);
  fakeBrowser.reset();
  await browser.storage.sync.set(sync);
  await db.delete();
  await db.open();
}

beforeEach(async () => {
  fakeBrowser.reset();
  await db.delete();
  await db.open();
});

describe('syncCategories', () => {
  it('files posts on the other computer the way they were filed here', async () => {
    await upsertBookmarks([tweet('11'), tweet('12')], { position: 'top' });
    const games = await createCategory('Games');
    await setCategoryIcon(games.id, '🎮');
    await addToCategory(['11'], games.id, 'manual');
    await syncCategories(ACCOUNT);
    expect(Object.keys(await browser.storage.sync.get(null))).toEqual(['bbx.123.0']);

    await otherComputer();
    await upsertBookmarks([tweet('11'), tweet('12')], { position: 'top' });
    await syncCategories(ACCOUNT);
    const [category] = await listCategories();
    expect(category).toMatchObject({ id: games.id, name: 'Games', icon: '🎮' });
    expect((await get('11')).categoryIds).toEqual([games.id]);
    expect((await get('11')).categorySource).toBe('manual');
    expect((await get('12')).categoryIds).toEqual([]);
  });

  it('brings a deletion back to the first computer', async () => {
    await upsertBookmarks([tweet('11')], { position: 'top' });
    const games = await createCategory('Games');
    await addToCategory(['11'], games.id, 'manual');
    await syncCategories(ACCOUNT);
    const firstLocal = await browser.storage.local.get(null);

    await otherComputer();
    await upsertBookmarks([tweet('11')], { position: 'top' });
    await syncCategories(ACCOUNT);
    await deleteCategory(games.id);
    await syncCategories(ACCOUNT);
    expect(await db.deletedCategories.count()).toBe(0);

    // back on the first computer
    const sync = await browser.storage.sync.get(null);
    fakeBrowser.reset();
    await browser.storage.sync.set(sync);
    await browser.storage.local.set(firstLocal);
    await db.delete();
    await db.open();
    await upsertBookmarks([tweet('11')], { position: 'top' });
    await addToCategory(['11'], (await db.categories.put({ id: games.id, name: 'Games', order: 0, createdAt: 1 }), games.id), 'manual');
    await syncCategories(ACCOUNT);
    expect(await listCategories()).toEqual([]);
    expect((await get('11')).categoryIds).toEqual([]);
  });

  it('does nothing when the user turned it off', async () => {
    await setSettings({ syncCategories: false });
    await upsertBookmarks([tweet('11')], { position: 'top' });
    await addToCategory(['11'], (await createCategory('Games')).id, 'manual');
    await syncCategories(ACCOUNT);
    expect(await browser.storage.sync.get(null)).toEqual({});
  });
});
