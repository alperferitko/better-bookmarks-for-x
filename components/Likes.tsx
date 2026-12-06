import { useEffect, useRef, useState } from 'preact/hooks';
import { formatNumber, t } from '@/lib/i18n';
import type { Bookmark, Category, Columns, Tweet } from '@/lib/types';
import { COLUMN_WIDTH, estimateHeight, pack } from '@/lib/ui/model';
import type { LikesFeed } from '@/lib/x/likes';
import { Card } from './Card';
import { BookmarkIcon } from './icons';

type Props = {
  feed: LikesFeed;
  columns: Columns;
  categories: Category[];
  onOpen: (url: string) => void;
  /** Has X load its next page of likes. */
  onMore: () => void;
  /** Back to the bookmarks. */
  onBack: () => void;
  onLike: (id: string, liked: boolean) => void;
  onRepost: (id: string, reposted: boolean) => void;
};

/** How long to wait for X's next page before asking again. */
const RETRY_MS = 2500;
const nothing = () => {};

/** A liked post in the bookmark grid: none of the user's own filing applies to it. */
const asCard = (tweet: Tweet): Bookmark => ({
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

/** Follows the feed, which X fills while the user scrolls. */
function useFeed(feed: LikesFeed) {
  const [, setVersion] = useState(0);
  useEffect(() => feed.subscribe(() => setVersion((n) => n + 1)), [feed]);
  return { tweets: feed.tweets, done: feed.done, pages: feed.pages };
}

/**
 * The Likes tab of X's History page, in the same grid as the bookmarks. The
 * posts are the ones X sends for its own list, which stays under the view:
 * reaching the end here has X load its next page there.
 */
export function LikesView({ feed, columns, categories, onOpen, onMore, onBack, onLike, onRepost }: Props) {
  const { tweets, done, pages } = useFeed(feed);
  /** Which column each post went to, so posts loaded later do not move the ones already shown. */
  const placed = useRef(new Map<string, number>());
  useEffect(() => {
    placed.current = new Map();
  }, [columns]);

  // Near the end of what is shown, X is asked for more; again after a while if nothing came.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mark = end.current;
    if (!mark || done) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      onMore();
      timer = setTimeout(ask, RETRY_MS);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        clearTimeout(timer);
        if (entries.some((e) => e.isIntersecting)) ask();
      },
      { root: mark.closest('.shell'), rootMargin: '1200px' },
    );
    observer.observe(mark);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [pages, done, onMore]);

  return (
    <main class="feed">
      <header class="bar">
        <h1>
          {t('ui.likes')}
          {tweets.length > 0 && <span class="count">{formatNumber(tweets.length)}</span>}
        </h1>
        <button class="tab-link" type="button" onClick={onBack}>
          <BookmarkIcon />
          {t('quick.bookmarks')}
        </button>
      </header>

      {tweets.length > 0 && (
        <section class="section">
          <div class="cols">
            {pack(tweets.map(asCard), columns, (b) => b.id, (b) => estimateHeight(b, COLUMN_WIDTH[columns] ?? 420), placed.current).map((column, i) => (
              <div class="col" key={i}>
                {column.map((post) => (
                  <Card
                    key={post.id}
                    bookmark={post}
                    categories={categories}
                    filing={false}
                    onOpen={onOpen}
                    onLike={onLike}
                    onRepost={onRepost}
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
      {tweets.length === 0 && <p class="empty">{done ? t('ui.emptyView') : t('share.loading')}</p>}
      <div ref={end} />
    </main>
  );
}

/** What the bookmark view needs from the page to show the likes. */
export type LikesLink = {
  feed: LikesFeed;
  /** Whether the address is the Likes tab's; the view follows it. */
  showing: { get(): boolean; subscribe(listener: () => void): () => void };
  /** X's page has a Likes tab (the History page), so the bookmarks offer a way there. */
  available: boolean;
  open(): void;
  back(): void;
  more(): void;
};
