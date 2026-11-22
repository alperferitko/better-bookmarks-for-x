import { describe, expect, it } from 'vitest';
import bookmarks from './fixtures/bookmarks.json';
import foldersSlice from './fixtures/folders-slice.json';
import home from './fixtures/home-timeline.json';
import { findTweet, folderIdFromUrl, parseFolders, parseMutation, parseThread, parseTweets, parseTweetsDeep, safeJson } from './parse';

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const entries = (doc: typeof bookmarks) => doc.data.bookmark_timeline_v2.timeline.instructions[0]!.entries;
const result = (doc: typeof bookmarks, index: number) => entries(doc)[index]!.content.itemContent!.tweet_results!.result as any;

describe('parseTweets', () => {
  const tweets = parseTweets(bookmarks);

  it('returns every bookmark in list order', () => {
    expect(tweets).toHaveLength(20);
    expect(tweets[0]!.id).toBe('9000000000000000001');
    expect(tweets[19]!.id).toBe('9000000000000000089');
  });

  it('reads the author and builds the tweet link', () => {
    expect(tweets[0]!.author).toEqual({
      id: '9000000000000000003',
      name: 'User Name',
      handle: 'user_1',
      avatarUrl: 'https://pbs.twimg.com/profile_images/9000000000000000004/file1_normal.jpg',
    });
    expect(tweets[0]!.url).toBe('https://x.com/user_1/status/9000000000000000001');
    expect(tweets[0]!.conversationId).toBe('9000000000000000001');
    expect(tweets[0]!.createdAt).toBe(Date.UTC(2026, 10, 20, 7, 28, 1));
  });

  it('drops the trailing media link from the text', () => {
    expect(tweets[0]!.text).toBe('xxx xx’xx xxxx xxx xxxxxxx!');
    expect(tweets[0]!.text).not.toContain('t.co');
  });

  it('reads photos with their size', () => {
    expect(tweets[0]!.media).toHaveLength(3);
    expect(tweets[0]!.media[0]).toMatchObject({ type: 'photo' });
    expect(tweets[0]!.media[0]!.previewUrl).toMatch(/^https:\/\/pbs\.twimg\.com\/media\//);
    expect(tweets[0]!.media[0]!.width).toBeGreaterThan(0);
    expect(tweets[0]!.media[0]!.videoUrl).toBeUndefined();
    expect(tweets[4]!.media).toHaveLength(5);
  });

  it('picks the best mp4 of a video that is at most 720p', () => {
    const raw = result(bookmarks, 1).legacy.extended_entities.media[0];
    const best = raw.video_info.variants
      .filter((v: any) => v.content_type === 'video/mp4' && Math.min(...(/(\d+)x(\d+)/.exec(v.url) ?? [0, 0, 0]).slice(1).map(Number)) <= 720)
      .sort((a: any, b: any) => b.bitrate - a.bitrate)[0];
    const media = tweets[1]!.media[0]!;
    expect(media.type).toBe('video');
    expect(media.videoUrl).toBe(best.url);
    expect(media.videoUrl).toMatch(/\.mp4$/);
    expect(media.previewUrl).toBe(raw.media_url_https);
    expect(media.durationMs).toBe(raw.video_info.duration_millis);
  });

  it('uses the full text of a long tweet and expands its links', () => {
    const note = result(bookmarks, 1).note_tweet.note_tweet_results.result;
    expect(tweets[1]!.text.length).toBeGreaterThan(280);
    expect(tweets[1]!.text).toContain(note.entity_set.urls[0].expanded_url);
    expect(tweets[1]!.text).not.toContain('https://t.co/');
  });

  it('expands shortened links in a normal tweet', () => {
    const raw = result(bookmarks, 13).legacy;
    expect(tweets[13]!.text).toContain(raw.entities.urls[0].expanded_url);
    expect(tweets[13]!.text).not.toContain(raw.entities.urls[0].url);
  });

  it('shows the title and preview of an article instead of a bare link', () => {
    const article = result(bookmarks, 3).article.article_results.result;
    expect(tweets[3]!.text).toBe(`${article.title}\n\n${article.preview_text}`);
  });

  it('keeps one level of quoted tweet', () => {
    const quoted = tweets[4]!.quoted!;
    expect(quoted.id).toBe(result(bookmarks, 4).quoted_status_result.result.rest_id);
    expect(quoted.author.handle).toMatch(/^user_/);
    expect(quoted.quoted).toBeUndefined();
    expect(tweets[0]!.quoted).toBeUndefined();
  });

  it('drops a quote nested inside a quote', () => {
    const doc = clone(bookmarks);
    const outer = result(doc, 4);
    outer.quoted_status_result.result.quoted_status_result = { result: clone(result(bookmarks, 0)) };
    expect(parseTweets(doc)[4]!.quoted!.quoted).toBeUndefined();
  });

  it('decodes the HTML entities X leaves in tweet text', () => {
    const doc = clone(bookmarks);
    const legacy = result(doc, 0).legacy;
    legacy.full_text = 'a &amp; b &lt;c&gt;';
    legacy.display_text_range = [0, 19];
    expect(parseTweets(doc)[0]!.text).toBe('a & b <c>');
  });

  it('counts emoji as single characters when cutting the text', () => {
    const doc = clone(bookmarks);
    const legacy = result(doc, 0).legacy;
    legacy.full_text = '🔥🔥 ok https://t.co/aaaaaaaaa1';
    legacy.display_text_range = [0, 5];
    expect(parseTweets(doc)[0]!.text).toBe('🔥🔥 ok');
  });

  it('treats an animated gif as its own media type', () => {
    const doc = clone(bookmarks);
    result(doc, 1).legacy.extended_entities.media[0].type = 'animated_gif';
    const media = parseTweets(doc)[1]!.media[0]!;
    expect(media.type).toBe('gif');
    expect(media.videoUrl).toMatch(/\.mp4$/);
  });

  it('unwraps tweets that come with a visibility notice', () => {
    const doc = clone(bookmarks);
    const item = entries(doc)[0]!.content.itemContent as any;
    item.tweet_results.result = { __typename: 'TweetWithVisibilityResults', tweet: item.tweet_results.result };
    expect(parseTweets(doc)[0]!.id).toBe('9000000000000000001');
  });

  it('skips a deleted tweet without losing the rest', () => {
    const doc = clone(bookmarks);
    (entries(doc)[2]!.content.itemContent as any).tweet_results.result = { __typename: 'TweetTombstone', tombstone: {} };
    (entries(doc)[5]!.content.itemContent as any).tweet_results = {};
    const parsed = parseTweets(doc);
    expect(parsed).toHaveLength(18);
    expect(parsed.map((t) => t.id)).not.toContain('9000000000000000010');
  });

  it('skips one malformed tweet without losing the rest', () => {
    const doc = clone(bookmarks);
    result(doc, 2).core = { user_results: {} };
    expect(parseTweets(doc)).toHaveLength(19);
  });

  it('keeps a media-only tweet with empty text', () => {
    const doc = clone(bookmarks);
    const legacy = result(doc, 0).legacy;
    legacy.full_text = 'https://t.co/aaaaaaaaa1';
    legacy.display_text_range = [0, 0];
    const tweet = parseTweets(doc)[0]!;
    expect(tweet.text).toBe('');
    expect(tweet.media).toHaveLength(3);
  });

  it('returns nothing for responses that hold no tweets', () => {
    expect(parseTweets({})).toEqual([]);
    expect(parseTweets(null)).toEqual([]);
    expect(parseTweets('text')).toEqual([]);
    expect(parseTweets({ data: { foo: 1 } })).toEqual([]);
  });

  it('reads tweets from the home timeline too', () => {
    expect(parseTweets(home).map((t) => t.id)).toContain('9000000000000000096');
  });
});

describe('stats and translation', () => {
  const tweets = parseTweets(bookmarks);

  it('reads the public counts shown under a post', () => {
    const raw = result(bookmarks, 0);
    expect(tweets[0]!.stats).toEqual({
      replies: raw.legacy.reply_count,
      reposts: raw.legacy.retweet_count,
      likes: raw.legacy.favorite_count,
      bookmarks: raw.legacy.bookmark_count,
      views: Number(raw.views.count),
    });
  });

  it('remembers that the user liked or reposted a post', () => {
    const doc = clone(bookmarks);
    result(doc, 0).legacy.favorited = true;
    result(doc, 0).legacy.retweeted = true;
    const stats = parseTweets(doc)[0]!.stats!;
    expect(stats.liked).toBe(true);
    expect(stats.reposted).toBe(true);
    expect(tweets[0]!.stats!.liked).toBeUndefined();
  });

  it('leaves views empty when X does not report them', () => {
    const doc = clone(bookmarks);
    delete result(doc, 0).views;
    expect(parseTweets(doc)[0]!.stats!.views).toBeNull();
  });

  it('keeps the translation X made for a foreign-language post', () => {
    const raw = result(bookmarks, 1).grok_translated_post_with_availability.data;
    const translation = tweets[1]!.translation!;
    expect(translation.from).toBe('zh');
    expect(translation.to).toBe('tr');
    expect(translation.text).toContain(raw.entities.urls[0].expanded_url);
    expect(translation.text).not.toContain('https://t.co/');
    expect(translation.text.length).toBeGreaterThan(100);
  });

  it('has no translation for a post in the reader’s own language', () => {
    expect(tweets[0]!.translation).toBeUndefined();
  });

  it('ignores a translation that is marked unavailable or empty', () => {
    const doc = clone(bookmarks);
    result(doc, 1).grok_translated_post_with_availability.is_available = false;
    result(doc, 6).grok_translated_post_with_availability.data.translation = '';
    const parsed = parseTweets(doc);
    expect(parsed[1]!.translation).toBeUndefined();
    expect(parsed[6]!.translation).toBeUndefined();
  });
});

describe('parseTweetsDeep', () => {
  it('also returns retweeted originals and quoted tweets', () => {
    const ids = parseTweetsDeep(home).map((t) => t.id);
    expect(ids).toContain('9000000000000000126'); // the retweet
    expect(ids).toContain('9000000000000000128'); // its original
    const quotedId = result(bookmarks, 4).quoted_status_result.result.rest_id;
    expect(parseTweetsDeep(bookmarks).map((t) => t.id)).toContain(quotedId);
  });
  it('returns nothing for an empty response', () => {
    expect(parseTweetsDeep(null)).toEqual([]);
  });
});

describe('findTweet', () => {
  it('finds a tweet by id anywhere in a response', () => {
    expect(findTweet(home, '9000000000000000104')?.author.handle).toMatch(/^user_/);
  });
  it('finds the original tweet inside a retweet', () => {
    expect(findTweet(home, '9000000000000000128')?.id).toBe('9000000000000000128');
  });
  it('finds a quoted tweet', () => {
    const quotedId = result(bookmarks, 4).quoted_status_result.result.rest_id;
    expect(findTweet(bookmarks, quotedId)?.id).toBe(quotedId);
  });
  it('returns null when the tweet is not there', () => {
    expect(findTweet(home, '123')).toBeNull();
    expect(findTweet(null, '123')).toBeNull();
  });
});

describe('parseThread', () => {
  // Built from real tweet shapes: a root and two follow-ups by the same author,
  // with another author's reply in between.
  function threadDoc() {
    const doc = clone(bookmarks);
    const root = result(doc, 7); // user_4
    const next = result(doc, 11); // user_4, larger id
    const other = result(doc, 8); // someone else
    next.legacy.conversation_id_str = root.rest_id;
    other.legacy.conversation_id_str = root.rest_id;
    return { doc, rootId: root.rest_id as string, nextId: next.rest_id as string };
  }

  it('returns the same author’s later tweets in the conversation', () => {
    const { doc, rootId, nextId } = threadDoc();
    expect(parseThread(doc, rootId).map((t) => t.id)).toEqual([nextId]);
  });
  it('returns nothing when the root is missing', () => {
    expect(parseThread(bookmarks, '123')).toEqual([]);
  });
});

describe('parseFolders', () => {
  it('returns no folders for an account without any', () => {
    expect(parseFolders(foldersSlice)).toEqual([]);
  });
  it('reads folder ids and names', () => {
    const doc = clone(foldersSlice) as any;
    doc.data.viewer.user_results.result.bookmark_collections_slice.items = [
      { id: '111', name: 'Design' },
      { id: '222', name: 'Video' },
      { name: 'no id' },
    ];
    expect(parseFolders(doc)).toEqual([
      { id: '111', name: 'Design' },
      { id: '222', name: 'Video' },
    ]);
  });
  it('returns nothing for an unexpected response', () => {
    expect(parseFolders({})).toEqual([]);
    expect(parseFolders(null)).toEqual([]);
  });
});

describe('parseMutation', () => {
  it('reads the tweet id of a bookmark being added or removed', () => {
    const body = '{"variables":{"tweet_id":"2124201662315188246"},"queryId":"x"}';
    expect(parseMutation(body)).toEqual({ tweetId: '2124201662315188246' });
  });
  it('reads the folder when a tweet is added to one', () => {
    const body = '{"variables":{"tweet_id":"1","bookmark_collection_id":"77"}}';
    expect(parseMutation(body)).toEqual({ tweetId: '1', folderId: '77' });
  });
  it('returns null for anything else', () => {
    expect(parseMutation(null)).toBeNull();
    expect(parseMutation('not json')).toBeNull();
    expect(parseMutation('{"variables":{}}')).toBeNull();
  });
});

describe('small helpers', () => {
  it('parses JSON without throwing', () => {
    expect(safeJson('{"a":1}')).toEqual({ a: 1 });
    expect(safeJson('<html>')).toBeNull();
  });
  it('reads the folder id from a folder timeline request', () => {
    const variables = encodeURIComponent(JSON.stringify({ bookmark_collection_id: '77', count: 20 }));
    expect(folderIdFromUrl(`https://x.com/i/api/graphql/h/BookmarkFolderTimeline?variables=${variables}`)).toBe('77');
    expect(folderIdFromUrl('https://x.com/i/api/graphql/h/Bookmarks?variables=%7B%7D')).toBeNull();
    expect(folderIdFromUrl('nonsense')).toBeNull();
  });
});
