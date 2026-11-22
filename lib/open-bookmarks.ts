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

/** Picks the open X tab to reuse, preferring one already on the bookmarks page. */
export function findXTab(tabs: { id?: number; url?: string }[]): number | null {
  let fallback: number | null = null;
  for (const tab of tabs) {
    const url = parse(tab.url);
    if (tab.id === undefined || !url || !X_HOSTS.has(url.hostname)) continue;
    if (url.pathname.startsWith('/i/bookmarks')) return tab.id;
    fallback ??= tab.id;
  }
  return fallback;
}
