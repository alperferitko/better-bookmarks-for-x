import type { CaptureEvent, Tweet } from './types';
import type { InterceptorMessage } from './x/interceptor';
import { operationNameOf } from './x/endpoints';
import { findTweetLoosely, focalTweetIdOf, folderIdFromUrl, isBookmarkListShape, parseFolders, parseListed, parseListedDeep, parseMutation, parseThread, safeJson } from './x/parse';

const SEEN_LIMIT = 300;

/** Says on the console (only there) that posts were read by the fallback reader: X has most likely renamed something. */
function noteFallback(operation: string, url: string, count: number): void {
  console.info(`[bbx] read ${count} post(s) with the fallback reader (${operation} ${operationNameOf(url) || url}): X has likely changed its format`);
}

type Options = {
  send: (event: CaptureEvent) => void;
  /** Runs work when the browser has nothing better to do. */
  idle: (work: () => void) => void;
};

/**
 * Turns the raw responses the interceptor copies into capture events.
 *
 * Browsing must stay free: a timeline response is only remembered here and
 * read later, when the browser is idle, so that a tweet's content is at hand
 * if the user bookmarks it. Nothing from a timeline is ever sent anywhere
 * unless the user bookmarks that tweet.
 */
export function createBridge({ send, idle }: Options) {
  /** Recently seen tweets, oldest first. */
  const seen = new Map<string, Tweet>();
  /** Timeline responses waiting for their idle pass. */
  const unread = new Set<string>();

  const remember = (tweets: Tweet[]) => {
    for (const tweet of tweets) {
      seen.delete(tweet.id);
      seen.set(tweet.id, tweet);
    }
    while (seen.size > SEEN_LIMIT) seen.delete(seen.keys().next().value!);
  };

  const lookup = (id: string): Tweet | null => {
    const known = seen.get(id);
    if (known) return known;
    for (const text of unread) {
      if (!text.includes(id)) continue;
      const tweet = findTweetLoosely(safeJson(text), id);
      if (tweet) return tweet;
    }
    return null;
  };

  const readTimeline = (url: string, text: string) => {
    unread.add(text);
    idle(() => {
      if (!unread.delete(text)) return;
      const json = safeJson(text);
      const { tweets, fallback } = parseListedDeep(json);
      if (fallback) noteFallback('Timeline', url, tweets.length);
      remember(tweets);
      if (!url.includes('/TweetDetail')) return;
      // The old client names the opened post in the address; the new one may not, but its response still shows it.
      const focalId = focalTweetId(url) ?? focalTweetIdOf(json);
      if (!focalId) return;
      const thread = parseThread(json, focalId);
      if (thread.length > 0) send({ kind: 'thread', tweetId: focalId, thread });
    });
  };

  const readBookmarkList = (message: Extract<InterceptorMessage, { kind: 'capture' }>, parsed?: unknown) => {
    const health = (ok: boolean) => send({ kind: 'health', operation: message.operation, ok, status: message.status });
    if (message.status !== 200) return health(false);
    const json = parsed ?? safeJson(message.responseText);
    if (json === null) return health(false);
    const { tweets, fallback } = parseListed(json);
    // Tweets are mentioned but none could be read: X has most likely changed its format.
    if (tweets.length === 0 && message.responseText.includes('"tweet_results"')) return health(false);
    health(true);
    if (tweets.length === 0) return;
    if (fallback) noteFallback(message.operation, message.url, tweets.length);
    remember(tweets);
    // A renamed folder list still names its folder in the request's variables.
    const folderId = message.operation === 'BookmarkFolderTimeline' || message.operation === 'Unknown' ? folderIdFromUrl(message.url) : null;
    send(folderId ? { kind: 'bookmarks', tweets, folderId } : { kind: 'bookmarks', tweets });
  };

  /**
   * An operation the extension does not know by name (X may have renamed
   * one). It is read when the browser is idle, like a timeline; if its shape
   * is a bookmark list, it is taken as one, otherwise its posts are only
   * remembered, as a timeline's are.
   */
  const readUnknown = (message: Extract<InterceptorMessage, { kind: 'capture' }>) => {
    if (message.status !== 200) return;
    const text = message.responseText;
    unread.add(text);
    idle(() => {
      if (!unread.delete(text)) return;
      const json = safeJson(text);
      if (json === null) return;
      if (isBookmarkListShape(json, operationNameOf(message.url))) {
        console.info(`[bbx] took the unknown operation ${operationNameOf(message.url) || message.url} as a bookmark list, by its shape`);
        return readBookmarkList(message, json);
      }
      const { tweets } = parseListedDeep(json);
      remember(tweets);
    });
  };

  return {
    handle(message: InterceptorMessage): void {
      if (message.kind !== 'capture') return;
      switch (message.operation) {
        case 'Timeline':
          readTimeline(message.url, message.responseText);
          return;
        case 'Bookmarks':
        case 'BookmarkFolderTimeline':
          readBookmarkList(message);
          return;
        case 'Unknown':
          readUnknown(message);
          return;
        case 'BookmarkFoldersSlice': {
          if (message.status !== 200) return;
          const folders = parseFolders(safeJson(message.responseText));
          if (folders.length > 0) send({ kind: 'folders', folders });
          return;
        }
        case 'CreateBookmark':
        case 'BookmarkToFolder': {
          const target = mutationAccepted(message) ? parseMutation(message.requestBody) : null;
          if (!target) return;
          const tweet = lookup(target.tweetId);
          send({ kind: 'created', tweetId: target.tweetId, tweet, ...(target.folderId ? { folderId: target.folderId } : {}) });
          return;
        }
        case 'DeleteBookmark': {
          const target = mutationAccepted(message) ? parseMutation(message.requestBody) : null;
          if (target) send({ kind: 'deleted', tweetId: target.tweetId });
          return;
        }
      }
    },
  };
}

/**
 * Whether X did what a bookmark request asked. Besides a failed status, X can
 * answer 200 with only an error in the body (for example when it refuses).
 */
export function mutationAccepted(message: { status: number; responseText: string }): boolean {
  if (message.status !== 200) return false;
  const body = safeJson(message.responseText) as { data?: unknown; errors?: unknown } | null;
  const failed = Array.isArray(body?.errors) && body.errors.length > 0;
  const done = typeof body?.data === 'object' && body.data !== null && Object.values(body.data).some((value) => value != null);
  return !failed || done;
}

function focalTweetId(url: string): string | null {
  try {
    const variables = new URL(url, 'https://x.com').searchParams.get('variables');
    const parsed = variables ? (safeJson(variables) as { focalTweetId?: unknown; focal_tweet_id?: unknown } | null) : null;
    const id = parsed?.focalTweetId ?? parsed?.focal_tweet_id;
    return typeof id === 'string' ? id : null;
  } catch {
    return null;
  }
}
