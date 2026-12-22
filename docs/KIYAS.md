# Kıyas: Fine-Kinney yayımlanmış tabloyla, DÖF kontrol hiyerarşisiyle (Aralık 2026)

Sorgu Haritası'ndaki yöntem: hesabı ayrı yazılmış bir referansla karşılaştır; rakiplerde ve standartta olup bizde
olmayanı ekle. Kalkan için referanslar: yayımlanmış Fine-Kinney tablosu, 6331 sayılı Kanun md. 5, ISO 45001:2018
madde 8.1.2 ve İSG yazılımlarının (SafetyCulture vb.) düzeltici faaliyet akışı.

## 1. Fine-Kinney: 216 birleşimin hepsi referans tabloyla

Referans (sınıf sınırları): Uluslararası Ar-Ge Dergisi 9/1 (2017), Fine-Kinney Tablo 4 ve Ankara Üniversitesi açık ders
notu "Kinney metodu"; sınırlar (20/70/200/400) yöntemin kökeni Kinney ve Wiruth (1976, NWC TP 5865) ile de aynıdır.
Basamak **etiketleri** ise K&W'den değil, Türkiye uyarlamasından gelir; ayrıntı §1b.

| Sınıf | Referans | Kalkan (önce) | Kalkan (şimdi) |
|---|---|---|---|
| Tolerans gösterilemez | R **>** 400 | R **≥** 400 | R > 400 |
| Esaslı | 200 ≤ R ≤ 400 | 200 ≤ R < 400 | 200 ≤ R ≤ 400 |
| Önemli | 70 ≤ R < 200 | aynı | aynı |
| Olası | 20 ≤ R < 70 | aynı | aynı |
| Önemsiz | R < 20 | aynı | aynı |

Ölçeklerin 6 × 6 × 6 = 216 birleşiminin 12'si tam sınıra düşer; yalnız R = 400 farklıydı. R = 400 gerçekte çıkar:
O 10 (çok kuvvetli ihtimal) × F 1 (yılda birkaç kez) × Ş 40 (öldürücü). Kalkan bunu "tolerans gösterilemez" bandına
koyuyordu (o zamanki eylem metni "iş durdurulur"du); kaynaklarda "esaslı → kısa sürede önlem"dir. İşi durdurma kararı
bir sınır hatasına bağlı olmamalı. 17 Aralık 2026'dan beri bu bandın eylem metni de kaynağa uygundur (§5).

Not: Kaynaklar 200, 70 ve 20'nin tam değerinde ayrışıyor (bazısı "200 < R"); Kalkan çoğunluğun ve dergi tablosunun
yolunu izler (alt sınır dahil). İSG uzmanı onayında bu satırlar gösterilmeli.

Kanıt: `tests/kiyas.test.js` (ölçekler ve 216 birleşim, referans ayrıca yazılı).

## 1b. Ölçek etiketlerinin kaynağı (yöntem uygunluğu denetimi B1/B2; karar 17 Aralık 2026)

Sayılar (0,2–10; 0,5–10; 1–100) Türkiye'de yaygın tabloyla aynıdır. 0.3.3'e kadar **şiddet etiketleri hiçbir tek kaynaktan
harfiyen alınmamıştı** (K&W ile Ankara notunun karışımı). **Karar (kullanıcı, 17 Aralık 2026):** varsayılan Türkiye'de yaygın
tablo, kaynağı ekranda; kurum kendi tablosunu yükleyebilir.

| Ş | Kinney ve Wiruth 1976, s. 4 ("Factors for Possible Consequences") | Ankara Üni. ders notu, slayt 4 | Kalkan 0.3.3 (karma) | Kalkan 0.4.0 (Türkiye tablosu) |
|---|---|---|---|---|
| 1 | minor first aid | ucuz atlatma | Ucuz atlatma | Ucuz atlatma |
| 3 | disability | küçük hasar/yaralanma, dahili ilk yardım | Önemsiz, ilk yardım | Küçük hasar/yaralanma, dahili ilk yardım |
| 7 | serious injury | önemli hasar/yaralanma, dış ilk yardım | Önemli, iş günü kaybı | Önemli hasar/yaralanma, dış ilk yardım ihtiyacı |
| 15 | fatality | kalıcı hasar/yaralanma, iş kaybı | Ciddi, uzuv kaybı veya kalıcı hasar | Kalıcı hasar/yaralanma, iş kaybı |
| 40 | disaster (few fatalities) | öldürücü (ölümlü) kaza | Çok ciddi, öldürücü kaza | Öldürücü kaza |
| 100 | catastrophe (many fatalities) | birden fazla ölümlü kaza | Felaket, birden çok ölüm | Birden fazla ölümlü kaza |

Olasılık ve frekans etiketleri de notun ifadesine çekildi (ör. O 6 "Kuvvetle muhtemel" → "Yüksek, oldukça mümkün", F 10
"saatte bir" → "bir saatte birkaç defa"); bunlar yazım farkıdır, anlam aynı. Notun şiddet tablosundaki çevresel zarar
kısmı alınmadı (Kalkan insan ve iş zararını puanlar). [doğrulanacak: not 17.12.2026'da okunabilen kopyasından okundu;
okuma aracı metni harf harf vermedi, kelime farkı olabilir.]

K&W'nin olasılık ölçeğinde 0,1 "virtually impossible" basamağı da var; Kalkan'da (ve Ankara tablosunda) yok. K&W şiddeti
maddi hasarla birlikte tartar. Sonuca etkisi (K&W ile kıyas): tek ölümlü senaryo Türkiye tablosunda Ş 40, K&W'de Ş 15
(R-02 1 × 6 × 40 = 240 Esaslı ↔ 1 × 6 × 15 = 90 Önemli).

**Kayıtlı puanlar sessizce yeniden sınıflanmaz.** Etiket değişince sayılar ve sınıflar aynı kalır, ama anlamı değişen
basamaktaki riskler uzmana **bir kez** liste olarak gösterilir (Masam ve Ayarlar'da kart, "Listeyi gördüm" denetim
kaydına yazılır). 0.3.3 → 0.4.0 geçişinde anlamı değişen basamaklar Ş 3, 7 ve 15'tir ("iş günü kaybı" 7'den 15'e geçti;
"dış ilk yardım" 3'ten 7'ye). Demo verisinde bu basamaklarda 8 risk vardır (R-01, R-04, R-05, R-06, R-09, R-11, R-13, R-14);
örnek: R-06 elle taşıma 3 × 6 × 7 = 126 Önemli kalır, ama Ş 7 artık "iş günü kaybı" değil "dış ilk yardım" demektir:
bel zorlanması iş günü kaybettiriyorsa uzman Ş'yi 15'e çekmeli (3 × 6 × 15 = 270 Esaslı).

**Kurum tablosu:** Ayarlar → Fine-Kinney etiket tablosu → "Kurumun kendi tablosu": 18 etiket, tablonun adı ve kaynağı
(ya da aynı biçimde bir JSON dosyası). Basamak değerleri ve sınıf sınırları sabittir: farklı değer (ör. K&W'nin 0,1'i)
kabul edilmez, çünkü kayıtlı puanlar ve 20/70/200/400 sınırları bu değerlere bağlıdır. Kanıt: `tests/kararlar.test.js` K1.

## 2. Kontrol hiyerarşisi (yeni)

6331 sayılı Kanun md. 5 "risklerden korunma ilkeleri" ve ISO 45001 8.1.2 aynı sırayı ister: ortadan kaldırma → ikame →
mühendislik önlemi → idari önlem → KKD; toplu korunma kişisel korunmadan önce gelir. Bir denetçinin bir DÖF'e
bakınca ilk sorusu "bu önlem hiyerarşinin neresinde?"dir. Kalkan'da bu bilgi yoktu.

| Ne | Nasıl |
|---|---|
| Her DÖF ve önlem kaydı bir **önlem türü** taşır | Zorunlu seçim; seçenekler örnekle ("İdari önlem: talimat, eğitim, işaret ve levha, zemin taraması") |
| Esaslı ya da tolerans gösterilemez risk yalnız idari önlem ya da KKD ile düşürülürse **uyarı** | Engellemez; uzman, üst basamağın neden uygulanamadığını gerekçeye yazar. Uyarı denetim kaydına da yazılır. |
| İdari önlemle **şiddet** düşürülürse uyarı | Talimat ve eğitim olasılığı ve maruziyeti azaltır, kazanın şiddetini değiştirmez |
| İdari ya da KKD'li DÖF kapanıp konusu geri gelirse öneri üst basamağı söyler | Örnek: D-004 (streç atığı, R-05): atık kutusu ve temizlik planı idari önlemdi ve tutmadı → "mühendislik önlemi, ikame düşünülmeli" |
| DÖF listesinde tür rozeti | İdari ve KKD turuncu, diğerleri lacivert |

Eski kayıtlar (tür sütunu boş) uyarı üretmez. Sentetik verideki 8 DÖF'e türleri işlendi (3 idari, 5 mühendislik).

Kanıt: `tests/kiyas.test.js` (hiyerarşi uyarıları, öneri), `tests/api.test.js` (türsüz DÖF ve önlem 400),
`tests/tarayici/duman_test.py` (DÖF formunda tür seçimi, listede rozet).

## 3. Rakip özellikleri

| Özellik | Rakiplerde (SafetyCulture vb.) | Kalkan | Karar |
|---|---|---|---|
| QR ile ramak kala | Var | Var | — |
| Fotoğraflı düzeltici faaliyet, doğrulama | Var | Var ("yapıldı" demek kapatmaz) | — |
| Kontrol hiyerarşisi | EHS yazılımlarının çoğunda alan olarak | Yoktu | **Eklendi** |
| Çevrimdışı denetim | SafetyCulture | Yok | Sonraki adım (Nabız'daki kuyruk deseni uygulanabilir) |
| Eğitim kayıtları | SafetyCulture eğitim modülü | Yok | Kapsam dışı: Zimmet'te belge takibi var |

## 4. Mevzuat notu (Aralık 2025 değişikliği)

İş Ekipmanlarının Kullanımında Sağlık ve Güvenlik Şartları Yönetmeliği 23 Aralık 2025'te değişti: yalnız Ek-III
tablolarındaki ekipman periyodik kontrole tabidir; kontrol, İSG-KATİP'te sözleşmeli yetkili kişilerce yapılır; hafif
kusur bir sonraki kontrole kadar giderilmezse ağır kusur sayılır, ağır kusurlu ekipman çalıştırılamaz. Kalkan'da
"uygunsuz" sonuç önleme dayanan riski zaten gözden geçirmeye alır; "kısmen" (hafif kusur) sonucunun bir sonraki
kontrole kadar izlenmesi uzman onayında konuşulmalı. Ek-III'ün yeni tabloları (periyotlar) Resmî Gazete ekinden
uzmanla teyit edilmeli.

## 5. Mevzuat ve kaynakla hizalama (yöntem uygunluğu denetimi, 17 Aralık 2026)

| Konu | Kaynak | Önce | Şimdi |
|---|---|---|---|
| Ramak kala → gözden geçirme | RD Yönetmeliği (RG 29.12.2012/28512) md. 12(2)(ç): "ramak kala olay meydana gelmesi" hâlinde RD tamamen ya da kısmen yenilenir | Yalnız 90 günde 3 ramak kala öneri üretiyordu; 1–2 olay kuyruğa girmiyordu | Son gözden geçirmeden sonra riske bağlanan **her** ramak kala "mevzuat" önerisi üretir. 3/90 kuralı "eğilim" uyarısı olarak kalır ve "Kalkan'ın eşiği, mevzuat değil" diye yazar |
| "Tolerans gösterilemez" bandının eylemi | Kinney ve Wiruth (1976), risk puanı tablosu: R > 400 "consider discontinuing operation"; Ankara notu "kapatılması düşünülmelidir" | "İş durdurulur" (kaynaktan kesin); DÖF termini 366 güne kadar serbest | "Faaliyetin durdurulması düşünülmeli"; bu bandaki riske 7 günden uzak terminli DÖF uyarı verir ve gerekçe ister (7 gün Kalkan varsayılanı; kaynak gün sayısı vermez) |
| Periyodik kontrolün son günü | İş Ekipmanları Yönetmeliği Ek-III: "1 Yıl" (takvim yılı) | 12 × 30,44 gün: 01.03.2023 kontrolü 29.02.2024'te bitiyor, 01.03.2024 "süresi geçti" | Takvim ayı: 01.03.2024 son gün; 29.02.2024 → 28.02.2025 |
| İş kazası bildirimi dayanağı | 6331 md. 14(2)(a) iş kazası, (b) meslek hastalığı | (b) bendi, yani meslek hastalığı | "md. 14/2-a" (süre aynı: 3 iş günü) |
| Eşiklerin değiştirilebilirliği | — | Belgede eşiklerin ekranda varsayılan diye etiketlendiği ve uzmanca değiştirilebildiği yazıyordu; ikisi de yoktu | 0.3.3: iddia kaldırıldı. 0.4.0 (karar 17 Aralık 2026): İSG uzmanı Ayarlar ekranından değiştirir; aralık, gerekçe, denetim kaydı; md. 12(2)(ç) önerisi ayar değildir |
| Esaslı bandın termini | Ankara notu: "kısa dönemde (birkaç ay içinde)"; Birgören, B. (2017), "Fine Kinney Risk Analizi Yönteminde Risk Faktörlerinin Hesaplama Zorlukları ve Çözüm Önerileri", Uluslararası Mühendislik Araştırma ve Geliştirme Dergisi 9(1), Tablo 4 "Risk düzey sınıflandırması", s. 21: "200 ≤ R ≤ 400 Esaslı Risk: Hemen önlem alınmalıdır" (https://dergipark.org.tr/en/download/article-file/353891); K&W "immediate correction"; mevzuat gün vermez | Uyarı yoktu | 0.4.0: 90 günden uzak termin uyarı verir, engellemez (Kalkan varsayılanı, ayardan değişir); ekranda kaynakların farklı söylediği yazar |
| Risk değerlendirmesini kim yapar | RD Yönetmeliği md. 5 (işveren yapar/yaptırır), md. 6 (ekip), md. 11(2) (gerçekleştirenler imzalar) | Belgede "RD yasal olarak uzmanın imzasıdır" | Belge düzeltildi; puan kaydında "değerlendirme ekibi" (isteğe bağlı, Excel'de sütun); onay akışı yok |
| Tehlike sınıfı ve RD geçerliliği | RD Yön. md. 11(1)(c) geçerlilik tarihi, md. 12(1) 2/4/6 yıl; İşyeri Tehlike Sınıfları Tebliği Ek-1 | Yoktu | NACE → sınıf (7 satır, ikincil kaynaklara göre, doğrulanacak), RD tarihi → geçerlilik, panoda geri sayım |

Testler: `tests/yontem.test.js` (raporun örnekleriyle: R-11'e tek ramak kala, R-01 = 540 ve 365 gün terminli DÖF,
01.03.2023 kontrolü).

## 6. Ders

Sınırdaki tek bir "≥" işareti, saha tarafında "işi durdur" ile "kısa sürede önlem al" arasındaki farktır. 216
birleşimin hepsini referansla taramak bu yüzden yapıldı: örnek değerlerle yazılan test (R = 500, R = 300) sınırı
hiç denemez.

## 7. Örnek risk listesi dış kaynaklarla karşılaştırıldı (22 Aralık 2026)

Soru: demodaki risk listesi gerçek bir depodaki tehlikeleri kapsıyor mu?

| Kaynak | Öne çıkardığı konu | Kalkan |
|---|---|---|
| OSHA, "Warehousing and Storage Hazard Information" (WERC 2018; ABD İşgücü İstatistik Bürosu 2011–2016): ölümlü olaylar | Araç ve forklift kazaları | R-01, R-02, R-10, R-14 vardı |
| aynı | Alt seviyeye düşme | **Yoktu** → R-15 |
| aynı | Nesne ya da ekipmanla temas | R-03, R-04, R-09, R-11 vardı |
| aynı: ölümsüz olaylar | Zorlanma, kayma, takılma | R-05, R-06 vardı |
| ÇSGB, depolama ve destekleyici faaliyetler teftişi: ayrı aykırılık başlıkları | İş ekipmanı, bina, patlayıcı ortam, acil durum | R-07, R-08, R-12, R-13, R-14 vardı |
| aynı | Kimyasal maddeler | **Yoktu** → R-16 (akü asidi) |

R-15'in senaryosu (palet üstünde kaldırılan çalışan) OSHA "Fatal Facts" 15'teki gerçek ölümlü kazayla aynıdır. Yeni risklerin
O, F ve Ş puanları kaynaktan değil, Kalkan'ın kurgusudur; diğerleri gibi İSG uzmanı değerlendirmesi yerine geçmez.
