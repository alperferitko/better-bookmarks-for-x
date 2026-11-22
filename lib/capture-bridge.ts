import type { CaptureEvent, Tweet } from './types';
import type { InterceptorMessage } from './x/interceptor';
import { findTweet, folderIdFromUrl, parseFolders, parseMutation, parseThread, parseTweets, parseTweetsDeep, safeJson } from './x/parse';

const SEEN_LIMIT = 300;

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
      const tweet = findTweet(safeJson(text), id);
      if (tweet) return tweet;
    }
    return null;
  };

  const readTimeline = (url: string, text: string) => {
    unread.add(text);
    idle(() => {
      if (!unread.delete(text)) return;
      const json = safeJson(text);
      remember(parseTweetsDeep(json));
      if (!url.includes('/TweetDetail')) return;
      const focalId = focalTweetId(url);
      if (!focalId) return;
      const thread = parseThread(json, focalId);
      if (thread.length > 0) send({ kind: 'thread', tweetId: focalId, thread });
    });
  };

  const readBookmarkList = (message: Extract<InterceptorMessage, { kind: 'capture' }>) => {
    const health = (ok: boolean) => send({ kind: 'health', operation: message.operation, ok, status: message.status });
    if (message.status !== 200) return health(false);
    const json = safeJson(message.responseText);
    if (json === null) return health(false);
    const tweets = parseTweets(json);
    // Tweets are mentioned but none could be read: X has most likely changed its format.
    if (tweets.length === 0 && message.responseText.includes('"tweet_results"')) return health(false);
    health(true);
    if (tweets.length === 0) return;
    remember(tweets);
    const folderId = message.operation === 'BookmarkFolderTimeline' ? folderIdFromUrl(message.url) : null;
    send(folderId ? { kind: 'bookmarks', tweets, folderId } : { kind: 'bookmarks', tweets });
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
        case 'BookmarkFoldersSlice': {
          if (message.status !== 200) return;
          const folders = parseFolders(safeJson(message.responseText));
          if (folders.length > 0) send({ kind: 'folders', folders });
          return;
        }
        case 'CreateBookmark':
        case 'BookmarkToFolder': {
          const target = message.status === 200 ? parseMutation(message.requestBody) : null;
          if (!target) return;
          const tweet = lookup(target.tweetId);
          send({ kind: 'created', tweetId: target.tweetId, tweet, ...(target.folderId ? { folderId: target.folderId } : {}) });
          return;
        }
        case 'DeleteBookmark': {
          const target = message.status === 200 ? parseMutation(message.requestBody) : null;
          if (target) send({ kind: 'deleted', tweetId: target.tweetId });
          return;
        }
      }
    },
  };
}

function focalTweetId(url: string): string | null {
  try {
    const variables = new URL(url, 'https://x.com').searchParams.get('variables');
    const id = variables ? (safeJson(variables) as { focalTweetId?: unknown } | null)?.focalTweetId : null;
    return typeof id === 'string' ? id : null;
  } catch {
    return null;
  }
}
