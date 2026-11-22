# X Bookmark Arşivi ("Raf") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** X bookmark'larını otomatik yakalayan, kategorilere ayıran, çok sütunlu ızgarada (videolar dahil) gösteren, sürükle bırak ile sıralanan ve isteğe bağlı yapay zeka ile etiketlenen bir Chrome eklentisi.

**Architecture:** x.com sayfasında iki content script çalışır: MAIN dünyasındaki `interceptor` sayfanın GraphQL yanıtlarını kopyalar, izole dünyadaki `bridge` bunları ayrıştırıp arka plana yollar. Arka plan (service worker) IndexedDB'ye yazar ve etiketleme sırasını işletir. Arşiv, eklentinin kendi tam sayfasıdır ve yalnızca depo katmanı (`lib/repo.ts`) üzerinden okur/yazar; X'e bağımlı tek yer `lib/x/` klasörüdür.

**Tech Stack:** TypeScript, WXT (Manifest V3), React 18, Dexie (IndexedDB), dnd-kit, @wxt-dev/i18n, Vitest + fake-indexeddb + @testing-library/react.

**Spec:** `docs/2026-11-21-x-bookmark-arsivi-design.md` (uygulayan her görevden önce ilgili bölümü okur).

## Revizyon 2 (spec'in "Revizyon 2" bölümüne göre; aşağıdaki görevlerde çelişen her şeyin yerine geçer)

**Mimari değişiklik:** `entrypoints/archive/` yok. Arayüz, `x.com/i/bookmarks` rotasında X'in ana sütununun üzerine shadow DOM içinde yerleşen bir content script'tir. Veritabanı arka planda (eklenti kökeni) kalır; arayüz ona mesajla erişir.

- **Yığın:** React yerine Preact (`preact/compat`, dnd-kit bununla çalışır).
- **Girişler:** `interceptor.content.ts` (MAIN, tüm x.com, pasif), `bridge.content.ts` (izole, tüm x.com, küçük: ayrıştırma, görülen tweet belleği, rota takibi, basılı tutma dinleyicisi), `ui.content.ts` (`registration: 'runtime'`; bridge rota `/i/bookmarks` olunca ya da hızlı seçici ilk kez gerekince arka plandan `chrome.scripting.executeScript` ile ister; bir kez yüklenir). İzinlere `scripting` eklenir.
- **Rota takibi:** interceptor `history.pushState/replaceState` + `popstate`'i sarıp `raf-route` mesajı yollar; yoklama (polling) yok.
- **Yerleşim:** `ui` `[data-testid="primaryColumn"]`'u bulur; bulunamazsa hiçbir şey yapmaz (klasik görünüm kalır) ve `health` olayı yollar. Bulursa `document.documentElement`'e `raf-active` sınıfı ekler: X'in bookmark listesi ve sağ sütun görsel olarak gizlenir (DOM'da kalır, yakalama sürer), ızgara ana + sağ sütun genişliğini kaplar. "Klasik görünüm" düğmesi sınıfı kaldırır; tercih `settings.classicView`'da. Rota değişince sınıf kaldırılır.
- **Yeni dosya `lib/rpc.ts`:** `export function call<K extends keyof RepoApi>(method: K, ...args: Parameters<RepoApi[K]>): Promise<Awaited<ReturnType<RepoApi[K]>>>` (content script → arka plan; `RepoApi` = `lib/repo.ts`, `lib/settings.ts`, `lib/backup.ts`, `lib/tagger/suggest.ts` dışa aktarımları) ve `export function onChanged(cb: (tables: ('bookmarks'|'categories'|'settings')[]) => void): () => void` (arka plan her yazmadan sonra x.com sekmelerine `raf-changed` yayınlar). Görev 4'e eklenir; testi: sahte `chrome.runtime` ile çağrı yönlenir, bilinmeyen yöntem reddedilir, yalnızca eklentinin kendi content script'inden gelen mesaj (`sender.id === chrome.runtime.id`) kabul edilir.
- **Görev 1:** arşiv sayfası adımları yerine: simge tıklaması açık bir x.com sekmesi varsa onu `https://x.com/i/bookmarks`'a götürür, yoksa yeni sekme açar. Doğrulama: eklenti yüklenir, x.com açılır, konsolda hata yok.
- **Görev 2 Step 7:** video denemesi x.com üzerinde: `ui` ile sayfaya shadow DOM içinde `<video>`, `<img>` ve stil eklenir; X'in CSP'si altında stilin uygulandığı, görsel ve videonun yüklendiği doğrulanır; sonuç `docs/spike-notes.md`'ye yazılır.
- **Görev 6:** dosyalar `entrypoints/ui.content.tsx` + `components/*`; `useLive` Dexie `liveQuery` yerine `call` + `onChanged` kullanır. Ek davranış: yalnızca görünen kartlar çizilir (satır sanallaştırma; 2000 bookmark'ta kaydırma akıcı kalır); ızgara X'in açık/koyu/loş temasına uyar (X'in `body` arka plan rengi okunur) ve X'in yazı tipini kullanır; ayarlar aynı görünümde açılan paneldir. Ek testler: `primaryColumn` yoksa `mount()` `false` döner ve DOM'a dokunmaz; rota değişince `raf-active` kalkar.
- **Görev 9:** içe aktarma sırasında klasik görünüm geçici olarak açılır (X'in listesi kaydırılabilsin), üstünde ilerleme şeridi durur; bitince ızgaraya dönülür. Ayrı sekme açılmaz.
- **Görev 11:** sağlayıcılar `lib/tagger/providers/anthropic.ts`, `openai.ts`, `gemini.ts`, `openai-compatible.ts` (özel taban adres; anahtar boş olabilir). `Settings`: `provider: 'anthropic'|'openai'|'gemini'|'custom'|null`, `apiKey`, `customBaseUrl`, `model` (sağlayıcı başına varsayılan; kullanıcı değiştirebilir). Sağlayıcı adresleri `optional_host_permissions`'ta; seçilince `chrome.permissions.request` ile istenir, reddedilirse sağlayıcı kaydedilmez. Özel adres için maliyet tahmini gösterilmez ("yerel/özel"). Ayarlarda "yapay zekaya giden veriler" listesi ve güven metni. Her sağlayıcı için uygulayan güncel API belgesini okur (Anthropic için `claude-api` skill'i).
- **Görev 13:** seçici ve bildirim `ui` paketindedir; bridge yalnızca tek bir devredilmiş `pointerdown`/`contextmenu` dinleyicisi tutar.
- **Görev 14 ekleri:** `PRIVACY.md` (güven vaadi, tek kaynak; README ve ayarlar aynı maddeleri kullanır); Chrome Web Store hazırlığı (`docs/store/`: açıklama EN+TR, her izin için gerekçe, gizlilik beyanı, ekran görüntüsü listesi); paket boyutu testi: `pnpm build` sonrası `interceptor` + `bridge` toplamı 40 KB altında değilse test başarısız. Mağazaya gönderme kullanıcı tarafından yapılır.

**Global Constraints'e eklenenler / değişenler:** izinler `storage`, `unlimitedStorage`, `alarms`, `scripting`, host `*://x.com/*`, `*://twitter.com/*`; isteğe bağlı host: `https://api.anthropic.com/*`, `https://api.openai.com/*`, `https://generativelanguage.googleapis.com/*`, özel adres için `http://localhost/*`, `http://127.0.0.1/*` (başka özel adres kullanıcı girince istenir). `declarativeNetRequest` ve twimg host izinleri gerekmez. Eklenti X'in DOM'unu yalnızca şuralarda değiştirir: `raf-active` sınıfı, kendi shadow kökleri, bookmark düğmesine programla tık. X'in bir seçicisi bulunamazsa özellik sessizce devre dışı kalır, X bozulmaz.

**Review Focus'a eklenen:** 6. X arayüzü değişmiş (beklenen kapsayıcı yok) → eklenti klasik görünümde kalır, hata fırlatmaz, sayfa kullanılabilir. (Görev 6)

## Global Constraints

- Yalnızca Chromium (Manifest V3). Firefox/Safari yok.
- X'in resmi API'si kullanılmaz; eklenti kendi başına X'e istek atmaz. Tek istisna: içe aktarmada sayfayı kaydırmak.
- X üzerinde yazma işlemi yok. Tek istisna: hızlı kategori seçiminde X'in kendi bookmark düğmesine programla tıklamak.
- Ağ çıkışı yalnızca kullanıcının ayarladığı yapay zeka sağlayıcısına (`https://api.anthropic.com`). Telemetri, analitik, uzak font/script yok.
- İzinler: `storage`, `unlimitedStorage`, `alarms` (etiketleme sırası için), host `*://x.com/*`, `*://twitter.com/*`, `https://api.anthropic.com/*`. Görev 2 gerektirirse `declarativeNetRequest` + `*://video.twimg.com/*`, `*://pbs.twimg.com/*`. Başkası eklenmez.
- Yapay zeka anahtarı yalnızca `chrome.storage.local`'da durur; yedek dosyasına ve loglara yazılmaz.
- Anahtar yokken tüm özellikler (yakalama, kategori, sıralama, arama, yedek) çalışır.
- Kullanıcının elle koyduğu kategori/etiket (`categorySource: 'manual'`) hiçbir otomatik süreçle değişmez; bir kategoriye yerleşmiş bookmark otomatik taşınmaz.
- Birden çok bookmark'a dokunan her yapay zeka işleminden önce adet + yaklaşık maliyet gösterilip onay alınır.
- Arayüz metinleri kod içine yazılmaz; `locales/en.yml` ve `locales/tr.yml` üzerinden gelir.
- Manifest'te sabit `key` bulunur (eklenti kimliği klasör taşınınca değişmesin).
- Lisans MIT. Çalışma adı "Raf"; ad tek yerde (`locales/*.yml` → `app.name`, `package.json`) tutulur.
- Gerçek X yanıtları kişisel veri içerir: ham dökümler `.gitignore`'daki `fixtures-raw/` içinde kalır; depoya yalnızca anonimleştirilmiş `lib/x/fixtures/*.json` girer.

## Review Focus

1. Bookmark listesinde silinmiş / erişilemeyen tweet (tombstone) ya da metinsiz, yalnızca medyalı tweet → o giriş atlanır ya da boş metinle kaydedilir, aynı yanıttaki diğer tweet'ler kaybolmaz. (Görev 3)
2. Aynı tweet tekrar yakalanır (yeniden kaydırma, ikinci içe aktarma) → kopya oluşmaz; kategori, sıra, sabitleme, etiketler korunur. (Görev 4)
3. Etiketleme sürerken service worker kapanır → `pending` kayıtlar bir sonraki açılışta kaldığı yerden devam eder, hiçbiri sonsuza dek `pending` kalmaz. (Görev 11)
4. Kategori adında büyük/küçük harf ve boşluk farkı ("Site Tasarımı" / " site tasarımı ") → tek kategori; boş ad reddedilir. (Görev 4)
5. Bozuk ya da daha yeni sürümden gelen yedek dosyası → açık hata mesajı, veritabanına hiçbir şey yazılmaz. (Görev 10)

---

## File Structure

```
wxt.config.ts                      manifest, izinler, sabit key
entrypoints/
  background.ts                    mesaj yönlendirme, simge tıklaması → arşiv sekmesi
  interceptor.content.ts           MAIN world: fetch/XHR yanıtlarını kopyalar
  bridge.content.ts                izole dünya: ayrıştırır, görülen tweet belleği, hızlı seçici, içe aktarma kaydırıcısı
  archive/index.html, main.tsx     arşiv sayfası girişi
lib/
  types.ts                         Tweet, Bookmark, Category, Settings, mesaj tipleri
  x/endpoints.ts                   URL → işlem adı
  x/parse.ts                       ham yanıt → Tweet[] / klasörler
  x/fixtures/*.json                anonim örnek yanıtlar
  db.ts                            Dexie şeması
  repo.ts                          tüm okuma/yazma kuralları
  capture.ts                       CaptureEvent → repo çağrıları
  search.ts                        metin eşleştirme
  backup.ts                        dışa/içe aktarma
  importer.ts                      kaydırma döngüsü (saf mantık)
  tagger/provider.ts               sağlayıcı arayüzü + sonuç temizleme
  tagger/claude.ts                 Claude istemcisi
  tagger/queue.ts                  sıra, yeniden deneme
  tagger/suggest.ts                etiketten kategori önerisi
  settings.ts                      chrome.storage.local sarmalayıcı
components/                        Sidebar, Grid, Card, Detail, SettingsPanel, ImportPanel, CategoryPicker
locales/en.yml, tr.yml
```

---

### Task 1: İskelet

**Files:** Create: `package.json`, `wxt.config.ts`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `LICENSE`, `entrypoints/background.ts`, `entrypoints/archive/index.html`, `entrypoints/archive/main.tsx`, `locales/en.yml`, `locales/tr.yml`

**Interfaces:** Produces: `pnpm dev` (WXT geliştirme), `pnpm build`, `pnpm test` (Vitest), `pnpm typecheck`.

- [ ] **Step 1:** `git init`; WXT React şablonuyla projeyi kur (`pnpm dlx wxt@latest init . --template react`), `dexie`, `@dnd-kit/core`, `@dnd-kit/sortable`, `@wxt-dev/i18n`, dev: `vitest`, `fake-indexeddb`, `@testing-library/react`, `jsdom` ekle.
- [ ] **Step 2:** `wxt.config.ts`: Global Constraints'teki izinler; `action` (popup'sız); `default_locale: 'en'`; sabit `key` üret (`openssl genrsa 2048` → public key base64) ve manifest'e koy, özel anahtarı depoya koyma.
- [ ] **Step 3:** `background.ts`: `action.onClicked` → arşiv sayfası açık bir sekme varsa ona geç, yoksa `archive.html` sekmesi aç.
- [ ] **Step 4:** `archive/main.tsx`: `app.name` çevirisini basan boş sayfa. `.gitignore`: `fixtures-raw/`, `.output/`, `.wxt/`, `*.pem`.
- [ ] **Step 5:** Doğrula: `pnpm build` hatasız; `.output/chrome-mv3` Chrome'a "paketlenmemiş" yüklenir, simgeye iki kez tıklamak tek sekme açar; `pnpm typecheck` temiz.
- [ ] **Step 6:** Commit: `chore: scaffold extension`.

### Task 2: Risk denemesi (yakalama + video) ve örnek yanıtlar

Bu görev kullanıcının X oturumu açık tarayıcısını gerektirir; atılacak kod değil, kalıcı `interceptor`'ın ilk hali ve kararların kaydıdır.

**Files:** Create: `entrypoints/interceptor.content.ts`, `lib/x/endpoints.ts`, `lib/x/endpoints.test.ts`, `lib/x/fixtures/*.json`, `docs/spike-notes.md`

**Interfaces:** Produces:
```ts
// lib/x/endpoints.ts
export type XOperation = 'Bookmarks'|'BookmarkFolderTimeline'|'BookmarkFoldersSlice'|'CreateBookmark'|'DeleteBookmark'|'BookmarkToFolder'|'Timeline';
export function classifyRequest(url: string): XOperation | null;
// interceptor → window.postMessage
export type RawCapture = { source: 'raf-interceptor'; operation: XOperation; status: number; requestBody: unknown; response: unknown };
```
`'Timeline'` = tweet içeren diğer listeler (ana akış, tweet detayı, profil, arama). `BookmarkToFolder` = bir tweet'i X klasörüne ekleyen işlem.

- [ ] **Step 1:** Test: `classifyRequest('https://x.com/i/api/graphql/abc123/Bookmarks?variables=…')` → `'Bookmarks'`; `…/CreateBookmark` → `'CreateBookmark'`; `…/HomeTimeline`, `…/TweetDetail` → `'Timeline'`; `https://x.com/i/api/2/notifications/all.json` → `null`. Çalıştır, başarısız gör.
- [ ] **Step 2:** `classifyRequest` yaz (yol `/i/api/graphql/<hash>/<Name>` biçiminde; ad eşleme tablosu tek sabitte). Test geçer.
- [ ] **Step 3:** `interceptor.content.ts` (`world: 'MAIN'`, `runAt: 'document_start'`, matches x.com + twitter.com): `window.fetch` ve `XMLHttpRequest`'i sarar; `classifyRequest` null değilse yanıtın kopyasını (`response.clone().json()`) `RawCapture` olarak `postMessage` eder. Sayfanın kendi isteğini asla geciktirmez ya da değiştirmez; her şey try/catch içinde, hata yutulur.
- [ ] **Step 4:** Geçici döküm: `?raf-dump=1` ile açılan sayfada yakalananları konsola ve indirilebilir JSON'a yazan birkaç satır. Kullanıcıyla birlikte topla: bookmark sayfası (2 sayfa), bir klasör içi, klasör listesi, bookmark ekleme, silme, klasöre ekleme, ana akış, tweet detayı (thread), alıntılı tweet, video, GIF, çoklu görsel, uzun (note) tweet, silinmiş tweet içeren liste. Ham dosyalar `fixtures-raw/`.
- [ ] **Step 5:** Gerçek işlem adlarını Step 1 tablosuyla karşılaştır; farklıysa tabloyu ve testi düzelt (X'in iç adları belgesizdir, burada görülen geçerlidir).
- [ ] **Step 6:** Anonimleştir: kullanıcı adları, kimlikler, metinler uydurma değerlerle değiştirilmiş kopyaları `lib/x/fixtures/` altına koy (yapı aynı kalır). Geçici döküm kodunu sil.
- [ ] **Step 7:** Video denemesi: arşiv sayfasına geçici `<video controls src="<fixture'daki mp4 adresi>">` ve `<img src="<pbs.twimg.com adresi>">` koy. Sonucu `docs/spike-notes.md`'ye yaz: (a) doğrudan oynuyor; (b) oynamıyor → `declarativeNetRequest` ile `Referer: https://x.com/` ekleyince oynuyor (izinleri manifest'e ekle); (c) hiç oynamıyor → kartta önizleme karesi + "X'te aç". Görev 6 bu karara göre yapılır.
- [ ] **Step 8:** Commit: `feat: intercept X responses, add fixtures`.

### Task 3: Tipler ve ayrıştırıcı

**Files:** Create: `lib/types.ts`, `lib/x/parse.ts`, `lib/x/parse.test.ts`

**Interfaces:** Produces:
```ts
export type Media = { type: 'photo'|'video'|'gif'; previewUrl: string; videoUrl?: string; width: number; height: number; durationMs?: number };
export type Author = { id: string; name: string; handle: string; avatarUrl: string };
export type Tweet = { id: string; url: string; author: Author; text: string; createdAt: number; media: Media[]; quoted?: Tweet; conversationId: string };
export type CategorySource = 'manual' | 'ai' | null;
export type TagStatus = 'pending' | 'done' | 'error' | 'skipped';
export type Bookmark = Tweet & { thread: Tweet[]; savedAt: number; categoryId: string | null; categorySource: CategorySource; tags: string[]; manualTags: string[]; pinned: boolean; order: number; tagStatus: TagStatus; removedOnX: boolean; incomplete: boolean };
export type Category = { id: string; name: string; order: number; createdAt: number; xFolderId?: string };
export type XFolder = { id: string; name: string };

// lib/x/parse.ts
export function parseTweets(response: unknown): Tweet[];          // listedeki sırayla, tombstone'lar atlanır
export function parseThread(response: unknown, rootId: string): Tweet[]; // aynı yazarın devam tweet'leri
export function parseFolders(response: unknown): XFolder[];
export function parseMutation(op: XOperation, requestBody: unknown): { tweetId: string; folderId?: string } | null;
```
`incomplete: true` = yalnızca kimliği bilinen, içeriği henüz yakalanmamış bookmark. `manualTags` kullanıcının eklediği, `tags` tümü.

- [ ] **Step 1:** Testleri yaz (fixture'larla):
  - `parseTweets(bookmarksPage1)` uzunluğu fixture'daki tweet sayısı; ilk öğede `author.handle`, `text`, `url === 'https://x.com/<handle>/status/<id>'`.
  - video fixture: `media[0].type === 'video'`, `videoUrl` `.mp4` ile biter ve **en yüksek bitrate'li** varyanttır; `previewUrl` dolu.
  - GIF → `type: 'gif'`; dört görselli tweet → `media.length === 4`.
  - uzun tweet → `text` kısaltılmamış tam metin; metin sonundaki `https://t.co/…` medya bağlantısı metinden çıkarılmış.
  - alıntılı tweet → `quoted.id` dolu, `quoted.quoted === undefined` (tek seviye).
  - **Review Focus 1:** tombstone içeren liste → hata fırlatmaz, diğerleri döner; metinsiz medyalı tweet → `text === ''`, `media.length > 0`.
  - `parseTweets({})`, `parseTweets(null)`, `parseTweets({data:{foo:1}})` → `[]`.
  - `parseThread(tweetDetail, rootId)` yalnızca kök yazarın, kökten sonra gelen tweet'leri döndürür.
  - `parseFolders(foldersSlice)` → `[{id, name}, …]`; `parseMutation('CreateBookmark', body)` → `{tweetId}`; `parseMutation('BookmarkToFolder', body)` → `{tweetId, folderId}`.
- [ ] **Step 2:** Çalıştır (`pnpm test lib/x`), başarısız gör.
- [ ] **Step 3:** Uygula. Yaklaşım: sabit yol yerine yanıt ağacında `instructions[].entries[]` gez; her girişte `tweet_results.result` bul, `TweetWithVisibilityResults` sarmalayıcısını aç; alan adları fixture'lardan okunur (X kullanıcı alanlarını zaman içinde taşıdı, her iki yeri de dene). Her tweet ayrı try/catch: biri bozuksa atla.
- [ ] **Step 4:** Testler geçer. Commit: `feat: parse X timeline responses`.

### Task 4: Veritabanı ve depo kuralları

**Files:** Create: `lib/db.ts`, `lib/repo.ts`, `lib/repo.test.ts`

**Interfaces:** Consumes: Task 3 tipleri. Produces:
```ts
export const INBOX = null; // categoryId: null = Gelen kutusu
export async function upsertBookmarks(tweets: Tweet[], opts: { position: 'top' | 'bottom'; categoryId?: string }): Promise<{ added: string[] }>;
export async function addIncomplete(tweetId: string): Promise<void>;
export async function setThread(tweetId: string, thread: Tweet[]): Promise<void>;
export async function markRemovedOnX(tweetId: string): Promise<void>;
export async function listBookmarks(filter: { categoryId?: string | null; tag?: string }): Promise<Bookmark[]>; // sabitlenenler önce, sonra order artan
export async function moveToCategory(ids: string[], categoryId: string | null, source: 'manual' | 'ai'): Promise<void>;
export async function reorder(id: string, beforeId: string | null, afterId: string | null): Promise<void>;
export async function setPinned(id: string, pinned: boolean): Promise<void>;
export async function setTags(id: string, tags: string[], by: 'manual' | 'ai'): Promise<void>;
export async function deleteBookmark(id: string): Promise<void>;
export async function listCategories(): Promise<Category[]>;
export async function createCategory(name: string, xFolderId?: string): Promise<Category>; // aynı ad varsa onu döndürür
export async function renameCategory(id: string, name: string): Promise<void>;
export async function deleteCategory(id: string): Promise<void>;
export async function reorderCategory(id: string, beforeId: string | null, afterId: string | null): Promise<void>;
export async function counts(): Promise<{ all: number; inbox: number; byCategory: Record<string, number> }>;
export function normalizeName(name: string): string; // trim + tek boşluk + locale'siz küçük harf (karşılaştırma için)
```
Sıra kuralı: `order` sayıdır, küçük olan üsttedir. `position: 'top'` → o kategorideki en küçük `order − 1`; `'bottom'` → en büyük `+ 1`; `reorder` → iki komşunun ortalaması (komşu yoksa ±1). Başka kategoriye taşınan öğe hedefin en üstüne gelir.

- [ ] **Step 1:** Testleri yaz (`fake-indexeddb/auto`):
  - yeni tweet `top` ile eklenince `listBookmarks({})[0]` odur; `bottom` ile eklenince sonuncudur.
  - **Review Focus 2:** var olan bookmark'ı `upsertBookmarks` ile yeniden vermek `added: []` döndürür; `categoryId`, `order`, `pinned`, `tags`, `savedAt` değişmez; `text`/`media` güncellenir; `incomplete: true` olan kayıt tamamlanır (`incomplete: false`).
  - `opts.categoryId` verilen yeni kayıt o kategoride ve `categorySource: 'manual'`; var olan kayıtta `categorySource === 'manual'` ise kategori değişmez, değilse verilen kategoriye geçer.
  - `reorder(c, a, b)` sonrası sıra a, c, b; sabitlenen öğe `listBookmarks`'ta en başta.
  - `moveToCategory([id], cat, 'ai')` → `categorySource: 'ai'`; `'manual'` olan bir kaydı `'ai'` ile taşıma isteği yok sayılır; `categoryId` dolu (ai) bir kaydı `'ai'` ile taşıma isteği de yok sayılır (yerleşen taşınmaz).
  - `setTags(id, ['a'], 'ai')` kullanıcının `manualTags`'ını silmez; `tags` ikisinin birleşimi, küçük harf, tekrar yok.
  - **Review Focus 4:** `createCategory('Site Tasarımı')` sonra `createCategory('  site  tasarımı ')` aynı `id`'yi döndürür; `createCategory('   ')` hata fırlatır; `renameCategory` başka bir kategorinin adına çakışırsa hata fırlatır.
  - `deleteCategory` → içindekiler `categoryId: null`, `categorySource: null`, etiketleri durur.
  - `markRemovedOnX` kaydı silmez, `removedOnX: true` yapar.
  - `counts()` doğru sayar.
- [ ] **Step 2:** Başarısız gör. **Step 3:** `db.ts` (Dexie; `bookmarks` anahtar `id`, indeksler `categoryId`, `tagStatus`, `*tags`; `categories` anahtar `id`) ve `repo.ts` uygula. **Step 4:** Testler geçer. **Step 5:** Commit: `feat: storage and repo rules`.

### Task 5: Yakalama hattı

**Files:** Create: `entrypoints/bridge.content.ts`, `lib/capture.ts`, `lib/capture.test.ts`, `lib/seen-cache.ts`, `lib/seen-cache.test.ts`. Modify: `entrypoints/background.ts`

**Interfaces:** Consumes: `RawCapture`, `parse*`, repo. Produces:
```ts
// lib/types.ts'e eklenir
export type CaptureEvent =
  | { kind: 'bookmarks'; tweets: Tweet[]; folderId?: string }
  | { kind: 'created'; tweetId: string; tweet: Tweet | null; folderId?: string }
  | { kind: 'deleted'; tweetId: string }
  | { kind: 'folders'; folders: XFolder[] }
  | { kind: 'thread'; tweetId: string; thread: Tweet[] }
  | { kind: 'assign'; tweetId: string; categoryId: string }        // hızlı seçiciden (Görev 13)
  | { kind: 'health'; operation: XOperation; ok: boolean; status: number };
// lib/capture.ts
export async function handleCapture(e: CaptureEvent): Promise<void>;
// lib/seen-cache.ts
export class SeenCache { constructor(limit?: number /* 500 */); add(tweets: Tweet[]): void; get(id: string): Tweet | null }
```
Kurallar: `bookmarks` → `upsertBookmarks(tweets, { position: 'bottom', categoryId: klasörün kategorisi })`; `created` → tweet varsa `upsertBookmarks([tweet], { position: 'top' })`, yoksa `addIncomplete`; `folderId` varsa o klasörün kategorisine (`createCategory(name, xFolderId)`, klasör adı bilinmiyorsa beklet); `folders` → her klasör için `createCategory(name, id)` (aynı adlı kategoriyle birleşir); `deleted` → `markRemovedOnX`; `assign` → kayıt varsa `moveToCategory([id], categoryId, 'manual')`, yoksa `chrome.storage.session`'da bekleyen atama olarak sakla ve kayıt gelince uygula; `health` → `settings.lastCaptureOk/lastCaptureError` güncelle. `thread` yalnızca arşivde olan tweet için `setThread`.

- [ ] **Step 1:** Testler: `SeenCache` 501. öğede en eskisini atar; `handleCapture` her olay türü için yukarıdaki kuralı uygular (repo gerçek, `fake-indexeddb`); `assign` kayıttan **önce** gelirse `created` sonrası kategori doğru ve `categorySource: 'manual'`; `created` tweet'siz gelir, ardından `bookmarks` aynı kimliği getirir → `incomplete: false`.
- [ ] **Step 2:** Başarısız gör. **Step 3:** Uygula. `bridge.content.ts`: `message` olayında `source === 'raf-interceptor'` ve `event.source === window` kontrolü; `Timeline` yanıtlarını `SeenCache`'e koyar ve arşivdeki bir tweet'in detayıysa `thread` yollar; `CreateBookmark`'ta `SeenCache`'ten tweet'i ekleyip `created` yollar; ayrıştırma 0 tweet döndürdüyse ve yanıt boş değilse `health ok:false`. `background.ts`: `runtime.onMessage` → `handleCapture`; yeni eklenenleri etiketleme sırasına bildirir (Görev 11'de bağlanır).
- [ ] **Step 4:** Testler geçer. Elle doğrula: x.com'da bir tweet bookmark'la → arşiv sayfasının konsolunda `listBookmarks({})` onu en üstte gösterir; bookmark'ı kaldır → `removedOnX: true`.
- [ ] **Step 5:** Commit: `feat: capture bookmarks live`.

### Task 6: Arşiv sayfası (ızgara, kart, kategoriler)

Görsel dil için uygulayan `frontend-design` skill'ini kullanır; bu görev yapıyı ve davranışı sabitler.

**Files:** Create: `entrypoints/archive/App.tsx`, `components/Sidebar.tsx`, `components/Grid.tsx`, `components/Card.tsx`, `components/Detail.tsx`, `components/MediaView.tsx`, `lib/useLive.ts`, `components/*.test.tsx`. Modify: `locales/*.yml`

**Interfaces:** Consumes: repo. Produces: `useLive<T>(query: () => Promise<T>, deps): T | undefined` (Dexie `liveQuery` sarmalayıcı; veritabanı değişince yeniden çizer); `<Card bookmark onOpen onPin onTagClick />`; `<Grid bookmarks density />`; görünüm durumu `{ view: 'all' | 'inbox' | { categoryId: string }; tag: string | null; query: string; density: 'compact' | 'comfortable' }` `App.tsx`'te.

Davranış (spec "Arşiv sayfası"):
- Izgara: CSS grid, `repeat(auto-fill, minmax(N, 1fr))`, `compact` N=220px, `comfortable` N=300px. Kartlar eşit yükseklikte (medya alanı sabit oran, metin 4 satırda kırpılır) ki soldan sağa okuma sırası = `order` ve sürükle bırak tutarlı kalsın. Masonry kullanılmaz.
- Sol menü: Tümü, Gelen kutusu, kategoriler (sayılarla), "+ Kategori" (satır içi ad girişi), kategori sağ tık/menü: yeniden adlandır, sil (onaylı), Ayarlar.
- Kart: avatar, ad, @kullanıcı, metin, medya, etiketler, sabitle düğmesi, "X'te aç", `removedOnX` ise küçük işaret, `incomplete` ise "içerik bekleniyor" durumu.
- Medya: görseller `loading="lazy"`; video Görev 2 kararına göre: (a/b) `<video controls preload="none" poster>` kart üzerinde oynar, aynı anda tek video; (c) önizleme + X'te aç. GIF sessiz, döngülü.
- Sabitlenenler bölümü üstte; "Tümü"nde tüm sabitlenenler.
- Etikete tık → `tag` süzgeci; süzgeç çubuğunda kaldırılabilir.
- Karta tık → `Detail`: tam metin, tüm medya, alıntı, thread, kategori seçimi, etiket ekle/sil (`setTags(..., 'manual')`), arşivden sil (onaylı).
- Boş durumlar: hiç bookmark yok → içe aktarma çağrısı; kategori boş → kısa açıklama.
- `density` ve son görünüm `settings`'te saklanır.

- [ ] **Step 1:** Bileşen testleri: `Card` uzun metni kırpar ve etiketleri basar; video'lu kartta `video` öğesi `preload="none"`; `Sidebar` sayıları gösterir ve kategoriye tık `onSelect` çağırır; boş ad ile kategori eklenemez; `removedOnX` işareti görünür.
- [ ] **Step 2:** Başarısız gör. **Step 3:** Uygula. **Step 4:** Testler geçer; elle: 1440px genişlikte `comfortable` en az 4 sütun, `compact` en az 5 sütun; pencere daralınca sütun azalır, yatay kaydırma çıkmaz.
- [ ] **Step 5:** Commit: `feat: archive page`.

### Task 7: Sürükle bırak ve sabitleme

**Files:** Modify: `components/Grid.tsx`, `components/Sidebar.tsx`, `components/Card.tsx`. Create: `lib/dnd.ts`, `lib/dnd.test.ts`

**Interfaces:** Produces: `export function neighborsAfterDrop(ids: string[], activeId: string, overId: string): { beforeId: string | null; afterId: string | null }` (ızgaradaki yeni komşular; `reorder`'a verilir).

- [ ] **Step 1:** Testler: `neighborsAfterDrop(['a','b','c'], 'c', 'a')` → `{beforeId: null, afterId: 'a'}`; `('a','c')` → `{beforeId:'c', afterId:null}`; ortaya bırakma → iki komşu.
- [ ] **Step 2:** Başarısız gör. **Step 3:** Uygula: dnd-kit `SortableContext` + `rectSortingStrategy`; kart → kart = `reorder`; kart → sol menüde kategori = `moveToCategory([id], catId, 'manual')` (hedef vurgulanır); kategori → kategori = `reorderCategory`. Sürükleme yalnızca tek kategori görünümünde ve arama/etiket süzgeci yokken sıralar; "Tümü"nde yalnızca kategoriye bırakma çalışır. Sürükleme 6px hareketten sonra başlar (tık ile karışmasın). Sabitlenenler kendi bölümünde ayrıca sıralanır. Klavye: dnd-kit klavye sensörü açık.
- [ ] **Step 4:** Testler geçer; elle: sırala, sayfayı yenile → sıra korunur; kartı kategoriye bırak → o kategorinin en üstünde.
- [ ] **Step 5:** Commit: `feat: drag and drop ordering, pinning`.

### Task 8: Arama

**Files:** Create: `lib/search.ts`, `lib/search.test.ts`. Modify: `entrypoints/archive/App.tsx`

**Interfaces:** Produces: `export function matches(b: Bookmark, query: string): boolean` (boşlukla ayrılmış tüm terimler; metin, alıntı metni, yazar adı, kullanıcı adı, etiketlerde aranır; büyük/küçük harf ve aksan duyarsız).

- [ ] **Step 1:** Testler: `'tasarim'` "Site Tasarımı" etiketli kaydı bulur; `'İSTANBUL'` "istanbul" metnini bulur; `'hero grid'` yalnızca ikisini de içereni bulur; `'@ali'` kullanıcı adını bulur; boş sorgu her şeyi eşler.
- [ ] **Step 2:** Başarısız gör. **Step 3:** Uygula (NFKD + aksan silme + `ı→i` + küçük harf; kütüphane yok). Arama kutusu 150ms gecikmeli; seçili görünüm içinde arar, "tümünde ara" seçeneği.
- [ ] **Step 4:** Testler geçer. Commit: `feat: search`.

### Task 9: İlk içe aktarma

**Files:** Create: `lib/importer.ts`, `lib/importer.test.ts`, `components/ImportPanel.tsx`. Modify: `entrypoints/bridge.content.ts`, `entrypoints/background.ts`

**Interfaces:** Produces:
```ts
export type ImportProgress = { state: 'running' | 'paused' | 'rate-limited' | 'done' | 'stopped'; captured: number; folder?: string };
export function createScroller(io: { scrollStep(): void; capturedCount(): number; wait(ms: number): Promise<void>; rateLimited(): boolean }): { run(): Promise<'done' | 'stopped'>; stop(): void };
```
Sabitler: adım arası 1200–2000 ms (rastgele); art arda 5 adımda yeni tweet gelmezse biter; hız sınırı (HTTP 429) görülürse 60 sn bekler; en fazla 3 kez üst üste 429 → `stopped`.

- [ ] **Step 1:** Testler (sahte `io`, sahte zaman): sayaç 5 adım değişmeyince `'done'`; `stop()` → `'stopped'`; `rateLimited()` true iken 60000 ms `wait` çağrılır; 3 ardışık 429 → `'stopped'`.
- [ ] **Step 2:** Başarısız gör. **Step 3:** Uygula. Akış: arşivde "Tüm bookmark'ları içe aktar" → arka plan `https://x.com/i/bookmarks` sekmesi açar → bridge o sekmede `createScroller` çalıştırır (`scrollStep` = `window.scrollBy(0, innerHeight * 0.9)`); ana liste bitince bilinen her X klasörü için klasör sayfasına gidip yineler; ilerleme arka plan üzerinden `ImportPanel`'e akar; Durdur düğmesi; bitince sekme kapanmaz, arşive odak döner. Kullanıcı elle kaydırırsa da Görev 5 yakalaması aynen çalışır.
- [ ] **Step 4:** Testler geçer; elle: gerçek hesapta içe aktarma tamamlanır, sayı X'teki bookmark sayısıyla tutar, ikinci çalıştırma kopya üretmez.
- [ ] **Step 5:** Commit: `feat: initial import`.

### Task 10: Yedek

**Files:** Create: `lib/backup.ts`, `lib/backup.test.ts`. Modify: `components/SettingsPanel.tsx` (oluştur)

**Interfaces:** Produces:
```ts
export const BACKUP_VERSION = 1;
export type BackupFile = { app: 'raf'; version: number; exportedAt: number; bookmarks: Bookmark[]; categories: Category[]; dismissedSuggestions: string[] };
export async function exportArchive(): Promise<BackupFile>;
export async function importArchive(data: unknown): Promise<{ added: number; skipped: number }>; // geçersizse BackupError fırlatır
export class BackupError extends Error { code: 'invalid' | 'newer-version' }
```
Birleştirme: bookmark kimliği zaten varsa dokunulmaz (`skipped`); kategoriler `normalizeName` ile eşlenir, yedekteki `categoryId`'ler yerel kimliklere çevrilir.

- [ ] **Step 1:** Testler: dışa aktar → veritabanını boşalt → içe aktar → `listBookmarks`/`listCategories` aynı (sıra, sabit, etiket dahil); dışa aktarılan nesnede API anahtarı yok; aynı adlı kategori ikilenmez; **Review Focus 5:** `importArchive('abc')`, `importArchive({app:'raf', version:1})` (alan eksik), bir bookmark'ı bozuk dosya → `BackupError('invalid')` ve veritabanı **değişmemiş**; `version: 2` → `BackupError('newer-version')`.
- [ ] **Step 2:** Başarısız gör. **Step 3:** Uygula (önce tümünü doğrula, sonra tek Dexie işleminde yaz). Ayarlar: "Dışa aktar" `raf-yedek-YYYY-AA-GG.json` indirir; "İçe aktar" dosya seçer, sonucu ve hatayı çevirili mesajla gösterir.
- [ ] **Step 4:** Testler geçer. Commit: `feat: backup export/import`.

### Task 11: Otomatik etiketleme

Uygulayan, Claude istemcisini yazmadan önce `claude-api` skill'ini okur (model kimliği, istek biçimi, görsel girdisi, yapılandırılmış çıktı ve fiyatlar oradan alınır; ezberden yazılmaz).

**Files:** Create: `lib/settings.ts`, `lib/tagger/provider.ts`, `lib/tagger/provider.test.ts`, `lib/tagger/claude.ts`, `lib/tagger/queue.ts`, `lib/tagger/queue.test.ts`. Modify: `entrypoints/background.ts`, `components/SettingsPanel.tsx`

**Interfaces:** Produces:
```ts
export type TagInput = { text: string; author: string; quotedText?: string; imageUrl?: string; categories: string[]; knownTags: string[] /* en sık 50 */ };
export type TagResult = { category: string | null; tags: string[] };
export interface TagProvider { tag(input: TagInput, apiKey: string): Promise<TagResult>; estimateCostUsd(count: number): number }
export class ProviderError extends Error { kind: 'auth' | 'rate-limit' | 'other' }
export function sanitizeResult(raw: unknown, categories: string[]): TagResult;
export function toTagInput(b: Bookmark, categories: Category[], knownTags: string[]): TagInput; // imageUrl = ilk görsel ya da video önizlemesi
export async function processQueue(provider: TagProvider): Promise<void>;
export async function enqueue(ids: string[]): Promise<void>; // tagStatus: 'pending'
// lib/settings.ts
export type Settings = { apiKey: string | null; autoTag: boolean; quickToast: boolean; density: 'compact' | 'comfortable'; dismissedSuggestions: string[]; taggerError: 'auth' | 'rate-limit' | null; lastCaptureOk: number | null; lastCaptureError: number | null; onboardingDone: boolean };
export async function getSettings(): Promise<Settings>; export async function setSettings(patch: Partial<Settings>): Promise<void>;
```
`sanitizeResult`: `category` listedeki bir adla (`normalizeName`) eşleşmiyorsa `null`; etiketler küçük harf, trim, baştaki `#` atılır, 1–30 karakter, tekrar yok, en fazla 5; biçim bozuksa `{category: null, tags: []}`.
Kuyruk: eşzamanlılık 3; `rate-limit` → 2 sn'den başlayıp iki katına çıkan bekleme, en fazla 5 deneme; `auth` → kuyruk durur, `taggerError: 'auth'`; `other` → o kayıt `tagStatus: 'error'`; başarı → `setTags(id, tags, 'ai')` + kategori varsa `moveToCategory([id], catId, 'ai')` + `tagStatus: 'done'`. Anahtar yoksa ya da `autoTag` kapalıysa yeni kayıtlar `tagStatus: 'skipped'`.

- [ ] **Step 1:** Testler: `sanitizeResult` yukarıdaki her kural için (listede olmayan kategori → null; `['#Hero ', 'hero', '']` → `['hero']`; `null`/`'metin'` girdisi → boş sonuç); kuyruk sahte sağlayıcıyla: başarıda etiket+kategori yazılır; `categorySource: 'manual'` kaydın kategorisi değişmez ama etiketleri eklenir; `auth` hatasında kalanlar `pending` kalır ve `taggerError` set edilir; `rate-limit` 5 denemeden sonra `error`; **Review Focus 3:** 3 kayıt `pending` iken `processQueue` yeniden çağrılır (worker yeniden başlamış gibi) → üçü de işlenir, hiçbiri iki kez yazılmaz.
- [ ] **Step 2:** Başarısız gör. **Step 3:** Uygula. `background.ts`: açılışta ve `chrome.alarms` ile dakikada bir `processQueue` (worker uyusa da sıra ilerler); Görev 5'te eklenen yeni kayıtlar `enqueue`. Ayarlar: anahtar alanı (maskeli, "Sına" düğmesi tek istekle doğrular), otomatik etiketleme anahtarı, hata durumu, "hatalıları yeniden dene".
- [ ] **Step 4:** Testler geçer; elle: gerçek anahtarla yeni bir bookmark 10 sn içinde etiketlenir; anahtar silinince yakalama çalışmaya devam eder.
- [ ] **Step 5:** Commit: `feat: AI tagging`.

### Task 12: Kategori önerileri ve yeniden sınıflandırma

**Files:** Create: `lib/tagger/suggest.ts`, `lib/tagger/suggest.test.ts`, `lib/tagger/bootstrap.ts`, `lib/tagger/bootstrap.test.ts`, `components/Onboarding.tsx`. Modify: `lib/tagger/provider.ts`, `lib/tagger/claude.ts`, `components/Sidebar.tsx`

**Interfaces:** Produces:
```ts
export const SUGGEST_THRESHOLD = 5;
export async function tagSuggestions(): Promise<{ tag: string; count: number }[]>; // count ≥ 5, o adda kategori yok, reddedilmemiş; çoktan aza
export async function acceptSuggestion(tag: string): Promise<Category>; // kategori oluşturur; o etiketi taşıyan Gelen kutusu kayıtlarını 'ai' kaynağıyla taşır
export async function dismissSuggestion(tag: string): Promise<void>;
export async function reclassifyInbox(): Promise<number>; // Gelen kutusu'ndakileri 'pending' yapar, adedi döndürür
// TagProvider'a eklenir
proposeCategories(digest: { text: string; author: string }[], apiKey: string): Promise<string[]>; // 5–10 ad
```
`proposeCategories` girdisi: her bookmark'tan ilk 200 karakter; 300 kayıttan fazlaysa eşit aralıklı 300 örnek. Çıktı `normalizeName` ile tekilleştirilir, 5'ten az/10'dan çok gelirse olduğu gibi gösterilir (kullanıcı düzenler).

- [ ] **Step 1:** Testler: 5 kayıtta geçen etiket önerilir, 4'te önerilmez; o adda kategori varsa önerilmez; `dismissSuggestion` sonrası bir daha gelmez; `acceptSuggestion` yalnızca Gelen kutusu'ndakileri taşır, başka kategoridekilere dokunmaz; `reclassifyInbox` kategorili kayıtlara dokunmaz ve `manualTags`'ı korur.
- [ ] **Step 2:** Başarısız gör. **Step 3:** Uygula. İlk kurulum akışı (`Onboarding`, içe aktarma bittiğinde ve anahtar varsa, `onboardingDone` false iken): `proposeCategories` → düzenlenebilir liste (yeniden adlandır, sil, ekle) → adet + `estimateCostUsd` ile onay → kategoriler oluşturulur → tümü `enqueue`. X klasörlerinden gelen kategoriler listede hazır ve işaretli görünür. Sol menüde öneri satırı ("tipografi (7) → kategori yap / gizle"). "Gelen kutusunu yeniden sınıflandır" düğmesi Gelen kutusu görünümünde; yeni kategori oluşturulunca ve anahtar ilk kez girilince tek satırlık öneri olarak da çıkar; hepsi maliyet onayından geçer.
- [ ] **Step 4:** Testler geçer. Commit: `feat: category suggestions and inbox reclassify`.

### Task 13: X üzerinde hızlı kategori seçimi

**Files:** Create: `components/CategoryPicker.tsx`, `components/CategoryPicker.test.tsx`, `lib/x/dom.ts`, `lib/x/dom.test.ts`, `lib/recent.ts`. Modify: `entrypoints/bridge.content.ts`

**Interfaces:** Consumes: `CaptureEvent 'assign'`, `listCategories` (arka plan mesajıyla). Produces:
```ts
// lib/x/dom.ts
export function findBookmarkButton(target: Element): HTMLElement | null;   // [data-testid="bookmark"] ya da "removeBookmark"
export function tweetIdFromButton(btn: Element): string | null;           // en yakın article içindeki /status/<id> bağlantısından
export function isBookmarked(btn: Element): boolean;
// lib/recent.ts
export async function recentCategoryIds(): Promise<string[]>; export async function touchCategory(id: string): Promise<void>; // en fazla 3
```
Sabitler: basılı tutma eşiği 450 ms; bildirim süresi 4000 ms.

- [ ] **Step 1:** Testler (jsdom, X'in tweet işaretlemesinden kesilmiş küçük HTML fixture): `tweetIdFromButton` doğru kimliği verir; alıntılanan tweet'in bağlantısını değil dıştaki tweet'inkini seçer; `CategoryPicker` son 3 kategoriyi üstte gösterir, yazınca süzer, Enter ilk sonucu seçer, Escape kapatır.
- [ ] **Step 2:** Başarısız gör. **Step 3:** Uygula:
  - Seçici ve bildirim shadow DOM içinde (WXT `createShadowRootUi`), X'in stilleriyle karışmaz.
  - **Basılı tutma / sağ tık**: bookmark düğmesinde 450 ms basılı tutma ya da `contextmenu` → seçici düğmenin yanında açılır (varsayılan menü engellenir). Kategori seçilince: tweet bookmark'lı değilse düğmeye programla tıkla, `assign` olayı gönder, `touchCategory`. Basılı tutmadan sonraki `click` yutulur (çift işlem olmasın). Normal tık hiçbir şey açmaz.
  - **Bildirim**: `created` olayı sonrası, `quickToast` açıksa ve seçici bu tweet için kullanılmadıysa sol alt köşede tek satır: çeviri `toast.saved` + "Kategori seç" düğmesi. 4000 ms sonra kaybolur; fare üstündeyken sayaç durur; odak almaz (`aria-live="polite"`); X'in kendi bildirimi görünürse (alt orta) üstüne binmez. Tıklanınca aynı seçici.
  - Ayarlarda `quickToast` anahtarı.
- [ ] **Step 4:** Testler geçer; elle: ana akışta, tweet detayında ve bookmark sayfasında basılı tutma çalışır; normal tık davranışı X'in özgün davranışıyla aynı; seçilen kategori arşivde doğru ve yapay zeka onu değiştirmiyor.
- [ ] **Step 5:** Commit: `feat: quick category picker on X`.

### Task 14: Yakalama sağlığı, çeviri, README, son kontrol

**Files:** Modify: `components/SettingsPanel.tsx`, `entrypoints/archive/App.tsx`, `locales/*.yml`. Create: `README.md`, `README.tr.md`, `lib/locales.test.ts`, `docs/manual-test.md`

- [ ] **Step 1:** Test: `en.yml` ve `tr.yml` aynı anahtar kümesine sahip; hiçbir değer boş değil. Başarısız gör, eksikleri tamamla.
- [ ] **Step 2:** Yakalama uyarısı: `lastCaptureError > lastCaptureOk` ise arşivin üstünde kapatılabilir şerit ("X biçimi değişmiş olabilir, yakalama çalışmıyor olabilir") + sürüm ve sorun bildirme bağlantısı.
- [ ] **Step 3:** README (EN + TR): ne yapar; kurulum (paketlenmemiş yükleme); gizlilik (veri tarayıcıda, yalnızca seçilen yapay zeka sağlayıcısına giden alanların listesi); **eklentiyi kaldırmak veriyi siler, yedek al**; X'in resmi olmayan arayüzüne dayandığı ve kullanım koşulları notu; izinlerin tek tek gerekçesi; bilinen sınırlar (tweet silinirse medya kaybolur, tek cihaz).
- [ ] **Step 4:** `docs/manual-test.md` kontrol listesini yaz ve uygula: temiz kurulum → içe aktarma → ilk kurulum önerisi → canlı bookmark → basılı tutmayla kategoriye atma → sürükle bırak + yenileme → arama → yedek al, eklentiyi kaldır/yükle, yedeği geri yükle → anahtarsız kullanım → X klasörü olan hesapta klasörlerin kategoriye dönüşmesi (Premium hesap gerekir; yoksa fixture testleriyle yetinildiği not edilir).
- [ ] **Step 5:** `pnpm test && pnpm typecheck && pnpm build` temiz. Commit: `docs: readme, manual test; feat: capture health banner`.
