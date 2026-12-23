// Hikâyeli sentetik veri: Yıldız Ev & Yaşam deposunun son 12 ayı. Bir çalışma alanı açılınca bir kez üretilir.
//
// Rastgele değil: tasarlanmış desenler var, çünkü Kalkan'ın gösterdiği şey "kanıt nasıl puana yol açar":
//   A. Rampa 3'te forklift-yaya ramak kalaları sıklaşıyor → R-01 için RD Yön. md. 12(2)(ç) gözden geçirme önerisi ve
//      Kalkan'ın "olasılığı yükselt" eğilim uyarısı (3 ramak kala / 90 gün); biri gelen kutusunda.
//   B. Kayma DÖF'ü kapandı, 25 gün sonra aynı konu geri geldi → DÖF yeniden açıldı (R-05).
//   C. Acil çıkış DÖF'ü başarılı: doğrulandı, puan kanıtla düştü, 30. gün fotoğrafı geldi (R-13).
//   D. FL-07'nin periyodik kontrolü uygunsuz → DÖF doğrulama bekliyor (R-14).
//   E. Söndürücü önü palet DÖF'ünün termini geçti (R-12).
//   F. Raf bloğu C'nin yıllık muayenesinin süresi geçti, dikme değişimi sürüyor (R-03).
// Desenleri ben tasarladığım için "bulunan" şey önceden bilinen şeydir; arayüz ve dokümantasyon bunu açıkça söyler.
// Aynı tohum aynı veriyi üretir; tarihler üretim anına göre kayar (demo her gün "canlı" görünür).
import { AYARLAR, BASLANGIC_RISKLERI, BOLGELER, KISILER, VARLIKLAR, bolgeBul, evrenAd } from './katalog.js';
import { uretec } from './rastgele.js';
import { GUN, TAKIP_ALFABESI, gunBasi } from './kurallar.js';

export { gunBasi };

export const URETICI_SURUMU = '3';   // 2: arka plan ramak kalalarına uzmanın gözden geçirmesi (B4); 3: Türkiye etiket tablosu, kurum (NACE, RD tarihi), ilk değerlendirmenin ekibi
const SAAT = 3_600_000;
const UZMAN = 'K-ESAHIN';
const AMIRLER = ['K-SKARA', 'K-HEKINCI', 'K-ETUNC'];
const CALISANLAR = KISILER.filter((k) => k.rol === 'calisan').map((k) => k.kod);

/** Arka plan bildirimleri için konu kalıpları: risk → [kategori, açıklamalar, sahne] */
const KONULAR = {
  'R-02': ['carpma', ['Kamyon yükleme bitmeden hareket etmeye çalıştı, şoför uyarıldı.', 'Rampa takozu konmamıştı, son anda fark edildi.'], 'rampa-yaya'],
  'R-03': ['dusen', ['Raf dikmesinde yeni ezik var, koruyucu yerinden çıkmış.', 'Reach truck dikmeye sürttü.'], 'raf-darbe'],
  'R-04': ['dusen', ['Üst seviyede palet taşmış duruyor.', 'Raf arkasından koli düştü, kimse yoktu.'], 'raf-darbe'],
  'R-05': ['kayma', ['Toplama koridorunda streç atığına basıp kaydım, düşmedim.', 'Zeminde kırık palet tahtası vardı.'], 'zemin-atik'],
  'R-06': ['ergonomi', ['30 kg üstü koliler en alt gözde, eğilip kaldırmak zorunda kalıyoruz.'], 'duzenli-alan'],
  'R-07': ['yangin', ['Şarj odasında havalandırma çalışmıyordu.', 'Şarj odasının kapısı kapalı tutulmuş.'], 'kablo'],
  'R-08': ['elektrik', ['Şarj kablosunun kılıfı soyulmuş.', 'Fiş prize tam oturmuyor, ısınıyor.'], 'kablo'],
  'R-09': ['makine', ['Sorter çalışırken sıkışan koli elle çekildi.', 'Sorter koruyucu kapağı açık bırakılmış.'], 'duzenli-alan'],
  'R-10': ['carpma', ['Yüklü forklift eğimde ileri inerken yük kaydı.'], 'rampa-yaya'],
  'R-11': ['makine', ['Streç makinesinin ışık bariyeri devre dışı bırakılmış.'], 'duzenli-alan'],
  'R-12': ['yangin', ['Söndürücünün önüne palet bırakılmış.'], 'sondurucu-onu'],
  'R-13': ['yangin', ['Acil çıkışın önünde koli yığını var.'], 'cikis-kapali'],
  'R-14': ['makine', ['Forkliftin kornası zayıf, duyulmuyor.', 'Fren pedalı boşa düşüyor gibi.'], 'kullanim-disi'],
};
const BES_S = [
  ['Paketleme masasında kullanılmayan bant ve makaslar birikmiş.', 'ST'], ['Toplama arabaları yerine park edilmemiş.', 'TP'],
  ['Etiket yazıcısının çevresi dağınık.', 'SV'], ['Ofis koridorunda boş koliler duruyor.', 'OF'], ['Streç rulo stoğu düzensiz yığılmış.', 'ST'],
  ['Rampa önünde boş palet yığını.', 'MK'], ['Şarj odasında eski aküler bekliyor.', 'SJ'],
];

/**
 * Bir çalışma alanını sentetik veriyle doldurur. Alan boş olmalı.
 * @param {ReturnType<import('../../server/store.js').openStore>} store
 * @param {number} simdi
 */
export function alaniDoldur(store, simdi = Date.now(), tohum = 'kalkan-v1') {
  const r = uretec(tohum);
  const bugun = gunBasi(simdi);
  /** d gün önce, saat sa'da (d=0 ve saat gelecekteyse bir saat öncesine çekilir). */
  const t = (d, sa = 10) => Math.min(bugun - d * GUN + sa * SAAT + r.tam(0, 50) * 60_000, simdi - SAAT);
  const takipKodlari = new Set();
  const takip = () => {
    let k;
    do k = Array.from({ length: 8 }, () => r.sec([...TAKIP_ALFABESI])).join(''); while (takipKodlari.has(k));
    takipKodlari.add(k);
    return k;
  };
  const noktaUret = (bolgeKod) => {
    const b = bolgeBul(bolgeKod);
    return [Math.round(b.x + 20 + r.sayi() * (b.w - 40)), Math.round(b.y + 20 + r.sayi() * (b.h - 40))];
  };

  const riskler = new Map(BASLANGIC_RISKLERI.map((x) => [x.kod, { ...x, o: x.bas[0], f: x.bas[1], s: x.bas[2] }]));
  const bildirimler = [];
  const doflar = [];
  const puanlar = [];
  const kontroller = [];
  const fotolar = [];

  // --- Bildirim yardımcısı ------------------------------------------------------
  function bildirim({ d, sa = r.tam(7, 22), tur, etiket = 'isg', risk = null, bolge, kategori, aciklama, sahne, bildiren, durum, x, y, not, islemGun }) {
    const bol = bolge || riskler.get(risk)?.bolge;
    const [nx, ny] = x != null ? [x, y] : noktaUret(bol);
    const b = {
      tarih: t(d, sa), tur, etiket, risk: durum === 'yeni' ? null : risk, bolge: bol, kategori, aciklama, sahne,
      bildiren: bildiren === undefined ? (tur === 'ramak_kala' ? (r.sayi() < 0.45 ? null : r.sec(CALISANLAR)) : r.sec(AMIRLER)) : bildiren,
      durum: durum || (risk ? 'baglandi' : 'kapandi'), x: nx, y: ny,
    };
    if (b.durum !== 'yeni') {
      b.islem = Math.min(b.tarih + (islemGun ?? r.tam(1, 3)) * GUN, simdi - SAAT);
      b.isleyen = etiket === '5s' && !risk ? r.sec(AMIRLER) : UZMAN;
      b.not = not || (risk ? `${risk} riskine kanıt olarak bağlandı. Teşekkürler.` : etiket === '5s' ? 'Alan düzenlendi.' : 'İncelendi, önlem gerekmiyor.');
    }
    bildirimler.push(b);
    return b;
  }

  // --- Başlangıç puanları (bir yıl önceki risk değerlendirmesi) -----------------
  for (const x of riskler.values()) {
    puanlar.push({ risk: x.kod, tarih: t(365, 9), tur: 'ilk', eski: null, yeni: x.bas, gerekce: 'Yıllık risk değerlendirmesi (ekip çalışması).', onaylayan: UZMAN, ekip: ILK_EKIP });
  }
  const puanDegistir = (risk, d, yeni, gerekce, ek = {}) => {
    const x = riskler.get(risk);
    puanlar.push({ risk, tarih: t(d, 15), tur: 'degisiklik', eski: [x.o, x.f, x.s], yeni, gerekce, onaylayan: UZMAN, ...ek });
    [x.o, x.f, x.s] = yeni;
  };
  const gozden = (risk, d, gerekce) => {
    const x = riskler.get(risk);
    puanlar.push({ risk, tarih: t(d, 16), tur: 'gozden', eski: [x.o, x.f, x.s], yeni: [x.o, x.f, x.s], gerekce, onaylayan: UZMAN });
  };

  // --- DÖF yardımcısı -------------------------------------------------------------
  function dof({ risk, aciklama, tur, sorumlu, acilisGun, terminGun, olaylar, bildirimRef }) {
    const d = { risk, aciklama, tur, sorumlu, olusturma: t(acilisGun, 11), termin: gunBasi(t(acilisGun, 11)) + terminGun * GUN, durum: 'acik', olaylar: [], bildirim: bildirimRef ?? null, yenidenAcilma: 0 };
    for (const o of olaylar) {
      if (o.kalicilik) {
        // 30. gün kalıcılık fotoğrafı: durum değişmez, yalnız kanıt eklenir.
        d.kalicilik = t(o.gun, 12);
        fotolar.push({ sahipTur: 'dof', sahip: d, asama: 'kalicilik', sahne: o.kalicilik, tarih: d.kalicilik, yukleyen: o.kim });
        d.olaylar.push({ tarih: d.kalicilik, kim: o.kim, eski: d.durum, yeni: d.durum, not: '30. gün kalıcılık fotoğrafı eklendi.' });
        continue;
      }
      d.olaylar.push({ tarih: t(o.gun, o.sa ?? 14), kim: o.kim, eski: d.durum, yeni: o.yeni, not: o.not ?? null });
      if (o.yeni === 'kapandi') { d.kapanis = t(o.gun, o.sa ?? 14); d.yenidenKontrol = gunBasi(d.kapanis) + AYARLAR.yenidenKontrolGun * GUN; }
      if (o.yeni === 'yapiliyor' && d.durum === 'kapandi') { d.yenidenAcilma++; d.yenidenAcilmaTarihi = t(o.gun, o.sa ?? 14); }
      d.durum = o.yeni;
      for (const f of o.foto || []) fotolar.push({ sahipTur: 'dof', sahip: d, asama: f[0], sahne: f[1], tarih: t(o.gun, (o.sa ?? 14) - 1), yukleyen: o.kim });
    }
    doflar.push(d);
    return d;
  }

  // --- C. Acil çıkış: başarılı DÖF ----------------------------------------------
  const c1 = bildirim({ d: 200, tur: 'bulgu', risk: 'R-13', kategori: 'yangin', aciklama: 'Ofis yanındaki acil çıkışın önüne iade kolileri yığılmış, kapı yarıya kadar açılıyor.', sahne: 'cikis-kapali', bildiren: 'K-ETUNC', islemGun: 0 });
  dof({ risk: 'R-13', aciklama: 'Acil çıkış önüne 1,5 m sarı-siyah tarama ve "Önünü boş tut" levhası; iade kolileri için ayrı alan.', tur: 'idari', sorumlu: 'K-ETUNC', acilisGun: 199, terminGun: 14, bildirimRef: c1,
    olaylar: [{ gun: 196, kim: 'K-ETUNC', yeni: 'yapiliyor' }, { gun: 186, kim: 'K-ETUNC', yeni: 'dogrulama', foto: [['sonra', 'cikis-acik']] },
      { gun: 184, kim: UZMAN, yeni: 'kapandi', not: 'Sahada baktım, tarama ve levha yerinde.' }, { gun: 154, kim: 'K-ETUNC', kalicilik: 'cikis-acik' }] });
  puanDegistir('R-13', 184, [1, 2, 15], 'Zemin taraması ve iade alanı ile önü kapatılma olasılığı düştü; 30 gün izlenecek.', { dofRef: 'C' });

  // --- B. Kayma: kapanan DÖF geri geldi ------------------------------------------
  bildirim({ d: 140, tur: 'ramak_kala', risk: 'R-05', kategori: 'kayma', aciklama: 'Toplama koridorunda streç atığına basıp kaydım, tutunarak düşmedim.', sahne: 'zemin-atik' });
  const bB = bildirim({ d: 122, tur: 'ramak_kala', risk: 'R-05', kategori: 'kayma', aciklama: 'Koridor 2\'de yerde streç parçaları, arkadaşım kaydı.', sahne: 'zemin-atik' });
  const dofB = dof({ risk: 'R-05', aciklama: 'Toplama hattı başına streç atık kutusu ve vardiya ortasında 10 dakikalık zemin temizliği.', tur: 'idari', sorumlu: 'K-SKARA', acilisGun: 120, terminGun: 21, bildirimRef: bB,
    olaylar: [{ gun: 112, kim: 'K-SKARA', yeni: 'yapiliyor' }, { gun: 80, kim: 'K-SKARA', yeni: 'dogrulama', foto: [['sonra', 'duzenli-alan']] },
      { gun: 75, kim: UZMAN, yeni: 'kapandi', not: 'Kutular yerinde, temizlik çizelgesi imzalı.' },
      { gun: 50, kim: 'sistem', yeni: 'yapiliyor', not: 'Kapanıştan 25 gün sonra aynı konu yeniden bildirildi; DÖF yeniden açıldı.' }] });
  puanDegistir('R-05', 75, [1, 6, 3], 'Atık kutusu ve ara temizlik ile kayma olasılığı düştü.', { dofRef: 'B' });
  bildirim({ d: 50, sa: 15, tur: 'ramak_kala', risk: 'R-05', kategori: 'kayma', aciklama: 'Atık kutusu dolu, streç yine yere atılmış; kaydım.', sahne: 'zemin-atik', not: 'R-05\'e bağlandı. Önceki DÖF yeniden açıldı.' });
  dofB.son_not = 'Kutu boşaltma sıklığı vardiya ortasına da eklenecek.';

  // --- A. Rampa 3: sıklaşan ramak kala --------------------------------------------
  const rampa3 = { x: 180, y: 46 };
  for (const [d, aciklama] of [[255, 'Rampa 3 önünde forklift geri manevra yaparken arkasından yürüyen şoför fark edilmedi.'],
    [190, 'Rampa 3\'te kamyon şoförü yaya yolunu kullanmadan forkliftin önünden geçti.']]) {
    bildirim({ d, tur: 'ramak_kala', risk: 'R-01', kategori: 'carpma', aciklama, sahne: 'rampa-yaya', ...rampa3 });
  }
  gozden('R-01', 188, 'İki bildirim incelendi; yaya yolu çizgisi tazelendi, puan aynı kaldı.');
  for (const [d, aciklama] of [[70, 'Rampa 3 önünde forklift kör noktada geri geldi, palet taşıyan arkadaşıma çok yaklaştı.'],
    [41, 'Rampa 3\'te şoför kabininden inip forkliftin önünden geçti, forklift sert fren yaptı.'],
    [19, 'Rampa 3 önünde iki forklift ve el transpaleti aynı anda; yaya arada kaldı.']]) {
    bildirim({ d, tur: 'ramak_kala', risk: 'R-01', kategori: 'carpma', aciklama, sahne: 'rampa-yaya', ...rampa3 });
  }
  bildirim({ d: 2, sa: 9, tur: 'ramak_kala', risk: 'R-01', kategori: 'carpma', durum: 'yeni', bildiren: null,
    aciklama: 'Rampa 3\'te forklift geri geri çıkarken kornası duyulmadı, arkasında yürüyordum. Ayna da kirliydi.', sahne: 'rampa-yaya', x: 186, y: 52 });

  // --- D. FL-07 uygunsuz kontrol → DÖF doğrulamada -------------------------------
  kontroller.push({ varlik: 'FL-07', tur: 'kaldirma', tarih: t(380, 10), sonuc: 'uygun', not: null, yapan: 'Ekol Muayene (yetkili)' });
  kontroller.push({ varlik: 'FL-07', tur: 'kaldirma', tarih: t(14, 10), sonuc: 'uygunsuz', not: 'Fren balataları sınırda, korna sesi yetersiz. Onarım sonrası yeniden muayene.', yapan: 'Ekol Muayene (yetkili)' });
  dof({ risk: 'R-14', aciklama: 'FL-07 fren balatası ve korna onarımı; onarım bitene kadar "kullanım dışı" etiketi ve anahtar bölüm yöneticisinde.', tur: 'muhendislik', sorumlu: 'K-SKARA', acilisGun: 13, terminGun: 10,
    olaylar: [{ gun: 13, kim: 'K-SKARA', yeni: 'yapiliyor', foto: [['once', 'kullanim-disi']] }, { gun: 3, kim: 'K-SKARA', yeni: 'dogrulama', foto: [['sonra', 'test-kaydi']], not: 'Servis onarımı yaptı; yeniden muayene randevusu alındı.' }] });

  // --- E. Söndürücü önü palet: termini geçmiş DÖF --------------------------------
  const bE = bildirim({ d: 31, tur: 'bulgu', risk: 'R-12', kategori: 'yangin', aciklama: 'Koridor 4 sonundaki söndürücünün (YT-06) önüne iki palet bırakılmış.', sahne: 'sondurucu-onu', bildiren: 'K-ETUNC', ...{ x: 540, y: 392 } });
  dof({ risk: 'R-12', aciklama: 'YT-06 ve YT-05 önüne zemin taraması; koridor sonu geçici palet alanının taşınması.', tur: 'idari', sorumlu: 'K-SKARA', acilisGun: 30, terminGun: 14, bildirimRef: bE,
    olaylar: [{ gun: 27, kim: 'K-SKARA', yeni: 'yapiliyor' }] });

  // --- F. Raf bloğu C: muayene süresi geçti, dikme değişimi sürüyor -------------
  const bF = bildirim({ d: 58, tur: 'bulgu', risk: 'R-03', kategori: 'dusen', aciklama: 'Raf bloğu C, 3. dikmede 5 cm\'lik ezik; koruyucu yerinden çıkmış.', sahne: 'raf-darbe', bildiren: 'K-HEKINCI', x: 572, y: 180 });
  dof({ risk: 'R-03', aciklama: 'Raf C 3. dikmenin değişimi; değişene kadar o göz boşaltıldı ve kırmızı etiketlendi.', tur: 'muhendislik', sorumlu: 'K-SKARA', acilisGun: 57, terminGun: 70, bildirimRef: bF,
    olaylar: [{ gun: 56, kim: 'K-SKARA', yeni: 'yapiliyor', foto: [['once', 'raf-darbe']] }] });

  // --- G. Şarj kablosu: 27 gün önce kapandı, 30. gün fotoğrafı bekleniyor (R-08) --
  const bG = bildirim({ d: 62, tur: 'ramak_kala', risk: 'R-08', kategori: 'elektrik', aciklama: 'Şarj istasyonu 3\'ün kablosunun kılıfı soyulmuş, bakır görünüyor.', sahne: 'kablo', x: 930, y: 60 });
  dof({ risk: 'R-08', aciklama: 'Şarj istasyonu 3 kablosunun değişimi; tüm kabloların aylık görsel kontrol listesine eklenmesi.', tur: 'muhendislik', sorumlu: 'K-ETUNC', acilisGun: 61, terminGun: 21, bildirimRef: bG,
    olaylar: [{ gun: 59, kim: 'K-ETUNC', yeni: 'yapiliyor', foto: [['once', 'kablo']] }, { gun: 33, kim: 'K-ETUNC', yeni: 'dogrulama', foto: [['sonra', 'kablo-yeni']] },
      { gun: 27, kim: UZMAN, yeni: 'kapandi', not: 'Kablo değişmiş, kontrol listesi güncellenmiş.' }] });
  // --- Eski, başarıyla kapanmış iki DÖF (geçmişin dolu görünmesi için) -------------
  dof({ risk: 'R-09', aciklama: 'Sorter koruyucu kapağına emniyet anahtarı: kapak açılınca bant durur.', tur: 'muhendislik', sorumlu: 'K-HEKINCI', acilisGun: 262, terminGun: 30,
    olaylar: [{ gun: 255, kim: 'K-HEKINCI', yeni: 'yapiliyor' }, { gun: 236, kim: 'K-HEKINCI', yeni: 'dogrulama', foto: [['sonra', 'test-kaydi']] },
      { gun: 233, kim: UZMAN, yeni: 'kapandi', not: 'Denendi: kapak açılınca bant 1 saniyede duruyor.' }, { gun: 203, kim: 'K-HEKINCI', kalicilik: 'duzenli-alan' }] });
  dof({ risk: 'R-11', aciklama: 'Streç makinesi ışık bariyerinin devre dışı bırakılamaması için anahtarlı kapak.', tur: 'muhendislik', sorumlu: 'K-HEKINCI', acilisGun: 168, terminGun: 20,
    olaylar: [{ gun: 164, kim: 'K-HEKINCI', yeni: 'yapiliyor' }, { gun: 152, kim: 'K-HEKINCI', yeni: 'dogrulama', foto: [['sonra', 'test-kaydi']] },
      { gun: 150, kim: UZMAN, yeni: 'kapandi', not: 'Anahtar bakım şefinde.' }, { gun: 120, kim: 'K-HEKINCI', kalicilik: 'duzenli-alan' }] });

  // --- Periyodik kontroller (hikâye dışı varlıklar düzenli) -------------------
  const ozel = new Set(['FL-07', 'RAF-C', 'YT-05', 'EP-02']);
  for (const v of VARLIKLAR) {
    if (ozel.has(v.kod)) continue;
    const once = r.tam(40, 320);
    kontroller.push({ varlik: v.kod, tur: v.tur, tarih: t(once, 10), sonuc: 'uygun', not: null, yapan: yapanBul(v.tur) });
    if (once < 300 && r.sayi() < 0.6) kontroller.push({ varlik: v.kod, tur: v.tur, tarih: t(once + r.tam(355, 372), 10), sonuc: 'uygun', not: null, yapan: yapanBul(v.tur) });
  }
  kontroller.push({ varlik: 'RAF-C', tur: 'raf', tarih: t(397, 10), sonuc: 'uygun', not: 'Küçük ezikler not edildi, izlenecek.', yapan: yapanBul('raf') });
  kontroller.push({ varlik: 'YT-05', tur: 'yangin', tarih: t(345, 10), sonuc: 'uygun', not: null, yapan: yapanBul('yangin') });
  kontroller.push({ varlik: 'EP-02', tur: 'elektrik', tarih: t(118, 10), sonuc: 'kismen', not: 'Bir şarj prizinde topraklama direnci sınırda; 3 ay içinde yeniden ölçüm önerildi.', yapan: yapanBul('elektrik') });
  // Diğer riskler son bir yılda bir kez gözden geçirildi (kontrol önerileri dışındakiler sakin kalsın).
  for (const x of riskler.values()) if (!['R-01', 'R-05', 'R-13'].includes(x.kod)) gozden(x.kod, r.tam(30, 60) + (x.kod === 'R-03' || x.kod === 'R-14' ? 40 : 0), 'Üç aylık gözden geçirme: değişiklik gerekmedi.');

  // --- Arka plan: rastgele ama sınırlı bildirimler ----------------------------
  const sakin = Object.keys(KONULAR).filter((k) => !['R-05', 'R-08', 'R-12', 'R-13', 'R-14', 'R-03'].includes(k));
  // Kapanmış bir DÖF'ün 30 günlük izleme penceresine arka plan bildirimi düşmez (düşseydi DÖF yeniden açılmalıydı).
  const kapanislar = doflar.filter((x) => x.kapanis).map((x) => [x.risk, x.kapanis]);
  const pencerede = (risk, d) => kapanislar.some(([rk, k]) => rk === risk && t(d) > k && t(d) <= k + AYARLAR.dofGeriGun * GUN);
  for (let d = 350; d >= 6; d -= 7) {
    // Haftalık ~1 ramak kala; aynı riske 90 gün içinde ikiden fazla düşmez (önerileri hikâye belirlesin).
    if (r.sayi() < 0.75) {
      const risk = r.sec(sakin);
      const yakin = bildirimler.filter((b) => b.risk === risk && b.tur === 'ramak_kala' && b.tarih > t(d + 90)).length;
      const gun = d - r.tam(0, 5);
      if (yakin < 2 && !pencerede(risk, gun)) {
        const [kat, aciklamalar, sahne] = KONULAR[risk];
        bildirim({ d: gun, tur: 'ramak_kala', risk, kategori: kat, aciklama: r.sec(aciklamalar), sahne });
        // RD Yön. md. 12(2)(ç): ramak kala risk değerlendirmesinin (kısmen) yenilenmesini ister; uzman bağladıktan sonra bakar.
        if (gun - 4 >= 1) gozden(risk, gun - 4, 'Ramak kala incelendi (RD Yön. md. 12(2)(ç) kısmi yenileme): mevcut önlemler yeterli, puan aynı.');
      }
    }
    // Haftalık saha turu: bir 5S bulgusu; ayda bir İSG bulgusu (kanıt olarak bağlanır, ayrı DÖF açılmaz).
    const [metin, bolge] = r.sec(BES_S);
    bildirim({ d: d - r.tam(0, 4), tur: 'bulgu', etiket: '5s', bolge, kategori: 'duzen', aciklama: metin, sahne: 'duzenli-alan' });
    if (d % 28 < 7) {
      const risk = r.sec(sakin);
      const [kat, aciklamalar, sahne] = KONULAR[risk];
      if (!pencerede(risk, d)) bildirim({ d: d - 1, tur: 'bulgu', risk, kategori: kat, aciklama: r.sec(aciklamalar), sahne });
    }
  }
  // Gelen kutusu: son günlerde işlenmemiş iki bildirim daha (biri 5S, biri yeni tehlike adayı).
  bildirim({ d: 1, sa: 11, tur: 'bulgu', etiket: '5s', bolge: 'ST', kategori: 'duzen', durum: 'yeni', bildiren: 'K-HEKINCI', aciklama: 'Streç makinesinin yanında rulo stoğu koridora taşmış.' });
  bildirim({ d: 4, sa: 20, tur: 'ramak_kala', bolge: 'SV', kategori: 'makine', durum: 'yeni', bildiren: 'K-O05',
    aciklama: 'Sorter çıkışında sıkışan koliyi almak için bant durdurulmadan uzanıldı; eldiven banda takıldı, çekip kurtardı.', x: 712, y: 498 });

  // --- Yaz -----------------------------------------------------------------------
  bildirimler.sort((a, b) => a.tarih - b.tarih);
  store.islem(() => {
    for (const x of BASLANGIC_RISKLERI) {
      const g = riskler.get(x.kod);
      store.run('INSERT INTO risk (id, bolge, tehlike, risk, onlem, o, f, s, kontrol, olusturma) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        x.kod, x.bolge, x.tehlike, x.risk, x.onlem, g.o, g.f, g.s, JSON.stringify(x.kontrol), t(365, 9));
    }
    // Anonim ramak kala kendi serisini alır (A-0001…), adlılar B- (karar 19 Aralık 2026; sunucudaki bildirimEkle ile aynı).
    const no = { A: 0, B: 0 };
    bildirimler.forEach((b) => {
      const seri = b.tur === 'ramak_kala' && !b.bildiren ? 'A' : 'B';
      b.id = `${seri}-${String(++no[seri]).padStart(4, '0')}`;
      store.run(`INSERT INTO bildirim (id, takip, tur, etiket, kategori, bolge, x, y, aciklama, bildiren, tarih, durum, risk, uzman_notu, islem_tarihi, isleyen)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      b.id, takip(), b.tur, b.etiket, b.kategori, b.bolge, b.x, b.y, b.aciklama, b.bildiren, b.tarih, b.durum, b.risk, b.not ?? null, b.islem ?? null, b.isleyen ?? null);
      if (b.sahne) fotolar.push({ sahipTur: 'bildirim', sahip: b, asama: 'kanit', sahne: b.sahne, tarih: b.tarih, yukleyen: b.bildiren });
    });
    doflar.sort((a, b) => a.olusturma - b.olusturma).forEach((d, i) => {
      d.id = `D-${String(i + 1).padStart(3, '0')}`;
      store.run(`INSERT INTO dof (id, risk, aciklama, onlem_turu, sorumlu, termin, durum, olusturma, kapanis, yeniden_kontrol, kalicilik_tarih, yeniden_acilma, yeniden_acilma_tarihi, bildirim, son_not)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      d.id, d.risk, d.aciklama, d.tur ?? null, d.sorumlu, d.termin, d.durum, d.olusturma, d.durum === 'kapandi' ? d.kapanis : null,
      d.durum === 'kapandi' ? d.yenidenKontrol : null, d.kalicilik ?? null, d.yenidenAcilma, d.yenidenAcilmaTarihi ?? null, d.bildirim?.id ?? null, d.son_not ?? null);
      store.run('INSERT INTO dof_olay (dof, tarih, kim, eski, yeni, not_metni) VALUES (?, ?, ?, ?, ?, ?)', d.id, d.olusturma, UZMAN, null, 'acik', 'DÖF açıldı.');
      for (const o of d.olaylar) store.run('INSERT INTO dof_olay (dof, tarih, kim, eski, yeni, not_metni) VALUES (?, ?, ?, ?, ?, ?)', d.id, o.tarih, o.kim, o.eski, o.yeni, o.not);
    });
    const dofKimligi = { B: dofB.id, C: doflar.find((d) => d.risk === 'R-13').id };
    for (const p of puanlar.sort((a, b) => a.tarih - b.tarih)) {
      store.run(`INSERT INTO puan_gecmisi (risk, tarih, tur, eski_o, eski_f, eski_s, yeni_o, yeni_f, yeni_s, gerekce, dof, yeni_onlem, kanitlar, onaylayan, ekip)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.risk, p.tarih, p.tur, p.eski?.[0] ?? null, p.eski?.[1] ?? null, p.eski?.[2] ?? null, p.yeni[0], p.yeni[1], p.yeni[2], p.gerekce,
      p.dofRef ? dofKimligi[p.dofRef] : null, null, '[]', p.onaylayan, p.ekip ? JSON.stringify(p.ekip) : null);
    }
    kontroller.sort((a, b) => a.tarih - b.tarih).forEach((k, i) => {
      k.id = `K-${String(i + 1).padStart(4, '0')}`;
      store.run('INSERT INTO kontrol (id, varlik, tur, tarih, sonuc, not_metni, yapan, rapor_no, kaydeden) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        k.id, k.varlik, k.tur, k.tarih, k.sonuc, k.not, k.yapan, k.tur === 'yangin' ? null : `${{ raf: 'RM', kaldirma: 'KE', elektrik: 'ET' }[k.tur]}-${new Date(k.tarih).getUTCFullYear()}-${String(100 + i)}`, UZMAN);
    });
    // Anonim ramak kalanın fotoğrafı kendi serisini alır (FA-00001…), adlılar F- (karar 19 Aralık 2026; sunucudaki fotoEkle ile aynı).
    const fno = { F: 0, FA: 0 };
    fotolar.sort((a, b) => a.tarih - b.tarih).forEach((f) => {
      const seri = f.sahipTur === 'bildirim' && f.sahip.tur === 'ramak_kala' && !f.sahip.bildiren ? 'FA' : 'F';
      store.run('INSERT INTO fotograf (id, sahip_tur, sahip_id, asama, sahne, dosya, tarih, yukleyen) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        `${seri}-${String(++fno[seri]).padStart(5, '0')}`, f.sahipTur, f.sahip.id, f.asama, f.sahne, null, f.tarih, f.yukleyen ?? null);
    });
    // Demo kurumu: depo (NACE 52.10.90, ikincil listeye göre "Tehlikeli" → RD 4 yılda bir), RD bir yıl önce yapıldı.
    // Etiket tablosu baştan Türkiye tablosu: sentetik puanlar bu etiketlerle verilmiş sayılır, geçiş listesi çıkmaz.
    store.meta('kurum', JSON.stringify({ nace: '52.10.90', naceAd: 'Diğer depolama ve antrepoculuk faaliyetleri', sinif: 'tehlikeli', kaynak: 'liste', gerekce: null,
      rdTarihi: new Date(t(365, 9) + 3 * SAAT).toISOString().slice(0, 10) }));
    store.meta('olcek_tablosu', 'tr');
    store.meta('uretici', URETICI_SURUMU);
    store.meta('uretim_zamani', simdi);
    store.denetim('sistem', 'sentetik_veri', null, { bildirim: bildirimler.length, dof: doflar.length, kontrol: kontroller.length }, simdi);
  });
  return { bildirim: bildirimler.length, dof: doflar.length, kontrol: kontroller.length, puan: puanlar.length, bolge: BOLGELER.length };
}

/** Yıllık RD'nin ekibi (RD Yön. md. 6(1)); kişiler ortak evrenden (işyeri hekimi dış hizmet). */
const ILK_EKIP = [
  { rol: 'isveren', ad: evrenAd('K-NBOZKURT') }, { rol: 'uzman', ad: evrenAd('K-ESAHIN') }, { rol: 'hekim', ad: 'Dr. ' + evrenAd('K-DAYDIN') },
  { rol: 'temsilci', ad: evrenAd('K-O01') }, { rol: 'calisan', ad: evrenAd('K-SKARA') },
];

function yapanBul(tur) {
  return { raf: 'Raf muayene yetkilisi', kaldirma: 'Ekol Muayene (yetkili)', yangin: 'Alev Yangın Servis', elektrik: 'Elk. Müh. B. Tan' }[tur];
}
