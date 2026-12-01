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
  const tweets = parseListed(response).tweets;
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

// --- when X renames something -------------------------------------------------
//
// The readers above know X's operation names and the keys posts sit under
// (tweet_results, tweet_result_by_rest_id, …). When X renames one, they find
// nothing, and without a fallback the data is silently lost until a release.
// The fallback below looks for post-shaped objects anywhere in the JSON
// instead. A post it can read in full (the post object itself kept its shape)
// is as good as one the exact readers find; one it can only partly read is
// marked `partial`, shown with what is known, and completed by the next
// response that carries it in a known shape.

/** How deep and how wide the fallback walks, so an unexpected response costs a bounded amount. */
const WALK_LIMITS = { depth: 48, nodes: 250_000 };

const ID = /^\d{1,25}$/;
const HANDLE = /^\w{1,15}$/;

/** Keys under which a post carries other posts: never mistaken for the post's own author. */
const OTHER_POSTS = /quot|retweet|repost|parent|reply|thread|conversation/i;

const asId = (value: unknown): string | null => (typeof value === 'string' && ID.test(value) ? value : null);
const firstString = (...values: unknown[]): string | null => (values.find((v) => typeof v === 'string') as string | undefined) ?? null;

/** The user in either schema family: a handle, and whatever else is there. */
function looseUser(node: Json): Tweet['author'] | null {
  const handle = firstString(node.core?.screen_name, node.legacy?.screen_name, node.screen_name, node.handle, node.username);
  if (!handle || !HANDLE.test(handle)) return null;
  const name = firstString(node.core?.name, node.legacy?.name, node.name);
  const avatar = firstString(node.avatar?.image_url, node.legacy?.profile_image_url_https, node.profile_image_url_https, node.avatar_url);
  return { id: asId(node.rest_id) ?? asId(node.id_str) ?? asId(node.id) ?? '', name: name || handle, handle, avatarUrl: avatar ?? '' };
}

/** The post's author: a user object a few levels down, not inside a quoted or reposted post. */
function looseAuthor(post: Json): Tweet['author'] | null {
  let level: Json[] = [post];
  for (let depth = 0; depth < 4 && level.length > 0; depth++) {
    const next: Json[] = [];
    for (const node of level) {
      for (const [key, value] of Object.entries(node)) {
        if (!isObject(value) || Array.isArray(value) || OTHER_POSTS.test(key)) continue;
        const user = looseUser(value);
        if (user) return user;
        next.push(value);
      }
    }
    level = next.slice(0, 50);
  }
  return null;
}

/** The post's own text: on it, or one level down (details, legacy, a long post's note), never in a user. */
function looseText(post: Json): string | null {
  const note = post.note_tweet?.note_tweet_results?.result?.text;
  if (typeof note === 'string') return note;
  const own = firstString(post.full_text, post.text);
  if (own !== null) return own;
  for (const [key, value] of Object.entries(post)) {
    if (!isObject(value) || Array.isArray(value) || OTHER_POSTS.test(key) || looseUser(value)) continue;
    const inner = firstString(value.full_text, value.text);
    if (inner !== null) return inner;
  }
  return null;
}

/**
 * What can be read of a post-shaped object whose shape is not fully known: an
 * id, a text and an author with a handle, at the least. Null for anything else.
 */
function looseTweet(node: Json): Tweet | null {
  const id = asId(node.rest_id) ?? asId(node.id_str) ?? asId(node.legacy?.id_str) ?? asId(node.id);
  if (!id) return null;
  const rawText = looseText(node);
  if (rawText === null) return null;
  const author = looseAuthor(node);
  if (!author) return null;
  const legacy: Json = isObject(node.legacy) ? node.legacy : {};
  const details: Json = isObject(node.details) ? node.details : {};
  const createdMs = Number(details.created_at_ms ?? node.created_at_ms);
  const createdText = firstString(legacy.created_at, node.created_at, details.created_at);
  const rawMedia = [legacy.extended_entities?.media, node.media_entities2, node.extended_entities?.media, node.media].find(Array.isArray) ?? [];
  let text = rawText;
  try {
    // Where the post still has a known shape, its text is cleaned up the same way.
    if (isObject(node.legacy) || isObject(node.details)) text = tweetText(node);
  } catch {
    // Keep the raw text.
  }
  return {
    id,
    url: `https://x.com/${author.handle}/status/${id}`,
    author,
    text: decodeEntities(text).trim(),
    createdAt: createdMs > 0 ? createdMs : (createdText ? Date.parse(createdText) : 0) || 0,
    media: (rawMedia as unknown[]).map(toMedia).filter((m): m is Media => m !== null),
    conversationId: asId(legacy.conversation_id_str) ?? asId(node.conversation_id_str) ?? id,
    partial: true,
  };
}

/** A post found by the fallback, with the object it was read from. */
type Found = { tweet: Tweet; node: Json };

/**
 * Every post-shaped object in a response, in document order, each once. A
 * post the exact reader can still read is read by it; anything else
 * post-shaped is read loosely and marked partial. With `deep`, the posts
 * inside posts (quoted, reposted) are listed too; without, only the
 * outermost ones, as in a list.
 */
function walkPosts(response: unknown, deep: boolean): Found[] {
  const found: Found[] = [];
  const ids = new Set<string>();
  let budget = WALK_LIMITS.nodes;
  const walk = (node: unknown, depth: number): void => {
    if (budget-- <= 0 || depth > WALK_LIMITS.depth) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    if (!isObject(node)) return;
    // A post whose own shape is known but whose author has moved is still read loosely.
    const tweet = (isTweetNode(node) ? toTweet(node, !deep) : null) ?? looseTweet(node);
    if (tweet) {
      if (!ids.has(tweet.id)) {
        ids.add(tweet.id);
        found.push({ tweet, node });
      }
      if (!deep) return;
    }
    for (const value of Object.values(node)) walk(value, depth + 1);
  };
  walk(response, 0);
  return found;
}

/** The fallback alone: every post-shaped object in a response (see walkPosts). */
export function findPostsLoosely(response: unknown, deep = false): Tweet[] {
  return walkPosts(response, deep).map((f) => f.tweet);
}

/**
 * The posts listed in a response: the exact reader's, or when it finds none,
 * the fallback's. `fallback` says which one answered, so a caller can note
 * that X's format has drifted.
 */
export function parseListed(response: unknown): { tweets: Tweet[]; fallback: boolean } {
  const tweets = parseTweets(response);
  if (tweets.length > 0) return { tweets, fallback: false };
  const loose = findPostsLoosely(response);
  return { tweets: loose, fallback: loose.length > 0 };
}

/** Like parseListed, with the posts inside posts (see parseTweetsDeep). */
export function parseListedDeep(response: unknown): { tweets: Tweet[]; fallback: boolean } {
  const tweets = parseTweetsDeep(response);
  if (tweets.length > 0) return { tweets, fallback: false };
  const loose = findPostsLoosely(response, true);
  return { tweets: loose, fallback: loose.length > 0 };
}

/** findTweet, then the fallback when X's shape has drifted. */
export function findTweetLoosely(response: unknown, id: string): Tweet | null {
  return findTweet(response, id) ?? findPostsLoosely(response, true).find((t) => t.id === id) ?? null;
}

/** Whether X says the signed-in user has bookmarked this post, in either client's shape; undefined when it does not say. */
function bookmarkedFlag(node: Json): boolean | undefined {
  const inner = isObject(node.tweet) ? node.tweet : node;
  const flag = inner.perspective?.bookmarked ?? inner.legacy?.bookmarked ?? inner.bookmarked;
  return typeof flag === 'boolean' ? flag : undefined;
}

const entryIdOf = (entry: Json): string => String(entry.entry_id ?? entry.entryId ?? '');
const isCursorEntry = (entry: Json): boolean =>
  /^cursor-/.test(entryIdOf(entry)) ||
  /cursor/i.test(String(entry.content?.__typename ?? '')) ||
  typeof (entry.content?.cursor_type ?? entry.content?.cursorType) === 'string';

/**
 * Whether a response is a list of the user's bookmarks, told by its shape
 * rather than its name: a timeline (entries, with cursor entries to page on)
 * whose post entries are bookmarks. They are, when the operation's name or a
 * key on the way to the entries says so, or when X marks every listed post
 * as bookmarked by the viewer. A home timeline has the same entries, which is
 * why the bookmark mark is required too.
 */
export function isBookmarkListShape(response: unknown, operationName = ''): boolean {
  let budget = WALK_LIMITS.nodes;
  let verdict = false;
  const named = /bookmark/i.test(operationName);
  const walk = (node: unknown, path: string, depth: number): void => {
    if (verdict || budget-- <= 0 || depth > WALK_LIMITS.depth || !isObject(node)) return;
    if (Array.isArray(node)) {
      const entries = node.filter((item): item is Json => isObject(item) && entryIdOf(item) !== '');
      if (entries.length > 0 && entries.length === node.length) {
        verdict = judgeEntries(entries, named || /bookmark/i.test(path));
        if (verdict) return;
      }
      for (const item of node) walk(item, path, depth + 1);
      return;
    }
    for (const [key, value] of Object.entries(node)) walk(value, `${path}/${key}`, depth + 1);
  };
  walk(response, '', 0);
  return verdict;
}

function judgeEntries(entries: Json[], named: boolean): boolean {
  if (!entries.some(isCursorEntry)) return false;
  const posts = entries.filter((entry) => !isCursorEntry(entry)).flatMap((entry) => walkPosts(entry, false));
  if (posts.length === 0) return false;
  if (named) return true;
  return posts.every(({ node }) => bookmarkedFlag(node) === true);
}
