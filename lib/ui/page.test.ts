// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { afterHydration, askForViewer, bookmarkButtonToAdd, isNewClient, keepConnected, viewParent, leftMenu, listColumn, ownerOf, pageSettled, pageTheme, postsIn, sidebarOf, viewerFrom } from './page';
import { bookmarksTabSelected, tweetIdOf } from './model';

/** X's new client: an anonymised copy of a real /i/history page (see scripts/make-dom-fixture.mjs). */
const NEW_PAGE = readFileSync(resolve(import.meta.dirname, 'fixtures/new-client.html'), 'utf8');
/** Puts a page into the test's window, where computed styles work. */
const load = (parsed: Document): Document => {
  document.replaceChild(document.importNode(parsed.documentElement, true), document.documentElement);
  return document;
};
const newPage = () => load(new DOMParser().parseFromString(NEW_PAGE, 'text/html'));

/** The parts of X's old client this extension relies on. */
const oldPage = () =>
  load(new DOMParser().parseFromString(
    `<html><body>
      <header role="banner"><div><div style="position: fixed"><nav></nav><a data-testid="AppTabBar_Profile_Link" href="/olduser">Profile</a>
        <button data-testid="SideNav_AccountSwitcher_Button">Old Name@olduser</button></div></div></header>
      <main><div data-testid="primaryColumn">
        <div role="tablist"><a role="tab" aria-selected="true">Bookmarks</a><a role="tab" aria-selected="false">Likes</a></div>
        <article data-testid="tweet"><a href="/a/status/7"><time></time></a><div role="group"><button data-testid="bookmark"><svg></svg></button></div></article>
      </div><div data-testid="sidebarColumn"></div></main>
    </body></html>`,
    'text/html',
  ));

describe('isNewClient', () => {
  it('knows the new client by the version on <html>', () => {
    expect(isNewClient(newPage())).toBe(true);
    expect(isNewClient(oldPage())).toBe(false);
  });
});

describe('listColumn and sidebarOf', () => {
  it('finds X’s list in <main> on the new client, and its right column in the cell beside it', () => {
    const doc = newPage();
    const column = listColumn(doc)!;
    expect(column.tagName).toBe('MAIN');
    expect(sidebarOf(column, doc)?.tagName).toBe('ASIDE');
    expect(bookmarksTabSelected(column)).toBe(true);
  });
  it('finds the old client’s columns by their test ids', () => {
    const doc = oldPage();
    const column = listColumn(doc)!;
    expect(column.getAttribute('data-testid')).toBe('primaryColumn');
    expect(sidebarOf(column, doc)?.getAttribute('data-testid')).toBe('sidebarColumn');
  });
  it('sees the Likes tab of the new client as not the bookmarks', () => {
    const doc = newPage();
    const [bookmarks, likes] = doc.querySelectorAll('main [role="tab"]');
    bookmarks!.setAttribute('aria-selected', 'false');
    likes!.setAttribute('aria-selected', 'true');
    expect(bookmarksTabSelected(listColumn(doc)!)).toBe(false);
  });
});

describe('pageSettled', () => {
  it('waits until X’s menu marks History as the page shown, while <main> may still hold the page the user left', () => {
    const doc = newPage();
    expect(pageSettled(doc)).toBe(true);
    doc.querySelector('a[href="/i/history"]')!.removeAttribute('aria-current');
    doc.querySelector('a[href="/home"][aria-label="Home"]')!.setAttribute('aria-current', 'page');
    expect(pageSettled(doc)).toBe(false);
  });
  it('does not hold the page back when X’s menu has no History link at all', () => {
    const doc = newPage();
    doc.querySelector('a[href="/i/history"]')!.remove();
    expect(pageSettled(doc)).toBe(true);
  });
  it('is always settled on the old client', () => {
    expect(pageSettled(oldPage())).toBe(true);
  });
});

describe('leftMenu', () => {
  it('takes the whole left column of the new client, the box that holds the menu but not the list', () => {
    const doc = newPage();
    const menu = leftMenu(doc)!;
    expect(menu.querySelector('nav')).not.toBeNull();
    expect(menu.contains(doc.querySelector('main'))).toBe(false);
    expect(menu.parentElement!.contains(doc.querySelector('main'))).toBe(true);
  });
  it('takes the old client’s fixed box under the banner', () => {
    const doc = oldPage();
    expect(leftMenu(doc)?.getAttribute('style')).toBe('position: fixed');
  });
  it('gives null without a page to look in', () => {
    expect(leftMenu(load(new DOMParser().parseFromString('<p></p>', 'text/html')))).toBeNull();
  });
});

describe('ownerOf', () => {
  it('reads name and handle from the new client’s account button', () => {
    expect(ownerOf(newPage())).toEqual({ handle: 'user_1', name: 'User Name' });
  });
  it('finds the account button by its place when its label is in another language', () => {
    const doc = newPage();
    doc.querySelector('button[aria-label="Account menu"]')!.setAttribute('aria-label', 'Hesap menüsü');
    expect(ownerOf(doc)).toEqual({ handle: 'user_1', name: 'User Name' });
  });
  it('prefers the handle the page itself gave, and then only trusts a name shown for that handle', () => {
    expect(ownerOf(newPage(), 'user_1')).toEqual({ handle: 'user_1', name: 'User Name' });
    expect(ownerOf(newPage(), 'other')).toEqual({ handle: 'other', name: 'other' });
  });
  it('reads the old client’s profile link and account button', () => {
    expect(ownerOf(oldPage())).toEqual({ handle: 'olduser', name: 'Old Name' });
  });
  it('gives null when nobody is shown', () => {
    expect(ownerOf(load(new DOMParser().parseFromString('<p></p>', 'text/html')))).toBeNull();
  });
});

describe('viewerFrom', () => {
  it('reads the message exactly as the page side sends it', () => {
    // The shape lib/x/interceptor.ts posts: { source, kind: 'viewer', id, handle }.
    expect(viewerFrom({ source: 'bbx-interceptor', kind: 'viewer', id: '123', handle: 'user_1' })).toBe('user_1');
    expect(viewerFrom({ source: 'bbx-interceptor', kind: 'viewer', id: '123', handle: null })).toBeNull();
    expect(viewerFrom({ source: 'bbx-interceptor', kind: 'viewer', id: null, handle: null })).toBeNull();
  });
  it('takes the signed-in handle from the page side’s message', () => {
    expect(viewerFrom({ source: 'bbx-interceptor', kind: 'viewer', screenName: 'user_1' })).toBe('user_1');
    expect(viewerFrom({ source: 'bbx-interceptor', kind: 'viewer', viewerScreenName: 'user_1' })).toBe('user_1');
  });
  it('ignores anything else', () => {
    expect(viewerFrom({ source: 'bbx-interceptor', kind: 'route', path: '/x' })).toBeNull();
    expect(viewerFrom({ source: 'other', kind: 'viewer', screenName: 'user_1' })).toBeNull();
    expect(viewerFrom({ source: 'bbx-interceptor', kind: 'viewer', screenName: 'not a handle!' })).toBeNull();
    expect(viewerFrom(null)).toBeNull();
  });
});

describe('askForViewer', () => {
  it('asks the page side, in this window only, to say who is signed in', () => {
    const post = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
    askForViewer(window);
    expect(post).toHaveBeenCalledWith({ source: 'bbx-command', kind: 'viewer' }, window.location.origin);
    post.mockRestore();
  });
});

describe('bookmarkButtonToAdd', () => {
  it('is the new client’s bookmark button when pressing it adds a bookmark', () => {
    const doc = newPage();
    const [, second] = doc.querySelectorAll('article');
    const button = second!.querySelector('[data-engagement-action="bookmark"] > button')!;
    expect(bookmarkButtonToAdd(button.querySelector('svg'))).toBe(button);
  });
  it('is nothing when the press takes a bookmark away', () => {
    const doc = newPage();
    const first = doc.querySelector('article')!.querySelector('[data-engagement-action="bookmark"] > button')!;
    expect(first.getAttribute('aria-pressed')).toBe('true');
    expect(bookmarkButtonToAdd(first)).toBeNull();
  });
  it('is the old client’s bookmark button', () => {
    const doc = oldPage();
    expect(bookmarkButtonToAdd(doc.querySelector('[data-testid="bookmark"] svg'))).toBe(doc.querySelector('[data-testid="bookmark"]'));
  });
  it('is nothing for other presses', () => {
    const doc = newPage();
    expect(bookmarkButtonToAdd(doc.querySelector('[data-engagement-action="like"] button'))).toBeNull();
    expect(bookmarkButtonToAdd(null)).toBeNull();
    expect(bookmarkButtonToAdd(doc as unknown as EventTarget)).toBeNull();
  });
});

describe('postsIn', () => {
  it('lists each post of the new client with its row of buttons', () => {
    const doc = newPage();
    const posts = postsIn(listColumn(doc)!, true);
    expect(posts.map((p) => tweetIdOf(p.article))).toEqual(['9000000000000000002', '9000000000000000003']);
    for (const { group } of posts) {
      expect(group.getAttribute('role')).toBe('group');
      expect(group.querySelector('[data-engagement-action="bookmark"]')).not.toBeNull();
    }
  });
  it('leaves out a quoted post drawn as an article inside another', () => {
    const doc = newPage();
    const body = doc.querySelector('article [lang]')!;
    body.insertAdjacentHTML('afterend', '<article><a href="/q/status/5">quoted</a><div role="group"></div></article>');
    expect(postsIn(listColumn(doc)!, true)).toHaveLength(2);
  });
  it('picks the row that holds X’s buttons, not another group drawn first', () => {
    const doc = newPage();
    doc.querySelector('article [lang]')!.insertAdjacentHTML('afterend', '<div role="group" id="poll"></div>');
    const [first] = postsIn(listColumn(doc)!, true);
    expect(first!.group.id).not.toBe('poll');
  });
  it('lists the old client’s posts by their test id', () => {
    const doc = oldPage();
    const posts = postsIn(listColumn(doc)!, false);
    expect(posts).toHaveLength(1);
    expect(tweetIdOf(posts[0]!.article)).toBe('7');
  });
});

describe('pageTheme', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('reads the old client’s body colour', () => {
    const doc = oldPage();
    doc.body.style.backgroundColor = 'rgb(21, 32, 43)';
    expect(pageTheme(doc)).toBe('dim');
  });
  it('looks further up and around the list when the new client leaves the body unpainted', () => {
    const doc = newPage();
    (doc.querySelector('main')!.parentElement!.parentElement as HTMLElement).style.backgroundColor = 'rgb(255, 255, 255)';
    expect(pageTheme(doc)).toBe('light');
  });
  it('reads the new client’s oklch() and oklab() colours', () => {
    const doc = newPage();
    const real = window.getComputedStyle.bind(window);
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => {
      const style = real(el);
      const colours: Record<string, string> = { backgroundColor: el === doc.documentElement ? 'oklch(1 0 0)' : 'oklab(0.2 0 0 / 0)', color: 'oklch(0.19 0.013 248.5)' };
      return new Proxy(style, { get: (target, key) => (typeof key === 'string' && key in colours ? colours[key] : Reflect.get(target, key)) });
    });
    expect(pageTheme(doc)).toBe('light');
    expect(computed).toHaveBeenCalled();
  });
  it('has the browser turn any other colour (lab(), color-mix() …) into sRGB by painting it', () => {
    const doc = newPage();
    const real = window.getComputedStyle.bind(window);
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => {
      const style = real(el);
      const background = el === doc.body ? 'lab(100 0 0)' : 'rgba(0, 0, 0, 0)';
      return new Proxy(style, { get: (target, key) => (key === 'backgroundColor' ? background : Reflect.get(target, key)) });
    });
    // jsdom paints nothing; a canvas that paints the colour it is given as white stands in for the browser's.
    const painted: string[] = [];
    const context = {
      fillStyle: '',
      clearRect: () => {},
      fillRect() {
        painted.push(this.fillStyle);
      },
      getImageData: () => ({ data: Uint8ClampedArray.from([255, 255, 255, 255]) }),
    };
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    expect(pageTheme(doc)).toBe('light');
    expect(painted).toContain('lab(100 0 0)');
    expect(canvas).toHaveBeenCalled();
  });
  it('takes a colour painted on <html>', () => {
    const doc = newPage();
    doc.documentElement.style.backgroundColor = 'rgb(21, 32, 43)';
    expect(pageTheme(doc)).toBe('dim');
  });
});

describe('viewParent', () => {
  it('puts the view inside the old client’s <main>, under X’s dialogs', () => {
    const doc = oldPage();
    expect(viewParent(listColumn(doc)!, doc)).toBe(doc.querySelector('main'));
  });
  it('puts the view straight under <body> on the new client, where React’s hydration leaves foreign nodes alone', () => {
    const doc = newPage();
    expect(viewParent(listColumn(doc)!, doc)).toBe(doc.body);
  });
});

describe('afterHydration', () => {
  /** A window whose page is still loading, with its 'load' and frames under the test's control. */
  const loadingWindow = () => {
    const listeners: (() => void)[] = [];
    const frames: (() => void)[] = [];
    const win = {
      document: { readyState: 'loading' },
      addEventListener: (type: string, listener: () => void) => type === 'load' && listeners.push(listener),
      requestAnimationFrame: (callback: () => void) => frames.push(callback),
    };
    return { win: win as unknown as Window, load: () => listeners.forEach((l) => l()), frame: () => frames.splice(0).forEach((f) => f()) };
  };
  it('waits for the page’s load and one frame after it', async () => {
    const { win, load, frame } = loadingWindow();
    let done = false;
    void afterHydration(win).then(() => (done = true));
    await Promise.resolve();
    frame();
    await Promise.resolve();
    expect(done).toBe(false);
    load();
    await Promise.resolve();
    expect(done).toBe(false);
    frame();
    await Promise.resolve();
    expect(done).toBe(true);
  });
  it('only waits a frame when the page has already loaded', async () => {
    const { win, frame } = loadingWindow();
    (win.document as { readyState: string }).readyState = 'complete';
    let done = false;
    void afterHydration(win).then(() => (done = true));
    frame();
    await Promise.resolve();
    expect(done).toBe(true);
  });
});

describe('keepConnected', () => {
  it('reports an element taken out of the page, and stays quiet while it is in', async () => {
    const doc = newPage();
    const el = doc.createElement('div');
    doc.body.append(el);
    const lost = vi.fn();
    const stop = keepConnected(() => el, lost, doc);
    doc.body.append(doc.createElement('span'));
    await Promise.resolve();
    expect(lost).not.toHaveBeenCalled();
    el.remove();
    await vi.waitFor(() => expect(lost).toHaveBeenCalledTimes(1));
    stop();
    doc.body.append(el);
    el.remove();
    await Promise.resolve();
    expect(lost).toHaveBeenCalledTimes(1);
  });
  it('reports nothing when there is no element', async () => {
    const doc = newPage();
    const lost = vi.fn();
    const stop = keepConnected(() => null, lost, doc);
    doc.querySelector('main')!.remove();
    await Promise.resolve();
    expect(lost).not.toHaveBeenCalled();
    stop();
  });
});
