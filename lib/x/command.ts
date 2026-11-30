import { tweetIdOf } from '../ui/model';
import type { XOperation } from './endpoints';
import type { InterceptorCommand, InterceptorMessage } from './interceptor';
import { parseMutation } from './parse';

const TIMEOUT_MS = 8000;
/** How long X's new client gets to show that a press on its toggle was taken. It flips the toggle at once. */
const PRESS_WAIT_MS = 1500;

/** One of X's own buttons under a post, when that post is on the page. */
function xButton(tweetId: string, testId: string): HTMLElement | null {
  for (const button of document.querySelectorAll<HTMLElement>(`article [data-testid="${testId}"]`)) {
    const article = button.closest('article');
    if (article && tweetIdOf(article) === tweetId) return button;
  }
  return null;
}

type Toggle = { action: 'like' | 'bookmark'; pressed: boolean };

/**
 * One of the new client's toggles under a post, in the given state. It has no
 * data-testid; its toggles are marked with data-engagement-action, and
 * aria-pressed says their state (their labels are translated).
 */
function xToggle(tweetId: string, { action, pressed }: Toggle): HTMLElement | null {
  for (const button of document.querySelectorAll<HTMLElement>(`article [data-engagement-action="${action}"] button[aria-pressed="${pressed}"]`)) {
    const article = button.closest('article');
    if (article && tweetIdOf(article) === tweetId) return button;
  }
  return null;
}

/** The request a toggle makes X send, as the page side reports it. It reports bookmark requests only. */
function requestOf({ action, pressed }: Toggle): XOperation | null {
  if (action !== 'bookmark') return null;
  return pressed ? 'DeleteBookmark' : 'CreateBookmark';
}

/** Whether a message from the page side says X's app has just sent `operation` for this post. */
function xSent(event: MessageEvent, operation: XOperation, tweetId: string): boolean {
  if (event.source !== window || event.origin !== window.location.origin) return false;
  const data = event.data as InterceptorMessage | undefined;
  if (data?.source !== 'bbx-interceptor') return false;
  const matches = (data.kind === 'capture' && data.operation === operation) || (data.kind === 'saving' && operation === 'CreateBookmark');
  return matches && parseMutation(data.requestBody)?.tweetId === tweetId;
}

/**
 * Presses a toggle and resolves to whether X took the press. X shows that by
 * flipping the toggle, but it may instead send its request and drop the post
 * (from its own Bookmarks list, say), so a request for this post, or the
 * post gone from the page, counts too. Sending the request again then would
 * do it twice, and X's answer to the second could say it failed.
 */
function press(button: HTMLElement, tweetId: string, toggle: Toggle): Promise<boolean> {
  const operation = requestOf(toggle);
  const flipped = () => button.getAttribute('aria-pressed') !== String(toggle.pressed) || xToggle(tweetId, { ...toggle, pressed: !toggle.pressed }) !== null;
  // A post drawn again with its toggle unchanged is still there: only a post with no toggle left is gone.
  const gone = () => !button.isConnected && xToggle(tweetId, toggle) === null;
  return new Promise((resolve) => {
    let sent = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (ok: boolean) => {
      window.removeEventListener('message', onMessage);
      observer.disconnect();
      clearTimeout(timer);
      resolve(ok);
    };
    const onMessage = (event: MessageEvent) => {
      if (!operation || !xSent(event, operation, tweetId)) return;
      sent = true;
      finish(true);
    };
    const observer = new MutationObserver(() => {
      if (flipped()) finish(true);
    });
    // Listening starts before the click, since the page side may report X's request at once.
    window.addEventListener('message', onMessage);
    button.click();
    if (sent) return;
    if (flipped()) return finish(true);
    observer.observe(button, { attributes: true, attributeFilter: ['aria-pressed'] });
    // X may also draw the post again with a new button, or drop it, so the page is checked once more at the end.
    timer = setTimeout(() => finish(flipped() || gone()), PRESS_WAIT_MS);
  });
}

/** Asks the page side to send X the request one of X's own buttons would send. Resolves to whether it worked. */
function ask(kind: InterceptorCommand['kind'], tweetId: string): Promise<boolean> {
  return new Promise((resolve) => {
    const id = crypto.randomUUID();
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      resolve(ok);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data as InterceptorMessage | undefined;
      if (data?.source === 'bbx-interceptor' && data.kind === 'result' && data.id === id) finish(data.ok);
    };
    const timer = setTimeout(() => finish(false), TIMEOUT_MS);
    window.addEventListener('message', onMessage);
    const command: InterceptorCommand = { source: 'bbx-command', kind, id, tweetId };
    window.postMessage(command, window.location.origin);
  });
}

/**
 * Does on X itself what the user asked for here. When the post is on the page,
 * X's own button is pressed, so X does it exactly as if the user had.
 * Otherwise the page side sends X the same request that button would send.
 */
function onX(kind: InterceptorCommand['kind'], button: string, tweetId: string, toggle: Toggle): Promise<boolean> {
  const own = xButton(tweetId, button);
  if (own) {
    own.click();
    return Promise.resolve(true);
  }
  // The new client: its press is checked, and when X did not take it the request is sent instead.
  const newOwn = xToggle(tweetId, toggle);
  if (!newOwn) return ask(kind, tweetId);
  return press(newOwn, tweetId, toggle).then((ok) => ok || ask(kind, tweetId));
}

/** Removes a bookmark on X itself. */
export const unbookmarkOnX = (tweetId: string): Promise<boolean> => onX('unbookmark', 'removeBookmark', tweetId, { action: 'bookmark', pressed: true });

/** Likes a post on X, or takes the like back. */
export const likeOnX = (tweetId: string, liked: boolean): Promise<boolean> => liked ? onX('like', 'like', tweetId, { action: 'like', pressed: false }) : onX('unlike', 'unlike', tweetId, { action: 'like', pressed: true });

/** Reposts a post on X, or takes the repost back. X's own button opens a menu first, so the request is sent directly. */
export const repostOnX = (tweetId: string, on: boolean): Promise<boolean> => ask(on ? 'repost' : 'unrepost', tweetId);
