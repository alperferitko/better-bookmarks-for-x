import { accountFromCookie } from '@/lib/account-id';
import { createBridge } from '@/lib/capture-bridge';
import { CAPTURE_TYPE, INJECT_QUICK_TYPE, INJECT_UI_TYPE, isBookmarksPath, isLikesPath } from '@/lib/rpc';
import { keepShare, payloadFromHash } from '@/lib/share';
import { bookmarkButtonToAdd, viewerFrom } from '@/lib/ui/page';
import { createLikesFeed, likesPage, type LikesFeed } from '@/lib/x/likes';
import { parseMutation, parseTweets, safeJson } from '@/lib/x/parse';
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
      if (uiRequested || (!isBookmarksPath(path) && !isLikesPath(path))) return;
      uiRequested = true;
      void tell({ type: INJECT_UI_TYPE }).catch(() => {
        uiRequested = false;
      });
    };

    // The small "add to a category" window. It opens as soon as X sends the bookmark,
    // next to the button that was pressed, and goes away again if X refuses.
    type Scope = {
      __bbxQuick?: (id: string) => void;
      __bbxQuickClose?: () => void;
      __bbxQuickPending?: string;
      __bbxQuickAnchor?: { left: number; top: number; right: number; bottom: number; at: number };
      /** The signed-in handle, read by ui.content.tsx (both scripts share this world). */
      __bbxViewer?: string;
      /** The likes X has sent on this page, shown by ui.content.tsx, which may start after the first of them. */
      __bbxLikes?: LikesFeed;
    };
    const scope = globalThis as Scope;
    const likes = (scope.__bbxLikes ??= createLikesFeed());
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
      const button = bookmarkButtonToAdd(target);
      if (!button) return;
      const { left, top, right, bottom } = button.getBoundingClientRect();
      scope.__bbxQuickAnchor = { left, top, right, bottom, at: Date.now() };
      void loadQuick();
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

    window.addEventListener('message', (event) => {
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
      const page = data.status === 200 ? likesPage(data.url) : null;
      if (page) likes.add(parseTweets(safeJson(data.responseText)), page.first);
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
    });

    maybeLoadUi(window.location.pathname);
  },
});
