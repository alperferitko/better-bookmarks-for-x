import { describe, expect, it } from 'vitest';
import { classifyRequest } from './endpoints';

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
