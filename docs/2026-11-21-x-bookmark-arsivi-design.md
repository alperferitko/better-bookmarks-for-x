# X Bookmark Arşivi: Tasarım

Tarih: 2026-11-21 · Durum: onay bekliyor · Çalışma adı: "Raf" (kalıcı ad açık)

## Revizyon 2 (2026-11-21, kullanıcının kararı): "Bookmark 2.0", her şey X'in içinde

Aşağıdaki maddeler, belgenin geri kalanında bunlarla çelişen her şeyin yerine geçer.

1. **Ayrı sayfa yok, indirilecek uygulama yok.** Eklenti X'in kendi web arayüzünü geliştirir. Kullanıcı `x.com/i/bookmarks` adresine (X'in kendi "Yer İşaretleri" menüsünden) girdiğinde X'in tek sütunlu listesi yerine çok sütunlu ızgara, kategoriler, arama ve sabitleme görür. Belgede "arşiv sayfası" denen her şey bu görünümdür. Sağ üstte "Klasik görünüm" düğmesi X'in özgün listesine döner (yapanın kararı: sol menüye yeni düğme eklemek yerine var olan Yer İşaretleri sayfası güncellenir; kullanıcı zaten oraya gidiyor). Ayarlar da bu görünümün içindedir.
2. **Dağıtım:** Chrome Web Store (Chrome, Edge, Brave, Arc; macOS dahil) ve açık kaynak koddan elle yükleme. Safari ilk sürümde yok: Apple, Safari eklentisini App Store'dan indirilen bir uygulama içinde ister, bu da "uygulama indirtmeyelim" kararıyla çelişir.
3. **Yapay zeka bağlantısı:** kullanıcı kendi sağlayıcısını seçip kendi API anahtarını girer: Anthropic (Claude), OpenAI, Google (Gemini) ya da OpenAI uyumlu özel adres (ör. bilgisayarındaki Ollama; bu durumda veri bilgisayardan hiç çıkmaz). ChatGPT/Claude **abonelik hesabıyla giriş** yoluyla bağlanmak mümkün değil; sağlayıcılar bunu üçüncü taraf eklentilere açmıyor, yalnızca API anahtarı çalışır. Sağlayıcının ağ izni yalnızca seçildiğinde, tarayıcının izin penceresiyle istenir.
4. **Güven vaadi (README'de, mağaza sayfasında ve ayarların içinde aynı metinle):** X şifresi ya da giriş bilgisi istenmez; eklentinin sunucusu yoktur; hiçbir veri geliştiriciye ya da üçüncü tarafa gitmez; yapay zeka yalnızca kullanıcının kendi girdiği anahtarla, yalnızca etiketleme için, kullanıcının bilgisayarından doğrudan sağlayıcıya çağrılır ve arka planda başka amaçla kullanılmaz; anahtar yalnızca tarayıcıda durur; analitik ve izleme yoktur; kod açıktır. Ayarlarda "yapay zekaya tam olarak ne gidiyor" listesi görünür.
5. **Hafiflik (ölçülebilir):** X'in her sayfasına yüklenen kod küçük ve pasiftir (hedef: sıkıştırılmamış 40 KB altı, zamanlayıcı ve tüm sayfayı izleyen gözlemci yok); ızgara arayüzü yalnızca Yer İşaretleri sayfasına girilince yüklenir; X'in kendi istekleri geciktirilmez ya da değiştirilmez; ızgarada yalnızca ekrandaki kartlar çizilir, görseller tembel yüklenir, videolar oynat'a basılana kadar indirilmez.
6. **Veri yine eklentinin kendi deposunda** durur (X'in sayfa deposunda değil): X'in kodları erişemez, X'in site verisini temizlemek arşivi silmez.
7. **Video riski büyük ölçüde kalktı:** görünüm x.com'un içinde olduğu için videolar X'in kendi sayfasındaki gibi yüklenir. Yeni risk: X arayüzünü değiştirirse ızgaranın yerleştiği yer kayabilir; bu durumda eklenti kendini kapatıp klasik görünümü gösterir, X'i bozmaz.

## Amaç ve neden

Kullanıcı X'te örnek alacağı çok sayıda içeriği bookmark'lıyor (site tasarımı, video/motion tasarımı, ürün, AI). X'in bookmark listesi tek ve kronolojik olduğu için eskiler aşağıda kalıyor ve konuya göre bulunamıyor: "site tasarımı için birkaç referans lazım" dediğinde karşısına ilgisiz içerikler çıkıyor.

Çözülecek sorun saklamak değil, **konuya göre geri bulmak**. Araç, "X konusunda kaydettiklerimi göster" isteğini birkaç saniyede karşılamalı.

İkincil hedef: yeterince iyi olursa açık kaynak olarak yayınlamak.

## Hedefler

1. X bookmark'larını kullanıcı hiçbir şey yapmadan arşive almak (yeni eklenenler anında, eskiler tek seferlik içe aktarmayla).
2. Her bookmark'ı zengin kart olarak göstermek: yazar, metin, görseller, alıntılanan tweet, video (arşiv içinde oynar).
3. Kategoriler: kullanıcı oluşturur, yeniden adlandırır, siler; bir kategoriye tıklayınca yalnızca o içerikler görünür.
4. Sürükle bırak ile sıralama, kategoriler arası taşıma ve sabitleme.
5. Otomatik etiketleme: her yeni bookmark'a anahtar kelimeler ve bir kategori atanır; tekrar eden anahtar kelimelerden yeni kategori önerilir.
6. Metin, yazar ve etiket üzerinde arama.

## Hedef dışı (ilk sürüm)

- Telefon / başka cihazdan erişim, bulut senkronu.
- Videoları diske indirme (sonraki sürüm adayı).
- Firefox ve Safari.
- X dışındaki kaynaklar.- X üzerinde işlem yapma (bookmark silme, beğenme, gönderi). Araç yalnızca okur.

## Olmaması gerekenler

- X şifresi ya da oturum bilgisi istemek ya da saklamak.
- Kullanıcının açıkça ayarladığı yapay zeka sağlayıcısı dışında herhangi bir sunucuya veri göndermek. Telemetri yok.
- Hesabı riske atacak agresif otomasyon (hızlı, sınırsız kaydırma ya da arka planda istek üretme).
- Yapay zeka anahtarı olmadan kullanılamaz olmak. Anahtarsız kullanıcı her şeyi elle yapabilmeli.

## Kısıtlar

- X'in resmi API'si ücretli; kullanılmayacak. Veri, kullanıcı x.com'da gezerken sayfanın zaten aldığı yanıtlardan okunur. Bu resmi olmayan bir arayüz: biçimi habersiz değişebilir.
- Veri tarayıcıda durur. **Eklenti kaldırılırsa veri silinir**; bu yüzden dışa/içe aktarma ilk sürümde zorunlu.
- Kullanıcı Windows + Chromium tabanlı tarayıcı kullanıyor.

## Yaklaşımlar

| | Özet | Neden seçildi / seçilmedi |
|---|---|---|
| **A. Yalnızca eklenti (seçildi)** | Veri tarayıcıda, arşiv eklentinin tam sayfası | Kurulumu en kolay, sunucusuz, açık kaynakta en kolay yayılır. Kullanıcı seçti. |
| B. Eklenti + yerel uygulama | Veri ve videolar diskte | Videolar kalıcı olur ama kurulum ağır. İleride eklenebilir. |
| C. Eklenti + bulut | Veri Supabase'de, arşiv web sitesi | Telefondan erişim sağlar ama hesap, maliyet ve gizlilik yükü getirir. Kullanıcı için telefon şart değil. |

## Tasarım

### Parçalar

1. **Yakalayıcı** (x.com sayfasında çalışır): sayfanın ağ yanıtlarını dinler.
   - `Bookmarks` yanıtı: bookmark sayfası açıkken gelen tweet'leri arşive yazar.
   - Zaman akışı ve tweet detay yanıtları: görülen tweet'leri geçici bellekte tutar.
   - `CreateBookmark` isteği: kullanıcı bir tweet'i bookmark'ladığında, o tweet geçici bellekten alınıp anında arşive yazılır. Bellekte yoksa "eksik" olarak işaretlenir ve bir sonraki bookmark sayfası ziyaretinde tamamlanır.
   - `DeleteBookmark` isteği: arşivdeki kayıt silinmez, "X'te kaldırıldı" olarak işaretlenir (yapanın kararı: arşiv kullanıcınındır, X'teki temizlik onu bozmamalı).
2. **Ayrıştırıcı**: X'in ham yanıtını arşivin kendi sade biçimine çevirir. X'e bağımlı tek yer burasıdır; kayıtlı örnek yanıtlarla test edilir, böylece X biçimi değiştirdiğinde tek dosya düzeltilir.
3. **Depo**: IndexedDB. Tablolar: bookmark'lar, kategoriler, ayarlar.
4. **Etiketleyici** (arka plan): yeni bookmark'ları sıraya alır, yapay zekaya gönderir, sonucu yazar.
5. **Arşiv sayfası**: eklenti simgesine tıklayınca açılan tam sayfa.

### Bookmark kaydı

Tweet kimliği, bağlantı, yazar (ad, kullanıcı adı, avatar), metin, tarih, medya listesi (tür, önizleme adresi, video için mp4 adresi, boyut), alıntılanan tweet (aynı biçimde, tek seviye), thread ise aynı yazarın devam tweet'leri (yakalandıysa), kaydedilme zamanı, kategori (tek), etiketler (çok), sabit mi, kategori içi sıra, etiketleme durumu, X'te kaldırıldı mı.

Bir bookmark **tek kategoride** durur, **birden çok etiket** taşır (yapanın kararı: sürükle bırak ve "nerede bu" sorusu tek kategoriyle net kalır; çapraz bulma etiket ve aramayla olur).

### İlk içe aktarma

Arşiv sayfasında "Tüm bookmark'ları içe aktar" düğmesi: x.com/i/bookmarks sekmesini açar ve sayfayı insan hızında kaydırır; ilerlemeyi gösterir; kullanıcı durdurabilir; X hız sınırı yanıtı verirse bekler. Kullanıcı sayfayı elle kaydırırsa da aynı yakalama çalışır.

### X'in kendi bookmark klasörleri

Kullanıcının X'te (Premium) oluşturduğu bookmark klasörleri varsa, sormadan aynı adla kategori olarak oluşturulur ve o klasördeki bookmark'lar o kategoriye yerleşir (kullanıcının kararı). Yakalayıcı klasör listesi ve klasör içeriği yanıtlarını da dinler; ilk içe aktarma klasörleri de gezer. Bu yerleşim "elle konmuş" sayılır: yapay zeka değiştirmez. Aynı adda kategori zaten varsa onunla birleşir. Klasörü olmayan kullanıcıda hiçbir şey değişmez.

### Bookmark anında hızlı kategori seçimi (x.com üzerinde)

Kullanıcı X'te bir tweet'i bookmark'larken onu doğrudan bir kategoriye atabilmeli, ama her bookmark'ta önüne bir şey çıkmamalı (kullanıcının kararı). İki yol (biçimi yapanın önerisi):

1. **Basılı tutma**: bookmark düğmesine basılı tutunca (ya da sağ tıklayınca) düğmenin yanında küçük kategori listesi açılır; birine tıklamak hem bookmark'lar hem o kategoriye koyar. Normal tık her zamanki gibi çalışır, hiçbir şey açılmaz.
2. **Küçük bildirim**: normal bookmark'tan sonra ekranın alt köşesinde yaklaşık 4 saniye duran tek satır: `Raf'a kaydedildi · Kategori seç ▾`. Dokunulmazsa kendiliğinden kaybolur; tıklanırsa aynı kategori listesi açılır. Odak çalmaz, sayfayı kaydırmaz, X'in kendi bildirimiyle üst üste binmez. Ayarlardan kapatılabilir.

Kategori listesi: en son kullanılan üç kategori üstte, altında tümü ve yazarak süzme. Burada seçilen kategori "elle konmuş" sayılır; etiketler yine otomatik eklenir. Hiçbir şey seçilmezse bookmark olağan akışla (yapay zeka ya da Gelen kutusu) yerleşir.

### Arşiv sayfası

Temel ilke: X'in listesi tweet'leri alt alta dizdiği için ekranda tek seferde bir tweet görünüyor; arşiv **çok sütunlu ızgaradır**, tek ekranda aynı anda çok sayıda içerik görünür (kullanıcının kararı). Sütun sayısı pencere genişliğine uyar; kullanıcı kart yoğunluğunu (sıkı / rahat) değiştirebilir (yapanın önerisi).

```
┌────────────────┬──────────────────────────────────────────────┐
│ Raf            │ [ Ara…                         ]  [İçe aktar]│
│                ├──────────────────────────────────────────────┤
│ Tümü       412 │ SABİTLENENLER                                │
│ Gelen kutusu 9 │ ┌────────┐ ┌────────┐ ┌────────┐             │
│ ────────────── │ │ video  │ │ görsel │ │ metin  │             │
│ Site tasarımı  │ └────────┘ └────────┘ └────────┘             │
│ Video tasarımı │ SİTE TASARIMI · 86                           │
│ Motion         │ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐  │
│ AI araçları    │ │ kart   │ │ kart   │ │ kart   │ │ kart   │  │
│ + Kategori     │ │ #hero  │ │ #tipo  │ │ #renk  │ │ #grid  │  │
│ ────────────── │ └────────┘ └────────┘ └────────┘ └────────┘  │
│ Öneri: "tipo-  │                                              │
│ grafi" (7) →   │                                              │
│ Ayarlar        │                                              │
└────────────────┴──────────────────────────────────────────────┘
```

- **Gelen kutusu**: kategorisi olmayanlar (anahtarsız kullanımda yeni gelenlerin tümü).
- Kart: yazar, metin (uzunsa kısaltılır), medya, etiketler, sabitle düğmesi, orijinale git. Video kart üzerinde oynar. Karta tıklayınca tam görünüm açılır (tüm metin, tüm medya, alıntı, thread, kategori ve etiket düzenleme).
- Sürükle bırak: kartı kategori içinde sürükle = sırayı değiştir; kartı sol menüdeki kategoriye bırak = taşı; kategorileri sol menüde sürükle = kategori sırası.
- Varsayılan sıra en yeni üstte; kullanıcı bir kartı elle taşıdığı anda o kategori elle sıralamaya geçer ve yeni gelenler en üste eklenir.
- Sabitlenenler kendi kategorisinin en üstünde ayrı bölümde durur; "Tümü" görünümünde tüm sabitlenenler üstte toplanır.
- Etikete tıklamak o etikete göre süzer.
- Görünüm ve tasarım dili uygulama aşamasında ayrıca ele alınacak; yukarıdaki yalnızca yerleşim.

### Otomatik etiketleme

- İsteğe bağlı. Ayarlarda kullanıcı kendi yapay zeka anahtarını girer; anahtar yalnızca tarayıcıda saklanır ve yalnızca o sağlayıcıya gider.
- İlk sürümde tek sağlayıcı: Claude (küçük ve ucuz model). Sağlayıcı katmanı ayrı tutulur, başkaları eklenebilir.
- Modele giden: tweet metni, yazar, alıntı metni, ilk görsel ya da video önizleme karesi, mevcut kategori adları, arşivde en çok kullanılan etiketler.
- Modelden gelen: mevcut kategorilerden biri ya da "hiçbiri", 3 ila 5 küçük harfli kısa etiket. Model var olan etiketleri yeniden kullanmaya yönlendirilir ki aynı kavram beş farklı yazımla dağılmasın.
- Kullanıcının elle koyduğu kategori ya da etiket hiçbir zaman otomatik değiştirilmez.
- **Kategori önerisi**: bir etiket en az 5 bookmark'ta geçiyor ve o adda kategori yoksa sol menüde öneri çıkar. Kabul edilirse kategori oluşur ve o etiketi taşıyan Gelen kutusu içerikleri oraya taşınır; reddedilirse o etiket bir daha önerilmez.
- **Ne zaman sınıflandırılır** (yapanın kararı):
  - Yeni gelen her bookmark bir kez, geldiğinde.
  - **İlk kurulum**: içe aktarma bitince model tüm arşive bakıp 5 ila 10 başlangıç kategorisi önerir; kullanıcı adları düzeltir, siler, ekler ve onaylar; ardından tüm bookmark'lar bu kategorilere dağıtılır. Böylece ilk açılışta dolu bir Gelen kutusu yerine düzenli bir arşiv görülür.
  - **"Gelen kutusunu yeniden sınıflandır"** eylemi: yalnızca Gelen kutusu'ndakileri güncel kategori listesiyle yeniden değerlendirir. Kullanıcı elle başlatır; yeni kategori oluşturulduğunda ya da anahtar sonradan eklendiğinde kısa bir öneri olarak da sunulur.
  - Bir kategoriye yerleşmiş bookmark (elle ya da otomatik) bir daha otomatik taşınmaz.
  - Kategori silinirse içindekiler Gelen kutusu'na döner, etiketleri kalır.
- Birden çok bookmark'ı ilgilendiren her yapay zeka işleminden önce adet ve yaklaşık maliyet gösterilip onay alınır.
- Hata durumunda (anahtar geçersiz, sınır aşıldı) bookmark Gelen kutusu'nda kalır, ayarlarda sorun görünür; yakalama etkilenmez.

### Arama

Metin, yazar adı, kullanıcı adı ve etiketler üzerinde anında arama; seçili kategori içinde ya da tümünde.

### Yedek

Ayarlarda "Dışa aktar" (tek JSON dosyası: bookmark'lar, kategoriler, sıra, etiketler; anahtar hariç) ve "İçe aktar". İçe aktarma tweet kimliğine göre birleştirir.

### Dil

Arayüz Türkçe ve İngilizce; tarayıcı diline göre seçilir.

## Teknik kararlar (yapanın kararı)

- Chrome uzantısı, Manifest V3; Chrome, Edge, Brave, Arc'ta çalışır.
- TypeScript, WXT (eklenti iskeleti), React, Dexie (IndexedDB), dnd-kit (sürükle bırak), Vitest (test).
- İzinler: x.com ve twitter.com sayfaları, depolama (sınırsız), zamanlayıcı (etiketleme sırası için), yapay zeka sağlayıcısının adresi. Video denemesi gerektirirse X'in medya adresleri (video.twimg.com, pbs.twimg.com) ve ağ kuralı izni eklenebilir; bunların dışında izin yok.
- Dağıtım: ilk sürüm depodan "paketlenmemiş" olarak yüklenir. Eklenti kimliği sabitlenir, yoksa klasör taşınınca kimlik değişir ve veri sessizce kaybolur. Chrome Web Store, araç oturduktan sonra ayrı bir iş.
- Lisans: MIT.

## Bilinen riskler

1. **X yanıt biçimi değişir.** Önlem: ayrıştırıcı tek yerde ve örnek yanıtlarla testli; ayrıştırılamayan yanıt arşivi bozmaz, ayarlarda "yakalama çalışmıyor olabilir" uyarısı çıkar.
2. **Videolar eklenti sayfasında oynamayabilir** (X, isteğin geldiği yere göre reddedebilir). İlk iş olarak denenecek. Oynamazsa önlem: eklentinin ağ kuralıyla isteğin başlığını düzeltmek; o da olmazsa kartta önizleme karesi + X'te aç.
3. **Medya adresleri kalıcı değil**: tweet silinirse görsel ve video kaybolur. İlk sürümde kabul edildi; kalıcılık B yaklaşımı ya da indirme özelliğiyle gelir.
4. **X kullanım koşulları**: araç yalnızca kullanıcının kendi oturumunda kendi verisini okur, ek istek üretmez (içe aktarmadaki kaydırma hariç). README'de açıkça yazılacak.

## Uygulayana bırakılanlar

- Görsel tasarım dili, kart ayrıntıları, animasyonlar.
- Dosya ve modül yapısı.
- Kaydırma hızı, sıra tutma yöntemi, arama kitaplığı seçimi.
- Model istem metni ve yaklaşık maliyet hesabı.

## Açık kalanlar (kullanıcıya)

- Kalıcı ad.
- Proje klasörü (öneri: `C:\VSC\<ad>`).
