# Gizlilik Politikası ve KVKK Aydınlatma Metni — Better Bookmarks for X

Son güncelleme: 22 Kasım 2026 · [English](PRIVACY.md)

Better Bookmarks for X, x.com'daki yer işaretleri sayfasına kategoriler,
sabitleme ve sütunlu görünüm ekleyen bir tarayıcı eklentisidir. Bu sayfa,
verilerine ne olduğunu sade bir dille anlatır.

## Kısaca

- **Her şey tarayıcında kalır.** Yer işaretlerin için bir sunucu yoktur.
  Geliştiriciye yer işaretlerin, hesap bilgilerin, kullanım istatistikleri ya
  da hata raporları ulaşmaz. Tek istisna, kısa bağlantıyla paylaşmayı seçtiğin
  kategoridir; aşağıda anlatılmıştır.
- **Hiçbir giriş bilgisi istenmez.** Eklenti X parolanı istemez, okumaz,
  saklamaz; X oturumunu ya da erişim anahtarlarını hiçbir yere kopyalamaz.
- **Hiçbir yapay zeka servisi arkadan kullanılmaz.** Otomatik kategorilendirme,
  sen kendi API anahtarınla bir servis bağlayana kadar kapalıdır. Bağlamadığın
  sürece tek bir yer işareti bile tarayıcından çıkmaz.
- **Hiçbir şey kimseyle paylaşılmaz**, satılmaz; reklam ya da analiz için
  kullanılmaz.

## Eklenti neyi, nerede saklar

Aşağıdakilerin tamamı, cihazındaki tarayıcının kendi depolama alanında tutulur:

| Ne | Neden |
| --- | --- |
| Yer işaretlerinin bir kopyası (gönderi metni, yazarın adı ve kullanıcı adı, medya adresleri, sayılar, tarihler) | Göstermek, sıralamak, sabitlemek ve kategorilere ayırmak için |
| Kategorilerin, etiketlerin, sabitlemelerin ve sıralaman | Kullandığın özellikler |
| Ayarların | Yerleşim, dil, ses düzeyi vb. |
| Girdiysen yapay zeka API anahtarın | Seçtiğin servise istek gönderebilmek için |
| Kullandığın her X hesabının sayısal kimliği | Hesapların yer işaretlerini birbirinden ayrı tutmak için |
| Kaydettiğin paylaşılan kategoriler ve içlerindeki herkese açık gönderiler | X'e her seferinde sormadan yeniden gösterebilmek için |

Yer işaretlerinin kopyası, sen x.com'dayken X'in tarayıcına kendiliğinden
gönderdiği yer işareti sayfaları okunarak oluşturulur. Tek seferlik "tümünü içe
aktar" adımı, X bu sayfaların hepsini göndersin diye X'in kendi listesini senin
yerine kaydırmaktan ibarettir.

Eklentiyi kaldırdığında bunların hepsi silinir. Dilediğin zaman tarayıcının
eklenti ayarlarından da temizleyebilirsin.

## Tarayıcından ne çıkar

Yalnızca aşağıdakiler çıkabilir; her biri doğrudan senin yaptığın bir işlemin
sonucudur:

1. **Bir yer işaretini "tamamen kaldırmak".** Bunu seçtiğinde eklenti, X'in
   kendi yer işareti düğmesinin yapacağı gibi, kendi x.com sayfandan X'e o yer
   işaretini kaldırma isteği gönderir. Bu istek yalnızca X'e gider.

   **Bir gönderiyi beğenmek ya da beğeniyi geri almak.** Gönderinin altındaki
   kalbe bastığında da aynısı olur: eklenti X'in kendi beğeni düğmesine basar
   ya da o düğmenin göndereceği isteği X'e gönderir. Yeniden göndermek ya da
   yeniden gönderiyi geri almak da aynı şekilde çalışır. Bu istekler yalnızca
   X'e gider.
2. **Açarsan, yapay zeka ile otomatik kategorilendirme.** Henüz düzenlenmemiş
   her yer işareti için şu bilgiler **doğrudan tarayıcından, seçtiğin yapay
   zeka servisine** (Anthropic, OpenAI, Google ya da kendi girdiğin bir adres)
   gönderilir: gönderinin metni (en fazla 600 karakter), yazarın görünen adı,
   kategorilerinin adları ve arayüz dilin. Servisin kendi hesabını tanıyabilmesi
   için isteğe API anahtarın eşlik eder. Başka hiçbir şey gönderilmez: X
   hesabın, diğer yer işareti bilgilerin ya da medya gönderilmez.

   X'in kendisinin hassas (yetişkin) içerik olarak işaretlediği gönderiler
   yapay zeka servisine **hiç gönderilmez**; bunlar tarayıcının içinde "NSFW"
   adlı bir kategoriye konur. Yapay zeka servisi başka bir gönderiyi yetişkin
   içerik olarak işaretlerse o da aynı kategoriye konur.

   Yapay zeka servisi, senin seçtiğin ve aranızda kendi sözleşmeniz bulunan
   üçüncü bir taraftır. Kendisine ulaşanı kendi koşulları ve gizlilik
   politikası uyarınca işler; verileri yurt dışında işleyebilir. Bağlamadan
   önce bu metinleri okumanı öneririz. Otomatik kategorilendirmeyi dilediğin
   zaman eklenti ayarlarından kapatabilir, anahtarını silebilirsin.

   Servis, kendisine ulaşan içeriğe kendi kurallarını uygular. Yer
   işaretlerine kaydettiklerine bağlı olarak bazı gönderileri reddedebilir,
   anahtarını ya da hesabını kısıtlayabilir veya askıya alabilir. Bu, seninle
   seçtiğin servis arasındaki bir konudur; bu eklentinin ve geliştiricisinin
   bunda bir payı yoktur ve bundan sorumlu tutulamaz.

3. **Bir kategoriyi paylaşmak.** Paylaşılan bir kategori; adından, emojisinden,
   X kullanıcı adından ve görünen adından, bir de o anda içinde bulunan
   gönderilerin kimliklerinden oluşur. Diğer kategorilerin ve yer işaretlerin
   hiçbir zaman buna dahil olmaz. İki tür bağlantı vardır, hangisini
   kopyalayacağını sen seçersin:

   - **Kısa bağlantı**, bu listeyi projenin küçük servisine (bir Cloudflare
     Worker; kodu projenin `server` klasöründedir) kaydeder ve yalnızca bir
     kimlik taşır. Senin oluşturduğun bir şeyin bir yere yüklendiği tek durum
     budur. Bağlantıya sahip olan herkes listeyi okuyabilir. Liste,
     paylaştığın andaki haliyle saklanır ve sonradan güncellenmez. Serviste
     hesap, çerez ya da servisin kendi tuttuğu bir kayıt (log) yoktur;
     Cloudflare, barındırıcı olarak isteği her web barındırıcısı gibi işler ve
     verileri yurt dışında işleyebilir. Listeyi yeniden kaldırmaya yarayan
     anahtar tarayıcında tutulur: eklentinin ayarlarında oluşturduğun kısa
     bağlantılar listelenir ve her birinin yanındaki düğme onu kaldırır.
     Kaldırılan bağlantı hemen çalışmaz olur; listesi 14 gün boyunca bir
     kenarda tutulur, bu sürede ayarlardan geri getirebilirsin, sonra kalıcı
     olarak silinir. Bir kategoriyi değiştirdikten sonra yeniden paylaşırsan
     önceki bağlantı çalışmaya devam eder ve listesi, 14 gün boyunca kimse
     açmazsa silinir.
   - **Uzun bağlantı**, listenin tamamını bağlantının kendisinde taşır ve
     hiçbir yere yüklenmez: yalnızca senin yapıştırdığın yere gider. Kategori
     menüsünden her zaman kullanılabilir.

4. **Birinin paylaştığı kategoriyi açmak.** Gönderileri gösterebilmek için
   eklenti, X'in herkese açık "gömülü gönderi" servisinden
   (cdn.syndication.twimg.com) her gönderiyi kimliğiyle ister. Bu isteklerde
   çerez ya da giriş bilgisi bulunmaz. Bağlantı kısa bir bağlantıysa liste
   önce kimliğiyle projenin servisinden okunur. Gönderiler sana gösterilir, yer
   işaretlerine eklenmez; kategoriyi kaydetmek yalnızca bağlantısını listende
   tutar.

Eklentide analiz, izleme, reklam ya da uzaktan yüklenen kod yoktur.

## İzinler ve ne işe yaradıkları

- **x.com ve twitter.com erişimi**: arayüzü yer işaretleri sayfasına eklemek ve
  X'in tarayıcına gönderdiği yer işareti sayfalarını okumak için.
- **cdn.syndication.twimg.com erişimi**: X'in gömülü gönderiler için herkese
  açık servisi; yalnızca seninle paylaşılan bir kategorinin gönderilerini
  göstermek için kullanılır.
- **Projenin kısa bağlantı servisi**: yalnızca kısa bir bağlantı
  kopyaladığında ya da açtığında bağlanılır. Bunun için izin istenmez.
- **Depolama**: yukarıda anlatılan arşivi ve ayarları cihazında tutmak için.
- **Betik çalıştırma (scripting)**: arayüzü her sayfada değil, yalnızca yer
  işaretlerini açtığında yüklemek için.

## KVKK kapsamında aydınlatma

6698 sayılı Kişisel Verilerin Korunması Kanunu bakımından:

- **Veri sorumlusu:** Kısa bağlantıyla paylaşmayı seçtiğin kategori dışında
  geliştirici, kişisel verilerini toplamaz, kendisine aktarılmasını sağlamaz
  ve saklamaz. Eklentinin işlediği veriler yalnızca
  senin cihazında, senin denetiminde tutulur. Bu nedenle geliştirici,
  verilerin bakımından veri sorumlusu ya da veri işleyen sıfatı taşımaz.
- **İşlenen veriler ve amaç:** Yukarıdaki tabloda sayılan veriler, yalnızca
  eklentinin özelliklerini sana sunmak amacıyla ve yalnızca cihazında işlenir.
- **Aktarım:** Geliştiriciye ya da geliştiricinin belirlediği herhangi bir
  üçüncü kişiye veri aktarılmaz. Otomatik kategorilendirmeyi açarsan, yukarıda
  2. maddede sayılan veriler senin talimatınla, senin seçtiğin servise,
  doğrudan tarayıcından gönderilir; bu servis yurt dışında bulunabilir.
  Bu özelliği açmak tamamen isteğe bağlıdır ve her zaman kapatılabilir.
- **Hakların (KVKK m. 11):** Kısa bağlantıyla paylaştığın kategori, kaldırılana
  kadar (kaldırıldıktan 14 gün sonra kalıcı olarak silinir) ya da yeniden
  paylaştığın bir kategorinin önceki sürümüyse 14 gün boyunca kimse açmayana
  kadar projenin servisinde saklanır; eklentinin ayarlarından kendin
  kaldırabilirsin, oluşturduğun tarayıcıya artık erişemiyorsan bağlantısıyla
  birlikte geliştiriciye ulaşabilirsin. Bunun dışında geliştiricide sana ait
  hiçbir veri bulunmadığından,
  geliştirici tarafından sağlanabilecek, düzeltilebilecek ya da silinebilecek
  bir kayıt yoktur. Verilerin cihazındadır: eklenti içinde görebilir, eklentiyi
  kaldırarak ya da verilerini temizleyerek silebilirsin. Bağladığın yapay zeka
  servisine ulaşan veriler bakımından haklarını o servise karşı kullanırsın.

## Diğer mevzuat (GDPR, CCPA vb.)

Aynı durum Avrupa Birliği Genel Veri Koruma Tüzüğü (GDPR), Birleşik Krallık
GDPR'ı, Kaliforniya CCPA'sı ve benzeri düzenlemeler için de geçerlidir:
geliştirici hiçbir kişisel veriyi almaz, tutmaz ve satmaz.

Eklenti çocuklara yönelik değildir ve hiç kimseden veri toplamaz.

## Değişiklikler

İleride bir sürüm yukarıdakilerden herhangi birini değiştirirse, bu sayfa
güncellenir ve değişiklik yürürlüğe girmeden önce sürüm notlarında açıklanır.

## İletişim

Bu metinle ilgili soruların için projenin GitHub sayfasında bir kayıt (issue)
açabilir ya da geliştiriciye **alperferitko** GitHub hesabı üzerinden
ulaşabilirsin.

---

Better Bookmarks for X bağımsız bir projedir; X Corp. ile bağlantılı değildir,
X Corp. tarafından desteklenmemekte ve onaylanmamaktadır.
