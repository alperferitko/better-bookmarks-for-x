/**
 * Interface text. The language follows X's own page language (not the
 * browser's), so the bookmark view always reads like the rest of the site.
 */
const en = {
  'app.name': 'Better Bookmarks for X',
  'ui.all': 'All bookmarks',
  'ui.inbox': 'Uncategorized',
  'ui.categories': 'Categories',
  'ui.addCategory': 'New category',
  'ui.categoryName': 'Category name',
  'ui.rename': 'Rename',
  'ui.delete': 'Delete',
  'ui.deleteCategoryConfirm': 'Delete this category? Its bookmarks become uncategorized.',
  'ui.settings': 'Settings',
  'ui.layout': 'Layout',
  'ui.layout1': 'List',
  'ui.layoutNote': 'List is X’s own bookmarks page, with the category buttons and this panel added.',
  'ui.layout2': '2 columns',
  'ui.layout3': '3 columns',
  'ui.classicView': 'Switch to X’s classic view',
  'ui.classicNote': 'Hides everything this extension adds.',
  'ui.gridView': 'Back to Better Bookmarks',
  'ui.gotIt': 'Got it',
  'ui.tipCount': '{n} / {total}',
  'tip.settings': 'Change the layout here: 2 or 3 columns, or List to keep X’s own page the way you are used to, with our buttons added.',
  'tip.categories': 'Create categories here and give each one an icon or a small picture.',
  'tip.categorize': 'File a post under one or more categories from this button.',
  'tip.open': 'Click a post to open it on X. Going back returns you to the same spot.',
  'tip.pin': 'Pin the posts you use most so they stay at the top.',
  'tip.remove': 'Remove a post from one category only, or remove it completely.',
  'tip.video': 'Hover over a video to preview it; click for sound and controls.',
  'ui.pinned': 'Pinned',
  'ui.pin': 'Pin to top',
  'ui.unpin': 'Unpin',
  'ui.openOnX': 'Open post on X',
  'ui.category': 'Category',
  'ui.chooseCategory': 'Add to categories',
  'ui.remove': 'Remove',
  'ui.removeFrom': 'Remove from “{name}”',
  'ui.removeEverywhere': 'Remove completely',
  'ui.removeEverywhereNote': 'Also removes the bookmark on X',
  'ui.removeFailed': 'Removed here, but X did not remove the bookmark. You can remove it from X’s own list.',
  'ui.quickToast': 'Offer categories when I bookmark a post',
  'quick.title': 'Add to a category',
  'quick.bookmarks': 'Bookmarks',
  'quick.saved': 'Saved',
  'quick.undo': 'Remove the bookmark',
  'ui.icon': 'Icon',
  'ui.uploadImage': 'Upload a picture',
  'ui.removeIcon': 'No icon',
  'ui.done': 'Done',
  'ui.volume': 'Volume',
  'ui.removedOnX': 'No longer bookmarked on X',
  'ui.incomplete': 'Waiting for this post’s content. It arrives the next time X shows the post in your bookmark list.',
  'ui.emptyArchive': 'No bookmarks here yet. Use “Import all bookmarks” in the settings to bring them in.',
  'ui.emptyView': 'Nothing here yet.',
  'ui.clearTag': 'Clear tag filter',
  'ui.loadError': 'Better Bookmarks could not reach its archive. Reload the page to try again.',
  'ui.showMore': 'Show more',
  'ui.showLess': 'Show less',
  'ui.translatedFrom': 'Translated from {lang}',
  'ui.showOriginal': 'Show original',
  'ui.showTranslation': 'Show translation',
  'ui.previous': 'Previous',
  'ui.next': 'Next',
  'ui.play': 'Play',
  'ui.pause': 'Pause',
  'ui.mute': 'Mute',
  'ui.unmute': 'Unmute',
  'ui.fullscreen': 'Full screen',
  'ui.seek': 'Seek',
  'ui.replies': 'Replies',
  'ui.reposts': 'Reposts',
  'ui.likes': 'Likes',
  'ui.views': 'Views',
  'ui.importAll': 'Import all bookmarks',
  'ui.aiSettings': 'Automatic sorting (AI)',
  'ui.privacy': 'Privacy',
  'ui.sortingStatus': 'Sorting with AI… {done} / {total}',
  'ui.aiStopped': 'Automatic sorting has stopped.',
  'ui.fix': 'Fix',
  'setup.title': 'Bring all your bookmarks in',
  'setup.intro': 'Better Bookmarks keeps its own copy of your bookmarks in this browser so it can sort, pin and show them in columns. Right now it only knows the ones X has already shown on this page.',
  'setup.once': 'This is a one-time step. After it, every new bookmark is added by itself.',
  'setup.count': 'X does not say in advance how many bookmarks you have, so the number is counted live as they come in.',
  'setup.time': 'It takes about a minute per 1,000 bookmarks. Keep this tab open while it runs. X allows roughly 10,000 in one go; beyond that the import pauses and you continue a few minutes later.',
  'setup.how': 'It works by scrolling X’s own list for you. No password, no login and no access token is asked for or used.',
  'setup.start': 'Import all my bookmarks',
  'setup.later': 'Not now',
  'setup.laterNote': 'You can start it any time from the settings.',
  'setup.next': 'Continue',
  'setup.back': 'Back',
  'setup.close': 'Close',
  'setup.aiTitle': 'Sort them automatically? (optional)',
  'setup.aiWhat': 'An AI service of your choice can read each bookmark, give it topic tags and file it under a category, creating categories where needed. Posts you filed yourself are never moved.',
  'setup.aiHow': 'You connect your own account at that service with an API key. Bookmarks go in groups of 15 straight from your browser to the service: the post text, the author’s name and your category names. Nothing else is sent, and nothing is sent to us.',
  'setup.aiTime': 'Extra time: about 5 to 10 minutes per 1,000 bookmarks, in the background. The service bills your own account for this usage.',
  'setup.aiKeyNote': 'The key is stored only in this browser and is sent only to the service you choose.',
  'setup.provider': 'AI service',
  'setup.providerNone': 'None: I will sort by hand',
  'setup.providerCustom': 'Other (OpenAI-compatible, such as a local model)',
  'setup.apiKey': 'API key',
  'setup.keySaved': 'A key is saved. Leave empty to keep it.',
  'setup.model': 'Model',
  'setup.modelDefault': 'Default: {model}',
  'setup.baseUrl': 'Address (base URL)',
  'setup.testing': 'Checking the connection…',
  'setup.errAuth': 'The service rejected this key.',
  'setup.errRate': 'The service is limiting requests right now. It will be tried again shortly.',
  'setup.errNetwork': 'The service could not be reached.',
  'setup.errOther': 'The service answered in an unexpected way. Check the model name.',
  'setup.importing': 'Importing… {n} bookmarks so far',
  'setup.imported': 'Done: {n} bookmarks are in your archive.',
  'setup.paused': 'X asked for a pause after {n} bookmarks. Wait a few minutes, then continue.',
  'setup.stopped': 'Stopped at {n} bookmarks.',
  'setup.resume': 'Continue importing',
  'setup.stop': 'Stop',
  'setup.sorting': 'Sorting with AI… {done} of {total}',
  'setup.sorted': 'Sorting is finished.',
  'setup.sortingNote': 'Sorting carries on in the background while X is open. You can close this window.',
  'setup.privacyTitle': 'Your privacy',
  'setup.privacy1': 'Everything stays in this browser. The extension has no server and its developer receives nothing.',
  'setup.privacy2': 'No login details are asked for. No AI service is ever used behind your back: only the one you connect, with your own key.',
  'setup.privacy3': 'Nothing is shared with anyone, sold, or used for ads or statistics.',
  'setup.privacy4': 'If you connect an AI service, that service handles what it receives under its own privacy terms.',
  'setup.effort': 'Thinking effort',
  'setup.effortLow': 'Low',
  'setup.effortMedium': 'Medium',
  'setup.effortHigh': 'High',
  'ui.copyLinks': 'Copy all links',
  'ui.linksCopied': '{n} links copied',
  'share.copy': 'Share this category',
  'share.copied': 'Category link copied. Anyone with Better Bookmarks for X can open it.',
  'share.mine': "Short links you made",
  'share.mineNote': "Removing a link deletes its list from the service. People who already saved the category keep their copy.",
  'share.unshare': "Remove link",
  'share.unshareFailed': "The link could not be removed. Try again in a moment.",
  'share.copyLong': "Copy long link (nothing is uploaded)",
  'share.shortFailed': "The short link could not be made, so the long one was copied.",
  'setup.aiRisk': "AI services apply their own rules to what they receive. Depending on what you have bookmarked, a service may refuse posts, or limit or suspend your key or account. That is between you and the service you choose: this extension and its developer have no part in it and take no responsibility for it.",
  'ui.reply': "Reply",
  'ui.repost': "Repost",
  'ui.undoRepost': "Undo repost",
  'ui.quote': "Quote",
  'ui.repostFailed': "X did not accept the repost. Try again from the post itself.",
  'ui.sortingNote': 'This can take a while. You can keep using X.',
  'ui.like': 'Like',
  'ui.unlike': 'Undo like',
  'ui.likeFailed': 'X did not accept the like. Try again from the post itself.',
  'ui.more': 'More',
  'ui.editCategory': 'Edit name and icon',
  'share.copyLink': 'Copy share link',
  'share.empty': 'There is nothing in this category to share yet.',
  'share.tooMany': 'Link copied with the first {n} posts. More do not fit in a link.',
  'share.by': 'Shared by {name}',
  'share.save': 'Save category',
  'share.saved': 'Saved to your list',
  'share.remove': 'Remove from my list',
  'share.note': 'Saving keeps this category in your list. Its posts are not added to your own bookmarks.',
  'share.heading': 'Saved from others',
  'share.loading': 'Loading posts…',
  'share.missing': '{n} posts could not be loaded. They may have been deleted or made private.',
  'share.invalid': 'This category link could not be read.',
} as const;

export type MessageKey = keyof typeof en;

const tr: Record<MessageKey, string> = {
  'app.name': 'Better Bookmarks for X',
  'ui.all': 'Tüm yer işaretleri',
  'ui.inbox': 'Kategorisiz',
  'ui.categories': 'Kategoriler',
  'ui.addCategory': 'Yeni kategori',
  'ui.categoryName': 'Kategori adı',
  'ui.rename': 'Yeniden adlandır',
  'ui.delete': 'Sil',
  'ui.deleteCategoryConfirm': 'Bu kategori silinsin mi? İçindekiler kategorisiz kalır.',
  'ui.settings': 'Ayarlar',
  'ui.layout': 'Yerleşim',
  'ui.layout1': 'Liste',
  'ui.layoutNote': 'Liste, X’in kendi yer işaretleri sayfasıdır; üzerine kategori düğmeleri ve bu panel eklenir.',
  'ui.layout2': '2 sütun',
  'ui.layout3': '3 sütun',
  'ui.classicView': 'X’in klasik görünümüne geç',
  'ui.classicNote': 'Bu eklentinin eklediği her şeyi gizler.',
  'ui.gridView': 'Better Bookmarks’a dön',
  'ui.gotIt': 'Anladım',
  'ui.tipCount': '{n} / {total}',
  'tip.settings': 'Görünümü buradan değiştir: 2 ya da 3 sütun, veya Liste ile X’in alıştığın kendi sayfası, bizim düğmelerimiz eklenmiş olarak.',
  'tip.categories': 'Kategorileri burada oluştur, her birine bir ikon ya da küçük resim ver.',
  'tip.categorize': 'Bu düğmeyle gönderiyi bir ya da birkaç kategoriye ekle.',
  'tip.open': 'Gönderiye tıkla, X’te açılsın. Geri döndüğünde kaldığın yerdesin.',
  'tip.pin': 'En çok kullandığın gönderileri sabitle, hep en üstte dursunlar.',
  'tip.remove': 'Gönderiyi yalnızca bir kategoriden ya da tamamen kaldırabilirsin.',
  'tip.video': 'Videonun üzerine gel, önizlemesi oynasın; ses ve denetimler için tıkla.',
  'ui.pinned': 'Sabitlenenler',
  'ui.pin': 'En üste sabitle',
  'ui.unpin': 'Sabitlemeyi kaldır',
  'ui.openOnX': 'Gönderiyi X’te aç',
  'ui.category': 'Kategori',
  'ui.chooseCategory': 'Kategorilere ekle',
  'ui.remove': 'Kaldır',
  'ui.removeFrom': '“{name}” kategorisinden kaldır',
  'ui.removeEverywhere': 'Tamamen kaldır',
  'ui.removeEverywhereNote': 'X’teki yer işaretini de kaldırır',
  'ui.removeFailed': 'Buradan kaldırıldı ama X yer işaretini kaldırmadı. X’in kendi listesinden kaldırabilirsin.',
  'ui.quickToast': 'Gönderi kaydedince kategorileri öner',
  'quick.title': 'Kategoriye ekle',
  'quick.bookmarks': 'Yer işaretleri',
  'quick.saved': 'Kaydedildi',
  'quick.undo': 'Yer işaretini kaldır',
  'ui.icon': 'İkon',
  'ui.uploadImage': 'Resim yükle',
  'ui.removeIcon': 'İkon yok',
  'ui.done': 'Bitti',
  'ui.volume': 'Ses düzeyi',
  'ui.removedOnX': 'X’te artık yer işaretli değil',
  'ui.incomplete': 'Bu gönderinin içeriği bekleniyor. X onu yer işaretleri listende bir sonraki gösterişinde gelir.',
  'ui.emptyArchive': 'Burada henüz yer işareti yok. Hepsini getirmek için ayarlardaki “Tüm yer işaretlerini içe aktar” seçeneğini kullan.',
  'ui.emptyView': 'Burada henüz bir şey yok.',
  'ui.clearTag': 'Etiket süzgecini kaldır',
  'ui.loadError': 'Better Bookmarks arşivine ulaşamadı. Yeniden denemek için sayfayı yenile.',
  'ui.showMore': 'Daha fazla göster',
  'ui.showLess': 'Daha az göster',
  'ui.translatedFrom': '{lang} dilinden çevrildi',
  'ui.showOriginal': 'Orijinali göster',
  'ui.showTranslation': 'Çeviriyi göster',
  'ui.previous': 'Önceki',
  'ui.next': 'Sonraki',
  'ui.play': 'Oynat',
  'ui.pause': 'Duraklat',
  'ui.mute': 'Sesi kapat',
  'ui.unmute': 'Sesi aç',
  'ui.fullscreen': 'Tam ekran',
  'ui.seek': 'İlerlet',
  'ui.replies': 'Yanıtlar',
  'ui.reposts': 'Yeniden gönderiler',
  'ui.likes': 'Beğeniler',
  'ui.views': 'Görüntülenmeler',
  'ui.importAll': 'Tüm yer işaretlerini içe aktar',
  'ui.aiSettings': 'Otomatik kategorilendirme (yapay zeka)',
  'ui.privacy': 'Gizlilik',
  'ui.sortingStatus': 'Yapay zeka ile düzenleniyor… {done} / {total}',
  'ui.aiStopped': 'Otomatik kategorilendirme durdu.',
  'ui.fix': 'Düzelt',
  'setup.title': 'Tüm yer işaretlerini içeri al',
  'setup.intro': 'Better Bookmarks, yer işaretlerini kategorilere ayırabilmek, sabitleyebilmek ve sütunlar halinde gösterebilmek için bu tarayıcıda kendi kopyasını tutar. Şu an yalnızca X’in bu sayfada gösterdiklerini biliyor.',
  'setup.once': 'Bu tek seferlik bir adımdır. Sonrasında her yeni yer işareti kendiliğinden eklenir.',
  'setup.count': 'X kaç yer işaretin olduğunu önceden bildirmiyor; bu yüzden sayı, yer işaretleri geldikçe canlı olarak sayılır.',
  'setup.time': 'Her 1.000 yer işareti yaklaşık bir dakika sürer. Sürerken bu sekmeyi açık tut. X tek seferde kabaca 10.000 yer işaretine izin verir; daha fazlasında içe aktarma duraklar, birkaç dakika sonra devam edersin.',
  'setup.how': 'X’in kendi listesi senin yerine kaydırılarak yapılır. Parola, giriş bilgisi ya da erişim anahtarı istenmez ve kullanılmaz.',
  'setup.start': 'Tüm yer işaretlerimi içe aktar',
  'setup.later': 'Şimdi değil',
  'setup.laterNote': 'İstediğin zaman ayarlardan başlatabilirsin.',
  'setup.next': 'Devam',
  'setup.back': 'Geri',
  'setup.close': 'Kapat',
  'setup.aiTitle': 'Otomatik kategorilendirilsin mi? (isteğe bağlı)',
  'setup.aiWhat': 'Seçeceğin bir yapay zeka servisi her yer işaretini okuyup konu etiketleri verir ve bir kategoriye yerleştirir; gerekirse kategoriyi de oluşturur. Kendi yerleştirdiğin gönderilere dokunulmaz.',
  'setup.aiHow': 'O servisteki kendi hesabını bir API anahtarıyla bağlarsın. Yer işaretleri 15’erli gruplar halinde doğrudan tarayıcından servise gider: gönderi metni, yazarın adı ve kategori adların. Başka hiçbir şey gönderilmez, bize de hiçbir şey gelmez.',
  'setup.aiTime': 'Ek süre: arka planda, her 1.000 yer işareti için yaklaşık 5 ila 10 dakika. Kullanımın ücretini servis senin hesabına yansıtır.',
  'setup.aiKeyNote': 'Anahtar yalnızca bu tarayıcıda saklanır ve yalnızca seçtiğin servise gönderilir.',
  'setup.provider': 'Yapay zeka servisi',
  'setup.providerNone': 'Yok: elle düzenleyeceğim',
  'setup.providerCustom': 'Diğer (OpenAI uyumlu, örneğin yerel bir model)',
  'setup.apiKey': 'API anahtarı',
  'setup.keySaved': 'Kayıtlı bir anahtar var. Korumak için boş bırak.',
  'setup.model': 'Model',
  'setup.modelDefault': 'Varsayılan: {model}',
  'setup.baseUrl': 'Adres (base URL)',
  'setup.testing': 'Bağlantı denetleniyor…',
  'setup.errAuth': 'Servis bu anahtarı kabul etmedi.',
  'setup.errRate': 'Servis şu an istekleri sınırlıyor. Birazdan yeniden denenecek.',
  'setup.errNetwork': 'Servise ulaşılamadı.',
  'setup.errOther': 'Servis beklenmedik bir yanıt verdi. Model adını kontrol et.',
  'setup.importing': 'İçe aktarılıyor… şu ana kadar {n} yer işareti',
  'setup.imported': 'Tamam: arşivinde {n} yer işareti var.',
  'setup.paused': 'X, {n} yer işaretinden sonra ara verilmesini istedi. Birkaç dakika bekleyip devam et.',
  'setup.stopped': '{n} yer işaretinde durduruldu.',
  'setup.resume': 'İçe aktarmaya devam et',
  'setup.stop': 'Durdur',
  'setup.sorting': 'Yapay zeka ile düzenleniyor… {done} / {total}',
  'setup.sorted': 'Düzenleme bitti.',
  'setup.sortingNote': 'Düzenleme, X açıkken arka planda sürer. Bu pencereyi kapatabilirsin.',
  'setup.privacyTitle': 'Gizliliğin',
  'setup.privacy1': 'Her şey bu tarayıcıda kalır. Eklentinin sunucusu yoktur, geliştiricisine hiçbir veri ulaşmaz.',
  'setup.privacy2': 'Hiçbir giriş bilgisi istenmez. Hiçbir yapay zeka servisi arkadan kullanılmaz: yalnızca senin bağladığın servis, senin anahtarınla çalışır.',
  'setup.privacy3': 'Hiçbir şey kimseyle paylaşılmaz, satılmaz; reklam ya da istatistik için kullanılmaz.',
  'setup.privacy4': 'Bir yapay zeka servisi bağlarsan, o servis kendisine gönderileni kendi gizlilik koşullarına göre işler.',
  'setup.effort': 'Düşünme düzeyi',
  'setup.effortLow': 'Düşük',
  'setup.effortMedium': 'Orta',
  'setup.effortHigh': 'Yüksek',
  'ui.copyLinks': 'Tüm bağlantıları kopyala',
  'ui.linksCopied': '{n} bağlantı kopyalandı',
  'share.copy': 'Bu kategoriyi paylaş',
  'share.copied': 'Kategori bağlantısı kopyalandı. Better Bookmarks for X kullanan herkes açabilir.',
  'share.mine': "Oluşturduğun kısa bağlantılar",
  'share.mineNote': "Bir bağlantıyı kaldırmak, listesini servisten siler. Kategoriyi daha önce kaydedenlerdeki kopya onlarda kalır.",
  'share.unshare': "Bağlantıyı kaldır",
  'share.unshareFailed': "Bağlantı kaldırılamadı. Biraz sonra tekrar dene.",
  'share.copyLong': "Uzun bağlantıyı kopyala (hiçbir şey yüklenmez)",
  'share.shortFailed': "Kısa bağlantı oluşturulamadı; bunun yerine uzun bağlantı kopyalandı.",
  'setup.aiRisk': "Yapay zeka servisleri kendilerine ulaşan içeriğe kendi kurallarını uygular. Yer işaretlerine kaydettiklerine bağlı olarak servis bazı gönderileri reddedebilir, anahtarını ya da hesabını kısıtlayabilir veya askıya alabilir. Bu, seninle seçtiğin servis arasındadır: bu eklentinin ve geliştiricisinin bunda bir payı ve sorumluluğu yoktur.",
  'ui.reply': "Yanıtla",
  'ui.repost': "Yeniden gönder",
  'ui.undoRepost': "Yeniden gönderiyi geri al",
  'ui.quote': "Alıntıla",
  'ui.repostFailed': "X yeniden gönderiyi kabul etmedi. Gönderinin kendisinden tekrar dene.",
  'ui.sortingNote': "Bu biraz sürebilir. X'i kullanmaya devam edebilirsin.",
  'ui.like': 'Beğen',
  'ui.unlike': 'Beğeniyi geri al',
  'ui.likeFailed': 'X beğeniyi kabul etmedi. Gönderinin kendisinden tekrar dene.',
  'ui.more': 'Daha fazla',
  'ui.editCategory': 'Adı ve simgeyi düzenle',
  'share.copyLink': 'Paylaşım bağlantısını kopyala',
  'share.empty': 'Bu kategoride henüz paylaşılacak bir şey yok.',
  'share.tooMany': 'Bağlantı ilk {n} gönderiyle kopyalandı. Daha fazlası bir bağlantıya sığmıyor.',
  'share.by': '{name} paylaştı',
  'share.save': 'Kategoriyi kaydet',
  'share.saved': 'Listene kaydedildi',
  'share.remove': 'Listemden kaldır',
  'share.note': 'Kaydetmek bu kategoriyi listende tutar. İçindeki gönderiler kendi yer işaretlerine eklenmez.',
  'share.heading': 'Başkalarından kaydedilenler',
  'share.loading': 'Gönderiler yükleniyor…',
  'share.missing': '{n} gönderi yüklenemedi. Silinmiş ya da gizlenmiş olabilirler.',
  'share.invalid': 'Bu kategori bağlantısı okunamadı.',
};

const messages: Record<string, Partial<Record<MessageKey, string>>> = { en, tr };

/**
 * Every other language X's interface comes in. Each is a small file that is
 * only fetched when X is set to that language (see lib/locale.ts).
 */
export const LOCALE_FILES = [
  'ar', 'bg', 'bn', 'ca', 'cs', 'da', 'de', 'el', 'es', 'eu', 'fa', 'fi', 'fil', 'fr', 'ga', 'gl', 'gu', 'he', 'hi', 'hr', 'hu', 'id',
  'it', 'ja', 'kn', 'ko', 'mr', 'ms', 'nb', 'nl', 'pl', 'pt', 'ro', 'ru', 'sk', 'sr', 'sv', 'ta', 'th', 'uk', 'ur', 'vi', 'zh', 'zh-hant',
] as const;

/** Codes X or browsers use for a language we file under another name. */
const ALIASES: Record<string, string> = { msa: 'ms', no: 'nb', nn: 'nb', in: 'id', iw: 'he', tl: 'fil', 'zh-tw': 'zh-hant', 'zh-hk': 'zh-hant', 'zh-cn': 'zh', 'zh-hans': 'zh' };
const RTL = new Set(['ar', 'fa', 'he', 'ur']);

/** The name we keep a page language under: "en-GB" is "en", "zh-Hant" stays itself. */
export function localeOf(lang: string | null | undefined): string {
  const full = (lang ?? '').trim().toLowerCase();
  const base = full.split('-')[0] ?? '';
  const known = (code: string) => code === 'en' || code === 'tr' || (LOCALE_FILES as readonly string[]).includes(code);
  for (const code of [ALIASES[full], full, ALIASES[base], base]) if (code && known(code)) return code;
  return 'en';
}

let locale = 'en';

/** Adds a language that was fetched after the page loaded. */
export function addMessages(code: string, dictionary: Record<string, unknown>): void {
  if (!(LOCALE_FILES as readonly string[]).includes(code)) return;
  const clean: Partial<Record<MessageKey, string>> = {};
  for (const key of Object.keys(en) as MessageKey[]) {
    const value = dictionary[key];
    if (typeof value === 'string' && value) clean[key] = value;
  }
  messages[code] = clean;
}

export const hasMessages = (code: string): boolean => Object.hasOwn(messages, code);

export function setLocale(lang: string | null | undefined): void {
  const code = localeOf(lang);
  locale = hasMessages(code) ? code : 'en';
}

export const getLocale = (): string => locale;
export const isRtl = (): boolean => RTL.has(locale);

export function t(key: MessageKey, params: Record<string, string> = {}): string {
  const template = messages[locale]?.[key] ?? en[key];
  return template.replace(/\{(\w+)\}/g, (_, name: string) => params[name] ?? '');
}

/** A count, written the way the interface language writes numbers. */
export function formatNumber(value: number): string {
  try {
    return value.toLocaleString(locale);
  } catch {
    return String(value);
  }
}

/** "Chinese", "Çince"... the name of a language in the interface language. */
export function languageName(code: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}
