import { describe, expect, it } from 'vitest';
import { classifyRequest, graphqlRequest } from './endpoints';

const gql = (name: string) => `https://x.com/i/api/graphql/abc123_-X/${name}?variables=%7B%7D`;

describe('classifyRequest', () => {
  it('recognises the bookmark list', () => {
    expect(classifyRequest(gql('Bookmarks'))).toBe('Bookmarks');
  });
  it('treats bookmark search results as bookmarks', () => {
    expect(classifyRequest(gql('BookmarkSearchTimeline'))).toBe('Bookmarks');
  });
  it('recognises bookmark folders', () => {
    expect(classifyRequest(gql('BookmarkFolderTimeline'))).toBe('BookmarkFolderTimeline');
    expect(classifyRequest(gql('BookmarkFoldersSlice'))).toBe('BookmarkFoldersSlice');
  });
  it('recognises bookmark mutations', () => {
    expect(classifyRequest('https://x.com/i/api/graphql/h/CreateBookmark')).toBe('CreateBookmark');
    expect(classifyRequest('https://x.com/i/api/graphql/h/DeleteBookmark')).toBe('DeleteBookmark');
    expect(classifyRequest('https://x.com/i/api/graphql/h/bookmarkTweetToFolder')).toBe('BookmarkToFolder');
  });
  it('groups other tweet lists as Timeline', () => {
    for (const name of ['HomeTimeline', 'HomeLatestTimeline', 'TweetDetail', 'UserTweets', 'SearchTimeline']) {
      expect(classifyRequest(gql(name))).toBe('Timeline');
    }
  });
  it('works on twitter.com and with relative URLs', () => {
    expect(classifyRequest('https://twitter.com/i/api/graphql/h/Bookmarks')).toBe('Bookmarks');
    expect(classifyRequest('/i/api/graphql/h/Bookmarks?x=1')).toBe('Bookmarks');
  });
  it('ignores everything else', () => {
    expect(classifyRequest('https://x.com/i/api/2/notifications/all.json')).toBeNull();
    expect(classifyRequest(gql('DataSaverMode'))).toBeNull();
    expect(classifyRequest('https://x.com/home')).toBeNull();
    expect(classifyRequest('')).toBeNull();
  });
});

describe('classifyRequest on the new web client', () => {
  const api = (name: string) => `https://api.x.com/graphql/1hf8xYyz1N1gEY-HCU0z1w/${name}?variables=%7B%22count%22%3A20%7D`;

  it('recognises the new bookmark list', () => {
    expect(classifyRequest(api('BookmarkTimeline'))).toBe('Bookmarks');
  });
  it('treats the new bookmark mutations like the old ones', () => {
    expect(classifyRequest('https://api.x.com/graphql/h/BookmarkAdd')).toBe('CreateBookmark');
    expect(classifyRequest('https://api.x.com/graphql/h/BookmarkDelete')).toBe('DeleteBookmark');
  });
  it('keeps recognising the old names on the new host', () => {
    expect(classifyRequest(api('CreateBookmark'))).toBe('CreateBookmark');
    expect(classifyRequest(api('BookmarkFoldersSlice'))).toBe('BookmarkFoldersSlice');
  });
  it('keeps the new tweet lists and single posts as Timeline', () => {
    for (const name of ['TweetDetail', 'TweetResultByRestId', 'UserOriginalsTimeline']) {
      expect(classifyRequest(api(name))).toBe('Timeline');
    }
  });
  it('keeps the new REST home timeline as Timeline', () => {
    expect(classifyRequest('https://api.x.com/1.1/flow/timeline.json?count=20')).toBe('Timeline');
  });
  it('ignores GraphQL on other hosts and unknown names', () => {
    expect(classifyRequest('https://example.com/graphql/h/BookmarkTimeline')).toBeNull();
    expect(classifyRequest('https://api.x.com.evil.test/graphql/h/BookmarkTimeline')).toBeNull();
    expect(classifyRequest(api('viewerQuery'))).toBeNull();
    expect(classifyRequest('https://api.x.com/1.1/account/settings.json')).toBeNull();
  });
});

describe('graphqlRequest', () => {
  it('splits a GraphQL address into where it goes, its id and its name', () => {
    expect(graphqlRequest('https://api.x.com/graphql/Q-1_a/BookmarkDelete')).toEqual({ base: 'https://api.x.com/graphql/', queryId: 'Q-1_a', name: 'BookmarkDelete' });
    expect(graphqlRequest('https://x.com/i/api/graphql/Q/DeleteBookmark?x=1')).toEqual({ base: '/i/api/graphql/', queryId: 'Q', name: 'DeleteBookmark' });
    expect(graphqlRequest('/i/api/graphql/Q/FavoriteTweet')).toEqual({ base: '/i/api/graphql/', queryId: 'Q', name: 'FavoriteTweet' });
  });
  it('reads names with digits and underscores in full', () => {
    expect(graphqlRequest('https://api.x.com/graphql/Q/likeButton_v2Mutation')?.name).toBe('likeButton_v2Mutation');
  });
  it('returns null for anything else', () => {
    expect(graphqlRequest('https://x.com/home')).toBeNull();
    expect(graphqlRequest('https://example.com/graphql/Q/BookmarkAdd')).toBeNull();
  });
});
