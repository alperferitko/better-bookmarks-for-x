import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { BbxApi } from '@/lib/api';
import { call, onChanged, startTagging } from '@/lib/client';
import { formatNumber, isRtl, t } from '@/lib/i18n';
import type { Bookmark, Category } from '@/lib/types';
import { COLUMN_WIDTH, estimateHeight, pack, type Theme, type View, viewFilter, viewTitleKey } from '@/lib/ui/model';
import { encodeShare, MAX_SHARED, SHARE_VIEW, type SavedShare, shareId, shareLink, takeShare } from '@/lib/share';
import { likeOnX, repostOnX, unbookmarkOnX } from '@/lib/x/command';
import { Card, type PostHandlers } from './Card';
import { Coach, TOUR } from './Coach';
import { BookmarkIcon, CloseIcon, EditIcon, FolderIcon, GearIcon, ImageIcon, LikeIcon, LinkIcon, Logo, MoreIcon, ShareIcon, TrashIcon } from './icons';
import { initAudio } from './Media';
import { CategoryIcon, Popover } from './Popover';
import { Settings } from './Settings';
import { type Importer, Setup, type SetupStep } from './Setup';
import { type LikesLink, LikesView } from './Likes';
import { type OpenShare, SharedView } from './Shared';

type Data = {
  bookmarks: Bookmark[];
  /** Every bookmark by id, whatever the view shows; X's own page needs them all. */
  byId: Map<string, Bookmark>;
  categories: Category[];
  counts: Awaited<ReturnType<BbxApi['counts']>>;
  settings: Awaited<ReturnType<BbxApi['getSettings']>>;
  /** How far the automatic sorting has got. */
  progress: Awaited<ReturnType<BbxApi['tagProgress']>>;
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
  /** Moves X's menu to the window's edge, or back. */
  onWide: (wide: boolean) => void;
  /** Whether there is enough empty room left of X's menu for that to be worth offering. */
  canWiden: () => boolean;
  /**
   * X's History page has a Likes tab beside its Bookmarks tab, which the view
   * covers: the view offers it, and shows the likes in its own grid too.
   */
  likes?: LikesLink;
};

/** At most this many pages of X's list are read to catch up with bookmarks made elsewhere. */
const CATCH_UP_PAGES = 10;

/** Sorting is retried by itself after these, but not after a rejected key or a wrong model name. */
const RETRY_AFTER: unknown[] = [null, 'rate-limit', 'network'];
const RETRY_MS = 45_000;
/** Posts are drawn a screenful at a time, so a large archive costs no more than a small one. */
const PAGE = 60;
/** Writes are gathered this long before the view reloads, so a burst of them costs one reload. */
const RELOAD_MS = 200;

/** Counts up to a number one step at a time, so progress that arrives in batches still reads as steady work. */
function useCountUp(target: number): number {
  const [shown, setShown] = useState(target);
  useEffect(() => {
    if (shown === target) return;
    if (shown > target) {
      setShown(target);
      return;
    }
    const timer = setTimeout(() => setShown((n) => Math.min(target, n + 1)), Math.max(30, Math.min(160, 1500 / (target - shown))));
    return () => clearTimeout(timer);
  }, [shown, target]);
  return shown;
}

function Sorting({ done, total }: { done: number; total: number }) {
  const shown = useCountUp(done);
  return (
    <div class="status sorting">
      <span class="spinner" aria-hidden="true" />
      <p>
        {t('ui.sortingStatus', { done: formatNumber(shown), total: formatNumber(total) })}
        <small>{t('ui.sortingNote')}</small>
      </p>
    </div>
  );
}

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

/** A spot just left of `anchor`, measured from the view's own box; null when there is no room there. */
function beside(text: string, anchor: Element): { for: string; top: number; right: number } | null {
  const root = anchor.getRootNode();
  const host = root instanceof ShadowRoot ? root.host : null;
  if (!host) return null;
  const box = host.getBoundingClientRect();
  const at = anchor.getBoundingClientRect();
  if (at.left - box.left < 260) return null; // the notice would not fit
  return { for: text, top: Math.round(at.top - box.top + at.height / 2), right: Math.round(box.right - at.left + 14) };
}

export function App({ theme, onMode, onOpen, onNative, account, language, importer, owner, onWide, canWiden, likes }: Props) {
  const [view, setView] = useState<View>('all');
  const [tag, setTag] = useState<string | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** A button a notice may carry, such as "Undo". It belongs to that one notice. */
  const [noticeAction, setNoticeAction] = useState<{ for: string; label: string; run: () => void } | null>(null);
  /** Where a notice points, when it is about one thing on the screen: beside it, with an arrow. */
  const [noticeAt, setNoticeAt] = useState<{ for: string; top: number; right: number } | null>(null);
  const tell = useCallback((text: string, action?: { label: string; run: () => void }, anchor?: Element | null) => {
    setNoticeAction(action ? { for: text, ...action } : null);
    setNoticeAt(anchor ? beside(text, anchor) : null);
    setNotice(text);
  }, []);
  const [adding, setAdding] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [setup, setSetup] = useState<{ step: SetupStep; first: boolean } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const asked = useRef(false);
  /** Someone else's category, opened from a link or from the saved list. */
  const [share, setShare] = useState<OpenShare | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const more = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  /** The page is on X's Likes tab: the likes are shown instead of the bookmarks. */
  const [likesShown, setLikesShown] = useState(() => likes?.showing.get() ?? false);
  useEffect(() => likes?.showing.subscribe(() => setLikesShown(likes.showing.get())), [likes]);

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
    /** A change came while this tab was in the background: it reloads once, when the user comes back. */
    let stale = false;
    const stop = onChanged(() => {
      clearTimeout(timer);
      if (document.hidden) {
        stale = true;
        return;
      }
      timer = setTimeout(() => void load(), RELOAD_MS); // one reload for a burst of writes
    });
    const onVisible = () => {
      if (document.hidden || !stale) return;
      stale = false;
      void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer);
      stop();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const openShare = useCallback((next: OpenShare) => {
    if (likes?.showing.get()) likes.back();
    setShare(next);
    setView(SHARE_VIEW + next.id);
    setTag(null);
  }, []);

  // A link to a shared category carries the whole list after its #.
  useEffect(() => {
    const read = () => {
      const payload = takeShare(window.location.hash, window.sessionStorage);
      if (!payload) return;
      void call('readShare', payload)
        .catch(() => null)
        .then((category) => {
          if (category) openShare({ id: shareId(payload), payload, category });
          else setNotice(t('share.invalid'));
        });
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [openShare]);

  // A new view starts from the top again.
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setLimit(PAGE);
    if (shell.current) shell.current.scrollTop = 0;
  }, [view, tag, likesShown]);
  const total = data?.bookmarks.length ?? 0;
  useEffect(() => {
    const mark = more.current;
    if (!mark || limit >= total) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setLimit((n) => n + PAGE), { rootMargin: '1200px' });
    observer.observe(mark);
    return () => observer.disconnect();
  }, [limit, total, data === null]);


  /** Hands the user a file with everything they made in it. */
  const saveBackup = () =>
    run(
      call('exportBackup').then((backup) => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `better-bookmarks-${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }),
    );
  const restoreBackup = (file: File) =>
    void file
      .text()
      .then((text) => call('importBackup', JSON.parse(text)))
      .then(
        (done) => setNotice(t('ui.backupDone', { posts: formatNumber(done.bookmarks), categories: formatNumber(done.categories), lists: formatNumber(done.shared) })),
        () => setNotice(t('ui.backupBad')),
      );

  /** A list someone shared, just saved: the list of saved ones is far down, so it is scrolled to and lit up. */
  const [fresh, setFresh] = useState<string | null>(null);
  const knownShared = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!data) return;
    const ids = new Set(data.shared.map((s) => s.id));
    const before = knownShared.current;
    knownShared.current = ids;
    const added = before ? [...ids].find((id) => !before.has(id)) : undefined;
    if (!added) return;
    setFresh(added);
    requestAnimationFrame(() => shell.current?.querySelector(`[data-share="${added}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    const timer = setTimeout(() => setFresh(null), 2400);
    return () => clearTimeout(timer);
  }, [data]);

  const run = useCallback((action: Promise<unknown>) => void action.catch(() => setFailed(true)), []);

  /** Liking and reposting in the likes: done on X, then shown on the list, and in the archive when the post is a bookmark too. */
  const likeHandlers = useMemo(
    () =>
      likes && {
        onLike: (id: string, on: boolean) =>
          run(likeOnX(id, on).then((ok) => (ok ? (likes.feed.react(id, 'liked', on), call('setLiked', id, on)) : setNotice(t('ui.likeFailed'))))),
        onRepost: (id: string, on: boolean) =>
          run(repostOnX(id, on).then((ok) => (ok ? (likes.feed.react(id, 'reposted', on), call('setReposted', id, on)) : setNotice(t('ui.repostFailed'))))),
      },
    [likes, run],
  );

  const handlers = useMemo<PostHandlers>(
    () => ({
      onPin: (id, value) => run(call('setPinned', id, value)),
      // The like is given on X itself first; the archive only remembers what X accepted.
      onLike: (id, liked) => run(likeOnX(id, liked).then((ok) => (ok ? call('setLiked', id, liked) : setNotice(t('ui.likeFailed'))))),
      onRepost: (id, on) => run(repostOnX(id, on).then((ok) => (ok ? call('setReposted', id, on) : setNotice(t('ui.repostFailed'))))),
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
  const mode: Mode = !data ? 'full' : data.settings.classicView && !sharing ? 'fab' : data.settings.columns === 1 && (likesShown || (view === 'all' && tag === null)) ? 'panel' : 'full';
  useEffect(() => onMode(mode), [mode, onMode]);
  useEffect(() => {
    onNative(data && mode === 'panel' && !likesShown ? { bookmarks: data.byId, categories: data.categories, theme, handlers } : null);
  }, [data, mode, theme, handlers, onNative, likesShown]);
  useEffect(() => () => onNative(null), [onNative]);
  // Bookmarks made elsewhere (on the phone) since the last visit: X's first page brings the newest ones in
  // by itself; the rest are fetched by scrolling X's list, under the view, down to the first post the
  // archive already has. Once per visit, only once setup is done and while the view covers X's list.
  const caughtUp = useRef(false);
  const catchUpReady = data !== null && account !== null && data.settings.setupDone.includes(account) && mode === 'full' && !likesShown && !sharing && setup === null;
  useEffect(() => {
    if (!catchUpReady || caughtUp.current || !data) return;
    caughtUp.current = true;
    const known = new Set(data.byId.keys());
    void importer.run({ known: (id) => known.has(id), maxPages: CATCH_UP_PAGES }).catch(() => {});
  }, [catchUpReady]);

  const wide = data?.settings.wideView ?? false;
  useEffect(() => onWide(wide), [wide, onWide]);

  // A category that was deleted elsewhere cannot stay selected.
  useEffect(() => {
    if (data && view !== 'all' && view !== 'inbox' && !view.startsWith(SHARE_VIEW) && !data.categories.some((c) => c.id === view)) setView('all');
  }, [data, view]);

  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(() => setNotice(null), noticeAction?.for === notice ? 15_000 : 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  const endTour = useCallback(() => run(call('setSettings', { tourDone: true })), [run]);

  // Once, after the first tips: offer the empty room left of X's menu. Nothing moves without a yes.
  const offerWide = data !== null && mode === 'full' && data.settings.tourDone && !data.settings.wideView && !data.settings.wideOffered;
  useEffect(() => {
    if (!offerWide || !canWiden()) return;
    run(call('setSettings', { wideOffered: true }));
    tell(t('ui.wideOffer'), { label: t('ui.wideOn'), run: () => run(call('setSettings', { wideView: true })) });
  }, [offerWide, canWiden, run, tell]);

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
  const titleKey = viewTitleKey(view);
  const title = titleKey ? t(titleKey) : (categories.find((c) => c.id === view)?.name ?? '');
  const pinned = bookmarks.filter((b) => b.pinned);
  const rest = bookmarks.filter((b) => !b.pinned).slice(0, Math.max(0, limit - pinned.length));

  const select = (next: View) => {
    if (likesShown) likes?.back();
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

  /** Puts the address of every post in this view on the clipboard, one per line, after asking: it can be hundreds. */
  const copyLinks = () => {
    const urls = bookmarks.map((b) => b.url);
    tell(t('ui.copyLinksAsk', { n: formatNumber(urls.length) }), {
      label: t('share.copyNow'),
      run: () => run(navigator.clipboard.writeText(urls.join('\n')).then(() => setNotice(t('ui.linksCopied', { n: formatNumber(urls.length) })))),
    });
  };

  const mine = categories.find((c) => c.id === view);
  /** Copies a link that carries a category: its name, its emoji, who made it and its posts. */
  const shareCategory = (category: Category, anchor?: Element | null) =>
    run(
      call('listBookmarks', { categoryId: category.id }).then(async (list) => {
        const ids = list.filter((b) => !b.incomplete).map((b) => b.id);
        if (ids.length === 0) return setNotice(t('share.empty'));
        const by = owner();
        const shared = { name: category.name, ...(category.icon && !category.icon.startsWith('data:') ? { icon: category.icon } : {}), ...(by ? { by } : {}), ids };
        // The link carries the whole list in itself: nothing is uploaded anywhere.
        const link = shareLink(await encodeShare(shared));
        await navigator.clipboard.writeText(link);
        // Such a link is long; say why, so it is not mistaken for something odd.
        tell(ids.length > MAX_SHARED ? t('share.tooMany', { n: formatNumber(MAX_SHARED) }) : t('share.copiedLong', { n: formatNumber(link.length) }), undefined, anchor);
      }),
    );

  /** Which column each card went to, for as long as the same list is shown the same way. */
  const placement = useRef({ key: '', parts: new Map<string, Map<string, number>>() });
  const placedFor = (part: string) => {
    const key = `${view}|${tag ?? ''}|${settings.columns}`;
    if (placement.current.key !== key) placement.current = { key, parts: new Map() };
    let placed = placement.current.parts.get(part);
    if (!placed) placement.current.parts.set(part, (placed = new Map()));
    return placed;
  };

  const finishEdit = (event?: Event) => {
    event?.preventDefault();
    if (!editing) return;
    const { id, name } = editing;
    setEditing(null);
    if (name.trim() && name.trim() !== categories.find((c) => c.id === id)?.name) run(call('renameCategory', id, name));
  };

  const columns = (items: Bookmark[], part: 'pinned' | 'rest') => (
    <div class="cols">
      {pack(items, settings.columns, (b) => b.id, (b) => estimateHeight(b, COLUMN_WIDTH[settings.columns] ?? 420), placedFor(part)).map((column, i) => (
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
          <button class="icon" type="button" aria-label={t('ui.settings')} title={t('ui.settings')} aria-haspopup="dialog" data-tip="settings" onClick={() => setSettingsOpen(true)}>
            <GearIcon />
          </button>
        </div>
        <button class="nav" type="button" aria-current={!likesShown && view === 'all'} onClick={() => select('all')}>
          <span class="cat-icon glyph" aria-hidden="true">
            <BookmarkIcon />
          </span>
          <span class="name">{t('ui.all')}</span>
          <span class="count">{counts.all}</span>
        </button>
        <button class="nav" type="button" aria-current={!likesShown && view === 'inbox'} onClick={() => select('inbox')}>
          <span class="cat-icon glyph" aria-hidden="true">
            <FolderIcon />
          </span>
          <span class="name">{t('ui.inbox')}</span>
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
              <button class="nav" type="button" aria-current={!likesShown && view === category.id} onClick={() => select(category.id)}>
                <CategoryIcon icon={category.icon} name={category.name} />
                <span class="name">{category.name}</span>
                <span class="count">{counts.byCategory[category.id] ?? 0}</span>
              </button>
              <Popover label={`${t('ui.more')}: ${category.name}`} trigger={<MoreIcon />} triggerClass="mini">
                {(close) => (
                  <>
                    <button
                      class="item"
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        close();
                        setEditing({ id: category.id, name: category.name });
                      }}
                    >
                      <EditIcon />
                      <span class="item-label wrap">{t('ui.editCategory')}</span>
                    </button>
                    <button
                      class="item"
                      type="button"
                      role="menuitem"
                      onClick={(event) => {
                        const row = (event.currentTarget as Element).closest('.row');
                        close();
                        shareCategory(category, row);
                      }}
                    >
                      <LinkIcon />
                      <span class="item-label wrap">{t('share.copyLink')}</span>
                    </button>
                    <button
                      class="item danger"
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        close();
                        if (window.confirm(t('ui.deleteCategoryConfirm'))) run(call('deleteCategory', category.id));
                      }}
                    >
                      <TrashIcon />
                      <span class="item-label wrap">{t('ui.delete')}</span>
                    </button>
                  </>
                )}
              </Popover>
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
          <div class={fresh === saved.id ? 'row flash' : 'row'} key={saved.id} data-share={saved.id}>
            <button class="nav" type="button" aria-current={!likesShown && view === SHARE_VIEW + saved.id} onClick={() => openShare({ id: saved.id, payload: saved.payload, category: saved })}>
              <CategoryIcon icon={saved.icon} name={saved.name} />
              <span class="name">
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
        {sorting && <Sorting done={progress.done} total={progress.done + progress.pending} />}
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
      {settingsOpen && !setup && (
        <Settings
          settings={settings}
          onSet={(patch) => run(call('setSettings', patch))}
          onStep={(step) => {
            setSettingsOpen(false);
            setSetup({ step, first: false });
          }}
          onClose={() => setSettingsOpen(false)}
          onBackup={saveBackup}
          onRestore={restoreBackup}
        />
      )}
      {dialog}
      {notice !== null && (
        <div
          class={noticeAt?.for === notice ? 'toast beside' : 'toast'}
          role="alert"
          style={noticeAt?.for === notice ? { top: `${noticeAt.top}px`, right: `${noticeAt.right}px` } : undefined}
        >
          {notice}
          {noticeAction?.for === notice && (
            <button
              class="toast-action"
              type="button"
              onClick={() => {
                setNotice(null);
                noticeAction.run();
              }}
            >
              {noticeAction.label}
            </button>
          )}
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
      <div class="shell" ref={shell} data-cols={settings.columns}>
        {sharing && share ? (
          <SharedView
            share={share}
            saved={data.shared.some((s) => s.id === share.id)}
            columns={settings.columns}
            categories={categories}
            onOpen={onOpen}
            onFail={() => setFailed(true)}
          />
        ) : likesShown && likes && likeHandlers ? (
          <LikesView
            feed={likes.feed}
            columns={settings.columns}
            categories={categories}
            onOpen={onOpen}
            onMore={likes.more}
            onBack={likes.back}
            {...likeHandlers}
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
              <button class="mini" type="button" aria-label={t('share.copy')} title={t('share.copy')} onClick={(event) => shareCategory(mine, event.currentTarget)}>
                <ShareIcon />
              </button>
            )}
            {bookmarks.length > 0 && (
              <button class="mini" type="button" aria-label={t('ui.copyLinks')} title={t('ui.copyLinks')} onClick={copyLinks}>
                <LinkIcon />
              </button>
            )}
            {likes?.available && (
              <button class="tab-link" type="button" onClick={likes.open}>
                <LikeIcon />
                {t('ui.likes')}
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
                  {columns(pinned, 'pinned')}
                </section>
              )}
              {rest.length > 0 && <section class="section">{columns(rest, 'rest')}</section>}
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
