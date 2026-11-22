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
  'ui.incomplete': 'Waiting for this post’s content. Open X’s classic view and scroll your list to fetch it.',
  'ui.emptyArchive': 'No bookmarks here yet. Open X’s classic view from the settings and scroll your list; they will show up here.',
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
  'ui.incomplete': 'Bu gönderinin içeriği bekleniyor. Getirmek için X’in klasik görünümünü açıp listeni kaydır.',
  'ui.emptyArchive': 'Burada henüz yer işareti yok. Ayarlardan X’in klasik görünümünü açıp listeni kaydır; burada görünürler.',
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
};

const messages: Record<string, Record<MessageKey, string>> = { en, tr };

let locale = 'en';

export function setLocale(lang: string | null | undefined): void {
  const base = (lang ?? '').toLowerCase().split('-')[0] ?? '';
  locale = Object.hasOwn(messages, base) ? base : 'en';
}

export const getLocale = (): string => locale;

export function t(key: MessageKey, params: Record<string, string> = {}): string {
  const template = messages[locale]![key] ?? en[key];
  return template.replace(/\{(\w+)\}/g, (_, name: string) => params[name] ?? '');
}

/** "Chinese", "Çince"... the name of a language in the interface language. */
export function languageName(code: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}
