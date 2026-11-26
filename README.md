# Better Bookmarks for X

A free Chrome extension that puts your X bookmarks in order, inside x.com
itself. No account, no server, nothing shared. [Türkçe](README.tr.md)

## What it adds

- **Categories.** File posts into categories with an emoji or a small picture.
  A post can sit in several. Right after you bookmark a post, a small window
  next to the bookmark button lets you file it in one click.
- **Pinning.** Keep the posts you come back to at the top.
- **Columns.** One, two or three columns, balanced by the height of the posts.
- **Videos in place.** Videos play inside the card, in 720p, and in up to 1080p
  on full screen.
- **Sharing a category with one link.** The whole list travels inside the link
  on x.com. Anyone with the extension opens it with one click and can keep it
  in their own list.
- **Backup.** Save everything you made in one file and bring it back in another
  browser.
- **Sorting with AI, only if you want it.** Connect Anthropic, OpenAI, Google
  or your own model with your own API key, and new bookmarks are tagged and
  filed for you.
- **46 languages.** The extension speaks the language X is set to.

X keeps every one of its own functions: the extension adds to the bookmarks
page and changes nothing else.

## What it never does

- **It has no server.** Your bookmarks stay in your browser.
- **It never asks for a password or any login details.**
- **No AI service is used behind your back.** Sorting with AI runs only if you
  connect a service yourself, with your own key.
- **Nothing is shared with anyone**, sold, or used for advertising.

The details are in the [privacy policy](PRIVACY.md) ([Türkçe](PRIVACY.tr.md)).

## Install

- **From the Chrome Web Store:** the link will be here once the extension is
  published.
- **From the source:** see below. Anyone may build it, change it and use their
  own copy.

## Feedback

Ideas and problems are both welcome. Use **Send feedback** in the extension's
settings or in the right-click menu of its toolbar icon, or open an
[issue](https://github.com/alperferitko/better-bookmarks-for-x/issues/new/choose)
directly.

## Building it yourself

Needs Node 20 or later and pnpm.

```
pnpm install
pnpm build
```

Then open `chrome://extensions`, switch on Developer mode, choose **Load
unpacked** and pick `.output/chrome-mv3`.

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs a copy that reloads as you edit |
| `pnpm test` | Runs the tests |
| `pnpm typecheck` | Checks the types |
| `pnpm i18n:check` | Checks that every language has every text |
| `pnpm store` | Makes the Chrome Web Store package in `store/` |

### How it works, briefly

- A small script on x.com copies the bookmark pages X itself sends to your
  browser. Nothing is fetched from anywhere else.
- The archive is kept in the extension's own storage (IndexedDB), apart for
  each X account you use.
- The interface is added inside X's bookmarks page only when you open it.
- A shared category is a link on x.com that carries the whole list after the
  `#`, which browsers never send to a server. Each post adds about 11
  characters to the link.

Built with [WXT](https://wxt.dev), Preact, TypeScript and Dexie.

## Licence

MIT. An independent project, not affiliated with X Corp.
