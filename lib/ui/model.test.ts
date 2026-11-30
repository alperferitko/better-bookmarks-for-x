// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Media } from '../types';
import { bookmarksTabSelected, cardMedia, distribute, estimateHeight, pack, formatCount, formatDuration, inAppRoute, isOpaque, rgbaOf, isPostPath, mediaRatio, nextHistoryState, segments, themeFromBackground, themeFromPage, tweetIdOf, viewFilter, viewTitleKey } from './model';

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

describe('themeFromBackground in other shades', () => {
  it('takes a dark blue-grey that is not quite X’s old one for dim', () => {
    expect(themeFromBackground('rgb(22, 32, 42)')).toBe('dim');
    expect(themeFromBackground('rgb(10, 12, 14)')).toBe('dark');
  });
});

describe('isOpaque', () => {
  it('tells a painted background from a see-through one', () => {
    expect(isOpaque('rgb(0, 0, 0)')).toBe(true);
    expect(isOpaque('rgba(255, 255, 255, 1)')).toBe(true);
    expect(isOpaque('rgba(0, 0, 0, 0)')).toBe(false);
    expect(isOpaque('transparent')).toBe(false);
    expect(isOpaque('')).toBe(false);
  });
});

describe('themeFromPage', () => {
  it('uses the first background that is painted', () => {
    expect(themeFromPage(['rgba(0, 0, 0, 0)', 'rgb(21, 32, 43)', 'rgb(255, 255, 255)'], 'rgb(0, 0, 0)')).toBe('dim');
    expect(themeFromPage(['rgb(255, 255, 255)'], 'rgb(15, 20, 25)')).toBe('light');
  });
  it('falls back to the text colour when nothing is painted: light text means a dark page', () => {
    expect(themeFromPage(['rgba(0, 0, 0, 0)', ''], 'rgb(231, 233, 234)')).toBe('dark');
    expect(themeFromPage(['rgba(0, 0, 0, 0)'], 'rgb(15, 20, 25)')).toBe('light');
    expect(themeFromPage([], '')).toBe('dark');
  });
});

describe('tweetIdOf', () => {
  const make = (html: string, wrapper?: string) => {
    const box = document.createElement('div');
    box.innerHTML = wrapper ? wrapper.replace('%', html) : html;
    return box.querySelector('article')!;
  };
  it('reads the old client’s timestamp link', () => {
    expect(tweetIdOf(make('<article><a href="/a/status/1">quoted</a><a href="/b/status/2"><time></time></a></article>'))).toBe('2');
  });
  it('reads the link-like box around a post on the new client, which has no <time>', () => {
    const wrapper = '<div role="link" data-href="/b/status/22"><a aria-hidden="true" href="/b/status/22"></a>%</div>';
    expect(tweetIdOf(make('<article><a href="/a/status/11">quoted</a></article>', wrapper))).toBe('22');
  });
  it('falls back to the first post link', () => {
    expect(tweetIdOf(make('<article><a href="/b/status/3">Nov 25</a><a href="/b/status/3/analytics"></a></article>'))).toBe('3');
    expect(tweetIdOf(make('<article></article>'))).toBeNull();
  });
});

describe('nextHistoryState', () => {
  it('keeps the new client’s router count going, so a post opened from here reads as a step forward', () => {
    expect(nextHistoryState({ __TSR_index: 4, __TSR_key: 'old', key: 'old' }, 'abc')).toEqual({ __TSR_index: 5, __TSR_key: 'abc', key: 'abc' });
  });
  it('is empty for the old client', () => {
    expect(nextHistoryState(null, 'abc')).toEqual({});
    expect(nextHistoryState({ key: 'x' }, 'abc')).toEqual({});
  });
});

describe('inAppRoute', () => {
  const origin = 'https://x.com';
  it('keeps the path and query of a post or a profile, on either client', () => {
    expect(inAppRoute('https://x.com/someone/status/1#top', origin, false)).toEqual({ path: '/someone/status/1', reload: false });
    expect(inAppRoute('https://twitter.com/someone/status/1', origin, true)).toEqual({ path: '/someone/status/1', reload: false });
    expect(inAppRoute('/someone', origin, true)).toEqual({ path: '/someone', reload: false });
  });
  it('opens the old client’s composer links as they are', () => {
    expect(inAppRoute('https://x.com/intent/post?in_reply_to=5', origin, false)).toEqual({ path: '/intent/post?in_reply_to=5', reload: false });
  });
  it('sends a reply to the new client’s own composer page', () => {
    expect(inAppRoute('https://x.com/intent/post?in_reply_to=5', origin, true)).toEqual({ path: '/compose/post?in_reply_to=5', reload: false });
  });
  it('loads other composer links in full on the new client, whose in-page routes for them are not known', () => {
    const quote = '/intent/post?url=https%3A%2F%2Fx.com%2Fa%2Fstatus%2F1';
    expect(inAppRoute(`https://x.com${quote}`, origin, true)).toEqual({ path: quote, reload: true });
  });
  it('gives null for something that is not an address', () => {
    expect(inAppRoute('http://[', origin, true)).toBeNull();
  });
});

describe('rgbaOf', () => {
  it('reads rgb() in both its comma and space forms', () => {
    expect(rgbaOf('rgb(255, 255, 255)')).toEqual([255, 255, 255, 1]);
    expect(rgbaOf('rgba(0, 0, 0, 0)')).toEqual([0, 0, 0, 0]);
    expect(rgbaOf('rgb(21 32 43 / 0.5)')).toEqual([21, 32, 43, 0.5]);
    expect(rgbaOf('transparent')).toEqual([0, 0, 0, 0]);
  });
  // The new client is built with Tailwind v4, whose colours Chrome keeps in their own space when it computes them.
  it('turns oklch(), oklab() and color(srgb …) into sRGB', () => {
    expect(rgbaOf('oklch(1 0 0)')).toEqual([255, 255, 255, 1]);
    expect(rgbaOf('oklch(0 0 0)')).toEqual([0, 0, 0, 1]);
    expect(rgbaOf('oklch(100% 0 none)')).toEqual([255, 255, 255, 1]);
    expect(rgbaOf('oklab(0.2 0 0 / 0)')?.[3]).toBe(0);
    expect(rgbaOf('oklch(0.2385 0.0264 248.99)')).toEqual([21, 32, 43, 1]);
    expect(rgbaOf('oklab(0.2385 -0.00947 -0.02465 / 0.8)')).toEqual([21, 32, 43, 0.8]);
    expect(rgbaOf('color(srgb 0.08 0.13 0.17)')).toEqual([20, 33, 43, 1]);
    expect(rgbaOf('color(srgb 1 1 1 / 50%)')).toEqual([255, 255, 255, 0.5]);
  });
  it('gives null for what it cannot read', () => {
    expect(rgbaOf('')).toBeNull();
    expect(rgbaOf('nonsense')).toBeNull();
    expect(rgbaOf('lab(50 0 0)')).toBeNull();
    expect(rgbaOf('rgb(1, 2)')).toBeNull();
  });
});

describe('the theme from the new client’s colours', () => {
  it('reads oklch(), oklab() and color() backgrounds and text', () => {
    expect(themeFromBackground('oklch(1 0 0)')).toBe('light');
    expect(themeFromBackground('color(srgb 0.08 0.13 0.17)')).toBe('dim');
    expect(themeFromBackground('oklch(0 0 0)')).toBe('dark');
    expect(isOpaque('oklch(1 0 0)')).toBe(true);
    expect(isOpaque('oklab(0.2 0 0 / 0)')).toBe(false);
    expect(themeFromPage(['oklab(0.2 0 0 / 0)', 'oklch(1 0 0)'], 'oklch(0.19 0.013 248.5)')).toBe('light');
    expect(themeFromPage(['oklab(0.2 0 0 / 0)'], 'oklch(0.19 0.013 248.5)')).toBe('light');
    expect(themeFromPage(['oklab(0.2 0 0 / 0)'], 'oklch(0.93 0 0)')).toBe('dark');
  });
});
