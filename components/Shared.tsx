import { useEffect, useRef, useState } from 'preact/hooks';
import { call } from '@/lib/client';
import { formatNumber, t } from '@/lib/i18n';
import type { SharedCategory } from '@/lib/share';
import type { Bookmark, Category, Columns, Tweet } from '@/lib/types';
import { COLUMN_WIDTH, estimateHeight, pack } from '@/lib/ui/model';
import { Card } from './Card';
import { CheckIcon } from './icons';
import { CategoryIcon } from './Popover';

/** A shared category that is open: the link it came from and what the link says. */
export type OpenShare = { id: string; payload: string; category: SharedCategory };

type Props = {
  share: OpenShare;
  /** It is in the user's list of saved shared categories. */
  saved: boolean;
  columns: Columns;
  categories: Category[];
  onOpen: (url: string) => void;
  onFail: () => void;
};

const PAGE = 20;
const nothing = () => {};

/** A post that is only being looked at: none of the user's own filing applies to it. */
const asBookmark = (tweet: Tweet): Bookmark => ({
  thread: [],
  savedAt: 0,
  categoryIds: [],
  categorySource: null,
  tags: [],
  manualTags: [],
  pinned: false,
  order: 0,
  tagStatus: 'skipped',
  removedOnX: false,
  incomplete: false,
  ...tweet,
});

/**
 * Someone else's category, opened from a link. The posts are shown, not
 * bookmarked; saving the category only keeps the link in the user's list.
 */
export function SharedView({ share, saved, columns, categories, onOpen, onFail }: Props) {
  const { category } = share;
  const [posts, setPosts] = useState<Tweet[]>([]);
  const [missing, setMissing] = useState(0);
  const [loading, setLoading] = useState(true);
  /** Which column each post went to, so posts loaded later do not move the ones already shown. */
  const placed = useRef(new Map<string, number>());

  useEffect(() => {
    let alive = true;
    setPosts([]);
    setMissing(0);
    setLoading(true);
    void (async () => {
      // A screenful at a time, so the first posts show at once and nothing waits on the whole list.
      for (let at = 0; at < category.ids.length && alive; at += PAGE) {
        try {
          const page = await call('sharedPosts', category.ids.slice(at, at + PAGE));
          if (!alive) return;
          setPosts((known) => [...known, ...page.posts]);
          setMissing((n) => n + page.missing.length);
        } catch {
          if (alive) setMissing((n) => n + Math.min(PAGE, category.ids.length - at));
        }
      }
      if (alive) setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [share.id]);

  const toggle = () => void (saved ? call('removeShared', share.id) : call('saveShared', share.payload)).catch(onFail);

  return (
    <main class="feed">
      <header class="bar">
        <h1>
          {category.icon && <CategoryIcon icon={category.icon} />} {category.name}
          <span class="count">{formatNumber(category.ids.length)}</span>
        </h1>
      </header>
      <div class="shared-head">
        <div class="shared-text">
          {category.by && (
            <p>
              {t('share.by', { name: category.by.name })}{' '}
              <a href={`https://x.com/${category.by.handle}`} onClick={(e) => (e.preventDefault(), onOpen(`/${category.by!.handle}`))}>
                @{category.by.handle}
              </a>
            </p>
          )}
          <p class="note">{t('share.note')}</p>
        </div>
        <button class={saved ? 'pill ghost' : 'pill accent'} type="button" aria-pressed={saved} title={saved ? t('share.remove') : undefined} onClick={toggle}>
          {saved && <CheckIcon />}
          {saved ? t('share.saved') : t('share.save')}
        </button>
      </div>

      {posts.length > 0 && (
        <section class="section">
          <div class="cols">
            {pack(posts.map(asBookmark), columns, (b) => b.id, (b) => estimateHeight(b, COLUMN_WIDTH[columns] ?? 420), placed.current).map((column, i) => (
              <div class="col" key={i}>
                {column.map((post) => (
                  <Card
                    key={post.id}
                    bookmark={post}
                    categories={categories}
                    readOnly
                    onOpen={onOpen}
                    onTag={nothing}
                    onSelectCategory={nothing}
                    onPin={nothing}
                    onCategory={nothing}
                    onCreateCategory={nothing}
                    onRemove={nothing}
                  />
                ))}
              </div>
            ))}
          </div>
        </section>
      )}
      {loading && <p class="empty">{t('share.loading')}</p>}
      {!loading && missing > 0 && <p class="empty">{t('share.missing', { n: formatNumber(missing) })}</p>}
    </main>
  );
}
