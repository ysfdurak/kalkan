# Kıyas: Fine-Kinney yayımlanmış tabloyla, DÖF kontrol hiyerarşisiyle (Aralık 2026)

Sorgu Haritası'ndaki yöntem: hesabı ayrı yazılmış bir referansla karşılaştır; rakiplerde ve standartta olup bizde
olmayanı ekle. Kalkan için referanslar: yayımlanmış Fine-Kinney tablosu, 6331 sayılı Kanun md. 5, ISO 45001:2018
madde 8.1.2 ve İSG yazılımlarının (SafetyCulture vb.) düzeltici faaliyet akışı.

## 1. Fine-Kinney: 216 birleşimin hepsi referans tabloyla

Referans: Uluslararası Ar-Ge Dergisi 9/1 (2017), Fine-Kinney Tablo 1-4 (Kinney ve Wiruth 1976'dan); Ankara Üniversitesi
açık ders notu aynı sınırları verir.

| Sınıf | Referans | Kalkan (önce) | Kalkan (şimdi) |
|---|---|---|---|
| Tolerans gösterilemez | R **>** 400 | R **≥** 400 | R > 400 |
| Esaslı | 200 ≤ R ≤ 400 | 200 ≤ R < 400 | 200 ≤ R ≤ 400 |
| Önemli | 70 ≤ R < 200 | aynı | aynı |
| Olası | 20 ≤ R < 70 | aynı | aynı |
| Önemsiz | R < 20 | aynı | aynı |

Ölçeklerin 6 × 6 × 6 = 216 birleşiminin 12'si tam sınıra düşer; yalnız R = 400 farklıydı. R = 400 gerçekte çıkar:
O 10 (çok kuvvetli ihtimal) × F 1 (yılda birkaç kez) × Ş 40 (öldürücü). Kalkan bunu "tolerans gösterilemez → **iş
durdurulur**" sayıyordu; kaynaklarda "esaslı → kısa sürede önlem"dir. İşi durdurma kararı bir sınır hatasına bağlı
olmamalı.

Not: Kaynaklar 200, 70 ve 20'nin tam değerinde ayrışıyor (bazısı "200 < R"); Kalkan çoğunluğun ve dergi tablosunun
yolunu izler (alt sınır dahil). İSG uzmanı onayında bu satırlar gösterilmeli.

Kanıt: `tests/kiyas.test.js` (ölçekler ve 216 birleşim, referans ayrıca yazılı).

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

## 5. Ders

Sınırdaki tek bir "≥" işareti, saha tarafında "işi durdur" ile "kısa sürede önlem al" arasındaki farktır. 216
birleşimin hepsini referansla taramak bu yüzden yapıldı: örnek değerlerle yazılan test (R = 500, R = 300) sınırı
hiç denemez.
