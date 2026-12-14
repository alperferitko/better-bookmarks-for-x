# Chrome Web Store listing

Everything the Chrome Web Store dashboard asks for, ready to paste. English is
the default language of the listing; Turkish is added as a second language.

## Store listing tab

**Name:** Better Bookmarks for X (from the package, not typed in)

**Summary** (from the package, 132 characters at most):

- EN: Categories, columns, pinning and optional AI sorting for your X bookmarks, inside x.com. No account, no server, no data shared.
- TR: X yer işaretlerin için kategori, sütun, sabitleme ve isteğe bağlı yapay zeka; x.com içinde. Hesap yok, sunucu yok, veri paylaşılmaz.

**Category:** Productivity → Tools

**Language:** English (and Turkish)

### Description — English

```
Your X bookmarks, finally in order, right inside x.com.

Better Bookmarks for X adds what X's bookmarks page is missing, without taking anything away from it:

• Categories — file posts into categories with an emoji or a small picture. A post can be in several. Right after you bookmark a post, a small window next to the bookmark button lets you file it in one click.
• Pinning — keep the posts you return to at the top.
• Columns — one, two or three, balanced by the height of the posts.
• Videos in place — play inside the card, up to 1080p on full screen.
• Share a category with one link — the whole list travels inside a link on x.com. Anyone with the extension opens it in one click and can keep it.
• Backup — save everything you made in one file and bring it back in another browser.
• Sorting with AI, only if you want it — connect Anthropic, OpenAI, Google or your own model with your own key, and new bookmarks are tagged and filed for you.
• 46 languages — it speaks the language X is set to.

What it never does:
• It has no server. Your bookmarks stay in your browser.
• It never asks for a password or any login details.
• No AI service is used behind your back. AI sorting runs only if you connect a service yourself, with your own key.
• Nothing is shared with anyone, sold, or used for advertising.

Free, and it will stay free. The source code is open: https://github.com/alperferitko/better-bookmarks-for-x

An independent project, not affiliated with X Corp.
```

### Description — Turkish

```
X yer işaretlerin sonunda düzenli, hem de x.com'un içinde.

Better Bookmarks for X, X'in yer işaretleri sayfasında eksik olanları ekler, ondan hiçbir şey eksiltmeden:

• Kategoriler — gönderileri emojili ya da küçük resimli kategorilere ayır. Bir gönderi birden çok kategoride olabilir. Bir gönderiyi yer işaretlerine eklediğin anda, yer işareti düğmesinin yanında açılan küçük pencereden tek tıkla kategoriye koyarsın.
• Sabitleme — sık döndüğün gönderileri en üstte tut.
• Sütunlar — bir, iki ya da üç; gönderilerin yüksekliğine göre dengelenir.
• Yerinde videolar — kartın içinde oynar, tam ekranda 1080p'ye kadar.
• Bir kategoriyi tek bağlantıyla paylaş — listenin tamamı x.com'daki bağlantının içinde taşınır. Eklentisi olan herkes tek tıkla açar ve kendi listesine kaydedebilir.
• Yedek — oluşturduğun her şeyi tek dosyaya kaydet, başka bir tarayıcıda geri getir.
• İstersen yapay zeka ile düzenleme — Anthropic, OpenAI, Google ya da kendi modelini kendi anahtarınla bağla; yeni yer işaretlerin etiketlenip kategorilere yerleşsin.
• 46 dil — X hangi dildeyse o dili konuşur.

Asla yapmadıkları:
• Sunucusu yoktur. Yer işaretlerin tarayıcında kalır.
• Parola ya da herhangi bir giriş bilgisi istemez.
• Hiçbir yapay zeka servisi arkadan kullanılmaz. Yapay zeka ile düzenleme yalnızca bir servisi kendi anahtarınla sen bağlarsan çalışır.
• Hiçbir şey kimseyle paylaşılmaz, satılmaz, reklam için kullanılmaz.

Ücretsizdir ve ücretsiz kalacak. Kaynak kodu açıktır: https://github.com/alperferitko/better-bookmarks-for-x

Bağımsız bir projedir, X Corp. ile bağlantılı değildir.
```

### Pictures

| What | Size | Required |
| --- | --- | --- |
| Store icon | 128×128 | yes (in the package: `public/icon/128.png`) |
| Screenshots | 1280×800 (or 640×400), 1 to 5 | at least 1 |
| Small promo tile | 440×280 | yes |
| Marquee promo tile | 1400×560 | no |

The screenshots, in this order (made from a demo account with your own posts
and public posts of well-known brands; the files are in `store/screens`, which
is not in git):

1. Before and after: X's own bookmarks page beside the same page with the extension.
2. The bookmarks in two columns, with the category list on the side.
3. The small window that opens right after bookmarking a post.
4. A shared category opened from a link.

**Official URL / homepage:** https://github.com/alperferitko/better-bookmarks-for-x

**Support URL:** https://github.com/alperferitko/better-bookmarks-for-x/issues

## Privacy practices tab

**Single purpose:**

```
Organizing the user's X (Twitter) bookmarks inside x.com's own bookmarks page: categories, pinning, columns, sharing a category as a link, and optional AI sorting with the user's own key.
```

**Permission justifications:**

- **storage:** Keeps the user's settings, and the IDs of the X accounts used so each account's bookmarks are kept apart. A small copy of the user's categories (names, emoji, order and the IDs of the posts in each) is kept in Chrome's own sync storage so the categories are the same in the user's other Chrome browsers; the user can turn this off. Nothing is uploaded to any server of the developer.
- **unlimitedStorage:** The archive of bookmarks (post text, author, media addresses) lives in the extension's IndexedDB on the user's device. Archives of several thousand bookmarks with categories and tags can go beyond the default quota.
- **scripting:** Injects the bookmarks interface and the small filing window into x.com only when the user opens their bookmarks or bookmarks a post, instead of loading them on every page.
- **contextMenus:** Adds "Send feedback" and "Source code" to the right-click menu of the toolbar icon.
- **Host permission x.com / twitter.com:** The extension works only there: it adds its interface to the bookmarks page and reads the bookmark pages X itself sends to the user's browser.
- **Host permission cdn.syndication.twimg.com:** X's public embedded-post service, used only to show the posts of a category someone shared with the user. Requests carry no cookies.
- **Optional host permissions (api.anthropic.com, api.openai.com, generativelanguage.googleapis.com, localhost):** Requested only when the user turns on AI sorting and chooses that provider, so the browser can call it directly with the user's own key.

**Remote code:** No, I am not using remote code. (Everything runs from the package; the AI providers only return text.)

**Data usage** — tick:

- **Website content** — only when the user switches on AI sorting: the text of each new bookmark is sent directly from the browser to the AI provider the user chose, with the user's own key. Nothing reaches the developer.

Leave everything else unticked (the extension does not collect personally
identifiable information, health, financial, authentication, personal
communications, location, web history or user activity).

Then tick all three certifications:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** https://github.com/alperferitko/better-bookmarks-for-x/blob/main/PRIVACY.md

## Distribution tab

- **Payments:** Free of charge.
- **Visibility:** Public.
- **Regions:** All regions.

## Account

- **Trader status (EEA):** non-trader — the extension is free, with no ads or sales.
