import { isAccountId, withAccount } from '@/lib/account';
import { createTagger } from '@/lib/ai/tagger';
import { api } from '@/lib/api';
import { handleCapture } from '@/lib/capture';
import { BOOKMARKS_URL, findXTab, isOnBookmarks } from '@/lib/open-bookmarks';
import { subscribe } from '@/lib/repo';
import { CAPTURE_TYPE, CHANGED_TYPE, createRpcHandler, INJECT_QUICK_TYPE, INJECT_UI_TYPE, isTrustedSender, OPEN_ARCHIVE_TYPE, TAG_TYPE } from '@/lib/rpc';
import type { CaptureEvent } from '@/lib/types';
import { forgetShortLinks } from '@/lib/shared';
import { feedbackUrl, REPO_URL } from '@/lib/links';

/** A text from _locales; the generated types only know the built-in ones. */
const message = (key: string): string => (browser.i18n.getMessage as (key: string) => string)(key);

const X_TABS = ['*://x.com/*', '*://twitter.com/*'];

/** The archive page: the user's categories and posts, read from the extension's own storage, without x.com. */
const openArchive = () => browser.tabs.create({ url: (browser.runtime.getURL as (path: string) => string)('/archive.html') });

export default defineBackground(() => {
  void forgetShortLinks().catch(() => {});
  // Right-clicking the toolbar icon: a way to tell the developer something, and the source code.
  browser.runtime.onInstalled.addListener(() => {
    void browser.contextMenus.removeAll().then(() => {
      browser.contextMenus.create({ id: 'archive', title: message('menu_archive'), contexts: ['action'] });
      browser.contextMenus.create({ id: 'feedback', title: message('menu_feedback'), contexts: ['action'] });
      browser.contextMenus.create({ id: 'source', title: message('menu_source'), contexts: ['action'] });
    });
  });
  browser.contextMenus.onClicked.addListener((info) => {
    if (info.menuItemId === 'archive') void openArchive();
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

  const rpc = createRpcHandler(api, browser.runtime.id, withAccount);
  const tagger = createTagger(withAccount);
  const tag = (account: unknown) => {
    if (isAccountId(account)) void tagger.start(account).catch((error) => console.error('[bbx] tagging failed', error));
  };

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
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
        .then(({ added }) => {
          // New posts are tagged and filed by the AI service the user connected, if any.
          if (added.length > 0) tag(account);
        })
        .catch((error) => console.error('[bbx] capture failed', error));
      return;
    }
    // The interface asks for tagging to start or carry on (after setup, or when it finds work left).
    if (type === TAG_TYPE) {
      tag((message as { account?: unknown }).account);
      return;
    }
    // From the view on x.com, or from the notice shown when X's page could not be understood.
    if (type === OPEN_ARCHIVE_TYPE) {
      void openArchive();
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

  // Tell every open X tab, and the archive page if it is open, when the archive or the settings change so the view stays current.
  const announce = (tables: string[]) => {
    try {
      void browser.runtime.sendMessage({ type: CHANGED_TYPE, tables }).catch(() => {});
    } catch {
      // No extension page is open.
    }
    void browser.tabs.query({ url: X_TABS }).then((tabs) => {
      for (const tab of tabs) {
        if (tab.id !== undefined) browser.tabs.sendMessage(tab.id, { type: CHANGED_TYPE, tables }).catch(() => {});
      }
    });
  };
  subscribe(announce);
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && 'settings' in changes) announce(['settings']);
  });

  // What is stored (the API key among it) can only be read by the background,
  // not by the scripts that run inside x.com pages.
  void browser.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => {});
});
