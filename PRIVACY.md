# Privacy Policy — Better Bookmarks for X

Last updated: 14 December 2026

Better Bookmarks for X is a browser extension that adds categories, pinning and
columns to the bookmarks page of x.com. This page says, in plain words, what
happens to your data.

## The short version

- **Your bookmarks stay in your browser.** There is no server for your bookmarks.
  The developer receives no bookmarks, no account details, no usage
  statistics and no error reports, and has no server of any kind.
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

**Your categories on your other computers.** So that a post you file on one
computer is filed on the others too, the extension keeps a small copy of your
categories in Chrome's own sync storage: the category names, their emoji and
order, and the IDs of the posts in each. Chrome copies it to the other Chrome
browsers signed in to the same Google account, as it does with your extension
settings; it is held in your Google account under Google's terms, and if you
are not signed in to Chrome it stays on this computer. Post contents, pictures
you chose as icons, your settings and your AI key are never in it. You can turn
this off in the extension's settings ("Keep categories the same on my other
computers").

**Backups.** If you save a backup from the settings, the extension hands you a
file with your archive, categories, pins, tags and saved shared lists. It is an
ordinary file on your device, kept wherever you put it; removing the extension
does not delete it. Settings and your AI key are never in it. Restoring a
backup reads the file you choose and only adds to what is in the extension.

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
   The link contains that whole list in itself, after the `#`, which
   browsers never send to a server: it is not uploaded anywhere and goes only
   where you paste it. Anyone who has the link can read the list. It is the
   list as it was when you copied it and is not updated afterwards. Because the
   list travels inside it, the link is long: about 11 characters for each post.

4. **Opening a category someone shared.** To show its posts, the extension asks
   X's public "embedded post" service (cdn.syndication.twimg.com) for each
   post by its ID. These requests carry no cookies and no login. The posts are
   shown to you and are not added to your bookmarks; saving the category keeps
   only its link in your list.

5. **Sending feedback.** "Send feedback", in the settings or in the
   right-click menu of the toolbar icon, opens a form on github.com in a new
   tab. Only the extension's version and your language are filled in for you.
   What you write there is sent only if you submit it, is public, and is handled
   by GitHub under its own terms.

The extension contains no analytics, no tracking, no advertising and no remote
code.

## Permissions, and what they are for

- **Access to x.com and twitter.com**: to add the interface to the bookmarks
  page and to read the bookmark pages X sends to your browser.
- **Access to cdn.syndication.twimg.com**: X's public service for embedded
  posts, used only to show the posts of a category someone shared with you.
- **Storage**: to keep the archive and settings described above on your device,
  and the copy of your categories in Chrome sync.
- **Scripting**: to load the interface only when you open your bookmarks,
  instead of on every page.
- **Context menus**: to add "Send feedback" and "Source code" to the
  right-click menu of the toolbar icon.

## Your rights (GDPR, UK GDPR, KVKK, CCPA and similar laws)

The developer never receives or holds any of your data, so the developer is
not a controller or processor of your personal data and has nothing to
provide, correct, export or delete on your behalf. The data is on your device,
under your control: you can view it in the extension, and delete it by removing
the extension or clearing its data. A link you shared is wherever you pasted
it; it cannot be changed or taken back by anyone, the developer included.

## Changes

If a future version changes any of the above, this page will be updated and the
change described in the release notes before it takes effect.

## Contact

Questions about this policy: open an issue on the project's GitHub page, or
contact the developer through the GitHub account **alperferitko**.

---

Better Bookmarks for X is an independent project. It is not affiliated with,
endorsed by or sponsored by X Corp.
