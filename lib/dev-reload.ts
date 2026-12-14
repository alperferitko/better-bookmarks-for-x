import { browser } from 'wxt/browser';

declare const __BBX_BUILD__: string;

/** How often, at most, the folder is looked at for a newer build. */
const CHECK_MS = 30_000;
/** A build in progress rewrites the folder; it is given this long to finish before the reload. */
const SETTLE_MS = 5_000;

let lastCheck = 0;

async function stampOnDisk(): Promise<string | null> {
  try {
    const response = await fetch(`${(browser.runtime.getURL as (path: string) => string)('/build.txt')}?t=${Date.now()}`, { cache: 'no-store' });
    return response.ok ? (await response.text()).trim() : null;
  } catch {
    return null;
  }
}

/**
 * Development builds only (the store build has no stamp): when the folder the extension was
 * loaded from holds a newer build (`git pull` and `pnpm build` on another computer, say), the
 * extension reloads itself, so nobody has to press reload on chrome://extensions.
 */
export async function reloadIfRebuilt(): Promise<void> {
  const mine = typeof __BBX_BUILD__ === 'string' ? __BBX_BUILD__ : '';
  if (!mine || Date.now() - lastCheck < CHECK_MS) return;
  lastCheck = Date.now();
  const first = await stampOnDisk();
  if (!first || first === mine) return;
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
  // Reloaded only once the new build is whole: its stamp is still there and has not changed again.
  if ((await stampOnDisk()) === first) browser.runtime.reload();
}
