/**
 * Every place on X's page the extension holds on to, each with an ordered
 * chain of ways to find it: the new client's current markup first, then
 * structural fallbacks that do not depend on X's exact attributes, then the
 * old client. The first way that finds something wins, and which one it was
 * is written to the console (only there, and only when it changes), so when
 * X changes its page, one look at the console says which anchor broke and
 * what it fell back to.
 *
 * Each strategy has a name and a test of its own (anchors.test.ts). To follow
 * a change of X's, add a strategy at the right place in its chain, with a
 * test; keep the old ones as long as X may still serve them.
 */

export type Strategy<C, R> = { name: string; find: (context: C) => R | null | undefined };
export type Chain<C, R> = { anchor: string; strategies: Strategy<C, R>[] };
export type Match<R> = { value: R; strategy: string };

/** Which strategy each anchor was last found by (null: none), for the console and for diagnosing. */
const lastMatch = new Map<string, string | null>();

function note(anchor: string, strategy: string | null): void {
  if (lastMatch.has(anchor) && lastMatch.get(anchor) === strategy) return;
  lastMatch.set(anchor, strategy);
  try {
    console.debug(`[bbx] anchor ${anchor}: ${strategy ?? 'no strategy matched'}`);
  } catch {
    // Logging must never break the page.
  }
}

/** Which strategy each anchor was last found by. Handy from the console when something breaks. */
export function anchorReport(): Record<string, string | null> {
  return Object.fromEntries(lastMatch);
}

const found = (value: unknown): boolean => value !== null && value !== undefined && !(Array.isArray(value) && value.length === 0);

/** Runs a chain: the first strategy that finds something, and its name. */
export function resolveAnchor<C, R>(chain: Chain<C, R>, context: C): Match<R> | null {
  for (const strategy of chain.strategies) {
    let value: R | null | undefined;
    try {
      value = strategy.find(context);
    } catch {
      value = null; // A selector this browser does not know, say: the next strategy is tried.
    }
    if (found(value)) {
      note(chain.anchor, strategy.name);
      return { value: value as R, strategy: strategy.name };
    }
  }
  note(chain.anchor, null);
  return null;
}

// --- which client -------------------------------------------------------------

export type Client = 'new' | 'old';

export const clientChain: Chain<Document, Client> = {
  anchor: 'client',
  strategies: [
    // The new client writes its version on <html>.
    { name: 'new: html[data-app-version]', find: (doc) => (doc.documentElement.hasAttribute('data-app-version') ? 'new' : null) },
    // Without it, its engagement buttons still tell, when the old client's test ids are absent.
    {
      name: 'new: engagement buttons, no test ids',
      find: (doc) => (doc.querySelector('[data-engagement-action]') && !doc.querySelector('[data-testid]') ? 'new' : null),
    },
    { name: 'old: data-testid', find: (doc) => (doc.querySelector('[data-testid="primaryColumn"], [data-testid="tweet"]') ? 'old' : null) },
  ],
};

/** The client X serves on this page. A page that says nothing is taken for the old client, as before. */
export function clientOf(doc: Document): Client {
  return resolveAnchor(clientChain, doc)?.value ?? 'old';
}

const onNew = <C, R>(doc: (context: C) => Document, find: (context: C) => R | null | undefined) => (context: C) =>
  clientOf(doc(context)) === 'new' ? find(context) : null;
const onOld = <C, R>(doc: (context: C) => Document, find: (context: C) => R | null | undefined) => (context: C) =>
  clientOf(doc(context)) === 'old' ? find(context) : null;
const self = (doc: Document) => doc;

// --- the list column ------------------------------------------------------------

/** The posts of a list, without the quoted posts drawn inside them. */
function outerPosts(root: ParentNode, selector: string): Element[] {
  return [...root.querySelectorAll(selector)].filter((post) => !post.parentElement?.closest(selector));
}

/** The smallest box that holds every one of these elements. */
function commonBox(elements: Element[]): HTMLElement | null {
  let box = elements[0]?.parentElement ?? null;
  while (box && !elements.every((el) => box!.contains(el))) box = box.parentElement;
  return box;
}

export const listColumnChain: Chain<Document, HTMLElement> = {
  anchor: 'list column',
  strategies: [
    { name: 'new: <main>', find: onNew(self, (doc) => doc.querySelector<HTMLElement>('main')) },
    { name: 'new: [role=main]', find: onNew(self, (doc) => doc.querySelector<HTMLElement>('[role="main"]')) },
    {
      name: 'new: box around the posts',
      find: onNew(self, (doc) => {
        const posts = outerPosts(doc, 'article');
        return posts.length >= 2 ? commonBox(posts) : null;
      }),
    },
    { name: 'old: data-testid=primaryColumn', find: onOld(self, (doc) => doc.querySelector<HTMLElement>('[data-testid="primaryColumn"]')) },
  ],
};

// --- the right-hand column ---------------------------------------------------------

export type SidebarContext = { column: Element; doc: Document };
const docOf = (context: { doc: Document }) => context.doc;

export const sidebarChain: Chain<SidebarContext, Element> = {
  anchor: 'sidebar',
  strategies: [
    // On the new client the list is a grid cell, and the right column the cell after it.
    { name: 'new: cell after the list', find: onNew(docOf, ({ column }: SidebarContext) => column.nextElementSibling) },
    { name: 'new: <aside> beside the list', find: onNew(docOf, ({ column }: SidebarContext) => column.parentElement?.querySelector(':scope > aside')) },
    {
      name: 'new: any <aside> outside the list',
      find: onNew(docOf, ({ column, doc }: SidebarContext) => [...doc.querySelectorAll('aside')].find((aside) => !column.contains(aside) && !aside.contains(column))),
    },
    { name: 'old: data-testid=sidebarColumn', find: onOld(docOf, ({ doc }) => doc.querySelector('[data-testid="sidebarColumn"]')) },
  ],
};

// --- posts and their row of buttons -------------------------------------------------

/** Where to look, and whether the page is the new client (the caller knows, and passes it on). */
export type PostsContext = { column: ParentNode; newClient: boolean };

export const postsChain: Chain<PostsContext, Element[]> = {
  anchor: 'post container',
  strategies: [
    { name: 'new: <article>', find: ({ column, newClient }) => (newClient ? outerPosts(column, 'article') : null) },
    { name: 'new: [role=article]', find: ({ column, newClient }) => (newClient ? outerPosts(column, '[role="article"]') : null) },
    { name: 'old: article[data-testid=tweet]', find: ({ column, newClient }) => (newClient ? null : [...column.querySelectorAll('article[data-testid="tweet"]')]) },
  ],
};

export type RowContext = { article: Element; newClient: boolean };

/** The first [role=group] around one of these buttons that is part of this post itself. */
function groupAround(article: Element, buttons: Iterable<Element>): Element | null {
  for (const button of buttons) {
    const group = button.closest('[role="group"]');
    if (group && article.contains(group)) return group;
  }
  return null;
}

export const actionRowChain: Chain<RowContext, Element> = {
  anchor: 'action row',
  strategies: [
    // The group that holds the reply, like and bookmark buttons, not another group drawn first (a poll).
    { name: 'new: group of data-engagement-action', find: ({ article, newClient }) => (newClient ? groupAround(article, article.querySelectorAll('[data-engagement-action]')) : null) },
    { name: 'new: group of pressable toggles', find: ({ article, newClient }) => (newClient ? groupAround(article, article.querySelectorAll('button[aria-pressed]')) : null) },
    { name: 'old: [role=group]', find: ({ article, newClient }) => (newClient ? null : article.querySelector('[role="group"]')) },
  ],
};

// --- the id of a post ----------------------------------------------------------------

const statusId = (href: string | null | undefined): string | null => /\/status\/(\d+)/.exec(href ?? '')?.[1] ?? null;

/**
 * Its order is the one these were proven in: the link around a <time> is
 * the old client's, and the new client has no <time>, so it never stands in
 * the new client's way.
 */
export const postIdChain: Chain<Element, string> = {
  anchor: 'post id',
  strategies: [
    { name: 'old: status link around <time>', find: (article) => statusId(article.querySelector('a[href*="/status/"]:has(time)')?.getAttribute('href')) },
    { name: 'new: post box data-href', find: (article) => statusId(article.closest('[role="link"][data-href*="/status/"]')?.getAttribute('data-href')) },
    { name: 'first link to a post', find: (article) => statusId(article.querySelector('a[href*="/status/"]')?.getAttribute('href')) },
  ],
};

// --- the bookmark button and whether it is pressed ---------------------------------------

/** The new client's bookmark button: its holder is marked, and is display:contents, so the button itself is taken. */
const NEW_BOOKMARK = '[data-engagement-action="bookmark"] > button, button[data-engagement-action="bookmark"]';
const OLD_BOOKMARK = '[data-testid="bookmark"], [data-testid="removeBookmark"]';

/** A data-* attribute other than data-testid whose value says "bookmark", on the element. */
const marksBookmark = (el: Element | null): boolean =>
  !!el && [...el.attributes].some((attr) => attr.name.startsWith('data-') && attr.name !== 'data-testid' && /bookmark/i.test(attr.value));

export const bookmarkButtonChain: Chain<Element, HTMLElement> = {
  anchor: 'bookmark button',
  strategies: [
    { name: 'new: data-engagement-action=bookmark', find: (el) => el.closest<HTMLElement>(NEW_BOOKMARK) },
    {
      // X renamed its marker: still a toggle button, still marked "bookmark" in some data-* attribute.
      name: 'structural: toggle marked bookmark',
      find: (el) => {
        const button = el.closest<HTMLElement>('button[aria-pressed]');
        return button && (marksBookmark(button) || marksBookmark(button.parentElement) || marksBookmark(button.parentElement?.parentElement ?? null)) ? button : null;
      },
    },
    { name: 'old: data-testid=bookmark', find: (el) => el.closest<HTMLElement>(OLD_BOOKMARK) },
  ],
};

const flag = (value: string | null, on: string[], off: string[]): boolean | null => (value === null ? null : on.includes(value) ? true : off.includes(value) ? false : null);

/** Whether a bookmark button shows the post as bookmarked. */
export const bookmarkPressedChain: Chain<Element, boolean> = {
  anchor: 'bookmark pressed',
  strategies: [
    { name: 'new: aria-pressed', find: (button) => flag(button.getAttribute('aria-pressed'), ['true'], ['false']) },
    { name: 'old: data-testid', find: (button) => flag(button.getAttribute('data-testid'), ['removeBookmark'], ['bookmark']) },
    {
      name: 'structural: aria-checked or data-state',
      find: (button) => flag(button.getAttribute('aria-checked'), ['true'], ['false']) ?? flag(button.getAttribute('data-state'), ['on', 'checked', 'active'], ['off', 'unchecked', 'inactive']),
    },
  ],
};

// --- the signed-in account --------------------------------------------------------------

/**
 * The new client's menu is not fixed: it is a column of the page, left of the
 * one that holds <main>, with a sticky box inside. The whole column is taken,
 * from the menu up to the last box that does not also hold the list.
 */
export function newMenu(doc: Document): HTMLElement | null {
  const main = doc.querySelector('main');
  if (!main) return null;
  const nav = [...doc.querySelectorAll('nav')].find((el) => !main.contains(el) && !el.closest('aside'));
  if (!nav) return null;
  let box: Element = nav;
  while (box.parentElement && box.parentElement !== doc.body && !box.parentElement.contains(main)) box = box.parentElement;
  return box instanceof HTMLElement && box.parentElement?.contains(main) ? box : null;
}

export type Owner = { handle: string; name: string };
export type AccountContext = { doc: Document; viewer?: string | null | undefined };
const HANDLE = /^\w{1,15}$/;

/**
 * The owner as the new client's account button shows it ("Name@handle"). The
 * handle the page itself gave (`viewer`) wins; the name is trusted only when
 * the button shows that same handle.
 */
function ownerFromButton(button: Element | null | undefined, viewer: string | null | undefined): Owner | null {
  if (!button) return null;
  const text = button.textContent ?? '';
  const shown = /@(\w{1,15})\s*$/.exec(text)?.[1] ?? '';
  const handle = viewer && HANDLE.test(viewer) ? viewer : shown;
  if (!handle) return null;
  const name = shown === handle ? text.slice(0, text.lastIndexOf('@')).trim() : '';
  return { handle, name: name || handle };
}

/** The old client: the profile link, or else the account button's "Name@handle". */
function oldOwner(doc: Document): Owner | null {
  const label = doc.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]')?.textContent ?? '';
  const link = doc.querySelector('a[data-testid="AppTabBar_Profile_Link"]')?.getAttribute('href')?.slice(1) ?? '';
  // The profile link is not there on every layout; the account button names the handle too.
  const handle = HANDLE.test(link) ? link : (/@(\w{1,15})\s*$/.exec(label)?.[1] ?? '');
  if (!handle) return null;
  return { handle, name: label.split('@')[0]?.trim() || handle };
}

export const accountChain: Chain<AccountContext, Owner> = {
  anchor: 'account',
  strategies: [
    { name: 'new: English account button', find: onNew(docOf, ({ doc, viewer }: AccountContext) => ownerFromButton(doc.querySelector('button[aria-label="Account menu"]'), viewer)) },
    {
      // Its label is in the user's language, so it is also found by its place: the last button in the menu column that holds a picture.
      name: 'new: last menu button with a picture',
      find: onNew(docOf, ({ doc, viewer }: AccountContext) => {
        const buttons = [...(newMenu(doc)?.querySelectorAll('button') ?? [])].filter((button) => button.querySelector('img'));
        return ownerFromButton(buttons[buttons.length - 1], viewer);
      }),
    },
    { name: 'new: the handle the page gave', find: onNew(docOf, ({ viewer }: AccountContext) => (viewer && HANDLE.test(viewer) ? { handle: viewer, name: viewer } : null)) },
    { name: 'old: profile link and account button', find: onOld(docOf, ({ doc }) => oldOwner(doc)) },
  ],
};
