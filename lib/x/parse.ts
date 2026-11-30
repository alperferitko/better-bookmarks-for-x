import { pickVideos } from './video';
import type { Media, Tweet, XFolder } from '../types';

/**
 * Turns X's internal responses into the extension's own plain shapes. Everything that
 * knows what X's JSON looks like lives in this folder; when X changes its
 * format, this is the file to fix (and scripts/make-fixtures.mjs, or
 * scripts/make-fixtures-new.mjs for the new web client, to re-record the
 * fixtures its tests run on).
 *
 * Nothing here throws on unexpected input: a tweet that cannot be read is
 * skipped and the rest of the response is still used.
 */

type Json = Record<string, any>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

export function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// --- one tweet --------------------------------------------------------------

function decodeEntities(text: string): string {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function expandUrls(text: string, urls: unknown): string {
  if (!Array.isArray(urls)) return text;
  let out = text;
  for (const entry of urls) {
    if (isObject(entry) && typeof entry.url === 'string' && typeof entry.expanded_url === 'string') {
      out = out.split(entry.url).join(entry.expanded_url);
    }
  }
  return out;
}

/**
 * X has two web clients with two shapes of post. The old one puts nearly
 * everything under `legacy`; the new one has `details`, `counts`,
 * `media_entities2`, `url_entities` and `perspective`, and keeps only a few
 * fields in `legacy`. Every reader below checks both homes.
 */
const isNewShape = (result: Json): boolean => isObject(result.details);

/** The part of a text inside `range`. X counts characters, not UTF-16 units: an emoji is one position. */
function cut(full: string, range: unknown): string {
  return Array.isArray(range) && range.length === 2 ? Array.from(full).slice(range[0], range[1]).join('') : full;
}

/** The t.co links X appends for attached media: they are not part of what the author wrote. */
function mediaLinks(result: Json): string[] {
  const links: string[] = [];
  for (const media of Array.isArray(result.legacy?.entities?.media) ? result.legacy.entities.media : []) {
    if (isObject(media) && typeof media.url === 'string') links.push(media.url);
  }
  // The new client does not name the link, only where it sits in the full text.
  const full = result.details?.full_text;
  if (typeof full === 'string') {
    for (const media of Array.isArray(result.media_entities2) ? result.media_entities2 : []) {
      const link = isObject(media) ? cut(full, media.indices) : '';
      if (/^https:\/\/t\.co\/\w+$/.test(link)) links.push(link);
    }
  }
  return links;
}

function tweetText(result: Json): string {
  const article = result.article?.article_results?.result;
  if (isObject(article) && typeof article.title === 'string') {
    return [article.title, article.preview_text].filter((part) => typeof part === 'string' && part).join('\n\n');
  }

  const newShape = isNewShape(result);
  const note = result.note_tweet?.note_tweet_results?.result;
  let text: string;
  if (isObject(note) && typeof note.text === 'string') {
    text = expandUrls(note.text, note.entity_set?.urls);
  } else {
    const source: Json = (newShape ? result.details : result.legacy) ?? {};
    const full = typeof source.full_text === 'string' ? source.full_text : '';
    text = expandUrls(cut(full, source.display_text_range), newShape ? result.url_entities : source.entities?.urls);
  }
  for (const link of mediaLinks(result)) text = text.split(link).join('');
  // Both clients escape &, < and > in post text. The display range counts the
  // escaped text, so the text is cut first and unescaped after.
  return decodeEntities(text).trim();
}

function toMedia(raw: unknown): Media | null {
  if (!isObject(raw) || typeof raw.media_url_https !== 'string') return null;
  const media: Media = {
    type: raw.type === 'video' ? 'video' : raw.type === 'animated_gif' ? 'gif' : 'photo',
    previewUrl: raw.media_url_https,
    width: Number(raw.original_info?.width) || 0,
    height: Number(raw.original_info?.height) || 0,
  };
  if (media.type !== 'photo') {
    const variants: Json[] = Array.isArray(raw.video_info?.variants) ? raw.video_info.variants.filter(isObject) : [];
    Object.assign(media, pickVideos(variants));
    const duration = Number(raw.video_info?.duration_millis);
    if (duration > 0) media.durationMs = duration;
  }
  return media;
}

/** Some tweets arrive wrapped in a visibility notice; the tweet itself is inside. */
function unwrap(result: unknown): Json | null {
  if (!isObject(result)) return null;
  const inner = isObject(result.tweet) ? result.tweet : result;
  return isTweetNode(inner) ? inner : null;
}

/** A post in either client's shape, as opposed to a wrapper or reference that only carries its id. */
const isTweetNode = (node: Json): boolean => typeof node.rest_id === 'string' && (isObject(node.legacy) || isObject(node.details));

function toTweet(raw: unknown, allowQuote = true): Tweet | null {
  try {
    const result = unwrap(raw);
    if (!result) return null; // deleted, withheld or otherwise unavailable
    const legacy: Json = isObject(result.legacy) ? result.legacy : {};
    const details: Json = isObject(result.details) ? result.details : {};
    const counts: Json = isObject(result.counts) ? result.counts : legacy;
    const perspective: Json = isObject(result.perspective) ? result.perspective : legacy;
    const user = result.core?.user_results?.result;
    if (!isObject(user)) return null;
    // X has moved these fields over time; both homes are checked.
    const handle = user.core?.screen_name ?? user.legacy?.screen_name;
    if (typeof handle !== 'string' || !handle) return null;
    const name = user.core?.name ?? user.legacy?.name;
    const avatarUrl = user.avatar?.image_url ?? user.legacy?.profile_image_url_https;

    const rawMedia: unknown[] = Array.isArray(legacy.extended_entities?.media)
      ? legacy.extended_entities.media
      : Array.isArray(result.media_entities2)
        ? result.media_entities2
        : [];
    const tweet: Tweet = {
      id: result.rest_id,
      url: `https://x.com/${handle}/status/${result.rest_id}`,
      author: {
        id: typeof user.rest_id === 'string' ? user.rest_id : '',
        name: typeof name === 'string' ? name : handle,
        handle,
        avatarUrl: typeof avatarUrl === 'string' ? avatarUrl : '',
      },
      text: tweetText(result),
      createdAt: Number(details.created_at_ms) || Date.parse(legacy.created_at) || 0,
      media: rawMedia.map(toMedia).filter((m): m is Media => m !== null),
      conversationId: typeof legacy.conversation_id_str === 'string' ? legacy.conversation_id_str : result.rest_id,
    };
    if (legacy.possibly_sensitive === true) tweet.sensitive = true;
    const count = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
    tweet.stats = {
      replies: count(counts.reply_count),
      reposts: count(counts.retweet_count),
      likes: count(counts.favorite_count),
      bookmarks: count(counts.bookmark_count),
      views: result.views?.count === undefined ? null : count(result.views.count),
      ...(perspective.favorited === true ? { liked: true } : {}),
      ...(perspective.retweeted === true ? { reposted: true } : {}),
    };
    const translated = result.grok_translated_post_with_availability;
    if (isObject(translated) && translated.is_available !== false && isObject(translated.data)) {
      const { translation, source_language, destination_language, entities } = translated.data;
      if (typeof translation === 'string' && translation.trim()) {
        const text = expandUrls(translation, entities?.urls);
        tweet.translation = {
          text: decodeEntities(text).trim(),
          from: typeof source_language === 'string' ? source_language : '',
          to: typeof destination_language === 'string' ? destination_language : '',
        };
      }
    }
    if (allowQuote) {
      const quoted = toTweet(result.quoted_status_result?.result ?? result.quoted_tweet_results?.result, false);
      if (quoted) tweet.quoted = quoted;
    }
    return tweet;
  } catch {
    return null;
  }
}

// --- whole responses --------------------------------------------------------

/** The key that holds {result: <post>} for each entry of a list. */
const LISTED_KEY = 'tweet_results';

/**
 * The new client's single post (TweetResultByRestId). Its post page
 * (TweetDetail) sends one too, beside the entries: a slimmer copy of the
 * opened post, without what the user did to it or its bookmark count. So it
 * is read only when the response has no other copy of that post.
 */
const SPARE_KEY = 'tweet_result_by_rest_id';

/** The tweets, then each spare whose post was not already among them. */
function withSpares(tweets: Tweet[], spares: Tweet[]): Tweet[] {
  const ids = new Set(tweets.map((t) => t.id));
  return [...tweets, ...spares.filter((t) => !ids.has(t.id))];
}

/**
 * Every tweet listed in a timeline-shaped response, in list order. The walk is
 * by key rather than by fixed path, so it works for the bookmark list, folder
 * lists, the home timeline and tweet pages alike.
 */
export function parseTweets(response: unknown): Tweet[] {
  const tweets: Tweet[] = [];
  const spares: Tweet[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (!isObject(node)) return;
    for (const [key, value] of Object.entries(node)) {
      if (key === LISTED_KEY || key === SPARE_KEY) {
        const tweet = toTweet(isObject(value) ? value.result : null);
        if (tweet) (key === SPARE_KEY ? spares : tweets).push(tweet);
      } else {
        walk(value);
      }
    }
  };
  walk(response);
  return withSpares(tweets, spares);
}

// quoted_tweet_results is the new client's name for quoted_status_result.
const NESTED_KEYS = new Set([LISTED_KEY, 'retweeted_status_result', 'quoted_status_result', 'quoted_tweet_results']);

/** Like parseTweets, plus the originals behind retweets and the tweets being quoted. */
export function parseTweetsDeep(response: unknown): Tweet[] {
  const tweets: Tweet[] = [];
  const spares: Tweet[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (!isObject(node)) return;
    for (const [key, value] of Object.entries(node)) {
      if ((NESTED_KEYS.has(key) || key === SPARE_KEY) && isObject(value)) {
        const tweet = toTweet(value.result, false);
        if (tweet) (key === SPARE_KEY ? spares : tweets).push(tweet);
      }
      walk(value);
    }
  };
  walk(response);
  return withSpares(tweets, spares);
}

/** Finds one tweet by id anywhere in a response, including inside a retweet or quote. */
export function findTweet(response: unknown, id: string): Tweet | null {
  let found: Tweet | null = null;
  const walk = (node: unknown): void => {
    if (found) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (!isObject(node)) return;
    if (node.rest_id === id && isTweetNode(node)) {
      found = toTweet(node);
      if (found) return;
    }
    for (const value of Object.values(node)) walk(value);
  };
  walk(response);
  return found;
}

/** The follow-up tweets the root's author added to the same conversation, oldest first. */
export function parseThread(response: unknown, rootId: string): Tweet[] {
  const tweets = parseTweets(response);
  const root = tweets.find((t) => t.id === rootId);
  if (!root) return [];
  const later = (id: string) => {
    try {
      return BigInt(id) > BigInt(rootId);
    } catch {
      return false;
    }
  };
  return tweets
    .filter((t) => t.conversationId === root.conversationId && t.author.id === root.author.id && later(t.id))
    .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
}

/**
 * Which post a post page (TweetDetail) is about, read from the response
 * itself, for when the request's address does not say. The new client names
 * it outright in tweet_result_by_rest_id. Otherwise: the posts above it in a
 * reply chain and the post itself are `tweet-<id>` entries, and replies come
 * after it as `conversationthread-…` modules, so it is the last `tweet-`
 * entry. That guess is wrong for a page of only the posts above it, which is
 * why X's own answer is preferred.
 */
export function focalTweetIdOf(response: unknown): string | null {
  const data = (response as Json | null)?.data;
  const instructions = data?.threaded_conversation_with_injections_v2?.instructions;
  if (!Array.isArray(instructions)) return null;
  const named = data.tweet_result_by_rest_id?.rest_id ?? data.tweet_result_by_rest_id?.result?.rest_id;
  if (typeof named === 'string' && /^\d+$/.test(named)) return named;
  let focal: string | null = null;
  for (const instruction of instructions) {
    for (const entry of Array.isArray(instruction?.entries) ? instruction.entries : []) {
      // entry_id in the new client, entryId in the old one.
      const id = /^tweet-(\d+)$/.exec(String(entry?.entry_id ?? entry?.entryId ?? ''))?.[1];
      if (id) focal = id;
    }
  }
  return focal;
}

/** The user's own bookmark folders on X (a Premium feature). */
export function parseFolders(response: unknown): XFolder[] {
  const items = (response as Json | null)?.data?.viewer?.user_results?.result?.bookmark_collections_slice?.items;
  if (!Array.isArray(items)) return [];
  const folders: XFolder[] = [];
  for (const item of items) {
    if (isObject(item) && typeof item.id === 'string' && typeof item.name === 'string') {
      folders.push({ id: item.id, name: item.name });
    }
  }
  return folders;
}

/** Reads which tweet (and folder) a bookmark add/remove request is about. */
export function parseMutation(requestBody: string | null): { tweetId: string; folderId?: string } | null {
  if (!requestBody) return null;
  const variables = (safeJson(requestBody) as Json | null)?.variables;
  if (!isObject(variables)) return null;
  // tweet_id in the old client (CreateBookmark), tweetId in the new one (BookmarkAdd).
  const tweetId = variables.tweet_id ?? variables.tweetId;
  if (typeof tweetId !== 'string') return null;
  const folderId = variables.bookmark_collection_id;
  return typeof folderId === 'string' ? { tweetId, folderId } : { tweetId };
}

/** The folder a folder-timeline request is listing, from its query string. */
export function folderIdFromUrl(url: string): string | null {
  try {
    const variables = new URL(url, 'https://x.com').searchParams.get('variables');
    const folderId = variables ? (safeJson(variables) as Json | null)?.bookmark_collection_id : null;
    return typeof folderId === 'string' ? folderId : null;
  } catch {
    return null;
  }
}
