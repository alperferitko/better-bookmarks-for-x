import { accountFromCookie } from '@/lib/account-id';
import { createBridge } from '@/lib/capture-bridge';
import { CAPTURE_TYPE, INJECT_QUICK_TYPE, INJECT_UI_TYPE, isBookmarksPath } from '@/lib/rpc';
import { keepShare } from '@/lib/share';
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

    window.addEventListener('message', (event) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data as InterceptorMessage | undefined;
      if (!data || data.source !== 'raf-interceptor') return;
      if (data.kind === 'route') return maybeLoadUi(data.path);
      if (data.kind !== 'capture') return;
      bridge.handle(data);
      // The user just bookmarked a post: offer its categories in a small window.
      if (data.operation === 'CreateBookmark' && data.status === 200) {
        const tweetId = parseMutation(data.requestBody)?.tweetId;
        if (tweetId) {
          // The post is left where the small window's script finds it, in case that script
          // is still starting when the answer below arrives.
          const scope = globalThis as { __rafQuick?: (id: string) => void; __rafQuickPending?: string };
          scope.__rafQuickPending = tweetId;
          const show = () => {
            const id = scope.__rafQuickPending;
            if (!id || !scope.__rafQuick) return;
            delete scope.__rafQuickPending;
            scope.__rafQuick(id);
          };
          void tell({ type: INJECT_QUICK_TYPE }).then(show, show);
        }
      }
    });

    maybeLoadUi(window.location.pathname);
  },
});
