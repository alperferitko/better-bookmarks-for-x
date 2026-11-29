import { useEffect, useRef, useState } from 'preact/hooks';
import type { BbxApi } from '@/lib/api';
import { call } from '@/lib/client';
import { t } from '@/lib/i18n';
import type { Theme } from '@/lib/ui/model';
import { unbookmarkOnX } from '@/lib/x/command';
import { BookmarkIcon, CheckIcon, FolderIcon } from './icons';

/** Scroll events closer together than this belong to one scroll. */
const SETTLE_MS = 250;
/** How far the page may move before the window goes away, in pixels. */
const SCROLL_SLACK = 48;

type QuickCategory = Awaited<ReturnType<BbxApi['quickState']>>['categories'][number];

type Props = {
  tweetId: string;
  theme: Theme;
  categories: QuickCategory[];
  /** The categories the post is already in. */
  initial: string[];
  onClose: () => void;
};

function Thumb({ category }: { category: QuickCategory }) {
  const picture = category.icon?.startsWith('data:image/') ? category.icon : !category.icon ? category.thumb : undefined;
  if (picture) return <img class="quick-thumb" src={picture} alt="" />;
  return (
    <span class="quick-thumb" aria-hidden="true">
      {category.icon ?? <FolderIcon />}
    </span>
  );
}

/**
 * The small window shown at the side after a post is bookmarked on X. The post
 * is already saved; a click on a category files it there as well, and a click
 * on the first row takes the bookmark back. It stays until the user moves on.
 */
export function Quick({ tweetId, theme, categories: given, initial, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [categories, setCategories] = useState(given);
  const [chosen, setChosen] = useState(initial);
  const [adding, setAdding] = useState<string | null>(null);

  // Goes away on a press elsewhere, when the page is scrolled on, or on Escape.
  // It never times out.
  useEffect(() => {
    const host = (ref.current?.getRootNode() as ShadowRoot | undefined)?.host;
    const outside = (event: Event) => {
      if (!host || !event.composedPath().includes(host)) onClose();
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    // A scroll that was still going on when the post was bookmarked (smooth
    // scrolling, a touchpad's momentum) only moves the starting point, and the
    // small moves X makes to the page by itself are let through.
    let from = window.scrollY;
    let last = Date.now();
    let settling = true;
    const onScroll = (event: Event) => {
      const target = event.target;
      if (target !== document && target !== document.documentElement && target !== window) return;
      const now = Date.now();
      settling &&= now - last < SETTLE_MS;
      last = now;
      if (settling) from = window.scrollY;
      else if (Math.abs(window.scrollY - from) > SCROLL_SLACK) onClose();
    };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);

  // The wheel moves the list from anywhere on the window, and never the page behind it.
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const list = box.querySelector('.quick-list');
      if (list) list.scrollTop += event.deltaMode === 1 ? event.deltaY * 32 : event.deltaY;
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, []);

  const toggle = (categoryId: string) => {
    const on = !chosen.includes(categoryId);
    setChosen(on ? [...chosen, categoryId] : chosen.filter((c) => c !== categoryId));
    void (on ? call('assignCategory', tweetId, categoryId) : call('removeFromCategory', [tweetId], categoryId)).catch(() => {});
  };

  const undo = () => {
    onClose();
    // Take the bookmark back on X, then drop it from the archive too.
    void unbookmarkOnX(tweetId)
      .then((ok) => (ok ? call('deleteBookmark', tweetId) : undefined))
      .catch(() => {});
  };

  const create = (event: Event) => {
    event.preventDefault();
    const name = adding?.trim();
    setAdding(null);
    if (!name) return;
    void call('createCategory', name)
      .then((category) => {
        setCategories((list) => [category, ...list.filter((c) => c.id !== category.id)]);
        setChosen((list) => (list.includes(category.id) ? list : [...list, category.id]));
        return call('assignCategory', tweetId, category.id);
      })
      .catch(() => {});
  };

  return (
    <div class="root" data-theme={theme}>
      <div class="quick" ref={ref} role="dialog" aria-label={t('quick.title')}>
        <div class="quick-head">
          <b>{t('quick.title')}</b>
          <button class="link" type="button" onClick={() => setAdding(adding === null ? '' : null)}>
            {t('ui.addCategory')}
          </button>
        </div>
        {adding !== null && (
          <form class="menu-form" onSubmit={create}>
            <input class="field" value={adding} maxLength={60} placeholder={t('ui.categoryName')} aria-label={t('ui.categoryName')} ref={(el) => void el?.focus()} onInput={(e) => setAdding(e.currentTarget.value)} />
          </form>
        )}
        <div class="quick-list">
          <button class="quick-row" type="button" aria-pressed="true" title={t('quick.undo')} onClick={undo}>
            <span class="quick-thumb accent" aria-hidden="true">
              <BookmarkIcon filled />
            </span>
            <span class="quick-name">
              {t('quick.bookmarks')}
              <small>{t('quick.saved')}</small>
            </span>
            <span class="tick" data-on="true">
              <CheckIcon />
            </span>
          </button>
          {categories.map((category) => {
            const on = chosen.includes(category.id);
            return (
              <button key={category.id} class="quick-row" type="button" aria-pressed={on} onClick={() => toggle(category.id)}>
                <Thumb category={category} />
                <span class="quick-name">{category.name}</span>
                <span class="tick" data-on={on}>
                  {on && <CheckIcon />}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
