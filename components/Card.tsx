import { useEffect, useState } from 'preact/hooks';
import { getLocale, languageName, t } from '@/lib/i18n';
import type { Bookmark, Category, Tweet } from '@/lib/types';
import { cardMedia, formatCount, formatDate, segments } from '@/lib/ui/model';
import { BookmarkIcon, CheckIcon, EditIcon, FolderIcon, LinkIcon, LikeIcon, PinIcon, ReplyIcon, RepostIcon, TrashIcon, ViewsIcon } from './icons';
import { MediaStrip } from './Media';
import { CategoryIcon, CategoryMenu, Popover } from './Popover';

/** What the buttons under a post can do. */
export type PostHandlers = {
  onPin: (id: string, pinned: boolean) => void;
  /** Likes the post on X, or takes the like back. */
  onLike?: (id: string, liked: boolean) => void;
  /** Reposts the post on X, or takes the repost back. */
  onRepost?: (id: string, reposted: boolean) => void;
  /** Files the bookmark under a category, or takes it out of one. */
  onCategory: (id: string, categoryId: string, on: boolean) => void;
  /** Creates a category and files this bookmark under it. */
  onCreateCategory: (id: string, name: string) => void;
  /** Removes the bookmark from the archive altogether. */
  onRemove: (id: string) => void;
};

type ActionsProps = PostHandlers & {
  bookmark: Bookmark;
  categories: Category[];
  /** X's own page already has a bookmark button, and "Copy link" in its share menu, so ours are left out there. */
  withRemove?: boolean;
};

/** Copies text the old way, for when the clipboard API is refused (the page is not focused, or a policy blocks it). */
function copyByHand(text: string): boolean {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
  document.body.append(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

/** Puts the post's address on the clipboard, and shows a tick for a moment when it is there. */
function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const label = copied ? t('ui.linkCopied') : t('ui.copyLink');
  const copy = () =>
    void navigator.clipboard.writeText(url).then(
      () => setCopied(true),
      () => copyByHand(url) && setCopied(true),
    );
  return (
    <>
      <button class={copied ? 'icon active' : 'icon'} type="button" aria-label={label} title={label} onClick={copy}>
        {copied ? <CheckIcon /> : <LinkIcon />}
      </button>
      <span class="sr-only" role="status">
        {copied ? t('ui.linkCopied') : ''}
      </span>
    </>
  );
}

/** The buttons this extension adds under a post: categories, copy link, pin and remove. */
export function PostActions({ bookmark, categories, withRemove = true, onPin, onCategory, onCreateCategory, onRemove }: ActionsProps) {
  const mine = categories.filter((c) => bookmark.categoryIds.includes(c.id));
  const pinLabel = bookmark.pinned ? t('ui.unpin') : t('ui.pin');
  return (
    <div class="actions">
      <Popover label={t('ui.category')} align="up" tip="categorize" triggerClass={mine.length > 0 ? 'icon active' : 'icon'} trigger={<FolderIcon />}>
        {() => (
          <CategoryMenu
            categories={categories}
            current={bookmark.categoryIds}
            onToggle={(categoryId, on) => onCategory(bookmark.id, categoryId, on)}
            onCreate={(name) => onCreateCategory(bookmark.id, name)}
          />
        )}
      </Popover>
      {withRemove && <CopyLink key={bookmark.id} url={bookmark.url} />}
      <button class={bookmark.pinned ? 'icon active' : 'icon'} type="button" aria-pressed={bookmark.pinned} aria-label={pinLabel} title={pinLabel} data-tip="pin" onClick={() => onPin(bookmark.id, !bookmark.pinned)}>
        <PinIcon filled={bookmark.pinned} />
      </button>
      {withRemove && (
        <Popover label={t('ui.remove')} align="up" tip="remove" triggerClass="icon active" trigger={<BookmarkIcon filled />}>
          {(close) => (
            <>
              {mine.map((category) => (
                <button
                  key={category.id}
                  class="item"
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    close();
                    onCategory(bookmark.id, category.id, false);
                  }}
                >
                  <CategoryIcon icon={category.icon} />
                  <span class="item-label">{t('ui.removeFrom', { name: category.name })}</span>
                </button>
              ))}
              <button
                class="item danger"
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  onRemove(bookmark.id);
                }}
              >
                <TrashIcon />
                <span class="item-label">
                  {t('ui.removeEverywhere')}
                  <small>{t('ui.removeEverywhereNote')}</small>
                </span>
              </button>
            </>
          )}
        </Popover>
      )}
    </div>
  );
}

type Props = PostHandlers & {
  bookmark: Bookmark;
  categories: Category[];
  onTag: (tag: string) => void;
  /** Shows the given category. */
  onSelectCategory: (categoryId: string) => void;
  /** Opens a post on X without leaving the page. */
  onOpen: (url: string) => void;
  /** A post that is only shown (someone else's list): no filing, pinning or removing. */
  readOnly?: boolean;
  /**
   * False for a post that is not a bookmark (one of the user's likes): it can be
   * replied to, reposted and liked, but has no categories, tags or bookmark menu.
   */
  filing?: boolean;
};

const LONG_TEXT = 280;
/** Clicks on these do their own thing and must not open the post. */
const INTERACTIVE = 'a, button, input, video, .media, .pop, .foot';

/** Post text with links, mentions and hashtags made clickable. Always rendered as text, never as markup. */
function RichText({ text }: { text: string }) {
  return (
    <>
      {segments(text).map((part, i) =>
        part.kind === 'link' ? (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer">
            {part.text}
          </a>
        ) : (
          part.text
        ),
      )}
    </>
  );
}

type StatProps = { icon: preact.ComponentChildren; count: number | null; label: string; kind?: string; on?: 'liked' | 'reposted' | false | undefined; onClick?: (() => void) | undefined };

function Stat({ icon, count, label, kind, on, onClick }: StatProps) {
  if (count === null) return null;
  if (onClick)
    return (
      <button class="stat act" type="button" data-on={on || undefined} aria-pressed={Boolean(on)} title={label} aria-label={`${label}: ${count}`} onClick={onClick}>
        {icon}
        <span>{formatCount(count, getLocale())}</span>
      </button>
    );
  return (
    <span class={kind ? `stat ${kind}` : 'stat'} data-on={on || undefined} title={label} aria-label={`${label}: ${count}`}>
      {icon}
      <span>{formatCount(count, getLocale())}</span>
    </span>
  );
}

function Quoted({ tweet, onOpen }: { tweet: Tweet; onOpen: (url: string) => void }) {
  return (
    <a
      class="quoted"
      href={tweet.url}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        onOpen(tweet.url);
      }}
    >
      <div class="who small">
        {tweet.author.avatarUrl && <img src={tweet.author.avatarUrl} alt="" loading="lazy" decoding="async" />}
        <b>{tweet.author.name}</b>
        <span>@{tweet.author.handle}</span>
      </div>
      {tweet.text && <p class="text clamp3">{tweet.text}</p>}
    </a>
  );
}

export function Card({ bookmark, categories, onTag, onSelectCategory, onOpen, readOnly = false, filing = true, ...handlers }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [original, setOriginal] = useState(false);

  const media = cardMedia(bookmark);
  const translation = bookmark.translation;
  const text = translation && !original ? translation.text : bookmark.text;
  const long = text.length > LONG_TEXT || text.split('\n').length > 8;
  const mine = categories.filter((c) => bookmark.categoryIds.includes(c.id));
  const stats = bookmark.stats;

  const open = (event: MouseEvent) => {
    // The path as it was at the click: a button may already have swapped its icon (the sound
    // button does), and the icon that was clicked is no longer inside the button.
    const card = event.currentTarget as Element;
    for (const node of event.composedPath()) {
      if (node === card) break;
      if (node instanceof Element && node.matches(INTERACTIVE)) return;
    }
    // Selecting text is not a click on the post.
    const selection = (event.currentTarget as Element).getRootNode() as ShadowRoot | Document;
    if ('getSelection' in selection && String(selection.getSelection?.() ?? '') !== '') return;
    onOpen(bookmark.url);
  };

  return (
    <article class="card" onClick={open}>
      {bookmark.incomplete ? (
        <p class="note">{t('ui.incomplete')}</p>
      ) : (
        <>
          <header class="who" data-tip="open">
            {bookmark.author.avatarUrl && <img src={bookmark.author.avatarUrl} alt="" loading="lazy" decoding="async" />}
            <div class="names">
              <b>{bookmark.author.name}</b>
              <span>
                @{bookmark.author.handle}
                {bookmark.createdAt > 0 && ` · ${formatDate(bookmark.createdAt, getLocale())}`}
              </span>
            </div>
          </header>
          {translation && (
            <p class="note">
              {original ? '' : `${t('ui.translatedFrom', { lang: languageName(translation.from) })} · `}
              <button class="link" type="button" onClick={() => setOriginal(!original)}>
                {original ? t('ui.showTranslation') : t('ui.showOriginal')}
              </button>
            </p>
          )}
          {text && (
            <p class={long && !expanded ? 'text clamp' : 'text'}>
              <RichText text={text} />
            </p>
          )}
          {long && (
            <button class="link" type="button" onClick={() => setExpanded(!expanded)}>
              {expanded ? t('ui.showLess') : t('ui.showMore')}
            </button>
          )}
        </>
      )}

      <MediaStrip media={media} />
      {bookmark.quoted && <Quoted tweet={bookmark.quoted} onOpen={onOpen} />}
      {bookmark.removedOnX && <p class="note">{t('ui.removedOnX')}</p>}

      {!readOnly && filing && (mine.length > 0 || bookmark.tags.length > 0) && (
        <div class="tags">
          {mine.map((category) => (
            <button key={category.id} class="label" type="button" onClick={() => onSelectCategory(category.id)}>
              <CategoryIcon icon={category.icon} />
              <span>{category.name}</span>
            </button>
          ))}
          {bookmark.tags.map((tag) => (
            <button key={tag} class="tag" type="button" onClick={() => onTag(tag)}>
              #{tag}
            </button>
          ))}
        </div>
      )}

      <footer class="foot">
        {stats && (
          <div class="stats">
            <Stat
              icon={<ReplyIcon />}
              count={stats.replies}
              label={readOnly ? t('ui.replies') : t('ui.reply')}
              onClick={readOnly ? undefined : () => onOpen(`https://x.com/intent/post?in_reply_to=${bookmark.id}`)}
            />
            {readOnly || !handlers.onRepost ? (
              <Stat icon={<RepostIcon />} count={stats.reposts} label={t('ui.reposts')} on={stats.reposted && 'reposted'} />
            ) : (
              <Popover
                label={`${t('ui.reposts')}: ${stats.reposts}`}
                triggerClass="stat act"
                on={stats.reposted ? 'reposted' : undefined}
                trigger={
                  <>
                    <RepostIcon />
                    <span>{formatCount(stats.reposts, getLocale())}</span>
                  </>
                }
              >
                {(close) => (
                  <>
                    <button
                      class="item"
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        close();
                        handlers.onRepost?.(bookmark.id, !stats.reposted);
                      }}
                    >
                      <RepostIcon />
                      <span class="item-label wrap">{stats.reposted ? t('ui.undoRepost') : t('ui.repost')}</span>
                    </button>
                    <button
                      class="item"
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        close();
                        onOpen(`https://x.com/intent/post?url=${encodeURIComponent(bookmark.url)}`);
                      }}
                    >
                      <EditIcon />
                      <span class="item-label wrap">{t('ui.quote')}</span>
                    </button>
                  </>
                )}
              </Popover>
            )}
            <Stat
              icon={<LikeIcon />}
              count={stats.likes}
              label={readOnly || !handlers.onLike ? t('ui.likes') : stats.liked ? t('ui.unlike') : t('ui.like')}
              on={stats.liked && 'liked'}
              onClick={readOnly || !handlers.onLike ? undefined : () => handlers.onLike?.(bookmark.id, !stats.liked)}
            />
            <Stat icon={<ViewsIcon />} count={stats.views} label={t('ui.views')} kind="views" />
          </div>
        )}
        {!readOnly && filing && <PostActions bookmark={bookmark} categories={categories} {...handlers} />}
      </footer>
    </article>
  );
}
