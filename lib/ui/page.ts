import { accountChain, actionRowChain, bookmarkButtonChain, bookmarkPressedChain, clientOf, listColumnChain, newMenu, postsChain, resolveAnchor, sidebarChain, type Owner } from './anchors';
import { rgbaOf, themeFromPage, type Theme } from './model';

/**
 * Where things are on X's own page. X serves two web clients: the old one,
 * marked up with data-testid attributes, and the new one (late 2026), which has
 * none and whose class names are generated. The new one is told apart by the
 * version it writes on <html>. On it, only structure, roles and data-* or
 * aria-pressed attributes are used: labels are in the user's language.
 *
 * The selectors themselves live in anchors.ts, each anchor with its chain of
 * fallbacks; this file says what the extension does with them.
 */

const styleOf = (el: Element) => (el.ownerDocument.defaultView ?? window).getComputedStyle(el);

export function isNewClient(doc: Document = document): boolean {
  return clientOf(doc) === 'new';
}

/** X's list of posts: the old client's centre column, or the new client's <main>, which is that column. */
export function listColumn(doc: Document = document): HTMLElement | null {
  return resolveAnchor(listColumnChain, doc)?.value ?? null;
}

/** X's right-hand column, beside the list. On the new client it is the grid cell after <main>. */
export function sidebarOf(column: Element, doc: Document = document): Element | null {
  return resolveAnchor(sidebarChain, { column, doc })?.value ?? null;
}

/**
 * The new client draws the next page into the same <main> a moment after the
 * address has changed, so for that moment <main> still holds the page the user
 * left (Home has tabs too). Its menu marks the page shown with aria-current, so
 * the History page is drawn once its link is marked. A menu without that link
 * tells nothing, and then the page is taken as it is.
 */
export function pageSettled(doc: Document = document): boolean {
  if (!isNewClient(doc)) return true;
  const links = [...doc.querySelectorAll('a[href="/i/history"]')];
  return links.length === 0 || links.some((link) => link.getAttribute('aria-current') === 'page');
}

/** The old client's menu: the outermost fixed box under the banner, looked for level by level. */
function oldMenu(doc: Document): HTMLElement | null {
  const banner = doc.querySelector('header[role="banner"]');
  if (!banner) return null;
  let level: Element[] = [banner];
  for (let depth = 0; depth < 6 && level.length > 0; depth++) {
    const next: Element[] = [];
    for (const parent of level) {
      for (const child of parent.children) {
        if (child instanceof HTMLElement && styleOf(child).position === 'fixed') return child;
        next.push(child);
      }
    }
    level = next.slice(0, 200);
  }
  return null;
}

/** X's own left menu: the part the wide view moves to the window's edge. */
export function leftMenu(doc: Document = document): HTMLElement | null {
  return isNewClient(doc) ? newMenu(doc) : oldMenu(doc);
}

const HANDLE = /^\w{1,15}$/;

/**
 * Who is signed in, so a shared category can be signed with it. `viewer` is
 * the handle the page itself gave (window.__INITIAL_DATA__ on the new client,
 * passed on by the page side); the name is taken from the account button only
 * when that button shows the same handle. See accountChain for where it is looked for.
 */
export function ownerOf(doc: Document = document, viewer?: string | null): Owner | null {
  return resolveAnchor(accountChain, { doc, viewer })?.value ?? null;
}

/**
 * The signed-in handle, from the page side's message (it alone can read
 * window.__INITIAL_DATA__). The page side sends `{ kind: 'viewer', id, handle }`
 * (see lib/x/interceptor.ts); `screenName` and `viewerScreenName`, X's own
 * names for it, are read too in case a message passes them on unchanged.
 */
export function viewerFrom(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const message = data as { source?: unknown; kind?: unknown; handle?: unknown; screenName?: unknown; viewerScreenName?: unknown };
  if (message.source !== 'bbx-interceptor' || message.kind !== 'viewer') return null;
  const handle = message.handle ?? message.screenName ?? message.viewerScreenName;
  return typeof handle === 'string' && HANDLE.test(handle) ? handle : null;
}

/**
 * Asks the page side to say again who is signed in, for a script that started
 * after its first 'viewer' message. The same shape as the page side's
 * ViewerRequest; a page side that does not know it simply ignores it.
 */
export function askForViewer(win: Window = window): void {
  win.postMessage({ source: 'bbx-command', kind: 'viewer' }, win.location.origin);
}

/**
 * X's bookmark button that a press started on, when the press adds a bookmark.
 * The old client names it "bookmark" (and "removeBookmark" once saved); the new
 * one marks its holder with data-engagement-action and the button with
 * aria-pressed. The holder is display:contents and has no box of its own, so
 * the button itself is what the small window is placed beside.
 */
export function bookmarkButtonToAdd(target: EventTarget | null): HTMLElement | null {
  const el = target as Element | null;
  if (!el || typeof el.closest !== 'function') return null;
  const button = resolveAnchor(bookmarkButtonChain, el)?.value;
  if (!button) return null;
  return resolveAnchor(bookmarkPressedChain, button)?.value === false ? button : null;
}

/** The posts on X's list, each with the row of buttons under it. A quoted post drawn inside another is not one of them. */
export function postsIn(column: ParentNode, newClient: boolean): { article: Element; group: Element }[] {
  const out: { article: Element; group: Element }[] = [];
  for (const article of resolveAnchor(postsChain, { column, newClient })?.value ?? []) {
    const group = resolveAnchor(actionRowChain, { article, newClient })?.value;
    if (group) out.push({ article, group });
  }
  return out;
}

/**
 * X's theme, read from the colour it paints the page with. The old client
 * paints <body>; the new one may leave it see-through and paint <html> or a
 * box around the list instead, so those are looked at in turn.
 */
export function pageTheme(doc: Document = document): Theme {
  const boxes: Element[] = [doc.body, doc.documentElement];
  const main = doc.querySelector('main');
  for (let el = main?.parentElement; el && el !== doc.body && el !== doc.documentElement; el = el.parentElement) boxes.push(el);
  if (main) boxes.push(main);
  const readable = sRgb(doc);
  return themeFromPage(
    boxes.map((el) => readable(styleOf(el).backgroundColor)),
    readable(styleOf(doc.body).color),
  );
}

/**
 * Turns a computed colour that rgbaOf cannot read (lab(), lch(), a
 * color-mix() Chrome keeps as it is, …) into rgba() by having the browser
 * paint it on a one-pixel canvas and reading the pixel back. A colour rgbaOf
 * reads, or one the canvas cannot paint, is given back unchanged.
 */
function sRgb(doc: Document): (color: string) => string {
  let context: CanvasRenderingContext2D | null | undefined;
  return (color) => {
    if (rgbaOf(color) || !/^[a-z-]+\(/i.test(color.trim())) return color;
    try {
      context ??= doc.createElement('canvas').getContext('2d', { willReadFrequently: true });
      if (!context) return color;
      context.clearRect(0, 0, 1, 1);
      // A colour the canvas does not know leaves fillStyle as it was: transparent, so nothing is painted.
      context.fillStyle = 'rgba(0, 0, 0, 0)';
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return `rgba(${r}, ${g}, ${b}, ${(a ?? 0) / 255})`;
    } catch {
      return color;
    }
  };
}

/**
 * Where the view's host goes. On the old client, inside X's <main>, so X's
 * dialogs and menus still open above it. The new client is drawn on the server
 * and then hydrated by React, which throws away (and redraws) a part of the
 * page that holds a node it did not draw, ours included; it only leaves
 * foreign nodes alone directly under <head> and <body>. Its <main> starts no
 * layer of its own (no transform, z-index or containment), so a fixed view
 * stacks the same from <body>.
 */
export function viewParent(column: Element, doc: Document = document): Element {
  if (isNewClient(doc)) return doc.body;
  return column.closest('main') ?? doc.body;
}

/**
 * Settles once X's page has most likely been hydrated: after its 'load' and
 * one frame more. Nodes put inside X's server-drawn page before then can make
 * React redraw that part of the page.
 */
export function afterHydration(win: Window = window): Promise<void> {
  return new Promise((resolve) => {
    const frame = () => win.requestAnimationFrame(() => resolve());
    if (win.document.readyState === 'complete') return frame();
    win.addEventListener('load', frame, { once: true });
  });
}

/**
 * Calls `onLost` when the element `current` gives has been taken out of the
 * page (X redrew the part it was in), so it can be put back without waiting
 * for the user to do something. Gives back a function that stops watching.
 */
export function keepConnected(current: () => Element | null, onLost: () => void, doc: Document = document): () => void {
  const observer = new MutationObserver(() => {
    const el = current();
    if (el && !el.isConnected) onLost();
  });
  observer.observe(doc.documentElement, { childList: true, subtree: true });
  return () => observer.disconnect();
}
