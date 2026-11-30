// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { likeOnX, unbookmarkOnX } from './command';
import { installInterceptor, type InterceptorMessage } from './interceptor';
import { parseMutation } from './parse';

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

/** A post as X's new web client draws it: no data-testid, toggles marked with aria-pressed. */
function newArticle(id: string, { liked = false, bookmarked = true } = {}): HTMLElement {
  const el = document.createElement('article');
  el.innerHTML =
    `<a href="/someone">Someone</a><span><a href="/someone/status/${id}">Nov 25</a></span>` +
    `<div role="group"><div data-engagement-action="like"><button aria-pressed="${liked}"></button></div>` +
    `<div><span data-engagement-action="bookmark"><button aria-pressed="${bookmarked}"></button></span></div></div>`;
  document.body.append(el);
  return el;
}

/** X's own handler: flips the toggle, as the new client does at once when pressed. */
const reacts = (button: HTMLElement) => button.addEventListener('click', () => button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true')));

describe('on the new web client', () => {
  it('presses X’s own bookmark toggle and waits for X to take it', async () => {
    newArticle('111');
    const button = newArticle('222').querySelector<HTMLElement>('[data-engagement-action="bookmark"] button')!;
    reacts(button);
    const posted = vi.spyOn(window, 'postMessage');
    expect(await unbookmarkOnX('222')).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(posted).not.toHaveBeenCalled();
    posted.mockRestore();
  });

  it('likes and unlikes with X’s own toggle, only when it is in the other state', async () => {
    const like = newArticle('222').querySelector<HTMLElement>('[data-engagement-action="like"] button')!;
    reacts(like);
    expect(await likeOnX('222', true)).toBe(true);
    expect(like.getAttribute('aria-pressed')).toBe('true');
    expect(await likeOnX('222', false)).toBe(true);
    expect(like.getAttribute('aria-pressed')).toBe('false');
  });

  it('asks the page side instead when X does not react to the press', async () => {
    vi.useFakeTimers();
    newArticle('222'); // nothing flips the toggle
    const posted = vi.spyOn(window, 'postMessage');
    const result = unbookmarkOnX('222');
    await vi.advanceTimersByTimeAsync(1600);
    expect(posted).toHaveBeenCalledWith(expect.objectContaining({ source: 'bbx-command', kind: 'unbookmark', tweetId: '222' }), window.location.origin);
    await vi.advanceTimersByTimeAsync(9000);
    expect(await result).toBe(false);
    posted.mockRestore();
  });

  it('counts the press as taken when X drops the post instead of flipping its toggle', async () => {
    // As X may do with a post taken out of its own Bookmarks list.
    vi.useFakeTimers();
    const post = newArticle('222');
    post.querySelector('[data-engagement-action="bookmark"] button')!.addEventListener('click', () => post.remove());
    const posted = vi.spyOn(window, 'postMessage');
    const result = unbookmarkOnX('222');
    await vi.advanceTimersByTimeAsync(1600);
    expect(await result).toBe(true);
    expect(posted).not.toHaveBeenCalled();
    posted.mockRestore();
  });

  it('still asks the page side when X draws the post again with the toggle unchanged', async () => {
    vi.useFakeTimers();
    const post = newArticle('222');
    post.querySelector('[data-engagement-action="bookmark"] button')!.addEventListener('click', () => post.replaceWith(newArticle('222')));
    const posted = vi.spyOn(window, 'postMessage');
    const result = unbookmarkOnX('222');
    await vi.advanceTimersByTimeAsync(1600);
    expect(posted).toHaveBeenCalledWith(expect.objectContaining({ source: 'bbx-command', kind: 'unbookmark', tweetId: '222' }), window.location.origin);
    await vi.advanceTimersByTimeAsync(9000);
    await result;
    posted.mockRestore();
  });

  /** What the page side reports when X's app sends one of its bookmark requests. */
  const xSent = (operation: 'DeleteBookmark' | 'CreateBookmark', tweetId: string) =>
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        origin: window.location.origin,
        data: { source: 'bbx-interceptor', kind: 'capture', operation, status: 200, url: '', requestBody: JSON.stringify({ variables: { tweetId } }), responseText: '{}' },
      }),
    );

  it('counts the press as taken when X sends its own request for that post', async () => {
    vi.useFakeTimers();
    const post = newArticle('222');
    post.querySelector('[data-engagement-action="bookmark"] button')!.addEventListener('click', () => {
      xSent('DeleteBookmark', '111'); // another post's: not this press
      xSent('CreateBookmark', '222'); // the opposite action: not this press
      setTimeout(() => xSent('DeleteBookmark', '222'), 300);
    });
    const posted = vi.spyOn(window, 'postMessage');
    const result = unbookmarkOnX('222');
    await vi.advanceTimersByTimeAsync(400);
    expect(await result).toBe(true);
    await vi.advanceTimersByTimeAsync(9000);
    expect(posted).not.toHaveBeenCalled();
    posted.mockRestore();
  });

  it('asks the page side when the toggle is already in the wanted state', async () => {
    vi.useFakeTimers();
    newArticle('222', { liked: true });
    const posted = vi.spyOn(window, 'postMessage');
    const result = likeOnX('222', true);
    await vi.advanceTimersByTimeAsync(0);
    expect(posted).toHaveBeenCalledWith(expect.objectContaining({ kind: 'like', tweetId: '222' }), window.location.origin);
    await vi.advanceTimersByTimeAsync(9000);
    await result;
    posted.mockRestore();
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

describe('the page side on the new web client', () => {
  function setup(answer = '{"data":{"done":"Done"}}') {
    const fetchImpl = vi.fn(async (..._args: unknown[]) => new Response(answer, { status: 200 }));
    class FakeXHR {
      open() {}
      send() {}
      addEventListener() {}
    }
    const listeners: Record<string, ((event: unknown) => void)[]> = {};
    const win = {
      fetch: fetchImpl as unknown as typeof fetch,
      XMLHttpRequest: FakeXHR,
      history: { pushState: vi.fn(), replaceState: vi.fn() },
      location: { pathname: '/i/history' },
      addEventListener: (type: string, cb: (event: unknown) => void) => {
        (listeners[type] ??= []).push(cb);
      },
    };
    const posted: InterceptorMessage[] = [];
    installInterceptor(win as never, (message) => posted.push(message));
    const command = (kind: string, tweetId: string) => {
      for (const cb of listeners['message'] ?? []) cb({ source: win, data: { source: 'bbx-command', kind, id: 'n1', tweetId } });
    };
    const signed = { authorization: 'Bearer app', 'x-csrf-token': 'csrf', 'x-client-transaction-id': 'one-time', 'content-type': 'application/json' };
    /** X's new app calls its API through fetch, with the headers in a plain object. */
    const appFetch = (url: string, body?: object, headers: HeadersInit = signed) =>
      win.fetch(url, { method: body ? 'POST' : 'GET', headers, ...(body ? { body: JSON.stringify(body) } : {}) });
    /** The request the extension itself sent last. */
    const sent = () => {
      const [url, init] = fetchImpl.mock.calls.at(-1) as unknown as [string, RequestInit];
      return { url, init, body: JSON.parse(init.body as string) };
    };
    const settle = () => new Promise((r) => setTimeout(r, 0));
    return { fetchImpl, posted, command, appFetch, sent, settle };
  }

  it('signs its request with the headers X’s app put on a fetch, and sends it to api.x.com', async () => {
    const { posted, command, appFetch, sent, settle } = setup();
    await appFetch('https://api.x.com/graphql/abc/BookmarkTimeline?variables=%7B%7D');
    command('unbookmark', '42');
    await settle();
    const { url, init, body } = sent();
    // Before X's own BookmarkDelete has been seen: the old request, on the new API.
    expect(url).toBe('https://api.x.com/graphql/Wlmlj2-xzyS1GN3a6cj-mQ/DeleteBookmark');
    expect(body).toEqual({ variables: { tweet_id: '42' }, queryId: 'Wlmlj2-xzyS1GN3a6cj-mQ' });
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(init.headers).toMatchObject({ authorization: 'Bearer app', 'x-csrf-token': 'csrf', 'content-type': 'application/json' });
    expect(init.headers).not.toHaveProperty('x-client-transaction-id');
    expect(posted).toContainEqual({ source: 'bbx-interceptor', kind: 'result', id: 'n1', ok: true });
  });

  it('reads headers given as a Headers object too', async () => {
    const { command, appFetch, sent, settle } = setup();
    await appFetch('https://api.x.com/graphql/abc/BookmarkTimeline', undefined, new Headers({ Authorization: 'Bearer h', 'X-Csrf-Token': 't' }));
    command('like', '42');
    await settle();
    expect(sent().init.headers).toMatchObject({ authorization: 'Bearer h', 'x-csrf-token': 't' });
  });

  it('once X’s own BookmarkDelete has been seen, sends that, and tells the archive', async () => {
    const { posted, command, appFetch, sent, settle } = setup('{"data":{"tweet_bookmark_delete":"Done"}}');
    await appFetch('https://api.x.com/graphql/NEWQ/BookmarkDelete', { queryId: 'NEWQ', variables: { tweetId: '1' } });
    command('unbookmark', '42');
    await settle();
    expect(sent().url).toBe('https://api.x.com/graphql/NEWQ/BookmarkDelete');
    expect(sent().body).toEqual({ variables: { tweetId: '42' }, queryId: 'NEWQ' });
    const removal = posted.filter((m) => m.kind === 'capture' && m.operation === 'DeleteBookmark' && m.requestBody?.includes('"42"'));
    expect(removal).toHaveLength(1);
    expect(parseMutation((removal[0] as { requestBody: string }).requestBody)).toEqual({ tweetId: '42' });
  });

  it('copies the variables X’s own unlike and unrepost requests carry', async () => {
    const { command, appFetch, sent, settle } = setup();
    await appFetch('https://api.x.com/graphql/UNL/likeButtonControlUnfavoriteMutation', { queryId: 'UNL', variables: { tweet_id: '1', source: 'post' } });
    await appFetch('https://api.x.com/graphql/UNR/retweetButtonUnretweetMutation', { queryId: 'UNR', variables: { sourceTweetId: '1', darkRequest: false } });
    command('unlike', '42');
    await settle();
    expect(sent().url).toBe('https://api.x.com/graphql/UNL/likeButtonControlUnfavoriteMutation');
    expect(sent().body.variables).toEqual({ tweet_id: '42', source: 'post' });
    command('unrepost', '43');
    await settle();
    expect(sent().url).toBe('https://api.x.com/graphql/UNR/retweetButtonUnretweetMutation');
    expect(sent().body.variables).toEqual({ sourceTweetId: '43', darkRequest: false });
  });

  it('uses the camelCase id for a new action seen only by its address', async () => {
    const { command, appFetch, sent, settle } = setup();
    await appFetch('https://api.x.com/graphql/FAV/FavoriteTweet');
    command('like', '42');
    await settle();
    expect(sent().url).toBe('https://api.x.com/graphql/FAV/FavoriteTweet');
    expect(sent().body.variables).toEqual({ tweetId: '42' });
  });

  it('falls back to the old requests for actions X has not sent yet', async () => {
    const { command, appFetch, sent, settle } = setup();
    await appFetch('https://api.x.com/graphql/abc/BookmarkTimeline');
    command('repost', '42');
    await settle();
    expect(sent().url).toBe('https://api.x.com/graphql/ojPdsZsimiJrUGLR1sjUtA/CreateRetweet');
    expect(sent().body.variables).toEqual({ tweet_id: '42', dark_request: false });
    command('unrepost', '42');
    await settle();
    expect(sent().url).toBe('https://api.x.com/graphql/iQtK4dl5hBmXewYZuEOKVw/DeleteRetweet');
    expect(sent().body.variables).toEqual({ source_tweet_id: '42', dark_request: false });
  });

  it('does nothing before it has seen how X’s app signs its requests', async () => {
    const { fetchImpl, posted, command, appFetch, settle } = setup();
    await appFetch('https://api.x.com/graphql/abc/BookmarkTimeline', undefined, { 'content-type': 'application/json' });
    const before = fetchImpl.mock.calls.length;
    command('like', '42');
    await settle();
    expect(fetchImpl.mock.calls.length).toBe(before);
    expect(posted).toContainEqual({ source: 'bbx-interceptor', kind: 'result', id: 'n1', ok: false });
  });
});
