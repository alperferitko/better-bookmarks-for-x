import {
  counts,
  pruneEmptyCategories,
  createCategory,
  deleteBookmark,
  deleteCategory,
  listBookmarks,
  listCategories,
  addToCategory,
  removeFromCategory,
  renameCategory,
  setCategoryIcon,
  reorder,
  reorderCategory,
  setLiked,
  setReposted,
  setPinned,
  setTags,
  tagProgress,
} from './repo';
import { isConnected, testConnection } from './ai/tagger';
import { handleCapture } from './capture';
import { getSettings, setSettings, type Settings } from './settings';
import { listShared, makeShortLink, myLinks, readShare, removeMyLink, restoreMyLink, removeShared, saveShared, sharedPosts } from './shared';
import { SHARE_SERVICE } from './short';
import { LOCALE_FILES } from './i18n';
import type { Category } from './types';
import { cardMedia } from './ui/model';

/** Everything the interface on x.com is allowed to ask the background to do. */
export const api = {
  listBookmarks,
  listCategories,
  /** The numbers beside each category. Empty categories left from before are closed first. */
  async counts() {
    await pruneEmptyCategories();
    return counts();
  },
  addToCategory,
  removeFromCategory,
  reorder,
  setPinned,
  setTags,
  deleteBookmark,
  createCategory,
  renameCategory,
  setCategoryIcon,
  deleteCategory,
  reorderCategory,
  /** Settings for the interface. The API key itself never leaves the background. */
  async getSettings(): Promise<Omit<Settings, 'apiKey'> & { hasApiKey: boolean; aiConnected: boolean }> {
    const settings = await getSettings();
    const { apiKey, ...rest } = settings;
    return { ...rest, hasApiKey: Boolean(apiKey), aiConnected: isConnected(settings) };
  },
  tagProgress,
  setLiked,
  setReposted,
  listShared,
  /** What a share link holds, whether it carries its list or only an id. */
  readShare,
  /** Stores a category on the project's service and gives its short link, or null. */
  makeShortLink,
  /** The short links made in this browser. */
  myLinks,
  /** Deletes the list behind one of them from the service. */
  removeMyLink,
  /** Brings a removed one back while the service still has it. */
  restoreMyLink,
  /** Whether this build can make short links at all. */
  shortLinks: async () => SHARE_SERVICE,
  saveShared,
  removeShared,
  /** The content of up to twenty posts of a shared category. */
  sharedPosts: (ids: string[]) => sharedPosts(ids),
  /** The interface text of one language, from the extension's own files. */
  async messages(code: string): Promise<Record<string, unknown>> {
    if (!(LOCALE_FILES as readonly string[]).includes(code)) throw new Error('Unknown language');
    const url = (browser.runtime.getURL as (path: string) => string)(`/i18n/${code}.json`);
    return (await (await fetch(url)).json()) as Record<string, unknown>;
  },
  /** Tries the AI connection with one tiny request. */
  testAi: () => testConnection(),
  setSettings,
  /** Everything the small window shown after bookmarking a post needs, in one call. */
  async quickState(tweetId: string): Promise<{ enabled: boolean; categories: (Category & { thumb?: string })[]; categoryIds: string[] }> {
    const [settings, categories, all] = await Promise.all([getSettings(), listCategories(), listBookmarks()]);
    // A category without an icon shows the picture of its top post.
    const thumbs = new Map<string, string>();
    for (const bookmark of [...all].sort((a, b) => a.order - b.order)) {
      const url = cardMedia(bookmark)[0]?.previewUrl;
      if (url) for (const id of bookmark.categoryIds) if (!thumbs.has(id)) thumbs.set(id, url);
    }
    return {
      enabled: settings.quickToast,
      // The one used or made last first: that is usually where the next post goes too.
      categories: categories
        .map((c) => (thumbs.has(c.id) ? { ...c, thumb: thumbs.get(c.id)! } : c))
        .sort((a, b) => (b.usedAt ?? b.createdAt) - (a.usedAt ?? a.createdAt)),
      categoryIds: all.find((b) => b.id === tweetId)?.categoryIds ?? [],
    };
  },
  /** Files a post that was just bookmarked on X, even if its content has not reached the archive yet. */
  async assignCategory(tweetId: string, categoryId: string): Promise<void> {
    await handleCapture({ kind: 'assign', tweetId, categoryId });
  },
};

export type RafApi = typeof api;
