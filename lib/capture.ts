import { browser } from 'wxt/browser';
import { db } from './db';
import { addIncomplete, bumpCategory, createCategory, deleteBookmark, listCategories, addToCategory, setThread, upsertBookmarks } from './repo';
import { setSettings } from './settings';
import type { CaptureEvent, Tweet } from './types';

const PENDING_KEY = 'pendingAssign';

type Pending = Record<string, string[]>;

// A category picked on X can arrive before the bookmark itself; it waits here.
// Session storage survives the service worker being suspended.
async function readPending(): Promise<Pending> {
  return ((await browser.storage.session.get(PENDING_KEY))[PENDING_KEY] as Pending | undefined) ?? {};
}

async function categoryExists(id: string): Promise<boolean> {
  return (await db.categories.get(id)) !== undefined;
}

async function applyPending(ids: string[]): Promise<void> {
  const pending = await readPending();
  let used = false;
  for (const id of ids) {
    const categoryIds = pending[id];
    if (categoryIds === undefined) continue;
    delete pending[id];
    used = true;
    for (const categoryId of categoryIds) if (await categoryExists(categoryId)) await addToCategory([id], categoryId, 'manual');
  }
  if (used) await browser.storage.session.set({ [PENDING_KEY]: pending });
}

async function categoryForFolder(folderId: string | undefined): Promise<string | undefined> {
  if (folderId === undefined) return undefined;
  return (await listCategories()).find((c) => c.xFolderId === folderId)?.id;
}

/** Saves tweets and reports the ones whose content is new, so they can be tagged. */
async function save(tweets: Tweet[], position: 'top' | 'bottom' | 'list', folderId: string | undefined, revive = false, first = false): Promise<string[]> {
  const ids = tweets.map((t) => t.id);
  const wereIncomplete = (await db.bookmarks.bulkGet(ids)).filter((b) => b?.incomplete).map((b) => b!.id);
  const categoryId = await categoryForFolder(folderId);
  const { added } = await upsertBookmarks(tweets, { position, first, revive, ...(categoryId === undefined ? {} : { categoryId }) });
  await applyPending(ids);
  return [...added, ...wereIncomplete];
}

/** Applies one capture event to the archive. Returns the bookmarks that now have new content. */
export async function handleCapture(event: CaptureEvent): Promise<{ added: string[] }> {
  switch (event.kind) {
    case 'bookmarks':
      // Placed where X lists them: a bookmark made on the phone shows up on top, not at the end.
      if (event.first === undefined) return { added: await save(event.tweets, 'bottom', event.folderId) };
      return { added: await save(event.tweets, 'list', event.folderId, false, event.first) };

    case 'created':
      // The user just bookmarked it on X: that also undoes an earlier delete here.
      if (event.tweet) return { added: [...new Set(await save([event.tweet], 'top', event.folderId, true))] };
      await addIncomplete(event.tweetId);
      {
        const categoryId = await categoryForFolder(event.folderId);
        if (categoryId !== undefined) await addToCategory([event.tweetId], categoryId, 'manual');
      }
      await applyPending([event.tweetId]);
      return { added: [] };

    case 'deleted':
      // Taken off X's bookmarks: it leaves every category too. Bookmarking it again on X brings it back.
      await deleteBookmark(event.tweetId);
      return { added: [] };

    case 'folders':
      for (const folder of event.folders) {
        try {
          await createCategory(folder.name, folder.id);
        } catch {
          // A folder with an unusable name is simply not mirrored.
        }
      }
      return { added: [] };

    case 'thread':
      await setThread(event.tweetId, event.thread);
      return { added: [] };

    case 'assign':
      if (!(await categoryExists(event.categoryId))) return { added: [] };
      await bumpCategory(event.categoryId);
      if (await db.bookmarks.get(event.tweetId)) await addToCategory([event.tweetId], event.categoryId, 'manual');
      else {
        const pending = await readPending();
        await browser.storage.session.set({ [PENDING_KEY]: { ...pending, [event.tweetId]: [...new Set([...(pending[event.tweetId] ?? []), event.categoryId])] } });
      }
      return { added: [] };

    case 'health':
      if (event.ok) await setSettings({ lastCaptureOk: Date.now() });
      // A rate limit is X saying "slow down", not a sign that its format changed.
      else if (event.status === 200) await setSettings({ lastCaptureError: Date.now() });
      return { added: [] };
  }
}
