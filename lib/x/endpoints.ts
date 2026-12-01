/**
 * Maps X's internal GraphQL operation names to the few kinds of traffic Raf
 * cares about. These names are undocumented and can change without notice;
 * this table is the only place that knows them.
 *
 * X has two web clients. The old one calls x.com/i/api/graphql/<id>/<Name>;
 * the new one calls api.x.com/graphql/<id>/<Name> and renamed some of the
 * operations. Both are listed, so either client is understood.
 */
export type XOperation =
  | 'Bookmarks'
  | 'BookmarkFolderTimeline'
  | 'BookmarkFoldersSlice'
  | 'CreateBookmark'
  | 'DeleteBookmark'
  | 'BookmarkToFolder'
  | 'Timeline'
  /**
   * An operation this table does not know whose name suggests it reads posts
   * (X may have renamed a known one). Its response is told apart by shape:
   * see isBookmarkListShape in parse.ts.
   */
  | 'Unknown';

const OPERATIONS: Record<string, XOperation> = {
  Bookmarks: 'Bookmarks',
  BookmarkSearchTimeline: 'Bookmarks',
  BookmarkFolderTimeline: 'BookmarkFolderTimeline',
  BookmarkFoldersSlice: 'BookmarkFoldersSlice',
  CreateBookmark: 'CreateBookmark',
  DeleteBookmark: 'DeleteBookmark',
  bookmarkTweetToFolder: 'BookmarkToFolder',
  // The new client's names for the same things.
  BookmarkTimeline: 'Bookmarks',
  BookmarkAdd: 'CreateBookmark',
  BookmarkDelete: 'DeleteBookmark',
  // Lists a tweet can be bookmarked from: kept only so a freshly bookmarked
  // tweet's content is already at hand.
  HomeTimeline: 'Timeline',
  HomeLatestTimeline: 'Timeline',
  TweetDetail: 'Timeline',
  UserTweets: 'Timeline',
  UserTweetsAndReplies: 'Timeline',
  UserMedia: 'Timeline',
  SearchTimeline: 'Timeline',
  ListLatestTweetsTimeline: 'Timeline',
  Likes: 'Timeline',
  // The new client's post page and profile.
  TweetResultByRestId: 'Timeline',
  UserOriginalsTimeline: 'Timeline',
};

/** Where X's web app talks to its API, in both clients. */
const HOSTS = new Set(['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com', 'api.x.com', 'api.twitter.com']);
const GRAPHQL_PATH = /^\/(i\/api\/)?graphql\/([\w-]+)\/(\w+)/;
/** The new client's home timeline, a REST call rather than GraphQL. */
const REST_TIMELINE = /\/1\.1\/flow\/timeline\.json$/;

export type GraphqlRequest = {
  /** Where requests of this client go: '/i/api/graphql/' (old) or e.g. 'https://api.x.com/graphql/' (new). */
  base: string;
  queryId: string;
  name: string;
};

function parse(url: string): URL | null {
  if (!url) return null;
  try {
    const parsed = new URL(url, 'https://x.com');
    return HOSTS.has(parsed.hostname) ? parsed : null;
  } catch {
    return null;
  }
}

/** Splits one of X's GraphQL addresses into its parts; null for anything else. */
export function graphqlRequest(url: string): GraphqlRequest | null {
  if (!url.includes('graphql/')) return null;
  const parsed = parse(url);
  const match = parsed ? GRAPHQL_PATH.exec(parsed.pathname) : null;
  if (!parsed || !match) return null;
  // The old client's calls are same-origin, so they stay relative and work on x.com and twitter.com alike.
  const base = match[1] ? '/i/api/graphql/' : `${parsed.origin}/graphql/`;
  return { base, queryId: match[2]!, name: match[3]! };
}

export function classifyRequest(url: string): XOperation | null {
  const name = graphqlRequest(url)?.name;
  if (name) return Object.hasOwn(OPERATIONS, name) ? (OPERATIONS[name] ?? null) : null;
  if (url.includes('/1.1/flow/timeline.json')) {
    const parsed = parse(url);
    if (parsed && REST_TIMELINE.test(parsed.pathname)) return 'Timeline';
  }
  return null;
}

/** Names of operations that read posts or lists of them, in either client's style. */
const READS_POSTS = /bookmark|timeline|tweet|post|thread|conversation|search|likes|media|detail/i;
/** Names of operations that change something: their answers hold no posts worth reading. */
const CHANGES = /^(create|delete|add|remove|update|set|mute|unmute|block|unblock|follow|unfollow|favorite|unfavorite|pin|unpin|hide|unhide|report)|mutation$|(add|delete|remove|create|update)$/i;

/**
 * The kind of traffic a request is: a known operation (classifyRequest), or
 * 'Unknown' for a GraphQL read the table does not know but whose name
 * suggests posts, so that a renamed operation is still looked at.
 */
export function classifyRequestLoosely(url: string): XOperation | null {
  const known = classifyRequest(url);
  if (known) return known;
  const name = graphqlRequest(url)?.name;
  if (!name || Object.hasOwn(OPERATIONS, name)) return null;
  // A version suffix (BookmarkAddV2, likeButton_v3Mutation) says nothing about what it does.
  const plain = name.replace(/_?v\d+$/i, '');
  return READS_POSTS.test(plain) && !CHANGES.test(plain) ? 'Unknown' : null;
}

/** The operation name in one of X's GraphQL addresses, or '' for anything else. */
export function operationNameOf(url: string): string {
  return graphqlRequest(url)?.name ?? '';
}
