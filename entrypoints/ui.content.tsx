import { render } from 'preact';
import { App, type Mode } from '@/components/App';
import { createNativeButtons } from '@/components/native';
import { styles } from '@/components/styles';
import { currentAccount } from '@/lib/client';
import { loadLocale } from '@/lib/locale';
import { isBookmarksPath, isLikesPath } from '@/lib/rpc';
import { bookmarksTabSelected, inAppRoute, isPostPath, nextHistoryState } from '@/lib/ui/model';
import { afterHydration, askForViewer, isNewClient, keepConnected, leftMenu, listColumn, ownerOf, pageSettled, pageTheme, sidebarOf, viewerFrom, viewParent } from '@/lib/ui/page';
import { type CatchUp, createImport, type ImportOutcome } from '@/lib/x/import';
import type { InterceptorMessage } from '@/lib/x/interceptor';
import { createLikesFeed, type LikesFeed } from '@/lib/x/likes';
import { parseTweets, safeJson } from '@/lib/x/parse';

const HOST_ID = 'bbx-host';
const LOCK_ID = 'bbx-scroll-lock';
const WIDE_ID = 'bbx-wide';
const WIDE_MARK = 'data-bbx-wide';
const UNCLIP_MARK = 'data-bbx-unclip';
/** Less empty room than this beside X's menu is not worth moving it for. */
const WIDE_MIN = 16;
/**
 * How high the view sits among X's layers. The old client's page header sits
 * low enough for 2. The new client's sticky page header is at 20 and its
 * bottom bars at 30, with menus and dialogs above those: the view goes over
 * the header and stays under the rest.
 */
const layer = (button = false) => (isNewClient() ? 25 : button ? 4 : 2);
const WAIT_FOR_PAGE_MS = 15_000;
/** How long X may take to mark the tab of an address the view moved to. */
const TAB_SETTLE_MS = 1500;
const PANEL_WIDTH = 350;
/** X's pages for writing a post, a reply or a quote. */
const isComposePath = (path: string) => path.startsWith('/intent/') || path.startsWith('/compose/');
/** The posts on one of X's list pages, in order. */
const tweetIds = (responseText: string) => parseTweets(safeJson(responseText)).map((t) => t.id);
/** The pages the view covers: the bookmarks, and the likes beside them on the History page. */
const isViewPath = (path: string) => isBookmarksPath(path) || isLikesPath(path);

// The bookmark view. Loaded into a tab only when the user opens their bookmarks
// on X (see bridge.content.ts), then shown and hidden as they move around.
export default defineContentScript({
  matches: ['*://x.com/*', '*://twitter.com/*'],
  registration: 'runtime',
  main() {
    const flagged = window as unknown as { __bbxUi?: boolean };
    if (flagged.__bbxUi) return;
    flagged.__bbxUi = true;

    let path = window.location.pathname;
    let host: HTMLElement | null = null;
    let mode: Mode = 'full';
    /** The user opened a post from here; the view waits, untouched, for them to come back. */
    let hidden = false;
    /** How far the view was scrolled, so it comes back there after X has redrawn the page under it. */
    let scrolled = 0;
    let waiting: MutationObserver | null = null;
    /** Stops watching for X taking the view's host out of the page. */
    let unguard: (() => void) | null = null;
    let resize: ResizeObserver | null = null;
    /** The bookmarks page the user left to see a post, a quote or X's composer, while they are away. */
    let openedFrom: string | null = null;
    /** The user chose to have X's menu at the window's edge on this page. */
    let wide = false;
    const native = createNativeButtons(styles);

    /** The signed-in handle as the page itself gave it, when the page side passed it on (see bridge.content.ts). */
    const shared = globalThis as { __bbxViewer?: string; __bbxLikes?: LikesFeed };
    /** Filled by bridge.content.ts, which runs from the start of the page and so also sees X's first page of likes. */
    const likesFeed = (shared.__bbxLikes ??= createLikesFeed());
    /** The bookmarks page the Likes tab was opened from, to go back to. */
    let bookmarksPath = '/i/history';
    /** Whether the view shows the likes, for the view to follow. */
    const likesListeners = new Set<() => void>();
    const showingLikes = {
      get: () => isLikesPath(path),
      subscribe: (listener: () => void) => {
        likesListeners.add(listener);
        return () => likesListeners.delete(listener);
      },
    };
    const routeChanged = () => {
      // The import scrolls X's bookmark list; under the likes it would only load likes.
      if (isLikesPath(path)) importer.stop();
      for (const listener of likesListeners) listener();
    };
    /** Who is signed in, read from X's own menu: a shared category is signed with it. */
    const owner = () => ownerOf(document, shared.__bbxViewer);

    /** The import that is running, if any. It scrolls X's own list, which stays under the view. */
    let job: ReturnType<typeof createImport> | null = null;
    const toEnd = () => window.scrollTo(0, document.documentElement.scrollHeight);
    const importer = {
      run(catchUp?: CatchUp): Promise<ImportOutcome> {
        job?.stop();
        const mine = createImport({
          scroll: (nudge) => {
            if (!nudge) return toEnd();
            // X did not react: step back a little and arrive at the end again.
            window.scrollTo(0, Math.max(0, document.documentElement.scrollHeight - 2000));
            setTimeout(toEnd, 200);
          },
          listen: (onPage) => {
            const onMessage = (event: MessageEvent) => {
              if (event.source !== window || event.origin !== window.location.origin) return;
              const data = event.data as InterceptorMessage | undefined;
              if (!data || data.source !== 'bbx-interceptor' || data.kind !== 'capture') return;
              if (data.operation !== 'Bookmarks' && data.operation !== 'BookmarkFolderTimeline') return;
              onPage({ status: data.status, empty: !data.responseText.includes('"tweet_results"'), ids: tweetIds(data.responseText) });
            };
            window.addEventListener('message', onMessage);
            return () => window.removeEventListener('message', onMessage);
          },
          wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        });
        job = mine;
        return mine.run(catchUp).then((outcome) => {
          if (job === mine) job = null;
          // After a pause the list stays where it is, ready to carry on.
          if (outcome !== 'paused') window.scrollTo(0, 0);
          return outcome;
        });
      },
      stop: () => job?.stop(),
    };

    /**
     * While the view covers the page it has its own scrollbar, so the page's are taken away:
     * both of them. With X's menu moved (see widen), X's page box no longer clips what it keeps
     * outside it sideways, and what X slides about there would bring up a sideways scrollbar.
     */
    const lockPageScroll = (on: boolean) => {
      const existing = document.getElementById(LOCK_ID);
      if (on === Boolean(existing)) return;
      if (!on) return existing?.remove();
      const style = document.createElement('style');
      style.id = LOCK_ID;
      style.textContent = 'html{overflow:hidden!important}';
      document.head.append(style);
      // A page already moved sideways would stay moved, with no scrollbar left to move it back.
      if (window.scrollX !== 0) window.scrollTo(0, window.scrollY);
    };

    /**
     * X plays the videos in its own list by itself, and its list goes on under
     * the full view, where nobody can see or stop them: one still playing there
     * is only heard. While the view covers the page, X's videos under it are
     * paused as soon as they start. A video in front of the view, such as one in
     * X's own media dialog, plays as usual.
     */
    const coveredByView = (video: HTMLVideoElement) => {
      if (!host) return false;
      const rect = video.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return true;
      const x = Math.min(Math.max(rect.left + rect.width / 2, 0), window.innerWidth - 1);
      const y = Math.min(Math.max(rect.top + rect.height / 2, 0), window.innerHeight - 1);
      const top = document.elementFromPoint(x, y);
      return !top || top === host;
    };
    const pauseCovered = (event: Event) => {
      const video = event.target;
      if (video instanceof HTMLVideoElement && coveredByView(video)) video.pause();
    };
    let silenced = false;
    const silencePage = (on: boolean) => {
      if (on === silenced) return;
      silenced = on;
      if (!on) return document.removeEventListener('play', pauseCovered, true);
      // Media events do not bubble, but they pass through the document on the way down.
      document.addEventListener('play', pauseCovered, true);
      for (const video of document.querySelectorAll('video')) {
        if (!video.paused && coveredByView(video)) video.pause();
      }
    };

    /** Where X's menu starts and ends without our move. */
    const menuAt = (menu: HTMLElement) => {
      const rect = menu.getBoundingClientRect();
      const moved = Number(menu.dataset.bbxShift ?? 0);
      return { left: rect.left + moved, right: rect.right + moved };
    };
    /**
     * X's menu (see leftMenu), the part the wide view moves to the window's edge.
     * Only moved by a transform, so every button in it is where it looks and
     * keeps working, and X's own menus and dialogs still open next to them.
     * Only a menu left of the list is moved: in a right-to-left layout it sits
     * on the right, where moving it would put it over the category panel.
     */
    const xMenu = (): HTMLElement | null => {
      const menu = leftMenu();
      const column = listColumn()?.getBoundingClientRect();
      if (!menu || !column) return null;
      const { left, right } = menuAt(menu);
      return (left + right) / 2 <= column.left ? menu : null;
    };
    const canWiden = () => {
      const menu = xMenu();
      return Boolean(menu && menuAt(menu).left >= WIDE_MIN);
    };
    /** Moves X's menu to the edge and gives back where it now ends; null when it stays where X put it. */
    const widen = (on: boolean): number | null => {
      const menu = on ? xMenu() : null;
      for (const el of document.querySelectorAll<HTMLElement>(`[${WIDE_MARK}]`)) {
        if (el === menu) continue;
        el.removeAttribute(WIDE_MARK);
        delete el.dataset.bbxShift;
      }
      if (on && !menu) console.warn('[bbx] could not find X\'s menu to move it');
      const shift = menu ? Math.round(menuAt(menu).left) : 0;
      if (!menu || shift < WIDE_MIN) {
        document.getElementById(WIDE_ID)?.remove();
        for (const el of document.querySelectorAll(`[${UNCLIP_MARK}]`)) el.removeAttribute(UNCLIP_MARK);
        if (menu) {
          menu.removeAttribute(WIDE_MARK);
          delete menu.dataset.bbxShift;
        }
        return null;
      }
      const natural = menuAt(menu);
      menu.setAttribute(WIDE_MARK, '');
      menu.dataset.bbxShift = String(shift);
      let style = document.getElementById(WIDE_ID);
      if (!style) {
        style = document.createElement('style');
        style.id = WIDE_ID;
        document.head.append(style);
      }
      // The new client's page box clips what sticks out of it sideways, and the
      // moved menu would vanish: the boxes around it let it show while it is moved.
      for (const el of document.querySelectorAll(`[${UNCLIP_MARK}]`)) el.removeAttribute(UNCLIP_MARK);
      for (let box = menu.parentElement; box && box !== document.body; box = box.parentElement) {
        const { overflowX } = getComputedStyle(box);
        if (overflowX === 'clip' || overflowX === 'hidden') box.setAttribute(UNCLIP_MARK, '');
      }
      // In a style sheet rather than on the element, where X's own updates could undo it.
      style.textContent = `[${WIDE_MARK}]{transform:translateX(-${shift}px)!important}[${UNCLIP_MARK}]{overflow-x:visible!important}`;
      return Math.round(natural.right - shift);
    };

    const place = () => {
      if (!host) return;
      lockPageScroll(mode === 'full' && !hidden);
      const menuEnd = widen(wide && mode === 'full' && !hidden);
      host.style.visibility = hidden ? 'hidden' : 'visible';
      host.style.pointerEvents = hidden ? 'none' : 'auto';
      // While hidden the size is left alone, so the view keeps its scroll position.
      if (hidden) return silencePage(false);
      const list = listColumn();
      const column = list?.getBoundingClientRect();
      if (!list || !column) return;
      const set = (css: string) => {
        host!.style.cssText = `position:fixed;${css}`;
      };
      if (mode === 'full') {
        // Cover X's list and right column, from the list's left edge (or the moved menu's end) to the window's.
        set(`top:0;bottom:0;right:0;left:${Math.min(menuEnd ?? Infinity, Math.round(column.left))}px;z-index:${layer()};`);
        silencePage(true);
        return;
      }
      silencePage(false);
      if (mode === 'panel') {
        // X's own list stays; only its right column is replaced by our panel.
        const sidebar = sidebarOf(list)?.getBoundingClientRect();
        const left = sidebar && sidebar.width > 0 ? Math.round(sidebar.left) : Math.max(Math.round(column.right), window.innerWidth - PANEL_WIDTH);
        set(`top:0;bottom:0;right:0;left:${left}px;z-index:${layer()};`);
      } else {
        // Classic view: one small button in the page header, beside X's own header buttons.
        set(`top:8px;right:${Math.round(window.innerWidth - column.right) + 60}px;width:36px;height:36px;z-index:${layer(true)};`);
      }
    };

    const setHidden = (next: boolean) => {
      if (hidden === next) return;
      hidden = next;
      if (next) {
        importer.stop();
        for (const video of host?.shadowRoot?.querySelectorAll('video') ?? []) video.pause();
      }
      place();
    };

    /** Back where the user left it: once now and again as the cards settle. */
    const restoreScroll = () => {
      const want = scrolled;
      let tries = 0;
      const step = () => {
        const shell = host?.shadowRoot?.querySelector<HTMLElement>('.shell');
        if (!shell || hidden) return;
        shell.scrollTop = want;
        if (Math.abs(shell.scrollTop - want) > 2 && ++tries < 20) requestAnimationFrame(step);
      };
      step();
    };

    const unmount = () => {
      scrolled = 0;
      waiting?.disconnect();
      waiting = null;
      resize?.disconnect();
      resize = null;
      unguard?.();
      unguard = null;
      native.stop();
      importer.stop();
      lockPageScroll(false);
      silencePage(false);
      widen(false);
      hidden = false;
      if (host) {
        render(null, host.shadowRoot!);
        host.remove();
        host = null;
      }
    };

    /**
     * Opens a post the way X's own links do, without reloading the page, so
     * that X's back button brings the user straight back to this view.
     */
    const openPost = (url: string) => {
      const route = inAppRoute(url, window.location.origin, isNewClient());
      if (!route) return;
      // A page X has no known in-page route for: X loads it in full, and the bookmarks load again on the way back.
      if (route.reload) return window.location.assign(route.path);
      // A post, a quoted post or X's composer: the bookmarks (or the likes) come back after it.
      if (isViewPath(path)) openedFrom = path;
      go(route.path);
    };

    /** The Likes tab beside the Bookmarks tab on the new client's History page, which the view covers. */
    const likesTab = () =>
      (listColumn() ?? document).querySelector<HTMLAnchorElement>('a[role="tab"][href$="/i/history/likes"]');
    /** Changes the address the way X's own links do, without reloading the page. */
    /** When go() last changed the address: X marks its tabs a moment after its address. */
    let wentAt = 0;
    const go = (target: string) => {
      wentAt = Date.now();
      setTimeout(sync, TAB_SETTLE_MS);
      // Shaped like the new client's own entries, so its router takes this as a step forward like a click on a link.
      const state = nextHistoryState(window.history.state, (Math.random() + 1).toString(36).substring(7));
      window.history.pushState(state, '', target);
      window.dispatchEvent(new PopStateEvent('popstate', { state }));
      path = target;
      routeChanged();
      sync();
    };
    /** Through X's own tab when it is there, so X's router takes it as a click on that tab. */
    const openLikes = () => {
      const tab = likesTab();
      if (tab) tab.click();
      else go('/i/history/likes');
    };
    const openBookmarks = () => go(bookmarksPath);
    /** X loads more likes as its own list, under the view, reaches its end. */
    const moreLikes = () => {
      window.scrollTo(0, Math.max(0, document.documentElement.scrollHeight - 2000));
      setTimeout(toEnd, 200);
    };

    const mount = (column: Element) => {
      // See viewParent: inside the old client's <main>, under the new client's <body>.
      const parent = viewParent(column);
      const mine = document.createElement('div');
      host = mine;
      host.id = HOST_ID;
      const root = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = styles;
      root.append(style);
      root.addEventListener(
        'scroll',
        (event) => {
          const target = event.target as HTMLElement;
          if (!hidden && mine.isConnected && target.classList?.contains('shell')) scrolled = target.scrollTop;
        },
        { capture: true, passive: true },
      );
      parent.append(host);
      place();
      resize = new ResizeObserver(place);
      resize.observe(document.documentElement);
      // On a full load of the new client the view can be placed before X's styles and
      // menu column are in, while <main> still starts at the menu's place. The list
      // moving does not resize the window, so watch the list's own box and its
      // parent's, and place once more when X has finished drawing.
      const list = listColumn();
      if (list) {
        resize.observe(list);
        if (list.parentElement) resize.observe(list.parentElement);
      }
      if (isNewClient()) void afterHydration().then(() => host === mine && place());
      // X may redraw the part of the page the host is in (React finishing the
      // page it drew on the server, or a new <main>). Put it back straight away
      // rather than at the next route change or click. While the user is on a
      // post the host waits to be put back on the way back (see sync).
      unguard = keepConnected(
        () => host,
        () => {
          if (!hidden && !waiting) sync();
        },
      );
      // Speak the language X itself is set to; a language other than English
      // or Turkish is fetched first, which takes a moment the first time.
      const language = document.documentElement.lang || 'en';
      void loadLocale(language).then(() => {
        if (host !== mine) return; // the user has already left
        render(
          <App
            theme={pageTheme()}
            onMode={(next) => {
              mode = next;
              place();
            }}
            onOpen={openPost}
            onNative={native.update}
            account={currentAccount()}
            language={language}
            importer={importer}
            owner={owner}
            onWide={(next) => {
              wide = next;
              place();
            }}
            canWiden={canWiden}
            likes={{
              feed: likesFeed,
              showing: showingLikes,
              available: Boolean(likesTab()) || isLikesPath(path),
              open: openLikes,
              back: openBookmarks,
              more: moreLikes,
            }}
          />,
          root,
        );
      });
    };

    /** X's list, once X has drawn the bookmarks page into it; null while X is still drawing (see pageSettled). */
    const drawnColumn = () => (pageSettled() ? listColumn() : null);

    const sync = () => {
      // X's back arrow on a post, and its composer once sent or closed, go to Home when X did not open
      // the page itself. The user came from their bookmarks, so that is where they go back to.
      if (openedFrom && !isPostPath(path) && !isComposePath(path)) {
        const back = openedFrom;
        openedFrom = null;
        if (path === '/home' || path === '/') {
          // The new client's router keeps its count of entries in the state; an entry replaced in place keeps it.
          const state = isNewClient() ? (window.history.state ?? {}) : {};
          window.history.replaceState(state, '', back);
          window.dispatchEvent(new PopStateEvent('popstate', { state }));
          path = back;
        }
      }
      if (isBookmarksPath(path)) bookmarksPath = path;
      if (!isViewPath(path)) {
        // A post or the composer opened from the bookmarks: keep the view as it is until the user comes back.
        if (host && (isPostPath(path) || isComposePath(path))) return setHidden(true);
        return unmount();
      }
      const column = drawnColumn();
      // On the History page's address for bookmarks, the view belongs to the Bookmarks tab. X may still be
      // switching tabs (going back to Bookmarks marks the tab a moment later), so it is watched for.
      // The Likes tab has its own address, where the view shows the likes.
      if (column && isBookmarksPath(path) && !bookmarksTabSelected(column) && Date.now() - wentAt > TAB_SETTLE_MS) {
        unmount();
        return waitForPage();
      }
      if (host && !host.isConnected) {
        // X redrew the page we were in (it does on the way back from a post). The view is still
        // alive, with the category and how far down it was, so it only goes back into X's new page.
        if (!column) return waitForPage();
        viewParent(column).append(host);
        setHidden(false);
        place();
        return restoreScroll();
      }
      if (host) {
        setHidden(false);
        // X may still be drawing the page it returned to.
        if (!column) setTimeout(place, 300);
        return place();
      }
      if (column) {
        waiting?.disconnect();
        waiting = null;
        return mount(column);
      }
      waitForPage();
    };

    /**
     * X has not drawn the page yet, or not its Bookmarks tab. Wait for it, but not forever:
     * if X's layout changed and the column never appears, leave the page alone.
     */
    const waitForPage = () => {
      if (waiting) return;
      waiting = new MutationObserver(() => {
        const found = drawnColumn();
        if (!found || (isBookmarksPath(path) && !bookmarksTabSelected(found))) return;
        waiting?.disconnect();
        waiting = null;
        if (isViewPath(path)) sync();
      });
      waiting.observe(document.documentElement, { childList: true, subtree: true });
      const observer = waiting;
      setTimeout(() => {
        if (waiting === observer) {
          observer.disconnect();
          waiting = null;
        }
      }, WAIT_FOR_PAGE_MS);
    };

    window.addEventListener('message', (event) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const viewer = viewerFrom(event.data);
      if (viewer) shared.__bbxViewer = viewer;
      const data = event.data as InterceptorMessage | undefined;
      if (!data || data.source !== 'bbx-interceptor' || data.kind !== 'route') return;
      path = data.path;
      routeChanged();
      sync();
    });
    // The page side tells who is signed in once, possibly before this script
    // (or the bridge) was listening; ask it again.
    if (isNewClient() && !shared.__bbxViewer) askForViewer();

    // Switching tabs on the History page does not always change the address,
    // so a click there is a reason to look again once X has updated the tabs.
    document.addEventListener(
      'click',
      () => {
        if (isViewPath(path)) setTimeout(sync, 200);
      },
      { capture: true, passive: true },
    );

    sync();
  },
});
