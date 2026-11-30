import type { Media } from '../types';

export type Theme = 'light' | 'dim' | 'dark';

const channels = (color: string): [number, number, number] | null => {
  const rgb = /rgba?\(\s*(\d+)\D+(\d+)\D+(\d+)/.exec(color);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
};

/**
 * X has three themes; the page background tells which one is on. Dim is a dark
 * blue-grey: the old client's exact one, or any dark colour clearly bluer than
 * it is red, since the new client may use a slightly different shade.
 */
export function themeFromBackground(color: string): Theme {
  const rgb = channels(color);
  if (!rgb) return 'dark';
  const [r, g, b] = rgb;
  const light = (r + g + b) / 3 > 128;
  if (!light && b - r >= 16) return 'dim';
  return light ? 'light' : 'dark';
}

/** Whether a computed background colour paints anything ('transparent' and a zero alpha do not). */
export function isOpaque(color: string): boolean {
  if (!channels(color)) return false;
  const alpha = /rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(color)?.[1];
  return alpha === undefined || Number(alpha) > 0;
}

/**
 * The theme from the backgrounds of the page's boxes, in the order they are
 * worth trusting. When none is painted, X's text colour still tells light from
 * dark: light text is on a dark page.
 */
export function themeFromPage(backgrounds: string[], text: string): Theme {
  const painted = backgrounds.find(isOpaque);
  if (painted) return themeFromBackground(painted);
  const rgb = channels(text);
  if (!rgb) return 'dark';
  return (rgb[0] + rgb[1] + rgb[2]) / 3 > 128 ? 'dark' : 'light';
}

/**
 * X's History page has tabs (Bookmarks, Likes). The grid belongs to the first
 * one only. A page without tabs, or with none marked yet, counts as bookmarks.
 */
export function bookmarksTabSelected(column: ParentNode): boolean {
  const tabs = [...column.querySelectorAll('[role="tab"]')];
  const selected = tabs.find((tab) => tab.getAttribute('aria-selected') === 'true');
  return !selected || selected === tabs[0];
}

/** The media a card shows: the post's own, or else the quoted post's. */
export function cardMedia(post: { media: Media[]; quoted?: { media: Media[] } }): Media[] {
  return post.media.length > 0 ? post.media : (post.quoted?.media ?? []);
}

/** Like X: no taller than 3:4, no wider than 2:1. */
export function mediaRatio(media: Media): number {
  if (!media.width || !media.height) return 16 / 9;
  return Math.min(2, Math.max(0.75, media.width / media.height));
}

/**
 * Deals items into columns one by one, so that reading across the columns
 * follows the list order while each column packs its cards without gaps.
 */
export function distribute<T>(items: T[], columns: number): T[][] {
  const out: T[][] = Array.from({ length: columns }, () => []);
  items.forEach((item, index) => out[index % columns]!.push(item));
  return out;
}

/** What a card's height depends on. */
type Sized = {
  text: string;
  media: Media[];
  quoted?: { text: string; media: Media[] } | undefined;
  tags?: string[];
  categoryIds?: string[];
  translation?: unknown;
};

/** Lines a text takes at this width, counting its line breaks; long posts are cut at `max` lines until opened. */
function lines(text: string, width: number, max: number): number {
  if (!text) return 0;
  const perLine = Math.max(10, Math.floor(width / 8));
  const count = text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil([...line].length / perLine)), 0);
  return Math.min(count, max);
}

/**
 * A card's height in pixels, estimated from what it shows, for a column this wide.
 * Only good enough to balance the columns: the cards are never sized by it.
 */
export function estimateHeight(post: Sized, width: number): number {
  const inner = width - 32;
  let height = 56 /* author */ + 44 /* the row under it */ + 24 /* padding */;
  const long = post.text.length > 280 || post.text.split('\n').length > 8;
  height += lines(post.text, inner, long ? 8 : 99) * 20 + (long ? 24 : 0);
  if (post.translation) height += 24;
  const first = post.media[0];
  if (first) height += inner / mediaRatio(first) + 8;
  if (post.quoted) {
    height += 64 + lines(post.quoted.text, inner - 24, 3) * 20;
    const quoted = post.media.length === 0 ? post.quoted.media[0] : undefined;
    if (quoted) height += (inner - 24) / mediaRatio(quoted);
  }
  if ((post.tags?.length ?? 0) + (post.categoryIds?.length ?? 0) > 0) height += 36;
  return height;
}

/**
 * Puts each card in the column that is shortest so far, so the columns end
 * close to each other. A card keeps the column it was given (`placed`, kept by
 * the caller between draws): removing one moves up only the cards below it in
 * its own column, and everything above stays where it was.
 */
export function pack<T>(items: T[], columns: number, id: (item: T) => string, height: (item: T) => number, placed: Map<string, number>): T[][] {
  const out: T[][] = Array.from({ length: columns }, () => []);
  const heights: number[] = Array.from({ length: columns }, () => 0);
  for (const item of items) {
    const key = id(item);
    let column = placed.get(key);
    if (column === undefined || column >= columns) {
      column = heights.indexOf(Math.min(...heights));
      placed.set(key, column);
    }
    out[column]!.push(item);
    heights[column]! += height(item) + 16;
  }
  return out;
}

/** About how wide a column is in each layout. */
export const COLUMN_WIDTH: Record<number, number> = { 1: 600, 2: 420, 3: 280 };

export type Segment = { kind: 'text'; text: string } | { kind: 'link'; text: string; href: string };

const TOKEN = /(https?:\/\/[^\s<>"]+)|(?<![\w@])@(\w{1,15})|(?<![\w#&])#([\p{L}\p{N}_]+)/gu;

/** Splits post text into plain text and the links X would make clickable. */
export function segments(text: string): Segment[] {
  const out: Segment[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const last = out[out.length - 1];
    if (last?.kind === 'text') last.text += value;
    else out.push({ kind: 'text', text: value });
  };
  let cursor = 0;
  for (const match of text.matchAll(TOKEN)) {
    const start = match.index;
    pushText(text.slice(cursor, start));
    let raw = match[0];
    if (match[1]) {
      // Punctuation that ends the sentence is not part of the address.
      const trailing = /[.,;:!?)\]}'"…]+$/.exec(raw)?.[0] ?? '';
      raw = raw.slice(0, raw.length - trailing.length);
      const shown = raw.replace(/^https?:\/\/(www\.)?/, '');
      out.push({ kind: 'link', text: shown.length > 30 ? `${shown.slice(0, 30)}…` : shown, href: raw });
      pushText(trailing);
    } else if (match[2]) {
      out.push({ kind: 'link', text: raw, href: `https://x.com/${match[2]}` });
    } else {
      out.push({ kind: 'link', text: raw, href: `https://x.com/hashtag/${encodeURIComponent(match[3]!)}` });
    }
    cursor = start + match[0].length;
  }
  pushText(text.slice(cursor));
  return out;
}

export function formatCount(count: number, locale: string): string {
  if (!count) return '';
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(count);
}

export function formatDuration(ms: number | undefined): string {
  if (!ms || ms < 0) return '';
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}

export function formatDate(timestamp: number, locale: string, now = Date.now()): string {
  if (!timestamp) return '';
  const sameYear = new Date(timestamp).getFullYear() === new Date(now).getFullYear();
  return new Intl.DateTimeFormat(locale, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }).format(timestamp);
}

/** 'all', 'inbox' or a category id. */
export type View = string;

export function viewFilter(view: View, tag: string | null): { categoryId?: string | null; tag?: string } {
  const filter: { categoryId?: string | null; tag?: string } = {};
  if (view === 'inbox') filter.categoryId = null;
  else if (view !== 'all') filter.categoryId = view;
  if (tag !== null) filter.tag = tag;
  return filter;
}

export function viewTitleKey(view: View): 'ui.all' | 'ui.inbox' | null {
  return view === 'all' ? 'ui.all' : view === 'inbox' ? 'ui.inbox' : null;
}

/** A single post's page on X, including its photo and video views. */
export function isPostPath(path: string): boolean {
  return /^\/[^/]+\/status\/\d+(\/|$)/.test(path);
}

/**
 * The id of the post an X `<article>` shows. The old client wraps a <time> in
 * the post's own link. The new client has no <time>; it draws each post of a
 * list inside a link-like box whose data-href is the post's address, which a
 * quoted post's link cannot be mistaken for. Otherwise the first link to a
 * post is taken, which on both clients is the timestamp in the post's header.
 */
export function tweetIdOf(article: Element): string | null {
  const href =
    article.querySelector('a[href*="/status/"]:has(time)')?.getAttribute('href') ??
    article.closest('[role="link"][data-href*="/status/"]')?.getAttribute('data-href') ??
    article.querySelector('a[href*="/status/"]')?.getAttribute('href') ??
    '';
  return /\/status\/(\d+)/.exec(href)?.[1] ?? null;
}

/**
 * The history entry for a page opened from the view. The new client's router
 * (TanStack Router) counts its entries in history.state and reads a jump of one
 * as a step forward; an entry without its count is treated as a jump of unknown
 * size. The old client keeps nothing there that needs carrying on.
 */
export function nextHistoryState(current: unknown, key: string): Record<string, unknown> {
  const index = (current as { __TSR_index?: unknown } | null)?.__TSR_index;
  return typeof index === 'number' ? { __TSR_index: index + 1, __TSR_key: key, key } : {};
}

/**
 * Where X shows a link opened from the view, inside the page: the path and
 * query only, so an x.com or twitter.com address both stay in this tab. The
 * new client's own reply links go to /compose/post, so a reply goes there. Its
 * in-page route for other /intent/ links (a quote) is not known, so those are
 * loaded in full, which X answers on any client.
 */
export function inAppRoute(url: string, origin: string, newClient: boolean): { path: string; reload: boolean } | null {
  let parsed: URL;
  try {
    parsed = new URL(url, origin);
  } catch {
    return null;
  }
  const path = parsed.pathname + parsed.search;
  if (!newClient || !parsed.pathname.startsWith('/intent/')) return { path, reload: false };
  if (parsed.pathname === '/intent/post' && parsed.searchParams.has('in_reply_to')) return { path: `/compose/post${parsed.search}`, reload: false };
  return { path, reload: true };
}
