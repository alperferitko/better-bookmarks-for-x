/**
 * Maps X's internal GraphQL operation names to the few kinds of traffic Raf
 * cares about. These names are undocumented and can change without notice;
 * this table is the only place that knows them.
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
};

const GRAPHQL_PATH = /\/i\/api\/graphql\/[^/]+\/([A-Za-z]+)/;

export function classifyRequest(url: string): XOperation | null {
  const name = GRAPHQL_PATH.exec(url)?.[1];
  if (!name || !Object.hasOwn(OPERATIONS, name)) return null;
  return OPERATIONS[name] ?? null;
}
