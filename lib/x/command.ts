import { tweetIdOf } from '../ui/model';
import type { InterceptorCommand, InterceptorMessage } from './interceptor';

const TIMEOUT_MS = 8000;

/** X's own "remove bookmark" button for a post, when that post is on the page. */
function removeButton(tweetId: string): HTMLElement | null {
  for (const button of document.querySelectorAll<HTMLElement>('article [data-testid="removeBookmark"]')) {
    const article = button.closest('article');
    if (article && tweetIdOf(article) === tweetId) return button;
  }
  return null;
}

/**
 * Removes a bookmark on X itself. When the post is on the page, X's own button
 * is pressed, so X does it exactly as if the user had. Otherwise the page side
 * sends X the same request that button would send. Resolves to whether it worked.
 */
export function unbookmarkOnX(tweetId: string): Promise<boolean> {
  const button = removeButton(tweetId);
  if (button) {
    button.click();
    return Promise.resolve(true);
  }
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
    const command: InterceptorCommand = { source: 'raf-command', kind: 'unbookmark', id, tweetId };
    window.postMessage(command, window.location.origin);
  });
}
