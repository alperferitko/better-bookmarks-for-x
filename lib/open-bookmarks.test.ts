import { describe, expect, it } from 'vitest';
import { BOOKMARKS_URL, findXTab } from './open-bookmarks';

describe('findXTab', () => {
  it('returns the id of an open x.com tab', () => {
    expect(findXTab([{ id: 1, url: 'https://example.com/' }, { id: 7, url: 'https://x.com/home' }])).toBe(7);
  });
  it('accepts twitter.com tabs', () => {
    expect(findXTab([{ id: 3, url: 'https://twitter.com/i/bookmarks' }])).toBe(3);
  });
  it('prefers a tab that is already on the bookmarks page', () => {
    expect(findXTab([{ id: 1, url: 'https://x.com/home' }, { id: 2, url: 'https://x.com/i/bookmarks' }])).toBe(2);
  });
  it('ignores look-alike hosts and tabs without url or id', () => {
    expect(findXTab([{ id: 1, url: 'https://notx.com/' }, { id: 2, url: 'https://x.com.evil.io/' }, { url: 'https://x.com/' }, { id: 4 }])).toBeNull();
  });
  it('points at the bookmarks page on x.com', () => {
    expect(BOOKMARKS_URL).toBe('https://x.com/i/bookmarks');
  });
});
