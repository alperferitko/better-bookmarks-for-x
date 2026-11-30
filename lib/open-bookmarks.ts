import { isBookmarksPath } from './rpc';

/**
 * Where the toolbar button takes the user. The old client shows the bookmarks
 * here; the new one sends this address on to its History page (/i/history),
 * whose first tab is the bookmarks. Either way the user lands on them, so this
 * one address serves both clients.
 */
export const BOOKMARKS_URL = 'https://x.com/i/bookmarks';

const X_HOSTS = new Set(['x.com', 'twitter.com', 'www.x.com', 'www.twitter.com']);

function parse(url: string | undefined): URL | null {
  if (!url) return null;
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/** Whether a tab already shows the bookmarks: the old page or the new History page, not its Likes tab. */
export function isOnBookmarks(url: string | undefined): boolean {
  const parsed = parse(url);
  return parsed !== null && isBookmarksPath(parsed.pathname);
}

/** Picks the open X tab to reuse, preferring one already on the bookmarks page. */
export function findXTab(tabs: { id?: number; url?: string }[]): number | null {
  let fallback: number | null = null;
  for (const tab of tabs) {
    const url = parse(tab.url);
    if (tab.id === undefined || !url || !X_HOSTS.has(url.hostname)) continue;
    if (isBookmarksPath(url.pathname)) return tab.id;
    fallback ??= tab.id;
  }
  return fallback;
}
