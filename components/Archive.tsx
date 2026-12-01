import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { BbxApi } from '@/lib/api';
import { call, onChanged } from '@/lib/client';
import { formatNumber, isRtl, t } from '@/lib/i18n';
import { BOOKMARKS_URL } from '@/lib/open-bookmarks';
import type { Bookmark, Category } from '@/lib/types';
import { COLUMN_WIDTH, estimateHeight, pack, type Theme, type View, viewFilter, viewTitleKey } from '@/lib/ui/model';
import { Card, type PostHandlers } from './Card';
import { BookmarkIcon, CloseIcon, FolderIcon, Logo } from './icons';
import { initAudio } from './Media';
import { CategoryIcon } from './Popover';

type Data = {
  bookmarks: Bookmark[];
  categories: Category[];
  counts: Awaited<ReturnType<BbxApi['counts']>>;
  columns: number;
};

type Props = {
  theme: Theme;
  /** The X accounts that have an archive in this browser. */
  accounts: string[];
  account: string | null;
  onAccount: (account: string) => void;
  /** Opens a post (or X's composer) on x.com, in a new tab. */
  onOpen: (url: string) => void;
};

/** Posts are drawn a screenful at a time, as in the view on x.com. */
const PAGE = 60;

/**
 * The archive on a page of the extension's own: the user's categories, pinned
 * posts and cards, read from the extension's storage. Nothing here depends on
 * x.com's page, so it works when X has changed its page, or is not open at all.
 * Filing and pinning work here too; liking, reposting and removing a bookmark
 * need X itself, so they are left to x.com.
 */
export function Archive({ theme, accounts, account, onAccount, onOpen }: Props) {
  const [view, setView] = useState<View>('all');
  const [tag, setTag] = useState<string | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const more = useRef<HTMLDivElement>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!account) return;
    const mine = ++request.current;
    try {
      const [categories, counts, settings] = await Promise.all([call('listCategories'), call('counts'), call('getSettings')]);
      const bookmarks = await call('listBookmarks', viewFilter(view, tag));
      if (mine !== request.current) return;
      initAudio(settings);
      setData({ bookmarks, categories, counts, columns: settings.columns });
      setFailed(false);
    } catch {
      if (mine === request.current) setFailed(true);
    }
  }, [account, view, tag]);

  useEffect(() => {
    void load();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = onChanged(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 60);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [load]);

  // Another account's archive, or another view, starts from the top.
  useEffect(() => {
    setView('all');
    setTag(null);
    setData(null);
  }, [account]);
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setLimit(PAGE);
    if (shell.current) shell.current.scrollTop = 0;
  }, [view, tag, account]);
  const total = data?.bookmarks.length ?? 0;
  useEffect(() => {
    const mark = more.current;
    if (!mark || limit >= total) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setLimit((n) => n + PAGE), { rootMargin: '1200px' });
    observer.observe(mark);
    return () => observer.disconnect();
  }, [limit, total, data === null]);

  // A category deleted elsewhere cannot stay selected.
  useEffect(() => {
    if (data && view !== 'all' && view !== 'inbox' && !data.categories.some((c) => c.id === view)) setView('all');
  }, [data, view]);

  const run = useCallback((action: Promise<unknown>) => void action.catch(() => setFailed(true)), []);
  const handlers = useMemo<PostHandlers>(
    () => ({
      onPin: (id, value) => run(call('setPinned', id, value)),
      onCategory: (id, categoryId, on) => run(on ? call('addToCategory', [id], categoryId, 'manual') : call('removeFromCategory', [id], categoryId)),
      onCreateCategory: (id, name) => run(call('createCategory', name).then((category) => call('addToCategory', [id], category.id, 'manual'))),
    }),
    [run],
  );

  /** Which column each card went to, for as long as the same list is shown the same way. */
  const placement = useRef({ key: '', parts: new Map<string, Map<string, number>>() });
  const placedFor = (part: string, columns: number) => {
    const key = `${account}|${view}|${tag ?? ''}|${columns}`;
    if (placement.current.key !== key) placement.current = { key, parts: new Map() };
    let placed = placement.current.parts.get(part);
    if (!placed) placement.current.parts.set(part, (placed = new Map()));
    return placed;
  };

  const dir = isRtl() ? 'rtl' : 'ltr';
  const select = (next: View) => {
    setView(next);
    setTag(null);
  };

  const head = (
    <header class="archive-head">
      <h1>
        <Logo size={24} />
        {t('app.name')}
      </h1>
      <p>{t('archive.note')}</p>
      {accounts.length > 1 && (
        <select aria-label={t('archive.account')} value={account ?? ''} onChange={(e) => onAccount(e.currentTarget.value)}>
          {accounts.map((id) => (
            <option key={id} value={id}>
              {t('archive.accountId', { id })}
            </option>
          ))}
        </select>
      )}
      <a class="pill ghost" href={BOOKMARKS_URL}>
        {t('archive.openX')}
      </a>
    </header>
  );

  if (!account || (failed && !data)) {
    return (
      <div class="root" data-theme={theme} dir={dir}>
        <div class="shell">
          <main class="feed">
            {head}
            <p class="empty">{account ? t('ui.loadError') : t('archive.empty')}</p>
          </main>
        </div>
      </div>
    );
  }
  if (!data) return <div class="root" data-theme={theme} dir={dir} />;

  const { bookmarks, categories, counts, columns: cols } = data;
  const titleKey = viewTitleKey(view);
  const title = titleKey ? t(titleKey) : (categories.find((c) => c.id === view)?.name ?? '');
  const pinned = bookmarks.filter((b) => b.pinned);
  const rest = bookmarks.filter((b) => !b.pinned).slice(0, Math.max(0, limit - pinned.length));

  const columns = (items: Bookmark[], part: 'pinned' | 'rest') => (
    <div class="cols">
      {pack(items, cols, (b) => b.id, (b) => estimateHeight(b, COLUMN_WIDTH[cols] ?? 420), placedFor(part, cols)).map((column, i) => (
        <div class="col" key={i}>
          {column.map((bookmark) => (
            <Card key={bookmark.id} bookmark={bookmark} categories={categories} onTag={setTag} onSelectCategory={select} onOpen={onOpen} {...handlers} />
          ))}
        </div>
      ))}
    </div>
  );

  return (
    <div class="root" data-theme={theme} dir={dir}>
      <div class="shell" ref={shell} data-cols={cols}>
        <main class="feed">
          {head}
          <header class="bar">
            <h1>
              {title}
              <span class="count">{formatNumber(bookmarks.length)}</span>
            </h1>
            {tag !== null && (
              <button class="chip" type="button" aria-label={t('ui.clearTag')} title={t('ui.clearTag')} onClick={() => setTag(null)}>
                #{tag} <CloseIcon />
              </button>
            )}
          </header>
          {bookmarks.length === 0 ? (
            <p class="empty">{counts.all === 0 ? t('archive.empty') : t('ui.emptyView')}</p>
          ) : (
            <>
              {pinned.length > 0 && (
                <section class="section">
                  <h2>{t('ui.pinned')}</h2>
                  {columns(pinned, 'pinned')}
                </section>
              )}
              {rest.length > 0 && <section class="section">{columns(rest, 'rest')}</section>}
              {limit < bookmarks.length && <div ref={more} class="more" />}
            </>
          )}
        </main>
        <aside class="side">
          <nav class="panel" aria-label={t('ui.categories')}>
            <div class="panel-head">
              <h2>{t('archive.title')}</h2>
            </div>
            <button class="nav" type="button" aria-current={view === 'all'} onClick={() => select('all')}>
              <span class="cat-icon glyph" aria-hidden="true">
                <BookmarkIcon />
              </span>
              <span class="name">{t('ui.all')}</span>
              <span class="count">{counts.all}</span>
            </button>
            <button class="nav" type="button" aria-current={view === 'inbox'} onClick={() => select('inbox')}>
              <span class="cat-icon glyph" aria-hidden="true">
                <FolderIcon />
              </span>
              <span class="name">{t('ui.inbox')}</span>
              <span class="count">{counts.inbox}</span>
            </button>
            {categories.length > 0 && <h3>{t('ui.categories')}</h3>}
            {categories.map((category) => (
              <button key={category.id} class="nav" type="button" aria-current={view === category.id} onClick={() => select(category.id)}>
                <CategoryIcon icon={category.icon} name={category.name} />
                <span class="name">{category.name}</span>
                <span class="count">{counts.byCategory[category.id] ?? 0}</span>
              </button>
            ))}
          </nav>
        </aside>
      </div>
    </div>
  );
}
