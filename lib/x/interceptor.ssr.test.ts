// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import ssr from './fixtures/new/ssr-scripts.json';
import { installInterceptor, type InterceptorMessage } from './interceptor';
import { parseTweets } from './parse';

afterEach(() => {
  document.body.replaceChildren();
});

/** The page, with fetch and XHR faked but the real document, so inline scripts can be added. */
function page() {
  class FakeXHR {
    open() {}
    send() {}
    addEventListener() {}
  }
  const win = {
    fetch: vi.fn(async () => new Response('')),
    XMLHttpRequest: FakeXHR,
    history: { pushState: vi.fn(), replaceState: vi.fn() },
    location: { pathname: '/i/history' },
    addEventListener: window.addEventListener.bind(window),
    document,
    MutationObserver: window.MutationObserver,
  };
  const posted: InterceptorMessage[] = [];
  installInterceptor(win as never, (m) => posted.push(m));
  return posted;
}

/** One streamed script as the HTML parser adds it; X's script removes itself as soon as it has run. */
function stream(text: string) {
  const script = document.createElement('script');
  script.type = 'text/plain'; // so jsdom does not run it
  script.textContent = text;
  document.body.append(script);
  script.remove();
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('the server-rendered first page', () => {
  it('reports the bookmarks streamed into the page as a capture, like a fetched page', async () => {
    const posted = page();
    for (const script of ssr.scripts) stream(script);
    await flush();

    const captures = posted.filter((m) => m.kind === 'capture');
    expect(captures).toHaveLength(1);
    const capture = captures[0] as Extract<InterceptorMessage, { kind: 'capture' }>;
    expect(capture).toMatchObject({ operation: 'Bookmarks', status: 200, requestBody: null, ssr: true });
    expect(capture.url).toMatch(/^https:\/\/api\.x\.com\/graphql\/1hf8xYyz1N1gEY-HCU0z1w\/BookmarkTimeline\?variables=/);
    expect(parseTweets(JSON.parse(capture.responseText))).toHaveLength(20);
  });

  it('reports the signed-in account from the streamed viewer query', async () => {
    const posted = page();
    stream(ssr.scripts[0]!);
    await flush();
    expect(posted).toEqual([{ source: 'bbx-interceptor', kind: 'viewer', id: '9000000000000000999', handle: 'viewer_1' }]);
  });

  it('stops watching once the page is parsed', async () => {
    const posted = page();
    document.dispatchEvent(new Event('DOMContentLoaded', { bubbles: true }));
    stream(ssr.scripts[2]!);
    await flush();
    expect(posted.filter((m) => m.kind === 'capture')).toEqual([]);
  });
});
