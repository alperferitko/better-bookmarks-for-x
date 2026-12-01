import { classifyRequest, graphqlRequest, type XOperation } from './endpoints';
import { createSsrReader, watchInlineScripts, type SsrResponse } from './ssr';

export type InterceptorMessage =
  | {
      source: 'bbx-interceptor';
      kind: 'capture';
      operation: XOperation;
      status: number;
      url: string;
      requestBody: string | null;
      /** Raw response text. Left unparsed so browsing costs nothing extra. */
      responseText: string;
      /**
       * The answer came inside the server-rendered page (new web client, full
       * page load) rather than through a request. Its `url` is rebuilt from
       * the query id, operation name and variables the page names.
       */
      ssr?: true;
    }
  | { source: 'bbx-interceptor'; kind: 'route'; path: string }
  /** X has just sent the request that bookmarks a post; its answer follows as a capture. */
  | { source: 'bbx-interceptor'; kind: 'saving'; requestBody: string | null }
  /** The outcome of a command, matched to it by `id`. */
  | { source: 'bbx-interceptor'; kind: 'result'; id: string; ok: boolean }
  /**
   * The signed-in account, as X's own page knows it (new web client:
   * window.__INITIAL_DATA__, or the server-rendered viewer query). Sent when
   * it is first known or changes, and again whenever a ViewerRequest asks.
   */
  | { source: 'bbx-interceptor'; kind: 'viewer'; id: string | null; handle: string | null };

/** What the extension's own script may ask the page side to do. */
export type InterceptorCommand = { source: 'bbx-command'; kind: 'unbookmark' | 'like' | 'unlike' | 'repost' | 'unrepost'; id: string; tweetId: string };

/** Asks the page side to say again who is signed in (for a script that loaded after the first 'viewer' message). */
export type ViewerRequest = { source: 'bbx-command'; kind: 'viewer' };

type Action = InterceptorCommand['kind'];
type Variables = Record<string, unknown>;

/**
 * How the old web client asks for each action: its operation name, its query
 * id (X's own, preferred once seen) and the variables its buttons send.
 */
const OLD_ACTIONS: Record<Action, { name: string; queryId: string; variables: (tweetId: string) => Variables }> = {
  unbookmark: { name: 'DeleteBookmark', queryId: 'Wlmlj2-xzyS1GN3a6cj-mQ', variables: (id) => ({ tweet_id: id }) },
  like: { name: 'FavoriteTweet', queryId: 'lI07N6Otwv1PhnEgXILM7A', variables: (id) => ({ tweet_id: id }) },
  unlike: { name: 'UnfavoriteTweet', queryId: 'ZYKSe-w7KEslx3JhSIk5LA', variables: (id) => ({ tweet_id: id }) },
  repost: { name: 'CreateRetweet', queryId: 'ojPdsZsimiJrUGLR1sjUtA', variables: (id) => ({ tweet_id: id, dark_request: false }) },
  unrepost: { name: 'DeleteRetweet', queryId: 'iQtK4dl5hBmXewYZuEOKVw', variables: (id) => ({ source_tweet_id: id, dark_request: false }) },
};

/**
 * The new web client's names for the same actions. Their query ids and
 * variables are learned from the page's own requests; until one has been
 * seen, the old client's request is sent to the new client's API instead.
 */
const NEW_ACTIONS: Record<Action, string> = {
  unbookmark: 'BookmarkDelete',
  like: 'FavoriteTweet',
  unlike: 'likeButtonControlUnfavoriteMutation',
  repost: 'CreateRetweet',
  unrepost: 'retweetButtonUnretweetMutation',
};

const ACTION_NAMES = new Set([...Object.values(OLD_ACTIONS).map((a) => a.name), ...Object.values(NEW_ACTIONS)]);
const OLD_BASE = '/i/api/graphql/';
/** Headers that belong to one particular request and must not be repeated. */
const PER_REQUEST = new Set(['x-client-transaction-id', 'content-type', 'content-length']);

/** What one of X's own action requests looked like: its id, and its variables with the post's id taken out. */
type Learned = { queryId: string; idKey?: string; rest?: Variables };

type Post = (message: InterceptorMessage) => void;

const isObject = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null;

/** Request headers in any form fetch accepts (a plain object, a Headers, or pairs), with lower-case names. */
function headersOf(headers: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!isObject(headers)) return out;
  if (Array.isArray(headers)) {
    for (const pair of headers) if (Array.isArray(pair) && pair.length === 2) out[String(pair[0]).toLowerCase()] = String(pair[1]);
  } else if (typeof headers.forEach === 'function' && typeof headers.get === 'function') {
    (headers as Headers).forEach((value, name) => (out[name.toLowerCase()] = value));
  } else {
    for (const [name, value] of Object.entries(headers)) if (typeof value === 'string') out[name.toLowerCase()] = value;
  }
  return out;
}

/** The variables of an action request, split into where the post's id goes and everything else. */
function learnVariables(requestBody: unknown): Pick<Learned, 'idKey' | 'rest'> {
  if (typeof requestBody !== 'string') return {};
  let variables: unknown;
  try {
    variables = JSON.parse(requestBody)?.variables;
  } catch {
    return {};
  }
  if (!isObject(variables)) return {};
  const idKeys = Object.keys(variables).filter((key) => typeof variables[key] === 'string' && /^\d+$/.test(variables[key]));
  // Only a request with exactly one id in it says unambiguously where the id goes.
  if (idKeys.length !== 1) return {};
  const { [idKeys[0]!]: _id, ...rest } = variables;
  return { idKey: idKeys[0]!, rest };
}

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

  /** The headers X's app put on its latest API request (its session's own credentials for this page), and where it sent it. */
  let apiHeaders: Record<string, string> | null = null;
  let apiBase = OLD_BASE;
  const learned = new Map<string, Learned>();

  /** Notes how X's app signs its API requests, and how it asks for the actions the extension can repeat. */
  const noteApiRequest = (url: string, headers: Record<string, string> | null, requestBody: unknown) => {
    const request = graphqlRequest(url);
    if (!request) return;
    if (headers?.authorization) {
      apiHeaders = headers;
      apiBase = request.base;
    }
    if (ACTION_NAMES.has(request.name)) {
      const before = learned.get(request.name);
      const variables = learnVariables(requestBody);
      learned.set(request.name, { ...before, queryId: request.queryId, ...variables });
    }
  };

  const originalFetch = win.fetch;
  win.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    const promise = originalFetch.apply(this ?? win, [input, init]);
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const requestBody = typeof init?.body === 'string' ? init.body : null;
      // The new client calls the API through fetch, so its headers are learned here too.
      if (url.includes('graphql/')) {
        const fromRequest = typeof input === 'object' && !(input instanceof URL) ? headersOf(input.headers) : {};
        noteApiRequest(url, { ...fromRequest, ...headersOf(init?.headers) }, requestBody);
      }
      const operation = classifyRequest(url);
      if (operation) {
        if (operation === 'CreateBookmark') safePost({ source: 'bbx-interceptor', kind: 'saving', requestBody });
        promise
          .then((response) =>
            response
              .clone()
              .text()
              .then((responseText) =>
                safePost({ source: 'bbx-interceptor', kind: 'capture', operation, status: response.status, url, requestBody, responseText }),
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
  const building = new WeakMap<XMLHttpRequest, { url: string; headers: Record<string, string> }>();

  proto.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    try {
      const href = String(url);
      if (graphqlRequest(href)) building.set(this, { url: href, headers: {} });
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
      try {
        const request = building.get(this);
        if (request) request.headers[name.toLowerCase()] = value;
      } catch {
        // Learning must never affect the page.
      }
      return originalSetHeader.call(this, name, value);
    };
  }

  proto.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    try {
      const request = building.get(this);
      if (request) noteApiRequest(request.url, request.headers, body);
    } catch {
      // Learning must never affect the page.
    }
    const info = tracked.get(this);
    if (info) {
      try {
        const requestBody = typeof body === 'string' ? body : null;
        if (info.operation === 'CreateBookmark') safePost({ source: 'bbx-interceptor', kind: 'saving', requestBody });
        this.addEventListener('load', () => {
          try {
            if (this.responseType !== '' && this.responseType !== 'text') return;
            safePost({
              source: 'bbx-interceptor',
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
      } catch {
        // Copying must never affect the page: the request is sent all the same.
      }
    }
    return originalSend.call(this, body);
  };

  // --- who is signed in ------------------------------------------------------

  let viewer: { id: string | null; handle: string | null } = { id: null, handle: null };
  const reportViewer = (force = false) => {
    if (force || viewer.id || viewer.handle) safePost({ source: 'bbx-interceptor', kind: 'viewer', ...viewer });
  };
  const noteViewer = (id: unknown, handle: unknown) => {
    const next = {
      id: typeof id === 'string' && /^\d{1,25}$/.test(id) ? id : viewer.id,
      handle: typeof handle === 'string' && /^\w{1,15}$/.test(handle) ? handle : viewer.handle,
    };
    if (next.id === viewer.id && next.handle === viewer.handle) return;
    viewer = next;
    reportViewer();
  };
  /** The new client leaves the viewer on window.__INITIAL_DATA__, readable only from the page's own world. */
  const readInitialData = () => {
    try {
      const data = (win as unknown as { __INITIAL_DATA__?: unknown }).__INITIAL_DATA__;
      if (isObject(data)) noteViewer(data.viewerId === undefined ? undefined : String(data.viewerId), data.viewerScreenName);
    } catch {
      // Not there (old client) or not readable: nothing to report.
    }
  };
  win.addEventListener('DOMContentLoaded', readInitialData);
  win.addEventListener('load', readInitialData);

  // --- the server-rendered first page (new client) --------------------------

  const reportSsr = (response: SsrResponse) => {
    if (!response.name) return;
    if (response.name === 'viewerQuery') {
      try {
        const user = JSON.parse(response.responseText)?.data?.viewer?.user_results?.result;
        noteViewer(user?.rest_id, user?.core?.screen_name);
      } catch {
        // An unreadable viewer is simply not reported.
      }
      return;
    }
    const url = `https://api.x.com/graphql/${response.queryId}/${response.name}?variables=${encodeURIComponent(response.variables)}`;
    const operation = classifyRequest(url);
    if (operation) safePost({ source: 'bbx-interceptor', kind: 'capture', operation, status: 200, url, requestBody: null, responseText: response.responseText, ssr: true });
  };
  try {
    if (win.document && typeof win.MutationObserver === 'function') {
      const reader = createSsrReader();
      watchInlineScripts(win, (text) => {
        // Only the streamed answers matter; every other inline script is skipped at once.
        if (!text.includes('requestId:')) return;
        try {
          for (const response of reader.read(text)) reportSsr(response);
        } catch {
          // A script that cannot be read is skipped; the page is unaffected.
        }
      });
    }
  } catch {
    // Without the first page the extension still sees every later one.
  }

  // --- route changes ---------------------------------------------------------

  const reportRoute = () => {
    try {
      safePost({ source: 'bbx-interceptor', kind: 'route', path: win.location.pathname });
      readInitialData();
    } catch {
      // The page's navigation goes on as it would without the extension.
    }
  };
  for (const method of ['pushState', 'replaceState'] as const) {
    const original = win.history[method];
    win.history[method] = function (this: History, ...args: Parameters<History['pushState']>) {
      const result = original.apply(this, args);
      reportRoute();
      return result;
    };
  }
  win.addEventListener('popstate', reportRoute);

  // --- the extension's own requests ------------------------------------------

  /** The request for an action, in the form the page's own client uses. */
  const requestFor = (action: Action, tweetId: string): { name: string; queryId: string; variables: Variables } => {
    const old = OLD_ACTIONS[action];
    const fresh = apiBase === OLD_BASE ? null : learned.get(NEW_ACTIONS[action]);
    const name = fresh ? NEW_ACTIONS[action] : old.name;
    const seen = fresh ?? learned.get(old.name);
    const queryId = seen?.queryId ?? old.queryId;
    if (seen?.idKey) return { name, queryId, variables: { ...seen.rest, [seen.idKey]: tweetId } };
    // A new-client action seen only by its address: the camelCase id its bookmark requests use.
    return { name, queryId, variables: fresh ? { tweetId } : old.variables(tweetId) };
  };

  const act = async (action: Action, tweetId: string): Promise<boolean> => {
    if (!apiHeaders || !/^\d+$/.test(tweetId)) return false;
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    for (const [name, value] of Object.entries(apiHeaders)) if (!PER_REQUEST.has(name)) headers[name] = value;
    const { name, queryId, variables } = requestFor(action, tweetId);
    const url = `${apiBase}${queryId}/${name}`;
    const requestBody = JSON.stringify({ variables, queryId });
    const response = await originalFetch.call(win, url, { method: 'POST', credentials: 'include', headers, body: requestBody });
    const responseText = await response.text();
    const ok = response.ok && !responseText.includes('"errors"');
    // A removal is reported like any removal X's own button makes, so the archive hears about it.
    if (ok && action === 'unbookmark') {
      const removal = JSON.stringify({ variables: { tweet_id: tweetId }, queryId });
      safePost({ source: 'bbx-interceptor', kind: 'capture', operation: 'DeleteBookmark', status: response.status, url, requestBody: removal, responseText });
    }
    return ok;
  };

  win.addEventListener('message', (event: MessageEvent) => {
    try {
      const data = event?.data as InterceptorCommand | ViewerRequest | undefined;
      if (!data || data.source !== 'bbx-command') return;
      if (event.source !== undefined && event.source !== win) return;
      if (data.kind === 'viewer') {
        readInitialData();
        return reportViewer(true);
      }
      if (typeof data.id !== 'string' || !Object.hasOwn(OLD_ACTIONS, data.kind)) return;
      act(data.kind, String(data.tweetId))
        .catch(() => false)
        .then((ok) => safePost({ source: 'bbx-interceptor', kind: 'result', id: data.id, ok }));
    } catch {
      // A command that cannot be read is dropped; the page's own messages are unaffected.
    }
  });
}
