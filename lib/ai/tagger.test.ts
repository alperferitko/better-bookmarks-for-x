import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { db } from '../db';
import { addToCategory, createCategory, listBookmarks, listCategories, tagProgress, upsertBookmarks } from '../repo';
import { getSettings, setSettings } from '../settings';
import type { Tweet } from '../types';
import { AiError, type AiRequest, readResults, userMessage } from './prompt';
import { BATCH, type Classify, createTagger, isConnected, PARALLEL, testConnection } from './tagger';

const tweet = (id: string, text = `post ${id}`): Tweet => ({
  id,
  url: `https://x.com/u/status/${id}`,
  author: { id: 'u', name: 'U', handle: 'u', avatarUrl: '' },
  text,
  createdAt: 0,
  media: [],
  conversationId: id,
});

const scope = <T>(_account: unknown, work: () => Promise<T>) => work();
const connect = () => setSettings({ provider: 'anthropic', apiKey: 'key', language: 'tr' });
const byId = async () => new Map((await listBookmarks()).map((b) => [b.id, b]));

beforeEach(async () => {
  fakeBrowser.reset();
  await Promise.all(db.tables.map((table) => table.clear()));
});

describe('readResults', () => {
  it('keeps only answers for the posts that were asked about, once each', () => {
    const answer = { results: [{ id: 'a', tags: ['x'], category: 'C' }, { id: 'zz', tags: [], category: '' }, { id: 'a', tags: ['y'], category: 'D' }] };
    expect(readResults(answer, ['a', 'b'])).toEqual([{ id: 'a', tags: ['x'], category: 'C' }]);
  });
  it('reads JSON wrapped in a code fence and cleans the strings', () => {
    const text = '```json\n{"results":[{"id":"a","tags":[" one ",2,"","t2","t3","t4","t5"],"category":"  Web   design "}]}\n```';
    expect(readResults(text, ['a'])).toEqual([{ id: 'a', tags: ['one', 't2', 't3', 't4'], category: 'Web design' }]);
  });
  it('refuses an answer that is not the expected shape', () => {
    expect(() => readResults('hello', ['a'])).toThrow(AiError);
    expect(() => readResults({ nope: 1 }, ['a'])).toThrow(AiError);
  });
});

describe('userMessage', () => {
  it('sends the post text, cut to size, the categories and the language', () => {
    const message = JSON.parse(userMessage({ language: 'tr', categories: ['Design'], posts: [{ id: 'a', author: 'U', text: 'x'.repeat(2000) }] }));
    expect(message.language).toBe('tr');
    expect(message.existing_categories).toEqual(['Design']);
    expect(message.posts[0].text).toHaveLength(600);
  });
});

describe('isConnected', () => {
  it('needs a provider and a key, or a custom address', async () => {
    const base = await getSettings();
    expect(isConnected(base)).toBe(false);
    expect(isConnected({ ...base, provider: 'openai' })).toBe(false);
    expect(isConnected({ ...base, provider: 'openai', apiKey: 'k' })).toBe(true);
    expect(isConnected({ ...base, provider: 'custom', customBaseUrl: 'http://localhost:11434/v1' })).toBe(true);
  });
});

describe('tagger', () => {
  it('does nothing and sends nothing when no AI service is connected', async () => {
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    let calls = 0;
    await createTagger(scope, async () => (calls++, [])).start('1');
    expect(calls).toBe(0);
    expect((await tagProgress()).pending).toBe(1);
  });

  it('does nothing when automatic tagging is switched off', async () => {
    await connect();
    await setSettings({ autoTag: false });
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    let calls = 0;
    await createTagger(scope, async () => (calls++, [])).start('1');
    expect(calls).toBe(0);
  });

  it('tags posts, files them and creates the categories it needs', async () => {
    await connect();
    await createCategory('Design');
    await upsertBookmarks([tweet('a'), tweet('b')], { position: 'bottom' });
    const seen: AiRequest[] = [];
    const run: Classify = async (_settings, request) => {
      seen.push(request);
      return [
        { id: 'a', tags: ['Fonts'], category: 'design' },
        { id: 'b', tags: ['rust'], category: 'Programming' },
      ];
    };
    await createTagger(scope, run).start('1');
    expect(seen).toHaveLength(1);
    expect(seen[0]!.language).toBe('tr');
    expect(seen[0]!.categories).toEqual(['Design']);
    const categories = await listCategories();
    expect(categories.map((c) => c.name)).toEqual(['Programming', 'Design']);
    const posts = await byId();
    expect(posts.get('a')!.categoryIds).toEqual([categories[1]!.id]);
    expect(posts.get('b')!.categoryIds).toEqual([categories[0]!.id]);
    expect(posts.get('a')!.tagStatus).toBe('done');
    expect(await tagProgress()).toEqual({ pending: 0, done: 2 });
  });

  it('never moves a post the user already filed', async () => {
    await connect();
    const mine = await createCategory('Mine');
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await addToCategory(['a'], mine.id, 'manual');
    await createTagger(scope, async () => [{ id: 'a', tags: ['t'], category: 'Other' }]).start('1');
    expect((await byId()).get('a')!.categoryIds).toEqual([mine.id]);
  });

  it('works through everything in batches', async () => {
    await connect();
    await upsertBookmarks(
      Array.from({ length: BATCH + 3 }, (_, i) => tweet(String(i))),
      { position: 'bottom' },
    );
    const sizes: number[] = [];
    await createTagger(scope, async (_s, request) => {
      sizes.push(request.posts.length);
      return request.posts.map((p) => ({ id: p.id, tags: ['t'], category: '' }));
    }).start('1');
    expect(sizes.sort((a, b) => b - a)).toEqual([BATCH, 3]);
    expect(PARALLEL).toBeGreaterThan(1);
    expect(await tagProgress()).toEqual({ pending: 0, done: BATCH + 3 });
  });

  it('does not ask again about a post the service left out', async () => {
    await connect();
    await upsertBookmarks([tweet('a'), tweet('b')], { position: 'bottom' });
    let calls = 0;
    await createTagger(scope, async () => (calls++, [{ id: 'a', tags: [], category: '' }])).start('1');
    expect(calls).toBe(1);
    expect((await byId()).get('b')!.tagStatus).toBe('error');
  });

  it('stops and records why when the key is wrong, leaving the posts for later', async () => {
    await connect();
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await createTagger(scope, async () => {
      throw new AiError('auth');
    }).start('1');
    expect((await getSettings()).taggerError).toBe('auth');
    expect((await getSettings()).taggerDetail).toBeNull();
    expect((await tagProgress()).pending).toBe(1);
  });

  it('skips a batch the service refuses and carries on', async () => {
    await connect();
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await createTagger(scope, async () => {
      throw new AiError('refused');
    }).start('1');
    expect((await byId()).get('a')!.tagStatus).toBe('skipped');
    expect((await getSettings()).taggerError).toBeNull();
  });
});

describe('adult content', () => {
  it('never sends a post X marks as sensitive; it is filed under NSFW in the browser', async () => {
    await connect();
    await upsertBookmarks([{ ...tweet('a'), sensitive: true }, tweet('b')], { position: 'bottom' });
    const sent: string[] = [];
    await createTagger(scope, async (_s, request) => {
      sent.push(...request.posts.map((p) => p.id));
      return request.posts.map((p) => ({ id: p.id, tags: ['t'], category: 'Design', emoji: '🎨' }));
    }).start('1');
    expect(sent).toEqual(['b']);
    const categories = await listCategories();
    expect(categories.map((c) => c.name)).toEqual(['Design', 'NSFW']);
    expect((await byId()).get('a')!.categoryIds).toEqual([categories[1]!.id]);
    expect(categories[0]!.icon).toBe('🎨');
  });

  it('files what the service flags under NSFW, which always stays last and is never offered as a choice', async () => {
    await connect();
    await upsertBookmarks([tweet('a')], { position: 'bottom' });
    await createTagger(scope, async () => [{ id: 'a', tags: ['adult'], category: 'Whatever', nsfw: true }]).start('1');
    await createCategory('Later');
    expect((await listCategories()).map((c) => c.name)).toEqual(['Later', 'NSFW']);
    await upsertBookmarks([tweet('b')], { position: 'bottom' });
    const offered: string[][] = [];
    await createTagger(scope, async (_s, request) => (offered.push(request.categories), [])).start('1');
    expect(offered).toEqual([['Later']]);
  });

  it('keeps only a real emoji from an answer', () => {
    const read = (emoji: unknown) => readResults({ results: [{ id: 'a', tags: [], category: 'C', emoji }] }, ['a'])[0]!.emoji;
    expect(read('🎬')).toBe('🎬');
    expect(read('https://x.y/z.png')).toBeUndefined();
    expect(read('abc')).toBeUndefined();
    expect(read(5)).toBeUndefined();
  });
});

describe('testConnection', () => {
  it('reports ok or the kind of failure', async () => {
    await connect();
    expect(await testConnection(async () => [])).toEqual({ result: 'ok', detail: null });
    expect(
      await testConnection(async () => {
        throw new AiError('other', '400 model not found');
      }),
    ).toEqual({ result: 'other', detail: '400 model not found' });
  });
});
