// The page people see when they open a shared category in a browser, with or
// without the extension. It is the same for every link: the script on it asks
// this service for the list (a short link) or reads it from the address itself
// (a long link, whose list never reaches any server).

const CSS = `
:root{--bg:#000;--card:#16181c;--line:#2f3336;--text:#e7e9ea;--sub:#71767b;--accent:#1d9bf0;--soft:rgba(29,155,240,.12);color-scheme:dark}
@media (prefers-color-scheme:light){:root{--bg:#fff;--card:#f7f9f9;--line:#eff3f4;--text:#0f1419;--sub:#536471;color-scheme:light}}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg)}
body{color:var(--text);font:15px/20px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
main{max-width:600px;min-height:100vh;margin:0 auto;padding:0 16px 48px;border-inline:1px solid var(--line)}
header{display:flex;align-items:center;gap:10px;height:53px;margin:0 -16px;padding:0 16px;border-bottom:1px solid var(--line);font-size:17px;font-weight:800}
header svg{width:22px;height:22px;color:var(--accent)}
h1{margin:0;font-size:26px;line-height:30px;font-weight:800;overflow-wrap:anywhere}
h2{margin:32px 0 12px;font-size:20px;line-height:24px;font-weight:800}
p{margin:0 0 12px}.sub{color:var(--sub)}.lead{margin-top:20px;font-size:17px;line-height:24px}
.cat{display:flex;align-items:center;gap:14px;margin-top:28px}.cat p{margin:2px 0 0}
.tile{flex:none;display:flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:16px;background:var(--soft);color:var(--accent);font-size:28px;font-weight:800}
.actions{display:flex;flex-wrap:wrap;gap:8px;margin:20px 0 8px}
.btn{display:inline-flex;align-items:center;justify-content:center;height:44px;padding:0 22px;border:1px solid var(--line);border-radius:999px;color:var(--text);font-weight:700}
.btn:hover{background:var(--card);text-decoration:none}.btn.primary{border-color:var(--accent);background:var(--accent);color:#fff}
[hidden]{display:none!important}
ol{margin:0;padding:0;list-style:none;border:1px solid var(--line);border-radius:16px;overflow:hidden}
li+li{border-top:1px solid var(--line)}
li a{display:flex;gap:12px;padding:14px 16px;color:var(--text)}li a:hover{background:var(--card);text-decoration:none}
li .n{flex:none;width:28px;color:var(--sub);font-variant-numeric:tabular-nums}
.box{margin-top:24px;padding:14px 16px;border:1px solid var(--line);border-radius:16px;background:var(--card);color:var(--sub);font-size:14px}
#rest{margin-top:12px}#missing h1{margin-top:28px}
footer{margin-top:40px;color:var(--sub);font-size:13px}
`;

const SCRIPT = String.raw`
(() => {
  const TEXT = {
    en: {
      lead: 'This is a list of posts on X that someone put together with Better Bookmarks for X. With the extension it opens inside X as a board, videos and all.',
      get: 'Get the extension', open: 'I have it: open on X',
      soon: 'The extension is not in the Chrome Web Store yet. It will be linked here as soon as it is.',
      posts: 'Posts in this category', more: 'and {n} more', by: 'by @{h}', count: '{n} posts',
      short: 'This list was saved here, as it was at that moment, by the person who shared it. It holds the name, the emoji, their X handle and the post links, nothing else.',
      long: 'Nothing was uploaded to make this page. The whole list lives in the link itself, after the #, which your browser never sends to any server.',
      badTitle: 'This link does not lead anywhere', badText: 'The category may have been removed by the person who shared it, or the link was cut short on the way.',
      footer: 'An independent project. Not affiliated with X Corp.',
    },
    tr: {
      lead: 'Bu, birinin Better Bookmarks for X ile hazırladığı bir X gönderi listesi. Eklentiyle X\'in içinde, videolarıyla birlikte bir pano olarak açılır.',
      get: 'Eklentiyi edin', open: 'Bende var: X\'te aç',
      soon: 'Eklenti henüz Chrome Web Mağazası\'nda değil. Yayınlanınca bağlantısı burada olacak.',
      posts: 'Bu kategorideki gönderiler', more: 've {n} tane daha', by: '@{h} hazırladı', count: '{n} gönderi',
      short: 'Bu liste, paylaşan kişi tarafından o anki haliyle buraya kaydedildi. İçinde ad, emoji, o kişinin X kullanıcı adı ve gönderi bağlantıları var; başka hiçbir şey yok.',
      long: 'Bu sayfa için hiçbir şey bir yere yüklenmedi. Listenin tamamı bağlantının kendisinde, # işaretinden sonra duruyor; tarayıcın o kısmı hiçbir sunucuya göndermez.',
      badTitle: 'Bu bağlantı bir yere çıkmıyor', badText: 'Kategori paylaşan kişi tarafından kaldırılmış ya da bağlantı yolda kesilmiş olabilir.',
      footer: 'Bağımsız bir projedir. X Corp. ile bağlantılı değildir.',
    },
  };
  const lang = (navigator.language || 'en').toLowerCase().startsWith('tr') ? 'tr' : 'en';
  const t = (key, values = {}) => (TEXT[lang][key] || '').replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  const $ = (id) => document.getElementById(id);
  const SHOWN = 12;
  const HASH = '#bbx=';
  const clip = (value, max) => (typeof value === 'string' ? [...value.replace(/\s+/g, ' ').trim()].slice(0, max).join('') : '');

  /** Nothing from a link or from storage is trusted: only a name, an emoji, a handle and numbers pass. */
  function clean(data) {
    if (!data || data.v !== 1 || typeof data.p !== 'string') return null;
    const ids = [...new Set(data.p.split(',').filter((id) => /^\d{1,20}$/.test(id)))].slice(0, 300);
    const name = clip(data.n, 60);
    if (!name || ids.length === 0) return null;
    const icon = typeof data.i === 'string' && !/[\w:/.]/.test(data.i) && [...data.i].length <= 8 ? data.i.trim() : '';
    const handle = typeof data.h === 'string' && /^\w{1,15}$/.test(data.h) ? data.h : '';
    return { name, ids, icon, handle };
  }

  async function fromLink(payload) {
    if (!/^[\w-]{8,16000}$/.test(payload)) return null;
    const bytes = Uint8Array.from(atob(payload.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 120000) throw new Error('too large');
      chunks.push(value);
    }
    return clean(JSON.parse(await new Blob(chunks).text()));
  }

  async function show() {
    const id = /^\/(?:c\/)?([0-9A-Za-z]{10})$/.exec(location.pathname)?.[1] ?? null;
    let category = null;
    try {
      if (id) {
        const response = await fetch('/api/c/' + id);
        category = response.ok ? clean(await response.json()) : null;
      } else if (location.hash.startsWith(HASH)) {
        category = await fromLink(location.hash.slice(HASH.length));
      }
    } catch {
      category = null;
    }
    $('found').hidden = !category;
    $('missing').hidden = Boolean(category);
    if (!category) return;

    document.title = category.name + ' · Better Bookmarks for X';
    $('icon').textContent = category.icon || [...category.name][0].toLocaleUpperCase();
    $('name').textContent = category.name;
    $('meta').textContent = [category.handle ? t('by', { h: category.handle }) : '', t('count', { n: category.ids.length })].filter(Boolean).join(' · ');
    $('open').href = 'https://x.com/i/bookmarks' + (id ? HASH + '~' + id : location.hash);
    $('how').textContent = t(id ? 'short' : 'long');

    const store = window.BBX.store;
    $('store').hidden = !store;
    $('soon').hidden = Boolean(store);
    if (store) $('store').href = store;

    const list = $('posts');
    list.replaceChildren();
    category.ids.slice(0, SHOWN).forEach((post, i) => {
      const link = document.createElement('a');
      link.href = 'https://x.com/i/status/' + post;
      link.rel = 'noopener noreferrer';
      const n = document.createElement('span');
      n.className = 'n';
      n.textContent = String(i + 1);
      const label = document.createElement('span');
      label.textContent = 'x.com/i/status/' + post;
      link.append(n, label);
      const item = document.createElement('li');
      item.append(link);
      list.append(item);
    });
    const rest = category.ids.length - SHOWN;
    $('rest').textContent = rest > 0 ? t('more', { n: rest }) : '';
  }

  window.addEventListener('hashchange', show);
  void show();
})();
`;

/** @param {{ store: string | null, nonce: string }} options */
export function page({ store, nonce }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<title>A shared category · Better Bookmarks for X</title>
<style nonce="${nonce}">${CSS}</style>
</head>
<body>
<main>
<header><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.500L5 21V4a1 1 0 0 1 1-1z"/></svg>Better Bookmarks for X</header>
<section id="found" hidden>
<div class="cat"><div class="tile" id="icon"></div><div><h1 id="name"></h1><p class="sub" id="meta"></p></div></div>
<p class="lead" data-t="lead"></p>
<div class="actions"><a class="btn primary" id="store" hidden data-t="get"></a><a class="btn" id="open" data-t="open"></a></div>
<p class="sub" id="soon" hidden data-t="soon"></p>
<h2 data-t="posts"></h2>
<ol id="posts"></ol>
<p class="sub" id="rest"></p>
<p class="box" id="how"></p>
</section>
<section id="missing" hidden>
<h1 data-t="badTitle"></h1>
<p class="lead sub" data-t="badText"></p>
</section>
<footer data-t="footer"></footer>
</main>
<script nonce="${nonce}">window.BBX=${JSON.stringify({ store }).replace(/</g, '\\u003c')};${SCRIPT}</script>
</body>
</html>`;
}
