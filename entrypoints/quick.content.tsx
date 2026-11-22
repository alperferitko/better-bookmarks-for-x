import { render } from 'preact';
import { Quick } from '@/components/Quick';
import { styles } from '@/components/styles';
import { call } from '@/lib/client';
import { loadLocale } from '@/lib/locale';
import { themeFromBackground } from '@/lib/ui/model';

const HOST_ID = 'raf-quick';

// The small "add to a category" window. Loaded into a tab the first time the
// user bookmarks a post there (see bridge.content.ts); it costs nothing before.
export default defineContentScript({
  matches: ['*://x.com/*', '*://twitter.com/*'],
  registration: 'runtime',
  main() {
    const scope = globalThis as { __rafQuick?: (tweetId: string) => void; __rafQuickPending?: string };
    if (scope.__rafQuick) return;

    let host: HTMLElement | null = null;
    /** Only the latest bookmark gets a window. */
    let turn = 0;

    const close = () => {
      if (!host) return;
      render(null, host.shadowRoot!);
      host.remove();
      host = null;
    };

    scope.__rafQuick = (tweetId: string) => {
      const mine = ++turn;
      close();
      void Promise.all([call('quickState', tweetId), loadLocale(document.documentElement.lang)])
        .then(([state]) => {
          if (mine !== turn || !state.enabled) return;
          host = document.createElement('div');
          host.id = HOST_ID;
          // At the side of the window, clear of the post that was just bookmarked.
          host.style.cssText = 'position:fixed;top:64px;right:24px;z-index:10000;';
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
        .catch((error) => console.error('[raf] could not show the quick window', error));
    };

    // The bookmark that made this script load.
    const pending = scope.__rafQuickPending;
    if (pending) {
      delete scope.__rafQuickPending;
      scope.__rafQuick(pending);
    }
  },
});
