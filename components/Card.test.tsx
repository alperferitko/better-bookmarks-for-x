// @vitest-environment jsdom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '@/lib/i18n';
import type { Bookmark, Category, Media } from '@/lib/types';
import { Card } from './Card';

function bookmark(over: Partial<Bookmark> = {}): Bookmark {
  return {
    id: '1',
    url: 'https://x.com/someone/status/1',
    author: { id: 'u', name: 'Some One', handle: 'someone', avatarUrl: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg' },
    text: 'hello <b>world</b> https://example.com/page',
    createdAt: Date.UTC(2026, 10, 20),
    media: [],
    conversationId: '1',
    stats: { replies: 17, reposts: 19, likes: 375, bookmarks: 4, views: 11000 },
    thread: [],
    savedAt: 0,
    categoryIds: [],
    categorySource: null,
    tags: ['hero'],
    manualTags: [],
    pinned: false,
    order: 0,
    tagStatus: 'pending',
    removedOnX: false,
    incomplete: false,
    ...over,
  };
}

const categories: Category[] = [
  { id: 'c1', name: 'Design', order: 0, createdAt: 0, icon: '🎨' },
  { id: 'c2', name: 'Video', order: 1, createdAt: 0 },
];
const photo = (n: number): Media => ({ type: 'photo', previewUrl: `https://pbs.twimg.com/media/${n}.jpg`, width: 1600, height: 900 });
const video: Media = { type: 'video', previewUrl: 'https://pbs.twimg.com/p.jpg', videoUrl: 'https://video.twimg.com/v.mp4', width: 1280, height: 720, durationMs: 42_000 };

function mount(b: Bookmark, handlers: Partial<Parameters<typeof Card>[0]> = {}) {
  const root = document.createElement('div');
  document.body.append(root);
  act(() =>
    render(
      <Card bookmark={b} categories={categories} onPin={vi.fn()} onCategory={vi.fn()} onCreateCategory={vi.fn()} onRemove={vi.fn()} onTag={vi.fn()} onSelectCategory={vi.fn()} onOpen={vi.fn()} {...handlers} />,
      root,
    ),
  );
  return root;
}

const click = (el: Element | null | undefined) => act(() => (el as HTMLElement).click());
const button = (root: Element, label: string) => root.querySelector(`button[aria-label="${label}"]`);

afterEach(() => {
  document.body.replaceChildren();
  setLocale('en');
});

describe('Card', () => {
  it('only shows a post from someone else’s list: no filing, pinning or removing', () => {
    const onOpen = vi.fn();
    const root = mount(bookmark({ categoryIds: ['c1'] }), { readOnly: true, onOpen });
    expect(root.querySelector('.who')!.textContent).toContain('Some One');
    expect(root.querySelector('.foot button')).toBeNull();
    expect(root.querySelector('.tags')).toBeNull();
    click(root.querySelector('.who'));
    expect(onOpen).toHaveBeenCalledWith('https://x.com/someone/status/1');
  });

  it('lets a liked post that is not a bookmark be liked and reposted, without filing it', () => {
    const onLike = vi.fn();
    const root = mount(bookmark({ categoryIds: ['c1'], stats: { replies: 1, reposts: 2, likes: 3, bookmarks: 0, views: null, liked: true } }), { filing: false, onLike });
    expect(root.querySelector('.tags')).toBeNull();
    expect(root.querySelector('.actions')).toBeNull();
    click(root.querySelector('.stat.act[aria-pressed="true"]'));
    expect(onLike).toHaveBeenCalledWith('1', false);
  });

  it('shows the author and renders the text as text, never as markup', () => {
    const root = mount(bookmark());
    expect(root.querySelector('.who')!.textContent).toContain('Some One');
    expect(root.querySelector('.who')!.textContent).toContain('@someone');
    expect(root.querySelector('.text')!.textContent).toContain('hello <b>world</b>');
    expect(root.querySelector('.text b')).toBeNull();
  });

  it('makes links in the text clickable and opens them safely', () => {
    const link = mount(bookmark()).querySelector('.text a')!;
    expect(link.getAttribute('href')).toBe('https://example.com/page');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('shows the counts X shows under a post', () => {
    const stats = mount(bookmark()).querySelector('.stats')!.textContent!;
    expect(stats).toContain('375');
    expect(stats).toContain('11K');
  });

  it('does not download a video until the user plays it, and shows its length', () => {
    const root = mount(bookmark({ media: [video] }));
    const el = root.querySelector('video')!;
    expect(el.getAttribute('preload')).toBe('none');
    expect(el.getAttribute('poster')).toBe('https://pbs.twimg.com/p.jpg');
    expect(el.hasAttribute('controls')).toBe(false);
    expect(root.querySelector('.bigplay')).not.toBeNull();
    expect(root.querySelector('.duration')!.textContent).toBe('0:42');
  });

  it('lets several images be stepped through', () => {
    const root = mount(bookmark({ media: [photo(1), photo(2), photo(3)] }));
    expect(root.querySelectorAll('.slide')).toHaveLength(3);
    expect(root.querySelector('.counter')!.textContent).toBe('1 / 3');
    expect(button(root, 'Next')).not.toBeNull();
    expect(button(root, 'Previous')).toBeNull();
    expect(root.querySelector('.slide img')!.getAttribute('loading')).toBe('lazy');
  });

  it('shows no stepping controls for a single image', () => {
    const root = mount(bookmark({ media: [photo(1)] }));
    expect(root.querySelector('.counter')).toBeNull();
    expect(root.querySelector('.arrow')).toBeNull();
  });

  it('shows the translation from X first and the original on request', () => {
    setLocale('tr');
    const root = mount(bookmark({ text: 'original words', translation: { text: 'Çeviri metni', from: 'zh', to: 'tr' } }));
    expect(root.querySelector('.text')!.textContent).toBe('Çeviri metni');
    expect(root.querySelector('.note')!.textContent).toContain('Çince');
    click(root.querySelector('.note .link'));
    expect(root.querySelector('.text')!.textContent).toBe('original words');
  });

  it('folds a long text and unfolds it on request', () => {
    const root = mount(bookmark({ text: 'word '.repeat(100) }));
    expect(root.querySelector('.text')!.classList.contains('clamp')).toBe(true);
    click([...root.querySelectorAll('button.link')].find((b) => b.textContent === 'Show more'));
    expect(root.querySelector('.text')!.classList.contains('clamp')).toBe(false);
  });

  it('reports pinning and tag clicks', () => {
    const onPin = vi.fn();
    const onTag = vi.fn();
    const root = mount(bookmark(), { onPin, onTag });
    click(button(root, 'Pin to top'));
    expect(onPin).toHaveBeenCalledWith('1', true);
    click(root.querySelector('.tag'));
    expect(onTag).toHaveBeenCalledWith('hero');
  });

  it('files a bookmark under several categories through the menu', () => {
    const onCategory = vi.fn();
    const root = mount(bookmark({ categoryIds: ['c2'], categorySource: 'manual' }), { onCategory });
    expect(root.querySelector('.menu')).toBeNull();
    click(button(root, 'Category'));
    const items = [...root.querySelectorAll('.menu .item')];
    expect(items.map((i) => i.querySelector('.item-label')!.textContent)).toEqual(['Design', 'Video']);
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual(['false', 'true']);
    expect(items[0]!.querySelector('.cat-icon')!.textContent).toBe('🎨');
    click(items[0]);
    expect(onCategory).toHaveBeenCalledWith('1', 'c1', true);
    click(items[1]);
    expect(onCategory).toHaveBeenCalledWith('1', 'c2', false);
    // The menu stays open, so several categories can be ticked in one go.
    expect(root.querySelector('.menu')).not.toBeNull();
  });

  it('creates a category from the menu', () => {
    const onCreateCategory = vi.fn();
    const root = mount(bookmark(), { onCreateCategory });
    click(button(root, 'Category'));
    const input = root.querySelector('.menu input') as HTMLInputElement;
    act(() => {
      input.value = ' Video ';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => {
      root.querySelector('.menu form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(onCreateCategory).toHaveBeenCalledWith('1', 'Video');
  });

  it('lists the categories a bookmark is in beside its tags', () => {
    const onSelectCategory = vi.fn();
    const root = mount(bookmark({ categoryIds: ['c1', 'c2'], categorySource: 'manual' }), { onSelectCategory });
    const labels = [...root.querySelectorAll('.tags .label')];
    expect(labels.map((l) => l.textContent)).toEqual(['🎨Design', 'Video']);
    expect(root.querySelector('.tags .tag')!.textContent).toBe('#hero');
    click(labels[1]);
    expect(onSelectCategory).toHaveBeenCalledWith('c2');
  });

  it('offers to remove a bookmark from one category or completely', () => {
    const onRemove = vi.fn();
    const onCategory = vi.fn();
    const root = mount(bookmark({ categoryIds: ['c1'], categorySource: 'manual' }), { onRemove, onCategory });
    click(button(root, 'Remove'));
    const items = [...root.querySelectorAll('.menu .item')];
    expect(items.map((i) => i.querySelector('.item-label')!.textContent)).toEqual(['Remove from “Design”', 'Remove completelyAlso removes the bookmark on X']);
    click(items[0]);
    expect(onCategory).toHaveBeenCalledWith('1', 'c1', false);
    expect(onRemove).not.toHaveBeenCalled();
    click(button(root, 'Remove'));
    click(root.querySelector('.menu .item.danger'));
    expect(onRemove).toHaveBeenCalledWith('1');
  });

  it('opens the post when its body is clicked, but not when a button or link is', () => {
    const onOpen = vi.fn();
    const root = mount(bookmark(), { onOpen });
    click(root.querySelector('.text a'));
    click(button(root, 'Pin to top'));
    expect(onOpen).not.toHaveBeenCalled();
    click(root.querySelector('.who'));
    expect(onOpen).toHaveBeenCalledWith('https://x.com/someone/status/1');
  });

  it('marks a pinned bookmark and one that is no longer bookmarked on X', () => {
    const root = mount(bookmark({ pinned: true, removedOnX: true }));
    expect(button(root, 'Unpin')!.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelectorAll('.note')).toHaveLength(1);
  });

  it('explains a bookmark whose content has not arrived yet', () => {
    const root = mount(bookmark({ incomplete: true, text: '' }));
    expect(root.querySelector('.who')).toBeNull();
    expect(root.querySelector('.note')).not.toBeNull();
  });

  it('does not open the post when a button swaps the icon that was clicked', () => {
    const onOpen = vi.fn();
    const root = mount(bookmark(), { onOpen });
    const pin = button(root, 'Pin to top')!;
    const icon = pin.querySelector('svg')!;
    // Like the sound button: its icon is replaced while the click is still on its way to the card.
    pin.addEventListener('click', () => icon.remove());
    icon.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('shows the quoted post and opens it in place', () => {
    const onOpen = vi.fn();
    const quoted = bookmark({ id: '2', url: 'https://x.com/other/status/2', text: 'quoted text' });
    const root = mount(bookmark({ quoted }), { onOpen });
    expect(root.querySelector('.quoted')!.getAttribute('href')).toBe('https://x.com/other/status/2');
    expect(root.querySelector('.quoted')!.textContent).toContain('quoted text');
    click(root.querySelector('.quoted'));
    expect(onOpen).toHaveBeenCalledWith('https://x.com/other/status/2');
  });

  it('likes a post from the heart, and takes the like back', () => {
    const onLike = vi.fn();
    const onOpen = vi.fn();
    const plain = mount(bookmark(), { onLike, onOpen });
    expect(button(plain, 'Like: 375')!.getAttribute('aria-pressed')).toBe('false');
    click(button(plain, 'Like: 375'));
    expect(onLike).toHaveBeenCalledWith('1', true);
    expect(onOpen).not.toHaveBeenCalled();
    const liked = mount(bookmark({ stats: { replies: 0, reposts: 0, likes: 5, bookmarks: 0, views: null, liked: true } }), { onLike });
    click(button(liked, 'Undo like: 5'));
    expect(onLike).toHaveBeenLastCalledWith('1', false);
  });

  it('leaves the heart as a plain count where a like cannot be given', () => {
    const root = mount(bookmark(), { onLike: vi.fn(), readOnly: true });
    expect(root.querySelector('button.stat')).toBeNull();
    expect(button(mount(bookmark()), 'Like: 375')).toBeNull();
  });

  it('opens the reply box, reposts, takes a repost back and quotes', () => {
    const onOpen = vi.fn();
    const onRepost = vi.fn();
    const root = mount(bookmark(), { onOpen, onRepost });
    click(button(root, 'Reply: 17'));
    expect(onOpen).toHaveBeenLastCalledWith('https://x.com/intent/post?in_reply_to=1');
    click(button(root, 'Reposts: 19'));
    const items = () => [...root.querySelectorAll('.stats [role="menuitem"]')];
    expect(items().map((el) => el.textContent)).toEqual(['Repost', 'Quote']);
    click(items()[0]);
    expect(onRepost).toHaveBeenCalledWith('1', true);
    click(button(root, 'Reposts: 19'));
    click(items()[1]);
    expect(onOpen).toHaveBeenLastCalledWith('https://x.com/intent/post?url=https%3A%2F%2Fx.com%2Fsomeone%2Fstatus%2F1');

    const done = mount(bookmark({ stats: { replies: 0, reposts: 3, likes: 0, bookmarks: 0, views: null, reposted: true } }), { onRepost });
    click(button(done, 'Reposts: 3'));
    click(done.querySelector('.stats [role="menuitem"]'));
    expect(onRepost).toHaveBeenLastCalledWith('1', false);
  });
  it('copies the link of the post and says so for a moment', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const root = mount(bookmark());
    click(button(root, 'Copy link'));
    expect(writeText).toHaveBeenCalledWith('https://x.com/someone/status/1');
    await act(async () => {});
    expect(button(root, 'Link copied')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(button(root, 'Copy link')).not.toBeNull();
    vi.useRealTimers();
  });

  it('copies a working link for a post whose content has not come yet', () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const root = mount(bookmark({ incomplete: true, text: '', url: 'https://x.com/i/status/1', author: { id: '', name: '', handle: '', avatarUrl: '' } }));
    click(button(root, 'Copy link'));
    expect(writeText).toHaveBeenCalledWith('https://x.com/i/status/1');
  });
  it('falls back to the old way of copying when the clipboard is refused', async () => {
    const writeText = vi.fn(() => Promise.reject(new Error('Document is not focused')));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
    const root = mount(bookmark());
    click(button(root, 'Copy link'));
    await act(async () => {});
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(button(root, 'Link copied')).not.toBeNull();
    expect(root.querySelector('[role="status"]')!.textContent).toBe('Link copied');
  });
});
