import type { CaptureEvent, Tweet } from './types';
import type { InterceptorMessage } from './x/interceptor';
import { graphqlRequest, isFirstPage } from './x/endpoints';
import { findTweet, focalTweetIdOf, folderIdFromUrl, parseFolders, parseMutation, parseThread, parseTweets, parseTweetsDeep, safeJson } from './x/parse';

const SEEN_LIMIT = 300;
/** Timeline responses kept unread: the last few screens of scrolling. */
const UNREAD_LIMIT = 40;

type Options = {
  send: (event: CaptureEvent) => void;
  /** Runs work when the browser has nothing better to do. */
  idle: (work: () => void) => void;
};

/**
 * Turns the raw responses the interceptor copies into capture events.
 *
 * Browsing must stay free: a timeline response is only kept here, and read
 * only if the user bookmarks one of its posts, so that its content is at hand. Nothing from a timeline is ever sent anywhere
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
    while (unread.size > UNREAD_LIMIT) unread.delete(unread.values().next().value!);
    // A timeline is only looked into if the user bookmarks one of its posts (see lookup):
    // scrolling Home or a profile costs nothing more than keeping the text. An opened post
    // is read now, for the posts that follow it in its thread.
    if (!url.includes('/TweetDetail')) return;
    idle(() => {
      if (!unread.delete(text)) return;
      const json = safeJson(text);
      remember(parseTweetsDeep(json));
      // The old client names the opened post in the address; the new one may not, but its response still shows it.
      const focalId = focalTweetId(url) ?? focalTweetIdOf(json);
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
    if (folderId) return send({ kind: 'bookmarks', tweets, folderId });
    // Search results are not in the order the bookmarks were made.
    if (graphqlRequest(message.url)?.name === 'BookmarkSearchTimeline') return send({ kind: 'bookmarks', tweets });
    send({ kind: 'bookmarks', tweets, first: isFirstPage(message.url) });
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
