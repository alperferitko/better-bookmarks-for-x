import { browser } from 'wxt/browser';
import { accountFromCookie } from './account-id';
import type { BbxApi } from './api';
import { CHANGED_TYPE, OPEN_ARCHIVE_TYPE, RPC_TYPE, type RpcResult, TAG_TYPE } from './rpc';
import type { TableName } from './types';

/** The account the archive page shows; on x.com the signed-in one is read from the page instead. */
let chosenAccount: string | null = null;

/** For the archive page, which has no X cookie to read the account from. */
export function chooseAccount(account: string | null): void {
  chosenAccount = account;
}

/** Calls the archive in the background from the interface on x.com, or from the archive page. */
export async function call<K extends keyof BbxApi>(method: K, ...args: Parameters<BbxApi[K]>): Promise<Awaited<ReturnType<BbxApi[K]>>> {
  const result = (await browser.runtime.sendMessage({ type: RPC_TYPE, method, args, account: currentAccount() })) as RpcResult | undefined;
  if (!result) throw new Error('No response from the extension');
  if (!result.ok) throw new Error(result.error);
  return result.value as Awaited<ReturnType<BbxApi[K]>>;
}

/** The X account signed in on this page (or the one chosen on the archive page). */
export const currentAccount = (): string | null => chosenAccount ?? accountFromCookie(document.cookie);

/** Asks the background to open the archive page in a new tab. */
export function openArchive(): void {
  try {
    void browser.runtime.sendMessage({ type: OPEN_ARCHIVE_TYPE }).catch(() => {});
  } catch {
    // The extension was reloaded; this copy of the page's script is no longer connected.
  }
}

/** Asks the background to tag and file the posts that are still waiting. */
export function startTagging(): void {
  try {
    void browser.runtime.sendMessage({ type: TAG_TYPE, account: currentAccount() }).catch(() => {});
  } catch {
    // The extension was reloaded; this copy of the page's script is no longer connected.
  }
}

export type Change = TableName | 'settings';

/** Runs `listener` whenever the archive or the settings change, in any tab. */
export function onChanged(listener: (changes: Change[]) => void): () => void {
  const onMessage = (message: unknown) => {
    if (typeof message === 'object' && message !== null && (message as { type?: unknown }).type === CHANGED_TYPE) {
      listener((message as { tables: Change[] }).tables);
    }
  };
  browser.runtime.onMessage.addListener(onMessage);
  return () => {
    try {
      browser.runtime.onMessage.removeListener(onMessage);
    } catch {
      // Already disconnected.
    }
  };
}
