import { browser } from 'wxt/browser';
import { isAccountId } from './account-id';
import { LEGACY_DATABASE, useDatabase } from './db';

export { accountFromCookie, isAccountId } from './account-id';

const ACCOUNTS_KEY = 'accounts';

/** Which database belongs to which account. The archive made before accounts were told apart goes to the first one seen. */
async function databaseFor(account: string): Promise<string> {
  const known = ((await browser.storage.local.get(ACCOUNTS_KEY))[ACCOUNTS_KEY] as Record<string, string> | undefined) ?? {};
  const existing = known[account];
  if (existing) return existing;
  const name = Object.keys(known).length === 0 ? LEGACY_DATABASE : `${LEGACY_DATABASE}-${account}`;
  await browser.storage.local.set({ [ACCOUNTS_KEY]: { ...known, [account]: name } });
  return name;
}

let queue: Promise<unknown> = Promise.resolve();
let served: string | null = null;

/** The account whose archive is in use right now, or was last. */
export const servedAccount = (): string | null => served;

/** The accounts that have an archive in this browser. */
export async function knownAccounts(): Promise<string[]> {
  return Object.keys(((await browser.storage.local.get(ACCOUNTS_KEY))[ACCOUNTS_KEY] as Record<string, string> | undefined) ?? {});
}

/**
 * Runs `work` against the archive of one X account. Each account has its own
 * database, so bookmarks, categories and removals never mix. Work is done one
 * piece at a time, so two accounts (a normal and a private window, say) can
 * never see each other's archive halfway through.
 */
export function withAccount<T>(account: unknown, work: () => Promise<T>): Promise<T> {
  if (!isAccountId(account)) return Promise.reject(new Error('No X account'));
  const run = queue.then(async () => {
    useDatabase(await databaseFor(account));
    served = account;
    return work();
  });
  queue = run.catch(() => {});
  return run;
}
