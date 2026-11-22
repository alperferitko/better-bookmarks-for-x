import { tweetIdOf } from '../ui/model';
import type { InterceptorCommand, InterceptorMessage } from './interceptor';

const TIMEOUT_MS = 8000;

/** One of X's own buttons under a post, when that post is on the page. */
function xButton(tweetId: string, testId: string): HTMLElement | null {
  for (const button of document.querySelectorAll<HTMLElement>(`article [data-testid="${testId}"]`)) {
    const article = button.closest('article');
    if (article && tweetIdOf(article) === tweetId) return button;
  }
  return null;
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
      if (data?.source === 'raf-interceptor' && data.kind === 'result' && data.id === id) finish(data.ok);
    };
    const timer = setTimeout(() => finish(false), TIMEOUT_MS);
    window.addEventListener('message', onMessage);
    const command: InterceptorCommand = { source: 'raf-command', kind, id, tweetId };
    window.postMessage(command, window.location.origin);
  });
}

/**
 * Does on X itself what the user asked for here. When the post is on the page,
 * X's own button is pressed, so X does it exactly as if the user had.
 * Otherwise the page side sends X the same request that button would send.
 */
function onX(kind: InterceptorCommand['kind'], button: string, tweetId: string): Promise<boolean> {
  const own = xButton(tweetId, button);
  if (!own) return ask(kind, tweetId);
  own.click();
  return Promise.resolve(true);
}

/** Removes a bookmark on X itself. */
export const unbookmarkOnX = (tweetId: string): Promise<boolean> => onX('unbookmark', 'removeBookmark', tweetId);

/** Likes a post on X, or takes the like back. */
export const likeOnX = (tweetId: string, liked: boolean): Promise<boolean> => (liked ? onX('like', 'like', tweetId) : onX('unlike', 'unlike', tweetId));

/** Reposts a post on X, or takes the repost back. X's own button opens a menu first, so the request is sent directly. */
export const repostOnX = (tweetId: string, on: boolean): Promise<boolean> => ask(on ? 'repost' : 'unrepost', tweetId);
