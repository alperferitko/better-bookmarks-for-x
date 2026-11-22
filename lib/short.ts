import { cleanShare, type SharedCategory } from './share';

// Short links. A long link carries the whole list in itself and needs no
// server; a short one stores that list, as it is at that moment, on the small
// service in /server and carries only its id. Without a service configured at
// build time (WXT_SHARE_SERVICE), only long links exist.

/** `https://host`, nothing more, or null. */
export function serviceFrom(raw: unknown): string | null {
  return typeof raw === 'string' && /^https:\/\/[a-z0-9.-]+$/i.test(raw.trim()) ? raw.trim() : null;
}

export const SHARE_SERVICE: string | null = serviceFrom((import.meta as { env?: Record<string, unknown> }).env?.WXT_SHARE_SERVICE);

const SHORT = /^~([0-9A-Za-z]{10})$/;
/** The id in what follows `#bbx=` when that is a short link's `~id`. */
export const shortId = (payload: string): string | null => SHORT.exec(payload)?.[1] ?? null;
export const shortPayload = (id: string): string => `~${id}`;
export const shortLink = (id: string, service: string): string => `${service}/c/${id}`;
/** A long link through the service's page, which also greets people without the extension. The part after # is never sent. */
export const longLinkVia = (payload: string, service: string): string => `${service}/c/#bbx=${payload}`;

type Send = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;
const send: Send = (url, init) => fetch(url, { ...init, credentials: 'omit' });

/** Stores a category on the service. Gives its id, and the key to remove it with when it was new. */
export async function createShort(category: SharedCategory, service: string | null = SHARE_SERVICE, post: Send = send): Promise<{ id: string; token?: string } | null> {
  const clean = cleanShare(category);
  if (!service || !clean) return null;
  const body = { v: 1, n: clean.name, ...(clean.icon ? { i: clean.icon } : {}), ...(clean.by ? { h: clean.by.handle, d: clean.by.name } : {}), p: clean.ids.join(',') };
  try {
    const response = await post(`${service}/api/c`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) return null;
    const answer = (await response.json()) as { id?: unknown; token?: unknown };
    if (typeof answer.id !== 'string' || !/^[0-9A-Za-z]{10}$/.test(answer.id)) return null;
    return { id: answer.id, ...(typeof answer.token === 'string' && /^[0-9a-f]{48}$/.test(answer.token) ? { token: answer.token } : {}) };
  } catch {
    return null;
  }
}

/** Removes a stored category with the key given when it was stored. True when it is gone, including when it already was. */
export async function deleteShort(id: string, token: string, service: string | null = SHARE_SERVICE, del: Send = send): Promise<boolean> {
  if (!service || !/^[0-9A-Za-z]{10}$/.test(id)) return false;
  try {
    const response = await del(`${service}/api/c/${id}`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } });
    return response.ok || (response as { status?: number }).status === 404;
  } catch {
    return false;
  }
}

/** Reads a stored category. What the service answers is trusted no more than a link is. */
export async function fetchShort(id: string, service: string | null = SHARE_SERVICE, get: Send = send): Promise<SharedCategory | null> {
  if (!service || !/^[0-9A-Za-z]{10}$/.test(id)) return null;
  try {
    const response = await get(`${service}/api/c/${id}`);
    if (!response.ok) return null;
    const data = (await response.json()) as { v?: unknown; n?: unknown; i?: unknown; h?: unknown; d?: unknown; p?: unknown };
    if (data.v !== 1 || typeof data.p !== 'string') return null;
    return cleanShare({ name: data.n, icon: data.i, by: { handle: data.h, name: data.d }, ids: data.p.split(',') });
  } catch {
    return null;
  }
}
