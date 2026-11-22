// The short-link service of Better Bookmarks for X, as a Cloudflare Worker.
//
// It keeps one thing: a category someone chose to share (its name, emoji, their
// X handle and the ids of its posts), under a short id made from that content.
// A saved list is never changed afterwards, so a link always shows the category
// as it was when it was shared. No accounts, no cookies, no logs of its own.

import { page } from './page.js';

const MAX_BODY = 16_000;
const MAX_IDS = 300;
const ID = /^[0-9A-Za-z]{10}$/;
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization',
  'access-control-max-age': '86400',
};

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', ...CORS, ...headers } });

const clip = (value, max) => (typeof value === 'string' ? [...value.replace(/\s+/g, ' ').trim()].slice(0, max).join('') : '');

/** Keeps only what a shared category may contain, in one fixed shape, whatever was sent. */
export function clean(input) {
  if (typeof input !== 'object' || input === null || typeof input.p !== 'string') return null;
  const ids = [...new Set(input.p.split(',').filter((id) => /^\d{1,20}$/.test(id)))].slice(0, MAX_IDS);
  const name = clip(input.n, 60);
  if (!name || ids.length === 0) return null;
  const out = { v: 1, n: name };
  // An emoji or two, never an address or a picture.
  if (typeof input.i === 'string' && input.i.trim() && !/[\w:/.]/.test(input.i) && [...input.i].length <= 8) out.i = input.i.trim();
  if (typeof input.h === 'string' && /^\w{1,15}$/.test(input.h)) {
    out.h = input.h;
    out.d = clip(input.d, 50) || input.h;
  }
  out.p = ids.join(',');
  return out;
}

async function sha256(text) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

/** The same content always gets the same id, so sharing twice gives one link. */
export async function idOf(content) {
  const bytes = await sha256(content);
  let id = '';
  for (let i = 0; i < 10; i++) id += ALPHABET[bytes[i] % ALPHABET.length];
  return id;
}

const httpsUrl = (value, host) => (typeof value === 'string' && new RegExp(`^https://${host}/`).test(value) ? value : null);

async function create(request, env) {
  // Not exact (Cloudflare counts per location), but enough to stop one address filling the store.
  if (env.LIMITER) {
    const { success } = await env.LIMITER.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' });
    if (!success) return json({ error: 'slow-down' }, 429, { 'retry-after': '60' });
  }
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return json({ error: 'too-large' }, 413);
  const text = await request.text();
  if (text.length > MAX_BODY) return json({ error: 'too-large' }, 413);
  let category;
  try {
    category = clean(JSON.parse(text));
  } catch {
    category = null;
  }
  if (!category) return json({ error: 'invalid' }, 400);
  const content = JSON.stringify(category);
  const id = await idOf(content);
  const key = 'c:' + id;
  // Already saved: the same link again, and no second key to remove it with.
  if ((await env.SHARES.get(key)) !== null) return json({ id });
  const token = hex(crypto.getRandomValues(new Uint8Array(24)));
  await env.SHARES.put(key, JSON.stringify({ c: category, k: hex(await sha256(token)), t: Date.now() }));
  return json({ id, token }, 201);
}

async function read(id, env) {
  const saved = await env.SHARES.get('c:' + id);
  if (saved === null) return null;
  try {
    return JSON.parse(saved);
  } catch {
    return null;
  }
}

async function remove(request, id, env) {
  const saved = await read(id, env);
  if (!saved) return json({ error: 'not-found' }, 404);
  const token = /^Bearer ([0-9a-f]{48})$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token || hex(await sha256(token)) !== saved.k) return json({ error: 'forbidden' }, 403);
  await env.SHARES.delete('c:' + id);
  return json({ ok: true });
}

function html(env) {
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  return new Response(page({ store: httpsUrl(env.STORE_URL, 'chromewebstore\\.google\\.com'), nonce }), {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    },
  });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const method = request.method;
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (pathname === '/api/c' && method === 'POST') return create(request, env);

    const api = /^\/api\/c\/([^/]+)$/.exec(pathname);
    if (api) {
      const id = api[1];
      if (!ID.test(id)) return json({ error: 'not-found' }, 404);
      if (method === 'DELETE') return remove(request, id, env);
      if (method !== 'GET') return json({ error: 'method' }, 405);
      const saved = await read(id, env);
      // A saved list never changes, so it can be cached for good; a removed one stops being served within the hour.
      return saved ? json(saved.c, 200, { 'cache-control': 'public, max-age=3600' }) : json({ error: 'not-found' }, 404);
    }

    if (method === 'GET' && (pathname === '/c/' || pathname === '/c' || /^\/c\/[0-9A-Za-z]{10}$/.test(pathname))) return html(env);

    if (method === 'GET' && pathname === '/') {
      const repo = httpsUrl(env.REPO_URL, 'github\\.com');
      return repo ? Response.redirect(repo, 302) : new Response('Better Bookmarks for X: shared categories.\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    return new Response('Not found\n', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },
};
