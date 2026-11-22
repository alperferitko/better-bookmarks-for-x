// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Media } from '../types';
import { bookmarksTabSelected, cardMedia, distribute, estimateHeight, pack, formatCount, formatDuration, isPostPath, mediaRatio, segments, themeFromBackground, viewFilter, viewTitleKey } from './model';

const photo = (n: number): Media => ({ type: 'photo', previewUrl: `https://pbs.twimg.com/media/${n}.jpg`, width: 10, height: 10 });

describe('themeFromBackground', () => {
  it('recognises X’s three themes from the page background', () => {
    expect(themeFromBackground('rgb(255, 255, 255)')).toBe('light');
    expect(themeFromBackground('rgb(21, 32, 43)')).toBe('dim');
    expect(themeFromBackground('rgb(0, 0, 0)')).toBe('dark');
  });
  it('falls back by brightness for colours it does not know', () => {
    expect(themeFromBackground('rgb(250, 250, 250)')).toBe('light');
    expect(themeFromBackground('rgba(10, 10, 10, 1)')).toBe('dark');
    expect(themeFromBackground('nonsense')).toBe('dark');
  });
});

describe('bookmarksTabSelected', () => {
  const column = (html: string) => {
    const el = document.createElement('div');
    el.innerHTML = html;
    return el;
  };
  const tabs = (first: boolean, second: boolean) =>
    `<div role="tablist"><a role="tab" aria-selected="${first}">Bookmarks</a><a role="tab" aria-selected="${second}">Likes</a></div>`;

  it('is true when the first tab of the History page is selected', () => {
    expect(bookmarksTabSelected(column(tabs(true, false)))).toBe(true);
  });
  it('is false when another tab is selected', () => {
    expect(bookmarksTabSelected(column(tabs(false, true)))).toBe(false);
  });
  it('is true when the page has no tabs or none is marked yet', () => {
    expect(bookmarksTabSelected(column('<div></div>'))).toBe(true);
    expect(bookmarksTabSelected(column(tabs(false, false)))).toBe(true);
  });
});

describe('views', () => {
  it('maps a view to the filter the archive understands', () => {
    expect(viewFilter('all', null)).toEqual({});
    expect(viewFilter('inbox', null)).toEqual({ categoryId: null });
    expect(viewFilter('cat-1', null)).toEqual({ categoryId: 'cat-1' });
    expect(viewFilter('cat-1', 'hero')).toEqual({ categoryId: 'cat-1', tag: 'hero' });
  });
  it('names the built-in views', () => {
    expect(viewTitleKey('all')).toBe('ui.all');
    expect(viewTitleKey('inbox')).toBe('ui.inbox');
    expect(viewTitleKey('cat-1')).toBeNull();
  });
});

describe('distribute', () => {
  it('deals items into columns left to right so reading order stays row by row', () => {
    expect(distribute([1, 2, 3, 4, 5], 2)).toEqual([[1, 3, 5], [2, 4]]);
    expect(distribute([1, 2, 3, 4, 5], 3)).toEqual([[1, 4], [2, 5], [3]]);
  });
  it('keeps everything in one column for the list layout', () => {
    expect(distribute([1, 2, 3], 1)).toEqual([[1, 2, 3]]);
  });
  it('returns empty columns for an empty list', () => {
    expect(distribute([], 2)).toEqual([[], []]);
  });
});

describe('pack', () => {
  const tall = (id: string, h: number) => ({ id, h });
  const go = (items: { id: string; h: number }[], placed = new Map<string, number>()) =>
    pack(items, 2, (i) => i.id, (i) => i.h, placed).map((column) => column.map((i) => i.id));

  it('puts each card in the shorter column, so the columns end near each other', () => {
    expect(go([tall('a', 900), tall('b', 200), tall('c', 200), tall('d', 200), tall('e', 200)])).toEqual([['a'], ['b', 'c', 'd', 'e']]);
  });

  it('keeps every card in its column when one above is removed', () => {
    const placed = new Map<string, number>();
    const items = [tall('a', 300), tall('b', 200), tall('c', 200), tall('d', 300), tall('e', 100), tall('f', 100)];
    const before = go(items, placed);
    const after = go(items.filter((i) => i.id !== 'b'), placed);
    expect(after[0]).toEqual(before[0]);
    expect(after[1]).toEqual(before[1]!.filter((id) => id !== 'b'));
  });

  it('estimates a long post with a picture as taller than a short one', () => {
    const short = { text: 'hi', media: [] };
    const long = { text: 'word '.repeat(80), media: [{ type: 'photo' as const, previewUrl: '', width: 1000, height: 1000 }] };
    expect(estimateHeight(long, 420)).toBeGreaterThan(estimateHeight(short, 420) + 400);
  });
});

describe('segments', () => {
  it('splits text into plain parts, links, mentions and hashtags', () => {
    expect(segments('see https://github.com/a/b by @someone #design!')).toEqual([
      { kind: 'text', text: 'see ' },
      { kind: 'link', text: 'github.com/a/b', href: 'https://github.com/a/b' },
      { kind: 'text', text: ' by ' },
      { kind: 'link', text: '@someone', href: 'https://x.com/someone' },
      { kind: 'text', text: ' ' },
      { kind: 'link', text: '#design', href: 'https://x.com/hashtag/design' },
      { kind: 'text', text: '!' },
    ]);
  });
  it('shortens long links for display but keeps the full address', () => {
    const url = 'https://example.com/' + 'a'.repeat(60);
    const [link] = segments(url);
    expect(link).toMatchObject({ kind: 'link', href: url });
    expect(link!.text.length).toBeLessThanOrEqual(31);
    expect(link!.text.endsWith('…')).toBe(true);
  });
  it('does not swallow the punctuation after a link', () => {
    expect(segments('(https://a.co/x).')).toEqual([
      { kind: 'text', text: '(' },
      { kind: 'link', text: 'a.co/x', href: 'https://a.co/x' },
      { kind: 'text', text: ').' },
    ]);
  });
  it('does not treat an e-mail address as a mention, or a script link as a link', () => {
    expect(segments('mail me@site.com')).toEqual([{ kind: 'text', text: 'mail me@site.com' }]);
    expect(segments('javascript:alert(1)')).toEqual([{ kind: 'text', text: 'javascript:alert(1)' }]);
  });
  it('returns nothing for empty text', () => {
    expect(segments('')).toEqual([]);
  });
});

describe('formatting', () => {
  it('shortens large counts the way X does', () => {
    expect(formatCount(375, 'en')).toBe('375');
    expect(formatCount(11654, 'en')).toBe('11.7K');
    expect(formatCount(1_250_000, 'en')).toBe('1.3M');
    expect(formatCount(0, 'en')).toBe('');
  });
  it('formats a video length', () => {
    expect(formatDuration(42_000)).toBe('0:42');
    expect(formatDuration(125_400)).toBe('2:05');
    expect(formatDuration(3_725_000)).toBe('1:02:05');
    expect(formatDuration(undefined)).toBe('');
  });
  it('keeps media between a tall and a wide limit', () => {
    const media = (width: number, height: number): Media => ({ type: 'photo', previewUrl: '', width, height });
    expect(mediaRatio(media(1600, 900))).toBeCloseTo(16 / 9);
    expect(mediaRatio(media(900, 3000))).toBe(0.75);
    expect(mediaRatio(media(4000, 500))).toBe(2);
    expect(mediaRatio(media(0, 0))).toBeCloseTo(16 / 9);
  });
});

describe('first media', () => {
  it('uses the quoted post’s media when the post itself has none', () => {
    const own = [photo(1), photo(2)];
    expect(cardMedia({ media: own })).toEqual(own);
    expect(cardMedia({ media: [], quoted: { media: [photo(9)] } })).toEqual([photo(9)]);
    expect(cardMedia({ media: [] })).toEqual([]);
  });
  it('recognises the page of a single post', () => {
    expect(isPostPath('/someone/status/123')).toBe(true);
    expect(isPostPath('/someone/status/123/photo/1')).toBe(true);
    expect(isPostPath('/i/bookmarks')).toBe(false);
    expect(isPostPath('/someone')).toBe(false);
  });
});
