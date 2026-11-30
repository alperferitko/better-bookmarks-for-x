// Turns a raw DOM sample of X's new web client (fixtures-raw/new-client-dom.json,
// never committed) into a small anonymised page under lib/ui/fixtures/ for the
// jsdom tests of the page layer. X's markup is kept as it was (tags, roles,
// aria and data attributes); Tailwind classes are dropped because nothing may
// depend on them, and names, handles, text, ids and media URLs are replaced.
//
// The sample holds the left menu, the top of <main> and one post. The account
// button is not in it as HTML, only in the layout tree, so it is rebuilt here
// from that tree (button > avatar, then name and handle).
//
// Usage: node scripts/make-dom-fixture.mjs fixtures-raw/new-client-dom.json
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const raw = JSON.parse(readFileSync(process.argv[2] ?? 'fixtures-raw/new-client-dom.json', 'utf8'));
const OUT = 'lib/ui/fixtures';
mkdirSync(OUT, { recursive: true });

// --- anonymising -------------------------------------------------------------

const idMap = new Map();
const fakeId = (id) => {
  if (!idMap.has(id)) idMap.set(id, '9' + String(idMap.size + 1).padStart(id.length - 1, '0'));
  return idMap.get(id);
};
const tcoMap = new Map();
const fakeTco = (url) => {
  if (!tcoMap.has(url)) tcoMap.set(url, 'https://t.co/' + String(tcoMap.size + 1).padStart(url.length - 13, 'a'));
  return tcoMap.get(url);
};
let fileCount = 0;
const fakeTwimg = (url) => {
  const u = new URL(url);
  const ext = /\.[a-z0-9]+$/i.exec(u.pathname)?.[0] ?? '';
  return `${u.protocol}//${u.host}/profile_images/${fakeId('1000000000000000000')}/file${++fileCount}${ext}`;
};
/** Same length, same whitespace and punctuation; letters and digits replaced. */
const fakeText = (text) => text.replace(/[\p{L}\p{M}]/gu, 'x').replace(/\p{N}/gu, '0');

// Paths in X's menu that are pages, not people.
const RESERVED = new Set(['home', 'explore', 'notifications', 'messages', 'search', 'settings', 'compose', 'i']);
const handleMap = new Map();
const everything = `${raw.header}${raw.mainTop}${raw.article}`;
for (const [, handle] of everything.matchAll(/href="\/(\w{1,15})"/g)) {
  if (!RESERVED.has(handle) && !handleMap.has(handle)) handleMap.set(handle, `user_${handleMap.size + 1}`);
}
const fakeHandles = (text) => {
  let out = text;
  for (const [real, fake] of handleMap) out = out.replace(new RegExp(`(?<![\\w])${real}(?![\\w])`, 'g'), fake);
  return out;
};
const fakeUrl = (value) => {
  if (/^https:\/\/t\.co\//.test(value)) return fakeTco(value);
  if (/^https:\/\/(pbs|video)\.twimg\.com\//.test(value)) return fakeTwimg(value);
  return fakeHandles(value).replace(/\d{6,}/g, fakeId);
};

/** Cleans one element tree in place: no classes, and nothing personal left in attributes or text. */
function clean(root, { post }) {
  for (const el of [root, ...root.querySelectorAll('*')]) {
    el.removeAttribute('class');
    for (const name of ['href', 'data-href', 'src']) if (el.hasAttribute(name)) el.setAttribute(name, fakeUrl(el.getAttribute(name)));
    if (el.hasAttribute('srcset')) {
      el.setAttribute('srcset', el.getAttribute('srcset').split(', ').map((part) => { const [url, size] = part.split(' '); return `${fakeUrl(url)} ${size}`; }).join(', '));
    }
    if (el.hasAttribute('alt')) el.setAttribute('alt', fakeHandles(el.getAttribute('alt')));
    // Counts in labels ("1277 replies, …") say nothing about anyone, but they are not needed either.
    if (post && el.hasAttribute('aria-label')) el.setAttribute('aria-label', el.getAttribute('aria-label').replace(/\d/g, '0'));
  }
  if (!post) return;
  const walker = root.ownerDocument.createTreeWalker(root, 4 /* text */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue;
    if (/^@\w{1,15}$/.test(text)) node.nodeValue = fakeHandles(text);
    else if (node.parentElement?.closest('a[href^="/user_"]') && node.parentElement.matches('[dir="auto"]')) node.nodeValue = 'User Name';
    else node.nodeValue = fakeText(text);
  }
}

// --- the page ----------------------------------------------------------------

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>');
const { document } = dom.window;
const parse = (html) => {
  const box = document.createElement('div');
  box.innerHTML = html;
  return box;
};

// The left menu. The sample is cut short inside its last link, which the parser closes.
const nav = parse(raw.header).querySelector('nav');
clean(nav, { post: false });

// The top of <main>: the page header with the History tabs.
const header = parse(raw.mainTop.slice(0, raw.mainTop.indexOf('</header>') + '</header>'.length)).querySelector('header');
clean(header, { post: false });

const article = parse(raw.article).querySelector('article');
clean(article, { post: true });
const postPath = article.querySelector('a[href*="/status/"]').getAttribute('href');

/** One row of X's list: a link-like box around the post, as in the sample. */
const row = (index, post, path) => `<li data-index="${index}" style="left: 0px; position: absolute; top: 0px; transform: translateY(${index * 400}px); width: 100%;"><div role="link" data-href="${path}" tabindex="0" data-navigation-stop=""><a aria-hidden="true" href="${path}" tabindex="-1"></a>${post}</div></li>`;

// A second post, not bookmarked, so tests can press a bookmark button that adds one.
const second = article.cloneNode(true);
const secondId = fakeId('2000000000000000000');
const secondPath = postPath.replace(/\d+$/, secondId);
for (const el of second.querySelectorAll('[href*="/status/"], [href*="in_reply_to="]')) el.setAttribute('href', el.getAttribute('href').replace(/\d{6,}/, secondId));
const secondBookmark = second.querySelector('[data-engagement-action="bookmark"] > button');
secondBookmark.setAttribute('aria-pressed', 'false');
secondBookmark.setAttribute('aria-label', 'Bookmark');

const [viewer] = [...handleMap.values()].filter((fake) => nav.querySelector(`a[href="/${fake}"]`));
const page = `<!doctype html>
<html lang="en" data-app-env="production" data-app-version="0.0.0-fixture">
<head><meta charset="utf-8"><title>Bookmarks</title></head>
<body>
<div>
<div>
<div>
<div>
<div><a aria-label="X" href="/home"></a></div>
<div>${nav.outerHTML}<div><a id="sidebar-compose-post" aria-label="Post" href="/compose/post"></a></div></div>
<div><button id="base-ui-_r_14_" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Account menu"><span><div><img alt="" src="${fakeTwimg('https://pbs.twimg.com/profile_images/1/me_normal.jpg')}"></div></span><span></span><span><span><span>User Name</span><span>@${viewer}</span></span><span><svg role="img"></svg></span></span></button></div>
</div>
</div>
<div>
<main><div>${header.outerHTML}<div><section aria-labelledby="timeline-title"><h2 id="timeline-title">Timeline</h2><div><div role="status" data-top-chrome-follow=""></div><div id="urt:bookmarks" style="overflow-anchor:none"><ul style="height: 800px; width: 100%; position: relative;">${row(0, article.outerHTML, postPath)}${row(1, second.outerHTML, secondPath)}</ul></div></div></section></div></div></main>
<aside><div><div></div><div><div><div><form role="search" aria-label="Search"></form></div></div></div></div></aside>
</div>
</div>
</div>
</body>
</html>
`;

writeFileSync(`${OUT}/new-client.html`, page);
console.log('wrote new-client.html', { handles: [...handleMap.values()], posts: [postPath, secondPath] });
