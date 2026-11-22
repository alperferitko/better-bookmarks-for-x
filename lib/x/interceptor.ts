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
  /** X has just sent the request that bookmarks a post; its answer follows as a capture. */
  | { source: 'raf-interceptor'; kind: 'saving'; requestBody: string | null }
  /** The outcome of a command, matched to it by `id`. */
  | { source: 'raf-interceptor'; kind: 'result'; id: string; ok: boolean };

/** What the extension's own script may ask the page side to do. */
export type InterceptorCommand = { source: 'raf-command'; kind: 'unbookmark' | 'like' | 'unlike' | 'repost' | 'unrepost'; id: string; tweetId: string };

type XAction = 'DeleteBookmark' | 'FavoriteTweet' | 'UnfavoriteTweet' | 'CreateRetweet' | 'DeleteRetweet';
const ACTIONS: Record<InterceptorCommand['kind'], XAction> = { unbookmark: 'DeleteBookmark', like: 'FavoriteTweet', unlike: 'UnfavoriteTweet', repost: 'CreateRetweet', unrepost: 'DeleteRetweet' };

const GRAPHQL = '/i/api/graphql/';
/** X's ids for these requests. The ones X itself uses are preferred once they have been seen. */
const QUERY_IDS: Record<XAction, string> = { DeleteBookmark: 'Wlmlj2-xzyS1GN3a6cj-mQ', FavoriteTweet: 'lI07N6Otwv1PhnEgXILM7A', UnfavoriteTweet: 'ZYKSe-w7KEslx3JhSIk5LA', CreateRetweet: 'ojPdsZsimiJrUGLR1sjUtA', DeleteRetweet: 'iQtK4dl5hBmXewYZuEOKVw' };
/** Headers that belong to one particular request and must not be repeated. */
const PER_REQUEST = new Set(['x-client-transaction-id', 'content-type', 'content-length']);

type Post = (message: InterceptorMessage) => void;

/**
 * Copies the responses of the few X requests the extension cares about and
 * reports route changes. The page's own requests are never delayed, modified
 * or failed, whatever happens in here.
 *
 * It makes requests of its own only when the user asks for one: removing a
 * bookmark on X, liking or unliking a post, reposting or taking a repost back. That request goes from this page to X exactly as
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
        if (operation === 'CreateBookmark') safePost({ source: 'raf-interceptor', kind: 'saving', requestBody });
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
  const queryIds = { ...QUERY_IDS };

  const noteUrl = (href: string) => {
    const seen = /\/graphql\/([\w-]+)\/(DeleteBookmark|FavoriteTweet|UnfavoriteTweet|CreateRetweet|DeleteRetweet)\b/.exec(href);
    if (seen) queryIds[seen[2] as XAction] = seen[1]!;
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
      if (info.operation === 'CreateBookmark') safePost({ source: 'raf-interceptor', kind: 'saving', requestBody });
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

  const act = async (action: XAction, tweetId: string): Promise<boolean> => {
    if (!apiHeaders || !/^\d+$/.test(tweetId)) return false;
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    for (const [name, value] of Object.entries(apiHeaders)) if (!PER_REQUEST.has(name)) headers[name] = value;
    const queryId = queryIds[action];
    const url = `${GRAPHQL}${queryId}/${action}`;
    // The same variables X's own buttons send.
    const variables = action === 'DeleteRetweet' ? { source_tweet_id: tweetId, dark_request: false } : action === 'CreateRetweet' ? { tweet_id: tweetId, dark_request: false } : { tweet_id: tweetId };
    const requestBody = JSON.stringify({ variables, queryId });
    const response = await originalFetch.call(win, url, { method: 'POST', credentials: 'include', headers, body: requestBody });
    const responseText = await response.text();
    const ok = response.ok && !responseText.includes('"errors"');
    // A removal is reported like any removal X's own button makes, so the archive hears about it.
    if (ok && action === 'DeleteBookmark') safePost({ source: 'raf-interceptor', kind: 'capture', operation: 'DeleteBookmark', status: response.status, url, requestBody, responseText });
    return ok;
  };

  win.addEventListener('message', (event: MessageEvent) => {
    const data = event?.data as InterceptorCommand | undefined;
    if (!data || data.source !== 'raf-command' || typeof data.id !== 'string' || !Object.hasOwn(ACTIONS, data.kind)) return;
    if (event.source !== undefined && event.source !== win) return;
    act(ACTIONS[data.kind], String(data.tweetId))
      .catch(() => false)
      .then((ok) => safePost({ source: 'raf-interceptor', kind: 'result', id: data.id, ok }));
  });
}
