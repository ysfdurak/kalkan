// Ana veriler: Yıldız Ev & Yaşam deposunun bölgeleri, risk kaydının başlangıcı, kontrol türleri ve kişiler.
// Hepsi kurgusaldır. Ekipman ve kişi kodları Arıza Defteri'nin kataloğuyla aynıdır (FL-01, K-SKARA…): iki uygulama aynı
// depoyu anlatır. Bir kod değişirse eski kayıtlar o koda bağlı kalır: kod silmek yerine yeni kod eklenir.
//
// YASAL SAYILAR: Kontrol periyotları ve Fine-Kinney sınırları Türkiye'de yaygın kullanılan değerlerdir, ama mevzuat ve
// iş yerinin kendi risk değerlendirmesi esastır. Hepsi bu dosyada, kaynak notuyla durur; yayından önce bir İSG uzmanı
// onaylamalıdır (docs/PROJE.md → "Doğrulanacaklar").
import evren from '../evren/evren.json' with { type: 'json' };

/**
 * Yerleşim planı: 1000 × 600 birimlik çizim (SVG viewBox). Her bölge bir dikdörtgendir.
 * Kapılar ve rampalar yalnız çizim süsüdür; risk bölgeye bağlanır.
 */
export const BOLGELER = [
  { kod: 'MK', ad: 'Mal kabul ve rampalar', kisa: 'Mal kabul', x: 0, y: 0, g: 300, y2: 220 },
  { kod: 'TP', ad: 'Toplama alanı', kisa: 'Toplama', x: 0, y: 220, g: 300, y2: 420 },
  { kod: 'OF', ad: 'Ofis ve yaya yolu', kisa: 'Ofis, yaya', x: 0, y: 420, g: 300, y2: 600 },
  { kod: 'YR', ad: 'Yüksek raf koridorları', kisa: 'Yüksek raf', x: 300, y: 0, g: 760, y2: 420 },
  { kod: 'SJ', ad: 'Akü şarj odası', kisa: 'Şarj odası', x: 760, y: 0, g: 1000, y2: 180 },
  { kod: 'ST', ad: 'Streç ve paketleme', kisa: 'Paketleme', x: 760, y: 180, g: 1000, y2: 420 },
  { kod: 'SV', ad: 'Sevkiyat ve sorter', kisa: 'Sevkiyat', x: 300, y: 420, g: 1000, y2: 600 },
].map((b) => ({ kod: b.kod, ad: b.ad, kisa: b.kisa, x: b.x, y: b.y, w: b.g - b.x, h: b.y2 - b.y }));

/** Plan üzerindeki sabit işaretler (yalnız çizim için). */
export const PLAN_ISARETLERI = [
  { ad: 'R1', x: 40, y: 4 }, { ad: 'R2', x: 110, y: 4 }, { ad: 'R3', x: 180, y: 4 }, { ad: 'R4', x: 250, y: 4 },
  { ad: 'Çıkış', x: 14, y: 530 }, { ad: 'Çıkış', x: 986, y: 290 },
];

/**
 * Fine-Kinney: R = O × F × Ş. Yöntemin kökeni Kinney, G. F. ve Wiruth, A. D. (1976), Practical Risk Analysis for Safety
 * Management, NWC TP 5865, Naval Weapons Center.
 *
 * ETİKET TABLOSU (karar: kullanıcı, 17 Aralık 2026): varsayılan Türkiye'de yaygın kullanılan tablodur. Kaynak: Ankara
 * Üniversitesi açık ders notu "Fine-Kinney Metodu" (acikders.ankara.edu.tr, resource id=143542), slayt 4 (olasılık,
 * frekans, şiddet) ve slayt 11 (risk sınıfları). Notun şiddet tablosundaki çevresel zarar kısmı alınmadı: Kalkan yalnız
 * insan ve iş zararını puanlar. [doğrulanacak: etiketler 17.12.2026'da notun okunabilen kopyasından alındı; okuma aracı
 * metni harf harf vermedi, anlam aynı, yazım farkı olabilir.]
 * K&W 1976'dan farkları docs/KIYAS.md §1b'de: K&W'de 15 = ölüm, 40 = birkaç ölüm; olasılıkta 0,1 basamağı var.
 * Kurum kendi tablosunu yükleyebilir (Ayarlar → Fine-Kinney tablosu): yalnız ETİKETLER değişir, basamak değerleri ve sınıf
 * sınırları (20/70/200/400) aynı kalır; böylece kayıtlı puanların sayısı ve sınıfı hiçbir tabloda değişmez.
 */
export const OLCEK_TR = {
  kod: 'tr',
  ad: "Fine-Kinney, Türkiye'de yaygın tablo",
  kaynak: 'Ankara Üniversitesi açık ders notu "Fine-Kinney Metodu", slayt 4 ve 11',
  olasilik: [
    [0.2, 'Beklenmez'], [0.5, 'Beklenmez fakat mümkün'], [1, 'Mümkün fakat düşük'],
    [3, 'Olası'], [6, 'Yüksek, oldukça mümkün'], [10, 'Beklenir, kesin'],
  ],
  frekans: [
    [0.5, 'Çok seyrek (yılda bir veya daha seyrek)'], [1, 'Seyrek (yılda birkaç defa)'], [2, 'Sık değil (ayda bir veya birkaç defa)'],
    [3, 'Ara sıra (haftada bir veya birkaç defa)'], [6, 'Sık (günde bir veya birkaç defa)'], [10, 'Hemen hemen sürekli (bir saatte birkaç defa)'],
  ],
  siddet: [
    [1, 'Ucuz atlatma'], [3, 'Küçük hasar/yaralanma, dahili ilk yardım'], [7, 'Önemli hasar/yaralanma, dış ilk yardım ihtiyacı'],
    [15, 'Kalıcı hasar/yaralanma, iş kaybı'], [40, 'Öldürücü kaza'], [100, 'Birden fazla ölümlü kaza'],
  ],
};
/**
 * 0.3.3'e kadar kullanılan karma etiketler (K&W ile Ankara notunun karışımı; KIYAS.md §1b). Kurum dosyasında bu etiketlerle
 * puanlanmış riskler vardır: geçişte puan ve sınıf değişmez, ama anlamı değişen basamaktaki riskler uzmana BİR KEZ liste
 * olarak gösterilir (servis.olcekGecisi). KARMA_ANLAM_DEGISEN yalnız anlamı değişen basamaklardır; diğerleri yazım farkıdır
 * (ör. olasılık 6 "Kuvvetle muhtemel" ↔ "Yüksek, oldukça mümkün").
 *  Ş 3: "ilk yardım" → "dahili ilk yardım" (dış ilk yardım artık 7)
 *  Ş 7: "iş günü kaybı" → "dış ilk yardım ihtiyacı" (iş kaybı artık 15)
 *  Ş 15: "uzuv kaybı veya kalıcı hasar" → "kalıcı hasar/yaralanma, iş kaybı"
 */
export const OLCEK_KARMA = {
  kod: 'karma',
  ad: 'Kalkan 0.3.3 ve öncesi (karma etiketler)',
  kaynak: 'K&W 1976 ile Ankara ders notunun karışımı (docs/KIYAS.md §1b)',
  olasilik: [
    [0.2, 'Neredeyse imkânsız'], [0.5, 'Zayıf ihtimal'], [1, 'Oldukça düşük ihtimal'],
    [3, 'Nadir ama olabilir'], [6, 'Kuvvetle muhtemel'], [10, 'Çok kuvvetli ihtimal'],
  ],
  frekans: [
    [0.5, 'Çok seyrek (yılda bir veya daha az)'], [1, 'Oldukça seyrek (yılda birkaç kez)'], [2, 'Seyrek (ayda bir)'],
    [3, 'Ara sıra (haftada bir)'], [6, 'Sık (günde bir)'], [10, 'Hemen hemen sürekli (saatte bir)'],
  ],
  siddet: [
    [1, 'Ucuz atlatma'], [3, 'Önemsiz, ilk yardım'], [7, 'Önemli, iş günü kaybı'],
    [15, 'Ciddi, uzuv kaybı veya kalıcı hasar'], [40, 'Çok ciddi, öldürücü kaza'], [100, 'Felaket, birden çok ölüm'],
  ],
};
export const KARMA_ANLAM_DEGISEN = { olasilik: [], frekans: [], siddet: [3, 7, 15] };
/** Basamak DEĞERLERİ (kural ve doğrulama bunları kullanır; etiketler tablodan gelir). */
export const OLASILIK = OLCEK_TR.olasilik;
export const FREKANS = OLCEK_TR.frekans;
export const SIDDET = OLCEK_TR.siddet;
export const OLCEKLER = [['olasilik', 'Olasılık (O)'], ['frekans', 'Frekans (F)'], ['siddet', 'Şiddet (Ş)']];
/**
 * Puan sınıfları. Sıra: yüksekten düşüğe. alt sınır dahildir; "ustu: true" olan sınıfta sınır dahil değildir (R > alt).
 * Kaynak (kıyas, Aralık 2026; docs/KIYAS.md): "R > 400 çok büyük / tolerans gösterilemez, 200 ≤ R ≤ 400 esaslı,
 * 70 ≤ R < 200 önemli, 20 ≤ R < 70 olası, R < 20 önemsiz" (Uluslararası Ar-Ge Dergisi 9/1, 2017, Tablo 4; Ankara Üni.
 * açık ders notu da "400 < R"). R = 400 tam değeri gerçekte çıkar (O 10 × F 1 × Ş 40, ya da O 1 × F 10 × Ş 40): önceden
 * "tolerans gösterilemez" sayılıyordu, kaynaklarda "esaslı → kısa sürede önlem"dir.
 * Eylem metni: Türkiye tablosundan (Ankara ders notu, slayt 11): tolerans gösterilemez "hemen önlem alınmalı ya da
 * kapatılması düşünülmeli", esaslı "kısa dönemde (birkaç ay içinde)", önemli "uzun dönemde (yıl içinde)". K&W 1976 da R > 400
 * için "consider discontinuing operation" der (durdurmayı düşün), mutlak "iş durdurulur" demez. Karar iş yerinindir (B3).
 * Gün sayısı mevzuatta yoktur; DÖF termin uyarılarının sınırları Kalkan'ın varsayılanıdır (AYARLAR, ayar ekranından değişir).
 */
export const SINIFLAR = [
  { kod: 'tolerans_yok', ad: 'Tolerans gösterilemez', alt: 400, ustu: true, eylem: 'Hemen önlem alınmalı ya da faaliyetin durdurulması düşünülmeli (Kinney ve Wiruth 1976: "consider discontinuing")' },
  { kod: 'esasli', ad: 'Esaslı', alt: 200, eylem: 'Kısa dönemde (birkaç ay içinde) iyileştirilmeli' },
  { kod: 'onemli', ad: 'Önemli', alt: 70, eylem: 'Uzun dönemde (yıl içinde) iyileştirilmeli' },
  { kod: 'olasi', ad: 'Olası', alt: 20, eylem: 'Gözetim altında uygulanmalı' },
  { kod: 'onemsiz', ad: 'Önemsiz', alt: 0, eylem: 'Önlem öncelikli değil' },
];

/**
 * Önlem türü: kontrol hiyerarşisi (yukarıdan aşağı etkili). 6331 sayılı Kanun md. 5(1) "risklerden korunma ilkeleri"
 * (riskten kaçınma, kaynağında mücadele, tehlikeliyi tehlikesizle değiştirme, toplu korunmaya kişisel korunmadan önce
 * öncelik) ve ISO 45001:2018 madde 8.1.2 aynı sırayı ister. Her DÖF ve önlem kaydı bir tür taşır (kıyas, Aralık 2026).
 */
export const ONLEM_TURLERI = [
  { kod: 'eleme', ad: 'Ortadan kaldırma', ornek: 'İşi ya da tehlikeli ekipmanı kaldırmak, yüksekte çalışmayı yere indirmek', sira: 1 },
  { kod: 'ikame', ad: 'İkame', ornek: 'Daha az tehlikeli malzeme, ekipman ya da yöntem', sira: 2 },
  { kod: 'muhendislik', ad: 'Mühendislik önlemi', ornek: 'Koruyucu, bariyer, emniyet anahtarı, onarım ve değişim', sira: 3 },
  { kod: 'idari', ad: 'İdari önlem', ornek: 'Talimat, eğitim, işaret ve levha, zemin taraması, temizlik planı', sira: 4 },
  { kod: 'kkd', ad: 'Kişisel koruyucu donanım', ornek: 'Baret, eldiven, emniyet ayakkabısı, kemer', sira: 5 },
];

/**
 * Periyodik kontrol türleri. periyotAy: iki kontrol arası en uzun süre, takvim ayı (kurallar.ayEkle; 12 ay = yıldönümü günü).
 * [doğrulanacak] İş Ekipmanlarının Kullanımında Sağlık ve Güvenlik Şartları Yönetmeliği (kaldırma ekipmanı), yangın
 * söndürücü için TS ISO 11602-2, raf için TS EN 15635 (ücretli standart; yıllık uzman muayenesi yaygın uygulama).
 */
// raporlu: kontrolü yetkili kişi yapar ve rapor düzenler; kayıtta yapan ve rapor numarası zorunludur (karar 24 Aralık 2026).
export const KONTROL_TURLERI = [
  { kod: 'raf', raporlu: true, ad: 'Raf sistemi muayenesi', periyotAy: 12, kim: 'Raf muayenesi yetkili kişi', not: 'Haftalık görsel tur ayrıca saha turunda yapılır.' },
  { kod: 'kaldirma', raporlu: true, ad: 'Kaldırma ekipmanı periyodik kontrolü', periyotAy: 12, kim: 'Makine mühendisi (yetkili)', not: 'Forklift ve reach truck.' },
  { kod: 'yangin', ad: 'Yangın söndürücü bakımı', periyotAy: 12, kim: 'Yetkili servis', not: 'Aylık görsel kontrol ayrıca amir turunda.' },
  { kod: 'elektrik', raporlu: true, ad: 'Elektrik tesisatı ve topraklama ölçümü', periyotAy: 12, kim: 'Elektrik mühendisi (yetkili)', not: 'Pano, şarj istasyonu ve topraklama.' },
];

/** Kontrol edilen varlıklar. Forklift ve reach truck kodları Arıza Defteri'yle aynıdır. */
export const VARLIKLAR = [
  ...['A', 'B', 'C', 'D'].map((h, i) => ({ kod: `RAF-${h}`, ad: `Raf bloğu ${h}`, tur: 'raf', bolge: 'YR', x: 360 + i * 105, y: 200 })),
  ...[['FL-01', 'MK'], ['FL-02', 'MK'], ['FL-03', 'MK'], ['FL-04', 'SV'], ['FL-05', 'SV'], ['FL-06', 'SV'], ['FL-07', 'TP'], ['FL-08', 'TP']]
    .map(([kod, bolge], i) => ({ kod, ad: `Forklift ${i + 1}`, tur: 'kaldirma', bolge })),
  ...[1, 2, 3, 4].map((n) => ({ kod: `RT-0${n}`, ad: `Reach truck ${n}`, tur: 'kaldirma', bolge: 'YR' })),
  ...[['YT-01', 'MK', 60, 200], ['YT-02', 'MK', 275, 160], ['YT-03', 'TP', 20, 320], ['YT-04', 'OF', 200, 560], ['YT-05', 'YR', 735, 90],
    ['YT-06', 'YR', 530, 400], ['YT-07', 'SJ', 790, 150], ['YT-08', 'SJ', 980, 150], ['YT-09', 'ST', 880, 400], ['YT-10', 'SV', 640, 580]]
    .map(([kod, bolge, x, y]) => ({ kod, ad: `Yangın söndürücü ${kod.slice(3)}`, tur: 'yangin', bolge, x, y })),
  { kod: 'EP-01', ad: 'Ana dağıtım panosu', tur: 'elektrik', bolge: 'OF', x: 280, y: 580 },
  { kod: 'EP-02', ad: 'Şarj istasyonları panosu', tur: 'elektrik', bolge: 'SJ', x: 975, y: 100 },
  { kod: 'EP-03', ad: 'Sorter panosu', tur: 'elektrik', bolge: 'SV', x: 820, y: 440 },
];

/**
 * Risk kaydının başlangıcı (bir yıl önceki risk değerlendirmesi). bas: [O, F, Ş].
 * kontrol: bu riskin dayandığı periyodik kontrol türleri (süresi geçerse risk gözden geçirme kuyruğuna girer).
 */
export const BASLANGIC_RISKLERI = [
  { kod: 'R-01', bolge: 'MK', tehlike: 'Rampa önünde forklift ile yaya aynı alanda', risk: 'Forklift yayaya çarpar', onlem: 'Zemin çizgisi, forklift kornası, yaya yeleği', bas: [3, 6, 15], kontrol: [] },
  { kod: 'R-02', bolge: 'MK', tehlike: 'Kamyon rampadan erken ayrılır', risk: 'Forklift rampa ile araç arasındaki boşluğa düşer', onlem: 'Şoför anahtarı yükleme bitene kadar amirde', bas: [1, 6, 40], kontrol: [] },
  { kod: 'R-03', bolge: 'YR', tehlike: 'Darbe almış raf dikmesi', risk: 'Raf çöker, yük ve raf personelin üzerine düşer', onlem: 'Dikme koruyucuları, yük etiketleri', bas: [1, 6, 40], kontrol: ['raf'] },
  { kod: 'R-04', bolge: 'YR', tehlike: 'Üst seviyede kötü yerleştirilmiş palet', risk: 'Yük yüksekten düşer', onlem: 'Palet kontrolü, raf arkası file', bas: [1, 6, 15], kontrol: ['raf'] },
  { kod: 'R-05', bolge: 'TP', tehlike: 'Zeminde streç ve ambalaj atığı', risk: 'Kayma ve düşme', onlem: 'Vardiya sonu temizlik', bas: [3, 6, 3], kontrol: [] },
  { kod: 'R-06', bolge: 'TP', tehlike: 'Ağır koliyi yerden elle kaldırma', risk: 'Bel ve sırt zorlanması', onlem: 'Elle taşıma eğitimi', bas: [3, 6, 7], kontrol: [] },
  { kod: 'R-07', bolge: 'SJ', tehlike: 'Akü şarjında hidrojen birikmesi', risk: 'Patlama ve yangın', onlem: 'Mekanik havalandırma, sigara yasağı', bas: [0.5, 6, 40], kontrol: ['elektrik', 'yangin'] },
  { kod: 'R-08', bolge: 'SJ', tehlike: 'Yıpranmış şarj kablosu', risk: 'Elektrik çarpması', onlem: 'Kablo kontrolü, kaçak akım rölesi', bas: [0.5, 3, 40], kontrol: ['elektrik'] },
  { kod: 'R-09', bolge: 'SV', tehlike: 'Sorterin hareketli bölümüne müdahale', risk: 'El ve kol sıkışması', onlem: 'Koruyucu kapak, acil stop', bas: [1, 6, 15], kontrol: [] },
  { kod: 'R-10', bolge: 'SV', tehlike: 'Eğimli rampada yüklü forklift', risk: 'Forklift devrilir', onlem: 'Eğimde yük aşağı bakmaz kuralı', bas: [0.5, 6, 40], kontrol: ['kaldirma'] },
  { kod: 'R-11', bolge: 'ST', tehlike: 'Streç makinesinin dönen tablası', risk: 'Çarpma ve sıkışma', onlem: 'Işık bariyeri', bas: [1, 3, 7], kontrol: [] },
  { kod: 'R-12', bolge: 'YR', tehlike: 'Yangın söndürücü önüne palet konulması', risk: 'Yangında söndürücüye ulaşılamaz', onlem: 'Söndürücü önü zemin işareti', bas: [1, 6, 40], kontrol: ['yangin'] },
  { kod: 'R-13', bolge: 'OF', tehlike: 'Acil çıkış önünün kapatılması', risk: 'Tahliye gecikir', onlem: 'Acil çıkış levhası', bas: [3, 2, 15], kontrol: [] },
  { kod: 'R-14', bolge: 'TP', tehlike: 'Freni ve kornası zayıflamış forklift', risk: 'Forklift duramaz, çarpar', onlem: 'Vardiya başı kontrol listesi', bas: [1, 6, 15], kontrol: ['kaldirma'] },
  // Dış kaynaklarla karşılaştırınca eksik çıkan iki konu (22 Aralık 2026; docs/KIYAS.md §7): OSHA depolamada ölümlü olayların
  // başında yüksekten düşmeyi sayar; Bakanlığın 2024 depolama teftişinde kimyasal ayrı bir başlıktır.
  { kod: 'R-15', bolge: 'YR', tehlike: 'Üst gözdeki ürüne palet ya da çatal üstünde çıkılması', risk: 'Yüksekten düşme', onlem: 'Yalnız onaylı insan kaldırma sepeti, kemer; çatal üstünde insan kaldırma yasağı', bas: [1, 2, 40], kontrol: ['kaldirma'] },
  { kod: 'R-16', bolge: 'SJ', tehlike: 'Akü suyu eklerken asit sıçraması', risk: 'Göz ve cilt yanığı', onlem: 'Gözlük, eldiven, önlük; göz duşu', bas: [1, 3, 7], kontrol: [] },
];

/** Bildirim kategorileri (çalışanın seçtiği; uzman riske bağlarken değiştirebilir). */
export const KATEGORILER = [
  { kod: 'carpma', ad: 'Çarpma, ezilme' }, { kod: 'kayma', ad: 'Kayma, düşme' }, { kod: 'dusen', ad: 'Düşen yük' },
  { kod: 'elektrik', ad: 'Elektrik' }, { kod: 'yangin', ad: 'Yangın, kaçış yolu' }, { kod: 'ergonomi', ad: 'Elle taşıma, zorlanma' },
  { kod: 'makine', ad: 'Makine, ekipman' }, { kod: 'duzen', ad: 'Düzen ve temizlik (5S)' }, { kod: 'diger', ad: 'Diğer' },
];

/** Kişiler. DÖF'ü İSG uzmanıyla birlikte bölümün operasyon yöneticisi yürütür (karar 19 Aralık 2026: vardiya amiri idari
 * hattadır, DÖF yürütmez). Rol anahtarı geriye uyum için "amir" kaldı (kurum veritabanı ve OIDC_ROLLER eşlemesi bu adı
 * taşır); ekranda ve belgede adı "Operasyon yöneticisi"dir. */
// Kişiler ortak evrenden gelir (src/evren/evren.json, kaynak ysfdurak.com/sablonlar/evren): Gebze'nin operasyon yöneticileri,
// İSG uzmanı, depo müdürü ve operatörleri. Kodlar ve unvanlar bütün projelerde aynıdır.
const kisi = (kod) => evren.kisiler.find((k) => k.kod === kod);
export const KISILER = [
  ...evren.kisiler.filter((k) => k.depo === 'GBZ' && k.rol === 'yonetici').map((k) => ({ kod: k.kod, ad: k.ad, rol: 'amir', vardiya: k.vardiya })),
  { kod: 'K-ESAHIN', ad: kisi('K-ESAHIN').ad, rol: 'uzman', unvan: kisi('K-ESAHIN').unvan },
  { kod: 'K-NBOZKURT', ad: kisi('K-NBOZKURT').ad, rol: 'mudur', unvan: kisi('K-NBOZKURT').unvan },
  ...evren.kisiler.filter((k) => k.depo === 'GBZ' && k.rol === 'operator').map((k) => ({ kod: k.kod, ad: k.ad, rol: 'calisan' })),
];
/** Evrendeki bir kişinin adı (örnek veride geçen işveren, temsilci, hekim). */
export const evrenAd = (kod) => kisi(kod).ad;

/** Roller ve yapabildikleri. Sunucu her istekte buna bakar (arayüzdeki gizleme güvenlik sayılmaz). */
export const ROLLER = {
  calisan: { ad: 'Çalışan', yetki: ['bildir'] },
  amir: { ad: 'Operasyon yöneticisi', yetki: ['bildir', 'bulgu', 'oku', 'dof_yurut', 'kontrol_gir'] },
  uzman: { ad: 'İSG uzmanı', yetki: ['bildir', 'bulgu', 'oku', 'dof_yurut', 'kontrol_gir', 'sinifla', 'puanla', 'dof_ac', 'dof_onayla', 'denetim', 'ayar', 'duzelt'] },
  mudur: { ad: 'Depo müdürü', yetki: ['bildir', 'oku', 'denetim', 'duzelt'] },
};

/**
 * Kanıtın puana yolu: eşikler. Bu sayılar KALKAN'IN KENDİ VARSAYILANLARIDIR, mevzuattan ya da yöntemden gelmez. İSG uzmanı
 * Ayarlar ekranından değiştirebilir (karar: kullanıcı, 17 Aralık 2026); her değişiklik denetim kaydına yazılır ve öneriler
 * değişiklikten sonraki ilk okumada yeni eşikle hesaplanır. Ayar çalışma alanının dosyasındadır (meta "ayarlar"): demoda
 * her ziyaretçinin kendi alanı, alan silinince varsayılana döner.
 * Mevzuatın tetikleyicisi AYAR DEĞİLDİR: RD Yönetmeliği md. 12(2)(ç) gereği riske bağlanan HER ramak kala gözden geçirme
 * önerisi üretir (kurallar.oneriler, tür "mevzuat"); hiçbir ayar bunu kapatamaz. 3/90 kuralı bunun üstüne eklenen eğilim uyarısıdır.
 */
export const AYARLAR = {
  ramakKalaEsik: 3, // aynı riske bağlı bu kadar ramak kala ...
  ramakKalaGun: 90, // ... bu kadar gün içinde gelirse "olasılığı bir basamak yükselt" eğilim uyarısı (Kalkan'ın kuralı)
  dofGeriGun: 30, // kapanmış DÖF'ün konusu bu kadar gün içinde yeniden bildirilirse DÖF yeniden açılır
  yenidenKontrolGun: 30, // DÖF kapandıktan kaç gün sonra kalıcılık fotoğrafı istenir
  kalicilikErkenGun: 7, // kalıcılık fotoğrafı beklenen günden en çok bu kadar gün önce eklenebilir (ayar ekranında yok)
  dayanakGun: 90, // puan düşüşünün dayanağı (önlem kaydı ya da kapanmış DÖF) en çok bu kadar eski olabilir
  kontrolUyariGun: 30, // periyodik kontrolün bitişine bu kadar gün kala "yaklaşıyor"
  // "Tolerans gösterilemez" (R > 400) riske bundan uzak terminli DÖF açılırsa gerekçe istenir (B3). Kaynak bir gün sayısı
  // vermez (K&W 1976: "consider discontinuing"; Ankara notu "hemen önlem"), 7 gün Kalkan'ın varsayılanıdır.
  toleransYokTerminGun: 7,
  // "Esaslı" (200 ≤ R ≤ 400) riske bundan uzak terminli DÖF UYARI verir, engellemez (karar: kullanıcı, 17 Aralık 2026,
  // "gerçek hayattaki gibi"). Ankara notu "kısa dönemde (birkaç ay içinde)" der; Birgören (2017, Uluslararası Mühendislik Araştırma ve Geliştirme Dergisi 9(1), Tablo 4) "hemen önlem alınmalıdır";
  // mevzuat gün vermez. 90 gün Kalkan'ın varsayılanıdır.
  esasliTerminGun: 90,
};

/**
 * Ayar ekranında değiştirilebilen eşikler: ad, açıklama ve geçerli aralık (tam gün). Aralıklar uç değerleri keser:
 * negatif ya da çok büyük değer bir kuralı fiilen kapatırdı (ör. 0 günlük dayanak hiçbir puan düşüşüne izin vermez).
 */
export const AYAR_TANIMLARI = [
  { kod: 'ramakKalaEsik', ad: 'Eğilim uyarısı: ramak kala sayısı', birim: 'bildirim', en: 2, enCok: 20, aciklama: 'Aynı riske bu kadar ramak kala bağlanırsa "olasılığı bir basamak yükselt" uyarısı. Mevzuat önerisi (md. 12(2)(ç)) bundan bağımsızdır, her ramak kalada gelir.' },
  { kod: 'ramakKalaGun', ad: 'Eğilim uyarısı: pencere', birim: 'gün', en: 7, enCok: 365, aciklama: 'Ramak kalaların sayıldığı son gün sayısı.' },
  { kod: 'dofGeriGun', ad: 'DÖF yeniden açılma süresi', birim: 'gün', en: 1, enCok: 180, aciklama: 'Kapanan DÖF\'ün konusu bu süre içinde yeniden bildirilirse DÖF kendiliğinden yeniden açılır.' },
  { kod: 'yenidenKontrolGun', ad: 'Kalıcılık fotoğrafı günü', birim: 'gün', en: 8, enCok: 180, aciklama: 'DÖF kapandıktan kaç gün sonra aynı yerin fotoğrafı istenir. Yalnız bundan sonra kapanan DÖF\'lere uygulanır.' },
  { kod: 'dayanakGun', ad: 'Puan düşüşü dayanağının en çok yaşı', birim: 'gün', en: 7, enCok: 365, aciklama: 'Önlem kaydı ya da kapanmış DÖF bu kadar günden eskiyse puan düşüşüne dayanak olmaz.' },
  { kod: 'kontrolUyariGun', ad: 'Periyodik kontrol "yaklaşıyor" uyarısı', birim: 'gün', en: 1, enCok: 120, aciklama: 'Kontrolün son gününe bu kadar gün kala "yaklaşıyor" görünür.' },
  { kod: 'toleransYokTerminGun', ad: 'Tolerans gösterilemez: gerekçesiz en uzak termin', birim: 'gün', en: 0, enCok: 60, aciklama: 'R > 400 riske bundan uzak terminli DÖF gerekçe ister. 0 = aynı gün.' },
  { kod: 'esasliTerminGun', ad: 'Esaslı: uyarısız en uzak termin', birim: 'gün', en: 1, enCok: 366, aciklama: '200–400 riske bundan uzak terminli DÖF uyarı verir (engellemez).' },
];

/**
 * Risk değerlendirmesi ekibi (RD Yönetmeliği md. 6(1)): işveren ya da vekili, iş güvenliği uzmanı ve işyeri hekimi,
 * çalışan temsilcileri, destek elemanları, bölümleri temsil eden ve bilgi sahibi çalışanlar. Puan kaydında "ekipte kimler
 * vardı" alanı isteğe bağlıdır; onay akışı yoktur (karar: kullanıcı, 17 Aralık 2026).
 */
export const EKIP_ROLLERI = [
  { kod: 'isveren', ad: 'İşveren / işveren vekili' },
  { kod: 'uzman', ad: 'İş güvenliği uzmanı' },
  { kod: 'hekim', ad: 'İşyeri hekimi' },
  { kod: 'temsilci', ad: 'Çalışan temsilcisi' },
  { kod: 'destek', ad: 'Destek elemanı' },
  { kod: 'calisan', ad: 'Bilgi sahibi çalışan' },
];

/**
 * Tehlike sınıfı ve RD yenileme süresi. RD Yönetmeliği (RG 29.12.2012/28512) md. 12(1): çok tehlikeli, tehlikeli ve az
 * tehlikeli işyerlerinde en geç iki, dört ve altı yılda bir yenilenir; md. 11(1)(c): dokümanda gerçekleştirildiği tarih ve
 * geçerlilik tarihi bulunur.
 */
export const TEHLIKE_SINIFLARI = [
  { kod: 'cok', ad: 'Çok tehlikeli', yil: 2 },
  { kod: 'tehlikeli', ad: 'Tehlikeli', yil: 4 },
  { kod: 'az', ad: 'Az tehlikeli', yil: 6 },
];
/**
 * NACE → tehlike sınıfı: İSG'ye İlişkin İşyeri Tehlike Sınıfları Tebliği (RG 26.12.2012/28509) Ek-1. BİRİNCİL EK OKUNAMADI
 * (mevzuat.gov.tr ve resmigazete.gov.tr bu oturumdan erişilemedi). Yalnız iki bağımsız ikincil kopyanın aynı sınıfı verdiği
 * satırlar alındı [doğrulanacak]:
 *   (1) İYTE İSG birimi, tebliğin 21.05.2025 değişikliğine kadar işlenmiş birleşik metni (isgb.iyte.edu.tr, 2026/02 PDF),
 *   (2) globalakademi.com.tr "İşyeri Tehlike Sınıfları, Kısım 9, NACE 50–59".
 * 01.04.2026 değişikliği (RG 33211) bu satırların hiçbirine dokunmuyor: değişen 52 grubu satırı yalnız 52.22.90 (ikincil
 * özet: alomaliye.com, 01.04.2026). Listede olmayan NACE'de sınıfı uzman elle seçer (gerekçe ve denetim kaydıyla).
 */
export const NACE_LISTESI = [
  { nace: '52.10.02', ad: 'Frigorifik depolama ve antrepoculuk', sinif: 'tehlikeli' },
  { nace: '52.10.03', ad: 'Hububat depolama ve antrepoculuk', sinif: 'tehlikeli' },
  { nace: '52.10.04', ad: 'Petrol, petrol ürünleri ve kimyasallar için depolama ve antrepoculuk (gaz hariç)', sinif: 'cok' },
  { nace: '52.10.05', ad: 'Dökme sıvı depolama ve antrepoculuk', sinif: 'tehlikeli' },
  { nace: '52.10.90', ad: 'Diğer depolama ve antrepoculuk faaliyetleri', sinif: 'tehlikeli' },
  { nace: '52.24.10', ad: 'Kara yolu taşımacılığıyla ilgili kargo yükleme boşaltma hizmetleri', sinif: 'tehlikeli' },
  { nace: '53.20.10', ad: 'Paket ve koli kargo toplama, sınıflandırma, taşıma ve dağıtımı', sinif: 'tehlikeli' },
];
export const NACE_KAYNAGI = "İşyeri Tehlike Sınıfları Tebliği Ek-1, ikincil kaynaklara göre (birincil ek okunamadı; doğrulanacak)";

/**
 * İş kazası bildirimi (V2 kaza kaydının kuralı; modül henüz yok, kural ve testi hazır).
 * 6331 sayılı Kanun md. 14(2)(a) ve 5510 sayılı Kanun md. 13: işveren iş kazasını kazadan sonraki
 * (14(2)(b) meslek hastalığıdır; yöntem uygunluğu denetimi B9, 17 Aralık 2026)
 * ÜÇ İŞ GÜNÜ içinde SGK'ya bildirir (Güncellik Radarı, 30 Kasım 2026).
 * [doğrulanacak: kaza gününün sayıma girmediği (sayım ertesi gün başlar) ve cumartesinin iş günü
 * sayılmadığı varsayıldı; ikisini de İSG uzmanı ya da SGK güncel uygulamasıyla teyit et.]
 */
export const KAZA_BILDIRIM = {
  isGunu: 3,
  dayanak: '6331 s. Kanun md. 14/2-a; 5510 s. Kanun md. 13',
  cumartesiIsGunu: false,
};

/**
 * Demo için hazır sahne görselleri (web/sahne/*.svg). Demoda gerçek fotoğraf yüklenmez:
 * iş yeri fotoğrafında yüz, plaka ya da ticari sır olabilir.
 */
export const SAHNELER = [
  { kod: 'rampa-yaya', ad: 'Rampa önünde yaya ve forklift' },
  { kod: 'raf-darbe', ad: 'Darbe almış raf dikmesi' },
  { kod: 'zemin-atik', ad: 'Zeminde streç atığı' },
  { kod: 'cikis-kapali', ad: 'Önü kapalı acil çıkış' },
  { kod: 'cikis-acik', ad: 'Önü açık acil çıkış' },
  { kod: 'sondurucu-onu', ad: 'Söndürücü önünde palet' },
  { kod: 'kablo', ad: 'Yıpranmış şarj kablosu' },
  { kod: 'duzenli-alan', ad: 'Düzenlenmiş alan' },
  { kod: 'test-kaydi', ad: 'Onarım ve test kaydı' },
  { kod: 'kablo-yeni', ad: 'Yenilenmiş şarj kablosu' },
  { kod: 'kullanim-disi', ad: 'Kullanım dışı etiketi' },
];

export const bolgeBul = (kod) => BOLGELER.find((b) => b.kod === kod);
export const varlikBul = (kod) => VARLIKLAR.find((v) => v.kod === kod);
export const kisiBul = (kod) => KISILER.find((k) => k.kod === kod);
export const kontrolTuruBul = (kod) => KONTROL_TURLERI.find((t) => t.kod === kod);
