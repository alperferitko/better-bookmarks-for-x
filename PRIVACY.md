# Privacy Policy — Better Bookmarks for X

Last updated: 22 November 2026 · [Türkçe](PRIVACY.tr.md)

Better Bookmarks for X is a browser extension that adds categories, pinning and
columns to the bookmarks page of x.com. This page says, in plain words, what
happens to your data.

## The short version

- **Everything stays in your browser.** There is no server for your bookmarks.
  The developer receives no bookmarks, no account details, no usage
  statistics and no error reports. The single exception is a category you
  choose to share with a short link, described below.
- **No login details are ever asked for.** The extension never asks for, reads
  or stores your X password, and it does not copy your X session or access
  tokens anywhere.
- **No AI service is ever used behind your back.** Automatic sorting is off
  until you connect a service yourself with your own API key. Without that, not
  a single bookmark leaves your browser.
- **Nothing is shared with anyone**, sold, or used for advertising or analytics.

## What the extension stores, and where

All of this is kept in your browser's own storage on your device:

| What | Why |
| --- | --- |
| A copy of your bookmarks (post text, author name and handle, media addresses, counts, dates) | To show, sort, pin and file them |
| Your categories, tags, pins and ordering | The features you use |
| Your settings | Layout, language, sound level and so on |
| Your AI API key, if you enter one | To call the AI service you chose |
| The numeric ID of each X account you use | To keep each account's bookmarks apart |
| Shared categories you saved, and the public posts in them | To show them again without asking X each time |

The copy of your bookmarks is made by reading the bookmark pages X itself sends
to your browser while you are on x.com. The one-time "import all" step simply
scrolls X's own list for you so that X sends all of those pages.

Removing the extension deletes all of it. You can also clear it from your
browser's settings for extensions at any time.

## What leaves your browser

Only the following can, and each only as the direct result of something you do:

1. **Removing a bookmark "completely".** When you choose this, the extension
   asks X to remove that bookmark, from your own x.com page, exactly as X's own
   bookmark button would. That request goes to X and nowhere else.

   **Liking a post, or taking a like back.** Pressing the heart under a post
   does the same: it presses X's own like button, or sends X the request that
   button would send. Reposting, or taking a repost back, works the same way.
   These requests go to X and nowhere else.
2. **Automatic sorting with AI, if you switch it on.** For each bookmark that
   has not been sorted yet, the following is sent **directly from your browser
   to the AI service you chose** (Anthropic, OpenAI, Google, or an address you
   enter yourself): the post's text (at most 600 characters), the author's
   display name, the names of your categories and your interface language. Your
   API key accompanies the request so the service can identify your own account
   with it. Nothing else is sent: not your X account, not your other bookmarks'
   metadata, not media.

   Posts that X itself marks as sensitive (adult) content are **never sent** to
   the AI service. They are placed in a category named "NSFW" inside your
   browser instead. If the AI service flags another post as adult content, it
   is filed in that same category.

   The AI service is a third party that you choose and with which you have your
   own agreement. It handles what it receives under its own terms and privacy
   policy, and may process it in another country. Please read them before
   connecting it. You can switch automatic sorting off, or delete your key, at
   any time in the extension's settings.

   The service applies its own rules to what it receives. Depending on what
   you have bookmarked, it may refuse posts, or limit or suspend your key or
   account. That is a matter between you and the service you chose; this
   extension and its developer have no part in it and accept no responsibility
   for it.

3. **Sharing a category.** A shared category consists of its name, its emoji,
   your X handle and display name, and the IDs of the posts in it, as they are
   at that moment. Your other categories and bookmarks are never part of it.
   There are two kinds of link, and you choose which one to copy:

   - **A short link** stores that list on the project's small service (a
     Cloudflare Worker; its code is in the `server` folder of the project) and
     carries only an ID. This is the one case in which something you made is
     uploaded. Anyone who has the link can read the list. It is stored as it
     was when you shared it and is not updated afterwards. The service keeps no
     account, sets no cookie and keeps no logs of its own; Cloudflare, as its
     host, processes the request like any web host does. A key to remove the
     list again is kept in your browser: the extension's settings list the
     short links you made, each with a button that removes it. A removed link
     stops working at once; its list is kept aside for 14 days, in which you
     can restore it from the settings, and is then deleted for good. When you
     share a category again after changing it, the earlier link keeps working
     and its list is deleted once nobody has opened it for 14 days.
   - **A long link** contains the whole list in the link itself and is not
     uploaded anywhere: it goes only where you paste it. It is always available
     from the category's menu.

4. **Opening a category someone shared.** To show its posts, the extension asks
   X's public "embedded post" service (cdn.syndication.twimg.com) for each
   post by its ID. These requests carry no cookies and no login. If the link
   is a short one, the list is first read from the project's service by its ID. The posts are
   shown to you and are not added to your bookmarks; saving the category keeps
   only its link in your list.

The extension contains no analytics, no tracking, no advertising and no remote
code.

## Permissions, and what they are for

- **Access to x.com and twitter.com**: to add the interface to the bookmarks
  page and to read the bookmark pages X sends to your browser.
- **Access to cdn.syndication.twimg.com**: X's public service for embedded
  posts, used only to show the posts of a category someone shared with you.
- **The project's short-link service**: contacted only when you copy a short
  link or open one. No permission is requested for it.
- **Storage**: to keep the archive and settings described above on your device.
- **Scripting**: to load the interface only when you open your bookmarks,
  instead of on every page.

## Your rights (GDPR, UK GDPR, KVKK, CCPA and similar laws)

Apart from a category you choose to share with a short link, the developer
never receives or holds any of your data. For everything else the developer
is not a controller or processor of your personal data and has nothing to
provide, correct, export or delete on your behalf. The data is on your device,
under your control: you can view it in the extension, and delete it by removing
the extension or clearing its data.

A category shared with a short link is stored on the project's service until
it is removed (deleted for good 14 days later), or, for an earlier version of
a category you shared again, until nobody has opened it for 14 days. You can
remove it yourself from the extension's settings; if
you no longer have the browser it was made in, contact the developer with its
link.

If you connect an AI service, your rights regarding what that service receives
are exercised with that service, under its own policy.

The extension is not directed at children and collects nothing from anyone.

## Changes

If a future version changes any of the above, this page will be updated and the
change described in the release notes before it takes effect.

## Contact

Questions about this policy: open an issue on the project's GitHub page, or
contact the developer through the GitHub account **alperferitko**.

---

Better Bookmarks for X is an independent project. It is not affiliated with,
endorsed by or sponsored by X Corp.
