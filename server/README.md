# Short-link service

A Cloudflare Worker that lets a shared category have a short link.

- `POST /api/c` stores a category (name, emoji, the sharer's X handle and
  display name, post ids) and answers with a 10-character id made from that
  content. The same list always gets the same id. A stored list is never
  changed, so a link shows the category as it was when it was shared.
- `GET /api/c/<id>` gives the list back.
- `DELETE /api/c/<id>` removes it, with the key that was returned when it was
  first stored (the extension keeps that key in the sharer's browser). The
  list is no longer served, and is deleted for good 14 days later.
- `POST /api/c/<id>/restore`, with the same key, brings it back in that time.
- A `POST /api/c` may name the list it replaces (`r: {id, k}`, the earlier
  version of the same category and its key). That earlier list keeps working
  and is deleted once nobody has opened it for 14 days.
- `GET /<id>` and `GET /c/#bbx=…` show a page for people who open the link
  in a browser: the category, a button to open it on X, and a button to get
  the extension.

It stores nothing else: no accounts, no cookies, no analytics, and it writes no
logs of its own. Cloudflare, as the host, sees the requests like any web host.

## Running your own

The extension only makes short links when it is built with the address of a
service. The official build points at the project's service; **a copy you build
yourself does not**, so it shares with long links (which need no server) until
you deploy this Worker and build with its address:

1. `cd server`
2. `npx wrangler login`
3. `npx wrangler kv namespace create SHARES`, then put the id it prints into
   `wrangler.toml`
4. `npx wrangler deploy` and note the address it prints
   (`https://bbx-share.<your-subdomain>.workers.dev`)
5. In the project root, create `.env` with
   `WXT_SHARE_SERVICE=https://bbx-share.<your-subdomain>.workers.dev`
   and run `pnpm build`

Cloudflare's free plan is enough for this. `wrangler.toml` limits one address
to ten new lists a minute; the limit is approximate, as Cloudflare counts it
per location. Past it the service answers 429 and the extension tells the
person it may take a little while, then tries again.

The code that runs is the code in this folder, but nobody outside can verify
that for a deployed service. If that matters to you, use long links: they are
always available from the category menu and upload nothing.
