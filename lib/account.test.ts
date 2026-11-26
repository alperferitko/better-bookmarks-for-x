import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { accountFromCookie, withAccount } from './account';
import { db } from './db';
import { createCategory, deleteBookmark, listBookmarks, listCategories, upsertBookmarks } from './repo';
import type { Tweet } from './types';

const tweet = (id: string): Tweet => ({
  id,
  url: `https://x.com/u/status/${id}`,
  author: { id: 'u', name: 'U', handle: 'u', avatarUrl: '' },
  text: id,
  createdAt: 0,
  media: [],
  conversationId: id,
});

const ids = async () => (await listBookmarks()).map((b) => b.id);

beforeEach(() => fakeBrowser.reset());

describe('accountFromCookie', () => {
  it('reads the signed-in account from X’s cookie', () => {
    expect(accountFromCookie('guest_id=v1%3A1; twid=u%3D1234567890; ct0=abc')).toBe('1234567890');
    expect(accountFromCookie('twid="u=42"')).toBe('42');
  });
  it('finds no account when nobody is signed in', () => {
    expect(accountFromCookie('')).toBeNull();
    expect(accountFromCookie('guest_id=1; nottwid=u%3D5')).toBeNull();
    expect(accountFromCookie('twid=garbage')).toBeNull();
  });
});

describe('withAccount', () => {
  it('keeps each account’s bookmarks, categories and removals apart', async () => {
    await withAccount('101', async () => {
      await upsertBookmarks([tweet('a'), tweet('b')], { position: 'bottom' });
      await createCategory('Design');
      await deleteBookmark('b');
    });
    await withAccount('202', async () => {
      expect(await ids()).toEqual([]);
      expect(await listCategories()).toEqual([]);
      // A post the other account removed is not hidden from this one.
      await upsertBookmarks([tweet('b')], { position: 'bottom' });
      expect(await ids()).toEqual(['b']);
    });
    await withAccount('101', async () => {
      expect(await ids()).toEqual(['a']);
      expect((await listCategories()).map((c) => c.name)).toEqual(['Design']);
    });
  });

  it('gives the archive made before accounts were told apart to the first account seen', async () => {
    await withAccount('303', async () => expect(db.name).toBe('bbx'));
    await withAccount('404', async () => expect(db.name).toBe('bbx-404'));
    await withAccount('303', async () => expect(db.name).toBe('bbx'));
  });

  it('does one piece of work at a time, so accounts cannot interleave', async () => {
    const seen: string[] = [];
    const slow = withAccount('505', async () => {
      await new Promise((r) => setTimeout(r, 20));
      seen.push(db.name);
    });
    const fast = withAccount('606', async () => void seen.push(db.name));
    await Promise.all([slow, fast]);
    expect(new Set(seen).size).toBe(2);
    expect(seen[0]).not.toBe(seen[1]);
  });

  it('refuses to touch any archive without a real account', async () => {
    await expect(withAccount(null, async () => 1)).rejects.toThrow();
    await expect(withAccount('../bbx', async () => 1)).rejects.toThrow();
    await expect(withAccount(101, async () => 1)).rejects.toThrow();
  });
});
