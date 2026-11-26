# Better Bookmarks for X

X yer işaretlerini x.com'un içinde düzene sokan, ücretsiz bir Chrome eklentisi.
Hesap yok, sunucu yok, hiçbir şey paylaşılmaz. [English](README.md)

## Neler ekler

- **Kategoriler.** Gönderileri emojili ya da küçük resimli kategorilere ayır.
  Bir gönderi birden çok kategoride olabilir. Bir gönderiyi yer işaretlerine
  eklediğin anda yer işareti düğmesinin yanında açılan küçük pencereden tek
  tıkla kategoriye koyarsın.
- **Sabitleme.** Sık döndüğün gönderileri en üstte tut.
- **Sütunlar.** Bir, iki ya da üç sütun; gönderilerin yüksekliğine göre
  dengelenir.
- **Yerinde videolar.** Videolar kartın içinde 720p, tam ekranda 1080p'ye kadar
  oynar.
- **Bir kategoriyi tek bağlantıyla paylaş.** Listenin tamamı x.com'daki
  bağlantının içinde taşınır. Eklentisi olan herkes tek tıkla açar ve kendi
  listesine kaydedebilir.
- **Yedek.** Oluşturduğun her şeyi tek dosyaya kaydet, başka bir tarayıcıda
  geri getir.
- **İstersen yapay zeka ile düzenleme.** Anthropic, OpenAI, Google ya da kendi
  modelini kendi anahtarınla bağla; yeni yer işaretlerin senin için etiketlenip
  kategorilere yerleşsin.
- **46 dil.** Eklenti, X hangi dildeyse o dili konuşur.

X'in kendi işlevlerinin hiçbiri kaybolmaz: eklenti yer işaretleri sayfasına
ekleme yapar, başka hiçbir şeyi değiştirmez.

## Asla yapmadıkları

- **Sunucusu yoktur.** Yer işaretlerin tarayıcında kalır.
- **Parola ya da herhangi bir giriş bilgisi istemez.**
- **Hiçbir yapay zeka servisi arkadan kullanılmaz.** Yapay zeka ile düzenleme
  yalnızca bir servisi kendi anahtarınla sen bağlarsan çalışır.
- **Hiçbir şey kimseyle paylaşılmaz**, satılmaz, reklam için kullanılmaz.

Ayrıntılar [gizlilik politikasında](PRIVACY.tr.md) ([English](PRIVACY.md)).

## Kurulum

- **Chrome Web Mağazası'ndan:** eklenti yayınlanınca bağlantısı burada olacak.
- **Kaynak koddan:** aşağıya bak. Herkes derleyebilir, değiştirebilir ve kendi
  kopyasını kullanabilir.

## Geri bildirim

Fikir de sorun da yazabilirsin. Eklentinin ayarlarındaki ya da araç çubuğu
simgesine sağ tıklayınca açılan menüdeki **Geri bildirim gönder**'i kullan ya
da doğrudan bir
[issue](https://github.com/alperferitko/better-bookmarks-for-x/issues/new/choose)
aç.

## Kendin derlemek

Node 20 ya da üstü ve pnpm gerekir.

```
pnpm install
pnpm build
```

Sonra `chrome://extensions` sayfasını aç, Geliştirici modunu aç, **Paketlenmemiş
öğe yükle**'yi seç ve `.output/chrome-mv3` klasörünü göster.

| Komut | Ne yapar |
| --- | --- |
| `pnpm dev` | Düzenledikçe yenilenen bir kopya çalıştırır |
| `pnpm test` | Testleri çalıştırır |
| `pnpm typecheck` | Tipleri denetler |
| `pnpm i18n:check` | Her dilde her metnin olduğunu denetler |
| `pnpm store` | `store/` içine Chrome Web Mağazası paketini çıkarır |

## Lisans

MIT. Bağımsız bir projedir, X Corp. ile bağlantılı değildir.
