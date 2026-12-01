// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  accountChain,
  actionRowChain,
  anchorReport,
  bookmarkButtonChain,
  bookmarkPressedChain,
  clientChain,
  listColumnChain,
  postIdChain,
  postsChain,
  resolveAnchor,
  sidebarChain,
  type Chain,
} from './anchors';

/**
 * One test per strategy: a page where that strategy, and none before it in
 * its chain, finds the anchor. A strategy added without a case here fails
 * the coverage test at the end.
 */

/** A page of the new client (it writes its version on <html>) or the old one (its test ids). */
function page(body: string, client: 'new' | 'old' | 'none' = 'new'): Document {
  const doc = document.implementation.createHTMLDocument('x');
  if (client === 'new') doc.documentElement.setAttribute('data-app-version', '1');
  doc.body.innerHTML = client === 'old' ? `<div data-testid="tweet" hidden></div>${body}` : body;
  return doc;
}
const byId = (doc: Document, id: string) => doc.getElementById(id)!;

type Case = { context: () => unknown; expected: (context: any) => unknown };

const CASES: Record<string, Record<string, Case>> = {
  client: {
    'new: html[data-app-version]': { context: () => page(''), expected: () => 'new' },
    'new: engagement buttons, no test ids': { context: () => page('<div data-engagement-action="like"></div>', 'none'), expected: () => 'new' },
    'old: data-testid': { context: () => page('<div data-testid="primaryColumn"></div>', 'none'), expected: () => 'old' },
  },
  'list column': {
    'new: <main>': { context: () => page('<main id="m"></main>'), expected: (doc) => byId(doc, 'm') },
    'new: [role=main]': { context: () => page('<div role="main" id="m"></div>'), expected: (doc) => byId(doc, 'm') },
    'new: box around the posts': { context: () => page('<div id="m"><div><article></article></div><article></article></div>'), expected: (doc) => byId(doc, 'm') },
    // The old client has a <main> too, around both columns: it must not be taken for the list.
    'old: data-testid=primaryColumn': { context: () => page('<main><div data-testid="primaryColumn" id="m"></div></main>', 'old'), expected: (doc) => byId(doc, 'm') },
  },
  sidebar: {
    'new: cell after the list': {
      context: () => ({ doc: page('<div><main id="m"></main><div id="s"></div></div>') }),
      expected: ({ doc }) => byId(doc, 's'),
    },
    'new: <aside> beside the list': {
      context: () => ({ doc: page('<div><aside id="s"></aside><main id="m"></main></div>') }),
      expected: ({ doc }) => byId(doc, 's'),
    },
    'new: any <aside> outside the list': {
      context: () => ({ doc: page('<div><main id="m"></main></div><aside id="s"></aside>') }),
      expected: ({ doc }) => byId(doc, 's'),
    },
    'old: data-testid=sidebarColumn': {
      context: () => ({ doc: page('<main><div data-testid="primaryColumn" id="m"></div><div data-testid="sidebarColumn" id="s"></div></main>', 'old') }),
      expected: ({ doc }) => byId(doc, 's'),
    },
  },
  'post container': {
    'new: <article>': { context: () => ({ column: page('<article id="a"><article></article></article>'), newClient: true }), expected: ({ column }) => [byId(column, 'a')] },
    'new: [role=article]': { context: () => ({ column: page('<div role="article" id="a"></div>'), newClient: true }), expected: ({ column }) => [byId(column, 'a')] },
    'old: article[data-testid=tweet]': {
      context: () => ({ column: page('<article></article><article data-testid="tweet" id="a"></article>', 'none'), newClient: false }),
      expected: ({ column }) => [byId(column, 'a')],
    },
  },
  'action row': {
    'new: group of data-engagement-action': {
      context: () => ({ article: page('<article id="a"><div role="group" id="poll"></div><div role="group" id="g"><div data-engagement-action="like"></div></div></article>').getElementById('a'), newClient: true }),
      expected: ({ article }) => article.querySelector('#g'),
    },
    'new: group of pressable toggles': {
      context: () => ({ article: page('<article id="a"><div role="group" id="g"><button aria-pressed="false"></button></div></article>').getElementById('a'), newClient: true }),
      expected: ({ article }) => article.querySelector('#g'),
    },
    'old: [role=group]': {
      context: () => ({ article: page('<article id="a"><div role="group" id="g"></div></article>', 'old').getElementById('a'), newClient: false }),
      expected: ({ article }) => article.querySelector('#g'),
    },
  },
  'post id': {
    'old: status link around <time>': { context: () => page('<article id="a"><a href="/a/status/1">q</a><a href="/b/status/2"><time></time></a></article>').getElementById('a'), expected: () => '2' },
    'new: post box data-href': {
      context: () => page('<div role="link" data-href="/b/status/22"><article id="a"><a href="/a/status/11">q</a></article></div>').getElementById('a'),
      expected: () => '22',
    },
    'first link to a post': { context: () => page('<article id="a"><a href="/b/status/3">Nov 25</a></article>').getElementById('a'), expected: () => '3' },
  },
  'bookmark button': {
    'new: data-engagement-action=bookmark': {
      context: () => page('<div data-engagement-action="bookmark"><button id="b" aria-pressed="false"><svg></svg></button></div>').querySelector('svg'),
      expected: (svg) => svg.ownerDocument.getElementById('b'),
    },
    'structural: toggle marked bookmark': {
      context: () => page('<div data-action="bookmark-toggle"><button id="b" aria-pressed="false"><svg></svg></button></div>').querySelector('svg'),
      expected: (svg) => svg.ownerDocument.getElementById('b'),
    },
    'old: data-testid=bookmark': {
      context: () => page('<button data-testid="bookmark" id="b"><svg></svg></button>', 'old').querySelector('svg'),
      expected: (svg) => svg.ownerDocument.getElementById('b'),
    },
  },
  'bookmark pressed': {
    'new: aria-pressed': { context: () => page('<button aria-pressed="true"></button>').querySelector('button'), expected: () => true },
    'old: data-testid': { context: () => page('<button data-testid="removeBookmark"></button>', 'old').querySelector('[data-testid="removeBookmark"]'), expected: () => true },
    'structural: aria-checked or data-state': { context: () => page('<button data-state="off"></button>').querySelector('button'), expected: () => false },
  },
  account: {
    'new: English account button': {
      context: () => ({ doc: page('<button aria-label="Account menu"><img>User Name@user_1</button>') }),
      expected: () => ({ handle: 'user_1', name: 'User Name' }),
    },
    'new: last menu button with a picture': {
      context: () => ({ doc: page('<div><div><nav></nav><button>Post</button><button aria-label="Hesap menüsü"><img>User Name@user_1</button></div><main></main></div>') }),
      expected: () => ({ handle: 'user_1', name: 'User Name' }),
    },
    'new: the handle the page gave': { context: () => ({ doc: page('<main></main>'), viewer: 'someone' }), expected: () => ({ handle: 'someone', name: 'someone' }) },
    'old: profile link and account button': {
      context: () => ({ doc: page('<a data-testid="AppTabBar_Profile_Link" href="/olduser"></a><button data-testid="SideNav_AccountSwitcher_Button">Old Name@olduser</button>', 'old') }),
      expected: () => ({ handle: 'olduser', name: 'Old Name' }),
    },
  },
};

const CHAINS: Chain<any, unknown>[] = [clientChain, listColumnChain, sidebarChain, postsChain, actionRowChain, postIdChain, bookmarkButtonChain, bookmarkPressedChain, accountChain];

/** Sidebar contexts name the list by id; the column is taken from the page. */
function withColumn(context: any): any {
  return context && typeof context === 'object' && 'doc' in context && !('viewer' in context) && !('column' in context) ? { ...context, column: context.doc.getElementById('m') } : context;
}

afterEach(() => vi.restoreAllMocks());

for (const chain of CHAINS) {
  describe(`anchor: ${chain.anchor}`, () => {
    for (const strategy of chain.strategies) {
      it(`is found by "${strategy.name}"`, () => {
        vi.spyOn(console, 'debug').mockImplementation(() => {});
        const testCase = CASES[chain.anchor]?.[strategy.name];
        expect(testCase, 'every strategy needs a case').toBeDefined();
        const context = withColumn(testCase!.context());
        const match = resolveAnchor(chain, context);
        expect(match?.strategy).toBe(strategy.name);
        expect(match?.value).toEqual(testCase!.expected(context));
      });
    }
  });
}

describe('anchor chains', () => {
  it('have a case for every strategy and no case for a strategy that is gone', () => {
    for (const chain of CHAINS) expect(Object.keys(CASES[chain.anchor] ?? {}).sort()).toEqual(chain.strategies.map((s) => s.name).sort());
  });

  it('say on the console which strategy matched, once, and again when it changes', () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
    const chain: Chain<number, number> = {
      anchor: 'test anchor',
      strategies: [
        { name: 'first', find: (n) => (n === 1 ? 1 : null) },
        { name: 'second', find: (n) => (n === 2 ? 2 : null) },
      ],
    };
    resolveAnchor(chain, 1);
    resolveAnchor(chain, 1);
    resolveAnchor(chain, 2);
    resolveAnchor(chain, 3);
    expect(debug.mock.calls.map((call) => call[0])).toEqual([
      '[bbx] anchor test anchor: first',
      '[bbx] anchor test anchor: second',
      '[bbx] anchor test anchor: no strategy matched',
    ]);
    expect(anchorReport()['test anchor']).toBeNull();
  });

  it('skips a strategy that throws', () => {
    vi.spyOn(console, 'debug').mockImplementation(() => {});
    const chain: Chain<null, string> = {
      anchor: 'throwing',
      strategies: [
        { name: 'broken', find: () => document.querySelector(':not-a-selector(')?.id },
        { name: 'works', find: () => 'ok' },
      ],
    };
    expect(resolveAnchor(chain, null)).toEqual({ value: 'ok', strategy: 'works' });
  });

  it('takes "false" from a pressed-state strategy as an answer, not as nothing found', () => {
    vi.spyOn(console, 'debug').mockImplementation(() => {});
    expect(resolveAnchor(bookmarkPressedChain, page('<button aria-pressed="false"></button>').querySelector('button')!)).toEqual({ value: false, strategy: 'new: aria-pressed' });
  });
});
