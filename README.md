# Better Bookmarks for X

A Chrome extension that puts your X bookmarks in order, inside X itself:
categories, pinning, columns, videos that play in place, and sharing a category
with one link. Free, and it will stay free.

## What it never does

- **It has no server for your bookmarks.** They stay in your browser.
- **It never asks for a password or any login details.**
- **No AI service is used behind your back.** Sorting with AI runs only if you
  connect a service yourself, with your own API key.
- **Nothing is shared with anyone**, sold, or used for advertising.

The details are in the [privacy policy](PRIVACY.md) ([Türkçe](PRIVACY.tr.md)).

## Building it yourself

```
pnpm install
pnpm build
```

Then load `.output/chrome-mv3` as an unpacked extension in `chrome://extensions`.

### Sharing a category

A shared category is a link on x.com that carries the whole list inside it,
after the `#`, which browsers never send to a server. There is no server
behind it, so every build, including one you make yourself, makes and opens the
same links. Each post adds about 11 characters to the link.

## Tests

```
pnpm test
pnpm typecheck
```

## Licence

MIT. An independent project, not affiliated with X Corp.
