import { classifyRequest, type XOperation } from './endpoints';

export type InterceptorMessage =
  | {
      source: 'raf-interceptor';
      kind: 'capture';
      operation: XOperation;
      status: number;
      url: string;
      requestBody: string | null;
      /** Raw response text. Left unparsed so browsing costs nothing extra. */
      responseText: string;
    }
  | { source: 'raf-interceptor'; kind: 'route'; path: string }
  /** The outcome of a command, matched to it by `id`. */
  | { source: 'raf-interceptor'; kind: 'result'; id: string; ok: boolean };

/** What the extension's own script may ask the page side to do. */
export type InterceptorCommand = { source: 'raf-command'; kind: 'unbookmark'; id: string; tweetId: string };

const GRAPHQL = '/i/api/graphql/';
/** X's id for "remove bookmark". The one X itself uses is preferred once it has been seen. */
const DELETE_BOOKMARK_ID = 'Wlmlj2-xzyS1GN3a6cj-mQ';
/** Headers that belong to one particular request and must not be repeated. */
const PER_REQUEST = new Set(['x-client-transaction-id', 'content-type', 'content-length']);

type Post = (message: InterceptorMessage) => void;

/**
 * Copies the responses of the few X requests the extension cares about and
 * reports route changes. The page's own requests are never delayed, modified
 * or failed, whatever happens in here.
 *
 * It makes one kind of request of its own, and only when the user asks for it:
 * removing a bookmark on X. That request goes from this page to X exactly as
 * X's own button would send it; nothing about it leaves the page otherwise.
 */
export function installInterceptor(win: Window & typeof globalThis, post: Post): void {
  const safePost: Post = (message) => {
    try {
      post(message);
    } catch {
      // Reporting must never affect the page.
    }
  };

  const originalFetch = win.fetch;
  win.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    const promise = originalFetch.apply(this ?? win, [input, init]);
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const operation = classifyRequest(url);
      if (operation) {
        const requestBody = typeof init?.body === 'string' ? init.body : null;
        promise
          .then((response) =>
            response
              .clone()
              .text()
              .then((responseText) =>
                safePost({ source: 'raf-interceptor', kind: 'capture', operation, status: response.status, url, requestBody, responseText }),
              ),
          )
          .catch(() => {});
      }
    } catch {
      // Fall through: the page still gets its untouched promise.
    }
    return promise;
  } as typeof fetch;

  const proto = win.XMLHttpRequest.prototype;
  const originalOpen = proto.open;
  const originalSend = proto.send;
  const tracked = new WeakMap<XMLHttpRequest, { url: string; operation: XOperation }>();
  /** The headers X's app put on its latest API request (its session's own credentials for this page). */
  let apiHeaders: Record<string, string> | null = null;
  const building = new WeakMap<XMLHttpRequest, Record<string, string>>();
  let deleteBookmarkId = DELETE_BOOKMARK_ID;

  const noteUrl = (href: string) => {
    const id = /\/graphql\/([\w-]+)\/DeleteBookmark/.exec(href)?.[1];
    if (id) deleteBookmarkId = id;
  };

  proto.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    try {
      const href = String(url);
      if (href.includes(GRAPHQL)) {
        building.set(this, {});
        noteUrl(href);
      }
      const operation = classifyRequest(href);
      if (operation) tracked.set(this, { url: href, operation });
    } catch {
      // Untracked requests simply pass through.
    }
    return (originalOpen as (...args: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof proto.open;

  const originalSetHeader = proto.setRequestHeader;
  if (typeof originalSetHeader === 'function') {
    proto.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
      const headers = building.get(this);
      if (headers) headers[name.toLowerCase()] = value;
      return originalSetHeader.call(this, name, value);
    };
  }

  proto.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const sent = building.get(this);
    if (sent && sent.authorization) apiHeaders = sent;
    const info = tracked.get(this);
    if (info) {
      const requestBody = typeof body === 'string' ? body : null;
      this.addEventListener('load', () => {
        try {
          if (this.responseType !== '' && this.responseType !== 'text') return;
          safePost({
            source: 'raf-interceptor',
            kind: 'capture',
            operation: info.operation,
            status: this.status,
            url: info.url,
            requestBody,
            responseText: this.responseText,
          });
        } catch {
          // Reading the response must never affect the page.
        }
      });
    }
    return originalSend.call(this, body);
  };

  const reportRoute = () => safePost({ source: 'raf-interceptor', kind: 'route', path: win.location.pathname });
  for (const method of ['pushState', 'replaceState'] as const) {
    const original = win.history[method];
    win.history[method] = function (this: History, ...args: Parameters<History['pushState']>) {
      const result = original.apply(this, args);
      reportRoute();
      return result;
    };
  }
  win.addEventListener('popstate', reportRoute);

  const unbookmark = async (tweetId: string): Promise<boolean> => {
    if (!apiHeaders || !/^\d+$/.test(tweetId)) return false;
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    for (const [name, value] of Object.entries(apiHeaders)) if (!PER_REQUEST.has(name)) headers[name] = value;
    const url = `${GRAPHQL}${deleteBookmarkId}/DeleteBookmark`;
    const requestBody = JSON.stringify({ variables: { tweet_id: tweetId }, queryId: deleteBookmarkId });
    const response = await originalFetch.call(win, url, { method: 'POST', credentials: 'include', headers, body: requestBody });
    const responseText = await response.text();
    const ok = response.ok && !responseText.includes('"errors"');
    // Report it like any removal X's own button makes, so the archive hears about it.
    if (ok) safePost({ source: 'raf-interceptor', kind: 'capture', operation: 'DeleteBookmark', status: response.status, url, requestBody, responseText });
    return ok;
  };

  win.addEventListener('message', (event: MessageEvent) => {
    const data = event?.data as InterceptorCommand | undefined;
    if (!data || data.source !== 'raf-command' || data.kind !== 'unbookmark' || typeof data.id !== 'string') return;
    if (event.source !== undefined && event.source !== win) return;
    unbookmark(String(data.tweetId))
      .catch(() => false)
      .then((ok) => safePost({ source: 'raf-interceptor', kind: 'result', id: data.id, ok }));
  });
}
