import { describe, expect, it } from 'vitest';
import bookmarks from './fixtures/new/bookmarks.json';
import detail from './fixtures/new/tweet-detail.json';
import single from './fixtures/new/tweet-result.json';
import { findTweet, focalTweetIdOf, parseMutation, parseThread, parseTweets, parseTweetsDeep } from './parse';

// The same parser, fed what X's new web client sends (snake_case blocks:
// details, counts, media_entities2, url_entities, perspective, quoted_tweet_results).

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const entries = (doc: any) => doc.data.bookmark_timeline_v2.timeline.instructions[0].entries;
const result = (doc: any, index: number) => entries(doc)[index].content.content.tweet_results.result;
const codePoints = (text: string, [start, end]: number[]) => Array.from(text).slice(start, end).join('');

describe('parseTweets on the new client', () => {
  const tweets = parseTweets(bookmarks);

  it('returns every bookmark in list order', () => {
    expect(tweets).toHaveLength(20);
    expect(tweets.map((t) => t.id)).toEqual(entries(bookmarks).slice(0, 20).map((e: any) => e.entry_id.replace('tweet-', '')));
  });

  it('reads the author, the date and the link', () => {
    const raw = result(bookmarks, 0);
    expect(tweets[0]!.author).toEqual({
      id: raw.core.user_results.result.rest_id,
      name: 'User Name',
      handle: 'user_1',
      avatarUrl: raw.core.user_results.result.avatar.image_url,
    });
    expect(tweets[0]!.url).toBe(`https://x.com/user_1/status/${raw.rest_id}`);
    expect(tweets[0]!.createdAt).toBe(raw.details.created_at_ms);
    expect(tweets[0]!.conversationId).toBe(raw.legacy.conversation_id_str);
  });

  it('uses the whole text of a long post and expands its links', () => {
    const note = result(bookmarks, 0).note_tweet.note_tweet_results.result;
    expect(tweets[0]!.text.length).toBeGreaterThan(280);
    expect(tweets[0]!.text).toContain(note.entity_set.urls[0].expanded_url);
    expect(tweets[0]!.text).not.toContain('https://t.co/');
  });

  it('cuts the text to what X shows, expands links and drops the media link', () => {
    const raw = result(bookmarks, 1);
    const mediaLink = codePoints(raw.details.full_text, raw.media_entities2[0].indices);
    expect(mediaLink).toMatch(/^https:\/\/t\.co\//);
    expect(tweets[1]!.text).toContain(raw.url_entities[0].expanded_url);
    expect(tweets[1]!.text).not.toContain(raw.url_entities[0].url);
    expect(tweets[1]!.text).not.toContain(mediaLink);
    expect(tweets[1]!.text).toBe(tweets[1]!.text.trim());
  });

  it('drops the media link from a long post with a video', () => {
    const raw = result(bookmarks, 11);
    const mediaLink = codePoints(raw.details.full_text, raw.media_entities2[0].indices);
    expect(tweets[11]!.text).not.toContain(mediaLink);
    expect(tweets[11]!.media[0]!.type).toBe('video');
  });

  it('reads photos with their size', () => {
    expect(tweets[1]!.media).toHaveLength(1);
    expect(tweets[1]!.media[0]).toMatchObject({ type: 'photo', previewUrl: result(bookmarks, 1).media_entities2[0].media_url_https });
    expect(tweets[1]!.media[0]!.width).toBeGreaterThan(0);
    expect(tweets[7]!.media).toHaveLength(4);
  });

  it('picks the best mp4 of a video for the card and a sharper one for full screen', () => {
    const raw = result(bookmarks, 3).media_entities2[0];
    const media = tweets[3]!.media[0]!;
    expect(media.type).toBe('video');
    expect(media.videoUrl).toMatch(/\/1280x720\/.*\.mp4$/);
    expect(media.videoUrlHd).toMatch(/\/1920x1080\/.*\.mp4$/);
    expect(media.durationMs).toBe(raw.video_info.duration_millis);
    expect(media.previewUrl).toBe(raw.media_url_https);
  });

  it('treats an animated gif as its own media type', () => {
    const doc = clone(bookmarks);
    result(doc, 3).media_entities2[0].type = 'animated_gif';
    expect(parseTweets(doc)[3]!.media[0]!.type).toBe('gif');
  });

  it('keeps one level of quoted post', () => {
    const quotedRaw = result(bookmarks, 6).quoted_tweet_results.result;
    const quoted = tweets[6]!.quoted!;
    expect(quoted.id).toBe(quotedRaw.rest_id);
    expect(quoted.author.handle).toMatch(/^user_/);
    expect(quoted.createdAt).toBe(quotedRaw.details.created_at_ms);
    expect(quoted.quoted).toBeUndefined();
    expect(tweets[0]!.quoted).toBeUndefined();
  });

  it('reads the counts, views and what the user did', () => {
    const raw = result(bookmarks, 3);
    expect(tweets[3]!.stats).toEqual({
      replies: raw.counts.reply_count,
      reposts: raw.counts.retweet_count,
      likes: raw.counts.favorite_count,
      bookmarks: raw.counts.bookmark_count,
      views: Number(raw.views.count),
    });
    const doc = clone(bookmarks);
    result(doc, 3).perspective = { bookmarked: true, favorited: true, retweeted: true };
    expect(parseTweets(doc)[3]!.stats).toMatchObject({ liked: true, reposted: true });
  });

  it('leaves views empty when X does not report them', () => {
    const doc = clone(bookmarks);
    delete result(doc, 3).views;
    expect(parseTweets(doc)[3]!.stats!.views).toBeNull();
  });

  it('marks a post X calls sensitive', () => {
    const doc = clone(bookmarks);
    result(doc, 1).legacy.possibly_sensitive = true;
    expect(parseTweets(doc)[1]!.sensitive).toBe(true);
    expect(tweets[1]!.sensitive).toBeUndefined();
  });

  it('unescapes &, < and > in the text, as the old client did', () => {
    const doc = clone(bookmarks);
    const raw = result(doc, 2);
    raw.details.full_text = 'a &amp; b &amp; &lt;c&gt;';
    raw.details.display_text_range = [0, 25];
    raw.url_entities = [];
    expect(parseTweets(doc)[2]!.text).toBe('a & b & <c>');
  });

  it('unescapes a translation too', () => {
    const doc = clone(bookmarks);
    result(doc, 2).grok_translated_post_with_availability = { is_available: true, data: { translation: 'x &amp; y', source_language: 'ja', destination_language: 'en' } };
    expect(parseTweets(doc)[2]!.translation!.text).toBe('x & y');
  });

  it('counts emoji as single characters when cutting the text', () => {
    const doc = clone(bookmarks);
    const raw = result(doc, 2);
    raw.details.full_text = '🔥🔥 ok https://t.co/aaaaaaaaa1';
    raw.details.display_text_range = [0, 5];
    raw.url_entities = [];
    expect(parseTweets(doc)[2]!.text).toBe('🔥🔥 ok');
  });

  it('unwraps posts that come with a visibility notice, and skips deleted ones', () => {
    const doc = clone(bookmarks);
    const wrapped = entries(doc)[0].content.content.tweet_results;
    wrapped.result = { __typename: 'TweetWithVisibilityResults', tweet: wrapped.result };
    entries(doc)[2].content.content.tweet_results.result = { __typename: 'TweetTombstone' };
    const parsed = parseTweets(doc);
    expect(parsed).toHaveLength(19);
    expect(parsed[0]!.id).toBe(tweets[0]!.id);
  });
});

describe('the new client’s other responses', () => {
  it('reads a single post (TweetResultByRestId)', () => {
    const [tweet] = parseTweets(single);
    expect(tweet!.id).toBe(single.data.tweet_result_by_rest_id.rest_id);
    expect(tweet!.text.length).toBeGreaterThan(0);
  });

  it('reads the post and its replies on a post page (TweetDetail)', () => {
    const ids = parseTweets(detail).map((t) => t.id);
    expect(ids[0]).toBe('9000000000000000001');
    expect(ids.length).toBeGreaterThan(1);
  });

  it('cuts an escaped text where X says, and then unescapes it', () => {
    // A real reply: X's display range counts the escaped text (&amp; is five characters).
    const reply = parseTweets(detail).find((t) => t.text.includes('&'))!;
    expect(reply.text).toContain(' & ');
    expect(reply.text).not.toContain('&amp;');
    expect(reply.text.startsWith('@')).toBe(false); // the leading @mention is cut off
    expect(reply.text.endsWith('xxxxx xxx')).toBe(true); // nothing past the range is lost
  });

  it('reads the opened post once, from its entry, and not again from the slimmer copy X adds', () => {
    const own = detail.data.tweet_result_by_rest_id.result as any;
    expect(own.perspective).toBeUndefined();
    expect(own.counts.bookmark_count).toBeUndefined();
    for (const tweets of [parseTweets(detail), parseTweetsDeep(detail)]) {
      const copies = tweets.filter((t) => t.id === '9000000000000000001');
      expect(copies).toHaveLength(1);
      expect(copies[0]!.stats!.bookmarks).toBeGreaterThan(0);
    }
  });

  it('still reads that copy when it is the only one in the response', () => {
    const doc = clone(detail) as any;
    doc.data.threaded_conversation_with_injections_v2.instructions[1].entries.shift(); // drop the opened post's entry
    const ids = parseTweetsDeep(doc).map((t) => t.id);
    expect(ids.filter((id) => id === '9000000000000000001')).toHaveLength(1);
    expect(parseTweets(doc).map((t) => t.id)).toContain('9000000000000000001');
  });

  it('finds which post a post page is about', () => {
    expect(focalTweetIdOf(detail)).toBe('9000000000000000001');
    expect(focalTweetIdOf(bookmarks)).toBeNull();
    expect(focalTweetIdOf(null)).toBeNull();
  });

  it('takes the post page’s own post from the response, even when only posts above it are listed', () => {
    // X loading the earlier posts of a long reply chain: ancestors only, then the post X was asked about.
    const doc = clone(detail) as any;
    const thread = doc.data.threaded_conversation_with_injections_v2.instructions[1];
    const ancestor = clone(thread.entries[0]);
    ancestor.entry_id = 'tweet-9000000000000000777';
    ancestor.content.content.tweet_results.result.rest_id = '9000000000000000777';
    thread.entries = [ancestor];
    expect(focalTweetIdOf(doc)).toBe('9000000000000000001');
    doc.data.tweet_result_by_rest_id = { result: { rest_id: '9000000000000000001' } };
    expect(focalTweetIdOf(doc)).toBe('9000000000000000001');
    // Without it, the last `tweet-` entry is still the best guess (the old client never sends it).
    delete doc.data.tweet_result_by_rest_id;
    expect(focalTweetIdOf(doc)).toBe('9000000000000000777');
    doc.data.tweet_result_by_rest_id = { rest_id: 'not-an-id' };
    expect(focalTweetIdOf(doc)).toBe('9000000000000000777');
  });

  it('returns the author’s own follow-ups as the thread', () => {
    const doc = clone(detail) as any;
    const all = doc.data.threaded_conversation_with_injections_v2.instructions[1].entries;
    const root = all[0].content.content.tweet_results.result;
    const reply = all[1].content.items[0].item.content.tweet_results.result;
    reply.core = clone(root.core);
    expect(parseThread(doc, root.rest_id).map((t) => t.id)).toEqual([reply.rest_id]);
    expect(parseThread(detail, root.rest_id)).toEqual([]);
  });

  it('finds a post anywhere, quoted ones included', () => {
    const quotedId = result(bookmarks, 6).quoted_tweet_results.result.rest_id;
    expect(findTweet(bookmarks, quotedId)?.id).toBe(quotedId);
    expect(parseTweetsDeep(bookmarks).map((t) => t.id)).toContain(quotedId);
    expect(findTweet(single, single.data.tweet_result_by_rest_id.rest_id)?.author.handle).toMatch(/^user_/);
  });
});

describe('parseMutation on the new client', () => {
  it('reads the camelCase tweet id of BookmarkAdd and BookmarkDelete', () => {
    expect(parseMutation('{"queryId":"q","variables":{"tweetId":"2124201662315188246"}}')).toEqual({ tweetId: '2124201662315188246' });
  });
  it('still prefers nothing that is not a string', () => {
    expect(parseMutation('{"variables":{"tweetId":42}}')).toBeNull();
  });
});
