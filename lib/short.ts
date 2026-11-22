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

/** How long the service keeps a removed list so it can be restored. */
export const KEEP_MS = 14 * 86_400_000;

const ID = /^[0-9A-Za-z]{10}$/;
const SHORT = /^~([0-9A-Za-z]{10})$/;
/** The id in what follows `#bbx=` when that is a short link's `~id`. */
export const shortId = (payload: string): string | null => SHORT.exec(payload)?.[1] ?? null;
export const shortPayload = (id: string): string => `~${id}`;
export const shortLink = (id: string, service: string): string => `${service}/${id}`;
/** A long link through the service's page, which also greets people without the extension. The part after # is never sent. */
export const longLinkVia = (payload: string, service: string): string => `${service}/c/#bbx=${payload}`;

type Send = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status?: number; json: () => Promise<unknown> }>;
const send: Send = (url, init) => fetch(url, { ...init, credentials: 'omit' });

export type Made = { id: string; token?: string };

/**
 * Stores a category on the service. Gives its id, and the key to remove it
 * with when it was new; `'busy'` when the service asks to slow down. With
 * `replaces`, the service lets that earlier version of the category go once
 * nobody has opened it for a while.
 */
export async function createShort(
  category: SharedCategory,
  replaces: { id: string; token: string } | null = null,
  service: string | null = SHARE_SERVICE,
  post: Send = send,
): Promise<Made | 'busy' | null> {
  const clean = cleanShare(category);
  if (!service || !clean) return null;
  const body = {
    v: 1,
    n: clean.name,
    ...(clean.icon ? { i: clean.icon } : {}),
    ...(clean.by ? { h: clean.by.handle, d: clean.by.name } : {}),
    p: clean.ids.join(','),
    ...(replaces ? { r: { id: replaces.id, k: replaces.token } } : {}),
  };
  try {
    const response = await post(`${service}/api/c`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (response.status === 429) return 'busy';
    if (!response.ok) return null;
    const answer = (await response.json()) as { id?: unknown; token?: unknown };
    if (typeof answer.id !== 'string' || !ID.test(answer.id)) return null;
    return { id: answer.id, ...(typeof answer.token === 'string' && /^[0-9a-f]{48}$/.test(answer.token) ? { token: answer.token } : {}) };
  } catch {
    return null;
  }
}

async function owner(path: string, method: string, token: string, service: string | null, call: Send): Promise<{ ok: boolean; status?: number }> {
  if (!service) return { ok: false };
  try {
    return await call(`${service}${path}`, { method, headers: { authorization: `Bearer ${token}` } });
  } catch {
    return { ok: false };
  }
}

/**
 * Removes a stored category with the key given when it was stored. The service
 * puts it aside and deletes it for good later. True when it is no longer served,
 * including when it already was not.
 */
export async function deleteShort(id: string, token: string, service: string | null = SHARE_SERVICE, call: Send = send): Promise<boolean> {
  if (!ID.test(id)) return false;
  const response = await owner(`/api/c/${id}`, 'DELETE', token, service, call);
  return response.ok || response.status === 404;
}

/** Brings a removed category back while the service still has it. */
export async function restoreShort(id: string, token: string, service: string | null = SHARE_SERVICE, call: Send = send): Promise<boolean> {
  if (!ID.test(id)) return false;
  return (await owner(`/api/c/${id}/restore`, 'POST', token, service, call)).ok;
}

/** Reads a stored category. What the service answers is trusted no more than a link is. */
export async function fetchShort(id: string, service: string | null = SHARE_SERVICE, get: Send = send): Promise<SharedCategory | null> {
  if (!service || !ID.test(id)) return null;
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
