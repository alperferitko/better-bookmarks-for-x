import { accountFromCookie } from '@/lib/account-id';
import { createBridge } from '@/lib/capture-bridge';
import { CAPTURE_TYPE, INJECT_QUICK_TYPE, INJECT_UI_TYPE, isBookmarksPath } from '@/lib/rpc';
import { keepShare, payloadFromHash } from '@/lib/share';
import type { CaptureHealth } from '@/lib/ui/health';
import { bookmarkButtonToAdd, viewerFrom } from '@/lib/ui/page';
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
    // extension what it is. With the extension, the list opens in the bookmarks. The new client
    // sends /i/bookmarks on to /i/history; the link is already put aside, so it survives that.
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
    type Scope = {
      __bbxQuick?: (id: string) => void;
      __bbxQuickClose?: () => void;
      __bbxQuickPending?: string;
      __bbxQuickAnchor?: { left: number; top: number; right: number; bottom: number; at: number };
      /** The signed-in handle, read by ui.content.tsx (both scripts share this world). */
      __bbxViewer?: string;
      /** The bookmark-list answers read on this page, and those that could not be; read by ui.content.tsx. */
      __bbxHealth?: CaptureHealth;
    };
    const scope = globalThis as Scope;
    const idle = (work: () => void) => {
      if (typeof requestIdleCallback === 'function') requestIdleCallback(() => work(), { timeout: 5000 });
      else setTimeout(work, 1000);
    };
    const bridge = createBridge({
      send: (event) => {
        // What came of X's bookmark list on this page, for the view's health check (see lib/ui/health.ts).
        // A refused answer (a rate limit, say) says nothing about X's format, so only a 200 counts as failed.
        if (event.kind === 'health') {
          const health = (scope.__bbxHealth ??= { ok: 0, failed: 0 });
          if (event.ok) health.ok += 1;
          else if (event.status === 200) health.failed += 1;
        }
        void tell({ type: CAPTURE_TYPE, event, account: accountFromCookie(document.cookie) }).catch(() => {});
      },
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
    let offered: string | null = null;
    const loadQuick = () => (scope.__bbxQuick ? Promise.resolve() : tell({ type: INJECT_QUICK_TYPE }).then(() => {}, () => {}));
    const offer = (tweetId: string) => {
      if (offered === tweetId) return;
      offered = tweetId;
      // Left where the window's script finds it, in case that script is still starting.
      scope.__bbxQuickPending = tweetId;
      void loadQuick().then(() => {
        const id = scope.__bbxQuickPending;
        if (!id || !scope.__bbxQuick) return;
        delete scope.__bbxQuickPending;
        scope.__bbxQuick(id);
      });
    };

    // A press on X's bookmark button that adds a bookmark: remember where it is, and have the window's script ready.
    const pressed = (target: EventTarget | null) => {
      try {
        const button = bookmarkButtonToAdd(target);
        if (!button) return;
        const { left, top, right, bottom } = button.getBoundingClientRect();
        scope.__bbxQuickAnchor = { left, top, right, bottom, at: Date.now() };
        void loadQuick();
      } catch {
        // X's press goes on as it would without the extension.
      }
    };
    window.addEventListener('pointerdown', (event) => pressed(event.target), { capture: true, passive: true });
    // The keyboard presses it too.
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Enter' || event.key === ' ') pressed(event.target);
      },
      { capture: true, passive: true },
    );

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      // Who is signed in, which only the page side can read on the new client. Kept for the grid, which loads later.
      const viewer = viewerFrom(event.data);
      if (viewer) scope.__bbxViewer = viewer;
      const data = event.data as InterceptorMessage | undefined;
      if (!data || data.source !== 'bbx-interceptor') return;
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
          delete scope.__bbxQuickPending;
          scope.__bbxQuickClose?.();
        }
        if (offered === tweetId) offered = null;
      }
    };
    window.addEventListener('message', (event) => {
      try {
        onMessage(event);
      } catch (error) {
        // A message this script could not read is skipped; X's page is not affected.
        console.warn('[bbx] could not read a message from the page', error);
      }
    });

    maybeLoadUi(window.location.pathname);
  },
});
