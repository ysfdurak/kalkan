# Kalkan · Proje rehberi

Yaşayan belge: kod değişince aynı commit'te güncellenir. Ortak altyapı (GitHub, Cloudflare, VPS, Caddy, yedek, güvenlik temeli) ysfdurak.com deposundaki el kitabındadır; burada yalnız Kalkan'a özgü olan var.

## 1. Bir bakışta

| | |
| --- | --- |
| **Ne** | Yaşayan İSG risk değerlendirmesi: ramak kala, saha turu, Fine-Kinney risk kaydı, DÖF ve doğrulama, periyodik kontroller |
| **Kimin için** | Depo ve üretim sahası: çalışan, operasyon yöneticisi, İSG uzmanı, depo müdürü |
| **Canlı adres** | https://kalkan.ysfdurak.com (doğrulandı 1 Aralık 2026; güncel durum: `DURUM.md`) |
| **Depo** | github.com/ysfdurak/kalkan (doğrulandı 1 Aralık 2026; güncel durum: `DURUM.md`) |
| **Durum** | Yayında, sürüm 0.8.0. Gerçek bir iş yerinde pilot henüz yok (ölçütler: §9). V2: kaza kaydı ve kök neden |
| **Kapsam belgesi** | "Kalkan — Kapsam belgesi" (Claude Docs) |
| **Aşama** | Portföy 2. aşama: sunucu var, ücretli API yok |

## 2. Sorun ve kararlar

**Sorun.** Risk değerlendirmesi kanunen yapılır ama sahadaki değişikliği izlemez: dosya imzalanır, sonraki yenilemeye kadar aynı puanlarla durur. Ramak kala defterde kaybolur, DÖF "yapıldı" diye kapanır ama sorun geri gelir, kontrol tarihleri ayrı Excel'lerde durur. Denetimde "bu riski neden 70'ten 30'a indirdiniz?" sorusunun cevabı olan fotoğraf, tarih ve onay bir arada değildir.

**İddia (tek cümle):** Her puan değişikliğinin arkasında kanıt, tarih ve onaylayan olsun.

| Karar | Neden | Bedeli |
| --- | --- | --- |
| Puanı uzman **kaydeder**; Kalkan öneri üretir, puanı kendisi değiştirmez | Risk değerlendirmesini işveren yapar ya da yaptırır ve işverenin kurduğu **ekip** gerçekleştirir: işveren ya da vekili, iş güvenliği uzmanı, işyeri hekimi, çalışan temsilcisi, destek elemanı, bilgi sahibi çalışanlar (RD Yönetmeliği md. 5–6); dokümanı gerçekleştirenlerin hepsi parafe edip imzalar (md. 11(2)). Kalkan'da kaydı uzman girer, puan kaydına "değerlendirme ekibinde kimler vardı" yazılır (isteğe bağlı, ekranda görünür, Excel aktarımında sütun). Otomatik puan savunulamazdı | Ekip onayı akışı yok (karar 17 Aralık 2026): ekip kaydı beyandır, imzanın yerini tutmaz. Uzman bakmazsa öneriler birikir (pano sayıyla gösterir) |
| **Puan düşüşü kanıt ister** (doğrulanmış DÖF ya da kanıtlı önlem kaydı: sorumlu, uygulama tarihi, "sonra" fotoğrafı; 1 Aralık 2026'dan önce yalnız metin yetiyordu, denetim GH-016) | "Kâğıt üstünde iyileşme"yi engeller; denetimin en çok sorduğu soru budur | Uzman için bir alan daha |
| DÖF "yapıldı" ile kapanmaz: sonra fotoğrafı + uzman onayı + 30. gün fotoğrafı | Sahada en sık görülen sorun: kapanan iş birkaç hafta sonra eskiye döner | Amire iki fotoğraf işi |
| Kapanan DÖF'ün konusu 30 gün içinde geri gelirse **sistem yeniden açar** | Bağı insan kurmak zorunda kalmasın | Yanlış bağlanan bildirim DÖF'ü gereksiz açabilir; geri alınınca DÖF eski kapanışına döner (0.7.0, §9e) |
| Ramak kala **anonim** olabilir, takip koduyla geri bildirim | Ramak kala ancak bildiren cezalandırılmayacağına inanırsa gelir | Anonim bildirimde ek soru sorulamaz |
| Demoda **gerçek fotoğraf yok**, hazır sahne görselleri | Ziyaretçi iş yeri fotoğrafı (yüz, plaka, ticari sır) yükleyebilirdi | Demo daha az "gerçek" görünür |
| Demo: **ziyaretçi başına ayrı SQLite dosyası** | Herkes her rolü özgürce dener, birbirinin verisini bozmaz; silmek dosya silmek kadar basit | Disk: alan başına ~200 KB, 200 alan sınırı |
| Pusula bağlantısı **V1.1'e** kaldı | Nabız'da da Pusula bağını kaldırmıştık; V1 kendi ayakları üzerinde durmalı | DÖF'ler Pusula'da görünmüyor |
| Fine-Kinney, 5×5 matris yok | Türkiye'de depo ve üretimde en yaygın yöntem | 5×5 kullanan işyeri için uyarlama gerekir |

## 3. Mimari ve veri akışı

```mermaid
flowchart LR
  T[Telefon<br/>çalışan, amir] --> C[Caddy]
  M[Masaüstü<br/>uzman, müdür] --> C
  C --> W[/api + arayüz/]
  CL[Claude] -->|anahtarla, salt okuma| MCP[/mcp/]
  W --> S[servis.js<br/>rol denetimi, iş akışı]
  MCP --> S
  S --> K[kurallar.js<br/>puan, DÖF makinesi, öneriler]
  S --> DB[(SQLite<br/>alan başına bir dosya)]
  S --> F[foto/<br/>EXIF silinmiş]
```

**Bir bildirimin yolculuğu:**

```
Çalışan QR → #/bildir → POST /api/bildirim (kurumda BILDIRIM_KODU; saatte telefon başına 20, ağ başına 300)
  → servis.bildirimEkle: kategori/bölge/nokta doğrulanır, metin 10-600 karakter, takip kodu üretilir
  → bildirim.durum = 'yeni' → uzmanın gelen kutusu
Uzman → "Riske bağla" → servis.bildirimIsle
  → bildirim.risk = R-01, durum = 'baglandi', not → takip kodundan bildirene görünür
  → dofYenidenAc: R-01'in son 30 günde kapanmış DÖF'ü varsa → durum 'yapiliyor', yeniden_acilma++
Risk kartı açılınca → kurallar.oneriler(son gözden geçirmeden sonra bağlanan ramak kala var mı? → RD Yön. md. 12(2)(ç) "gözden geçir";
                                         son 90 günde ≥3 ramak kala? → "olasılığı 3 → 6 yükselt" eğilim uyarısı, Kalkan'ın kuralı)
Uzman puanı değiştirir → kurallar.puanDegisikligi (düşüşse DÖF ya da yeni önlem şart) → puan_gecmisi + denetim
```

**DÖF durum makinesi** (`kurallar.js → GECISLER`):

```mermaid
stateDiagram-v2
  [*] --> acik: uzman açar
  acik --> yapiliyor: amir/uzman
  acik --> dogrulama: amir/uzman + sonra fotoğrafı
  yapiliyor --> dogrulama: amir/uzman + sonra fotoğrafı
  dogrulama --> kapandi: yalnız uzman (gönderen uzman da kapatabilir; dört göz 0.5.1'de geri alındı)
  dogrulama --> yapiliyor: uzman geri çevirir (not zorunlu)
  kapandi --> yapiliyor: sistem (konu 30 gün içinde geri geldi)
```

## 4. Teknoloji seçimleri

| Seçim | Neden | Elenen |
| --- | --- | --- |
| Node 26 (LTS) + yerleşik `node:sqlite` | Pusula, Destek, Arıza Defteri ile aynı yığın; güvenlik temeli, Dockerfile, Caddy kalıpları aynen | Python/FastAPI: kalıp birliği bozulurdu |
| Bağımlılık: yalnız MCP SDK ve zod | Arayüz düz HTML/JS/CSS, derleme yok; tedarik zinciri yüzeyi küçük | React: bu ekran sayısı için gereksiz |
| Fotoğraf: yeniden kodlama yok, segment temizliği | `sharp` yerli kütüphane ister (imaj büyür, açık yüzeyi artar); EXIF/GPS'i atmak için JPEG segmentlerini ve PNG parçalarını ayıklamak yeter | `sharp`, ImageMagick |
| Yerleşim planı SVG (1000 × 600 birim) | Bölge dikdörtgen, dokunulan nokta `getScreenCTM().inverse()` ile plan koordinatına çevrilir | Harita kütüphanesi |
| Tek sayfa, `#` ile gezinme | Sunucu tek `index.html` sunar; yönlendirme tarayıcıda | Sunucu tarafı şablon |

## 5. Kod turu

| Dosya | Ne yapar, neden böyle |
| --- | --- |
| `src/cekirdek/katalog.js` | Demo deposunun bölgeleri (plan koordinatları) ve ekipmanı (kurumda liste içe aktarılır: `server/ice-aktar.js`), Fine-Kinney ölçekleri, kontrol türleri ve periyotları, başlangıç riskleri, roller ve yetkileri, eşikler. **Yasal sayıların tek yeri**: değişirse yalnız burası değişir. |
| `src/cekirdek/kurallar.js` | Saf işlevler: `puan`, `sinif`, `puanDegisikligi` (düşüş kanıt ister), `dofGecisi` (kim hangi durumdan hangisine), `kontrolDurumu`, `oneriler`. Veritabanı bilmez; bu yüzden testi kolay. |
| `src/cekirdek/uretici.js` | Hikâyeli 12 aylık veri: altı tasarlanmış desen (bkz. §7) + sınırlı arka plan. Tohum sabit, tarihler üretim anına göre kayar. Arka plan bildirimleri, kapanmış DÖF'ün 30 günlük penceresine **düşmez** (düşseydi DÖF'ün yeniden açılması gerekirdi; test bunu denetler). |
| `server/servis.js` | Tek iş kapısı: her işlem `yetki(oturum, '...')` ile başlar, kuralı çağırır, `store.islem()` içinde yazar, `denetim` kaydı bırakır. |
| `server/app.js` | HTTP: oturum çözümü (demo çerezi / kurum oturumu), Origin denetimi, hız sınırları, güvenlik başlıkları, statik dosyalar. Kural içermez. |
| `server/alanlar.js` | Demo alanları: oluştur, aç (en çok 40'ı bellekte), 24 saat sonra sil; MCP için günlük vitrin alanı. |
| `server/foto.js` | JPEG'de APP1–APP15 ve COM, PNG'de görüntü dışı parçalar atılır. Yalnız biçimi doğrulanan JPEG/PNG kabul edilir. |
| `server/mcp.js` | 8 salt okuma aracı; bildiren adı dönmez. |
| `web/app.js` | Rol başına sayfalar (`SAYFALAR.masa`, `.bugun`, `.pano`…), plan çizimi, formlar. `innerHTML` yok, her metin `textContent`. |

**Şöyle daha iyi olur:** `web/app.js` tek dosyada ~800 satır. Rol başına modüllere (`masa.js`, `pano.js`) bölmek okumayı kolaylaştırır; derleme adımı istemeden ES modülleriyle yapılabilir.

## 6. Sunucu ve yayın

Ayrıntı: [SUNUCU_KURULUMU.md](SUNUCU_KURULUMU.md). Özet: Cloudflare'de `kalkan` A kaydı (turuncu bulut) → `bash ~/ysfdurak.com/sunucu/kurulum-kalkan.sh` → konteyner `kalkan`, birim `kalkan_kalkan-data`, Caddy bloğu `kalkan.ysfdurak.com { import uygulama kalkan:8080 }`.

Konteyner sertleştirmesi (compose): salt okunur kök, `/tmp` tmpfs, `cap_drop: ALL`, `no-new-privileges`, bellek 384 MB, 128 süreç, kayıt 3 × 10 MB, port açılmaz.

## 7. Testler

`npm test`: 180 test (24 Aralık 2026) + tarayıcı testleri (CI'da Chrome ile). Başlıcaları:

| Test dosyası | Neyi korur |
| --- | --- |
| `kurallar.test.js` | Fine-Kinney sınırları, kanıtsız düşüşün reddi, DÖF makinesi (amir kapatamaz, fotoğrafsız doğrulama yok), kontrol durumu, önerilerin eşiği ve gözden geçirme sonrası susması |
| `kural-sinirlari.test.js`, `bozma.json` | Kuralların tam sınırı (90. gün, R = 200, kontrolün son günü). `bozma.json` 39 kuralı listeler; haftalık bozma testi her birini bilerek bozar, testler kırmızı olmalı (ysfdurak.com `araclar/bozma`) |
| `uretici.test.js` | Altı hikâye deseni veride; aynı tohum aynı veri; kapanmış DÖF penceresinde bağlı bildirim yok (3 farklı gün kaymasıyla); gelecekte kayıt yok |
| `tarama18.test.js` | Aralık 2026 taraması: anonim bildirenin adı hiçbir kayıtta yok, bugün tarihli kontrol 24 saatin hepsinde sayılır, puan düşürme ve doğrulama kuralları atlanamaz, bildirim sınırı bir telefonu durdurur ötekini durdurmaz |
| `tarama18-yeniden.test.js`, `tarayici/kuyruk_test.py` | Yeniden denetim: eşzamanlı yükleme sınırı, çizim kodu kanıt sayılmaz, eski sürüm izleri, JPEG sonundaki konum verisi; bekleyen bildirimin metni kaybolmaz ve başkasının adıyla gitmez |
| `on-test-18.test.js` | Kör test ön testi (18 Aralık 2026): DÖF'ü doğrulamaya gönderen uzman kendisi kapatabilir (dört göz kullanıcı kararıyla geri alındı; personel kodlu uzman dahil, geçmişte kim gönderdi/kapattı), takvimde olmayan gün, uygunsuz ekipmanın kanıtsız "uygun"a dönmemesi |
| `tests/ekran/ekran.json` | Tarayıcıda ekran testleri (her PR'da): ekranlar arası sayı eşitliği, boş ve geçersiz form, rastgele kullanım, telefon düzeni |
| `api.test.js` | Güvenlik başlıkları, dizin gezme yok, başka siteden istek reddi, roller (çalışan risk kaydını göremez, amir puan değiştiremez), demo IP sınırı, kurum girişi ve çıkışı, bildirim kodu, JPEG'den EXIF/GPS'in silinmesi, bağlanmamış fotoğrafın 1 gün sonra silinmesi, MCP anahtarı ve salt okuma |
| `duzeltme.test.js`, `tarayici/duzeltme_test.py` | Geri alınan bildirim riskin sayısından ve önerisinden çıkar; yeniden açılan DÖF eski kapanışına döner; yanlış tarihli kontrol hesaba girmez, eskisi silinmez; operasyon yöneticisi düzeltemez |
| `denetim-24.test.js`, `kontroller-buyuk.test.js` | Kullanım dışı ekipman, DÖF termini ve iptali, raporlu kontrol; 1.000 ekipmanda Kontroller ekranı |
| `durum-belgesi.test.js` | `DURUM.md` geride kalmış bir sürümü "sonraki adım" diye göstermez |
| `tests/tarayici/duman_test.py` | Dört rolün ana sayfası üç görünümde (masaüstü, koyu, telefon) açılır; konsol hatası, CSP ihlali, yatay taşma yok |

**Örneklem (27.11.2026, yerel, Chromium 390 px):**

| Adım | Beklenen | Gözlenen | Durum |
| --- | --- | --- | --- |
| Çalışan: plana dokunup Rampa 3'te ramak kala | Bölge MK seçilir, takip kodu çıkar | MK, kod 9XUDJVSX | Geçti |
| Uzman: bildirimi R-01'e bağla | R-01 seçili gelir (aynı bölge), not gider | "R-01'e bağlandı" | Geçti |
| Uzman: öneriyi okuyup O 3 → 6 | 270 → 540, tolerans gösterilemez | Aynı | Geçti |
| Uzman: kanıtsız puan düşürme | Reddedilir | "Puan düşürmek için doğrulanmış…" | Geçti |
| Uzman: yalnız metinle önlem yazıp puan düşürme (GH-016) | Reddedilir; fotoğrafsız, tarihi gelecekte ya da 90 günden eski önlem de reddedilir | "Yalnız metinle önlem yazmak…" | Geçti (`tests/api.test.js`, `tests/kurallar.test.js`) |
| Uzman: FL-07 DÖF'ünü onayla | Kapandı, 30. gün beklenir | Aynı | Geçti |
| Çalışan: takip kodu | Uzman notu ve açılan faaliyet görünür | Aynı, kişi adı yok | Geçti |
| Çalışan: risk kaydını aç | 403, "bu rol için değil" | Aynı | Geçti |

> 🧪 **Burada bir test daha yapalım:** Gerçek Android telefonda (Chrome) QR bağlantısıyla bildirim formunu açıp plana parmakla dokunmak ve kurum modunda kameradan fotoğraf çekmek. Kamera izni `Permissions-Policy: camera=(self)` ile açık; gerçek cihazda denenmedi.

> 🧪 **Bir test daha:** Bir İSG uzmanına R-01'in risk kartını ve puan formunu gösterip "bu akış sizin yaptığınız işe uyuyor mu?" diye sormak. Özellikle: Fine-Kinney tablosu, kontrol periyotları ve "puan düşüşü kanıt ister" kuralı.

## 8. Kullanıcı gözüyle inceleme

İlk sürümde 390 ve 1350 px'te, dört rolle gezildi. Bulunan ve düzeltilenler:

| Bulgu | Düzeltme |
| --- | --- |
| Telefonda menü üç satıra yayılıp ekranın üçte birini kaplıyordu | Menü tek satır, yatay kayar; rol seçici markanın yanında |
| Plan yazıları telefonda ~8 px kalıyordu, rampa etiketleri bölge adına biniyordu | Kısa bölge adları (34 birim), rampalar R1–R4, ekipman simgeleri etiketlerden uzağa |
| Bildirim formunda plan beyaz kart üstünde görünmüyordu | Renksiz bölgeler açık zemin rengiyle |
| Bildirim gönderilince ekran değişmiyordu (sonuç, yönlendiricinin geçici kabına yazılıyordu) | Sayfa kalıcı bir köke yazıyor |
| Amirin "sana atanmış" listesinde kapanmış DÖF görünüyordu | Kapanmışlar yalnız "30. gün fotoğrafı" bölümünde |
| Amir, doğrulamadaki işinde neden düğme olmadığını anlamıyordu | "İSG uzmanının onayını bekliyor" notu |
| Uzmanın gelen kutusunda 5S bulgusu İSG bildiriminin önüne geçiyordu | İSG önce |

**Alan uzmanı gözüyle (gerçekçilik):** Eşikler (3 ramak kala / 90 gün, 30 gün, tolerans gösterilemez riskte 7 gün, esaslı riskte 90 gün termin) sahadan ya da mevzuattan gelmeyen, Kalkan'ın kendi varsayılanlarıdır. 0.4.0'dan beri İSG uzmanı **Ayarlar** ekranından değiştirir (`AYAR_TANIMLARI`: aralık, gerekçe zorunlu, her değişiklik denetim kaydında; demoda ziyaretçinin kendi alanında, alan silinince varsayılana döner). RD Yönetmeliği md. 12(2)(ç) önerisi ayar değildir, kapatılamaz. Önerinin metni 3/90 kuralı için "Kalkan'ın eşiği, mevzuat değil" yazar. Fine-Kinney etiketleri Türkiye'de yaygın tablodan (Ankara Üniversitesi açık ders notu); kurum kendi tablosunu yükleyebilir. Kontrol periyotları [doğrulanacak]. Kaynaklar: docs/KIYAS.md §1b ve §5.

**Yöntem uygunluğu denetimi (17 Aralık 2026).** Kural kaynağa ve mevzuata karşı okundu (docs/KIYAS.md §5):

| Bulgu | Önce | Sonra | Test |
| --- | --- | --- | --- |
| Ramak kala (RD Yön. md. 12(2)(ç)) | R-11'e tek ramak kala bağlandı → öneri yok | "mevzuat" önerisi; uzman gözden geçirince susar | `tests/yontem.test.js` B4 |
| Tolerans gösterilemez + uzun termin | R-01 = 540, 365 gün terminli DÖF sessizce açıldı | 409 uyarı, gerekçe en az 10 karakter; gerekçe DÖF olayına ve denetim kaydına yazılır | B3 |
| 12 aylık periyot | 01.03.2023 kontrolü 01.03.2024'te "süresi geçti" | 01.03.2024 son gün (kalan 0), 02.03.2024 geçti; 29.02 → 28.02 | B7 |
| Kaza bildirimi dayanağı | md. 14(2)'nin meslek hastalığı bendi (b) | md. 14/2-a | B9 |
| "Uzman değiştirebilir" iddiası | Belgede vardı, yolu yoktu | Kaldırıldı | B5 |

**Yöntem kararları (kullanıcı, 17 Aralık 2026; 0.4.0).** Denetimin karar bekleyen beş maddesi uygulandı:

| Karar | Önce | Sonra | Test |
| --- | --- | --- | --- |
| Fine-Kinney tablosu | Etiketler K&W ile Ankara notunun karışımı (Ş 7 "iş günü kaybı", Ş 15 "uzuv kaybı") | Türkiye tablosu (Ankara notu: Ş 7 "dış ilk yardım", Ş 15 "iş kaybı"), kaynağı puan formunda ve risk kartında; kurum kendi etiketlerini yükler (değerler ve sınırlar sabit). Eski kurum dosyasında Ş 3/7/15'teki riskler (demo verisinde 8 risk, R-06 = 126 dahil) bir kez listelenir, puan ve sınıf değişmez | `tests/kararlar.test.js` K1 |
| Eşikler | Değiştirilemiyordu (yalnız katalog dosyasında) | Ayarlar ekranı (uzman), 8 eşik, aralık ve gerekçe; denetim kaydı; öneriler yeni eşikle (R-09'a 2 ramak kala: eşik 3'te eğilim yok, 2'de var) | K2 |
| Termin bantları | Yalnız R > 400'e 7 gün | 200–400 (esaslı) riske 90 günden uzak termin uyarı verir, engellemez (R-02 = 240, 120 gün → uyarı, 90 gün → yok) | K3 |
| Puanı kim veriyor | Belge RD'yi uzmanın tek başına imzası gibi anlatıyordu | RD Yön. md. 5–6 ve 11(2) (ekip); puan kaydında "değerlendirme ekibi" alanı, Excel'de sütun; onay akışı yok | K4 |
| NACE ve RD geçerliliği | Yoktu | Kurum ayarında NACE → tehlike sınıfı (7 satırlık doğrulanmış liste, "ikincil kaynaklara göre"), RD tarihi → geçerlilik (2/4/6 yıl), panoda geri sayım, Excel'de sütun; uzman sınıfı gerekçeyle elle değiştirir | K5 |

Neden önce 3/90 vardı? Ürün "kanıt birikince sinyal ver" diye düşünülmüştü; mevzuatın tetikleyicisi ise tek olaydır. İkisi farklı sorulara cevap verir: md. 12(2)(ç) "bu olaydan sonra RD'ye baktın mı?", 3/90 "olasılık tahmini eskidi mi?". İkisi birlikte durur.

**Ders:** Bildirim sonrası boş ekran hatasını 19 test bulmadı; görevle (bir bildirim gönder) bulundu.

**2 Aralık 2026 denetimi (pilot çıkışı öncesi).** "3 dakikalık deneme"nin beş görevi temiz tarayıcıyla, telefonda ve masaüstünde baştan sona yapıldı (bildirim → riske bağlama → puanı 270'ten 540'a gerekçeyle yükseltme → DÖF'ü geri çevirme → takip kodu → pano); beşi de yardımsız tamamlandı. Bulunanlar:

| Bulgu | Düzeltme | Test |
| --- | --- | --- |
| Masam "Sonra fotoğrafına bak; sahada da gördüysen onayla" diyordu ama onay bekleyen DÖF'te hiç fotoğraf yoktu; uzman kanıtı görmeden karar veriyordu | Doğrulama bekleyen DÖF listede önce/sonra fotoğraflarıyla gelir ve satırda gösterilir | `tests/denetim.test.js` DEN-K1, tarayıcı duman testi |
| Fren onarımı, kablo değişimi, sorter emniyet anahtarı ve ışık bariyeri DÖF'lerinin "sonra" kanıtı "düzenlenmiş alan" görseliydi (alan gözü: teknik onarım servis/test kaydıyla doğrulanır) | "Onarım ve test kaydı" ve "Yenilenmiş şarj kablosu" sahneleri; üretici bunları kullanır | DEN-K2 |
| Yeşil rozet (4,48) ve "önemsiz" risk rozeti (beyaz yazıyla 3,96) AA altında | Renkler koyulaştırıldı (5,12 ve 5,98) | `tests/erisilebilirlik.test.js` |
| Telefonda amir ve uzmanın menüsünden bir kalem ekran dışında, kaydırma çubuğu gizli | Menü telefonda satır kırar | Tarayıcı duman testi |
| Bildirim formunda "Nerede?" seçim kutusunun erişilebilir adı yoktu | Etiket kutuya bağlandı | axe (38 görünüm, 0 ihlal) |

Ders: Ekran metni bir işlem istiyorsa ("fotoğrafa bak"), o işlemin malzemesi de aynı ekranda olmalı; test yalnız onay düğmesinin çalıştığını doğruluyordu.

## 9. Pilot bitiş ölçütleri

| # | Ölçüt | Nasıl bakılır | Durum (2 Aralık 2026) |
| --- | --- | --- | --- |
| 1 | Canlıda 14 gün kararlı | VPS'te `docker inspect kalkan --format '{{.RestartCount}} {{.State.StartedAt}}'` ve `docker stats kalkan --no-stream` | Kullanıcıda (yeniden başlama 0, bellek < 300 MB) |
| 2 | İlk kez gelen biri yardımsız kullanır | "3 dakikalık deneme"nin 5 görevi temiz tarayıcıyla | Tamam (5/5, bulgular düzeltildi) |
| 3 | Kurallar "örnek" olarak işaretli | Alt bilgide ve belgede "kurallar örnektir, kurumda İSG uzmanıyla doğrulayın" notu. Uzman onayı beklenmeden yayımlanmasına karar verildi (3 Aralık 2026); onay kurum kurulumunda alınır, sorulacaklar [KIYAS.md](KIYAS.md)'de | Tamam (karar) |
| 4 | Telefonda bildirim | Android'de QR'dan açıp plana dokunarak bir ramak kala gönder | Kullanıcıda |

## 9a. Kıyas: Fine-Kinney tablosu ve kontrol hiyerarşisi (2 Aralık 2026)

Ayrıntı: [KIYAS.md](KIYAS.md).

- **R = 400 sınırı:** 216 birleşim yayımlanmış tabloyla tarandı; yalnız R = 400 farklıydı (Kalkan "tolerans
  gösterilemez", kaynak "esaslı"). Düzeltildi: tolerans gösterilemez R > 400.
- **Kontrol hiyerarşisi:** her DÖF ve önlem bir tür taşır (ortadan kaldırma → … → KKD). Yüksek risk yalnız idari önlem
  ya da KKD ile düşürülürse, idari önlemle şiddet düşürülürse uyarı; idari DÖF geri gelirse öneri üst basamağı söyler.

```
Önlem türü (6331 md. 5, ISO 45001 8.1.2)        Neyi düşürür?
1 Ortadan kaldırma   ─┐
2 İkame               ├─ toplu korunma           O, F ve Ş
3 Mühendislik önlemi ─┘
4 İdari önlem        ── kişiye bağlı             O ve F (Ş'yi değil)
5 KKD                ── son çare                 Ş (kaza olursa ağırlığı)
```

**Neden engellemiyor, uyarıyor?** Bazen üst basamak gerçekten uygulanamaz (kiralık bina, değiştirilemeyen makine).
Yasak koyan bir yazılım uzmanı gerekçeyi yazmak yerine türü "mühendislik" seçmeye iter; uyarı ve denetim kaydı ise
kararı uzmanda bırakıp izini saklar.

## 9b. Bilinen sınırlar ve sonraki adımlar

- **V2:** Kaza kaydı, 5 Neden, ramak kala–kaza ilişkisi. Yasal bildirim süresinin kuralı hazır (30 Kasım 2026): `kazaBildirimSonGunu` ve `kazaBildirimDurumu` (`src/cekirdek/kurallar.js`, testi `tests/kurallar.test.js`). 6331 md. 14/2-a ve 5510 md. 13'e göre işveren kazayı **kazadan sonraki üç iş günü içinde** SGK'ya bildirir; geri sayım takvim günü değil iş günüdür, hafta sonu ve tatiller düşülür. **[doğrulanacak: sayımın kazanın ertesi günü başladığı ve cumartesinin iş günü sayılmadığı varsayıldı (`KAZA_BILDIRIM.cumartesiIsGunu`); İSG uzmanı ya da SGK'nın güncel uygulamasıyla teyit et.]**
- **Kaza sonrası işe dönüş:** Çalışanların İSG Eğitimlerinin Usul ve Esasları Hakkında Yönetmelik (RG 02.04.2026/33212; 2013 tarihli yönetmeliği kaldırdı) md. 19, iş kazası sonrası işe dönüşte ilave eğitim istiyor. Kalkan eğitim süresi ya da periyodu hesaplamaz (KIYAS.md §3: eğitim kayıtları Zimmet'te). Kaza kaydı kapanınca Zimmet'in yetki kapısına "işe dönüş eğitimi gerekli" işareti gidecek (Zimmet'te kural hazır; iki uygulamayı bağlayan MCP çağrısı V2'de).
- **V1.1:** Pusula'ya tek yönlü DÖF aktarımı (MCP ile), 5×5 matris seçeneği.
- Fotoğraftan otomatik tehlike tespiti yok (3. aşama, görüntü modeli ister).
- Kurumda e-posta/parola ve kurum hesabı (OIDC) girişi var; gerçek Entra ya da Google hesabıyla denenmedi.
- Geri alma, yanlış bağlamadan sonra değiştirilmiş puanı geri çevirmez; uzman puanı ayrıca düzeltir.
- Demo alanı ziyaretçi başına; bir ziyaretçinin yaptığını başkası görmez (bilinçli).
- Arayüz Türkçe; İngilizce yok.

## 9c. Kuruma hazır paket ve yük testi (0.3.0, Aralık 2026)

Ortak parçalar `ysfdurak.com/sablonlar/kurum-paketi`'den (README'si öğretici: OIDC akışı, CSV enjeksiyonu, VACUUM INTO, yük
testi tasarımı). Kurulum komutları: `docs/SUNUCU_KURULUMU.md` → "Kuruma hazır paket".

| Ne | Nerede | Neden böyle |
|---|---|---|
| Bağlantısız bildirim | `web/app.js` (IndexedDB kuyruğu), `server/servis.js` `bildirimEkle` | Telefon `istemciId` üretir; sunucuda benzersiz dizin. Aynı bildirim iki kez gelirse ikincisi ilk kaydı döner (`tekrar:true`). Saat, 24 saat içindeyse yazıldığı an |
| Kurum girişi | `server/oidc.js`, `server/app.js` `/api/giris/oidc*` | Gruptan rol: BT gruptan çıkarınca Kalkan yetkisi de gider. Eşleme yoksa yalnız önceden eklenen kişi |
| Excel'e aktarma | `server/csv.js`, `servis.disaRiskler/disaDoflar` | Okuma yetkisiyle aynı kural; çalışan 403 |
| Web kancası | `server/kanca.js`, `bildirim_alindi`, `dof_acildi`, `dof_sorumlu_degisti` | Bildiren adı gönderilmez: ramak kala bildirimi anonim olabilmeli |
| Yedek, sürüm geçişi | `tools/yedek.mjs`, `tests/surum-gecisi.test.js` | 0.2.0'ın kendi koduyla üretilmiş veritabanı her commit'te açılır |

**Yük testinin bulduğu hata (önemli):** 100 eşzamanlı ziyaretçide isteklerin %4'ü `database is not open` ile 500 aldı.
`server/alanlar.js` bellekte en çok 40 deneme alanı tutuyordu; 41. açılınca en eskisini *hemen* kapatıyordu. Oysa o alanı
az önce almış bir istek `await readJson(req)` ile gövdesini okuyordu: dönünce kapanmış veritabanına yazdı.
İlk düzeltme (kapatmayı 5 sn ertelemek) normal yükte çalıştı ama 2 turluk stres testinde belleği 579 MB'a çıkardı (sınır 384):
500 alan aynı anda etkinken her istek bir alan açıp birini "kapanacak" listesine koyuyordu. Doğru düzeltme **sayaç**:
`ac(id, res)` alanı yanıtın `close` olayına kadar "kullanımda" sayar, fazlası yalnız boştakilerden kapanır. Sonra sınır 40 → 100
(p95 73 → 18 ms; bellek 171 → 215 MB) ölçülerek seçildi. Rol seçme sayfasında da `main h1` olduğu için senaryonun erken
ilerlemesi bir ara "ürün hatası" (403) gibi göründü: önce senaryoyu şüphelen.

**Ders:** Birim, API ve tarayıcı duman testleri yeşildi; bu hataları ancak *aynı anda çok kullanıcı* buldu. Hatalar
"yavaşlık" olarak değil, *nadir* 500 ve *yavaş büyüyen* bellek olarak göründü: tek kullanıcıyla hiç tekrar etmezler.

**Burada bir test daha yapalım:** yük testi **demo kipinde** yapıldı (her sanal kullanıcı ayrı deneme alanı = en kötü bellek durumu).
Kurum kipinde (tek veritabanı, girişli oturumlar, eşzamanlı yazma) ölçülmedi: SQLite'ın tek yazar kilidi orada belirleyici olur.
Pilot verisiyle `DEMO_MODE=false` + oturum açan senaryoyla bir tur önerilir.
**Web kancası kuyruğu** kurum kipinde veritabanındadır (`kanca_kuyruk`, kurum paketi kanca sürüm 2): sunucu yeniden başlarsa
bekleyen olay açılışta gönderilir. Anonim ramak kala bu kuyrukta 15 dakikalık dilimin sonunu bekler (0.6.1). OIDC şu an sahte ve sertifikalı sağlayıcıyla denendi; gerçek Entra/Keycloak
ile CI testi (Docker'da Keycloak) bir sonraki adım.

**Mülakatta sorulabilir:**
- Bağlantısız bildirimde aynı bildirimin iki kez yazılmasını nasıl önlediniz? (istemciId + benzersiz dizin + `tekrar:true`, yarış durumunda UNIQUE hatası yakalanıp ilk kayıt döner)
- OIDC'de id_token imzasını neden doğrulamıyorsunuz? (token ucundan TLS ile geliyor, OIDC Core 3.1.3.7; bu yüzden issuer https zorunlu)
- Yük testi neyi buldu, ilk düzeltme neden yanlıştı? (erken kapatma → 500; erteleme → bellek; sayaç doğru)

### Yük altında kullanıcı gibi deneyen ajanın bulguları (4 Aralık 2026)

Ortak gece yük testine eklenen ajan (`ysfdurak.com/sablonlar/kurum-paketi/yuk/ajan.py`) 1000 kullanıcı yükteyken projeyi rollerle gezdi.

**Bağlantı kopunca ham "Failed to fetch" (orta).** `fetch` yalnız ağ düzeyinde düşer ve tarayıcının İngilizce iletisini taşır
(Chrome "Failed to fetch", Safari "Load failed"); kod bunu `e.message` ile olduğu gibi gösteriyordu. *Çözüm:* `api()` ağ hatasını yakalar,
okuma için "Sunucuya ulaşılamıyor…", kayıt için "Bağlantı koptu, kaydedilip edilmediği bilinmiyor…" iletisiyle düşer (1 Ocak 2027'ye kadar "kaydedilmedi" diyordu; oysa sunucu yazmış, yalnız yanıt kaybolmuş olabilir). 200 durumuyla JSON olmayan yanıt da (ağın giriş sayfası) ağ hatası sayılır.
Bağlantısız bildirim kuyruğu (IndexedDB) ağ hatasını `agHatasi` ile tanır; yeni hata `ag=true`, `durum=0` taşır ve `agHatasi` bunu da kabul eder. Bağlantı yokken ramak kala bildirimi yine telefonda saklanıyor (yerelde denendi: kuyrukta 1 kayıt, "Bağlantı yok: bildirimin telefonda saklandı").

> **Öğretici not:** Bağlantısız kuyruğu olan bir uygulamada hata iletisini değiştirirken hatanın *türünü* koru. Kuyruk "bu ağ hatası mı?" diye
> `instanceof TypeError` ya da `durum === 0` ile bakıyorsa ve yeni hata bu işareti taşımıyorsa kayıt telefonda saklanmak yerine kaybolur.

Doğrulama: ajan (5 persona) yerelde 0 bulgu; `npm test` geçti.

## 9d. Ön test kararları (18 Aralık 2026)

Kör test öncesi ön testin sorularına kullanıcının kararları ve neden böyle uygulandıkları:

| Karar | Nasıl uygulandı | Neden böyle, alternatif neydi |
| --- | --- | --- |
| Amir yalnız kendine atanan DÖF'ü görür ve yürütür | `servis.dofGorur`/`dofSahibi`: liste, ayrıntı (403), CSV, pano (Bugün), risk kartındaki DÖF listesi, durum ve 30. gün fotoğrafı. Uzman ve müdür hepsini görür. MCP anahtarı kurumda yönetici okuyucusudur (kişiye bağlı değil). | Başka amirin işi ve gecikmesi kişiyi değerlendiren bilgidir. Eskiden "amirler birbirinin yerine iş yürütebilir" deniyordu; bu, işi kimin yaptığını belirsizleştiriyordu. Yerine: devir uzmandan geçer ve kayda girer. |
| DÖF'ü İSG uzmanıyla bölümün operasyon yöneticisi yürütür (19 Aralık 2026; vardiya amiri idari hattadır) | Rol anahtarı `amir` kaldı (kurum veritabanı, `OIDC_ROLLER`, `tools/kullanici.js`); ekranda adı "Operasyon yöneticisi". Demo kişileri evrenin bölüm yöneticileri (K-ETUNC mal kabul, K-SKARA stok ve toplama, K-HEKINCI sevkiyat); her DÖF konusuna uyan bölüme atanır. |
| Sorumluyu yalnız uzman değiştirir | `POST /api/dof/:id/sorumlu`; `dof_olay.tur = 'sorumlu'` satırı ("Sevgi Koç → Tolga Öztürk. Gerekçe: …"), denetimde `{eski, yeni}`, kanca `dof_sorumlu_degisti`. Kapanmış DÖF devredilmez. | Olay tablosuna tür sütunu eklendi: geri çevirme yalnız durum olaylarına bakar; sorumlu değişikliği durum geçmişine karışmaz. |
| Kişi silinirken açık DÖF'ü varsa devret | `tools/kullanici.js sil … [--devret <amir>]`; rol amirlikten alınırken de. OIDC'de rol gruptan gelir, engellenemez: sorumlusu artık amir olmayan DÖF uzmana "Sorumlu yok: devret" diye görünür. | Silmek yerine pasife almak da seçenekti; devir, işi sahipsiz bırakmadan aynı kaydı sürdürür. |
| Aynı olay | `islem: 'ayni_olay'` + `asil`: ikinci bildirim öncekinin durumunu ve riskini alır, `bildirim.ayni_olay` dolar. Ramak kala sayımı, 3/90 eğilim uyarısı, mevzuat gözden geçirme önerisi, pano ve harita bu satırları saymaz. Takipte yalnız "birleştirildi" yazar. | Önce asıl bildirim işlenir (yoksa 409); zincir kurulmaz. Mevzuat süreleri değişmedi: md. 12(2)(ç) önerisi olay başına yine gelir. Anonimlik: öbür bildirimin kodu, metni, bildireni bildirene gitmez. |
| Kurum kendi bölge/ekipman listesini yükler | Kurumda katalog `meta.kurum_bolgeler / kurum_varliklar`; boş açılır. `server/ice-aktar.js`: UTF-8 ya da Windows-1254 CSV (; , sekme), .xlsx (ek paket yok: zip + XML), şablondaki `ÖRNEK` satırı reddedilir, tek hata = hiçbir şey yazılmaz, satır sınırı 2000 (sessiz kesme yok), kod silinmez, kontrol kaydı olan ekipmanın türü değişmez. Bölgeler plana ızgara olarak yerleşir. | Demo deposunun 29 ekipmanı kurumda ilk gün "29 kontrol sorunu" gösteriyordu. Yükseltilen kurum dosyası (kayıtları var, liste yok) kayıtlarının dayandığı eski listeyle açılır (`katalog_gecisi`): kodlar boşa düşmez. |
| 5S kapanışı fotoğrafla | 5S etiketli bulgu (İSG+5S dahil) "sonra" fotoğrafı olmadan kapanmaz; kurumda yüklenen fotoğraf, demoda hazır sahne. Not boş açılır. | Hazır not ("Alan düzenlendi, teşekkürler.") kanıt yerine geçiyordu. |
| Dört göz geri alındı (kullanıcı kararıyla, 0.5.1) | 0.4.1'de eklenen "DÖF'ü doğrulamaya gönderen kişi onu kapatamaz" denetimi `servis.dofDurum`'dan kaldırıldı; gönderen uzman kapatabilir. Olağan akış aynı: amir gönderir, uzman kapatır; amir kapatamaz. Kim gönderdi, kim kapattı `dof_olay` ve denetimde kalır. 0.4.1'in öteki düzeltmeleri ve bu bölümdeki kararlar yerinde. | Kullanıcı kararı (18 Aralık 2026). Alternatif kuralı korumaktı (ikinci uzman ya da amir göndermeli); kanıt ("sonra" fotoğrafı zorunluluğu) ve iz kaydı yerinde kaldığı için kapanış yine izlenebilir. |

## 9e. Yanlış tıklamayı düzeltmek, izi silmeden (0.7.0, 24 Aralık 2026)

**Neden var.** Denetimde iki tek tıklama hatası denendi. Bildirim yanlış riske bağlandı: "zaten işlenmiş" denip geri alınamadı,
üstelik kapanmış D-001'i yeniden açtı. Yangın tüpünün kontrolü 340 gün önceki rapor yerine bugünün tarihiyle girildi: doğru
tarih sonradan girilince geçerli olmadı, çünkü en yeni tarih kazanıyordu; ekipman bir yıl "Zamanında" kaldı.

**Kavram: düzeltme silme değildir.** Muhasebede yanlış fiş yırtılmaz, ters kayıt atılır. Denetçi hem hatayı hem düzeltmeyi görür.

| | Yanlış işlenen bildirim | Yanlış girilen kontrol |
| --- | --- | --- |
| Nerede | Masam › Son işlenen bildirimler; risk kartındaki bildirim | Kontroller › Yanlış kontrol kaydını düzelt |
| Ne olur | Gelen kutusuna döner, riskin sayısından ve önerisinden çıkar | Eski kayıt hesaptan çıkar; doğrusu aynı anda yazılabilir |
| Eski kayıt | `duzeltme` tablosunda: hangi riskti, hangi not, kim, neden | `kontrol` satırı durur, `iptal` sütunu dolar |
| Kim | İSG uzmanı ve depo müdürü, gerekçeyle | Aynı |

**İçeride ne oluyor.** Kontrolün geçerliliği tek yerden süzülür; durum, periyot, puan kilidi ve pano aynı sorguyu kullandığı için
ayrı ayrı değiştirilmeleri gerekmedi:

```js
const varlikDurumu = (v, an, kayitlar = store.all(`SELECT … FROM kontrol WHERE varlik = ? AND iptal IS NULL`, v.kod), …)
```

Düzeltme ve yeni kayıt **tek işlemdedir**: yeni kayıt kurala uymuyorsa (gelecek tarih, rapor numarası yok) eskisi de geçerli kalır.

**DÖF'ü geri kapatmak.** Yanlış bağlama bir DÖF'ü yeniden açtıysa geri alma onu eski kapanış günüyle kapatır. Ama o arada biri
üzerinde çalıştıysa dokunmaz ve "açık kaldı" der: başkasının işini sessizce silmek, düzelttiği hatadan büyük olurdu.

| Karar | Neden | Elenen yol |
| --- | --- | --- |
| Operasyon yöneticisi düzeltemez | "Uygunsuz" sonucunu kendi işini etkileyen kişi kaldırabilirdi | Girenin 10 dakika içinde kendi kaydını düzeltmesi (ileride eklenebilir) |
| Birleştirilmiş bildirim ya da açık DÖF varsa önce o çözülür | Zincirin ortasından çekmek öbür kayıtları sahipsiz bırakır | Hepsini birden geri almak |
| Bildirimden açılan risk silinmez, kaldığı söylenir | Risk kaydı silinmez kuralı | Riski de silmek |

**Kendini sına:** Yanlış "uygunsuz" kaydı düzeltilince riskin puanı kendiliğinden düşer mi? (Hayır. Yalnız kilit kalkar; puanı uzman kanıtla değiştirir.)

## 9f. Risk kaydı yaşar: düzeltme, geçerlilik, bağlantısız açılış (0.8.0, 24 Aralık 2026)

**Risk düzeltme (KAL-07).** Risk eklendikten sonra metni değişmiyor, kaldırılan makinenin riski listede kalıyordu.

| Karar | Neden |
| --- | --- |
| Silme yok, `risk.gecersiz` işareti | Denetçi "bu makinenin riski neydi, ne zaman kalktı?" diye sorar. Kart, puan geçmişi ve Excel satırı ("Artık geçerli değil") durur |
| Yalnız İSG uzmanı, gerekçe zorunlu | Risk kaydı uzmanın imzasıdır; müdürün düzeltme yetkisi bildirim ve kontrol içindir |
| Buradan yalnız tehlike, risk metni ve bölge değişir | Puan, önlem ve kontrol türünün kendi kuralları var; serbest düzeltme onları aşardı |
| Uygunsuz ya da süresi geçmiş kontrol varken bölge değişmez | Risk, bölgesindeki ekipmanın kontrolüne dayanır. Bölge değiştirip puan kilidini aşmak mümkün olurdu |
| Açık DÖF varken geçersiz yapılmaz | İş sahipsiz kalmasın: önce kapatılır ya da iptal edilir |

**Bağlantı yokken açılış (KAL-06).** Bildirim kuyruğu vardı ama sayfa açılamadığı için işe yaramıyordu. `web/sw.js` yalnız
sayfanın kendi dosyalarını saklar.

- **Servis çalışanı neden tehlikelidir?** Dosyayı saklandığı yerden verirse yeni sürüm çıkınca eski ekran kalır, hatta yeni
  sayfa eski betikle karışır. Burada bağlantı varken saklanan hiç kullanılmaz; bütün dosyalar tek seferde yenilenir; saklanandan
  açılan pencere bütün dosyalarını saklanandan alır.
- Zayıf çekimde istek asılı kalmasın diye 6 saniye sonra saklanan sayfa açılır.
- Telefonda bölge ve "ne oldu" listesi durur; kişi adı, ekipman, risk ve oturum durmaz. Çevrimdışı form bu yüzden hep anonimdir.
- **Sınır:** o telefonda sayfa bir kez bağlantıyla açılmış olmalı. Kapsama olmayan yerin QR'ını işe girişte bir kez okutmak yeter.
- Test: `tests/risk-duzeltme.test.js`, `tests/tarayici/cevrimdisi_test.py`.

> 🧪 **Burada bir test daha yapalım:** gerçek Android telefonda uçak kipinde QR okutmak.

## 9g. Kip açıkça yazılır: varsayılan yok (26 Aralık 2026)

**Sorun.** Kalkan iki kipte çalışır: demo (giriş yok, her ziyaretçiye örnek verili alan) ve kurum (giriş var, gerçek veri). Hangisinde açılacağını `DEMO_MODE` söyler. Kod "`false` yazmıyorsa demo" diyordu. Kurum kiti `false` yazdığı için kitle kurulan yerde sorun yoktu; ama depoyu elle kuran biri ayarı unutursa uygulama **girişsiz** açılır, gerçek veri şifresiz bir ekrana girilirdi. Hata vermediği için de fark edilmezdi.

**Karar.** Varsayılan kaldırıldı. `DEMO_MODE` `true` ya da `false` değilse sunucu başlamaz ve ne yazılacağını söyler.

| Seçenek | Ayar unutulursa | Neden seçilmedi / seçildi |
| --- | --- | --- |
| Varsayılan demo (eski) | Girişsiz açılır, kimse fark etmez | Sessiz ve güvensiz |
| Varsayılan kurum | Kurum kipinde açılmaya çalışır; `BILDIRIM_KODU` yoksa durur | Depoyu deneyen meraklı da "kurum" hatası görür, nedenini anlamaz |
| **Varsayılan yok (seçilen)** | Başlamaz, iki seçeneği de söyler | Hata o gün düzeltilir; hangi kipin istendiği hiç tahmin edilmez |

**Bedeli ve karşılığı.** `npm start` artık tek başına açılmaz. Depoyu indirip deneyen kişi için `npm run demo` eklendi: `node server/index.js --demo`. Bayrak yalnız `DEMO_MODE` hiç yazılmamışsa `true` sayar; yazılı bir değeri ezmez. Ortam değişkeni yerine bayrak seçildi çünkü `DEMO_MODE=true npm start` yazımı Windows komut satırında çalışmaz.

**Portföy sunucusu nasıl etkilenmedi.** Sunucudaki ayar dosyası (`.env`) elle tutulur ve güncelleme onu değiştirmez. Kip bu yüzden `deploy/docker-compose.ortak.yml` içine yazıldı. Docker Compose'ta `environment:` altındaki değer `env_file:` ile gelen değerin **üstüne geçer**; yani `.env` ne derse desin portföy sunucusu demo açılır ve bu satır kodla aynı commit'te gelir. Kurum kiti bu dosyadaki ortam ayarlarını almaz (yalnız bellek tavanı kalır), kendi `.env`'i `false` yazar.

**Nerede.** `server/config.js` (denetim), `server/index.js` (`--demo`), `deploy/docker-compose.ortak.yml`, `package.json` (`demo`, `start:dev`), iş akışlarında sunucuyu başlatan satırlar.

**Test.** `tests/kip.test.js`: kip yokken ve tanınmayan değerlerde (`evet`, `TRUE`, `1`) hata; sunucu gerçekten çıkış kodu 1 ile duruyor; dağıtım dosyası, demo komutu ve iş akışları kipi yazıyor. Denetim silinince üç testten ikisi kırmızı oluyor (denendi).

- 🧪 **Burada bir test daha yapalım:** sunucuda güncelleme kurulduktan sonra `docker exec kalkan printenv DEMO_MODE` → `true`. `.env`'de satır hiç olmasa da böyle çıkmalı.
- 💡 **Şöyle daha iyi olur:** yeni bir kip ya da "kapalıysa güvensiz" bir ayar eklenirken aynı soru sorulur: ayar unutulursa ne olur? Cevap "sessizce açık kalır" ise varsayılan konmaz.

## 9h. Telefonda açılış: sırayla inen betikler (1 Ocak 2027)

**Sorun.** Canlıda gerçek kısıtlamalı ölçüm LCP'yi ~3,2 sn buldu (bütçe 4 sn). Bütçe içinde, ama istek sırası ~600 ms'nin boşa gittiğini gösteriyordu: `ortak-zaman.js` ancak `ortak-arayuz.js` bitince, `app.js` de ancak `ortak-zaman.js` bitince isteniyordu. Yeni bir engelleyen betik eklense bütçe aşılırdı.

**Kök neden.** `<head>`'deki `<meta http-equiv="Content-Security-Policy">` Chrome'un önden tarayıcısını (preload scanner) kapatır. Bu satırdan sonraki her engelleyen `<script src>` bir öncekinin çalışması bitince istenir; `defer` olan `app.js` bile önündeki engelleyen betiği bekler. Yavaş 4G'de her halka bir gidiş-dönüş (~580 ms). Aynı sorun Zimmet'te LCP'yi 5,1 sn'ye çıkarmıştı.

**Karar.** `ortak-arayuz.js` ve `ortak-zaman.js` `defer`; sıra korunur (ikisi de `app.js`'ten önce yazılı, `defer` betikler yazıldıkları sırayla çalışır). İki dosya yalnız `OrtakArayuz` ve `OrtakZaman` nesnelerini tanımlar; sayfaya yazmaz, `document.write` ya da `readyState` kullanmaz, `app.js` onları çalışırken kullanır. CSP meta satırı bilerek duruyor (dosya başka yerden sunulursa korur). Kalkan yalnız Türkçe olduğu için İngilizce ilk boyama sorunu yok. Yerel ölçüm (Lighthouse, gerçek kısıtlama, ikişer ölçüm):

| | LCP | İlk boyama | `app.js` istendi |
| --- | --- | --- | --- |
| Önceki hâli | ~3520 ms | ~2120 ms | ~2040 ms |
| İki betik `defer` | ~2290 ms | ~1480 ms | ~720 ms (HTML'le birlikte) |

**Test.** `tests/acilis.test.js`: `<head>`'de engelleyen betik yok (gerekçeli istisna `GEREKCELI` listesine nedeniyle yazılır), ortak dosyalar `app.js`'ten önce. Eski sayfada birinci test kırmızı (denendi).

- 💡 **Şöyle daha iyi olur:** `<head>`'e yeni betik eklenirken `defer` yazılır. Engelleyen betik ancak ilk boyamadan önce çalışması gerekiyorsa eklenir ve nedeni yanına yazılır.

## 10. Mülakat soruları

**S: Neden puanı sistem otomatik değiştirmiyor? Veri zaten var.**
C: Risk değerlendirmesini işveren yapar ya da yaptırır, işverenin kurduğu ekip gerçekleştirir (RD Yönetmeliği md. 5–6) ve dokümanı gerçekleştirenlerin hepsi imzalar (md. 11(2)). Otomatik puan, ekibin hiçbir üyesinin savunamayacağı bir sayı üretirdi. Kalkan'ın işi kanıtı toplayıp uzmanın önüne doğru zamanda koymak: "bu riske ramak kala bağlandı, RD Yönetmeliği md. 12(2)(ç) gereği gözden geçir"; birikirse "son 90 günde 3 ramak kala geldi, olasılığı yükseltmeyi değerlendir". Kaydı uzman girer; puan kaydında ekipte kimlerin olduğu yazılır, her kararın gerekçesi kayıtlı olur.

**S: Puan düşüşüne neden kural koydun, artışa koymadın?**
C: Riskin olduğundan düşük görünmesi, yüksek görünmesinden daha tehlikeli. Denetimde en çok sorulan soru "bu puan neden düştü?" olur. Bu yüzden düşüş ya doğrulanmış bir DÖF'e ya da yeni yazılmış bir önleme bağlı. Artış zaten temkinli tarafta.

**S: DÖF'ü neden "tamamlandı" ile kapatmıyorsun?**
C: Sahada en sık gördüğüm şey: iş yapıldı denir, birkaç hafta sonra eski hâline döner. Bu yüzden üç adım var: amirin "sonra" fotoğrafı, uzmanın onayı, 30. gün kalıcılık fotoğrafı. Konu 30 gün içinde yeniden bildirilirse sistem DÖF'ü kendisi yeniden açar ve puan düşüşünün geri alınmasını önerir.

**S: Demo verisini nasıl ürettin, gerçek mi?**
C: Sentetik. 12 aylık, hikâyeli: Rampa 3'te sıklaşan ramak kalalar, geri gelen bir kayma DÖF'ü, başarılı bir acil çıkış DÖF'ü, uygunsuz çıkan forklift kontrolü, termini geçmiş bir DÖF, süresi geçmiş raf muayenesi. Desenleri ben tasarladığım için Kalkan'ın "bulduğu" şeyi önceden biliyorum; bunu açıkça söylüyorum. Gösterdiği şey bulmak değil, kanıtın puana nasıl yol açtığı.

**S: Fotoğraflardaki konum bilgisini nasıl siliyorsun?**
C: Yeniden kodlamadan: JPEG'de EXIF ve XMP, APP1–APP15 segmentlerinde durur; görüntü verisi SOS'tan sonra gelir. Segmentleri tek tek okuyup APP1–APP15 ve yorumları atıyorum. PNG'de de görüntü için gereken parçalar dışındakileri (tEXt, eXIf…) atıyorum. Böylece yerli bir görüntü kütüphanesi kurmam gerekmedi. Testte içine "GPS" yazılmış bir JPEG yükleyip diske yazılan dosyada olmadığını denetliyorum.

**S: Demo ziyaretçileri birbirinin verisini bozmasın diye ne yaptın?**
C: Her ziyaretçiye ayrı SQLite dosyası. Alan açılınca sentetik veri ~10 ms'de üretiliyor. 24 saat kullanılmayan dosya siliniyor; aynı anda 200 alan, IP başına saatte 5 alan sınırı var. IP'yi kaydetmiyorum, yalnız bellekte tuzlu özetini tutuyorum.

**S: Bu projede en zor karar neydi?**
C: Anonim bildirim. Anonimlik ramak kala sayısını artırır ama uzman soru soramaz. Ortası takip kodu oldu: bildiren adını vermeden uzmanın notunu ve açılan faaliyeti görebiliyor. Bu, bildirmenin bir işe yaradığını göstererek bir sonraki bildirimi teşvik ediyor.

**S: Yanlış girilen kaydı neden silmiyorsun?**
C: Denetçi ilk olarak silinenin ne olduğunu sorar. Kayıt "düzeltildi" diye durur, hesaba girmez; ne yanlıştı, kim, neden düzeltti bellidir. Yetki uzman ve depo müdüründe, gerekçe zorunlu.

Kıyas sorusu: **Bir İSG denetçisi DÖF listene bakınca ilk neyi sorar?** "Bu önlem hiyerarşinin neresinde?" Kalkan'da
her DÖF'ün türü var; yüksek risk yalnız talimat ya da KKD ile düşürülürse uyarı çıkar, çünkü 6331 md. 5 toplu
korunmayı kişisel korunmadan önce ister.

- **Bir ayarın varsayılanını neden kaldırdınız?** Kip ayarı unutulunca uygulama girişsiz açılıyordu ve hata vermiyordu. "Güvenli varsayılan" (kurum) da yanlış kipte açılmaya çalışıp anlaşılmaz bir hata verirdi. Varsayılanı kaldırınca unutulan ayar o gün, ne yazılacağını söyleyen bir iletiyle ortaya çıkıyor; ilk kez deneyen için de `npm run demo` var (9g).

## 11. Kendini test et

<details><summary>1. Bir risk O=0,5, F=6, Ş=40. Puanı ve sınıfı?</summary>120, önemli (70–200).</details>
<details><summary>2. Amir bir DÖF'ü "kapandı" yapabilir mi?</summary>Hayır. Amir yalnız doğrulamaya gönderir; kapatmak uzmanın. `kurallar.js → GECISLER`.</details>
<details><summary>3. Uzman R-05'in puanını 54'ten 18'e indirmek istiyor; neye ihtiyacı var?</summary>Kapanmış (doğrulanmış) bir DÖF'e ya da yeni yazılmış bir önleme. Yoksa `kanitsiz_dusus` hatası.</details>
<details><summary>4. Uzman bir öneriye "gözden geçirdim" dedi. Ertesi gün aynı riske yeni ramak kala gelirse?</summary>Öneri yeniden çıkar: öneri, kanıtı son gözden geçirmeden yeniyse etkindir.</details>
<details><summary>5. Demoda bir ziyaretçi gerçek fotoğraf yükleyebilir mi?</summary>Hayır; `/api/fotograf` demoda reddeder, form yalnız sahne görsellerini gösterir.</details>
<details><summary>6. Takip kodunda neden 0, O, 1, I, L yok?</summary>Telefonda karışırlar; kod elle yazılabiliyor.</details>

## 12. Elle yapılacak alıştırma ve 5 dakikalık demo

**Alıştırma:** `src/cekirdek/katalog.js → AYARLAR.ramakKalaEsik`'i 3'ten 2'ye indir, `npm test` çalıştır. Hangi test neden kırılıyor? (Cevap: `kurallar.test.js`'deki "iki bildirim eşik altında" testi; kural eşiği katalogdan okuyor, test ise sahadaki varsayılan 3'ü koruyor. Eşik değişecekse testi de bilerek değiştirmen gerekir.) Sonra eski değere döndür. Aynı şeyi kodla değil ekrandan dene: demoda İSG uzmanı → Ayarlar → "Eğilim uyarısı: ramak kala sayısı" 2 → R-09'a iki ramak kala bağla; öneri çıkar mı? Denetim kaydında ne yazar? (`tests/kararlar.test.js` K2)

**5 dakikalık demo:**
1. Çalışan: Rampa 3'te ramak kala, plana dokun, sahne seç, gönder, takip kodunu göster (1 dk).
2. Uzman: masada bildirimi R-01'e bağla; risk kartında öneriyi oku, olasılığı yükselt, gerekçe yaz (1,5 dk).
3. Uzman: puanı kanıtsız düşürmeyi dene, reddi göster; puan geçmişinde R-13'ün DÖF'e bağlı düşüşünü göster (1 dk).
4. Amir: "Bugün"de DÖF'ü fotoğrafla doğrulamaya gönder (0,5 dk).
5. Müdür: panodaki tek cümle ve harita (1 dk).

## 13. Değişiklik günlüğü

| Tarih | Sürüm | Ne |
| --- | --- | --- |
| 2027-01-01 | Yayınlanmadı | Telefonda açılış: `ortak-arayuz.js` ve `ortak-zaman.js` `defer`; CSP meta satırı önden tarayıcıyı kapattığı için sırayla iniyorlardı. Yerel ölçüm LCP ~3520 → ~2290 ms (bkz. 9h). `tests/acilis.test.js` |
| 2027-01-01 | Yayınlanmadı | Puan değiştirirken risk başka sekmede ya da başka uzmanca değiştiyse Kalkan durur ve güncel puanı söyler; yazılan gerekçe formda kalır. |
| 2027-01-01 | Yayınlanmadı | Bağlantı kopup yanıt gelmediyse "kaydedilmedi" denmez; aynı faaliyeti ya da kontrolü yeniden göndermek ikinci kayıt açmaz (`istemciId`, bildirimdekiyle aynı). Araya ağın giriş sayfası girince "kaydedildi" görünmez, bekleyen bildirim telefondan silinmez. |
| 2027-01-01 | Yayınlanmadı | Başka sekmede hesap değiştiyse eski sekmeden yapılan işlem yeni kişinin adına yazılmaz (`X-Hesap` başlığı, 409); ekran değişince üst çubuk şimdiki kişiyi gösterir. |
| 2026-12-26 | 0.8.2 | Kip açıkça yazılır: `DEMO_MODE` yoksa sunucu başlamaz (varsayılan demo kaldırıldı); `npm run demo`; portföy sunucusunun kipi dağıtım dosyasında (bkz. 9g). |
| 2026-12-24 | 0.8.0 | Arayüz dosyaları (HTML, betik, stil) sunucudan sıkıştırılmış gider (157 → 44 KB) ve değişmediyse yeniden inmez (ETag, 304); kurumun ters vekilinde sıkıştırma kapalı olsa da telefonda ilk açılış uzamaz. API yanıtları bilerek sıkıştırılmaz (`server/statik.js`, `tests/statik.test.js`). |
| 2026-12-24 | 0.8.0 | KAL-07: risk kaydı düzeltme ve "artık geçerli değil"; KAL-06: bildirim sayfası bağlantı yokken açılır (`web/sw.js`); KAL-09: üst çubukta "Rol:" kırılmaz (bkz. 9f). |
| 2026-12-24 | 0.7.0 | DIY-02 türdeşi: istek ve giriş sınırı IPv6'da adres değil /64 bloğu başına sayılır; tek bağlantı adres değiştirerek sınırı aşamaz (`server/gercek-ip.js` → `sinirAnahtari`, `tests/gercek-ip.test.js`). |
| 2026-12-24 | 0.7.0 | KAL-05: işlenmiş bildirim gerekçeyle geri alınır (yeniden açtığı DÖF eski kapanışına döner), yanlış kontrol düzeltilir ya da hesaptan çıkar; `duzeltme` tablosu, `kontrol.iptal` sütunu (§9e). KAL-08: DURUM.md güncellendi, eskirse test kırmızı olur. |
| 2026-12-24 | 0.6.8 | KAL-01: Kontroller ekranı her ekipman için bütün riskleri yeniden okuyup bütün ekipmanı süzüyordu (1.000 ekipmanda 14 sn, sunucu tek iş parçacıklı olduğu için herkes bekliyordu). Eşleme istek başında bir kez kurulur, kontrol kayıtları tek sorguda gelir: 0,1 sn. Yavaşlık satır sayısının karesiyle büyür; 30 ekipmanlı demoda görünmez, bu yüzden test 1.000 ekipmanla koşar. |
| 2026-12-24 | – | Portföy denetimi: hurdaya ayrılan ekipman gerekçeyle kullanım dışı bırakılır (periyot ve puan kilidine girmez, geçmişi kalır); DÖF termini gerekçeyle uzatılır, ilk termin ve uzatma sayısı görünür; yanlış açılan DÖF iptal edilir (puana dayanak olmaz, geri alınabilir); raf, forklift ve elektrik kontrolünde yapan ve rapor numarası zorunlu (kullanıcı kararı), "uygunsuz" kaydı belge beklemez. |
| 2026-12-22 | – | Ortak çatının tarih, arayüz ve MCP parçaları bağlandı. Odaktaki sayı alanı tekerlekle değişmez; gün hesapları tek yerden gelir. |
| 2026-12-22 | — | Bölge ve ekipman CSV'si ortak çatının içe aktarma paketiyle okunur (`src/cekirdek/ice-aktarma.js`): ayraç bütün tablodan seçilir, UTF-16 kaydı okunur. `tests/ortak-ice-aktarma.test.js`. Bu belgenin adı `PROJE_REHBERI.md` idi |
| 2026-12-19 | 0.6.3 | Karar (fotoğraf numarası, "anonime ayrı seri"): anonim ramak kalanın fotoğrafı `FA-00001…`, adlı kayıtlarınki `F-` serisinde ardışık. Numara yüklemede değil bağlanırken verilir (`fotoEkle`; yükleme anında bildirimin anonim olacağı bilinmez): `/api/fotograf` rastgele geçici anahtar döner (`FG-` + 24 onaltılık), bağlanınca satırın `id`si serideki numaraya çevrilir; dosya adı geçici anahtarla kalır (dışarı verilmez). Önceki sürümde yüklenip bekleyen `F-` numarası adlı kayda bağlanırsa korunur, anonime bağlanırsa `FA-` alır. Numara yalnız gerçekten bağlanacak fotoğrafa harcanır (önce bekleyen + aynı yükleyen denetimi). Fotoğraf ucu `F-` ve `FA-` okur, `fotografGorur` (#38) değişmedi; demo üreticisi aynı kural. DÖF termini: `gunOku` `GG.AA.YYYY` de okur, ileti `TARIH_BICIMI`ni anar ("YYYY-AA-GG (2026-12-27) ya da GG.AA.YYYY (27.12.2026)"); kontrol ve önlem tarihleri aynı yardımcıdan. `tests/foto-serisi-19.test.js` |
| 2026-12-19 | 0.6.2 | Son karar ("anonime ayrı seri"): anonim ramak kala `A-0001…` serisini alır (`store.sonrakiId('bildirim', 'A-', 4)`; sayaç `meta` › `sira:bildirim:A-`), adlı bildirim ve bulgu `B-`; eski kayıtlar numarasını korur, demo üreticisi de aynı kural. Rota ve "aynı olay" seçimi `BILDIRIM_NO` (`/^[AB]-\d{4,5}$/`). Aynı sızıntının sıra yolu da kapandı: uzman dışındakilere bildirim listesi, risk kartı, harita ve denetim kaydı görünen saate göre sıralı (`gorunenSira`), müdürün denetim satırlarında `id` yok. MCP talimatı A- örneğini anar. `tests/son-kararlar-19.test.js` |
| 2026-12-19 | 0.6.1 | Ek kararlar ("kişi başı kilit" tam): ağ sınırı dolunca doğru parola girer, yanlışlar 429 alır ve hesap sayacına yazılır (yoksa ağ kilidi altında 429/200 farkı sınırsız tahmin olurdu); İSG uzmanı Ayarlar → Kilitli hesaplar'dan kilidi açar (`GET /api/kilitler`, `POST /api/kilitler/ac`; amir ve müdür 403, kendi kilidi 403), `hesap_kilidi_acildi` denetim satırı. Web kancası: anonim ramak kala `gonder(…, { dilimMs: 15 dk })` ile dilim sonunda toplu gider; kalıcı kuyrukta `sonraki = dilim sonu`, gövde `zaman` ve tablo `olusma` da dilim sonu. `tests/ek-kararlar-19.test.js`, `tests/tarayici/kilit_test.py` |
| 2026-12-19 | 0.6.0 | Kullanıcı kararları: giriş sınırı hesap başına 10, ağ başına 100 yanlış (tek NAT IP'sinde 10 denemeyle bütün amir ve uzmanlar kilitlenmiyordu), hesap kilidinde "bu hesap için" iletisi ve `hesap_kilitlendi` denetim satırı; anonim ramak kalanın saati uzman dışındaki herkese (amir, müdür, MCP) 15 dakikaya yuvarlanır (`saatYaklasik`), harita ve fotoğraf saati dahil; ortak cihaz: `#/bildir?kod=…&ortak=1` ile açılan cihaz takip kodunu saklamaz, eski listeyi siler, "Durumuna bak" kodu adrese yazmaz. `tests/kararlar-19.test.js`, `tests/tarayici/ortak_cihaz_test.py` |
| 2026-12-18 | 0.5.1 | Dört göz kuralı kullanıcı kararıyla geri alındı (§9d): DÖF'ü doğrulamaya gönderen uzman onu kendisi kapatabilir; geçmişte kim gönderdi, kim kapattı kalır. 0.4.1'in öteki düzeltmeleri ve 0.5.0 kararları değişmedi. `tests/on-test-18.test.js` (OT18-1, OT18-1b) |
| 2026-12-18 | 0.5.0 | Ön test kararları (§9d): amir yalnız kendine atanan DÖF'ü görür ve yürütür; uzman DÖF sorumlusunu değiştirir (geçmişte eski/yeni); açık DÖF'ü olan amir silinmez, `--devret` ile devredilir; "aynı olay" birleştirme (sayımlara bir kez girer, bildirene ad/kod gitmez); kurum boş bölge/ekipman listesiyle açılır, içe aktarma (CSV UTF-8/Windows-1254, .xlsx, şablon, satır numaralı hata); 5S bulgusu "sonra" fotoğrafı olmadan kapanmaz, not boş açılır. `tests/on-test-18-kararlar.test.js` |
| 2026-12-18 | 0.4.1 | Kör test ön testi: dört göz (DÖF'ü doğrulamaya gönderen kişi onu kapatamaz; 0.5.1'de kullanıcı kararıyla geri alındı), uygunsuz çıkan ekipman kontrolü yapan ve onarım notu yazılmadan "uygun"a dönmez, 30 Şubat gibi takvimde olmayan gün kontrol, termin ve önlem tarihinde reddedilir (önceden sonraki aya kayıyordu), MCP talimatı serbest metinlerin veri olduğunu söyler (girişsiz QR metni istem enjeksiyonu). `tests/on-test-18.test.js` |
| 2026-12-17 | 0.4.0 | Yöntem kararları: Fine-Kinney etiketleri Türkiye tablosu (Ankara ders notu), kurum kendi tablosunu yükler, anlamı değişen basamaktaki riskler uzmana bir kez listelenir (puan değişmez); eşikler için uzman yetkili Ayarlar ekranı (denetim kaydı, md. 12(2)(ç) kapatılamaz); esaslı riske 90 günden uzak termin uyarısı; puan kaydında değerlendirme ekibi (RD Yön. md. 6); NACE → tehlike sınıfı ve RD geçerlilik tarihi (md. 12(1)), panoda geri sayım. Demo verisi yeniden üretilir (üretici 3) |
| 2026-12-17 | 0.3.3 | Yöntem uygunluğu denetimi: her ramak kala RD Yön. md. 12(2)(ç) gözden geçirme önerisi üretir (3/90 eğilim uyarısı olarak kalır); "tolerans gösterilemez" riske uzun terminli DÖF uyarı ve gerekçe ister, eylem metni K&W 1976'ya uygun; periyodik kontrol takvim ayıyla (artık yıl); kaza bildirimi dayanağı md. 14/2-a; eşiklerin ekrandan değiştirilebildiği iddiası kaldırıldı; şiddet etiketlerinin kaynağı düzeltildi (KIYAS.md §1b, §5). Demo verisi yeniden üretilir (üretici 2) |
| 2026-12-02 | 0.3.0 | Kuruma hazır paket: bağlantısız bildirim, OIDC, Excel'e aktarma, web kancası, yedek, sürüm geçişi testi, /healthz sürüm; yük testi ve bulduğu alan kapatma hatası (§9c) |
| 2026-12-02 | 0.1.2 | Pilot çıkışı denetimi (§8): onay bekleyen DÖF'te kanıt fotoğrafları; teknik onarımlar için konuya uygun kanıt görselleri; rozet kontrastı AA; telefonda menü; bölge seçimi etiketi; pilot bitiş ölçütleri (§9) |
| 2026-11-30 | 0.1.1 | Güncellik Radarı: iş kazası bildirim süresi kuralı (3 iş günü, tatiller düşülür) ve testi; Node 26 (Docker, CI). |
| 2026-11-27 | 0.1.0 | V1: çekirdek (ramak kala, saha turu, risk kaydı, DÖF ve doğrulama) + periyodik kontroller, harita, pano, denetim kaydı, demo alanları, kurum girişi, EXIF temizliği, MCP (8 araç). 19 test + duman testi. Kullanıcı gözüyle ilk tur (§8). |
| 02.12.2026 | 0.2.0 · Kıyas: Fine-Kinney R = 400 sınırı kaynağa göre (esaslı); 216 birleşim referans testi; DÖF ve önleme önlem türü (kontrol hiyerarşisi), uyarılar ve üst basamak önerisi; docs/KIYAS.md |
| 04.12.2026 | Ajan bulguları: Türkçe bağlantı iletisi (kuyruk tanımaya devam eder) |
| 04.12.2026 | Kayıt numarası sayacı için test (`tests/sira.test.js`: boş tablo, sayaçsız eski dosya, sayaç dışı kimlik, geri alma, önek bağımsızlığı); ölçüm: 50.000 bildirimde 0,08 ms (Zimmet'e aynı çözüm uygulandı) |
