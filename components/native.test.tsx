// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bookmark } from '@/lib/types';
import type { NativeState } from './App';
import { createNativeButtons } from './native';

const NEW_PAGE = readFileSync(resolve(import.meta.dirname, '../lib/ui/fixtures/new-client.html'), 'utf8');
const NEW_IDS = ['9000000000000000002', '9000000000000000003'];

const OLD_PAGE = `<html><body><main><div data-testid="primaryColumn">
  <article data-testid="tweet"><a href="/a/status/7"><time></time></a><div role="group"><button data-testid="bookmark"></button></div></article>
</div></main></body></html>`;

const load = (html: string) => {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.replaceChild(document.importNode(parsed.documentElement, true), document.documentElement);
};

function bookmark(id: string): Bookmark {
  return {
    id,
    url: `https://x.com/someone/status/${id}`,
    author: { id: 'u', name: 'Some One', handle: 'someone', avatarUrl: '' },
    text: '',
    createdAt: 0,
    media: [],
    conversationId: id,
    stats: { replies: 0, reposts: 0, likes: 0, bookmarks: 0, views: 0 },
    thread: [],
    savedAt: 0,
    categoryIds: [],
    categorySource: null,
    tags: [],
    manualTags: [],
    pinned: false,
    order: 0,
    tagStatus: 'pending',
    removedOnX: false,
    incomplete: false,
  };
}

const state = (ids: string[]): NativeState => ({
  bookmarks: new Map(ids.map((id) => [id, bookmark(id)])),
  categories: [],
  theme: 'dark',
  handlers: { onPin: vi.fn(), onCategory: vi.fn(), onCreateCategory: vi.fn(), onRemove: vi.fn() },
});

/** Lets the observer's callback and the frame it asks for run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => setTimeout(() => run(0), 0));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createNativeButtons', () => {
  it('adds the buttons to the row under each post on the new client', async () => {
    load(NEW_PAGE);
    const native = createNativeButtons('');
    native.update(state(NEW_IDS));
    await settle();
    const hosts = [...document.querySelectorAll('.bbx-actions')];
    expect(hosts).toHaveLength(2);
    for (const host of hosts) {
      expect(host.parentElement?.getAttribute('role')).toBe('group');
      expect(host.parentElement?.querySelector('[data-engagement-action="bookmark"]')).not.toBeNull();
      expect(host.shadowRoot?.querySelector('.actions')).not.toBeNull();
    }
    native.stop();
    expect(document.querySelectorAll('.bbx-actions')).toHaveLength(0);
  });

  it('leaves X’s server-drawn list alone until the page has hydrated', async () => {
    load(NEW_PAGE);
    // A page still loading: React may not have taken over X's server-drawn list yet.
    Object.defineProperty(document, 'readyState', { value: 'loading', configurable: true });
    try {
      const native = createNativeButtons('');
      native.update(state(NEW_IDS));
      await settle();
      await settle();
      expect(document.querySelectorAll('.bbx-actions')).toHaveLength(0);
      window.dispatchEvent(new Event('load'));
      await settle();
      await settle();
      expect(document.querySelectorAll('.bbx-actions')).toHaveLength(2);
      native.stop();
    } finally {
      delete (document as unknown as { readyState?: string }).readyState;
    }
  });

  it('adds nothing once stopped, even when a look at the list was already asked for', async () => {
    load(NEW_PAGE);
    const native = createNativeButtons('');
    native.update(state(NEW_IDS));
    await settle();
    // X changes the list, which asks for a look at it in the next frame; the view goes away first.
    document.querySelector('ul')!.append(document.createElement('li'));
    await Promise.resolve();
    native.stop();
    await settle();
    await settle();
    expect(document.querySelectorAll('.bbx-actions')).toHaveLength(0);
  });

  it('still adds them on the old client', async () => {
    load(OLD_PAGE);
    const native = createNativeButtons('');
    native.update(state(['7']));
    await settle();
    expect(document.querySelectorAll('[role="group"] > .bbx-actions')).toHaveLength(1);
    native.stop();
  });

  it('keeps a press on them from reaching the post’s link-like box, which would open the post', async () => {
    load(NEW_PAGE);
    const native = createNativeButtons('');
    native.update(state(NEW_IDS));
    await settle();
    const opened = vi.fn();
    document.querySelector('[role="link"]')!.addEventListener('click', opened);
    document.querySelector('[role="link"]')!.addEventListener('keydown', opened);
    const host = document.querySelector<HTMLElement>('.bbx-actions')!;
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    expect(opened).not.toHaveBeenCalled();
    native.stop();
  });

  it('follows X when it draws a new <main> for the page', async () => {
    load(NEW_PAGE);
    const native = createNativeButtons('');
    native.update(state(NEW_IDS));
    await settle();
    const old = document.querySelector('main')!;
    const fresh = old.cloneNode(true) as HTMLElement;
    for (const host of fresh.querySelectorAll('.bbx-actions')) host.remove();
    old.replaceWith(fresh);
    await settle();
    await settle();
    expect(fresh.querySelectorAll('.bbx-actions')).toHaveLength(2);
    // A post X draws later in the new <main> gets the buttons without any further update.
    const row = fresh.querySelector('li')!.cloneNode(true) as HTMLElement;
    for (const host of row.querySelectorAll('.bbx-actions')) host.remove();
    fresh.querySelector('ul')!.append(row);
    await settle();
    await settle();
    expect(row.querySelectorAll('.bbx-actions')).toHaveLength(1);
    native.stop();
  });
});
