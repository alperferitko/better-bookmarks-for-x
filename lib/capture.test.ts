import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { handleCapture } from './capture';
import { db } from './db';
import { createCategory, deleteBookmark, listBookmarks, listCategories, addToCategory, removeFromCategory, upsertBookmarks } from './repo';
import { getSettings, setSettings } from './settings';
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
const inboxIds = async () => (await listBookmarks({ categoryId: null })).map((b) => b.id);

beforeEach(async () => {
  fakeBrowser.reset();
  await db.delete();
  await db.open();
});

describe('settings', () => {
  it('starts with safe defaults', async () => {
    expect(await getSettings()).toMatchObject({ provider: null, apiKey: null, autoTag: true, quickToast: true, classicView: false, columns: 2, tourDone: false });
  });
  it('remembers changes and keeps the rest', async () => {
    await setSettings({ columns: 3 });
    await setSettings({ classicView: true });
    expect(await getSettings()).toMatchObject({ columns: 3, classicView: true, quickToast: true });
  });
});

describe('handleCapture', () => {
  it('appends the bookmark list below what is already archived', async () => {
    await handleCapture({ kind: 'bookmarks', tweets: [tweet('a'), tweet('b')] });
    const result = await handleCapture({ kind: 'bookmarks', tweets: [tweet('b'), tweet('c')] });
    expect(await inboxIds()).toEqual(['a', 'b', 'c']);
    expect(result.added).toEqual(['c']);
  });

  it('puts a freshly bookmarked tweet on top', async () => {
    await handleCapture({ kind: 'bookmarks', tweets: [tweet('a')] });
    const result = await handleCapture({ kind: 'created', tweetId: 'b', tweet: tweet('b') });
    expect(await inboxIds()).toEqual(['b', 'a']);
    expect(result.added).toEqual(['b']);
  });

  it('records a bookmark whose content was not seen, and completes it later', async () => {
    await handleCapture({ kind: 'created', tweetId: 'a', tweet: null });
    expect(await get('a')).toMatchObject({ incomplete: true });
    const result = await handleCapture({ kind: 'bookmarks', tweets: [tweet('a')] });
    expect(await get('a')).toMatchObject({ incomplete: false, text: 'tweet a' });
    // Only now is there something to tag.
    expect(result.added).toEqual(['a']);
  });

  it('restores a bookmark the user deleted here when they bookmark it again on X', async () => {
    await handleCapture({ kind: 'bookmarks', tweets: [tweet('a')] });
    await deleteBookmark('a');
    await handleCapture({ kind: 'bookmarks', tweets: [tweet('a')] });
    expect(await inboxIds()).toEqual([]);
    await handleCapture({ kind: 'created', tweetId: 'a', tweet: tweet('a') });
    expect(await inboxIds()).toEqual(['a']);
  });

  it('takes a bookmark removed on X out of the archive and every category', async () => {
    await handleCapture({ kind: 'bookmarks', tweets: [tweet('a'), tweet('b')] });
    const design = await createCategory('design');
    await addToCategory(['a', 'b'], design.id, 'manual');
    await handleCapture({ kind: 'deleted', tweetId: 'a' });
    expect(await get('a')).toBeUndefined();
    expect((await get('b'))?.categoryIds).toEqual([design.id]);
    // Bookmarked again on X, it is back.
    await handleCapture({ kind: 'created', tweetId: 'a', tweet: tweet('a') });
    expect(await get('a')).toBeDefined();
  });

  it('turns the user’s X folders into categories without asking', async () => {
    await createCategory('design');
    await handleCapture({ kind: 'folders', folders: [{ id: '77', name: 'Design' }, { id: '78', name: 'Video' }] });
    const categories = await listCategories();
    expect(categories.map((c) => [c.name, c.xFolderId])).toEqual([
      ['design', '77'],
      ['Video', '78'],
    ]);
  });

  it('files the tweets of an X folder into its category', async () => {
    await handleCapture({ kind: 'folders', folders: [{ id: '77', name: 'Design' }] });
    const [design] = await listCategories();
    await handleCapture({ kind: 'bookmarks', tweets: [tweet('a')], folderId: '77' });
    expect(await get('a')).toMatchObject({ categoryIds: [design!.id], categorySource: 'manual' });
  });

  it('leaves folder tweets in the inbox while the folder is still unknown', async () => {
    await handleCapture({ kind: 'bookmarks', tweets: [tweet('a')], folderId: '99' });
    expect(await get('a')).toMatchObject({ categoryIds: [] });
  });

  it('files a tweet added to an X folder', async () => {
    await handleCapture({ kind: 'folders', folders: [{ id: '77', name: 'Design' }] });
    const [design] = await listCategories();
    await handleCapture({ kind: 'created', tweetId: 'a', tweet: tweet('a'), folderId: '77' });
    expect(await get('a')).toMatchObject({ categoryIds: [design!.id], categorySource: 'manual' });
  });

  it('applies a quick category choice to an archived bookmark', async () => {
    const cat = await createCategory('Design');
    await upsertBookmarks([tweet('a')], { position: 'top' });
    await handleCapture({ kind: 'assign', tweetId: 'a', categoryId: cat.id });
    expect(await get('a')).toMatchObject({ categoryIds: [cat.id], categorySource: 'manual' });
    // Remembered, so the small window lists this category first next time.
    expect((await listCategories()).find((c) => c.id === cat.id)!.usedAt).toBeGreaterThan(0);
  });

  it('applies a quick category choice that arrives before the bookmark itself', async () => {
    const cat = await createCategory('Design');
    await handleCapture({ kind: 'assign', tweetId: 'a', categoryId: cat.id });
    await handleCapture({ kind: 'created', tweetId: 'a', tweet: tweet('a') });
    expect(await get('a')).toMatchObject({ categoryIds: [cat.id], categorySource: 'manual' });
    // The choice is used once.
    await removeFromCategory(['a'], cat.id);
    await handleCapture({ kind: 'bookmarks', tweets: [tweet('a')] });
    expect(await get('a')).toMatchObject({ categoryIds: [] });
  });

  it('ignores a quick category choice for a category that no longer exists', async () => {
    await upsertBookmarks([tweet('a')], { position: 'top' });
    await handleCapture({ kind: 'assign', tweetId: 'a', categoryId: 'gone' });
    expect(await get('a')).toMatchObject({ categoryIds: [] });
  });

  it('stores a thread for an archived bookmark only', async () => {
    await upsertBookmarks([tweet('a')], { position: 'top' });
    await handleCapture({ kind: 'thread', tweetId: 'a', thread: [tweet('a2')] });
    await handleCapture({ kind: 'thread', tweetId: 'zzz', thread: [tweet('z2')] });
    expect((await get('a')).thread.map((t) => t.id)).toEqual(['a2']);
    expect(await db.bookmarks.count()).toBe(1);
  });

  it('records when capturing last worked and last failed', async () => {
    await handleCapture({ kind: 'health', operation: 'Bookmarks', ok: true, status: 200 });
    const afterOk = await getSettings();
    expect(afterOk.lastCaptureOk).toBeTypeOf('number');
    expect(afterOk.lastCaptureError).toBeNull();
    await handleCapture({ kind: 'health', operation: 'Bookmarks', ok: false, status: 200 });
    expect((await getSettings()).lastCaptureError).toBeTypeOf('number');
  });

  it('does not count a rate limit as broken capturing', async () => {
    await handleCapture({ kind: 'health', operation: 'Bookmarks', ok: false, status: 429 });
    expect((await getSettings()).lastCaptureError).toBeNull();
  });
});
