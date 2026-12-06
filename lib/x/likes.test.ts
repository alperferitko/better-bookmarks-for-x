import { describe, expect, it, vi } from 'vitest';
import type { Tweet } from '@/lib/types';
import { classifyRequest } from './endpoints';
import { createLikesFeed, likesPage } from './likes';

const tweet = (id: string, liked = true): Tweet => ({
  id,
  url: `https://x.com/a/status/${id}`,
  author: { id: '1', name: 'A', handle: 'a', avatarUrl: '' },
  text: id,
  createdAt: 0,
  media: [],
  conversationId: id,
  stats: { replies: 0, reposts: 2, likes: 5, bookmarks: 0, views: null, liked },
});
const url = (name: string, variables: object) => `https://api.x.com/graphql/abc/${name}?variables=${encodeURIComponent(JSON.stringify(variables))}`;

describe('likesPage', () => {
  it('knows both clients\' requests for the likes, and which ask for the first page', () => {
    expect(likesPage(url('likesQuery', { userId: '1', count: 20 }))).toEqual({ first: true });
    expect(likesPage(url('likesQuery', { userId: '1', cursor: 'abc' }))).toEqual({ first: false });
    expect(likesPage(`/i/api/graphql/xyz/Likes?variables=${encodeURIComponent('{"userId":"1"}')}`)).toEqual({ first: true });
  });

  it('ignores every other request', () => {
    expect(likesPage(url('BookmarkTimeline', {}))).toBeNull();
    expect(likesPage(url('FavoriteTweet', {}))).toBeNull();
    expect(likesPage('https://x.com/i/history/likes')).toBeNull();
  });

  it('is captured on the new client', () => {
    expect(classifyRequest(url('likesQuery', {}))).toBe('Timeline');
  });
});

describe('createLikesFeed', () => {
  it('adds pages in order without repeats, and starts again on a first page', () => {
    const feed = createLikesFeed();
    const listener = vi.fn();
    feed.subscribe(listener);
    feed.add([tweet('1'), tweet('2')], true);
    feed.add([tweet('2'), tweet('3')], false);
    expect(feed.tweets.map((t) => t.id)).toEqual(['1', '2', '3']);
    expect(feed.done).toBe(false);
    expect(feed.pages).toBe(2);
    feed.add([tweet('9')], true);
    expect(feed.tweets.map((t) => t.id)).toEqual(['9']);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('is done once X sends nothing new', () => {
    const feed = createLikesFeed();
    feed.add([tweet('1')], true);
    feed.add([], false);
    expect(feed.done).toBe(true);
  });

  it('follows a like or repost given in the view', () => {
    const feed = createLikesFeed();
    feed.add([tweet('1')], true);
    feed.react('1', 'liked', false);
    feed.react('1', 'reposted', true);
    expect(feed.tweets[0]!.stats).toMatchObject({ liked: false, likes: 4, reposted: true, reposts: 3 });
    feed.react('1', 'reposted', true);
    expect(feed.tweets[0]!.stats!.reposts).toBe(3);
  });
});
