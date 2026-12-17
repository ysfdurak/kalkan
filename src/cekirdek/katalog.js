// Ana veriler: Yıldız Ev & Yaşam deposunun bölgeleri, risk kaydının başlangıcı, kontrol türleri ve kişiler.
// Hepsi kurgusaldır. Ekipman ve kişi kodları Arıza Defteri'nin kataloğuyla aynıdır (FL-01, K-AKOC…): iki uygulama aynı
// depoyu anlatır. Bir kod değişirse eski kayıtlar o koda bağlı kalır: kod silmek yerine yeni kod eklenir.
//
// YASAL SAYILAR: Kontrol periyotları ve Fine-Kinney sınırları Türkiye'de yaygın kullanılan değerlerdir, ama mevzuat ve
// iş yerinin kendi risk değerlendirmesi esastır. Hepsi bu dosyada, kaynak notuyla durur; yayından önce bir İSG uzmanı
// onaylamalıdır (docs/PROJE_REHBERI.md → "Doğrulanacaklar").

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
 * Management, NWC TP 5865, Naval Weapons Center. Buradaki basamak ETİKETLERİ ise K&W'nin tablosu DEĞİLDİR:
 *  - Olasılık: K&W'de 7 basamak var (0,1 "virtually impossible" dahil); bu 6 basamak Türkiye'de yaygın uyarlamadan
 *    (Ankara Üniversitesi açık ders notu "Kinney metodu") alınmıştır.
 *  - Şiddet: K&W (s. 4, "Factors for Possible Consequences"): 1 minor first aid, 3 disability, 7 serious injury,
 *    15 fatality, 40 disaster (few fatalities), 100 catastrophe; maddi hasar da aynı ölçekte. Ankara ders notu:
 *    3 küçük yaralanma/dahili ilk yardım, 7 önemli yaralanma/dış ilk yardım, 15 kalıcı hasar/iş kaybı, 40 öldürücü kaza.
 *    Aşağıdaki etiketler iki tablonun karışımıdır, hiçbir tek kaynaktan harfiyen alınmamıştır (yöntem uygunluğu
 *    denetimi B1/B2, 17 Aralık 2026). Hangi tablonun kullanılacağı kullanıcı/İSG uzmanı kararıdır; karar verilene
 *    kadar sayılar ve etiketler değiştirilmedi [doğrulanacak: iş yerinin kendi risk değerlendirmesindeki tablo].
 */
export const OLASILIK = [
  [0.2, 'Neredeyse imkânsız'], [0.5, 'Zayıf ihtimal'], [1, 'Oldukça düşük ihtimal'],
  [3, 'Nadir ama olabilir'], [6, 'Kuvvetle muhtemel'], [10, 'Çok kuvvetli ihtimal'],
];
export const FREKANS = [
  [0.5, 'Çok seyrek (yılda bir veya daha az)'], [1, 'Oldukça seyrek (yılda birkaç kez)'], [2, 'Seyrek (ayda bir)'],
  [3, 'Ara sıra (haftada bir)'], [6, 'Sık (günde bir)'], [10, 'Hemen hemen sürekli (saatte bir)'],
];
export const SIDDET = [
  [1, 'Ucuz atlatma'], [3, 'Önemsiz, ilk yardım'], [7, 'Önemli, iş günü kaybı'],
  [15, 'Ciddi, uzuv kaybı veya kalıcı hasar'], [40, 'Çok ciddi, öldürücü kaza'], [100, 'Felaket, birden çok ölüm'],
];
/**
 * Puan sınıfları. Sıra: yüksekten düşüğe. alt sınır dahildir; "ustu: true" olan sınıfta sınır dahil değildir (R > alt).
 * Kaynak (kıyas, Aralık 2026; docs/KIYAS.md): "R > 400 çok büyük / tolerans gösterilemez, 200 ≤ R ≤ 400 esaslı,
 * 70 ≤ R < 200 önemli, 20 ≤ R < 70 olası, R < 20 önemsiz" (Uluslararası Ar-Ge Dergisi 9/1, 2017, Tablo 4; Ankara Üni.
 * açık ders notu da "400 < R"). R = 400 tam değeri gerçekte çıkar (O 10 × F 1 × Ş 40, ya da O 1 × F 10 × Ş 40): önceden
 * "tolerans gösterilemez" sayılıyordu, kaynaklarda "esaslı → kısa sürede önlem"dir.
 * Eylem metni: K&W 1976 risk puanı tablosu R > 400 için "consider discontinuing operation" der (durdurmayı düşün),
 * mutlak "iş durdurulur" demez; Ankara ders notu da "kapatılması düşünülmelidir". Karar iş yerinindir (B3).
 */
export const SINIFLAR = [
  { kod: 'tolerans_yok', ad: 'Tolerans gösterilemez', alt: 400, ustu: true, eylem: 'Faaliyetin durdurulması düşünülmeli, hemen önlem (Kinney ve Wiruth 1976: "consider discontinuing")' },
  { kod: 'esasli', ad: 'Esaslı', alt: 200, eylem: 'Kısa sürede önlem' },
  { kod: 'onemli', ad: 'Önemli', alt: 70, eylem: 'Plan dahilinde önlem' },
  { kod: 'olasi', ad: 'Olası', alt: 20, eylem: 'Gözetim altında' },
  { kod: 'onemsiz', ad: 'Önemsiz', alt: 0, eylem: 'Önlem şart değil' },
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
export const KONTROL_TURLERI = [
  { kod: 'raf', ad: 'Raf sistemi muayenesi', periyotAy: 12, kim: 'Raf muayenesi yetkili kişi', not: 'Haftalık görsel tur ayrıca saha turunda yapılır.' },
  { kod: 'kaldirma', ad: 'Kaldırma ekipmanı periyodik kontrolü', periyotAy: 12, kim: 'Makine mühendisi (yetkili)', not: 'Forklift ve reach truck.' },
  { kod: 'yangin', ad: 'Yangın söndürücü bakımı', periyotAy: 12, kim: 'Yetkili servis', not: 'Aylık görsel kontrol ayrıca amir turunda.' },
  { kod: 'elektrik', ad: 'Elektrik tesisatı ve topraklama ölçümü', periyotAy: 12, kim: 'Elektrik mühendisi (yetkili)', not: 'Pano, şarj istasyonu ve topraklama.' },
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
];

/** Bildirim kategorileri (çalışanın seçtiği; uzman riske bağlarken değiştirebilir). */
export const KATEGORILER = [
  { kod: 'carpma', ad: 'Çarpma, ezilme' }, { kod: 'kayma', ad: 'Kayma, düşme' }, { kod: 'dusen', ad: 'Düşen yük' },
  { kod: 'elektrik', ad: 'Elektrik' }, { kod: 'yangin', ad: 'Yangın, kaçış yolu' }, { kod: 'ergonomi', ad: 'Elle taşıma, zorlanma' },
  { kod: 'makine', ad: 'Makine, ekipman' }, { kod: 'duzen', ad: 'Düzen ve temizlik (5S)' }, { kod: 'diger', ad: 'Diğer' },
];

/** Kişiler. Arıza Defteri'nin şefleri burada vardiya amiri; İSG uzmanı ve depo müdürü Kalkan'a özgü. */
export const KISILER = [
  { kod: 'K-AKOC', ad: 'Ayşe Koç', rol: 'amir', vardiya: 1 },
  { kod: 'K-TOZTURK', ad: 'Tolga Öztürk', rol: 'amir', vardiya: 2 },
  { kod: 'K-SARSLAN', ad: 'Selin Arslan', rol: 'amir', vardiya: 3 },
  { kod: 'K-ESAHIN', ad: 'Elif Şahin', rol: 'uzman', unvan: 'İSG uzmanı (B sınıfı)' },
  { kod: 'K-NBOZKURT', ad: 'Nihat Bozkurt', rol: 'mudur', unvan: 'Depo müdürü (işveren vekili)' },
  ...['Ali Yılmaz', 'Mehmet Kurt', 'Fatma Doğan', 'Kemal Aksoy', 'Cem Öz', 'Gülay Erdem', 'İsmail Uçar', 'Sibel Avcı']
    .map((ad, i) => ({ kod: `K-O${String(i + 1).padStart(2, '0')}`, ad, rol: 'calisan' })),
];

/** Roller ve yapabildikleri. Sunucu her istekte buna bakar (arayüzdeki gizleme güvenlik sayılmaz). */
export const ROLLER = {
  calisan: { ad: 'Çalışan', yetki: ['bildir'] },
  amir: { ad: 'Vardiya amiri', yetki: ['bildir', 'bulgu', 'oku', 'dof_yurut', 'kontrol_gir'] },
  uzman: { ad: 'İSG uzmanı', yetki: ['bildir', 'bulgu', 'oku', 'dof_yurut', 'kontrol_gir', 'sinifla', 'puanla', 'dof_ac', 'dof_onayla', 'denetim'] },
  mudur: { ad: 'Depo müdürü', yetki: ['bildir', 'oku', 'denetim'] },
};

/**
 * Kanıtın puana yolu: eşikler. Bu sayılar KALKAN'IN KENDİ VARSAYILANLARIDIR, mevzuattan ya da yöntemden gelmez ve kodda
 * sabittir: arayüzde değiştirme yolu yok (yöntem uygunluğu denetimi B5; ayar ekranı kullanıcı kararı bekliyor).
 * Mevzuatın tetikleyicisi ayrıdır: RD Yönetmeliği md. 12(2)(ç) gereği riske bağlanan HER ramak kala gözden geçirme
 * önerisi üretir (kurallar.oneriler, tür "mevzuat"); 3/90 kuralı bunun üstüne eklenen eğilim uyarısıdır.
 */
export const AYARLAR = {
  ramakKalaEsik: 3, // aynı riske bağlı bu kadar ramak kala ...
  ramakKalaGun: 90, // ... bu kadar gün içinde gelirse "olasılığı bir basamak yükselt" eğilim uyarısı (Kalkan'ın kuralı)
  dofGeriGun: 30, // kapanmış DÖF'ün konusu bu kadar gün içinde yeniden bildirilirse DÖF yeniden açılır
  yenidenKontrolGun: 30, // DÖF kapandıktan kaç gün sonra kalıcılık fotoğrafı istenir
  kalicilikErkenGun: 7, // kalıcılık fotoğrafı beklenen günden en çok bu kadar gün önce eklenebilir (pano da o zaman sayar)
  dayanakGun: 90, // puan düşüşünün dayanağı (önlem kaydı ya da kapanmış DÖF) en çok bu kadar eski olabilir
  kontrolUyariGun: 30, // periyodik kontrolün bitişine bu kadar gün kala "yaklaşıyor"
  // "Tolerans gösterilemez" (R > 400) riske bundan uzak terminli DÖF açılırsa uyarı ve gerekçe istenir (B3). Kaynak bir gün
  // sayısı vermez (K&W 1976: "consider discontinuing"; 200–400 için bile "immediate correction"), 7 gün Kalkan'ın varsayılanıdır.
  toleransYokTerminGun: 7,
};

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
