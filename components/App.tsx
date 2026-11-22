import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { RafApi } from '@/lib/api';
import { call, onChanged, startTagging } from '@/lib/client';
import { formatNumber, isRtl, t } from '@/lib/i18n';
import type { Bookmark, Category, Columns } from '@/lib/types';
import { distribute, type Theme, type View, viewFilter, viewTitleKey } from '@/lib/ui/model';
import { decodeShare, encodeShare, MAX_SHARED, payloadFromHash, SHARE_VIEW, type SavedShare, shareId, shareLink } from '@/lib/share';
import { unbookmarkOnX } from '@/lib/x/command';
import { Card, type PostHandlers } from './Card';
import { Coach, TOUR } from './Coach';
import { CheckIcon, CloseIcon, EditIcon, GearIcon, ImageIcon, LinkIcon, Logo, ShareIcon } from './icons';
import { initAudio } from './Media';
import { CategoryIcon, Popover } from './Popover';
import { type Importer, Setup, type SetupStep } from './Setup';
import { type OpenShare, SharedView } from './Shared';

type Data = {
  bookmarks: Bookmark[];
  /** Every bookmark by id, whatever the view shows; X's own page needs them all. */
  byId: Map<string, Bookmark>;
  categories: Category[];
  counts: Awaited<ReturnType<RafApi['counts']>>;
  settings: Awaited<ReturnType<RafApi['getSettings']>>;
  /** How far the automatic sorting has got. */
  progress: Awaited<ReturnType<RafApi['tagProgress']>>;
  /** Categories other people shared that the user kept. */
  shared: SavedShare[];
};

/**
 * full: the view covers X's list. panel: X's own list stays, with only the
 * right-hand panel and the buttons under each post added. fab: one small button.
 */
export type Mode = 'full' | 'panel' | 'fab';

/** What X's own page needs to draw this extension's buttons under its posts. */
export type NativeState = { bookmarks: Map<string, Bookmark>; categories: Category[]; theme: Theme; handlers: PostHandlers };

type Props = {
  theme: Theme;
  onMode: (mode: Mode) => void;
  /** Opens a post on X without reloading the page. */
  onOpen: (url: string) => void;
  /** Draws the buttons on X's own list, or removes them with `null`. */
  onNative: (state: NativeState | null) => void;
  /** The X account signed in on this page. */
  account: string | null;
  /** The language X is set to. */
  language: string;
  importer: Importer;
  /** The signed-in user's handle and name as X shows them, to sign a shared category with. */
  owner: () => { handle: string; name: string } | null;
};

/** Sorting is retried by itself after these, but not after a rejected key or a wrong model name. */
const RETRY_AFTER: unknown[] = [null, 'rate-limit', 'network'];
const RETRY_MS = 45_000;
/** Posts are drawn a screenful at a time, so a large archive costs no more than a small one. */
const PAGE = 60;

const LAYOUTS: { columns: Columns; key: 'ui.layout1' | 'ui.layout2' | 'ui.layout3' }[] = [
  { columns: 1, key: 'ui.layout1' },
  { columns: 2, key: 'ui.layout2' },
  { columns: 3, key: 'ui.layout3' },
];

const EMOJI = ['🎨', '🎬', '💻', '📱', '✍️', '📈', '💡', '🧠', '🤖', '🎵', '📚', '🛠️', '🚀', '💰', '📷', '🎮', '🧩', '📝', '⭐', '🔥', '❤️', '🌍', '🍳', '🏋️'];
const ICON_SIZE = 64;

/** Shrinks a picture to a small square the archive can keep. */
async function pictureToIcon(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ICON_SIZE;
  const side = Math.min(bitmap.width, bitmap.height);
  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, ICON_SIZE, ICON_SIZE);
  bitmap.close();
  return canvas.toDataURL('image/webp', 0.85);
}

export function App({ theme, onMode, onOpen, onNative, account, language, importer, owner }: Props) {
  const [view, setView] = useState<View>('all');
  const [tag, setTag] = useState<string | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [setup, setSetup] = useState<{ step: SetupStep; first: boolean } | null>(null);
  const asked = useRef(false);
  /** Someone else's category, opened from a link or from the saved list. */
  const [share, setShare] = useState<OpenShare | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const more = useRef<HTMLDivElement>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    const mine = ++request.current;
    try {
      const [all, categories, counts, settings, progress, shared] = await Promise.all([
        call('listBookmarks'),
        call('listCategories'),
        call('counts'),
        call('getSettings'),
        call('tagProgress'),
        call('listShared'),
      ]);
      const filter = viewFilter(view, tag);
      // A shared category is not part of the archive; its posts are loaded by its own view.
      const bookmarks = view.startsWith(SHARE_VIEW) ? [] : 'categoryId' in filter || 'tag' in filter ? await call('listBookmarks', filter) : all;
      if (mine !== request.current) return; // a newer request is already on its way
      initAudio(settings);
      setData({ bookmarks, byId: new Map(all.map((b) => [b.id, b])), categories, counts, settings, progress, shared });
      setFailed(false);
    } catch {
      if (mine === request.current) setFailed(true);
    }
  }, [view, tag]);

  useEffect(() => {
    void load();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = onChanged(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 60); // one reload for a burst of writes
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [load]);

  const openShare = useCallback((next: OpenShare) => {
    setShare(next);
    setView(SHARE_VIEW + next.id);
    setTag(null);
  }, []);

  // A link to a shared category carries the whole list after its #.
  useEffect(() => {
    const read = () => {
      const payload = payloadFromHash(window.location.hash);
      if (!payload) return;
      void decodeShare(payload).then((category) => {
        if (category) openShare({ id: shareId(payload), payload, category });
        else setNotice(t('share.invalid'));
      });
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [openShare]);

  // A new view starts from the top again.
  useEffect(() => setLimit(PAGE), [view, tag]);
  const total = data?.bookmarks.length ?? 0;
  useEffect(() => {
    const mark = more.current;
    if (!mark || limit >= total) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setLimit((n) => n + PAGE), { rootMargin: '1200px' });
    observer.observe(mark);
    return () => observer.disconnect();
  }, [limit, total, data === null]);

  const run = useCallback((action: Promise<unknown>) => void action.catch(() => setFailed(true)), []);

  const handlers = useMemo<PostHandlers>(
    () => ({
      onPin: (id, value) => run(call('setPinned', id, value)),
      onCategory: (id, categoryId, on) => run(on ? call('addToCategory', [id], categoryId, 'manual') : call('removeFromCategory', [id], categoryId)),
      onCreateCategory: (id, name) => run(call('createCategory', name).then((category) => call('addToCategory', [id], category.id, 'manual'))),
      // Removing completely also takes the bookmark off X itself.
      onRemove: (id) =>
        run(
          unbookmarkOnX(id).then((ok) => {
            if (!ok) setNotice(t('ui.removeFailed'));
            return call('deleteBookmark', id);
          }),
        ),
    }),
    [run],
  );

  // The list layout is X's own page; a category or a tag can only be shown by us.
  const sharing = share !== null && view === SHARE_VIEW + share.id;
  const mode: Mode = !data ? 'full' : data.settings.classicView && !sharing ? 'fab' : data.settings.columns === 1 && view === 'all' && tag === null ? 'panel' : 'full';
  useEffect(() => onMode(mode), [mode, onMode]);
  useEffect(() => {
    onNative(data && mode === 'panel' ? { bookmarks: data.byId, categories: data.categories, theme, handlers } : null);
  }, [data, mode, theme, handlers, onNative]);
  useEffect(() => () => onNative(null), [onNative]);

  // A category that was deleted elsewhere cannot stay selected.
  useEffect(() => {
    if (data && view !== 'all' && view !== 'inbox' && !view.startsWith(SHARE_VIEW) && !data.categories.some((c) => c.id === view)) setView('all');
  }, [data, view]);

  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  const endTour = useCallback(() => run(call('setSettings', { tourDone: true })), [run]);

  // The first visit with an account starts with one question: bring everything in?
  const setupDone = data && account ? data.settings.setupDone.includes(account) : true;
  useEffect(() => {
    if (setupDone || asked.current) return;
    asked.current = true;
    setSetup({ step: 'intro', first: true });
  }, [setupDone]);
  const answered = useCallback(() => {
    if (data && account && !data.settings.setupDone.includes(account)) run(call('setSettings', { setupDone: [...data.settings.setupDone, account] }));
  }, [data, account, run]);

  // Tags and new categories are written in the language X is used in.
  const storedLanguage = data?.settings.language;
  useEffect(() => {
    if (storedLanguage !== undefined && storedLanguage !== language) run(call('setSettings', { language }));
  }, [storedLanguage, language, run]);

  // Sorting runs in the background; this keeps it going while there is work left.
  const sorting = data ? data.settings.aiConnected && data.settings.autoTag && data.progress.pending > 0 && RETRY_AFTER.includes(data.settings.taggerError) : false;
  useEffect(() => {
    if (!sorting) return;
    startTagging();
    const timer = setInterval(startTagging, RETRY_MS);
    return () => clearInterval(timer);
  }, [sorting]);

  const dir = isRtl() ? 'rtl' : 'ltr';
  const dialog = data && setup && (
    <Setup
      key={setup.step}
      step={setup.step}
      first={setup.first}
      settings={data.settings}
      total={data.counts.all}
      progress={data.progress}
      importer={importer}
      onAnswered={answered}
      onClose={() => setSetup(null)}
    />
  );

  if (failed && !data) {
    return (
      <div class="root" data-theme={theme} dir={dir}>
        <div class="shell">
          <p class="empty">{t('ui.loadError')}</p>
        </div>
      </div>
    );
  }
  if (!data) return <div class="root" data-theme={theme} dir={dir} />;

  if (mode === 'fab') {
    return (
      <div class="root" data-theme={theme} dir={dir}>
        <button class="fab" type="button" aria-label={t('ui.gridView')} title={t('ui.gridView')} onClick={() => run(call('setSettings', { classicView: false }))}>
          <Logo />
        </button>
        {dialog}
      </div>
    );
  }

  const { bookmarks, categories, counts, settings, progress } = data;
  const open = (step: SetupStep, close: () => void) => () => {
    close();
    setSetup({ step, first: false });
  };
  const titleKey = viewTitleKey(view);
  const title = titleKey ? t(titleKey) : (categories.find((c) => c.id === view)?.name ?? '');
  const pinned = bookmarks.filter((b) => b.pinned);
  const rest = bookmarks.filter((b) => !b.pinned).slice(0, Math.max(0, limit - pinned.length));

  const select = (next: View) => {
    setView(next);
    setTag(null);
  };

  const addCategory = (event: Event) => {
    event.preventDefault();
    const name = adding.trim();
    if (!name) return;
    setAdding('');
    run(call('createCategory', name));
  };

  /** Puts the address of every post in this view on the clipboard, one per line. */
  const copyLinks = () =>
    run(navigator.clipboard.writeText(bookmarks.map((b) => b.url).join('\n')).then(() => setNotice(t('ui.linksCopied', { n: formatNumber(bookmarks.length) }))));

  const mine = categories.find((c) => c.id === view);
  /** Copies a link that carries this category: its name, its emoji, who made it and its posts. */
  const shareCategory = () => {
    if (!mine) return;
    const ids = bookmarks.filter((b) => !b.incomplete).map((b) => b.id);
    run(
      encodeShare({ name: mine.name, ...(mine.icon ? { icon: mine.icon } : {}), ...(owner() ? { by: owner()! } : {}), ids })
        .then((payload) => navigator.clipboard.writeText(shareLink(payload)))
        .then(() => setNotice(ids.length > MAX_SHARED ? t('share.tooMany', { n: formatNumber(MAX_SHARED) }) : t('share.copied'))),
    );
  };

  const finishEdit = (event?: Event) => {
    event?.preventDefault();
    if (!editing) return;
    const { id, name } = editing;
    setEditing(null);
    if (name.trim() && name.trim() !== categories.find((c) => c.id === id)?.name) run(call('renameCategory', id, name));
  };

  const columns = (items: Bookmark[]) => (
    <div class="cols">
      {distribute(items, settings.columns).map((column, i) => (
        <div class="col" key={i}>
          {column.map((bookmark) => (
            <Card key={bookmark.id} bookmark={bookmark} categories={categories} onTag={setTag} onSelectCategory={select} onOpen={onOpen} {...handlers} />
          ))}
        </div>
      ))}
    </div>
  );

  const side = (
    <aside class="side">
      <nav class="panel" aria-label={t('ui.categories')}>
        <div class="panel-head">
          <h2>{t('app.name')}</h2>
          <Popover label={t('ui.settings')} trigger={<GearIcon />} tip="settings">
            {(close) => (
              <>
                <div class="menu-title">{t('ui.layout')}</div>
                <div class="segmented" role="radiogroup" aria-label={t('ui.layout')}>
                  {LAYOUTS.map(({ columns: value, key }) => (
                    <button key={value} type="button" role="radio" aria-checked={settings.columns === value} onClick={() => run(call('setSettings', { columns: value }))}>
                      {t(key)}
                    </button>
                  ))}
                </div>
                <p class="menu-note">{t('ui.layoutNote')}</p>
                <div class="menu-sep" />
                <button class="item" type="button" role="menuitemcheckbox" aria-checked={settings.quickToast} onClick={() => run(call('setSettings', { quickToast: !settings.quickToast }))}>
                  <span class="item-label wrap">{t('ui.quickToast')}</span>
                  <span class="box" data-on={settings.quickToast}>
                    {settings.quickToast && <CheckIcon />}
                  </span>
                </button>
                <div class="menu-sep" />
                <button class="item" type="button" role="menuitem" onClick={open('intro', close)}>
                  <span class="item-label wrap">{t('ui.importAll')}</span>
                </button>
                <button class="item" type="button" role="menuitem" onClick={open('ai', close)}>
                  <span class="item-label wrap">{t('ui.aiSettings')}</span>
                </button>
                <button class="item" type="button" role="menuitem" onClick={open('privacy', close)}>
                  <span class="item-label wrap">{t('ui.privacy')}</span>
                </button>
                <div class="menu-sep" />
                <button
                  class="item"
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    close();
                    run(call('setSettings', { classicView: true }));
                  }}
                >
                  <span class="item-label">
                    {t('ui.classicView')}
                    <small>{t('ui.classicNote')}</small>
                  </span>
                </button>
              </>
            )}
          </Popover>
        </div>
        <button class="nav" type="button" aria-current={view === 'all'} onClick={() => select('all')}>
          <span class="label">{t('ui.all')}</span>
          <span class="count">{counts.all}</span>
        </button>
        <button class="nav" type="button" aria-current={view === 'inbox'} onClick={() => select('inbox')}>
          <span class="label">{t('ui.inbox')}</span>
          <span class="count">{counts.inbox}</span>
        </button>

        <h3>{t('ui.categories')}</h3>
        {categories.map((category) =>
          editing?.id === category.id ? (
            <form class="edit" key={category.id} onSubmit={finishEdit} onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}>
              <div class="edit-row">
                <span class="edit-icon">
                  <CategoryIcon icon={category.icon} />
                </span>
                <input
                  class="field"
                  value={editing.name}
                  maxLength={60}
                  aria-label={t('ui.categoryName')}
                  ref={(el) => {
                    // Focus the name once, when the editor opens.
                    const root = el?.getRootNode();
                    if (el && root instanceof ShadowRoot && root.activeElement === null) el.focus();
                  }}
                  onInput={(e) => setEditing({ id: category.id, name: e.currentTarget.value })}
                />
              </div>
              <div class="emoji-grid" role="group" aria-label={t('ui.icon')}>
                {EMOJI.map((emoji) => (
                  <button key={emoji} type="button" aria-pressed={category.icon === emoji} onClick={() => run(call('setCategoryIcon', category.id, emoji))}>
                    {emoji}
                  </button>
                ))}
              </div>
              <div class="edit-row">
                <label class="pill ghost">
                  <ImageIcon />
                  {t('ui.uploadImage')}
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      const file = e.currentTarget.files?.[0];
                      e.currentTarget.value = '';
                      if (file) run(pictureToIcon(file).then((icon) => call('setCategoryIcon', category.id, icon)));
                    }}
                  />
                </label>
                {category.icon && (
                  <button class="pill ghost" type="button" onClick={() => run(call('setCategoryIcon', category.id, null))}>
                    {t('ui.removeIcon')}
                  </button>
                )}
                <button class="pill push" type="submit">
                  {t('ui.done')}
                </button>
              </div>
            </form>
          ) : (
            <div class="row" key={category.id}>
              <button class="nav" type="button" aria-current={view === category.id} onClick={() => select(category.id)}>
                <CategoryIcon icon={category.icon} />
                <span class="label">{category.name}</span>
                <span class="count">{counts.byCategory[category.id] ?? 0}</span>
              </button>
              <button class="mini" type="button" aria-label={`${t('ui.rename')}: ${category.name}`} title={`${t('ui.rename')} · ${t('ui.icon')}`} onClick={() => setEditing({ id: category.id, name: category.name })}>
                <EditIcon />
              </button>
              <button
                class="mini"
                type="button"
                aria-label={`${t('ui.delete')}: ${category.name}`}
                title={t('ui.delete')}
                onClick={() => window.confirm(t('ui.deleteCategoryConfirm')) && run(call('deleteCategory', category.id))}
              >
                <CloseIcon />
              </button>
            </div>
          ),
        )}
        <form onSubmit={addCategory}>
          <input
            class="field"
            value={adding}
            placeholder={`+ ${t('ui.addCategory')}`}
            aria-label={t('ui.addCategory')}
            maxLength={60}
            data-tip="new-category"
            onInput={(e) => setAdding(e.currentTarget.value)}
          />
        </form>
        {data.shared.length > 0 && <h3>{t('share.heading')}</h3>}
        {data.shared.map((saved) => (
          <div class="row" key={saved.id}>
            <button class="nav" type="button" aria-current={view === SHARE_VIEW + saved.id} onClick={() => openShare({ id: saved.id, payload: saved.payload, category: saved })}>
              <CategoryIcon icon={saved.icon} />
              <span class="label">
                {saved.name}
                {saved.by && <small> @{saved.by.handle}</small>}
              </span>
              <span class="count">{saved.ids.length}</span>
            </button>
            <button class="mini" type="button" aria-label={`${t('share.remove')}: ${saved.name}`} title={t('share.remove')} onClick={() => run(call('removeShared', saved.id))}>
              <CloseIcon />
            </button>
          </div>
        ))}
        {sorting && (
          <p class="status" aria-live="polite">
            {t('ui.sortingStatus', { done: formatNumber(progress.done), total: formatNumber(progress.done + progress.pending) })}
          </p>
        )}
        {settings.autoTag && settings.aiConnected && (settings.taggerError === 'auth' || settings.taggerError === 'other') && (
          <p class="status" role="alert">
            {t('ui.aiStopped')}{' '}
            <button class="link" type="button" onClick={() => setSetup({ step: 'ai', first: false })}>
              {t('ui.fix')}
            </button>
          </p>
        )}
      </nav>
    </aside>
  );

  const tour = (
    <>
      {!settings.tourDone && setupDone && !setup && <Coach steps={TOUR} onDone={endTour} />}
      {dialog}
      {notice !== null && (
        <div class="toast" role="alert">
          {notice}
        </div>
      )}
    </>
  );

  if (mode === 'panel') {
    return (
      <div class="root" data-theme={theme} dir={dir}>
        <div class="shell panel-only">{side}</div>
        {tour}
      </div>
    );
  }

  return (
    <div class="root" data-theme={theme} dir={dir}>
      <div class="shell" data-cols={settings.columns}>
        {sharing && share ? (
          <SharedView
            share={share}
            saved={data.shared.some((s) => s.id === share.id)}
            columns={settings.columns}
            categories={categories}
            onOpen={onOpen}
            onFail={() => setFailed(true)}
          />
        ) : (
        <main class="feed">
          <header class="bar">
            <h1>
              {title}
              <span class="count">{bookmarks.length}</span>
            </h1>
            {tag !== null && (
              <button class="chip" type="button" aria-label={t('ui.clearTag')} title={t('ui.clearTag')} onClick={() => setTag(null)}>
                #{tag} <CloseIcon />
              </button>
            )}
            {mine && tag === null && bookmarks.length > 0 && (
              <button class="mini" type="button" aria-label={t('share.copy')} title={t('share.copy')} onClick={shareCategory}>
                <ShareIcon />
              </button>
            )}
            {bookmarks.length > 0 && (
              <button class="mini" type="button" aria-label={t('ui.copyLinks')} title={t('ui.copyLinks')} onClick={copyLinks}>
                <LinkIcon />
              </button>
            )}
          </header>

          {bookmarks.length === 0 ? (
            <p class="empty">{counts.all === 0 ? t('ui.emptyArchive') : t('ui.emptyView')}</p>
          ) : (
            <>
              {pinned.length > 0 && (
                <section class="section">
                  <h2>{t('ui.pinned')}</h2>
                  {columns(pinned)}
                </section>
              )}
              {rest.length > 0 && <section class="section">{columns(rest)}</section>}
              {limit < bookmarks.length && <div ref={more} class="more" />}
            </>
          )}
        </main>
        )}
        {side}
      </div>
      {tour}
    </div>
  );
}
