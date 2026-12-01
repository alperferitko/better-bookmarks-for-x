// @vitest-environment jsdom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bookmark, Category } from '@/lib/types';

// The archive page reaches the archive only through the background, like the view on x.com.
const calls: { method: string; args: unknown[] }[] = [];
const archive = { bookmarks: [] as Bookmark[], categories: [] as Category[] };
vi.mock('@/lib/client', () => ({
  call: vi.fn(async (method: string, ...args: unknown[]) => {
    calls.push({ method, args });
    const { bookmarks, categories } = archive;
    switch (method) {
      case 'listCategories':
        return categories;
      case 'counts':
        return { all: bookmarks.length, inbox: bookmarks.filter((b) => b.categoryIds.length === 0).length, byCategory: { c1: 1 } };
      case 'getSettings':
        return { columns: 2, volume: 1, muted: false };
      case 'listBookmarks': {
        const filter = (args[0] ?? {}) as { categoryId?: string | null };
        if (filter.categoryId) return bookmarks.filter((b) => b.categoryIds.includes(filter.categoryId!));
        return bookmarks;
      }
      default:
        return undefined;
    }
  }),
  onChanged: () => () => {},
}));

const { Archive } = await import('./Archive');

function bookmark(id: string, over: Partial<Bookmark> = {}): Bookmark {
  return {
    id,
    url: `https://x.com/someone/status/${id}`,
    author: { id: 'u', name: 'Some One', handle: 'someone', avatarUrl: '' },
    text: `post ${id}`,
    createdAt: 0,
    media: [],
    conversationId: id,
    thread: [],
    savedAt: 0,
    categoryIds: [],
    categorySource: null,
    tags: [],
    manualTags: [],
    pinned: false,
    order: 0,
    tagStatus: 'done',
    removedOnX: false,
    incomplete: false,
    ...over,
  };
}

/** Lets the calls to the background answer and the view draw what they gave. */
const settle = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)));

async function show(props: Partial<Parameters<typeof Archive>[0]> = {}) {
  const root = document.createElement('div');
  document.body.append(root);
  const onOpen = vi.fn();
  await act(async () => {
    render(<Archive theme="dark" accounts={['42']} account="42" onAccount={() => {}} onOpen={onOpen} {...props} />, root);
  });
  await settle();
  return { root, onOpen };
}

beforeEach(() => {
  calls.length = 0;
  archive.categories = [{ id: 'c1', name: 'Design', order: 0, createdAt: 0, icon: '🎨' }];
  archive.bookmarks = [bookmark('1', { pinned: true, categoryIds: ['c1'] }), bookmark('2')];
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('Archive', () => {
  it('shows the categories, the pinned posts and the cards without anything from x.com', async () => {
    const { root } = await show();
    const text = root.textContent ?? '';
    expect(text).toContain('Design');
    expect(text).toContain('Pinned');
    expect(root.querySelectorAll('article.card')).toHaveLength(2);
    // Removing a bookmark needs X itself, so it is not offered here.
    expect(text).not.toContain('Remove completely');
  });

  it('opens a post on x.com when its card is clicked', async () => {
    const { root, onOpen } = await show();
    await act(async () => {
      root.querySelector<HTMLElement>('article.card p.text')!.click();
    });
    expect(onOpen).toHaveBeenCalledWith('https://x.com/someone/status/1');
  });

  it('shows one category', async () => {
    const { root } = await show();
    const design = [...root.querySelectorAll<HTMLButtonElement>('nav .nav')].find((b) => b.textContent?.includes('Design'))!;
    await act(async () => design.click());
    await settle();
    expect(calls.some((c) => c.method === 'listBookmarks' && (c.args[0] as { categoryId?: string }).categoryId === 'c1')).toBe(true);
    expect(root.querySelectorAll('article.card')).toHaveLength(1);
  });

  it('files a post from here, through the background', async () => {
    const { root } = await show();
    const pin = root.querySelectorAll<HTMLButtonElement>('article.card button[aria-pressed]');
    await act(async () => [...pin].find((b) => b.getAttribute('aria-pressed') === 'false')!.click());
    expect(calls).toContainEqual({ method: 'setPinned', args: ['2', true] });
  });

  it('says there is no archive yet when no X account has one', async () => {
    const { root } = await show({ accounts: [], account: null });
    expect(root.textContent).toContain('There is no archive in this browser yet');
    expect(calls).toHaveLength(0);
  });

  it('lets the user pick the account when there are several', async () => {
    const onAccount = vi.fn();
    const { root } = await show({ accounts: ['42', '43'], onAccount });
    const select = root.querySelector('select')!;
    expect(select.options).toHaveLength(2);
    select.value = '43';
    await act(async () => {
      select.dispatchEvent(new Event('change'));
    });
    expect(onAccount).toHaveBeenCalledWith('43');
  });
});
