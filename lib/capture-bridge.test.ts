import { describe, expect, it } from 'vitest';
import { createBridge, mutationAccepted } from './capture-bridge';
import type { CaptureEvent } from './types';
import type { XOperation } from './x/endpoints';
import bookmarks from './x/fixtures/bookmarks.json';
import foldersSlice from './x/fixtures/folders-slice.json';
import home from './x/fixtures/home-timeline.json';
import newBookmarks from './x/fixtures/new/bookmarks.json';
import newDetail from './x/fixtures/new/tweet-detail.json';
import newSingle from './x/fixtures/new/tweet-result.json';
import type { InterceptorMessage } from './x/interceptor';

const gql = (name: string, variables?: object) =>
  `https://x.com/i/api/graphql/h/${name}` + (variables ? `?variables=${encodeURIComponent(JSON.stringify(variables))}` : '');

function capture(operation: XOperation, over: Partial<Extract<InterceptorMessage, { kind: 'capture' }>> = {}): InterceptorMessage {
  return { source: 'bbx-interceptor', kind: 'capture', operation, status: 200, url: gql(operation), requestBody: null, responseText: '{}', ...over };
}

function setup() {
  const sent: CaptureEvent[] = [];
  const idleQueue: (() => void)[] = [];
  const bridge = createBridge({ send: (e) => sent.push(e), idle: (cb) => idleQueue.push(cb) });
  const runIdle = () => idleQueue.splice(0).forEach((cb) => cb());
  const of = <K extends CaptureEvent['kind']>(kind: K) => sent.filter((e): e is Extract<CaptureEvent, { kind: K }> => e.kind === kind);
  return { sent, bridge, runIdle, idleQueue, of };
}

const mutation = (tweetId: string, extra: object = {}) => JSON.stringify({ variables: { tweet_id: tweetId, ...extra } });

describe('bookmark lists', () => {
  it('forwards the tweets of the bookmark list', () => {
    const { bridge, of } = setup();
    bridge.handle(capture('Bookmarks', { responseText: JSON.stringify(bookmarks) }));
    const [event] = of('bookmarks');
    expect(event!.tweets).toHaveLength(20);
    expect(event!.folderId).toBeUndefined();
    expect(of('health')).toEqual([{ kind: 'health', operation: 'Bookmarks', ok: true, status: 200 }]);
  });

  it('says which folder a folder list belongs to', () => {
    const { bridge, of } = setup();
    bridge.handle(
      capture('BookmarkFolderTimeline', {
        url: gql('BookmarkFolderTimeline', { bookmark_collection_id: '77' }),
        responseText: JSON.stringify(bookmarks),
      }),
    );
    expect(of('bookmarks')[0]!.folderId).toBe('77');
  });

  it('reports a failed request as unhealthy and forwards nothing', () => {
    const { bridge, sent } = setup();
    bridge.handle(capture('Bookmarks', { status: 429, responseText: '{"errors":[]}' }));
    expect(sent).toEqual([{ kind: 'health', operation: 'Bookmarks', ok: false, status: 429 }]);
  });

  it('reports a response it cannot read as unhealthy', () => {
    const { bridge, sent } = setup();
    bridge.handle(capture('Bookmarks', { responseText: '<html>' }));
    expect(sent).toEqual([{ kind: 'health', operation: 'Bookmarks', ok: false, status: 200 }]);
  });

  it('reports a list that mentions tweets but yields none as unhealthy', () => {
    const { bridge, sent } = setup();
    bridge.handle(capture('Bookmarks', { responseText: '{"data":{"x":{"tweet_results":{"result":{"__typename":"NewShape"}}}}}' }));
    expect(sent).toEqual([{ kind: 'health', operation: 'Bookmarks', ok: false, status: 200 }]);
  });

  it('treats an empty bookmark list as healthy', () => {
    const { bridge, sent } = setup();
    bridge.handle(capture('Bookmarks', { responseText: '{"data":{"bookmark_timeline_v2":{"timeline":{"instructions":[]}}}}' }));
    expect(sent).toEqual([{ kind: 'health', operation: 'Bookmarks', ok: true, status: 200 }]);
  });

  it('forwards the user’s folders', () => {
    const { bridge, of } = setup();
    const doc = JSON.parse(JSON.stringify(foldersSlice));
    doc.data.viewer.user_results.result.bookmark_collections_slice.items = [{ id: '77', name: 'Design' }];
    bridge.handle(capture('BookmarkFoldersSlice', { responseText: JSON.stringify(doc) }));
    expect(of('folders')).toEqual([{ kind: 'folders', folders: [{ id: '77', name: 'Design' }] }]);
  });
});

describe('browsing', () => {
  it('does no work for a timeline unless a post in it is bookmarked', () => {
    const { bridge, sent, idleQueue } = setup();
    bridge.handle(capture('Timeline', { url: gql('HomeTimeline'), responseText: JSON.stringify(home) }));
    expect(sent).toEqual([]);
    expect(idleQueue).toHaveLength(0);
  });

  it('never forwards timeline tweets on its own', () => {
    const { bridge, sent, runIdle } = setup();
    bridge.handle(capture('Timeline', { url: gql('HomeTimeline'), responseText: JSON.stringify(home) }));
    runIdle();
    expect(sent).toEqual([]);
  });
});

describe('bookmarking a tweet', () => {
  it('attaches the tweet when it was seen in a timeline', () => {
    const { bridge, of, runIdle } = setup();
    bridge.handle(capture('Timeline', { url: gql('HomeTimeline'), responseText: JSON.stringify(home) }));
    runIdle();
    bridge.handle(capture('CreateBookmark', { requestBody: mutation('9000000000000000104') }));
    const [event] = of('created');
    expect(event!.tweetId).toBe('9000000000000000104');
    expect(event!.tweet?.id).toBe('9000000000000000104');
  });

  it('finds the tweet even before the idle pass has run', () => {
    const { bridge, of } = setup();
    bridge.handle(capture('Timeline', { url: gql('HomeTimeline'), responseText: JSON.stringify(home) }));
    bridge.handle(capture('CreateBookmark', { requestBody: mutation('9000000000000000104') }));
    expect(of('created')[0]!.tweet?.id).toBe('9000000000000000104');
  });

  it('finds the original tweet behind a retweet', () => {
    const { bridge, of, runIdle } = setup();
    bridge.handle(capture('Timeline', { url: gql('HomeTimeline'), responseText: JSON.stringify(home) }));
    runIdle();
    bridge.handle(capture('CreateBookmark', { requestBody: mutation('9000000000000000128') }));
    expect(of('created')[0]!.tweet?.id).toBe('9000000000000000128');
  });

  it('finds a tweet that was seen in the bookmark list itself', () => {
    const { bridge, of } = setup();
    bridge.handle(capture('Bookmarks', { responseText: JSON.stringify(bookmarks) }));
    bridge.handle(capture('CreateBookmark', { requestBody: mutation('9000000000000000010') }));
    expect(of('created')[0]!.tweet?.id).toBe('9000000000000000010');
  });

  it('sends the id alone when the tweet was never seen', () => {
    const { bridge, of } = setup();
    bridge.handle(capture('CreateBookmark', { requestBody: mutation('42') }));
    expect(of('created')).toEqual([{ kind: 'created', tweetId: '42', tweet: null }]);
  });

  it('passes the folder along when a tweet is added to one', () => {
    const { bridge, of } = setup();
    bridge.handle(capture('BookmarkToFolder', { requestBody: mutation('42', { bookmark_collection_id: '77' }) }));
    expect(of('created')).toEqual([{ kind: 'created', tweetId: '42', tweet: null, folderId: '77' }]);
  });

  it('reports a removed bookmark', () => {
    const { bridge, sent } = setup();
    bridge.handle(capture('DeleteBookmark', { requestBody: mutation('42') }));
    expect(sent).toEqual([{ kind: 'deleted', tweetId: '42' }]);
  });

  it('ignores a bookmark request that X rejected', () => {
    const { bridge, sent } = setup();
    bridge.handle(capture('CreateBookmark', { status: 500, requestBody: mutation('42') }));
    bridge.handle(capture('DeleteBookmark', { status: 403, requestBody: mutation('42') }));
    expect(sent).toEqual([]);
  });
});

describe('threads', () => {
  it('forwards the author’s follow-up tweets of an opened tweet', () => {
    const doc = JSON.parse(JSON.stringify(bookmarks));
    const results = doc.data.bookmark_timeline_v2.timeline.instructions[0].entries.map((e: any) => e.content.itemContent?.tweet_results?.result);
    const root = results[7];
    results[11].legacy.conversation_id_str = root.rest_id;
    const { bridge, of, runIdle } = setup();

    bridge.handle(capture('Timeline', { url: gql('TweetDetail', { focalTweetId: root.rest_id }), responseText: JSON.stringify(doc) }));
    runIdle();

    expect(of('thread')).toHaveLength(1);
    expect(of('thread')[0]!.tweetId).toBe(root.rest_id);
    expect(of('thread')[0]!.thread.map((t) => t.id)).toEqual([results[11].rest_id]);
  });

  it('sends nothing for a tweet without follow-ups', () => {
    const { bridge, sent, runIdle } = setup();
    bridge.handle(capture('Timeline', { url: gql('TweetDetail', { focalTweetId: '9000000000000000001' }), responseText: JSON.stringify(bookmarks) }));
    runIdle();
    expect(sent).toEqual([]);
  });
});

describe('the new web client', () => {
  const api = (name: string, variables?: object) =>
    `https://api.x.com/graphql/q/${name}` + (variables ? `?variables=${encodeURIComponent(JSON.stringify(variables))}` : '');
  const newMutation = (tweetId: string) => JSON.stringify({ queryId: 'q', variables: { tweetId } });

  it('forwards the tweets of the new bookmark list', () => {
    const { bridge, of } = setup();
    bridge.handle(capture('Bookmarks', { url: api('BookmarkTimeline', { count: 20, cursor: null }), responseText: JSON.stringify(newBookmarks) }));
    expect(of('bookmarks')[0]!.tweets).toHaveLength(20);
    expect(of('health')).toEqual([{ kind: 'health', operation: 'Bookmarks', ok: true, status: 200 }]);
  });

  it('turns BookmarkAdd and BookmarkDelete into created and deleted', () => {
    const { bridge, of, sent } = setup();
    bridge.handle(capture('Timeline', { url: api('TweetResultByRestId'), responseText: JSON.stringify(newSingle) }));
    const id = newSingle.data.tweet_result_by_rest_id.rest_id;
    bridge.handle(capture('CreateBookmark', { url: api('BookmarkAdd'), requestBody: newMutation(id), responseText: '{"data":{"tweet_bookmark_put":"Done"}}' }));
    expect(of('created')[0]!.tweet?.id).toBe(id);
    bridge.handle(capture('DeleteBookmark', { url: api('BookmarkDelete'), requestBody: newMutation(id), responseText: '{"data":{"tweet_bookmark_delete":"Done"}}' }));
    expect(sent.at(-1)).toEqual({ kind: 'deleted', tweetId: id });
  });

  it('keeps the full copy of a post page’s post when it is bookmarked there', () => {
    // TweetDetail lists the post, then adds a slimmer copy without the bookmark count or what the user did.
    const doc = JSON.parse(JSON.stringify(newDetail));
    const root = doc.data.threaded_conversation_with_injections_v2.instructions[1].entries[0].content.content.tweet_results.result;
    root.perspective = { bookmarked: false, favorited: true, retweeted: true };
    const { bridge, of, runIdle } = setup();
    bridge.handle(capture('Timeline', { url: api('TweetDetail'), responseText: JSON.stringify(doc) }));
    runIdle();
    bridge.handle(capture('CreateBookmark', { url: api('BookmarkAdd'), requestBody: newMutation(root.rest_id), responseText: '{"data":{"tweet_bookmark_put":"Done"}}' }));
    expect(of('created')[0]!.tweet?.stats).toMatchObject({ bookmarks: root.counts.bookmark_count, liked: true, reposted: true });
  });

  it('ignores a bookmark request X answered with an error', () => {
    const { bridge, sent } = setup();
    const refused = '{"errors":[{"message":"Authorization: Denied by access control"}]}';
    bridge.handle(capture('CreateBookmark', { url: api('BookmarkAdd'), requestBody: newMutation('42'), responseText: refused }));
    bridge.handle(capture('DeleteBookmark', { url: api('BookmarkDelete'), requestBody: newMutation('42'), responseText: refused }));
    expect(sent).toEqual([]);
  });

  it('finds the opened post of a post page in the response when the address does not name it', () => {
    const doc = JSON.parse(JSON.stringify(newDetail));
    const all = doc.data.threaded_conversation_with_injections_v2.instructions[1].entries;
    const root = all[0].content.content.tweet_results.result;
    const reply = all[1].content.items[0].item.content.tweet_results.result;
    reply.core = JSON.parse(JSON.stringify(root.core));
    const { bridge, of, runIdle } = setup();

    bridge.handle(capture('Timeline', { url: api('TweetDetail', { postId: root.rest_id }), responseText: JSON.stringify(doc) }));
    runIdle();

    expect(of('thread')).toEqual([{ kind: 'thread', tweetId: root.rest_id, thread: [expect.objectContaining({ id: reply.rest_id })] }]);
  });
});

describe('mutationAccepted', () => {
  it('is true only for a 200 that is not an error', () => {
    expect(mutationAccepted({ status: 200, responseText: '{"data":{"tweet_bookmark_put":"Done"}}' })).toBe(true);
    expect(mutationAccepted({ status: 200, responseText: '{}' })).toBe(true);
    expect(mutationAccepted({ status: 200, responseText: '{"errors":[{"message":"no"}]}' })).toBe(false);
    expect(mutationAccepted({ status: 200, responseText: '{"data":{"tweet_bookmark_put":"Done"},"errors":[{"message":"minor"}]}' })).toBe(true);
    expect(mutationAccepted({ status: 403, responseText: '{}' })).toBe(false);
  });
});

describe('robustness', () => {
  it('ignores route messages', () => {
    const { bridge, sent } = setup();
    bridge.handle({ source: 'bbx-interceptor', kind: 'route', path: '/home' });
    expect(sent).toEqual([]);
  });

  it('keeps only a bounded number of timelines', () => {
    const { bridge, of, runIdle } = setup();
    bridge.handle(capture('Timeline', { url: gql('HomeTimeline'), responseText: JSON.stringify(home) }));
    runIdle();
    const filler = (n: number) =>
      JSON.stringify({
        data: {
          list: Array.from({ length: 2 }, (_, i) => {
            const base = JSON.parse(JSON.stringify(bookmarks.data.bookmark_timeline_v2.timeline.instructions[0]!.entries[0]!.content.itemContent!.tweet_results));
            base.result.rest_id = `7${n}${String(i).padStart(4, '0')}`;
            return { tweet_results: base };
          }),
        },
      });
    for (let n = 0; n < 41; n++) {
      bridge.handle(capture('Timeline', { url: gql('HomeTimeline'), responseText: filler(n) }));
      runIdle();
    }
    bridge.handle(capture('CreateBookmark', { requestBody: mutation('9000000000000000104') }));
    expect(of('created')[0]!.tweet).toBeNull();
  });
});
