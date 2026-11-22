import { describe, expect, it, vi } from 'vitest';
import { createShort, deleteShort, fetchShort, longLinkVia, restoreShort, serviceFrom, shortId, shortLink, shortPayload } from './short';

const service = 'https://share.test';
const category = { name: 'Design', icon: '🎨', by: { handle: 'someone', name: 'Some One' }, ids: ['20', '30'] };
const answer = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }));

describe('short links', () => {
  it('only accepts a plain https address as the service', () => {
    expect(serviceFrom('https://bbx-share.me.workers.dev')).toBe('https://bbx-share.me.workers.dev');
    expect(serviceFrom('https://a.b/path')).toBeNull();
    expect(serviceFrom('http://a.b')).toBeNull();
    expect(serviceFrom(undefined)).toBeNull();
  });

  it('tells a short link from a long one', () => {
    expect(shortId(shortPayload('k3x9A2pQ7m'))).toBe('k3x9A2pQ7m');
    expect(shortId('NZQxjqU3DIOvErx6')).toBeNull();
    expect(shortId('~short')).toBeNull();
    expect(shortLink('k3x9A2pQ7m', service)).toBe('https://share.test/k3x9A2pQ7m');
    expect(longLinkVia('abc', service)).toBe('https://share.test/c/#bbx=abc');
  });

  it('stores a category and gives back its id and the key to remove it', async () => {
    const post = answer({ id: 'k3x9A2pQ7m', token: 'a'.repeat(48) });
    expect(await createShort(category, null, service, post)).toEqual({ id: 'k3x9A2pQ7m', token: 'a'.repeat(48) });
    const [url, init] = post.mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect(url).toBe('https://share.test/api/c');
    expect(JSON.parse(init.body)).toEqual({ v: 1, n: 'Design', i: '🎨', h: 'someone', d: 'Some One', p: '20,30' });
  });

  it('gives nothing without a service, on a refusal or on a strange answer', async () => {
    expect(await createShort(category, null, null, answer({ id: 'k3x9A2pQ7m' }))).toBeNull();
    expect(await createShort(category, null, service, answer({}, false))).toBeNull();
    expect(await createShort(category, null, service, answer({ id: '../x' }))).toBeNull();
    expect(await createShort(category, null, service, vi.fn(async () => Promise.reject(new Error('offline'))))).toBeNull();
    expect(await createShort({ name: '', ids: [] }, null, service, answer({ id: 'k3x9A2pQ7m' }))).toBeNull();
  });

  it('reads a stored category and trusts none of it', async () => {
    const got = await fetchShort('k3x9A2pQ7m', service, answer({ v: 1, n: 'Design', i: 'https://x.y/z.png', h: 'someone', d: 'Some One', p: '20,abc,30' }));
    expect(got).toEqual({ name: 'Design', by: { handle: 'someone', name: 'Some One' }, ids: ['20', '30'] });
    expect(await fetchShort('k3x9A2pQ7m', service, answer({ error: 'not-found' }, false))).toBeNull();
    expect(await fetchShort('nope', service, answer({}))).toBeNull();
    expect(await fetchShort('k3x9A2pQ7m', null, answer({}))).toBeNull();
  });

  it('says so when the service asks to wait, and names the version it replaces', async () => {
    expect(await createShort(category, null, service, vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) })))).toBe('busy');
    const post = answer({ id: 'k3x9A2pQ7m' });
    await createShort(category, { id: 'AAAAAAAAAA', token: 'b'.repeat(48) }, service, post);
    const [, init] = post.mock.calls[0] as unknown as [string, { body: string }];
    expect(JSON.parse(init.body).r).toEqual({ id: 'AAAAAAAAAA', k: 'b'.repeat(48) });
  });

  it('removes and restores with the key', async () => {
    const ok = answer({ ok: true });
    expect(await deleteShort('k3x9A2pQ7m', 'a'.repeat(48), service, ok)).toBe(true);
    expect(ok.mock.calls[0]).toEqual(['https://share.test/api/c/k3x9A2pQ7m', { method: 'DELETE', headers: { authorization: 'Bearer ' + 'a'.repeat(48) } }]);
    expect(await deleteShort('k3x9A2pQ7m', 'a'.repeat(48), service, vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })))).toBe(true);
    expect(await deleteShort('k3x9A2pQ7m', 'a'.repeat(48), service, vi.fn(async () => ({ ok: false, status: 403, json: async () => ({}) })))).toBe(false);
    const back = answer({ ok: true });
    expect(await restoreShort('k3x9A2pQ7m', 'a'.repeat(48), service, back)).toBe(true);
    expect((back.mock.calls[0] as unknown as [string])[0]).toBe('https://share.test/api/c/k3x9A2pQ7m/restore');
    expect(await restoreShort('k3x9A2pQ7m', 'a'.repeat(48), null, back)).toBe(false);
  });
});
