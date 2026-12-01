import { describe, expect, it, vi } from 'vitest';
import { createRpcHandler, isBookmarksPath, RPC_TYPE } from './rpc';

const OWN_ID = 'own-extension-id';
const fromX = { id: OWN_ID, tab: { id: 1 }, url: 'https://x.com/i/bookmarks' };

describe('createRpcHandler', () => {
  const api = {
    add: vi.fn(async (a: number, b: number) => a + b),
    fail: vi.fn(async () => {
      throw new Error('nope');
    }),
  };
  const handle = createRpcHandler(api, OWN_ID);

  it('runs a known method and returns its result', async () => {
    expect(await handle({ type: RPC_TYPE, method: 'add', args: [2, 3] }, fromX)).toEqual({ ok: true, value: 5 });
  });

  it('reports a failing method as an error instead of throwing', async () => {
    expect(await handle({ type: RPC_TYPE, method: 'fail', args: [] }, fromX)).toEqual({ ok: false, error: 'nope' });
  });

  it('rejects methods that are not part of the API', async () => {
    expect(await handle({ type: RPC_TYPE, method: 'constructor', args: [] }, fromX)).toEqual({ ok: false, error: 'Unknown method' });
    expect(await handle({ type: RPC_TYPE, method: 'toString', args: [] }, fromX)).toEqual({ ok: false, error: 'Unknown method' });
  });

  it('rejects callers that are not this extension running on X', async () => {
    const message = { type: RPC_TYPE, method: 'add', args: [1, 1] };
    expect(await handle(message, { ...fromX, id: 'other-extension' })).toEqual({ ok: false, error: 'Forbidden' });
    expect(await handle(message, { ...fromX, url: 'https://evil.example/' })).toEqual({ ok: false, error: 'Forbidden' });
    expect(await handle(message, { ...fromX, url: 'https://x.com.evil.example/' })).toEqual({ ok: false, error: 'Forbidden' });
    expect(await handle(message, { id: OWN_ID })).toEqual({ ok: false, error: 'Forbidden' });
    // Another extension's page, or a page of this one claimed by someone else.
    expect(await handle(message, { id: OWN_ID, url: 'chrome-extension://other-extension/archive.html' })).toEqual({ ok: false, error: 'Forbidden' });
    expect(await handle(message, { id: 'other-extension', url: `chrome-extension://${OWN_ID}/archive.html` })).toEqual({ ok: false, error: 'Forbidden' });
  });

  it('accepts the extension’s own archive page, which works without x.com', async () => {
    const message = { type: RPC_TYPE, method: 'add', args: [1, 2] };
    expect(await handle(message, { id: OWN_ID, url: `chrome-extension://${OWN_ID}/archive.html`, tab: { id: 2 } })).toEqual({ ok: true, value: 3 });
  });

  it('ignores messages that are not RPC calls', () => {
    expect(handle({ type: 'something-else' }, fromX)).toBeUndefined();
    expect(handle(null, fromX)).toBeUndefined();
  });

  it('rejects malformed calls', async () => {
    expect(await handle({ type: RPC_TYPE, method: 'add', args: 'no' }, fromX)).toEqual({ ok: false, error: 'Unknown method' });
  });
});

describe('isBookmarksPath', () => {
  it('matches the bookmark page and its folders only', () => {
    expect(isBookmarksPath('/i/bookmarks')).toBe(true);
    expect(isBookmarksPath('/i/bookmarks/')).toBe(true);
    expect(isBookmarksPath('/i/bookmarks/123')).toBe(true);
    expect(isBookmarksPath('/i/bookmarks/all')).toBe(true);
    // X now also serves bookmarks as a tab of its History page.
    expect(isBookmarksPath('/i/history')).toBe(true);
    expect(isBookmarksPath('/i/history/')).toBe(true);
    expect(isBookmarksPath('/i/historyx')).toBe(false);
    expect(isBookmarksPath('/home')).toBe(false);
    expect(isBookmarksPath('/i/bookmarksx')).toBe(false);
    expect(isBookmarksPath('/someone/status/1')).toBe(false);
  });
});
