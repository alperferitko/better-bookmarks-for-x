// Styles for the bookmark view. They live inside a shadow root, so they cannot
// leak into X and X's styles cannot leak in. Sizes and colours follow X's own
// interface so the view reads as part of the site.
export const styles = /* css */ `
:host { all: initial; }
* { box-sizing: border-box; scrollbar-width: thin; scrollbar-color: var(--scroll) transparent; }

.root {
  --bg: #000; --text: #e7e9ea; --sub: #71767b; --line: #2f3336; --card: #16181c; --hover: rgba(231, 233, 234, 0.1);
  --accent: #1d9bf0; --accent-soft: rgba(29, 155, 240, 0.1); --scroll: #3e4144; --liked: #f91880; --reposted: #00ba7c;
  --shadow: rgba(255, 255, 255, 0.2) 0 0 15px, rgba(255, 255, 255, 0.15) 0 0 3px 1px;
  font: 15px/20px TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  color: var(--text);
  color-scheme: dark;
}
.root[data-theme="light"] {
  color-scheme: light;
  --scroll: #b9cad3;
  --bg: #fff; --text: #0f1419; --sub: #536471; --line: #eff3f4; --card: #f7f9f9; --hover: rgba(15, 20, 25, 0.1);
  --shadow: rgba(101, 119, 134, 0.2) 0 0 15px, rgba(101, 119, 134, 0.15) 0 0 3px 1px;
}
.root[data-theme="dim"] {
  --scroll: #5c6e7e;
  --bg: #15202b; --text: #f7f9f9; --sub: #8b98a5; --line: #38444d; --card: #1e2732; --hover: rgba(247, 249, 249, 0.1);
  --shadow: rgba(136, 153, 166, 0.2) 0 0 15px, rgba(136, 153, 166, 0.15) 0 0 3px 1px;
}

button, input { font: inherit; color: inherit; }
button { cursor: pointer; background: none; border: 0; padding: 0; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
svg { flex: none; }

/* --- layout: posts in the middle, categories on the right, like X itself --- */
.root.inline { display: inline-flex; }
/* The one scrollbar at the edge of the window is this one, and it looks like the page's own. */
.shell { position: absolute; inset: 0; display: flex; background: var(--bg); overflow-y: auto; scrollbar-width: auto; scrollbar-color: auto; }
/* The panel still scrolls when it is taller than the window, without a second bar next to the first. */
.side, .shell.panel-only { scrollbar-width: none; }
.side::-webkit-scrollbar, .shell.panel-only::-webkit-scrollbar { display: none; }
.feed { flex: 1; min-width: 0; min-height: 100%; height: max-content; border-right: 1px solid var(--line); }
.shell[data-cols="1"] .feed { flex: 0 0 600px; }
/* The bottom padding lets the last categories scroll clear of X's own floating Grok and Chat buttons. */
.side { flex: 0 0 350px; padding: 12px 24px 150px; position: sticky; top: 0; align-self: flex-start; max-height: 100%; overflow-y: auto; }
@media (max-width: 1280px) { .side { flex-basis: 290px; padding-inline: 16px; } }
/* List layout: X shows its own page; only this panel is ours. */
.shell.panel-only .side { flex: 1; padding-left: 0; }

.bar { position: sticky; top: 0; z-index: 3; display: flex; align-items: center; gap: 12px; height: 53px; padding: 0 16px;
  background: color-mix(in srgb, var(--bg) 65%, transparent); backdrop-filter: blur(12px); }
.bar h1 { flex: 1; min-width: 0; margin: 0; font-size: 20px; line-height: 24px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bar .count { margin-left: 8px; color: var(--sub); font-weight: 400; font-size: 13px; }
.chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); font-size: 14px; }
.chip svg { width: 14px; height: 14px; }

.pill { flex: none; padding: 0 16px; height: 32px; border-radius: 999px; background: var(--text); color: var(--bg); font-weight: 700; font-size: 14px; }
.pill:hover { opacity: 0.9; }
.pill.ghost { display: inline-flex; align-items: center; gap: 6px; padding: 0 12px; background: transparent; color: var(--text); border: 1px solid var(--line); font-weight: 400; cursor: pointer; }
.pill.ghost:hover { background: var(--hover); opacity: 1; }
.pill.ghost svg { width: 16px; height: 16px; }

.section { padding: 12px 16px 16px; }
.section > h2 { margin: 0 0 8px; font-size: 13px; font-weight: 700; color: var(--sub); }
.cols { display: flex; align-items: flex-start; gap: 12px; }
.col { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 12px; }
.empty { padding: 48px 24px; color: var(--sub); text-align: center; max-width: 420px; margin: 0 auto; }

/* --- a post --- */
.card { container-type: inline-size; position: relative; display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px 16px;
  border: 1px solid var(--line); border-radius: 16px; background: var(--bg); }
.card { cursor: pointer; }
.card:hover { background: color-mix(in srgb, var(--text) 3%, var(--bg)); }
/* The list layout reads like X's own timeline: no boxes, just dividing lines. */
.shell[data-cols="1"] .section { padding: 0; }
.shell[data-cols="1"] .section > h2 { padding: 12px 16px 0; }
.shell[data-cols="1"] .col { gap: 0; }
.shell[data-cols="1"] .card { border: 0; border-bottom: 1px solid var(--line); border-radius: 0; }

.who { display: flex; align-items: center; gap: 8px; min-width: 0; }
.who img { width: 40px; height: 40px; border-radius: 999px; flex: none; background: var(--card); }
.names { display: flex; flex-direction: column; min-width: 0; }
.who b, .who span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.who b { font-weight: 700; }
.who span { color: var(--sub); }
.who.small { gap: 4px; font-size: 14px; }
.who.small img { width: 20px; height: 20px; }

.text { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.clamp, .clamp3 { display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; }
.clamp { -webkit-line-clamp: 8; }
.clamp3 { -webkit-line-clamp: 3; }
.link { align-self: flex-start; color: var(--accent); }
.link:hover { text-decoration: underline; }
.note { margin: 0; color: var(--sub); font-size: 13px; line-height: 16px; }

.quoted { display: flex; flex-direction: column; gap: 4px; padding: 12px; border: 1px solid var(--line); border-radius: 16px; color: inherit; }
.quoted:hover { text-decoration: none; background: var(--hover); }

.tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
.label { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; height: 24px; padding: 0 10px 0 8px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); font-size: 13px; font-weight: 700; }
.label span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.label:hover { background: color-mix(in srgb, var(--accent) 20%, transparent); }
.label svg { width: 14px; height: 14px; }
.cat-icon { flex: none; width: 20px; height: 20px; border-radius: 6px; object-fit: cover; }
.cat-icon.emoji { display: inline-flex; align-items: center; justify-content: center; font-size: 16px; line-height: 1; border-radius: 0; }
.label .cat-icon { width: 16px; height: 16px; font-size: 13px; border-radius: 4px; }
.tag { color: var(--accent); font-size: 14px; }
.tag:hover { text-decoration: underline; }

/* --- media --- */
.media { position: relative; width: 100%; max-height: 560px; border: 1px solid var(--line); border-radius: 16px; overflow: hidden; background: var(--card); }
.strip { display: flex; height: 100%; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; overscroll-behavior-x: contain; }
.strip::-webkit-scrollbar { display: none; }
.slide { flex: 0 0 100%; height: 100%; scroll-snap-align: start; scroll-snap-stop: always; }
.slide img, .slide video { display: block; width: 100%; height: 100%; object-fit: cover; }
.counter, .duration { position: absolute; padding: 0 6px; border-radius: 4px; background: rgba(0, 0, 0, 0.77); color: #fff; font-size: 12px; line-height: 20px; font-weight: 500; pointer-events: none; }
.counter { top: 8px; right: 8px; border-radius: 999px; padding: 0 8px; }
.duration { left: 8px; bottom: 8px; }
.arrow { position: absolute; top: 50%; transform: translateY(-50%); display: flex; align-items: center; justify-content: center; width: 32px; height: 32px;
  border-radius: 999px; background: rgba(15, 20, 25, 0.75); color: #fff; opacity: 0; }
.arrow.prev { left: 8px; } .arrow.next { right: 8px; }
.media:hover .arrow, .arrow:focus-visible { opacity: 1; }
.arrow:hover { background: rgba(39, 44, 48, 0.75); }

.video { position: relative; width: 100%; height: 100%; background: #000; }
.video video { object-fit: contain; cursor: pointer; }
.bigplay { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); display: flex; align-items: center; justify-content: center;
  width: 64px; height: 64px; border-radius: 999px; background: var(--accent); border: 4px solid #fff; color: #fff; }
.bigplay svg { width: 30px; height: 30px; transform: translateX(1px); }
.bigplay:hover { filter: brightness(0.9); }
.controls { position: absolute; left: 0; right: 0; bottom: 0; padding: 24px 8px 4px; color: #fff;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.77)); opacity: 0; }
.video:hover .controls, .video:focus-within .controls, .video[data-playing="false"] .controls { opacity: 1; }
.controls-row { display: flex; align-items: center; gap: 4px; }
.ctl { display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 999px; color: #fff; }
.ctl:hover { background: rgba(255, 255, 255, 0.1); }
.ctl svg { width: 20px; height: 20px; }
.push { margin-left: auto; }
.vol { display: flex; align-items: center; }
.vol .volume { width: 0; margin: 0; opacity: 0; }
.vol:hover .volume, .vol:focus-within .volume { width: 64px; margin: 0 4px; opacity: 1; }
.time { font-size: 13px; font-variant-numeric: tabular-nums; }
.seek { display: block; width: calc(100% - 8px); height: 16px; margin: 0 4px; background: transparent; appearance: none; cursor: pointer; }
.seek::-webkit-slider-runnable-track { height: 4px; border-radius: 999px;
  background: linear-gradient(to right, #fff var(--played, 0%), rgba(255, 255, 255, 0.35) var(--played, 0%)); }
.seek::-webkit-slider-thumb { appearance: none; width: 14px; height: 14px; margin-top: -5px; border-radius: 999px; background: #fff; opacity: 0; }
.seek:hover::-webkit-slider-thumb, .seek:focus-visible::-webkit-slider-thumb { opacity: 1; }

/* --- the row under a post --- */
.foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 8px; margin: 0 -8px -4px; min-height: 36px; cursor: default; }
.stats { display: flex; flex: 0 0 auto; flex-wrap: wrap; align-items: center; gap: 4px 16px; max-width: 100%; min-height: 28px; padding-left: 8px; color: var(--sub); font-size: 13px; }
.stat { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.stat.act { margin: 0 -6px; padding: 4px 6px; border-radius: 999px; color: inherit; cursor: pointer; }
.stats .pop .stat.act:hover { color: var(--reposted); background: color-mix(in srgb, var(--reposted) 12%, transparent); }
.stats > .stat.act:first-child:hover { color: var(--accent); background: var(--accent-soft); }
.stats .menu { inset-inline: 0 auto; width: 220px; }
.stats .item { color: var(--text); font-size: 15px; }
.stat.act:hover { color: var(--liked); background: color-mix(in srgb, var(--liked) 12%, transparent); }
.stat[data-on="liked"] { color: var(--liked); }
.stat[data-on="liked"] svg { fill: currentColor; }
.stat[data-on="reposted"] { color: var(--reposted); }
.actions { display: flex; flex: none; align-items: center; margin-left: auto; }
/* A narrow card keeps the one line by giving up room, then the view count. */
@container (max-width: 360px) { .stats { gap: 4px 12px; } .actions .icon { min-width: 32px; padding: 0 7px; } }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }


.icon { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-width: 36px; height: 36px; padding: 0 9px; border-radius: 999px; color: var(--sub); }
.icon:hover { background: var(--accent-soft); color: var(--accent); text-decoration: none; }
.icon.active { color: var(--accent); }
.icon-label { max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }

/* --- menus, styled like X's --- */
.pop { position: relative; display: inline-flex; }
.menu { position: absolute; right: 0; z-index: 5; width: 260px; max-width: 80vw; padding: 4px 0; border-radius: 16px; background: var(--bg); box-shadow: var(--shadow); overflow: hidden; }
.menu[data-align="down"] { top: calc(100% + 4px); }
.menu[data-align="up"] { bottom: calc(100% + 4px); }
.menu-title { padding: 12px 16px 4px; font-weight: 700; }
.menu-scroll { max-height: 240px; overflow-y: auto; }
.menu-sep { height: 1px; margin: 4px 0; background: var(--line); }
.menu-form { padding: 8px 12px 10px; }
.item { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 16px; text-align: left; font-weight: 700; }
.item:hover, .item:focus-visible { background: var(--hover); outline: none; }
.item-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item > svg { color: var(--sub); }
.item small { display: block; font-weight: 400; font-size: 13px; color: var(--sub); white-space: normal; }
.item.danger, .item.danger > svg { color: #f4212e; }
.box { flex: none; display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; border: 2px solid var(--sub); border-radius: 4px; color: #fff; }
.box[data-on="true"] { background: var(--accent); border-color: var(--accent); }
.box svg { width: 14px; height: 14px; stroke-width: 3; }
.menu-note { margin: 0; padding: 0 16px 8px; color: var(--sub); font-size: 13px; line-height: 16px; }
.segmented { display: flex; gap: 4px; margin: 4px 12px 8px; padding: 4px; border-radius: 999px; background: var(--card); }
.segmented button { flex: 1; height: 32px; border-radius: 999px; font-size: 14px; font-weight: 700; color: var(--sub); }
.segmented button[aria-checked="true"] { background: var(--bg); color: var(--text); box-shadow: 0 0 0 1px var(--line); }
.field { width: 100%; height: 40px; padding: 0 16px; border: 1px solid var(--line); border-radius: 999px; background: transparent; }
.field::placeholder { color: var(--sub); }
.field:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }

/* --- the right column --- */
.panel { display: flex; flex-direction: column; padding: 12px 0; border: 1px solid var(--line); border-radius: 16px; }
.panel-head { display: flex; align-items: center; gap: 8px; padding: 0 8px 8px 16px; }
.panel h2 { flex: 1; min-width: 0; margin: 0; font-size: 20px; line-height: 24px; font-weight: 800; }
.nav > svg { color: var(--sub); }
.edit { display: flex; flex-direction: column; gap: 8px; margin: 4px 12px; padding: 12px !important; border: 1px solid var(--line); border-radius: 16px; }
.edit-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.edit-row .field { flex: 1; min-width: 0; }
.edit-icon { display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 999px; background: var(--card); }
.emoji-grid { display: grid; grid-template-columns: repeat(8, 1fr); gap: 2px; }
.emoji-grid button { height: 32px; border-radius: 8px; font-size: 18px; line-height: 1; }
.emoji-grid button:hover { background: var(--hover); }
.emoji-grid button[aria-pressed="true"] { background: var(--accent-soft); box-shadow: inset 0 0 0 2px var(--accent); }
.panel h3 { margin: 12px 0 0; padding: 4px 16px; font-size: 13px; font-weight: 700; color: var(--sub); }
.panel form { padding: 8px 12px 0; }
.nav { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px; padding: 8px 16px; text-align: left; }
.nav .cat-icon { width: 32px; height: 32px; border-radius: 10px; background: var(--card); font-size: 18px; }
.cat-icon.initial, .cat-icon.glyph { display: inline-flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 700; line-height: 1; color: var(--sub); }
.cat-icon.initial { background: var(--accent-soft); color: var(--accent); }
.cat-icon.glyph svg { width: 18px; height: 18px; }
.nav[aria-current="true"] .cat-icon.glyph { color: var(--text); }
.nav:hover { background: var(--hover); }
.nav[aria-current="true"] { font-weight: 700; box-shadow: inset 3px 0 0 var(--accent); }
.nav .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nav .count { color: var(--sub); font-size: 13px; font-variant-numeric: tabular-nums; }
.row { position: relative; display: flex; align-items: center; }
.row .nav { flex: 1; min-width: 0; }
.row .mini { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin-inline-end: 8px; border-radius: 999px; color: var(--sub); }
.row .mini svg { width: 18px; height: 18px; }
.row > .mini, .row > .pop { display: none; }
.row:hover > .mini, .row:focus-within > .mini { display: flex; }
.row:hover > .pop, .row:focus-within > .pop { display: inline-flex; }
.row .menu { width: 230px; }
.row .item { font-weight: 400; }
.row:hover .count, .row:focus-within .count { display: none; }
.row .mini:hover { background: var(--accent-soft); color: var(--accent); }

/* --- classic view: only this small button remains, in the page header --- */
.fab { display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 999px; color: var(--text); }
.fab:hover { background: var(--hover); }

.item-label.wrap { white-space: normal; }
.toast { position: absolute; left: 50%; bottom: 24px; z-index: 40; display: flex; align-items: center; gap: 12px; transform: translateX(-50%); max-width: min(420px, 90%); padding: 12px 16px; border-radius: 8px; background: var(--accent); color: #fff; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35); }

/* --- the small window shown after bookmarking a post --- */
.quick { position: relative; display: flex; flex-direction: column; width: 264px; max-width: calc(100vw - 16px); max-height: min(336px, calc(100vh - 16px)); animation: quick-in 90ms ease-out; border-radius: 16px; background: var(--bg); box-shadow: var(--shadow); overflow: hidden; }
@keyframes quick-in { from { opacity: 0; transform: scale(0.97); } }
@media (prefers-reduced-motion: reduce) { .quick { animation: none; } }
.quick-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px 6px; font-size: 15px; }
.quick .tick { width: 20px; height: 20px; }
.quick .tick svg { width: 12px; height: 12px; }
.quick-list { overflow-y: auto; overscroll-behavior: contain; padding-bottom: 6px; }
.quick-row { display: flex; align-items: center; gap: 10px; width: 100%; padding: 5px 12px; text-align: left; font-size: 14px; }
.quick-row:hover, .quick-row:focus-visible { background: var(--hover); outline: none; }
.quick-thumb { flex: none; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 8px; background: var(--card); color: var(--sub); font-size: 17px; line-height: 1; object-fit: cover; }
.quick-thumb.accent { background: var(--accent-soft); color: var(--accent); }
.quick-name { flex: 1; min-width: 0; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.quick-name small { display: block; font-weight: 400; font-size: 12px; color: var(--sub); }
.quick-thumb svg { width: 18px; height: 18px; }
.tick { flex: none; display: flex; align-items: center; justify-content: center; width: 24px; height: 24px; border: 2px solid var(--sub); border-radius: 999px; color: #fff; }
.tick[data-on="true"] { background: var(--accent); border-color: var(--accent); }
.tick svg { width: 14px; height: 14px; stroke-width: 3; }

/* --- first-visit tips --- */
.coach { position: absolute; z-index: 20; width: 300px; padding: 14px 16px 16px; border-radius: 12px; background: var(--accent); color: #fff; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35); overflow: visible; }
.coach p { margin: 0; font-size: 15px; line-height: 20px; }
.coach-row { display: flex; align-items: center; justify-content: space-between; margin-top: 12px; }
.coach-count { font-size: 13px; font-variant-numeric: tabular-nums; opacity: 0.85; }
.coach-ok { height: 32px; padding: 0 16px; border-radius: 999px; background: #fff; color: #0f1419; font-size: 14px; font-weight: 700; }
.coach-ok:hover { background: #e7e9ea; }
.coach-arrow { position: absolute; width: 14px; height: 14px; background: var(--accent); transform: translate(-50%, -50%) rotate(45deg); border-radius: 2px; }
.coach[data-side="left"] .coach-arrow { left: 100%; }
.coach[data-side="above"] .coach-arrow { top: 100%; }
.coach[data-side="below"] .coach-arrow { top: 0; }
.coach-bar { position: absolute; left: 12px; right: 12px; bottom: 6px; height: 3px; border-radius: 999px; background: rgba(255, 255, 255, 0.3); overflow: hidden; }
.coach-bar i { display: block; height: 100%; border-radius: 999px; background: #fff; transform-origin: left; animation: coach-run 10s linear forwards; }
.coach:hover .coach-bar i { animation-play-state: paused; }
@keyframes coach-run { from { transform: scaleX(0); } to { transform: scaleX(1); } }

/* --- the first-run window and the settings windows --- */
.shared-head { display: flex; align-items: center; gap: 16px; padding: 12px 16px; border-bottom: 1px solid var(--line); }
.shared-text { flex: 1; min-width: 0; }
.shared-text p { margin: 0 0 2px; }
.pill svg { width: 16px; height: 16px; }
.pill.ghost[aria-pressed="true"] { font-weight: 700; }
.nav .name small { color: var(--sub); font-weight: 400; }
.bar h1 .cat-icon { vertical-align: -3px; }
.more { height: 1px; }
.modal-back { position: fixed; inset: 0; z-index: 30; display: flex; align-items: center; justify-content: center; padding: 24px 16px; background: rgba(91, 112, 131, 0.4); }
.modal { position: relative; display: flex; flex-direction: column; width: 100%; max-width: 560px; max-height: 100%; overflow: hidden; border-radius: 16px; background: var(--bg); box-shadow: var(--shadow); }
.modal-body { min-height: 0; overflow-y: auto; padding: 28px 32px 24px; }
.field.secret { -webkit-text-security: disc; }
.segmented.flat { margin: 0; }
.warn small { display: block; margin-top: 4px; color: var(--sub); font-size: 13px; line-height: 16px; overflow-wrap: anywhere; }
.modal h2 { margin: 0 0 12px; padding-inline-end: 32px; font-size: 23px; line-height: 28px; font-weight: 800; }
.modal h3 { margin: 0 0 6px; font-size: 15px; font-weight: 700; }
.modal p { margin: 0 0 12px; }
.modal .big { font-size: 17px; line-height: 24px; font-weight: 700; }
.bar .mini, .modal-close { display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 999px; }
.bar .mini:hover, .modal-close:hover { background: var(--hover); }
.modal-close { z-index: 1; background: var(--bg); }
.modal-close { position: absolute; top: 16px; inset-inline-end: 16px; }
.facts, .privacy ul { margin: 0 0 16px; padding-inline-start: 20px; }
.facts li, .privacy li { margin-bottom: 6px; }
.privacy { margin-bottom: 16px; padding: 12px 16px 6px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); color: var(--sub); font-size: 14px; }
.privacy h3 { color: var(--text); }
.privacy ul { margin-bottom: 0; }
.form-row { display: block; margin-bottom: 12px; }
.form-row > span { display: block; margin-bottom: 4px; color: var(--sub); font-size: 13px; }
select.field { appearance: none; background: var(--bg); cursor: pointer; }
.modal-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 20px; }
.modal-actions .note { flex: 1; min-width: 160px; margin: 0; }
.note { color: var(--sub); font-size: 13px; line-height: 16px; }
.warn { color: #f4212e; }
.note.caution { margin-bottom: 16px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; }
.pill.accent { height: 36px; background: var(--accent); color: #fff; }
.pill:disabled { opacity: 0.5; cursor: default; }
.meter, .running { height: 4px; margin-bottom: 12px; border-radius: 999px; background: var(--line); overflow: hidden; }
.meter i { display: block; height: 100%; border-radius: 999px; background: var(--accent); transition: width 0.4s; }
.running i { display: block; width: 35%; height: 100%; border-radius: 999px; background: var(--accent); animation: running 1.4s ease-in-out infinite alternate; }
@keyframes running { from { transform: translateX(-20%); } to { transform: translateX(205%); } }
.status { margin: 12px 16px 0; color: var(--sub); font-size: 13px; line-height: 16px; }
.sorting { display: flex; align-items: flex-start; gap: 10px; }
.sorting p { margin: 0; color: var(--text); font-variant-numeric: tabular-nums; }
.sorting small { display: block; margin-top: 2px; color: var(--sub); font-size: 13px; }
.spinner { flex: none; width: 16px; height: 16px; border: 2px solid var(--accent-soft); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 2.4s; } }
.settings h3 { margin-top: 20px; }
.settings .note { margin-top: 8px; }
.set-list { margin: 16px -32px -12px; border-top: 1px solid var(--line); }
.set-list .item { padding: 16px 32px; }
.set-list .item > svg { width: 18px; height: 18px; }
.settings .set-head { margin-top: 28px; }
.backup-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.backup-row .pill { cursor: pointer; }
.settings-foot { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--line); }
.settings-foot .note { margin: 0; }
.settings-foot .pill { flex: none; }
.toast.beside { left: auto; bottom: auto; transform: translateY(-50%); max-width: 360px; }
.toast.beside::after { content: ""; position: absolute; top: 50%; right: -6px; width: 12px; height: 12px; background: var(--accent); transform: translateY(-50%) rotate(45deg); }
.row.flash { animation: flash 2.4s ease-out; border-radius: 12px; }
@keyframes flash { 0%, 40% { background: var(--accent-soft); box-shadow: inset 0 0 0 1px var(--accent); } 100% { background: transparent; box-shadow: none; } }
.toast-action { flex: none; padding: 4px 12px; border-radius: 999px; background: rgba(255, 255, 255, 0.2); color: #fff; font-weight: 700; }
.toast-action:hover { background: rgba(255, 255, 255, 0.32); }
.link { color: var(--accent); }
.link:hover { text-decoration: underline; }
.item-label.wrap { white-space: normal; }

/* --- the one notice shown when X's page could not be understood (safe mode) --- */
.safe { position: relative; width: min(360px, calc(100vw - 32px)); padding: 14px 40px 14px 16px; border: 1px solid var(--line); border-radius: 16px; background: var(--bg); box-shadow: var(--shadow); }
.safe h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 6px; font-size: 15px; font-weight: 700; }
.safe h2 svg { color: var(--accent); }
.safe p { margin: 0 0 12px; color: var(--sub); font-size: 14px; line-height: 18px; }
.safe-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.safe-actions a { font-size: 14px; }
.safe .close { position: absolute; top: 8px; inset-inline-end: 8px; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 999px; color: var(--sub); }
.safe .close:hover { background: var(--hover); color: var(--text); }
.safe .close svg { width: 16px; height: 16px; }
[dir="rtl"] .safe { padding: 14px 16px 14px 40px; }

/* --- the archive page: the same view, on a page of the extension's own --- */
.archive-head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--line); }
.archive-head h1 { display: flex; align-items: center; gap: 10px; margin: 0; font-size: 20px; font-weight: 800; }
.archive-head p { flex: 1 1 240px; margin: 0; color: var(--sub); font-size: 14px; }
.archive-head select { height: 32px; padding: 0 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 14px; }

@media (prefers-reduced-motion: no-preference) {
  .card, .icon, .arrow, .controls, .item, .nav { transition: background-color 0.2s, opacity 0.2s, color 0.2s; }
}
`;
