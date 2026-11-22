// Kept apart from account.ts so the small script that runs on every X page
// can read the account id without pulling in the database.

/**
 * The id of the X account that is signed in, read from X's own `twid` cookie
 * on the page. Only the numeric id is used, to keep each account's bookmarks
 * apart; it is never sent anywhere.
 */
export function accountFromCookie(cookie: string): string | null {
  const raw = /(?:^|;\s*)twid=([^;]*)/.exec(cookie)?.[1];
  if (!raw) return null;
  let value = raw;
  try {
    value = decodeURIComponent(raw);
  } catch {
    // Not encoded: use it as it is.
  }
  return /u=(\d{1,25})/.exec(value)?.[1] ?? null;
}

export const isAccountId = (value: unknown): value is string => typeof value === 'string' && /^\d{1,25}$/.test(value);
