import {
  counts,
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
  setPinned,
  setTags,
} from './repo';
import { handleCapture } from './capture';
import { getSettings, setSettings, type Settings } from './settings';
import type { Category } from './types';
import { cardMedia } from './ui/model';

/** Everything the interface on x.com is allowed to ask the background to do. */
export const api = {
  listBookmarks,
  listCategories,
  counts,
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
  async getSettings(): Promise<Omit<Settings, 'apiKey'> & { hasApiKey: boolean }> {
    const { apiKey, ...rest } = await getSettings();
    return { ...rest, hasApiKey: Boolean(apiKey) };
  },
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
      categories: categories.map((c) => (thumbs.has(c.id) ? { ...c, thumb: thumbs.get(c.id)! } : c)),
      categoryIds: all.find((b) => b.id === tweetId)?.categoryIds ?? [],
    };
  },
  /** Files a post that was just bookmarked on X, even if its content has not reached the archive yet. */
  async assignCategory(tweetId: string, categoryId: string): Promise<void> {
    await handleCapture({ kind: 'assign', tweetId, categoryId });
  },
};

export type RafApi = typeof api;
