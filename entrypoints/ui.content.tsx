import { render } from 'preact';
import { App, type Mode } from '@/components/App';
import { createNativeButtons } from '@/components/native';
import { styles } from '@/components/styles';
import { currentAccount } from '@/lib/client';
import { loadLocale } from '@/lib/locale';
import { isBookmarksPath } from '@/lib/rpc';
import { bookmarksTabSelected, isPostPath, themeFromBackground } from '@/lib/ui/model';
import { createImport, type ImportOutcome } from '@/lib/x/import';
import type { InterceptorMessage } from '@/lib/x/interceptor';

const HOST_ID = 'bbx-host';
const LOCK_ID = 'bbx-scroll-lock';
const WIDE_ID = 'bbx-wide';
const WIDE_MARK = 'data-bbx-wide';
/** Less empty room than this beside X's menu is not worth moving it for. */
const WIDE_MIN = 16;
const ANCHOR = '[data-testid="primaryColumn"]';
const SIDEBAR = '[data-testid="sidebarColumn"]';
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
    let resize: ResizeObserver | null = null;
    /** The bookmarks page the user left to see a post, a quote or X's composer, while they are away. */
    let openedFrom: string | null = null;
    /** The user chose to have X's menu at the window's edge on this page. */
    let wide = false;
    const native = createNativeButtons(styles);

    /** Who is signed in, read from X's own menu: a shared category is signed with it. */
    const owner = () => {
      const label = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]')?.textContent ?? '';
      const link = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]')?.getAttribute('href')?.slice(1) ?? '';
      // The profile link is not there on every layout; the account button names the handle too.
      const handle = /^\w{1,15}$/.test(link) ? link : (/@(\w{1,15})\s*$/.exec(label)?.[1] ?? '');
      if (!handle) return null;
      return { handle, name: label.split('@')[0]?.trim() || handle };
    };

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

    /**
     * X's menu, the part that stays in place while the page scrolls. Only moved
     * by a transform, so every button in it is where it looks and keeps working,
     * and X's own menus and dialogs still open next to them.
     */
    const xMenu = (): HTMLElement | null => {
      const banner = document.querySelector('header[role="banner"]');
      if (!banner) return null;
      // The outermost fixed box under the banner, looked for level by level.
      let level: Element[] = [banner];
      for (let depth = 0; depth < 6 && level.length > 0; depth++) {
        const next: Element[] = [];
        for (const parent of level) {
          for (const child of parent.children) {
            if (child instanceof HTMLElement && getComputedStyle(child).position === 'fixed') return child;
            next.push(child);
          }
        }
        level = next.slice(0, 200);
      }
      return null;
    };
    /** Where X's menu starts and ends without our move. */
    const menuAt = (menu: HTMLElement) => {
      const rect = menu.getBoundingClientRect();
      const moved = Number(menu.dataset.bbxShift ?? 0);
      return { left: rect.left + moved, right: rect.right + moved };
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
      // In a style sheet rather than on the element, where X's own updates could undo it.
      style.textContent = `[${WIDE_MARK}]{transform:translateX(-${shift}px)!important}`;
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
      const column = document.querySelector(ANCHOR)?.getBoundingClientRect();
      if (!column) return;
      const set = (css: string) => {
        host!.style.cssText = `position:fixed;${css}`;
      };
      if (mode === 'full') {
        // Cover X's list and right column, from the list's left edge to the window's.
        set(`top:0;bottom:0;right:0;left:${menuEnd ?? Math.round(column.left)}px;z-index:2;`);
      } else if (mode === 'panel') {
        // X's own list stays; only its right column is replaced by our panel.
        const sidebar = document.querySelector(SIDEBAR)?.getBoundingClientRect();
        const left = sidebar && sidebar.width > 0 ? Math.round(sidebar.left) : Math.max(Math.round(column.right), window.innerWidth - PANEL_WIDTH);
        set(`top:0;bottom:0;right:0;left:${left}px;z-index:2;`);
      } else {
        // Classic view: one small button in the page header, beside X's own header buttons.
        set(`top:8px;right:${Math.round(window.innerWidth - column.right) + 60}px;width:36px;height:36px;z-index:4;`);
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
      let target: string;
      try {
        const parsed = new URL(url, window.location.origin);
        target = parsed.pathname + parsed.search;
        // A post, a quoted post or X's composer: the bookmarks come back after it.
        if (isBookmarksPath(path)) openedFrom = path;
      } catch {
        return;
      }
      window.history.pushState({}, '', target);
      window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
      path = target;
      sync();
    };

    const mount = (column: Element) => {
      // Inside X's own <main>, so X's dialogs and menus still open above the view.
      const parent = column.closest('main') ?? document.body;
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
      // Speak the language X itself is set to; a language other than English
      // or Turkish is fetched first, which takes a moment the first time.
      const language = document.documentElement.lang || 'en';
      void loadLocale(language).then(() => {
        if (host !== mine) return; // the user has already left
        render(
          <App
            theme={themeFromBackground(getComputedStyle(document.body).backgroundColor)}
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

    const sync = () => {
      // X's back arrow on a post, and its composer once sent or closed, go to Home when X did not open
      // the page itself. The user came from their bookmarks, so that is where they go back to.
      if (openedFrom && !isPostPath(path) && !isComposePath(path)) {
        const back = openedFrom;
        openedFrom = null;
        if (path === '/home' || path === '/') {
          window.history.replaceState({}, '', back);
          window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
          path = back;
        }
      }
      if (!isBookmarksPath(path)) {
        // A post or the composer opened from the bookmarks: keep the view as it is until the user comes back.
        if (host && (isPostPath(path) || isComposePath(path))) return setHidden(true);
        return unmount();
      }
      const column = document.querySelector(ANCHOR);
      // On the History page the view belongs to the Bookmarks tab, not to Likes.
      if (column && !bookmarksTabSelected(column)) return unmount();
      if (host && !host.isConnected) {
        // X redrew the page we were in (it does on the way back from a post). The view is still
        // alive, with the category and how far down it was, so it only goes back into X's new page.
        if (!column) return waitForPage();
        (column.closest('main') ?? document.body).append(host);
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

    /** X has not drawn the page yet. Wait for it, but not forever: if X's layout changed and the column never appears, leave the page alone. */
    const waitForPage = () => {
      if (waiting) return;
      waiting = new MutationObserver(() => {
        const found = document.querySelector(ANCHOR);
        if (!found) return;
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
      const data = event.data as InterceptorMessage | undefined;
      if (!data || data.source !== 'bbx-interceptor' || data.kind !== 'route') return;
      path = data.path;
      sync();
    });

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
