import { render } from 'preact';
import type { NativeState } from './App';
import { tweetIdOf } from '@/lib/ui/model';
import { PostActions } from './Card';

const HOST_CLASS = 'bbx-actions';
const COLUMN = '[data-testid="primaryColumn"]';

/**
 * Adds this extension's buttons (categories, pin) to the row of buttons under
 * each post on X's own bookmarks list. X draws and recycles its list as the
 * user scrolls, so the list is watched and the buttons are put back as needed.
 * Nothing is watched while the list layout is not in use.
 */
export function createNativeButtons(css: string) {
  let state: NativeState | null = null;
  let observer: MutationObserver | null = null;
  let scheduled = false;
  /** Our button holders and the post each one currently belongs to. */
  const hosts = new Map<HTMLElement, string>();

  const draw = (host: HTMLElement, id: string) => {
    const bookmark = state?.bookmarks.get(id);
    render(
      bookmark && state ? (
        <div class="root inline" data-theme={state.theme}>
          <PostActions bookmark={bookmark} categories={state.categories} withRemove={false} {...state.handlers} />
        </div>
      ) : null,
      host.shadowRoot!,
    );
  };

  const scan = () => {
    scheduled = false;
    if (!state) return;
    for (const [host] of hosts) {
      if (host.isConnected) continue;
      render(null, host.shadowRoot!);
      hosts.delete(host);
    }
    const column = document.querySelector(COLUMN);
    if (!column) return;
    for (const article of column.querySelectorAll('article[data-testid="tweet"]')) {
      const id = tweetIdOf(article);
      const group = article.querySelector('[role="group"]');
      if (!id || !group) continue;
      let host = group.querySelector<HTMLElement>(`:scope > .${HOST_CLASS}`);
      if (host && hosts.get(host) === id) continue;
      if (!host) {
        host = document.createElement('div');
        host.className = HOST_CLASS;
        host.style.cssText = 'display:flex;align-items:center;';
        // A click on our buttons must not open the post underneath.
        host.addEventListener('click', (event) => event.stopPropagation());
        const style = document.createElement('style');
        style.textContent = css;
        host.attachShadow({ mode: 'open' }).append(style);
        group.append(host);
      }
      hosts.set(host, id);
      draw(host, id);
    }
  };

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(scan);
  };

  const stop = () => {
    observer?.disconnect();
    observer = null;
    for (const [host] of hosts) {
      render(null, host.shadowRoot!);
      host.remove();
    }
    hosts.clear();
  };

  return {
    /** Gives the buttons fresh data, or removes them all with `null`. */
    update(next: NativeState | null) {
      state = next;
      if (!next) return stop();
      if (!observer) {
        observer = new MutationObserver(schedule);
        observer.observe(document.querySelector('main') ?? document.body, { childList: true, subtree: true });
      }
      for (const [host, id] of hosts) if (host.isConnected) draw(host, id);
      schedule();
    },
    stop,
  };
}
