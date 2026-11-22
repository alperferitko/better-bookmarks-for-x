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

### Short links do not work in a copy you build yourself

Sharing a category has two forms:

- A **long link** carries the whole list inside the link. It needs no server
  and works in every build.
- A **short link** stores the list on a small service (the code is in
  [`server/`](server/README.md)) and carries only an id.

The address of that service is given at build time and is not in this
repository. A copy built from source therefore **makes long links only, and
cannot open short links** made by the official extension. To have short links
in your own build, deploy the service yourself as described in
[`server/README.md`](server/README.md) and set `WXT_SHARE_SERVICE` in `.env`.

## Tests

```
pnpm test
pnpm typecheck
```

## Licence

MIT. An independent project, not affiliated with X Corp.
