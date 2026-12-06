/**
 * The archive lives in the background (extension storage). The interface that
 * runs inside x.com reaches it through these messages and nothing else.
 */

export const RPC_TYPE = 'bbx-rpc';
export const CAPTURE_TYPE = 'bbx-capture';
export const INJECT_UI_TYPE = 'bbx-inject-ui';
export const INJECT_QUICK_TYPE = 'bbx-inject-quick';
export const TAG_TYPE = 'bbx-tag';
export const CHANGED_TYPE = 'bbx-changed';

export type RpcResult = { ok: true; value: unknown } | { ok: false; error: string };

type Sender = { id?: string; url?: string; tab?: unknown };
type Api = Record<string, (...args: any[]) => Promise<unknown>>;

const X_HOSTS = new Set(['x.com', 'twitter.com', 'www.x.com', 'www.twitter.com']);

/** Only this extension's own script, running in a tab on X, may talk to the archive. */
export function isTrustedSender(sender: Sender, ownId: string): boolean {
  if (sender.id !== ownId || !sender.tab || !sender.url) return false;
  try {
    return X_HOSTS.has(new URL(sender.url).hostname);
  } catch {
    return false;
  }
}

/**
 * Where X shows the user's bookmarks: the classic page (and its folders), and
 * the newer History page, where bookmarks are the first tab.
 */
export function isBookmarksPath(path: string): boolean {
  const clean = path.replace(/\/+$/, '');
  return clean === '/i/bookmarks' || clean.startsWith('/i/bookmarks/') || clean === '/i/history';
}

/** The Likes tab of the History page, which the view shows in its own grid too. */
export function isLikesPath(path: string): boolean {
  return path.replace(/\/+$/, '') === '/i/history/likes';
}

/**
 * Builds the background's message handler. Returns `undefined` for messages
 * that are not RPC calls so other listeners can take them.
 */
export function createRpcHandler(api: Api, ownId: string, scope?: (account: unknown, work: () => Promise<unknown>) => Promise<unknown>) {
  return (message: unknown, sender: Sender): Promise<RpcResult> | undefined => {
    if (typeof message !== 'object' || message === null || (message as { type?: unknown }).type !== RPC_TYPE) return undefined;
    const { method, args, account } = message as { method?: unknown; args?: unknown; account?: unknown };
    return (async (): Promise<RpcResult> => {
      if (!isTrustedSender(sender, ownId)) return { ok: false, error: 'Forbidden' };
      if (typeof method !== 'string' || !Object.hasOwn(api, method) || !Array.isArray(args)) {
        return { ok: false, error: 'Unknown method' };
      }
      try {
        const work = () => api[method]!(...args);
        // With a scope, the call runs against the archive of the account that asked.
        return { ok: true, value: await (scope ? scope(account, work) : work()) };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    })();
  };
}
