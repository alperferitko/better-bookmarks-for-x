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
  | 'Timeline';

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
  likesQuery: 'Timeline',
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

/**
 * Whether one of X's list requests asks for the first page: it carries no
 * cursor. Its first page is the newest part of the list.
 */
export function isFirstPage(url: string): boolean {
  let cursor: unknown;
  try {
    const variables = new URL(url, 'https://x.com').searchParams.get('variables');
    cursor = variables ? (JSON.parse(variables) as { cursor?: unknown } | null)?.cursor : undefined;
  } catch {
    cursor = undefined;
  }
  return typeof cursor !== 'string' || cursor === '';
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
