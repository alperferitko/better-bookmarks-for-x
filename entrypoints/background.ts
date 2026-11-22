import { withAccount } from '@/lib/account';
import { api } from '@/lib/api';
import { handleCapture } from '@/lib/capture';
import { BOOKMARKS_URL, findXTab } from '@/lib/open-bookmarks';
import { subscribe } from '@/lib/repo';
import { CAPTURE_TYPE, CHANGED_TYPE, createRpcHandler, INJECT_QUICK_TYPE, INJECT_UI_TYPE, isTrustedSender } from '@/lib/rpc';
import type { CaptureEvent } from '@/lib/types';

const X_TABS = ['*://x.com/*', '*://twitter.com/*'];

export default defineBackground(() => {
  // The toolbar icon has no popup: it takes the user to their bookmarks on X.
  browser.action.onClicked.addListener(async () => {
    const tabs = await browser.tabs.query({ url: X_TABS });
    const id = findXTab(tabs);
    if (id === null) {
      await browser.tabs.create({ url: BOOKMARKS_URL });
      return;
    }
    const tab = tabs.find((t) => t.id === id);
    const onBookmarks = tab?.url ? new URL(tab.url).pathname.startsWith('/i/bookmarks') : false;
    await browser.tabs.update(id, onBookmarks ? { active: true } : { active: true, url: BOOKMARKS_URL });
    if (tab?.windowId !== undefined) await browser.windows.update(tab.windowId, { focused: true });
  });

  const rpc = createRpcHandler(api, browser.runtime.id, withAccount);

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
      void withAccount(account, () => handleCapture(event)).catch((error) => console.error('[raf] capture failed', error));
      return;
    }
    // The grid is only loaded into a tab once the user opens their bookmarks.
    if (type === INJECT_UI_TYPE && sender.tab?.id !== undefined) {
      void browser.scripting
        .executeScript({ target: { tabId: sender.tab.id }, files: ['/content-scripts/ui.js'] })
        .catch((error) => console.error('[raf] could not load the interface', error));
      return;
    }
    // The small "add to a category" window is loaded the first time the user bookmarks a post.
    if (type === INJECT_QUICK_TYPE && sender.tab?.id !== undefined) {
      browser.scripting
        .executeScript({ target: { tabId: sender.tab.id }, files: ['/content-scripts/quick.js'] })
        .then(
          () => sendResponse(true),
          (error) => {
            console.error('[raf] could not load the quick window', error);
            sendResponse(false);
          },
        );
      return true; // answered asynchronously
    }
  });

  // Tell every open X tab when the archive changes so the grid stays current.
  subscribe((tables) => {
    void browser.tabs.query({ url: X_TABS }).then((tabs) => {
      for (const tab of tabs) {
        if (tab.id !== undefined) browser.tabs.sendMessage(tab.id, { type: CHANGED_TYPE, tables }).catch(() => {});
      }
    });
  });
});
