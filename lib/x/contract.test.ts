import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createBridge } from '../capture-bridge';
import type { CaptureEvent, Tweet } from '../types';
import { classifyRequest, classifyRequestLoosely, type XOperation } from './endpoints';
import type { InterceptorMessage } from './interceptor';
import { findPostsLoosely, findTweetLoosely, isBookmarkListShape, parseFolders, parseListed, parseListedDeep, parseTweets } from './parse';
import { createSsrReader } from './ssr';

/**
 * The contract between X's responses and the UI: every recorded fixture,
 * through the parser, gives the fields the cards need. Then the same
 * fixtures with X's names changed (an operation renamed, a key renamed)
 * still give their posts, through the fallback reader.
 */

const FIXTURES = new URL('./fixtures/', import.meta.url);

/** Every fixture file, by its path under fixtures/. */
function fixtureFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: URL, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(new URL(`${entry.name}/`, dir), `${prefix}${entry.name}/`);
      else if (entry.name.endsWith('.json')) out.push(`${prefix}${entry.name}`);
    }
  };
  walk(FIXTURES, '');
  return out.sort();
}

const load = (name: string): any => JSON.parse(readFileSync(new URL(name, FIXTURES), 'utf8'));
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** What each fixture is, and the operation X sends it under. A new fixture must be added here. */
const KINDS: Record<string, { kind: 'list' | 'timeline' | 'single' | 'folders' | 'ssr'; operation?: string }> = {
  'bookmarks.json': { kind: 'list', operation: 'Bookmarks' },
  'folders-slice.json': { kind: 'folders', operation: 'BookmarkFoldersSlice' },
  'home-timeline.json': { kind: 'timeline', operation: 'HomeTimeline' },
  'new/bookmarks.json': { kind: 'list', operation: 'BookmarkTimeline' },
  'new/ssr-scripts.json': { kind: 'ssr' },
  'new/tweet-detail.json': { kind: 'timeline', operation: 'TweetDetail' },
  'new/tweet-result.json': { kind: 'single', operation: 'TweetResultByRestId' },
};

/** The ids of the post entries of a timeline, in order, in either client's spelling. */
function entryIds(doc: unknown): string[] {
  const ids: string[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node !== 'object' || node === null) return;
    const id = /^tweet-(\d+)$/.exec(String((node as any).entry_id ?? (node as any).entryId ?? ''))?.[1];
    if (id) ids.push(id);
    Object.values(node).forEach(walk);
  };
  walk(doc);
  return ids;
}

/** The fields a card shows, checked on one post. */
function expectUsable(tweet: Tweet, { exact }: { exact: boolean }) {
  expect(tweet.id).toMatch(/^\d{1,25}$/);
  expect(tweet.author.handle).toMatch(/^\w{1,15}$/);
  expect(tweet.url).toBe(`https://x.com/${tweet.author.handle}/status/${tweet.id}`);
  expect(tweet.author.name).not.toBe('');
  expect(tweet.author.avatarUrl).toMatch(/^https:\/\//);
  expect(typeof tweet.text).toBe('string');
  expect(tweet.text.length + tweet.media.length + (tweet.quoted ? 1 : 0)).toBeGreaterThan(0);
  expect(tweet.text).not.toMatch(/&(amp|lt|gt);/);
  expect(tweet.createdAt).toBeGreaterThan(Date.UTC(2006, 0, 1));
  expect(tweet.conversationId).toMatch(/^\d+$/);
  for (const media of [...tweet.media, ...(tweet.quoted?.media ?? [])]) {
    expect(['photo', 'video', 'gif']).toContain(media.type);
    expect(media.previewUrl).toMatch(/^https:\/\//);
    expect(media.width).toBeGreaterThanOrEqual(0);
    expect(media.height).toBeGreaterThanOrEqual(0);
    if (media.type !== 'photo') expect(media.videoUrl).toMatch(/^https:\/\//);
  }
  if (tweet.quoted) expectUsable(tweet.quoted, { exact });
  if (exact) {
    expect(tweet.partial).toBeUndefined();
    expect(tweet.stats).toBeDefined();
    for (const key of ['replies', 'reposts', 'likes', 'bookmarks'] as const) expect(Number.isFinite(tweet.stats![key])).toBe(true);
  }
}

/** The SSR fixture's answers, each with the operation its rebuilt address is classified as. */
function ssrResponses(doc: { scripts: string[] }) {
  const reader = createSsrReader();
  return doc.scripts.flatMap((script) => reader.read(script)).map((response) => ({
    ...response,
    operation: classifyRequest(`https://api.x.com/graphql/${response.queryId}/${response.name}`),
  }));
}

describe('fixture contract', () => {
  it('knows what every fixture is', () => {
    expect(fixtureFiles()).toEqual(Object.keys(KINDS).sort());
  });

  for (const name of fixtureFiles()) {
    const { kind, operation } = KINDS[name] ?? { kind: 'unknown' };
    it(`${name}: gives the fields the UI needs`, () => {
      const doc = load(name);
      if (operation) expect(classifyRequest(`https://x.com/i/api/graphql/q/${operation}`)).not.toBeNull();
      switch (kind) {
        case 'list': {
          const { tweets, fallback } = parseListed(doc);
          expect(fallback).toBe(false);
          expect(tweets.map((t) => t.id)).toEqual(entryIds(doc));
          tweets.forEach((t) => expectUsable(t, { exact: true }));
          expect(isBookmarkListShape(doc, operation)).toBe(true);
          return;
        }
        case 'timeline': {
          const { tweets, fallback } = parseListedDeep(doc);
          expect(fallback).toBe(false);
          expect(tweets.length).toBeGreaterThan(0);
          for (const id of entryIds(doc)) expect(tweets.map((t) => t.id)).toContain(id);
          tweets.forEach((t) => expectUsable(t, { exact: true }));
          expect(isBookmarkListShape(doc, operation)).toBe(false);
          return;
        }
        case 'single': {
          const { tweets } = parseListed(doc);
          expect(tweets).toHaveLength(1);
          expectUsable(tweets[0]!, { exact: true });
          return;
        }
        case 'folders': {
          for (const folder of parseFolders(doc)) expect(folder).toEqual({ id: expect.any(String), name: expect.any(String) });
          expect(parseListed(doc).tweets).toEqual([]);
          return;
        }
        case 'ssr': {
          const withPosts = ssrResponses(doc).filter((r) => r.operation === 'Bookmarks' || r.operation === 'Timeline');
          expect(withPosts.length).toBeGreaterThan(0);
          for (const response of withPosts) {
            const { tweets, fallback } = parseListed(JSON.parse(response.responseText));
            expect(fallback).toBe(false);
            expect(tweets.length).toBeGreaterThan(0);
            tweets.forEach((t) => expectUsable(t, { exact: true }));
          }
          return;
        }
        default:
          throw new Error(`no contract for ${name}`);
      }
    });
  }
});

// --- mutations: X renames something --------------------------------------------

/** The document with every key in `renames` renamed, wherever it is. */
function renameKeys<T>(doc: T, renames: Record<string, string>): T {
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (typeof node !== 'object' || node === null) return node;
    return Object.fromEntries(Object.entries(node).map(([key, value]) => [renames[key] ?? key, walk(value)]));
  };
  return walk(clone(doc)) as T;
}

/** The keys the exact readers look for, renamed the way X might. */
const ROOT_RENAMES = {
  bookmark_timeline_v2: 'bookmark_timeline_v3',
  home_timeline_urt: 'home_timeline_v9',
  threaded_conversation_with_injections_v2: 'conversation_v3',
  tweet_results: 'post_results',
  tweet_result_by_rest_id: 'post_by_id',
  quoted_status_result: 'quoted_post',
  quoted_tweet_results: 'quoted_post',
  retweeted_status_result: 'reposted_post',
};

/** Names that say nothing about bookmarks, so only the posts' own bookmark mark is left to tell. */
const NAMELESS_RENAMES = { ...ROOT_RENAMES, bookmark_timeline_v2: 'saved_items_v1' };

const POST_FIXTURES = Object.entries(KINDS)
  .filter(([, { kind }]) => kind === 'list' || kind === 'timeline' || kind === 'single')
  .map(([name, info]) => ({ name, ...info }));

const gql = (name: string, variables?: object) =>
  `https://api.x.com/graphql/q/${name}` + (variables ? `?variables=${encodeURIComponent(JSON.stringify(variables))}` : '');

function bridge() {
  const sent: CaptureEvent[] = [];
  const queue: (() => void)[] = [];
  const b = createBridge({ send: (e) => sent.push(e), idle: (work) => queue.push(work) });
  const capture = (operation: XOperation, url: string, doc: unknown, requestBody: string | null = null): InterceptorMessage => ({
    source: 'bbx-interceptor',
    kind: 'capture',
    operation,
    status: 200,
    url,
    requestBody,
    responseText: JSON.stringify(doc),
  });
  const of = <K extends CaptureEvent['kind']>(kind: K) => sent.filter((e): e is Extract<CaptureEvent, { kind: K }> => e.kind === kind);
  return { handle: (m: InterceptorMessage) => b.handle(m), capture, runIdle: () => queue.splice(0).forEach((w) => w()), of };
}

describe('mutations: renamed root keys', () => {
  for (const { name, kind } of POST_FIXTURES) {
    it(`${name}: the fallback still yields the posts, fully read`, () => {
      const doc = load(name);
      const original = kind === 'timeline' ? parseListedDeep(doc).tweets : parseListed(doc).tweets;
      const renamed = renameKeys(doc, ROOT_RENAMES);
      // The exact readers find nothing under the new names...
      expect(parseTweets(renamed)).toEqual([]);
      // ...and the fallback finds every post, read in full since the posts themselves kept their shape.
      const { tweets, fallback } = kind === 'timeline' ? parseListedDeep(renamed) : parseListed(renamed);
      expect(fallback).toBe(true);
      for (const tweet of original) {
        const found = tweets.find((t) => t.id === tweet.id);
        expect(found, tweet.id).toBeDefined();
        expect(found!.partial).toBeUndefined();
        expect({ ...found, quoted: undefined }).toEqual({ ...tweet, quoted: undefined });
      }
    });
  }

  /** Whether the fixture keeps X's mark that the viewer bookmarked each post (the old client's anonymised fixture does not). */
  const MARKED: Record<string, boolean> = { 'bookmarks.json': false, 'new/bookmarks.json': true };

  for (const { name } of POST_FIXTURES.filter((f) => f.kind === 'list')) {
    it(`${name}: a list is still in list order, and still a bookmark list by its shape`, () => {
      const doc = load(name);
      expect(parseListed(renameKeys(doc, ROOT_RENAMES)).tweets.map((t) => t.id)).toEqual(entryIds(doc));
      expect(isBookmarkListShape(renameKeys(doc, ROOT_RENAMES), '')).toBe(true);
      // With no name that says "bookmark", only X's own bookmark mark on every post can tell.
      expect(isBookmarkListShape(renameKeys(doc, NAMELESS_RENAMES), 'SavedItems')).toBe(MARKED[name]);
    });
  }

  for (const { name } of POST_FIXTURES.filter((f) => f.kind === 'timeline')) {
    it(`${name}: a timeline is not taken for a bookmark list`, () => {
      expect(isBookmarkListShape(renameKeys(load(name), NAMELESS_RENAMES), 'SomeTimelineV2')).toBe(false);
    });
  }

  for (const { name } of POST_FIXTURES) {
    it(`${name}: with the author moved, the posts are read partly and marked partial`, () => {
      const doc = load(name);
      const original = parseListedDeep(doc).tweets;
      const renamed = renameKeys(doc, { ...ROOT_RENAMES, user_results: 'author_results' });
      const tweets = findPostsLoosely(renamed, true);
      for (const tweet of original) {
        const found = tweets.find((t) => t.id === tweet.id);
        expect(found, tweet.id).toBeDefined();
        expect(found!.partial).toBe(true);
        expect(found!.author.handle).toBe(tweet.author.handle);
        expect(found!.url).toBe(tweet.url);
        // The exact reader leaves the date at 0 for a slim copy; the fallback may find it on a fuller one.
        if (tweet.createdAt) expect(found!.createdAt).toBe(tweet.createdAt);
        if (tweet.text) expect(found!.text).toBe(tweet.text);
      }
    });
  }

  it('finds one post by id in a renamed response', () => {
    const doc = load('new/tweet-detail.json');
    const id = entryIds(doc)[0]!;
    expect(findTweetLoosely(renameKeys(doc, ROOT_RENAMES), id)?.id).toBe(id);
  });
});

describe('mutations: renamed operations', () => {
  for (const { name, kind, operation } of POST_FIXTURES) {
    const renamed = `${operation}V9`;
    it(`${name}: ${renamed} is still looked at`, () => {
      expect(classifyRequest(gql(renamed))).toBeNull();
      expect(classifyRequestLoosely(gql(renamed))).toBe('Unknown');
      const doc = load(name);
      const { handle, capture, runIdle, of } = bridge();
      handle(capture('Unknown', gql(renamed), renameKeys(doc, ROOT_RENAMES)));
      expect(of('bookmarks')).toEqual([]); // read when the browser is idle, like a timeline
      runIdle();
      if (kind === 'list') {
        const [event] = of('bookmarks');
        expect(event!.tweets.map((t) => t.id)).toEqual(entryIds(doc));
        expect(of('health')).toEqual([{ kind: 'health', operation: 'Unknown', ok: true, status: 200 }]);
      } else {
        expect(of('bookmarks')).toEqual([]);
      }
      // Either way the posts are at hand when the user bookmarks one.
      const id = entryIds(doc)[0] ?? parseListed(doc).tweets[0]!.id;
      handle(capture('CreateBookmark', gql('BookmarkAdd'), { data: { bookmark_add: 'Done' } }, JSON.stringify({ variables: { tweetId: id } })));
      expect(of('created')[0]!.tweet?.id).toBe(id);
    });
  }

  it('a renamed folder list keeps its folder', () => {
    const { handle, capture, runIdle, of } = bridge();
    handle(capture('Unknown', gql('BookmarkFolderTimelineV9', { bookmark_collection_id: '77' }), load('new/bookmarks.json')));
    runIdle();
    expect(of('bookmarks')[0]!.folderId).toBe('77');
  });

  it('does not forward operations that change something or read no posts', () => {
    for (const name of ['BookmarkAddV2', 'CreateTweetV2', 'likeButtonV3Mutation', 'DataSaverMode', 'viewerQuery', 'UserByScreenName']) {
      expect(classifyRequestLoosely(gql(name)), name).toBeNull();
    }
  });
});

describe('the fallback is bounded', () => {
  it('stops at a deep nesting without throwing', () => {
    let deep: any = { rest_id: '1', full_text: 'x', core: { screen_name: 'a' } };
    for (let i = 0; i < 5000; i++) deep = { next: deep };
    expect(findPostsLoosely(deep)).toEqual([]);
    expect(isBookmarkListShape(deep)).toBe(false);
  });

  it('reads a post in an unknown shape partly', () => {
    const doc = { data: { items: [{ post: { id_str: '123', text: 'a &amp; b', user: { screen_name: 'someone', name: 'Some One' }, created_at_ms: 1700000000000 } }] } };
    expect(findPostsLoosely(doc)).toEqual([
      {
        id: '123',
        url: 'https://x.com/someone/status/123',
        author: { id: '', name: 'Some One', handle: 'someone', avatarUrl: '' },
        text: 'a & b',
        createdAt: 1700000000000,
        media: [],
        conversationId: '123',
        partial: true,
      },
    ]);
  });

  it('does not take a user or a wrapper for a post', () => {
    const user = { rest_id: '9', legacy: { screen_name: 'u', name: 'U', description: 'bio' } };
    expect(findPostsLoosely({ data: { user: { result: user }, list: [{ rest_id: '5', result: {} }] } })).toEqual([]);
  });
});
