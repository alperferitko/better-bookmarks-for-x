import { render } from 'preact';
import { App, type Mode } from '@/components/App';
import { createNativeButtons } from '@/components/native';
import { SafeNotice } from '@/components/SafeNotice';
import { styles } from '@/components/styles';
import { currentAccount, openArchive } from '@/lib/client';
import { feedbackUrl } from '@/lib/links';
import { loadLocale } from '@/lib/locale';
import { isBookmarksPath } from '@/lib/rpc';
import { bookmarksTabSelected, inAppRoute, isPostPath, nextHistoryState } from '@/lib/ui/model';
import { checkPage, NO_CAPTURES, problemsOf, watchHealth, type CaptureHealth } from '@/lib/ui/health';
import { afterHydration, askForViewer, isNewClient, keepConnected, leftMenu, listColumn, ownerOf, pageSettled, pageTheme, sidebarOf, viewerFrom, viewParent } from '@/lib/ui/page';
import { createImport, type ImportOutcome } from '@/lib/x/import';
import type { InterceptorMessage } from '@/lib/x/interceptor';

const HOST_ID = 'bbx-host';
const SAFE_ID = 'bbx-safe';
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
const PANEL_WIDTH = 350;
/** X's pages for writing a post, a reply or a quote. */
const isComposePath = (path: string) => path.startsWith('/intent/') || path.startsWith('/compose/');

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

    /** The signed-in handle as the page itself gave it, and what came of X's bookmark list, both from bridge.content.ts. */
    const shared = globalThis as { __bbxViewer?: string; __bbxHealth?: CaptureHealth };

    /** Stops looking at whether the bookmarks page can be understood (see lib/ui/health.ts). */
    let stopHealth: (() => void) | null = null;
    /** X's page could not be understood: nothing is added to it but the one notice. */
    let safeMode = false;
    /** The user closed the notice; it stays closed in this tab. */
    let safeDismissed = false;
    let safeHost: HTMLElement | null = null;
    /** Who is signed in, read from X's own menu: a shared category is signed with it. */
    const owner = () => ownerOf(document, shared.__bbxViewer);

    /** The import that is running, if any. It scrolls X's own list, which stays under the view. */
    let job: ReturnType<typeof createImport> | null = null;
    const toEnd = () => window.scrollTo(0, document.documentElement.scrollHeight);
    const importer = {
      run(): Promise<ImportOutcome> {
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
              onPage({ status: data.status, empty: !data.responseText.includes('"tweet_results"') });
            };
            window.addEventListener('message', onMessage);
            return () => window.removeEventListener('message', onMessage);
          },
          wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        });
        job = mine;
        return mine.run().then((outcome) => {
          if (job === mine) job = null;
          // After a pause the list stays where it is, ready to carry on.
          if (outcome !== 'paused') window.scrollTo(0, 0);
          return outcome;
        });
      },
      stop: () => job?.stop(),
    };

    /** While the view covers the page it has its own scrollbar, so the page's is taken away. */
    const lockPageScroll = (on: boolean) => {
      const existing = document.getElementById(LOCK_ID);
      if (on === Boolean(existing)) return;
      if (!on) return existing?.remove();
      const style = document.createElement('style');
      style.id = LOCK_ID;
      style.textContent = 'html{overflow-y:hidden!important}';
      document.head.append(style);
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
      if (hidden) return;
      const list = listColumn();
      const column = list?.getBoundingClientRect();
      if (!list || !column) return;
      const set = (css: string) => {
        host!.style.cssText = `position:fixed;${css}`;
      };
      if (mode === 'full') {
        // Cover X's list and right column, from the list's left edge (or the moved menu's end) to the window's.
        set(`top:0;bottom:0;right:0;left:${Math.min(menuEnd ?? Infinity, Math.round(column.left))}px;z-index:${layer()};`);
      } else if (mode === 'panel') {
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
      const target = route.path;
      // A post, a quoted post or X's composer: the bookmarks come back after it.
      if (isBookmarksPath(path)) openedFrom = path;
      // Shaped like the new client's own entries, so its router takes this as a step forward like a click on a link.
      const state = nextHistoryState(window.history.state, (Math.random() + 1).toString(36).substring(7));
      window.history.pushState(state, '', target);
      window.dispatchEvent(new PopStateEvent('popstate', { state }));
      path = target;
      sync();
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
          />,
          root,
        );
      });
    };

    /** X's list, once X has drawn the bookmarks page into it; null while X is still drawing (see pageSettled). */
    const drawnColumn = () => (pageSettled() ? listColumn() : null);

    const hideNotice = () => {
      if (!safeHost) return;
      render(null, safeHost.shadowRoot!);
      safeHost.remove();
      safeHost = null;
    };

    /**
     * The one thing the extension puts on a page it could not understand: a small
     * notice in its own shadow root, directly under <body>, where X leaves foreign nodes alone.
     */
    const showNotice = () => {
      if (safeDismissed || (safeHost && safeHost.isConnected)) return;
      hideNotice();
      const mine = document.createElement('div');
      safeHost = mine;
      mine.id = SAFE_ID;
      mine.style.cssText = `position:fixed;bottom:20px;inset-inline-end:20px;z-index:${layer(true)};`;
      const root = mine.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = styles;
      root.append(style);
      document.body.append(mine);
      const language = document.documentElement.lang || 'en';
      let theme: ReturnType<typeof pageTheme> = 'dark';
      try {
        theme = pageTheme();
      } catch {
        // X's colours could not be read; the dark one is X's most common.
      }
      void loadLocale(language).then(() => {
        if (safeHost !== mine) return;
        render(
          <SafeNotice
            theme={theme}
            onArchive={openArchive}
            reportUrl={feedbackUrl(browser.runtime.getManifest().version, language)}
            onDismiss={() => {
              safeDismissed = true;
              hideNotice();
            }}
          />,
          root,
        );
      });
    };

    const endHealth = () => {
      stopHealth?.();
      stopHealth = null;
      safeMode = false;
      hideNotice();
    };

    /** Starts looking at whether the bookmarks page can be understood, once per visit to it. */
    const startHealth = () => {
      if (stopHealth) return;
      stopHealth = watchHealth({
        check: () => checkPage(document, shared.__bbxHealth ?? NO_CAPTURES),
        onBroken: (found) => {
          console.warn('[bbx] the bookmarks page could not be understood; stepping aside until it can.', problemsOf(found));
          safeMode = true;
          waiting?.disconnect();
          waiting = null;
          unmount();
          if (isBookmarksPath(path)) showNotice();
        },
        // Understood after all (X was only slow): the view comes back.
        onOk: () => {
          if (!safeMode) return;
          safeMode = false;
          hideNotice();
          sync();
        },
      });
    };

    const sync = () => {
      try {
        syncPage();
      } catch (error) {
        // Whatever went wrong, X's page goes on as it would without the extension.
        console.warn('[bbx] could not place the view', error);
      }
    };

    const syncPage = () => {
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
      if (!isBookmarksPath(path)) {
        // A post or the composer opened from the bookmarks: keep the view as it is until the user comes back.
        if (host && (isPostPath(path) || isComposePath(path))) return setHidden(true);
        endHealth();
        return unmount();
      }
      startHealth();
      // X's page could not be understood: the notice stays, and nothing else goes in.
      if (safeMode) return showNotice();
      const column = drawnColumn();
      // On the History page the view belongs to the Bookmarks tab, not to Likes. X may still be
      // switching tabs (going back to Bookmarks marks the tab a moment later), so it is watched for.
      if (column && !bookmarksTabSelected(column)) {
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
        if (!found || !bookmarksTabSelected(found)) return;
        waiting?.disconnect();
        waiting = null;
        if (isBookmarksPath(path)) sync();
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
        if (isBookmarksPath(path)) setTimeout(sync, 200);
      },
      { capture: true, passive: true },
    );

    sync();
  },
});
