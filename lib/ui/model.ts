import type { Media } from '../types';

export type Theme = 'light' | 'dim' | 'dark';

/** X has three themes; the page background tells which one is on. */
export function themeFromBackground(color: string): Theme {
  const rgb = /rgba?\(\s*(\d+)\D+(\d+)\D+(\d+)/.exec(color);
  if (!rgb) return 'dark';
  const [r, g, b] = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  if (r === 21 && g === 32 && b === 43) return 'dim';
  return (r + g + b) / 3 > 128 ? 'light' : 'dark';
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

/** The id of the post an X `<article>` shows, read from its timestamp link. */
export function tweetIdOf(article: Element): string | null {
  const link = article.querySelector('a[href*="/status/"]:has(time)') ?? article.querySelector('a[href*="/status/"]');
  return /\/status\/(\d+)/.exec(link?.getAttribute('href') ?? '')?.[1] ?? null;
}
