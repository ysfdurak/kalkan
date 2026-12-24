// Kalkan'ın kuralları: saf işlevler (veritabanı ve HTTP bilmez). Web, MCP ve sentetik üretici aynı kuralları kullanır.
//
//   puan / sinif          Fine-Kinney: R = O × F × Ş ve sınıfı
//   puanDegisikligi       uzmanın puan değişikliği geçerli mi? (düşüş kanıta bağlı olmalı)
//   hiyerarsiUyarilari    puan düşüşü önlemin türüyle uyumlu mu? (kontrol hiyerarşisi, 6331 md. 5, ISO 45001 8.1.2)
//   dofGecisi             DÖF durum makinesi: kim, hangi durumdan hangisine
//   kontrolDurumu         periyodik kontrol zamanında mı, yaklaşıyor mu, geçti mi, uygunsuz mu
//   oneriler              kanıttan "bu riski gözden geçir" önerileri (puanı KENDİ değiştirmez)
//   terminUyarisi         "tolerans gösterilemez" riske uzak terminli DÖF açılıyorsa uyarı (gerekçe istenir)
//   esasliTerminUyarisi   "esaslı" riske uzak terminli DÖF açılıyorsa uyarı (engellemez)
//   ayarDogrula           ayar ekranından gelen eşikler (aralık, tam sayı; mevzuat önerisi kapatılamaz)
//   ekipDogrula           puan kaydındaki "değerlendirme ekibi" (RD Yön. md. 6)
//   kurumDogrula, rdGecerlilik   NACE → tehlike sınıfı, RD geçerlilik tarihi (RD Yön. md. 11(1)(c), 12(1))
//   olcekDogrula, olcekFarklari  kurumun Fine-Kinney etiket tablosu ve geçişte anlamı değişen basamaklar
//   ayEkle                takvim ayı ekler (periyodik kontrolün son günü; 29 Şubat → 28 Şubat)
//   kazaBildirimSonGunu   iş kazası SGK bildiriminin son günü (3 iş günü, tatiller düşülür)
//   kazaBildirimDurumu    kalan iş günü, gecikme
import { gunEkle, gunGecerli, trGunu } from './ortak-zaman.js';
import {
  AYARLAR, AYAR_TANIMLARI, EKIP_ROLLERI, FREKANS, KAZA_BILDIRIM, KARMA_ANLAM_DEGISEN, NACE_LISTESI, OLASILIK, OLCEKLER, ONLEM_TURLERI, SIDDET, SINIFLAR, TEHLIKE_SINIFLARI,
} from './katalog.js';

export const GUN = 86_400_000;

/** Türkiye saatiyle günün 00:00'ı (UTC+3, yaz saati yok). Gün sayan her kural bunu kullanır: 00:30'da da "bugün" bugündür. */
export const gunBasi = (t) => Math.floor((t + 3 * 3_600_000) / GUN) * GUN - 3 * 3_600_000;
/** b'den a'ya kaç takvim günü var (Türkiye günü). */
const gunFarki = (a, b) => Math.round((gunBasi(a) - gunBasi(b)) / GUN);

const TR = 3 * 3_600_000;
/**
 * t anına Türkiye takvimine göre `ay` ay ekler; saat aynı kalır. Gün, hedef ayda yoksa ayın son gününe iner
 * (29.02.2024 + 12 ay = 28.02.2025; 31.01 + 1 ay = 28/29.02). Periyot "1 yıl" takvim yılıdır (İş Ekipmanları Yön. Ek-III);
 * önceki 12 × 30,44 gün hesabı artık yıl içeren dönemde son günü bir gün öne çekiyordu (yöntem uygunluğu denetimi B7).
 */
export function ayEkle(t, ay) {
  const d = new Date(t + TR);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + ay;
  const sonGun = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const saat = (t + TR) - Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return Date.UTC(y, m, Math.min(d.getUTCDate(), sonGun)) + saat - TR;
}

export class KuralHatasi extends Error {
  constructor(mesaj, { durum = 400, kod = 'kural', ayrinti } = {}) {
    super(mesaj);
    this.durum = durum;
    this.kod = kod;
    if (ayrinti !== undefined) this.ayrinti = ayrinti;   // ör. içe aktarmada hatalı satırlar [{satir, hata}]
  }
}

/** R = O × F × Ş, bir ondalığa yuvarlanır (0,5 × 6 × 40 = 120). */
export const puan = (o, f, s) => Math.round(o * f * s * 10) / 10;

export function sinif(r) {
  return SINIFLAR.find((s) => (s.ustu ? r > s.alt : r >= s.alt)) || SINIFLAR.at(-1);
}

const gecerli = (liste, d) => liste.some(([x]) => x === d);

/** Ölçekte bir basamak yukarısı (en üstteyse aynısı). */
export function basamakYukari(liste, d) {
  const i = liste.findIndex(([x]) => x === d);
  return i < 0 ? d : liste.at(Math.min(liste.length - 1, i + 1))[0];
}

/**
 * Uzmanın puan değişikliğini denetler. Kural (kapsam belgesi §Risk kaydı):
 *  - O, F, Ş ölçekteki değerlerden biri olmalı; gerekçe en az 10 karakter.
 *  - Puan DÜŞÜYORSA ya doğrulanmış (kapanmış) bir DÖF'e ya da KANITLI bir önlem kaydına bağlı olmalı.
 *    Önlem kaydı (GH-016): açıklama (en az 10 karakter), sorumlu, uygulama tarihi (gelecekte değil, en çok 90 gün önce)
 *    ve en az bir "sonra" fotoğrafı. Yalnız metin yazmak önlemin uygulandığını kanıtlamaz.
 *  - Riskin dayandığı kontrol uygunsuzsa ya da süresi geçtiyse önlem doğrulanamaz, puan düşmez.
 *  - Bir DÖF aynı kapanışıyla bir kez dayanak olur; kapanışı (ya da kalıcılık fotoğrafı) önlem kaydı gibi en çok 90 gün eskidir.
 *  - Değişiklik yoksa kaydedilmez (gözden geçirme ayrı kaydedilir).
 * @param {object} o
 * @param {{aciklama:string, sorumlu:string, uygulama:number, fotoSayisi:number}|null} [o.onlem]  servis katmanının doğruladığı önlem kaydı
 * @param {number} [o.simdi]
 * @returns {{ eskiR:number, yeniR:number, yon:'artis'|'dusus'|'ayni' }}
 */
export function puanDegisikligi({ eski, yeni, gerekce, dof, onlem = null, kontroller = [], simdi = Date.now(), ayar = AYARLAR }) {
  const [o, f, s] = yeni;
  if (!gecerli(OLASILIK, o) || !gecerli(FREKANS, f) || !gecerli(SIDDET, s)) {
    throw new KuralHatasi('Olasılık, frekans ve şiddet Fine-Kinney ölçeğindeki değerlerden biri olmalı.');
  }
  if (String(gerekce || '').trim().length < 10) throw new KuralHatasi('Puan değişikliği için en az 10 karakterlik bir gerekçe yazılmalı.');
  const eskiR = puan(...eski), yeniR = puan(o, f, s);
  if (eski[0] === o && eski[1] === f && eski[2] === s) throw new KuralHatasi('Puan değişmiyor. Değişiklik gerekmiyorsa "gözden geçirdim" olarak kaydedin.');
  if (yeniR < eskiR) {
    const sorunlu = kontroller.filter((k) => ['uygunsuz', 'gecti'].includes(k.durum.durum));
    if (sorunlu.length) {
      throw new KuralHatasi(`Puan düşürülemez: ${sorunlu.map((k) => `${k.ad} (${k.durum.durum === 'uygunsuz' ? 'son kontrol uygunsuz' : 'kontrolün süresi geçti'})`).join(', ')}. Bu riskin önlemi doğrulanamıyor; önce yeni kontrol kaydını girin.`, { kod: 'kontrol_sorunlu' });
    }
    const dofTamam = dof && dof.durum === 'kapandi';
    if (dofTamam) dofDayanagi(dof, simdi, ayar);
    if (!dofTamam && !onlem) {
      throw new KuralHatasi('Puan düşürmek için doğrulanmış (kapanmış) bir DÖF seçin ya da uygulanan önlemi kanıtıyla (sorumlu, tarih, fotoğraf) kaydedin.', { kod: 'kanitsiz_dusus' });
    }
    if (!dofTamam) onlemDogrula(onlem, simdi, ayar);
  }
  return { eskiR, yeniR, yon: yeniR > eskiR ? 'artis' : yeniR < eskiR ? 'dusus' : 'ayni' };
}

/**
 * Kapanmış DÖF puan düşüşüne dayanak olabilir mi? Aynı kapanış bir kez sayılır (tek önlem puanı art arda düşürmesin) ve önlem
 * kaydındaki 90 gün sınırı burada da geçerlidir: eski DÖF'ün yerinde durduğunu yeni fotoğraflı bir önlem kaydı gösterir.
 * @param {{id?:string, kapanis?:number|null, kalicilik_tarih?:number|null, sonDayanak?:number|null}} dof  sonDayanak: bu DÖF'le yapılan son puan düşüşü
 */
export function dofDayanagi(dof, simdi = Date.now(), ayar = AYARLAR) {
  if (dof.kapanis == null) return true;
  if (dof.sonDayanak != null && dof.sonDayanak >= dof.kapanis) throw new KuralHatasi(`${dof.id} ile puan zaten düşürüldü. Aynı faaliyet ikinci kez dayanak olamaz; yeni önlemi kanıtıyla kaydedin.`, { kod: 'dayanak_kullanildi' });
  if (gunFarki(simdi, Math.max(dof.kapanis, dof.kalicilik_tarih ?? 0)) > ayar.dayanakGun) throw new KuralHatasi(`${dof.id} ${ayar.dayanakGun} günden önce kapandı: önlemin sahada hâlâ yerinde olduğunu yeni fotoğraflı bir önlem kaydıyla gösterin.`, { kod: 'dayanak_eski' });
  return true;
}

/** Önlem türü geçerli mi? Geçerliyse kodu, değilse KuralHatasi. */
export function onlemTuru(kod) {
  const t = ONLEM_TURLERI.find((x) => x.kod === kod);
  if (!t) throw new KuralHatasi(`Önlem türü seçilmeli: ${ONLEM_TURLERI.map((x) => x.ad.toLocaleLowerCase('tr')).join(', ')}.`);
  return t.kod;
}

/**
 * Puan düşüşünü önlemin türüyle karşılaştırır; engellemez, uyarı döner (uzman gerekçesini yazar).
 *  - Esaslı ya da tolerans gösterilemez bir risk yalnız idari önlem ya da KKD ile düşürülüyorsa: üst basamaklar önce gelir
 *    (6331 md. 5: toplu korunma kişisel korunmadan önce; ISO 45001 8.1.2). Gerçek denetimde ilk sorulan budur.
 *  - İdari önlemle şiddet (Ş) düşürülüyorsa: talimat, eğitim ve işaret kazanın olma ihtimalini ve maruziyeti azaltır,
 *    olursa ne kadar ağır olacağını değiştirmez. Şiddeti mühendislik önlemi ya da KKD düşürür.
 * @param {{ eski:number[], yeni:number[], tur:string|null }} o  tur: dayanak DÖF'ün ya da önlemin türü (eski kayıtta null)
 * @returns {string[]}
 */
export function hiyerarsiUyarilari({ eski, yeni, tur }) {
  const t = ONLEM_TURLERI.find((x) => x.kod === tur);
  if (!t) return [];
  const eskiR = puan(...eski), yeniR = puan(...yeni);
  if (yeniR >= eskiR) return [];
  const u = [];
  if (eskiR >= 200 && t.sira >= 4) {
    u.push(`${sinif(eskiR).ad} bir risk yalnız ${t.ad.toLocaleLowerCase('tr')} ile düşürülüyor. Önce ortadan kaldırma, ikame ve mühendislik önlemi gelir (6331 sayılı Kanun md. 5; ISO 45001 madde 8.1.2). Üst basamak uygulanamıyorsa nedenini gerekçeye yazın.`);
  }
  if (t.kod === 'idari' && yeni[2] < eski[2]) {
    u.push('İdari önlem (talimat, eğitim, işaret) olasılığı ve maruziyeti azaltır, kazanın şiddetini değiştirmez. Şiddet düşüşünü bir mühendislik önlemi ya da KKD açıklamalı.');
  }
  return u;
}

/** Puan düşüşüne dayanak olacak önlem kaydının alanları (kanıt şartı). */
export function onlemDogrula(onlem, simdi = Date.now(), ayar = AYARLAR) {
  if (String(onlem?.aciklama || '').trim().length < 10) throw new KuralHatasi('Önlem açıklaması en az 10 karakter olmalı: ne yapıldı, nereye?', { kod: 'kanitsiz_dusus' });
  if (String(onlem?.sorumlu || '').trim().length < 2) throw new KuralHatasi('Önlemi uygulayan sorumlu seçilmeli.', { kod: 'kanitsiz_dusus' });
  const t = Number(onlem?.uygulama);
  if (!Number.isFinite(t)) throw new KuralHatasi('Önlemin uygulandığı tarih girilmeli.', { kod: 'kanitsiz_dusus' });
  if (gunFarki(t, simdi) > 0) throw new KuralHatasi('Henüz uygulanmamış önleme dayanarak puan düşürülemez (tarih gelecekte).', { kod: 'kanitsiz_dusus' });
  if (gunFarki(simdi, t) > ayar.dayanakGun) throw new KuralHatasi(`Önlem ${ayar.dayanakGun} günden eski: önce sahada hâlâ yerinde olduğunu doğrulayın (yeni fotoğraf).`, { kod: 'kanitsiz_dusus' });
  if (!(onlem.fotoSayisi >= 1)) throw new KuralHatasi('Önlemin uygulandığını gösteren en az bir "sonra" fotoğrafı ekleyin.', { kod: 'kanitsiz_dusus' });
  return true;
}

/**
 * DÖF durumları ve geçişleri. "Tamamlandı" demek DÖF'ü kapatmaz: amir yalnız doğrulamaya gönderir,
 * kapatmak ve geri çevirmek uzmanındır. Kapanmış DÖF'ün konusu geri gelirse sistem yeniden açar.
 */
export const DOF_DURUMLARI = {
  acik: 'Açık',
  yapiliyor: 'Yapılıyor',
  dogrulama: 'Doğrulama bekliyor',
  kapandi: 'Kapandı',
  iptal: 'İptal edildi',
};
/** İşi bitmiş DÖF: kapanmış ya da iptal edilmiş. Gecikme, devir ve "açık" sayılarına girmez. */
export const dofBitti = (d) => d.durum === 'kapandi' || d.durum === 'iptal';
const GECISLER = [
  // [nereden, nereye, kimler]
  ['acik', 'yapiliyor', ['amir', 'uzman']],
  ['acik', 'dogrulama', ['amir', 'uzman']],
  ['yapiliyor', 'dogrulama', ['amir', 'uzman']],
  ['dogrulama', 'kapandi', ['uzman']],
  ['dogrulama', 'yapiliyor', ['uzman']],
  ['kapandi', 'yapiliyor', ['uzman', 'sistem']],
  ['iptal', 'yapiliyor', ['uzman']],   // yanlış iptal geri alınır; iptal ayrı uçtan, gerekçeyle yapılır (servis.dofIptal)
];

/**
 * @param {{durum:string}} dof
 * @param {string} hedef
 * @param {string} rol  'amir' | 'uzman' | 'sistem' ...
 * @param {{sonraFotoSayisi?:number, not?:string}} ek
 */
export function dofGecisi(dof, hedef, rol, ek = {}) {
  if (!DOF_DURUMLARI[hedef]) throw new KuralHatasi('Bilinmeyen DÖF durumu.');
  const g = GECISLER.find(([a, b]) => a === dof.durum && b === hedef);
  if (!g) throw new KuralHatasi(`DÖF "${DOF_DURUMLARI[dof.durum]}" durumundan "${DOF_DURUMLARI[hedef]}" durumuna geçemez.`, { kod: 'gecersiz_gecis' });
  if (!g[2].includes(rol)) throw new KuralHatasi('Bu geçiş için yetkiniz yok.', { durum: 403, kod: 'yetki' });
  if (hedef === 'dogrulama' && !(ek.sonraFotoSayisi > 0)) {
    throw new KuralHatasi('Doğrulamaya göndermeden önce yapılan işin "sonra" fotoğrafını ekleyin.', { kod: 'foto_yok' });
  }
  if (dof.durum === 'dogrulama' && hedef === 'yapiliyor' && String(ek.not || '').trim().length < 5) {
    throw new KuralHatasi('Geri çevirirken nedenini yazın (amir neyi düzelteceğini bilmeli).');
  }
  return hedef;
}

/**
 * Bir varlığın periyodik kontrol durumu.
 * Gün bazında çalışır: bugünün tarihiyle girilen kayıt saat kaç olursa olsun sayılır. Aynı güne iki kayıt varsa sonra girilen geçerli.
 * @param {{tarih:number, sonuc:string, sira?:number}[]} kayitlar  bu varlığın kontrolleri (sıra önemsiz); sira: giriş sırası
 * @param {{periyotAy:number}} tur
 */
export function kontrolDurumu(kayitlar, tur, simdi, ayar = AYARLAR) {
  const sirali = [...kayitlar].filter((k) => gunFarki(k.tarih, simdi) <= 0)
    .sort((a, b) => gunFarki(b.tarih, a.tarih) || (b.sira ?? 0) - (a.sira ?? 0) || b.tarih - a.tarih);
  const son = sirali[0];
  if (!son) return { durum: 'yok', son: null, sonraki: null, kalanGun: null };
  const sonraki = ayEkle(son.tarih, tur.periyotAy);   // son geçerli gün: yıldönümü günü (kalan 0)
  const kalanGun = gunFarki(sonraki, simdi);
  let durum = 'zamaninda';
  if (son.sonuc === 'uygunsuz') durum = 'uygunsuz';
  else if (kalanGun < 0) durum = 'gecti';
  else if (kalanGun <= ayar.kontrolUyariGun) durum = 'yaklasiyor';
  return { durum, son, sonraki: Math.round(sonraki), kalanGun };
}

export const KONTROL_DURUMLARI = {
  yok: 'Kayıt yok', zamaninda: 'Zamanında', yaklasiyor: 'Yaklaşıyor', gecti: 'Süresi geçti', uygunsuz: 'Uygunsuz',
};

/**
 * Bir risk için kanıttan doğan öneriler. Puanı değiştirmez: uzmanın kuyruğuna "gözden geçir" düşürür.
 * Bir öneri, kanıtı son gözden geçirmeden YENİYSE etkindir (uzman baktıktan sonra aynı kanıt yeniden öneri üretmez).
 *
 * @param {object} risk         { o, f, s, kontrol: [tur kodları] }
 * @param {object} veri
 * Kanıtın yeni olup olmadığına olayın tarihi değil, uzmanın önüne geldiği an karar verir: rapor ve bildirim çoğu zaman sonradan girilir.
 * @param {{tarih:number, tur:string, baglanma?:number}[]} veri.bildirimler   bu riske bağlı bildirimler; baglanma: riske bağlandığı an
 * @param {{varlik:string, tur:string, durum:object}[]} veri.kontroller  bu riskin kontrol türlerindeki varlıkların durumu
 * @param {{id:string, durum:string, yenidenAcilma:number, yenidenAcilmaTarihi:number|null}[]} veri.doflar
 * @param {number} veri.sonGozden  son gözden geçirme ya da puan değişikliği zamanı (yoksa 0)
 */
export function oneriler(risk, { bildirimler, kontroller, doflar, sonGozden = 0 }, simdi, ayar = AYARLAR) {
  const liste = [];
  const kanitAni = (b) => Math.max(b.tarih, b.baglanma ?? 0);
  // Mevzuat: RD Yönetmeliği (RG 29.12.2012/28512) md. 12(2)(ç): "İş kazası, meslek hastalığı veya ramak kala olay meydana
  // gelmesi" hâlinde risk değerlendirmesi tamamen veya kısmen yenilenir. Eşik bir olaydır: uzmanın son gözden geçirmesinden
  // sonra riske bağlanan her ramak kala bu öneriyi doğrudan üretir (yöntem uygunluğu denetimi B4, 17 Aralık 2026).
  const bakilmamis = [...new Map(bildirimler.filter((b) => b.tur === 'ramak_kala' && b.tarih <= simdi && kanitAni(b) > sonGozden)
    .map((b) => [b.id ?? b.tarih, b])).values()];
  if (bakilmamis.length) {
    liste.push({
      tur: 'mevzuat', kanitTarih: Math.max(...bakilmamis.map(kanitAni)),
      mesaj: `${bakilmamis.length === 1 ? 'Bu riske bir ramak kala bağlandı' : `Bu riske son gözden geçirmeden sonra ${bakilmamis.length} ramak kala bağlandı`}. `
        + 'Risk Değerlendirmesi Yönetmeliği md. 12(2)(ç) gereği ramak kala olay risk değerlendirmesinin tamamen ya da kısmen yenilenmesini gerektirir: puanı ve önlemleri gözden geçirin.',
      kanitlar: bakilmamis.map((b) => b.id),
    });
  }
  // Eğilim (Kalkan'ın kuralı, mevzuat değil): son ramakKalaGun günde ramakKalaEsik ramak kala → olasılığı bir basamak yükseltmeyi düşün.
  const pencere = simdi - ayar.ramakKalaGun * GUN;
  const ramak = [...new Map(bildirimler.filter((b) => b.tur === 'ramak_kala' && b.tarih >= pencere && b.tarih <= simdi).map((b) => [b.id ?? b.tarih, b])).values()];
  if (ramak.length >= ayar.ramakKalaEsik) {
    const kanitTarih = Math.max(...ramak.map(kanitAni));
    const yeniO = basamakYukari(OLASILIK, risk.o);
    liste.push({
      tur: 'olasilik', kanitTarih,
      mesaj: `Eğilim: son ${ayar.ramakKalaGun} günde ${ramak.length} ramak kala bildirimi geldi (Kalkan'ın eşiği ${ayar.ramakKalaEsik}; mevzuat değil).`
        + (yeniO !== risk.o ? ` Olasılığı ${risk.o} → ${yeniO} yükseltmeyi değerlendirin.` : ' Olasılık zaten en üst basamakta; önlemleri gözden geçirin.'),
      kanitlar: ramak.map((b) => b.id),
    });
  }
  for (const k of kontroller) {
    if (k.durum.durum === 'gecti' || k.durum.durum === 'uygunsuz' || k.durum.durum === 'yok') {
      const kanitTarih = k.durum.durum === 'uygunsuz' ? k.durum.son.kayit ?? k.durum.son.tarih : k.durum.durum === 'gecti' ? gunBasi(k.durum.sonraki) + GUN : 0;   // süre son günün bitiminde geçer
      liste.push({
        tur: 'kontrol', kanitTarih, varlik: k.varlik,
        mesaj: k.durum.durum === 'uygunsuz'
          ? `${k.ad}: son kontrol uygunsuz çıktı. Bu riskin önlemi doğrulanamıyor.`
          : k.durum.durum === 'gecti'
            ? `${k.ad}: periyodik kontrolün süresi ${-k.durum.kalanGun} gün önce doldu. Önlem doğrulanamıyor.`
            : `${k.ad}: hiç kontrol kaydı yok.`,
        kanitlar: [],
      });
    }
  }
  for (const d of doflar) {
    if (d.yenidenAcilma > 0 && d.yenidenAcilmaTarihi) {
      liste.push({
        tur: 'dof_geri', kanitTarih: d.yenidenAcilmaTarihi, dof: d.id,
        mesaj: `${d.id} kapandıktan sonra konusu yeniden bildirildi ve DÖF yeniden açıldı. ${d.dusus === false ? 'Önlem tutmadı: puan hâlâ doğru mu?' : 'Puan düşüşü geri alınmalı mı?'}`
          + (['idari', 'kkd'].includes(d.onlemTuru) ? ` Önlem ${d.onlemTuru === 'idari' ? 'idari (talimat, temizlik, işaret)' : 'KKD'} idi ve tutmadı: hiyerarşide bir üst basamak (mühendislik önlemi, ikame) düşünülmeli.` : ''),
        kanitlar: [],
      });
    }
  }
  return liste.filter((o) => o.kanitTarih > sonGozden);
}

/**
 * "Tolerans gösterilemez" (R > 400) riske uzak terminli DÖF açılıyorsa uyarı metni; değilse null. Engellemez: uzman gerekçe
 * yazarak devam eder (servis.dofAc). Kaynak: Kinney ve Wiruth (1976), NWC TP 5865, risk puanı tablosu: R > 400 "very high risk;
 * consider discontinuing operation". Kaynak bir gün sayısı vermez; sınır Kalkan'ın varsayılanıdır (AYARLAR.toleransYokTerminGun).
 * @param {{ R:number, termin:number, simdi:number }} o  termin: Türkiye günü başı (ms)
 */
export function terminUyarisi({ R, termin, simdi }, ayar = AYARLAR) {
  if (sinif(R).kod !== 'tolerans_yok') return null;
  const gun = gunFarki(termin, simdi);
  if (gun <= ayar.toleransYokTerminGun) return null;
  return `Bu risk "Tolerans gösterilemez" bandında (R = ${puan(R, 1, 1)} > 400). Kinney ve Wiruth (1976) bu bant için faaliyetin durdurulmasının düşünülmesini önerir ("consider discontinuing operation"); `
    + `${gun} gün sonraki termin bu süre boyunca riski açık bırakır. Durdurma, geçici önlem ya da neden daha erken yapılamadığını gerekçeye yazın `
    + `(${ayar.toleransYokTerminGun} günlük sınır Kalkan'ın varsayılanıdır, mevzuat değil; Ayarlar'dan değişir).`;
}

/**
 * "Esaslı" (200 ≤ R ≤ 400) riske uzak terminli DÖF açılıyorsa uyarı metni; değilse null. ENGELLEMEZ, gerekçe istemez
 * (karar: kullanıcı, 17 Aralık 2026, "gerçek hayattaki gibi"). Kaynaklar farklı söyler: Ankara ders notu (slayt 11) esaslı
 * için "kısa dönemde (birkaç ay içinde)"; Birgören, B. (2017), "Fine Kinney Risk Analizi Yönteminde Risk Faktörlerinin
 * Hesaplama Zorlukları ve Çözüm Önerileri", Uluslararası Mühendislik Araştırma ve Geliştirme Dergisi 9(1), Tablo 4, s. 21:
 * "200 ≤ R ≤ 400 Esaslı Risk: Hemen önlem alınmalıdır"; K&W 1976 "immediate correction";
 * mevzuat gün vermez. Sınır Kalkan'ın varsayılanıdır (AYARLAR.esasliTerminGun).
 */
export function esasliTerminUyarisi({ R, termin, simdi }, ayar = AYARLAR) {
  if (sinif(R).kod !== 'esasli') return null;
  const gun = gunFarki(termin, simdi);
  if (gun <= ayar.esasliTerminGun) return null;
  return `Bu risk "Esaslı" bandında (R = ${puan(R, 1, 1)}) ve termin ${gun} gün sonra. Kaynaklar farklı söylüyor: Ankara ders notu "kısa dönemde (birkaç ay içinde)", `
    + `Birgören (2017, Tablo 4) "hemen önlem alınmalıdır" der; mevzuat gün vermez. Kalkan ${ayar.esasliTerminGun} günden uzak termine uyarır `
    + `(Kalkan'ın varsayılanı, Ayarlar'dan değişir). Faaliyet açıldı; termin bilerek uzunsa sorun yok.`;
}

/**
 * Ayar ekranından gelen eşikleri denetler ve tam ayar nesnesini döner. Yalnız AYAR_TANIMLARI'ndaki anahtarlar; değer tam sayı
 * ve aralık içinde olmalı. Bilinmeyen anahtar reddedilir: mevzuat önerisini (RD Yön. md. 12(2)(ç)) kapatan bir ayar YOKTUR.
 * @returns {{ ayar: object, degisen: {kod:string, eski:number, yeni:number}[] }}
 */
export function ayarDogrula(girdi, mevcut = AYARLAR) {
  if (!girdi || typeof girdi !== 'object' || Array.isArray(girdi)) throw new KuralHatasi('Ayarlar bir nesne olmalı.');
  const ayar = { ...mevcut }, degisen = [];
  for (const [k, v] of Object.entries(girdi)) {
    const t = AYAR_TANIMLARI.find((x) => x.kod === k);
    if (!t) {
      if (/mevzuat|12\(2\)|ramakKalaMevzuat/i.test(k)) throw new KuralHatasi('Risk Değerlendirmesi Yönetmeliği md. 12(2)(ç) önerisi bir ayar değildir, kapatılamaz: riske bağlanan her ramak kala gözden geçirme ister.', { kod: 'mevzuat' });
      throw new KuralHatasi(`Bilinmeyen ayar: ${String(k).slice(0, 40)}.`);
    }
    const n = typeof v === 'string' && /^\s*-?\d+\s*$/.test(v) ? Number(v) : v;
    if (typeof n !== 'number' || !Number.isInteger(n)) throw new KuralHatasi(`${t.ad}: tam sayı olmalı.`);
    if (n < t.en || n > t.enCok) throw new KuralHatasi(`${t.ad}: ${t.en} ile ${t.enCok} ${t.birim} arasında olmalı.`);
    if (n !== mevcut[k]) degisen.push({ kod: k, eski: mevcut[k], yeni: n });
    ayar[k] = n;
  }
  if (ayar.esasliTerminGun < ayar.toleransYokTerminGun) throw new KuralHatasi('Esaslı bandın termin sınırı, tolerans gösterilemez bandınınkinden kısa olamaz.');
  return { ayar, degisen };
}

/**
 * Puan kaydındaki değerlendirme ekibi (RD Yön. md. 6(1)). İsteğe bağlı: boş liste geçerlidir. Tamamen boş satırlar atılır;
 * yarım satır (rol var ad yok ya da tersi) hata verir: "ekipte kim vardı" sorusunun yarım cevabı kayda geçmesin.
 * @returns {{rol:string, ad:string}[]}
 */
export function ekipDogrula(ekip) {
  if (ekip == null) return [];
  if (!Array.isArray(ekip)) throw new KuralHatasi('Değerlendirme ekibi bir liste olmalı.');
  const liste = ekip.map((u) => ({ rol: String(u?.rol ?? '').trim(), ad: String(u?.ad ?? '').trim() })).filter((u) => u.rol || u.ad);
  if (liste.length > 12) throw new KuralHatasi('Değerlendirme ekibine en çok 12 kişi yazılabilir.');
  for (const u of liste) {
    if (!EKIP_ROLLERI.some((r) => r.kod === u.rol)) throw new KuralHatasi(`Ekip üyesinin rolü seçilmeli (${u.ad.slice(0, 40) || 'adsız satır'}).`);
    if (u.ad.length < 2) throw new KuralHatasi('Ekip üyesinin adı en az 2 karakter olmalı.');
    if (u.ad.length > 80) throw new KuralHatasi('Ekip üyesinin adı en çok 80 karakter olabilir.');
  }
  return liste;
}

const NACE_BICIM = /^\d{2}\.\d{2}\.\d{2}$/;
/** NACE kodunun listedeki karşılığı (yoksa null). Kod "52.10.90" biçimindedir. */
export const naceBul = (nace) => NACE_LISTESI.find((x) => x.nace === nace) ?? null;

/**
 * Kurum ayarı: NACE kodu, tehlike sınıfı ve RD tarihi. Listede olan NACE'de sınıf listeden gelir; uzman başka sınıf seçerse
 * ya da kod listede yoksa sınıfı elle seçer ve gerekçe yazar (denetim kaydına gider).
 * @param {{nace:string, sinif?:string, gerekce?:string, rdTarihi:string}} g  rdTarihi: YYYY-AA-GG
 */
export function kurumDogrula(g, simdi = Date.now()) {
  const nace = String(g?.nace ?? '').trim();
  if (!NACE_BICIM.test(nace)) throw new KuralHatasi('NACE kodu altı haneli olmalı (ör. 52.10.90).');
  const liste = naceBul(nace);
  const secilen = g.sinif ? String(g.sinif) : null;
  if (secilen && !TEHLIKE_SINIFLARI.some((t) => t.kod === secilen)) throw new KuralHatasi('Tehlike sınıfı az tehlikeli, tehlikeli ya da çok tehlikeli olmalı.');
  const sinifKod = secilen ?? liste?.sinif;
  if (!sinifKod) throw new KuralHatasi('Bu NACE kodu Kalkan\'ın doğrulanmış listesinde yok: tehlike sınıfını Tebliğ Ek-1\'den bakıp elle seçin ve gerekçeye kaynağı yazın.', { kod: 'nace_yok' });
  const elle = !liste || sinifKod !== liste.sinif;
  const gerekce = String(g.gerekce ?? '').trim();
  if (elle && gerekce.length < 10) throw new KuralHatasi(liste ? `Listeye göre ${nace} "${TEHLIKE_SINIFLARI.find((t) => t.kod === liste.sinif).ad}". Başka sınıf seçiyorsanız en az 10 karakterlik gerekçe yazın.` : 'Elle seçilen tehlike sınıfı için en az 10 karakterlik gerekçe yazın (ör. Tebliğ Ek-1 satırı).', { kod: 'gerekce' });
  if (gerekce.length > 400) throw new KuralHatasi('Gerekçe en çok 400 karakter olabilir.');
  const rd = String(g.rdTarihi ?? '');
  const rdAn = Date.parse(`${rd}T12:00:00+03:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rd) || !Number.isFinite(rdAn) || trGunu(rdAn) !== rd) throw new KuralHatasi('Risk değerlendirmesinin yapıldığı tarih geçerli bir tarih olmalı.');
  if (gunFarki(rdAn, simdi) > 0) throw new KuralHatasi('Risk değerlendirmesi tarihi gelecekte olamaz.');
  if (gunFarki(simdi, rdAn) > 12 * 366) throw new KuralHatasi('Risk değerlendirmesi tarihi 12 yıldan eski olamaz.');
  return { nace, naceAd: liste?.ad ?? null, sinif: sinifKod, kaynak: elle ? 'elle' : 'liste', gerekce: elle ? gerekce : null, rdTarihi: rd };
}

/**
 * RD geçerlilik tarihi (md. 12(1)): yapıldığı günden 2/4/6 takvim yılı sonra (ayEkle: 29 Şubat → 28 Şubat).
 * @returns {{ sinifAd:string, yil:number, gecerlilik:number, kalanGun:number, durum:'gecerli'|'yaklasiyor'|'gecti' }}
 */
export function rdGecerlilik({ rdTarihi, sinif: sinifKod }, simdi = Date.now()) {
  const t = TEHLIKE_SINIFLARI.find((x) => x.kod === sinifKod);
  if (!t || !rdTarihi) return null;
  const gecerlilik = ayEkle(Date.parse(`${rdTarihi}T12:00:00+03:00`), t.yil * 12);
  const kalanGun = gunFarki(gecerlilik, simdi);
  return { sinifAd: t.ad, yil: t.yil, gecerlilik, kalanGun, durum: kalanGun < 0 ? 'gecti' : kalanGun <= 180 ? 'yaklasiyor' : 'gecerli' };
}

/**
 * Kurumun yüklediği Fine-Kinney etiket tablosu. Basamak DEĞERLERİ Kalkan'ınkiyle aynı olmalı (sınıf sınırları ve kayıtlı
 * puanlar bunlara bağlı); yalnız etiketler, tablonun adı ve kaynağı kurumundur.
 */
export function olcekDogrula(g) {
  if (!g || typeof g !== 'object' || Array.isArray(g)) throw new KuralHatasi('Tablo bir nesne olmalı.');
  const ad = String(g.ad ?? '').trim(), kaynak = String(g.kaynak ?? '').trim();
  if (ad.length < 3 || ad.length > 80) throw new KuralHatasi('Tablonun adı 3 ile 80 karakter arasında olmalı.');
  if (kaynak.length < 3 || kaynak.length > 200) throw new KuralHatasi('Tablonun kaynağı 3 ile 200 karakter arasında olmalı (ör. iş yerinin RD prosedürü, sürüm ve tarih).');
  const sonuc = { kod: 'kurum', ad, kaynak };
  const OLCU = { olasilik: OLASILIK, frekans: FREKANS, siddet: SIDDET };
  for (const [k, baslik] of OLCEKLER) {
    const satirlar = g[k];
    if (!Array.isArray(satirlar) || satirlar.length !== OLCU[k].length) throw new KuralHatasi(`${baslik}: ${OLCU[k].length} basamağın hepsine etiket yazılmalı.`);
    sonuc[k] = OLCU[k].map(([deger], i) => {
      const s = satirlar[i];
      const [d, etiket] = Array.isArray(s) ? s : [s?.deger, s?.etiket];
      if (Number(d) !== deger) throw new KuralHatasi(`${baslik}: basamak değerleri ${OLCU[k].map(([x]) => x).join(', ')} olmalı (sınıf sınırları bunlara göre).`);
      const e = String(etiket ?? '').trim();
      if (e.length < 2 || e.length > 80) throw new KuralHatasi(`${baslik} ${deger}: etiket 2 ile 80 karakter arasında olmalı.`);
      return [deger, e];
    });
  }
  return sonuc;
}

const yalin = (x) => String(x).toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/**
 * İki etiket tablosu arasında anlamı değişen basamaklar. Karma (0.3.3) → Türkiye tablosu geçişinde yalnız anlamı değişen
 * basamaklar sayılır (KARMA_ANLAM_DEGISEN); diğer geçişlerde metni değişen her basamak (Kalkan anlamı yargılayamaz).
 * @returns {{olcek:string, deger:number, eski:string, yeni:string}[]}
 */
export function olcekFarklari(eski, yeni) {
  const fark = [];
  for (const [k] of OLCEKLER) {
    for (const [deger, yeniEtiket] of yeni[k]) {
      const eskiEtiket = eski[k]?.find(([d]) => d === deger)?.[1];
      if (eskiEtiket == null) continue;
      const degisti = eski.kod === 'karma' && yeni.kod === 'tr' ? KARMA_ANLAM_DEGISEN[k].includes(deger) : yalin(eskiEtiket) !== yalin(yeniEtiket);
      if (degisti) fark.push({ olcek: k, deger, eski: eskiEtiket, yeni: yeniEtiket });
    }
  }
  return fark;
}

/** 30. gün kalıcılık fotoğrafının eklenebileceği ilk gün (beklenen günden en çok birkaç gün önce). */
export const kalicilikIlkGun = (yenidenKontrol) => gunBasi(yenidenKontrol) - AYARLAR.kalicilikErkenGun * GUN;

/** Takip kodu: karışabilen harfler (0/O, 1/I/L) yok, 8 karakter. */
export const TAKIP_ALFABESI = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const takipKoduGecerli = (k) => typeof k === 'string' && k.length === 8 && [...k].every((c) => TAKIP_ALFABESI.includes(c));

const TARIH = /^\d{4}-\d{2}-\d{2}$/;
const tarihGecerli = gunGecerli;
const sonrakiGun = (t) => gunEkle(t, 1);

/** Gün iş günü mü: pazar her zaman, cumartesi ayara göre, tatil listesindeki günler değil. */
function isGunuMu(t, tatil, cumartesi) {
  const g = new Date(t + 'T00:00:00Z').getUTCDay();
  if (g === 0 || (g === 6 && !cumartesi)) return false;
  return !tatil.has(t);
}

/**
 * İş kazası bildiriminin son günü (YYYY-AA-GG). Sayım kaza gününden SONRAKİ ilk iş gününde başlar;
 * hafta sonu ve verilen tatiller atlanır. Örnek: perşembe günkü kaza → pazartesi, (pazartesi tatilse) salı.
 * @param {string} kazaTarihi YYYY-AA-GG
 * @param {{ tatiller?: string[], cumartesiIsGunu?: boolean, isGunu?: number }} [secenek]
 */
export function kazaBildirimSonGunu(kazaTarihi, { tatiller = [], cumartesiIsGunu = KAZA_BILDIRIM.cumartesiIsGunu, isGunu = KAZA_BILDIRIM.isGunu } = {}) {
  if (!tarihGecerli(kazaTarihi)) throw new KuralHatasi('Kaza tarihi YYYY-AA-GG biçiminde olmalı.');
  const tatil = new Set(tatiller.filter(tarihGecerli));
  let t = kazaTarihi;
  for (let kalan = isGunu; kalan > 0; ) {
    t = sonrakiGun(t);
    if (isGunuMu(t, tatil, cumartesiIsGunu)) kalan--;
  }
  return t;
}

/**
 * Bildirim durumu: son gün, bugünden son güne kalan iş günü (bugün dahil değil), gecikme.
 * Bildirildiyse tarihine göre süresinde mi diye bakar.
 * @returns {{ sonGun:string, kalanIsGunu:number, durum:'suresinde'|'son_gun'|'gecikti'|'bildirildi'|'gec_bildirildi' }}
 */
export function kazaBildirimDurumu({ kazaTarihi, bildirimTarihi = null, bugun }, secenek = {}) {
  const sonGun = kazaBildirimSonGunu(kazaTarihi, secenek);
  if (bildirimTarihi) {
    if (!tarihGecerli(bildirimTarihi)) throw new KuralHatasi('Bildirim tarihi YYYY-AA-GG biçiminde olmalı.');
    return { sonGun, kalanIsGunu: 0, durum: bildirimTarihi <= sonGun ? 'bildirildi' : 'gec_bildirildi' };
  }
  if (!tarihGecerli(bugun)) throw new KuralHatasi('Bugünün tarihi YYYY-AA-GG biçiminde olmalı.');
  if (bugun > sonGun) return { sonGun, kalanIsGunu: 0, durum: 'gecikti' };
  if (bugun === sonGun) return { sonGun, kalanIsGunu: 0, durum: 'son_gun' };
  const tatil = new Set((secenek.tatiller || []).filter(tarihGecerli));
  const cts = secenek.cumartesiIsGunu ?? KAZA_BILDIRIM.cumartesiIsGunu;
  let n = 0;
  for (let t = sonrakiGun(bugun); t <= sonGun; t = sonrakiGun(t)) if (isGunuMu(t, tatil, cts)) n++;
  return { sonGun, kalanIsGunu: n, durum: 'suresinde' };
}
