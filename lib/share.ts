import { pickVideos } from './x/video';
import type { Media, Tweet } from './types';

/**
 * Sharing a category as a link. The whole list travels inside the link itself
 * (after the #, which browsers never send to a server): the category's name,
 * its emoji, who made it and the ids of its posts. Nothing is uploaded.
 */
export type SharedCategory = {
  name: string;
  /** An emoji; pictures are not shared. */
  icon?: string;
  by?: { handle: string; name: string };
  ids: string[];
};

/** A shared category the user kept in their list. `id` is derived from the link, so the same link is the same entry. */
export type SavedShare = SharedCategory & { id: string; payload: string; savedAt: number };

export const MAX_SHARED = 300;
export const SHARE_VIEW = 'shared:';
const HASH = '#bbx=';
const MAX_PAYLOAD = 16_000;
const MAX_JSON = 120_000;

async function pump(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit: number): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  void writer.write(bytes as BufferSource).catch(() => {});
  void writer.close().catch(() => {});
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    // A small link must not unpack into something huge.
    if (size > limit) {
      void reader.cancel().catch(() => {});
      throw new Error('too large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

const toBase64Url = (bytes: Uint8Array) => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromBase64Url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const isId = (value: unknown): value is string => typeof value === 'string' && /^\d{1,20}$/.test(value);
const clip = (value: unknown, max: number): string =>
  typeof value === 'string'
    ? [...value.replace(/\s+/g, ' ').trim()].slice(0, max).join('')
    : '';

/** Keeps only what a shared category may contain, whatever it was given. */
export function cleanShare(input: { name?: unknown; icon?: unknown; by?: unknown; ids?: unknown }): SharedCategory | null {
  const name = clip(input.name, 60);
  const ids = [...new Set(Array.isArray(input.ids) ? input.ids.filter(isId) : [])].slice(0, MAX_SHARED);
  if (!name || ids.length === 0) return null;
  const out: SharedCategory = { name, ids };
  // An emoji or two, never an address or a picture.
  if (typeof input.icon === 'string' && !/[\w:/.]/.test(input.icon) && [...input.icon].length <= 8 && input.icon.trim()) out.icon = input.icon;
  const by = input.by as { handle?: unknown; name?: unknown } | null | undefined;
  if (by && typeof by.handle === 'string' && /^\w{1,15}$/.test(by.handle)) out.by = { handle: by.handle, name: clip(by.name, 50) || by.handle };
  return out;
}

/** The first byte of a link in the shorter form: the ids as numbers, eight bytes each, after a small JSON header. */
const BINARY = 2;
const MAX_ID = 2n ** 64n;

/**
 * Packs a category into the text that goes after `#bbx=`. A post's id is a
 * 64-bit number that does not compress, so each post costs about 11 characters:
 * that is as short as a link that carries its own list can be.
 */
export async function encodeShare(category: SharedCategory): Promise<string> {
  const clean = cleanShare(category);
  if (!clean) throw new Error('Nothing to share');
  const head = { n: clean.name, ...(clean.icon ? { i: clean.icon } : {}), ...(clean.by ? { h: clean.by.handle, d: clean.by.name } : {}) };
  const numbers = clean.ids.map(BigInt);
  let bytes: Uint8Array;
  if (numbers.every((n) => n < MAX_ID)) {
    const json = new TextEncoder().encode(JSON.stringify(head));
    bytes = new Uint8Array(3 + json.length + numbers.length * 8);
    const view = new DataView(bytes.buffer);
    bytes[0] = BINARY;
    view.setUint16(1, json.length);
    bytes.set(json, 3);
    numbers.forEach((n, i) => view.setBigUint64(3 + json.length + i * 8, n));
  } else {
    // An id too large for eight bytes: the older form, the ids written out.
    bytes = new TextEncoder().encode(JSON.stringify({ v: 1, ...head, p: clean.ids.join(',') }));
  }
  return toBase64Url(await pump(bytes, new CompressionStream('deflate-raw'), MAX_JSON));
}

/** The shorter form back into a category; `null` when it does not add up. */
function readBinary(bytes: Uint8Array): SharedCategory | null {
  if (bytes.length < 3) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = view.getUint16(1);
  const rest = bytes.length - 3 - size;
  if (rest <= 0 || rest % 8 !== 0) return null;
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(3, 3 + size))) as { n?: unknown; i?: unknown; h?: unknown; d?: unknown };
  const ids = Array.from({ length: rest / 8 }, (_, i) => view.getBigUint64(3 + size + i * 8).toString());
  return cleanShare({ name: head.n, icon: head.i, by: { handle: head.h, name: head.d }, ids });
}

/** Reads a link's payload. Anything unexpected gives `null`; a link is never trusted. */
export async function decodeShare(payload: string): Promise<SharedCategory | null> {
  if (!/^[\w-]{8,}$/.test(payload) || payload.length > MAX_PAYLOAD) return null;
  try {
    const bytes = await pump(fromBase64Url(payload), new DecompressionStream('deflate-raw'), MAX_JSON);
    if (bytes[0] === BINARY) return readBinary(bytes);
    const json = new TextDecoder().decode(bytes);
    const data = JSON.parse(json) as { v?: unknown; n?: unknown; i?: unknown; h?: unknown; d?: unknown; p?: unknown };
    if (data.v !== 1 || typeof data.p !== 'string') return null;
    return cleanShare({ name: data.n, icon: data.i, by: { handle: data.h, name: data.d }, ids: data.p.split(',') });
  } catch {
    return null;
  }
}

/** Where the extension itself opens a shared category. */
export const X_BOOKMARKS = 'https://x.com/i/bookmarks';
/**
 * The post on X that introduces the extension. A shared link leads there, so
 * someone without the extension sees what it is and where to get it; with the
 * extension, the bridge sends them on to their bookmarks, where the list opens.
 * Until the post exists, links go to the bookmarks directly.
 */
export const INTRO_POST_ID: string | null = null;

/** The x.com address a shared link starts with. */
export const shareBase = (post: string | null = INTRO_POST_ID): string => (post && /^\d{1,20}$/.test(post) ? `https://x.com/i/status/${post}` : X_BOOKMARKS);

export const shareLink = (payload: string, post?: string | null): string => `${shareBase(post)}${HASH}${payload}`;

const KEPT = 'bbx-share';
type Keep = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * X's own page drops the part after # while it loads, before this extension's
 * view exists. The small script that runs first puts the link aside here.
 */
export function keepShare(hash: string, store: Keep): void {
  const payload = payloadFromHash(hash);
  if (!payload) return;
  try {
    store.setItem(KEPT, payload);
  } catch {
    // No storage: the link only works if X leaves the address alone.
  }
}

/** The shared category this page was opened for, from the address or from what was put aside. Asked once. */
export function takeShare(hash: string, store: Keep): string | null {
  let kept: string | null = null;
  try {
    kept = store.getItem(KEPT);
    store.removeItem(KEPT);
  } catch {
    kept = null;
  }
  return payloadFromHash(hash) ?? kept;
}

export function payloadFromHash(hash: string): string | null {
  return hash.startsWith(HASH) && hash.length > HASH.length ? hash.slice(HASH.length) : null;
}

/** A short, stable name for a link, so saving the same link twice gives one entry. */
export function shareId(payload: string): string {
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < payload.length; i++) {
    const code = payload.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b + code, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

// --- reading a shared post -------------------------------------------------

/** The address of X's public "embedded post" service for one post. It needs no login. */
export function syndicationUrl(id: string): string {
  const token = ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
  return `https://cdn.syndication.twimg.com/tweet-result?id=${id}&lang=en&token=${token}`;
}

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null;
const decode = (text: string) => text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function sharedMedia(raw: unknown): Media | null {
  if (!isObject(raw) || typeof raw.media_url_https !== 'string') return null;
  const type = raw.type === 'video' ? 'video' : raw.type === 'animated_gif' ? 'gif' : 'photo';
  const media: Media = {
    type,
    previewUrl: raw.media_url_https,
    width: Number(raw.original_info?.width) || 0,
    height: Number(raw.original_info?.height) || 0,
  };
  if (type !== 'photo') {
    const variants: Raw[] = Array.isArray(raw.video_info?.variants) ? raw.video_info.variants.filter(isObject) : [];
    const urls = pickVideos(variants, (u) => /^https:\/\/video\.twimg\.com\//.test(u));
    if (!urls.videoUrl) return { ...media, type: 'photo' };
    Object.assign(media, urls);
    const duration = Number(raw.video_info?.duration_millis);
    if (duration > 0) media.durationMs = duration;
  }
  return /^https:\/\/pbs\.twimg\.com\//.test(media.previewUrl) ? media : null;
}

/** Turns the public service's answer into a post. `null` for deleted, private or unreadable posts. */
export function tweetFromSyndication(raw: unknown, allowQuote = true): Tweet | null {
  if (!isObject(raw) || raw.__typename !== 'Tweet' || !isId(raw.id_str) || !isObject(raw.user)) return null;
  const handle = typeof raw.user.screen_name === 'string' && /^\w{1,15}$/.test(raw.user.screen_name) ? raw.user.screen_name : null;
  if (!handle) return null;
  let text = typeof raw.text === 'string' ? raw.text : '';
  const range = raw.display_text_range;
  // The start skips the names a reply opens with; the picture links at the end are removed below.
  if (Array.isArray(range) && Number(range[0]) > 0) text = [...text].slice(Number(range[0])).join('');
  for (const link of Array.isArray(raw.entities?.urls) ? raw.entities.urls : []) {
    if (isObject(link) && typeof link.url === 'string' && typeof link.expanded_url === 'string') text = text.split(link.url).join(link.expanded_url);
  }
  const details: unknown[] = Array.isArray(raw.mediaDetails) ? raw.mediaDetails : [];
  for (const item of details) if (isObject(item) && typeof item.url === 'string') text = text.split(item.url).join('');
  const avatar = raw.user.profile_image_url_https;
  const tweet: Tweet = {
    id: raw.id_str,
    url: `https://x.com/${handle}/status/${raw.id_str}`,
    author: {
      id: typeof raw.user.id_str === 'string' ? raw.user.id_str : '',
      name: typeof raw.user.name === 'string' ? raw.user.name : handle,
      handle,
      avatarUrl: typeof avatar === 'string' && /^https:\/\/pbs\.twimg\.com\//.test(avatar) ? avatar : '',
    },
    text: decode(text).trim(),
    createdAt: Date.parse(raw.created_at) || 0,
    media: details.map(sharedMedia).filter((m): m is Media => m !== null),
    conversationId: raw.id_str,
  };
  if (allowQuote) {
    const quoted = tweetFromSyndication({ __typename: 'Tweet', ...(isObject(raw.quoted_tweet) ? raw.quoted_tweet : {}) }, false);
    if (quoted) tweet.quoted = quoted;
  }
  return tweet;
}
