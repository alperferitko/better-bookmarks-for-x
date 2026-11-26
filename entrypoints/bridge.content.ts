import { accountFromCookie } from '@/lib/account-id';
import { createBridge } from '@/lib/capture-bridge';
import { CAPTURE_TYPE, INJECT_QUICK_TYPE, INJECT_UI_TYPE, isBookmarksPath } from '@/lib/rpc';
import { keepShare, payloadFromHash } from '@/lib/share';
import { parseMutation } from '@/lib/x/parse';
import type { InterceptorMessage } from '@/lib/x/interceptor';

// Runs on every X page, so it stays small and passive: it listens for what
// the interceptor copies and asks for the grid only on the bookmarks page.
export default defineContentScript({
  matches: ['*://x.com/*', '*://twitter.com/*'],
  runAt: 'document_start',
  main() {
    // A link to a shared category: remembered before X rewrites the address.
    keepShare(window.location.hash, window.sessionStorage);
    // The link may lead somewhere else on X, such as a profile that tells people without the
    // extension what it is. With the extension, the list opens in the bookmarks.
    if (payloadFromHash(window.location.hash) && !isBookmarksPath(window.location.pathname)) window.location.replace('/i/bookmarks');
    // After the extension is reloaded or updated, the copy of this script left in an open
    // tab can no longer reach it: sending then throws at once instead of rejecting.
    const tell = (message: unknown): Promise<unknown> => {
      try {
        return browser.runtime.sendMessage(message);
      } catch (error) {
        return Promise.reject(error);
      }
    };
    const idle = (work: () => void) => {
      if (typeof requestIdleCallback === 'function') requestIdleCallback(() => work(), { timeout: 5000 });
      else setTimeout(work, 1000);
    };
    const bridge = createBridge({
      send: (event) => void tell({ type: CAPTURE_TYPE, event, account: accountFromCookie(document.cookie) }).catch(() => {}),
      idle,
    });

    let uiRequested = false;
    const maybeLoadUi = (path: string) => {
      if (uiRequested || !isBookmarksPath(path)) return;
      uiRequested = true;
      void tell({ type: INJECT_UI_TYPE }).catch(() => {
        uiRequested = false;
      });
    };

    // The small "add to a category" window. It opens as soon as X sends the bookmark,
    // next to the button that was pressed, and goes away again if X refuses.
    type Scope = {
      __rafQuick?: (id: string) => void;
      __rafQuickClose?: () => void;
      __rafQuickPending?: string;
      __rafQuickAnchor?: { left: number; top: number; right: number; bottom: number; at: number };
    };
    const scope = globalThis as Scope;
    let offered: string | null = null;
    const loadQuick = () => (scope.__rafQuick ? Promise.resolve() : tell({ type: INJECT_QUICK_TYPE }).then(() => {}, () => {}));
    const offer = (tweetId: string) => {
      if (offered === tweetId) return;
      offered = tweetId;
      // Left where the window's script finds it, in case that script is still starting.
      scope.__rafQuickPending = tweetId;
      void loadQuick().then(() => {
        const id = scope.__rafQuickPending;
        if (!id || !scope.__rafQuick) return;
        delete scope.__rafQuickPending;
        scope.__rafQuick(id);
      });
    };

    // A press on X's bookmark button: remember where it is, and have the window's script ready.
    window.addEventListener(
      'pointerdown',
      (event) => {
        const button = (event.target as Element | null)?.closest?.('[data-testid="bookmark"]');
        if (!button) return;
        const { left, top, right, bottom } = button.getBoundingClientRect();
        scope.__rafQuickAnchor = { left, top, right, bottom, at: Date.now() };
        void loadQuick();
      },
      { capture: true, passive: true },
    );

    window.addEventListener('message', (event) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data as InterceptorMessage | undefined;
      if (!data || data.source !== 'raf-interceptor') return;
      if (data.kind === 'route') return maybeLoadUi(data.path);
      if (data.kind === 'saving') {
        const tweetId = parseMutation(data.requestBody)?.tweetId;
        if (tweetId) offer(tweetId);
        return;
      }
      if (data.kind !== 'capture') return;
      bridge.handle(data);
      if (data.operation === 'CreateBookmark') {
        const tweetId = parseMutation(data.requestBody)?.tweetId;
        if (!tweetId) return;
        if (data.status === 200) offer(tweetId);
        else if (offered === tweetId) {
          // X did not save it after all.
          delete scope.__rafQuickPending;
          scope.__rafQuickClose?.();
        }
        if (offered === tweetId) offered = null;
      }
    });

    maybeLoadUi(window.location.pathname);
  },
});
