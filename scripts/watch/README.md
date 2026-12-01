# X watcher

An early warning for changes on x.com that break the extension. On 2026-12-01 X
shipped a new web client and the extension stopped working without a sound.
This runs every hour and shows a Windows notification when something the
extension depends on changes.

Two layers:

| | `x-logged-out.mjs` | `canary.mjs` |
|---|---|---|
| Needs | nothing (no account) | the demo account, signed in once in its own Chromium profile |
| Looks at | what any visitor gets from x.com | the built extension running on the real bookmarks page |
| Catches | renamed or removed operations, new query ids, changed page structure | anything that breaks the grid or the bookmark capture |
| Cost | 4 small HTML requests per run; on a new X deploy, X's changed JS chunks once | a Chromium window for about 30 s |

Everything they keep is in `scripts/watch/.state/` (gitignored): the snapshot,
the reports, the JS chunk cache, the canary's browser profile and the log.
`BBX_WATCH_STATE` moves it elsewhere.

## Set up (once)

```powershell
pnpm install
pnpm build
```

1. **Sign the canary in.** This opens Chromium with the canary's own profile
   and the extension loaded. Sign in to the demo account yourself, open your
   bookmarks once, then close the window. The script never types anything.

   ```powershell
   node scripts/watch/canary.mjs --login
   ```

   The demo account needs at least one bookmark, or the grid stays empty and
   the canary fails.

2. **Register the hourly task.**

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\watch\register-task.ps1
   ```

   `-NoCanary` registers the logged-out check only (no browser window every
   hour); `-Unregister` removes the task. The task runs as you while you are
   signed in to Windows, and catches up on a missed hour when the computer wakes.
   It remembers the folder it was registered from: **run it again after moving
   or renaming the project folder.**

## Run by hand

```powershell
pnpm x:check                # logged-out check (once per 55 min; add -- --force to run sooner)
pnpm x:canary               # logged-in canary (once per 55 min; -- --force)
powershell -ExecutionPolicy Bypass -File scripts\watch\run.ps1 -Force   # both, with notifications, as the task does
```

Exit codes, for both scripts: `0` fine (or skipped), `1` broken or changed,
`2` could not run (offline, no build, no browser). The canary also has `3`: the
profile is not signed in.

## The logged-out check

What x.com serves without an account (checked 2026-12-01):

- `https://x.com/` and public profiles (`https://x.com/X`) are the **new client**:
  `<html data-app-version="<git sha>">`, server-rendered, with the first page's
  API answers streamed in inline scripts.
- A profile carries real posts: `<article>` inside
  `[role=link][data-href="/X/status/…"]`, with the `[data-engagement-action]`
  buttons. They arrive in a React streaming boundary (`<div id="S:0">` at the end
  of `<body>`) that X's script moves into `<main>`; the check runs no page script,
  so it looks for them in the whole body.
- `/i/bookmarks` and `/i/history` answer `307` to the sign-in page.
- The HTML names one entry bundle,
  `https://abs.twimg.com/x-web/x-web/entry-client-logged-out-<hash>.js`. The app is
  built with Relay, and every operation is compiled into one of the ~1,300 lazy
  chunks as `params:{id:"<queryId>",metadata:{…},name:"<Name>",operationKind:…}`.
  The logged-out bundle graph reaches the logged-in operations too
  (`BookmarkTimeline`, `BookmarkAdd`, …).
- Headless Chromium gets `403`; a plain `fetch` with a desktop Chrome user agent gets
  the normal page.

Each run:

1. Fetches `/`, `/X` (`--profile=<name>` for another account), `/i/bookmarks`
   and `/i/history`.
2. Runs **the extension's own code** from `lib/` on that HTML (with jsdom; Node
   strips the TypeScript): `isNewClient`, `postsIn`, `tweetIdOf`, the
   `createSsrReader` that reads the streamed answers, `classifyRequest` and
   `parseTweetsDeep`. A check fails when that code finds nothing, so a
   structural change shows up the way the extension would meet it.
3. Follows the chunk graph from the entry bundle until it has found every
   operation in `OPERATIONS` (top of `x-logged-out.mjs`), and records each
   one's queryId and whether it still reads the root field the parser looks for
   (`bookmark_timeline_v2`, …). Chunks have fingerprinted names and never change,
   so they are cached in `.state/chunks/` and only new ones are downloaded:
   about 550 files (~30 MB) once after each X deploy, nothing otherwise. Chunks
   unused for two days are deleted. `--full` reads every chunk.
4. Compares with `.state/x-snapshot.json`:
   - **BROKEN**: a page check failed, an operation is gone, or an operation no
     longer reads its root field.
   - **CHANGED**: an operation's queryId or kind changed, or where a bookmarks
     address sends a visitor changed. The extension learns the new client's
     query ids from X's own requests, so a new id alone is usually harmless,
     but it means the query changed: run the canary.
   - A new app version on its own (X deploys several times a day) is only noted.

   A clean run becomes the new snapshot. A bad one leaves the snapshot alone, so
   every run keeps reporting it until you accept it:

   ```powershell
   node scripts/watch/x-logged-out.mjs --accept
   ```

The report is printed and saved to `.state/x-report.txt`; the full result of the
last run is in `.state/x-latest.json`.

When the extension starts depending on another operation, page attribute or
root field, add it to `OPERATIONS` or to the checks in `x-logged-out.mjs`.

## The canary

Opens `.state/canary-profile` in Playwright's Chromium (Google Chrome no longer
loads an unpacked extension from the command line) with `.output/chrome-mv3`
loaded, goes to `https://x.com/i/bookmarks`, and checks:

- the extension's background started;
- X did not send the profile to sign in (exit `3` if it did);
- the grid appeared: `#bbx-host` with at least one `article.card` in its shadow root;
- a capture of kind `bookmarks` with posts reached the background (a listener on
  `bbx-capture` messages, added to the service worker for the run);
- no `health` capture reported a failed request to X.

On failure it saves `.state/canary-failure.png` and `.state/canary-report.txt`.
It tests the build as it is: run `pnpm build` after changing the extension.
`BBX_EXTENSION_DIR` points it at another build.

The window is visible while it runs: X refuses headless browsers, and the canary
does not pretend to be a different browser.

## Notifications

`run.ps1` runs both checks, appends their output to `.state/watch.log` (rotated
at 1 MB) and calls `notify.ps1` on a failure. That is a Windows notification,
shown under Windows PowerShell's name; clicking it opens the report. Nothing is
sent anywhere. Each distinct failure is announced once; a passing run clears it,
so the next failure is announced again. x.com being unreachable (offline) is
only logged.

To be told on the phone as well, `run.ps1`'s `Send-Alert` is the one place to add
a push service (ntfy, Pushover, Telegram, …). That sends the report to a third
party, so it is not set up.

## Files

| File | What |
|---|---|
| `x-logged-out.mjs` | the logged-out check |
| `canary.mjs` | the logged-in canary |
| `run.ps1` | one round of both, with log and notifications (what the task runs) |
| `notify.ps1` | the Windows notification |
| `register-task.ps1` | registers or removes the hourly task |
| `lib/common.mjs` | state folder, fetch, once-an-hour limit |
| `lib/ts-hooks.mjs` | lets Node import the extension's TypeScript from `lib/` |
