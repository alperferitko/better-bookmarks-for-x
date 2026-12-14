// What one X account's categories look like in Chrome's own sync storage, and
// how that is written there. Chrome copies it to every Chrome signed in to the
// same Google account, so a post filed on one computer is filed on the others.
// Only category names, emoji icons, their order and which post sits where are
// in it: never the posts themselves, never settings or the AI key.

export type SyncCategory = {
  id: string;
  name: string;
  order: number;
  /** An emoji, or empty. Pictures are too big for sync and stay on the computer they were chosen on. */
  icon: string;
  /** When this was last changed, on any computer (ms). */
  t: number;
  /** Deleted; kept for a while so other computers delete it too. */
  gone: boolean;
};

export type SyncPost = {
  /** The categories the post is filed in; empty when it was taken out of all of them. */
  c: string[];
  t: number;
  /** Filed by the AI service rather than by the user. */
  ai: boolean;
};

export type SyncState = { cats: Record<string, SyncCategory>; posts: Record<string, SyncPost> };

export const emptyState = (): SyncState => ({ cats: {}, posts: {} });

const HEADER = 'bbx1';
const enc = encodeURIComponent;
const isId = (value: string) => /^\d{1,25}$/.test(value);

/**
 * One line per category and per post, joined by `|`. Nothing in it needs escaping in JSON
 * (names are URI-encoded), so its size in sync storage is its length.
 */
export function encodeState(state: SyncState): string {
  const cats = Object.values(state.cats).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const index = new Map(cats.map((c, i) => [c.id, i]));
  const lines = [HEADER];
  for (const c of cats) lines.push(['c', enc(c.id), c.t.toString(36), String(c.order), c.gone ? '1' : '0', enc(c.icon), enc(c.name)].join(' '));
  const posts = Object.entries(state.posts).sort(([a], [b]) => (a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)));
  for (const [id, p] of posts) {
    if (!isId(id)) continue;
    const c = p.c.map((cat) => index.get(cat)).filter((i): i is number => i !== undefined);
    lines.push(['p', BigInt(id).toString(36), p.t.toString(36), c.join('.') || '-', p.ai ? 'a' : 'm'].join(' '));
  }
  return lines.join('|');
}

/** The state written by `encodeState`, or null when the text is not one. */
export function decodeState(text: string): SyncState | null {
  const lines = text.split('|');
  if (lines[0] !== HEADER) return null;
  const state = emptyState();
  const order: string[] = [];
  try {
    for (const line of lines.slice(1)) {
      const parts = line.split(' ');
      if (parts[0] === 'c' && parts.length === 7) {
        const [, id, t, ord, gone, icon, name] = parts as [string, string, string, string, string, string, string];
        const cat: SyncCategory = { id: decodeURIComponent(id), t: parseInt(t, 36), order: Number(ord), gone: gone === '1', icon: decodeURIComponent(icon), name: decodeURIComponent(name) };
        if (!cat.id || !Number.isFinite(cat.t) || !Number.isFinite(cat.order)) continue;
        state.cats[cat.id] = cat;
        order.push(cat.id);
      } else if (parts[0] === 'p' && parts.length === 5) {
        const [, id36, t, c, by] = parts as [string, string, string, string, string];
        const id = [...id36].reduce((n, ch) => n * 36n + BigInt(parseInt(ch, 36)), 0n).toString();
        const time = parseInt(t, 36);
        if (!isId(id) || !Number.isFinite(time)) continue;
        const cats = c === '-' ? [] : c.split('.').map((i) => order[Number(i)]).filter((x): x is string => x !== undefined);
        state.posts[id] = { c: cats, t: time, ai: by === 'a' };
      }
    }
  } catch {
    return null;
  }
  return state;
}

// --- chunks in chrome.storage.sync ------------------------------------------------

/** Chrome allows 8192 bytes per item, key included; a little is left over. */
const CHUNK = 7800;
/** Chrome allows 102400 bytes in all; what is left is for other accounts and the item keys. */
export const STATE_LIMIT = 80_000;

export const keyPrefix = (account: string) => `bbx.${account}.`;

/** The account a sync storage key belongs to, or null when it is not one of ours. */
export function accountOfKey(key: string): string | null {
  const match = /^bbx\.(\d{1,25})\.\d+$/.exec(key);
  return match ? match[1]! : null;
}

/** Splits the text into items. Each says which write it belongs to, so a half-arrived write is never read. */
export function toChunks(account: string, text: string, writeId: string): Record<string, string> {
  const pieces: string[] = [];
  for (let i = 0; i < text.length; i += CHUNK) pieces.push(text.slice(i, i + CHUNK));
  if (pieces.length === 0) pieces.push('');
  const items: Record<string, string> = {};
  pieces.forEach((piece, i) => (items[`${keyPrefix(account)}${i}`] = `${writeId}/${i}/${pieces.length}/${piece}`));
  return items;
}

/**
 * The text an account's items hold: `null` when there are none, `undefined` while a write
 * is only partly there (the rest is still on its way from the other computer).
 */
export function fromChunks(account: string, items: Record<string, unknown>): string | null | undefined {
  const prefix = keyPrefix(account);
  const parts = new Map<number, { write: string; count: number; text: string }>();
  for (const [key, value] of Object.entries(items)) {
    if (!key.startsWith(prefix) || typeof value !== 'string') continue;
    const match = /^([^/]*)\/(\d+)\/(\d+)\/([\s\S]*)$/.exec(value);
    if (!match) continue;
    parts.set(Number(key.slice(prefix.length)), { write: match[1]!, count: Number(match[3]), text: match[4]! });
  }
  if (parts.size === 0) return null;
  const first = parts.get(0);
  if (!first) return undefined;
  let text = '';
  for (let i = 0; i < first.count; i++) {
    const part = parts.get(i);
    if (!part || part.write !== first.write || part.count !== first.count) return undefined;
    text += part.text;
  }
  return text;
}
