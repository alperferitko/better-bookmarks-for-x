import { browser } from 'wxt/browser';
import { accountFromCookie } from './account-id';
import type { BbxApi } from './api';
import { CHANGED_TYPE, RPC_TYPE, type RpcResult, TAG_TYPE } from './rpc';
import type { TableName } from './types';

/** Calls the archive in the background from the interface on x.com. */
export async function call<K extends keyof BbxApi>(method: K, ...args: Parameters<BbxApi[K]>): Promise<Awaited<ReturnType<BbxApi[K]>>> {
  const result = (await browser.runtime.sendMessage({ type: RPC_TYPE, method, args, account: accountFromCookie(document.cookie) })) as RpcResult | undefined;
  if (!result) throw new Error('No response from the extension');
  if (!result.ok) throw new Error(result.error);
  return result.value as Awaited<ReturnType<BbxApi[K]>>;
}

/** The X account signed in on this page. */
export const currentAccount = (): string | null => accountFromCookie(document.cookie);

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
