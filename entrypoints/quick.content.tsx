import { render } from 'preact';
import { Quick } from '@/components/Quick';
import { styles } from '@/components/styles';
import { call } from '@/lib/client';
import { loadLocale } from '@/lib/locale';
import { themeFromBackground } from '@/lib/ui/model';

const HOST_ID = 'bbx-quick';
/** The window's width (see .quick in the styles) and its distance from the button and the edges. */
const WIDTH = 264;
const GAP = 8;

// The small "add to a category" window. Loaded into a tab the first time the
// user bookmarks a post there (see bridge.content.ts); it costs nothing before.
export default defineContentScript({
  matches: ['*://x.com/*', '*://twitter.com/*'],
  registration: 'runtime',
  main() {
    const scope = globalThis as {
      __bbxQuick?: (tweetId: string) => void;
      __bbxQuickClose?: () => void;
      __bbxQuickPending?: string;
      __bbxQuickAnchor?: { left: number; top: number; right: number; bottom: number; at: number };
    };
    if (scope.__bbxQuick) return;

    let host: HTMLElement | null = null;
    /** Only the latest bookmark gets a window. */
    let turn = 0;

    const close = () => {
      if (!host) return;
      render(null, host.shadowRoot!);
      host.remove();
      host = null;
    };

    /** Beside the bookmark button that was pressed; at the side of the window when that is not known. */
    const place = (): string => {
      const anchor = scope.__bbxQuickAnchor;
      if (!anchor || Date.now() - anchor.at > 10_000) return 'top:64px;right:24px;';
      const { innerWidth: width, innerHeight: height } = window;
      const left = anchor.right + GAP + WIDTH <= width - GAP ? anchor.right + GAP : Math.max(GAP, anchor.left - GAP - WIDTH);
      // Low on the screen it grows upwards from the button, otherwise downwards.
      const vertical = (anchor.top + anchor.bottom) / 2 > height / 2 ? `bottom:${Math.max(GAP, height - anchor.bottom - 48)}px;` : `top:${Math.max(GAP, anchor.top - 48)}px;`;
      return `left:${Math.round(left)}px;${vertical}`;
    };

    scope.__bbxQuickClose = () => {
      turn++;
      close();
    };

    scope.__bbxQuick = (tweetId: string) => {
      const mine = ++turn;
      close();
      const where = place();
      void Promise.all([call('quickState', tweetId), loadLocale(document.documentElement.lang)])
        .then(([state]) => {
          if (mine !== turn || !state.enabled) return;
          host = document.createElement('div');
          host.id = HOST_ID;
          host.style.cssText = `position:fixed;${where}z-index:10000;`;
          const root = host.attachShadow({ mode: 'open' });
          const style = document.createElement('style');
          style.textContent = styles;
          root.append(style);
          document.body.append(host);
          render(
            <Quick
              tweetId={tweetId}
              theme={themeFromBackground(getComputedStyle(document.body).backgroundColor)}
              categories={state.categories}
              initial={state.categoryIds}
              onClose={() => mine === turn && close()}
            />,
            root,
          );
        })
        .catch((error) => console.error('[bbx] could not show the quick window', error));
    };

    // The bookmark that made this script load.
    const pending = scope.__bbxQuickPending;
    if (pending) {
      delete scope.__bbxQuickPending;
      scope.__bbxQuick(pending);
    }
  },
});
