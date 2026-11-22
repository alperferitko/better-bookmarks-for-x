import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { listBookmarks, upsertBookmarks } from './repo';
import { encodeShare, syndicationUrl } from './share';
import { listShared, removeShared, saveShared, sharedPosts } from './shared';
import type { Tweet } from './types';

const tweet = (id: string, text = `post ${id}`): Tweet => ({
  id,
  url: `https://x.com/u/status/${id}`,
  author: { id: 'u', name: 'U', handle: 'u', avatarUrl: '' },
  text,
  createdAt: 0,
  media: [],
  conversationId: id,
});

const answer = (id: string) => ({ __typename: 'Tweet', id_str: id, text: `public ${id}`, user: { screen_name: 'someone', name: 'Some One' } });

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

describe('saved shared categories', () => {
  it('keeps the link, once, without touching the user’s own bookmarks', async () => {
    const payload = await encodeShare({ name: 'Design', by: { handle: 'someone', name: 'Some One' }, ids: ['11', '12'] });
    const saved = (await saveShared(payload))!;
    await saveShared(payload);
    expect(await listShared()).toEqual([saved]);
    expect(saved).toMatchObject({ name: 'Design', ids: ['11', '12'], by: { handle: 'someone', name: 'Some One' }, payload });
    expect(await listBookmarks()).toEqual([]);
    await removeShared(saved.id);
    expect(await listShared()).toEqual([]);
  });

  it('refuses a link it cannot read', async () => {
    expect(await saveShared('garbage-garbage')).toBeNull();
    expect(await listShared()).toEqual([]);
  });
});

describe('shared posts', () => {
  it('uses the user’s own copy, asks X’s public service for the rest and remembers the answers', async () => {
    await upsertBookmarks([tweet('11', 'mine')], { position: 'bottom' });
    const asked: string[] = [];
    const get = async (url: string) => {
      asked.push(url);
      const id = new URL(url).searchParams.get('id')!;
      return id === '13' ? { ok: false, json: async () => ({}) } : { ok: true, json: async () => answer(id) };
    };
    const first = await sharedPosts(['12', '11', '13', 'nope'], get);
    expect(first.posts.map((p) => [p.id, p.text])).toEqual([
      ['12', 'public 12'],
      ['11', 'mine'],
    ]);
    expect(first.missing).toEqual(['13']);
    expect(asked.sort()).toEqual([syndicationUrl('12'), syndicationUrl('13')].sort());

    asked.length = 0;
    await sharedPosts(['12'], get);
    expect(asked).toEqual([]);
    // Looking at someone's list never adds to the user's bookmarks.
    expect((await listBookmarks()).map((b) => b.id)).toEqual(['11']);
  });

  it('does not accept an answer about a different post', async () => {
    const result = await sharedPosts(['12'], async () => ({ ok: true, json: async () => answer('99') }));
    expect(result).toEqual({ posts: [], missing: ['12'] });
  });
});
