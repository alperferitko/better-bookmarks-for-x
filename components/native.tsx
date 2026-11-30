import { render } from 'preact';
import type { NativeState } from './App';
import { tweetIdOf } from '@/lib/ui/model';
import { afterHydration, isNewClient, listColumn, postsIn } from '@/lib/ui/page';
import { PostActions } from './Card';

const HOST_CLASS = 'bbx-actions';

/** Keeps a press on our buttons from reaching X, which would open the post underneath. */
const keepToOurselves = (host: HTMLElement) => {
  host.addEventListener('click', (event) => event.stopPropagation());
  // The new client draws each post inside a focusable link-like box that opens the post on Enter.
  host.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
  });
};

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
    const column = listColumn();
    if (!column) return;
    for (const { article, group } of postsIn(column, isNewClient())) {
      const id = tweetIdOf(article);
      if (!id) continue;
      let host = group.querySelector<HTMLElement>(`:scope > .${HOST_CLASS}`);
      if (host && hosts.get(host) === id) continue;
      if (!host) {
        host = document.createElement('div');
        host.className = HOST_CLASS;
        host.style.cssText = 'display:flex;align-items:center;';
        keepToOurselves(host);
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

  /**
   * The old client keeps one <main> for good. The new one may draw a new <main>
   * for a page, which an observer on the old one would never see, so there the
   * whole body is watched; the scan still waits for the next frame.
   */
  const watch = () => {
    observer = new MutationObserver(schedule);
    const target = isNewClient() ? document.body : (document.querySelector('main') ?? document.body);
    observer.observe(target, { childList: true, subtree: true });
  };

  const stop = () => {
    // A look at the list may already be waiting for the next frame; with no state it adds nothing.
    state = null;
    observer?.disconnect();
    observer = null;
    for (const [host] of hosts) {
      render(null, host.shadowRoot!);
      host.remove();
    }
    hosts.clear();
  };

  /**
   * The new client's list is drawn on the server and then taken over by React,
   * which redraws a part of the page that holds a node it did not draw. So the
   * list is left alone until the page has most likely been hydrated.
   */
  let hydrated = false;
  void afterHydration().then(() => {
    hydrated = true;
    if (!state || observer) return;
    watch();
    scan();
  });

  return {
    /** Gives the buttons fresh data, or removes them all with `null`. */
    update(next: NativeState | null) {
      state = next;
      if (!next) return stop();
      if (!hydrated) return;
      if (!observer) watch();
      for (const [host, id] of hosts) if (host.isConnected) draw(host, id);
      schedule();
    },
    stop,
  };
}
