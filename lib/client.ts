import { browser } from 'wxt/browser';
import { accountFromCookie } from './account-id';
import type { RafApi } from './api';
import { CHANGED_TYPE, RPC_TYPE, type RpcResult } from './rpc';
import type { TableName } from './types';

/** Calls the archive in the background from the interface on x.com. */
export async function call<K extends keyof RafApi>(method: K, ...args: Parameters<RafApi[K]>): Promise<Awaited<ReturnType<RafApi[K]>>> {
  const result = (await browser.runtime.sendMessage({ type: RPC_TYPE, method, args, account: accountFromCookie(document.cookie) })) as RpcResult | undefined;
  if (!result) throw new Error('No response from the extension');
  if (!result.ok) throw new Error(result.error);
  return result.value as Awaited<ReturnType<RafApi[K]>>;
}

export type Change = TableName | 'settings';

/** Runs `listener` whenever the archive or the settings change, in any tab. */
export function onChanged(listener: (changes: Change[]) => void): () => void {
  const onMessage = (message: unknown) => {
    if (typeof message === 'object' && message !== null && (message as { type?: unknown }).type === CHANGED_TYPE) {
      listener((message as { tables: Change[] }).tables);
    }
  };
  const onStorage = (changes: Record<string, unknown>, area: string) => {
    if (area === 'local' && 'settings' in changes) listener(['settings']);
  };
  browser.runtime.onMessage.addListener(onMessage);
  browser.storage.onChanged.addListener(onStorage);
  return () => {
    browser.runtime.onMessage.removeListener(onMessage);
    browser.storage.onChanged.removeListener(onStorage);
  };
}
