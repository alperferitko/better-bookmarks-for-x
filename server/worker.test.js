import { describe, expect, it } from 'vitest';
import worker, { clean, idOf } from './src/worker.js';

function env(vars = {}) {
  const kept = new Map();
  const ttls = new Map();
  return {
    kept,
    ttls,
    SHARES: {
      get: async (k) => kept.get(k) ?? null,
      put: async (k, v, options) => {
        kept.set(k, v);
        ttls.set(k, options?.expirationTtl ?? null);
      },
      delete: async (k) => void kept.delete(k),
    },
    ...vars,
  };
}
const call = (e, path, init) => worker.fetch(new Request('https://share.test' + path, init), e);
const post = (e, body) => call(e, '/api/c', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
const category = { v: 1, n: 'Design', i: '🎨', h: 'someone', d: 'Some One', p: '20,1234567890123456789' };

describe('saving a shared category', () => {
  it('gives a short id and a key to remove it with, and serves the list back', async () => {
    const e = env();
    const made = await post(e, category);
    expect(made.status).toBe(201);
    const { id, token } = await made.json();
    expect(id).toMatch(/^[0-9A-Za-z]{10}$/);
    expect(token).toMatch(/^[0-9a-f]{48}$/);
    const got = await call(e, '/api/c/' + id);
    expect(await got.json()).toEqual(category);
    expect(got.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('gives the same link for the same list, without a second key', async () => {
    const e = env();
    const first = await (await post(e, category)).json();
    const again = await (await post(e, { ...category, extra: 'ignored' })).json();
    expect(again).toEqual({ id: first.id });
    expect(e.kept.size).toBe(1);
  });

  it('a later version of a category is another link; the first one stays as it was', async () => {
    const e = env();
    const first = await (await post(e, category)).json();
    const second = await (await post(e, { ...category, p: category.p + ',30' })).json();
    expect(second.id).not.toBe(first.id);
    expect((await (await call(e, '/api/c/' + first.id)).json()).p).toBe(category.p);
  });

  it('keeps only what a category may contain', () => {
    expect(clean({ n: '  A   name ', i: 'https://x.y/z.png', h: 'not a handle', p: '1,abc,1,2,<script>' })).toEqual({ v: 1, n: 'A name', p: '1,2' });
    expect(clean({ n: '', p: '1' })).toBeNull();
    expect(clean({ n: 'x', p: 'none' })).toBeNull();
    expect(clean(null)).toBeNull();
    expect(clean({ n: 'x', p: Array.from({ length: 400 }, (_, i) => i + 1).join(',') }).p.split(',')).toHaveLength(300);
  });

  it('refuses what is not a category, and what is too large', async () => {
    const e = env();
    expect((await post(e, 'not json')).status).toBe(400);
    expect((await post(e, { n: 'x' })).status).toBe(400);
    expect((await post(e, 'x'.repeat(20_000))).status).toBe(413);
    expect(e.kept.size).toBe(0);
  });
});

describe('too many at once', () => {
  it('is refused before anything is stored', async () => {
    const e = env({ LIMITER: { limit: async () => ({ success: false }) } });
    const response = await post(e, category);
    expect(response.status).toBe(429);
    expect(e.kept.size).toBe(0);
    expect((await post(env({ LIMITER: { limit: async () => ({ success: true }) } }), category)).status).toBe(201);
  });
});

const auth = (token) => ({ authorization: 'Bearer ' + token });
const FORTNIGHT = 14 * 86_400;

describe('removing one', () => {
  it('needs the key that was given when it was saved', async () => {
    const e = env();
    const { id, token } = await (await post(e, category)).json();
    expect((await call(e, '/api/c/' + id, { method: 'DELETE' })).status).toBe(403);
    expect((await call(e, '/api/c/' + id, { method: 'DELETE', headers: auth('0'.repeat(48)) })).status).toBe(403);
    expect((await call(e, '/api/c/' + id, { method: 'DELETE', headers: auth(token) })).status).toBe(200);
    expect((await call(e, '/api/c/' + id)).status).toBe(404);
  });

  it('puts it aside for 14 days, from where its owner can bring it back', async () => {
    const e = env();
    const { id, token } = await (await post(e, category)).json();
    const gone = await (await call(e, '/api/c/' + id, { method: 'DELETE', headers: auth(token) })).json();
    expect(gone.until).toBeGreaterThan(Date.now());
    expect(e.ttls.get('c:' + id)).toBe(FORTNIGHT);
    expect((await call(e, '/api/c/' + id + '/restore', { method: 'POST' })).status).toBe(403);
    expect((await call(e, '/api/c/' + id + '/restore', { method: 'POST', headers: auth(token) })).status).toBe(200);
    expect(await (await call(e, '/api/c/' + id)).json()).toEqual(category);
    expect(e.ttls.get('c:' + id)).toBeNull();
  });

  it('sharing the same list again after removing it starts afresh, with a new key', async () => {
    const e = env();
    const first = await (await post(e, category)).json();
    await call(e, '/api/c/' + first.id, { method: 'DELETE', headers: auth(first.token) });
    const again = await (await post(e, category)).json();
    expect(again.id).toBe(first.id);
    expect(again.token).toMatch(/^[0-9a-f]{48}$/);
    expect(again.token).not.toBe(first.token);
    expect((await call(e, '/api/c/' + first.id)).status).toBe(200);
  });
});

describe('an earlier version of a category', () => {
  const newer = { ...category, p: category.p + ',30' };

  it('keeps working, and is given 14 days once its owner shares a newer one', async () => {
    const e = env();
    const old = await (await post(e, category)).json();
    expect(e.ttls.get('c:' + old.id)).toBeNull();
    const next = await (await post(e, { ...newer, r: { id: old.id, k: old.token } })).json();
    expect(next.id).not.toBe(old.id);
    expect(e.ttls.get('c:' + old.id)).toBe(FORTNIGHT);
    expect(e.ttls.get('c:' + next.id)).toBeNull();
    expect(await (await call(e, '/api/c/' + old.id)).json()).toEqual(category);
    expect((await (await call(e, '/api/c/' + next.id)).json()).r).toBeUndefined();
  });

  it('is not touched by someone who does not hold its key', async () => {
    const e = env();
    const old = await (await post(e, category)).json();
    await post(e, { ...newer, r: { id: old.id, k: 'f'.repeat(48) } });
    expect(e.ttls.get('c:' + old.id)).toBeNull();
  });

  it('gets a fresh 14 days when someone opens it after a day or more', async () => {
    const e = env();
    const old = await (await post(e, category)).json();
    await post(e, { ...newer, r: { id: old.id, k: old.token } });
    const key = 'c:' + old.id;
    const before = e.kept.get(key);
    await call(e, '/api/c/' + old.id);
    expect(e.kept.get(key)).toBe(before); // opened the same day: nothing is written
    const aged = JSON.parse(before);
    aged.x -= 2 * 86_400_000;
    e.kept.set(key, JSON.stringify(aged));
    await call(e, '/api/c/' + old.id);
    expect(JSON.parse(e.kept.get(key)).x).toBeGreaterThan(aged.x);
    expect(e.ttls.get(key)).toBe(FORTNIGHT);
  });
});

describe('the page', () => {
  it('is the same for every link and carries nothing from the request', async () => {
    const e = env({ STORE_URL: 'https://chromewebstore.google.com/detail/x/abc' });
    const response = await call(e, '/c/' + (await idOf('anything')));
    const body = await response.text();
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(response.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(body).toContain('https://chromewebstore.google.com/detail/x/abc');
    expect((await call(e, '/c/')).status).toBe(200);
    expect((await call(e, '/' + (await idOf('anything')))).status).toBe(200);
  });

  it('shows no store button for an address that is not the store', async () => {
    const body = await (await call(env({ STORE_URL: 'https://evil.example/"></script>' }), '/c/')).text();
    expect(body).toContain('{"store":null}');
  });

  it('answers 404 elsewhere and for ids that cannot exist', async () => {
    const e = env();
    expect((await call(e, '/c/short')).status).toBe(404);
    expect((await call(e, '/api/c/..%2Fx')).status).toBe(404);
    expect((await call(e, '/anything')).status).toBe(404);
    expect((await call(e, '/api/c', { method: 'OPTIONS' })).status).toBe(204);
  });
});
