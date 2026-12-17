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

## 1b. Ölçek etiketlerinin kaynağı (yöntem uygunluğu denetimi B1/B2, 17 Aralık 2026)

Sayılar (0,2–10; 0,5–10; 1–100) Türkiye'de yaygın tabloyla aynıdır; ama **şiddet etiketleri hiçbir tek kaynaktan harfiyen
alınmamıştır**. Önceki sürüm bu tabloyu kaynak olarak Kinney ve Wiruth'a (1976) dayandırıyordu; doğru değil.

| Ş | Kinney ve Wiruth 1976, s. 4 ("Factors for Possible Consequences") | Ankara Üni. ders notu | Kalkan (bugün) |
|---|---|---|---|
| 1 | minor first aid | — | Ucuz atlatma |
| 3 | disability | küçük yaralanma, dahili ilk yardım | Önemsiz, ilk yardım |
| 7 | serious injury | önemli yaralanma, dış ilk yardım | Önemli, iş günü kaybı |
| 15 | fatality | kalıcı hasar, iş kaybı | Ciddi, uzuv kaybı veya kalıcı hasar |
| 40 | disaster (few fatalities) | öldürücü kaza | Çok ciddi, öldürücü kaza |
| 100 | catastrophe (many fatalities) | birden çok ölüm | Felaket, birden çok ölüm |

K&W'nin olasılık ölçeğinde 0,1 "virtually impossible" basamağı da var; Kalkan'da (ve Ankara tablosunda) yok. K&W şiddeti
maddi hasarla birlikte tartar; Kalkan yalnız insan zararını tanımlar. Sonuca etkisi: tek ölümlü senaryo Kalkan'da Ş 40,
K&W'de Ş 15 (R-02 1 × 6 × 40 = 240 Esaslı ↔ 1 × 6 × 15 = 90 Önemli); "iş günü kaybı" Kalkan'da 7, Ankara tablosunda 15
(R-06 3 × 6 × 7 = 126 Önemli ↔ 3 × 6 × 15 = 270 Esaslı).

**Hangi tablonun kullanılacağı iş yerinin ve İSG uzmanının kararıdır**; karar verilene kadar sayılar ve etiketler
değiştirilmedi (kayıtlı puanlar da değişmedi). Kalkan bugün "Fine-Kinney, Türkiye uyarlaması (etiketleri karma)" uygular.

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
| Eşiklerin değiştirilebilirliği | — | Belgede eşiklerin ekranda varsayılan diye etiketlendiği ve uzmanca değiştirilebildiği yazıyordu; ikisi de yoktu | İddia kaldırıldı: eşikler kodda sabit Kalkan varsayılanlarıdır. Ayar ekranı kullanıcı kararı bekliyor |

Testler: `tests/yontem.test.js` (raporun örnekleriyle: R-11'e tek ramak kala, R-01 = 540 ve 365 gün terminli DÖF,
01.03.2023 kontrolü).

## 6. Ders

Sınırdaki tek bir "≥" işareti, saha tarafında "işi durdur" ile "kısa sürede önlem al" arasındaki farktır. 216
birleşimin hepsini referansla taramak bu yüzden yapıldı: örnek değerlerle yazılan test (R = 500, R = 300) sınırı
hiç denemez.
