import { describe, expect, it } from 'vitest';
import worker, { clean, idOf } from './src/worker.js';

function env(vars = {}) {
  const kept = new Map();
  return {
    kept,
    SHARES: { get: async (k) => kept.get(k) ?? null, put: async (k, v) => void kept.set(k, v), delete: async (k) => void kept.delete(k) },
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

describe('removing one', () => {
  it('needs the key that was given when it was saved', async () => {
    const e = env();
    const { id, token } = await (await post(e, category)).json();
    expect((await call(e, '/api/c/' + id, { method: 'DELETE' })).status).toBe(403);
    expect((await call(e, '/api/c/' + id, { method: 'DELETE', headers: { authorization: 'Bearer ' + '0'.repeat(48) } })).status).toBe(403);
    expect((await call(e, '/api/c/' + id, { method: 'DELETE', headers: { authorization: 'Bearer ' + token } })).status).toBe(200);
    expect((await call(e, '/api/c/' + id)).status).toBe(404);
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
