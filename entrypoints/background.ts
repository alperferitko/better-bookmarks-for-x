import { isAccountId, knownAccounts, servedAccount, withAccount } from '@/lib/account';
import { createTagger } from '@/lib/ai/tagger';
import { api } from '@/lib/api';
import { handleCapture } from '@/lib/capture';
import { BOOKMARKS_URL, findXTab, isOnBookmarks } from '@/lib/open-bookmarks';
import { onFiling, subscribe } from '@/lib/repo';
import { CAPTURE_TYPE, CHANGED_TYPE, createRpcHandler, INJECT_QUICK_TYPE, INJECT_UI_TYPE, isTrustedSender, TAG_TYPE } from '@/lib/rpc';
import type { CaptureEvent } from '@/lib/types';
import { forgetShortLinks } from '@/lib/shared';
import { syncCategories } from '@/lib/sync/run';
import { accountOfKey } from '@/lib/sync/state';
import { feedbackUrl, REPO_URL } from '@/lib/links';
import { reloadIfRebuilt } from '@/lib/dev-reload';

/** A text from _locales; the generated types only know the built-in ones. */
const message = (key: string): string => (browser.i18n.getMessage as (key: string) => string)(key);

const X_TABS = ['*://x.com/*', '*://twitter.com/*'];
/** Changes come in bursts (filing several posts, a page of captures); sync waits for the burst to end. */
const SYNC_WAIT_MS = 3000;
/** How long writes are gathered before the open tabs are told about them. */
const ANNOUNCE_MS = 250;

export default defineBackground(() => {
  void forgetShortLinks().catch(() => {});
  // Right-clicking the toolbar icon: a way to tell the developer something, and the source code.
  browser.runtime.onInstalled.addListener(() => {
    void browser.contextMenus.removeAll().then(() => {
      browser.contextMenus.create({ id: 'feedback', title: message('menu_feedback'), contexts: ['action'] });
      browser.contextMenus.create({ id: 'source', title: message('menu_source'), contexts: ['action'] });
    });
  });
  browser.contextMenus.onClicked.addListener((info) => {
    if (info.menuItemId === 'feedback') void browser.tabs.create({ url: feedbackUrl(browser.runtime.getManifest().version, browser.i18n.getUILanguage()) });
    if (info.menuItemId === 'source') void browser.tabs.create({ url: REPO_URL });
  });
  // The toolbar icon has no popup: it takes the user to their bookmarks on X.
  browser.action.onClicked.addListener(async () => {
    const tabs = await browser.tabs.query({ url: X_TABS });
    const id = findXTab(tabs);
    if (id === null) {
      await browser.tabs.create({ url: BOOKMARKS_URL });
      return;
    }
    const tab = tabs.find((t) => t.id === id);
    // A tab already on the new client's History page is left there, not sent through the old address again.
    const onBookmarks = isOnBookmarks(tab?.url);
    await browser.tabs.update(id, onBookmarks ? { active: true } : { active: true, url: BOOKMARKS_URL });
    if (tab?.windowId !== undefined) await browser.windows.update(tab.windowId, { focused: true });
  });

  // A development copy picks up a newer build in its folder by itself (see lib/dev-reload.ts).
  const checkBuild = () => void reloadIfRebuilt().catch(() => {});
  checkBuild();
  browser.tabs.onActivated.addListener(checkBuild);

  const rpc = createRpcHandler(api, browser.runtime.id, withAccount);
  const tagger = createTagger(withAccount);
  const tag = (account: unknown) => {
    if (isAccountId(account)) void tagger.start(account).catch((error) => console.error('[bbx] tagging failed', error));
  };

  // Categories travel to the user's other computers through Chrome's own sync.
  const sync = (account: unknown): Promise<void> =>
    isAccountId(account) ? withAccount(account, () => syncCategories(account)).catch((error) => console.error('[bbx] sync failed', error)) : Promise.resolve();
  const syncTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const syncSoon = (account: string | null) => {
    if (!isAccountId(account)) return;
    clearTimeout(syncTimers.get(account));
    syncTimers.set(
      account,
      setTimeout(() => {
        syncTimers.delete(account);
        void sync(account);
      }, SYNC_WAIT_MS),
    );
  };
  const syncAll = () => void knownAccounts().then((accounts) => accounts.forEach(syncSoon));
  browser.runtime.onStartup.addListener(syncAll);
  browser.runtime.onInstalled.addListener(syncAll);
  // Only a change to the categories or to where posts are filed has anything to sync.
  onFiling(() => syncSoon(servedAccount()));

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    checkBuild();
    const call = rpc(message, sender);
    if (call) {
      call.then(sendResponse);
      return true; // answered asynchronously
    }
    if (typeof message !== 'object' || message === null || !isTrustedSender(sender, browser.runtime.id)) return;
    const { type } = message as { type?: unknown };

    if (type === CAPTURE_TYPE) {
      // Captured bookmarks go to the archive of the account they were seen under, or nowhere.
      const { event, account } = message as { event: CaptureEvent; account?: unknown };
      void withAccount(account, () => handleCapture(event))
        .then(async ({ added }) => {
          if (added.length === 0) return;
          // New posts take how they were filed on the user's other computers first; what is left
          // is tagged and filed by the AI service the user connected, if any.
          await sync(account);
          tag(account);
        })
        .catch((error) => console.error('[bbx] capture failed', error));
      return;
    }
    // The interface asks for tagging to start or carry on (after setup, or when it finds work left).
    if (type === TAG_TYPE) {
      const { account } = message as { account?: unknown };
      void sync(account).then(() => tag(account));
      return;
    }
    // The grid is only loaded into a tab once the user opens their bookmarks.
    if (type === INJECT_UI_TYPE && sender.tab?.id !== undefined) {
      void browser.scripting
        .executeScript({ target: { tabId: sender.tab.id }, files: ['/content-scripts/ui.js'] })
        .catch((error) => console.error('[bbx] could not load the interface', error));
      return;
    }
    // The small "add to a category" window is loaded the first time the user bookmarks a post.
    if (type === INJECT_QUICK_TYPE && sender.tab?.id !== undefined) {
      browser.scripting
        .executeScript({ target: { tabId: sender.tab.id }, files: ['/content-scripts/quick.js'] })
        .then(
          () => sendResponse(true),
          (error) => {
            console.error('[bbx] could not load the quick window', error);
            sendResponse(false);
          },
        );
      return true; // answered asynchronously
    }
  });

  // Tell every open X tab when the archive or the settings change so the view stays current.
  // Writes come in bursts (a page of captures, a batch of AI answers, one post at a time):
  // the tabs hear once per burst, not once per write.
  let pending = new Set<string>();
  let announceTimer: ReturnType<typeof setTimeout> | undefined;
  const announce = (tables: string[]) => {
    for (const table of tables) pending.add(table);
    if (announceTimer !== undefined) return;
    announceTimer = setTimeout(() => {
      announceTimer = undefined;
      const changed = [...pending];
      pending = new Set();
      void browser.tabs.query({ url: X_TABS }).then((tabs) => {
        for (const tab of tabs) {
          if (tab.id !== undefined) browser.tabs.sendMessage(tab.id, { type: CHANGED_TYPE, tables: changed }).catch(() => {});
        }
      });
    }, ANNOUNCE_MS);
  };
  subscribe(announce);
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && 'settings' in changes) {
      announce(['settings']);
      const { oldValue, newValue } = changes.settings as { oldValue?: { syncCategories?: boolean }; newValue?: { syncCategories?: boolean } };
      if (newValue?.syncCategories !== false && oldValue?.syncCategories === false) syncAll();
    }
    // Another computer changed the categories.
    if (area === 'sync') {
      void knownAccounts().then((known) => {
        for (const account of new Set(Object.keys(changes).map(accountOfKey))) if (account && known.includes(account)) syncSoon(account);
      });
    }
  });

  // What is stored (the API key among it) can only be read by the background,
  // not by the scripts that run inside x.com pages.
  void browser.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => {});
});
