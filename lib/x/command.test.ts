// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { unbookmarkOnX } from './command';
import { installInterceptor, type InterceptorMessage } from './interceptor';

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

function article(id: string): HTMLElement {
  const el = document.createElement('article');
  el.innerHTML = `<a href="/someone/status/${id}"><time></time></a><div role="group"><button data-testid="removeBookmark"></button></div>`;
  document.body.append(el);
  return el;
}

describe('unbookmarkOnX', () => {
  it('presses X’s own button when the post is on the page', async () => {
    article('111');
    const target = article('222');
    const pressed = vi.fn();
    target.querySelector('button')!.addEventListener('click', pressed);
    const posted = vi.spyOn(window, 'postMessage');
    expect(await unbookmarkOnX('222')).toBe(true);
    expect(pressed).toHaveBeenCalledOnce();
    expect(posted).not.toHaveBeenCalled();
    posted.mockRestore();
  });

  it('gives up when the page side never answers', async () => {
    vi.useFakeTimers();
    const result = unbookmarkOnX('333');
    await vi.advanceTimersByTimeAsync(9000);
    expect(await result).toBe(false);
  });
});

describe('the page side removing a bookmark', () => {
  function setup(response: Response) {
    const fetchImpl = vi.fn(async (..._args: unknown[]) => response);
    const sentHeaders: Record<string, string> = {};
    class FakeXHR {
      responseType = '';
      responseText = '';
      status = 0;
      open(_method: string, _url: string) {}
      setRequestHeader(name: string, value: string) {
        sentHeaders[name] = value;
      }
      send(_body?: unknown) {}
      addEventListener() {}
    }
    const listeners: Record<string, ((event: unknown) => void)[]> = {};
    const win = {
      fetch: fetchImpl,
      XMLHttpRequest: FakeXHR,
      history: { pushState: vi.fn(), replaceState: vi.fn() },
      location: { pathname: '/home' },
      addEventListener: (type: string, cb: (event: unknown) => void) => {
        (listeners[type] ??= []).push(cb);
      },
    };
    const posted: InterceptorMessage[] = [];
    installInterceptor(win as never, (message) => posted.push(message));
    const command = (tweetId: string) => {
      for (const cb of listeners['message'] ?? []) cb({ source: win, data: { source: 'bbx-command', kind: 'unbookmark', id: 'n1', tweetId } });
    };
    /** X's app makes an API request of its own, as it does on every page. */
    const appRequest = (url: string) => {
      const xhr = new win.XMLHttpRequest();
      xhr.open('GET', url);
      xhr.setRequestHeader('authorization', 'Bearer app');
      xhr.setRequestHeader('x-csrf-token', 'csrf');
      xhr.setRequestHeader('x-client-transaction-id', 'one-time');
      xhr.send();
    };
    const settle = () => new Promise((r) => setTimeout(r, 0));
    return { fetchImpl, posted, command, appRequest, settle };
  }

  it('sends X the request its own button would send, with the page’s own session', async () => {
    const { fetchImpl, posted, command, appRequest, settle } = setup(new Response('{"data":{"tweet_bookmark_delete":"Done"}}', { status: 200 }));
    appRequest('https://x.com/i/api/graphql/abc/HomeTimeline');
    appRequest('https://x.com/i/api/graphql/NEWID/DeleteBookmark');
    command('42');
    await settle();
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/i/api/graphql/NEWID/DeleteBookmark');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ variables: { tweet_id: '42' }, queryId: 'NEWID' });
    expect(init.headers).toMatchObject({ authorization: 'Bearer app', 'x-csrf-token': 'csrf', 'content-type': 'application/json' });
    expect(init.headers).not.toHaveProperty('x-client-transaction-id');
    expect(posted).toContainEqual({ source: 'bbx-interceptor', kind: 'result', id: 'n1', ok: true });
    expect(posted.some((m) => m.kind === 'capture' && m.operation === 'DeleteBookmark')).toBe(true);
  });

  it('reports failure when X refuses, and never sends anything for a malformed id', async () => {
    const refused = setup(new Response('{"errors":[{"message":"no"}]}', { status: 200 }));
    refused.appRequest('https://x.com/i/api/graphql/abc/HomeTimeline');
    refused.command('42');
    await refused.settle();
    expect(refused.posted).toContainEqual({ source: 'bbx-interceptor', kind: 'result', id: 'n1', ok: false });

    const malformed = setup(new Response('{}', { status: 200 }));
    malformed.appRequest('https://x.com/i/api/graphql/abc/HomeTimeline');
    malformed.command('42"}; drop');
    await malformed.settle();
    expect(malformed.fetchImpl).not.toHaveBeenCalled();
    expect(malformed.posted).toContainEqual({ source: 'bbx-interceptor', kind: 'result', id: 'n1', ok: false });
  });

  it('does nothing before it has seen how X’s app signs its requests', async () => {
    const { fetchImpl, posted, command, settle } = setup(new Response('{}', { status: 200 }));
    command('42');
    await settle();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(posted).toContainEqual({ source: 'bbx-interceptor', kind: 'result', id: 'n1', ok: false });
  });
});
