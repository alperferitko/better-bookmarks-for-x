import { describe, expect, it, vi } from 'vitest';
import { installInterceptor, type InterceptorMessage } from './interceptor';

const BOOKMARKS = 'https://x.com/i/api/graphql/h/Bookmarks?variables=%7B%7D';

function fakeWindow(fetchImpl: (...args: any[]) => Promise<Response>) {
  class FakeXHR {
    static last: FakeXHR;
    responseType = '';
    responseText = '';
    response: unknown = null;
    status = 0;
    private listeners: Record<string, (() => void)[]> = {};
    constructor() {
      FakeXHR.last = this;
    }
    open(_method: string, _url: string) {}
    send(_body?: unknown) {}
    addEventListener(type: string, cb: () => void) {
      (this.listeners[type] ??= []).push(cb);
    }
    finish(status: number, text: string) {
      this.status = status;
      this.responseText = text;
      for (const cb of this.listeners['load'] ?? []) cb();
    }
  }
  const listeners: Record<string, (() => void)[]> = {};
  const win = {
    fetch: fetchImpl,
    XMLHttpRequest: FakeXHR,
    history: { pushState: vi.fn(), replaceState: vi.fn() },
    location: { pathname: '/home' },
    addEventListener: (type: string, cb: () => void) => {
      (listeners[type] ??= []).push(cb);
    },
  };
  return { win, FakeXHR, listeners };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('installInterceptor', () => {
  it('reports a matched fetch response and leaves the original readable', async () => {
    const posted: InterceptorMessage[] = [];
    const { win } = fakeWindow(async () => new Response('{"a":1}', { status: 200 }));
    installInterceptor(win as never, (m) => posted.push(m));

    const res = await win.fetch(BOOKMARKS, { method: 'GET' });
    expect(await res.text()).toBe('{"a":1}');
    await flush();

    expect(posted).toEqual([
      {
        source: 'bbx-interceptor',
        kind: 'capture',
        operation: 'Bookmarks',
        status: 200,
        url: BOOKMARKS,
        requestBody: null,
        responseText: '{"a":1}',
      },
    ]);
  });

  it('passes unmatched fetches through untouched', async () => {
    const posted: InterceptorMessage[] = [];
    const original = vi.fn(async () => new Response('x'));
    const { win } = fakeWindow(original);
    installInterceptor(win as never, (m) => posted.push(m));

    await win.fetch('https://x.com/i/api/2/notifications/all.json');
    await flush();

    expect(original).toHaveBeenCalledOnce();
    expect(posted).toEqual([]);
  });

  it('includes the request body of a fetch mutation', async () => {
    const posted: InterceptorMessage[] = [];
    const { win } = fakeWindow(async () => new Response('{}', { status: 200 }));
    installInterceptor(win as never, (m) => posted.push(m));

    await win.fetch('https://x.com/i/api/graphql/h/CreateBookmark', {
      method: 'POST',
      body: '{"variables":{"tweet_id":"1"}}',
    });
    await flush();

    // Said at once, before X answers, so the category window can open without waiting.
    expect(posted[0]).toEqual({ source: 'bbx-interceptor', kind: 'saving', requestBody: '{"variables":{"tweet_id":"1"}}' });
    expect(posted[1]).toMatchObject({
      operation: 'CreateBookmark',
      requestBody: '{"variables":{"tweet_id":"1"}}',
    });
  });

  it('reports a matched XHR response with its request body', () => {
    const posted: InterceptorMessage[] = [];
    const { win, FakeXHR } = fakeWindow(async () => new Response(''));
    installInterceptor(win as never, (m) => posted.push(m));

    const xhr = new win.XMLHttpRequest();
    xhr.open('POST', 'https://x.com/i/api/graphql/h/DeleteBookmark');
    xhr.send('{"variables":{"tweet_id":"9"}}');
    FakeXHR.last.finish(200, '{"ok":true}');

    expect(posted).toEqual([
      {
        source: 'bbx-interceptor',
        kind: 'capture',
        operation: 'DeleteBookmark',
        status: 200,
        url: 'https://x.com/i/api/graphql/h/DeleteBookmark',
        requestBody: '{"variables":{"tweet_id":"9"}}',
        responseText: '{"ok":true}',
      },
    ]);
  });

  it('ignores unmatched XHRs', () => {
    const posted: InterceptorMessage[] = [];
    const { win, FakeXHR } = fakeWindow(async () => new Response(''));
    installInterceptor(win as never, (m) => posted.push(m));

    const xhr = new win.XMLHttpRequest();
    xhr.open('GET', 'https://x.com/i/api/1.1/account/settings.json');
    xhr.send();
    FakeXHR.last.finish(200, '{}');

    expect(posted).toEqual([]);
  });

  it('never lets a failing listener break the page request', async () => {
    const { win, FakeXHR } = fakeWindow(async () => new Response('{}', { status: 200 }));
    installInterceptor(win as never, () => {
      throw new Error('boom');
    });

    await expect(win.fetch(BOOKMARKS)).resolves.toBeInstanceOf(Response);
    await flush();
    const xhr = new win.XMLHttpRequest();
    xhr.open('GET', BOOKMARKS);
    xhr.send();
    expect(() => FakeXHR.last.finish(200, '{}')).not.toThrow();
  });

  it('reports route changes made through the history API', () => {
    const posted: InterceptorMessage[] = [];
    const { win, listeners } = fakeWindow(async () => new Response(''));
    const originalPush = win.history.pushState;
    installInterceptor(win as never, (m) => posted.push(m));

    win.location.pathname = '/i/bookmarks';
    win.history.pushState({}, '', '/i/bookmarks');
    expect(originalPush).toHaveBeenCalledOnce();
    win.location.pathname = '/home';
    for (const cb of listeners['popstate'] ?? []) cb();

    expect(posted).toEqual([
      { source: 'bbx-interceptor', kind: 'route', path: '/i/bookmarks' },
      { source: 'bbx-interceptor', kind: 'route', path: '/home' },
    ]);
  });
});
