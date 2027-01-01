// Servis katmanı: web ve MCP kapılarının çağırdığı tek yer. Rol denetimi burada yapılır (arayüzdeki gizleme güvenlik sayılmaz).
// Kurallar src/cekirdek/kurallar.js'de; burası veriyi okur, kuralı çağırır, sonucu yazar ve denetim kaydı tutar.
import {
  AYARLAR, AYAR_TANIMLARI, BOLGELER, EKIP_ROLLERI, FREKANS, KATEGORILER, KISILER, KONTROL_TURLERI, NACE_KAYNAGI, NACE_LISTESI, OLASILIK, OLCEKLER, OLCEK_KARMA, OLCEK_TR,
  ONLEM_TURLERI, PLAN_ISARETLERI, ROLLER, SAHNELER, SIDDET, SINIFLAR, TEHLIKE_SINIFLARI, VARLIKLAR,
  kisiBul, kontrolTuruBul,
} from '../src/cekirdek/katalog.js';
import {
  DOF_DURUMLARI, GUN, KONTROL_DURUMLARI, KuralHatasi, TAKIP_ALFABESI, ayarDogrula, dofBitti, dofDayanagi, dofGecisi, ekipDogrula, esasliTerminUyarisi, gunBasi, hiyerarsiUyarilari,
  kalicilikIlkGun, kontrolDurumu, kurumDogrula, olcekDogrula, olcekFarklari, oneriler, onlemDogrula, onlemTuru, puan, puanDegisikligi, rdGecerlilik, sinif, takipKoduGecerli, terminUyarisi,
} from '../src/cekirdek/kurallar.js';
import { randomBytes, randomInt } from 'node:crypto';
import { listeDogrula, sablon, satirlariOku, yerlesim } from './ice-aktar.js';
import { gunOku as gunCoz, gunYaz, trGunu } from '../src/cekirdek/ortak-zaman.js';

export { KuralHatasi };

const metin = (v, ad, { min = 0, max = 600 } = {}) => {
  const s = String(v ?? '').trim();
  // Yapıştırılan görünmez karakterler (sıfır genişlikli boşluk) uzunluğa sayılmaz
  if (s.replace(/\p{DI}/gu, '').length < min) throw new KuralHatasi(min > 1 ? `${ad} en az ${min} karakter olmalı.` : `${ad} boş olamaz.`);
  if (s.length > max) throw new KuralHatasi(`${ad} en fazla ${max} karakter olabilir.`);
  return s;
};
const sayiMi = (v) => typeof v === 'number' && Number.isFinite(v);
/**
 * Fotoğraf numarası: adlı kayıtların fotoğrafı F-00001…, anonim ramak kalanınki FA-00001… (karar 19 Aralık 2026). Numara
 * fotoğraf kayda bağlanırken verilir; yükleme rastgele geçici anahtar (FG-…) döner ve sıralı numara harcamaz.
 */
export const yeniYuklemeAnahtari = () => `FG-${randomBytes(12).toString('hex')}`;
/** Bağlanabilecek yükleme: geçici anahtar ya da 0.6.3'ten önce yüklenip bekleyen F- numarası. */
const YUKLEME_ANAHTARI = /^(FG-[0-9a-f]{24}|F-\d{5,9})$/;
/** Bildirim numarası: adlı bildirim ve bulgu B-0001…, anonim ramak kala A-0001… (19 Aralık 2026'dan önceki anonimler B- kalır). */
export const BILDIRIM_NO = /^[AB]-\d{4,9}$/;
const GECIKME_MS = 5 * 60_000; // telefon saati ile varış arasında bundan kısa fark bağlantısızlık sayılmaz
const json = (s, varsayilan) => { try { return JSON.parse(s); } catch { return varsayilan; } };
/**
 * "YYYY-AA-GG" ya da "GG.AA.YYYY" → o günün Türkiye saatiyle verilen saatindeki an; takvimde olmayan gün (30 Şubat, 31 Nisan) NaN.
 * Date.parse taşan günü sessizce sonraki aya kaydırıyordu: 2026-02-30 kontrolü 02.03 diye yazılıyordu (ön test, 18 Aralık 2026).
 * GG.AA.YYYY (19 Aralık 2026): DÖF termin iletisi bu biçimi istiyordu ama yalnız ISO kabul ediliyordu. İletiler TARIH_BICIMI'ni anar.
 */
export const TARIH_BICIMI = 'YYYY-AA-GG (2026-12-27) ya da GG.AA.YYYY (27.12.2026)';
const gunOku = (v, saat) => {
  const g = gunCoz(v);
  return g ? Date.parse(`${g}T${saat}+03:00`) : NaN;
};

/**
 * @param {object} o
 * @param {ReturnType<import('./store.js').openStore>} o.store
 * @param {() => number} [o.simdi]
 * @param {(f: {id:string, dosya:string}) => void} [o.fotoTazele]  özeti olmayan eski fotoğrafın özetini yazar (dosyayı app.js okur)
 * @param {boolean} [o.demo]  demoda fotoğraf yerine hazır sahne kodu kabul edilir
 */
export function servisOlustur({ store: depo, simdi = Date.now, demo = true, fotoTazele = () => {} }) {
  // İstek önbelleği (sorgu bütçesi, 25 Aralık 2026): aynı eşzamanlı çağrıda (bir istekte) tekrar tekrar okunan meta (bölge ve
  // ekipman listesi, kullanım dışı ekipman) ve kurum kişi adı bir kez okunur; olay döngüsünün sonraki adımında unutulur, meta
  // yazılınca hemen silinir. Kurumda 300 satırlık gelen kutusu bölge adı için 600 meta sorgusu atıyordu (satır başına iki).
  const tik = new Map();
  let tikKurulu = false;
  const tikte = (anahtar, oku) => {
    if (tik.has(anahtar)) return tik.get(anahtar);
    const v = oku();
    tik.set(anahtar, v);
    if (!tikKurulu) { tikKurulu = true; queueMicrotask(() => { tik.clear(); tikKurulu = false; }); }
    return v;
  };
  const store = { ...depo, meta: (anahtar, deger) => { if (deger !== undefined) tik.clear(); return depo.meta(anahtar, deger); } };
  // Kişiler: demoda katalogdaki kurgusal kişiler; kurumda kullanıcı tablosu (kod = e-posta).
  const kisiAdi = (kod) => (kod === 'sistem' ? 'Sistem' : kod === 'mcp' ? 'MCP' : kod === 'anonim' ? 'Anonim bildiren' : demo ? kisiBul(kod)?.ad || kod || null
    : tikte(`ad:${kod ?? ''}`, () => store.get('SELECT ad FROM kullanici WHERE eposta = ?', kod ?? '')?.ad) || kod || null);
  const amirler = () => (demo ? KISILER.filter((k) => k.rol === 'amir').map((k) => ({ kod: k.kod, ad: k.ad }))
    : store.all("SELECT eposta AS kod, ad FROM kullanici WHERE rol = 'amir' ORDER BY ad"));
  const yetki = (oturum, y) => {
    if (!oturum || !ROLLER[oturum.rol]?.yetki.includes(y)) throw new KuralHatasi('Bu işlem için yetkiniz yok.', { durum: 403, kod: 'yetki' });
  };
  /** Yanıtı kaybolan kayıt yeniden gönderilince ikinci kez yazılmaz: aynı istemciId ile yazılmış kaydın numarası (yoksa null). */
  const istemciKimligi = (g) => {
    if (g.istemciId == null) return null;
    if (!/^[A-Za-z0-9-]{8,64}$/.test(String(g.istemciId))) throw new KuralHatasi('İstemci kimliği geçersiz.');
    return String(g.istemciId);
  };
  /** Ekrandaki puan (g.gorulen) kayıttakinden farklıysa durur: bayat ekrandan "düşürülen" puan aslında yükseliyordu. Göndermeyen eski istemci geçer. */
  const puanGuncelMi = (r, gorulen) => {
    if (!gorulen || typeof gorulen !== 'object' || ['o', 'f', 's'].every((a) => Number(gorulen[a]) === r[a])) return;
    const R = puan(r.o, r.f, r.s), yaz = (x) => String(x).replace('.', ',');
    throw new KuralHatasi(`Bu riskin puanı sen ekranı açtıktan sonra değişti. Şimdiki puan: O ${yaz(r.o)} × F ${yaz(r.f)} × Ş ${yaz(r.s)} = ${yaz(R)}. Kaydedilmedi; yazdıkların duruyor. Buna göre yeniden bak ve tekrar kaydet.`,
      { durum: 409, kod: 'puan_degisti', ayrinti: { o: r.o, f: r.f, s: r.s, R } });
  };
  /** Oturumdaki kişi bu kodla anılan kişi mi? Kurumda kişi kodu (personel kodu) ya da e-posta olabilir. */
  const benMi = (oturum, kod) => !!kod && (kod === oturum?.kisi || (!!oturum?.eposta && kod === oturum.eposta));
  /**
   * DÖF görünürlüğü (karar 18 Aralık 2026): operasyon yöneticisi yalnız kendine atanan DÖF'ü görür ve yürütür (liste, ayrıntı, CSV,
   * pano, risk kartı); İSG uzmanı ve müdür hepsini. Başka amirin işi ve gecikmesi kişiyi değerlendiren bilgidir.
   */
  const dofGorur = (oturum, d) => oturum?.rol !== 'amir' || benMi(oturum, d.sorumlu);
  const dofSahibi = (oturum, d) => {
    if (!dofGorur(oturum, d)) throw new KuralHatasi('Bu DÖF sana atanmamış. Sorumlusunu İSG uzmanı değiştirebilir.', { durum: 403, kod: 'yetki' });
  };

  // --- Bölge ve ekipman listesi ---------------------------------------------------------
  // Demoda katalogdaki kurgusal depo (Yıldız Ev & Yaşam). Kurumda meta "kurum_bolgeler" / "kurum_varliklar": kurumun
  // içe aktardığı liste (karar 18 Aralık 2026: kurum kurulumu demo deposunun ekipmanıyla açılmaz). Kayıt varken liste
  // yoksa (0.4.1 ve öncesinden yükseltme) o kayıtların dayandığı katalog bir kez kuruma yazılır: eski kodlar boşa düşmez.
  let katalogOnbellek = null;
  const kat = () => {
    if (demo) return { bolgeler: BOLGELER, varliklar: VARLIKLAR, isaretler: PLAN_ISARETLERI };
    const [hamB, hamV] = tikte('kat', () => [store.meta('kurum_bolgeler'), store.meta('kurum_varliklar')]);
    if (katalogOnbellek && katalogOnbellek.hamB === hamB && katalogOnbellek.hamV === hamV) return katalogOnbellek.k;
    const bolgeler = yerlesim(json(hamB, []) || []);
    const varliklar = (json(hamV, []) || []).filter((v) => v && typeof v.kod === 'string');
    katalogOnbellek = { hamB, hamV, k: { bolgeler, varliklar, isaretler: [] } };
    return katalogOnbellek.k;
  };
  /** Kullanım dışı (hurda, satılmış) ekipman: kod → {tarih, gerekce, kim}. Listede ve geçmişte kalır; periyot, pano ve puan kilidine girmez (KAL-02). */
  const kullanimDisi = () => json(tikte('kullanim_disi', () => store.meta('kullanim_disi')), {}) || {};
  const etkinVarliklar = () => { const d = kullanimDisi(); return kat().varliklar.filter((v) => !d[v.kod]); };
  const bolgeAl = (kod) => kat().bolgeler.find((b) => b.kod === kod);
  const varlikAl = (kod) => kat().varliklar.find((v) => v.kod === kod);
  if (!demo && store.meta('kurum_bolgeler') == null) {
    const veriVar = store.get('SELECT (SELECT count(*) FROM risk) + (SELECT count(*) FROM bildirim) + (SELECT count(*) FROM kontrol) AS n').n > 0;
    if (veriVar) {
      store.islem(() => {
        store.meta('kurum_bolgeler', JSON.stringify(BOLGELER));
        store.meta('kurum_varliklar', JSON.stringify(VARLIKLAR));
        store.denetim('sistem', 'katalog_gecisi', null, { bolge: BOLGELER.length, varlik: VARLIKLAR.length, neden: 'Önceki sürümün kayıtları bu listeye dayanıyor.' }, simdi());
      });
    }
  }

  // --- Ayarlar, Fine-Kinney tablosu, kurum (meta tablosunda; çalışma alanına özgü) ----------
  // Eşikler: meta "ayarlar" yalnız değişen anahtarları tutar; okunurken AYARLAR'ın üstüne konur ve yeniden doğrulanır (elle
  // bozulmuş değer varsayılana döner). Servis örneği alan başına tektir (app.js), önbellek yazınca sıfırlanır.
  let ayarOnbellek = null;
  const ayar = () => {
    if (ayarOnbellek) return ayarOnbellek;
    const kayitli = json(store.meta('ayarlar'), {});
    try { ayarOnbellek = ayarDogrula(kayitli && typeof kayitli === 'object' ? kayitli : {}).ayar; } catch { ayarOnbellek = { ...AYARLAR }; }
    return ayarOnbellek;
  };
  /** Etkin Fine-Kinney etiket tablosu: Türkiye tablosu (varsayılan) ya da kurumun yüklediği. */
  const olcek = () => {
    if (store.meta('olcek_tablosu') !== 'kurum') return OLCEK_TR;
    try { return olcekDogrula(json(store.meta('olcek_kurum'), null)); } catch { return OLCEK_TR; }
  };
  /**
   * Etiket geçişi: anlamı değişen basamaktaki riskler değişiklik anında dondurulup "olcek_bekleyen"e yazılır; uzman listeyi
   * görünce silinir. Puanlar ve sınıflar DEĞİŞMEZ (yalnız etiket); sessiz yeniden sınıflama yok.
   */
  function olcekGecisiYaz(eski, yeni, an, kim) {
    const degisen = olcekFarklari(eski, yeni);
    const SUTUN = { olasilik: 'o', frekans: 'f', siddet: 's' };
    const riskler = store.all('SELECT id, o, f, s FROM risk WHERE gecersiz IS NULL ORDER BY id').filter((r) => degisen.some((d) => r[SUTUN[d.olcek]] === d.deger)).map((r) => r.id);
    const onceki = json(store.meta('olcek_bekleyen'), null);
    if (riskler.length) {
      store.meta('olcek_bekleyen', JSON.stringify({
        eskiAd: onceki?.eskiAd ?? eski.ad, yeniAd: yeni.ad, tarih: an,
        degisen: [...(onceki?.degisen ?? []).filter((x) => !degisen.some((d) => d.olcek === x.olcek && d.deger === x.deger)), ...degisen],
        riskler: [...new Set([...(onceki?.riskler ?? []), ...riskler])].sort(),
      }));
    }
    store.denetim(kim, 'olcek_gecisi', null, { eski: eski.ad, yeni: yeni.ad, degisen: degisen.map((d) => `${d.olcek} ${d.deger}`), riskler }, an);
  }
  // Etiket tablosu henüz yazılmamış alan: 0.3.3 ve öncesinin karma etiketleriyle puanlanmıştır (kurum dosyası ya da eski demo).
  // Bir kez Türkiye tablosuna geçirilir; risk varsa anlamı değişen basamaktaki riskler uzmana listelenir.
  if (store.meta('olcek_tablosu') == null) {
    store.islem(() => {
      store.meta('olcek_tablosu', 'tr');
      if (store.get('SELECT count(*) n FROM risk').n) olcekGecisiYaz(OLCEK_KARMA, OLCEK_TR, simdi(), 'sistem');
    });
  }
  const kurumBilgisi = (an = simdi()) => {
    const k = json(store.meta('kurum'), null);
    if (!k) return null;
    return { ...k, sinifAd: TEHLIKE_SINIFLARI.find((t) => t.kod === k.sinif)?.ad ?? null, gecerlilik: rdGecerlilik(k, an) };
  };
  /** Puan kaydındaki ekip: [{rol, ad}] → "İşveren / işveren vekili: Nihat Bozkurt; …" (dışa aktarım ve geçmiş). */
  const ekipOzet = (ekip) => ekip.map((u) => ({ ...u, rolAd: EKIP_ROLLERI.find((r) => r.kod === u.rol)?.ad ?? u.rol }));
  const ekipMetni = (ekip) => ekipOzet(ekip).map((u) => `${u.rolAd}: ${u.ad}`).join('; ');

  // --- Okuma yardımcıları -----------------------------------------------------------
  const riskSatiri = (id) => {
    const r = store.get('SELECT * FROM risk WHERE id = ?', id);
    if (!r) throw new KuralHatasi('Risk bulunamadı.', { durum: 404 });
    return r;
  };
  /** Üzerinde işlem yapılacak risk: artık geçerli olmayan riske puan, DÖF ya da bildirim eklenmez (KAL-07). */
  const etkinRisk = (id) => {
    const r = riskSatiri(id);
    if (r.gecersiz) throw new KuralHatasi(`${r.id} artık geçerli değil diye işaretli. İşlem için İSG uzmanı önce risk kartından yeniden geçerli yapmalı.`, { durum: 409, kod: 'gecersiz' });
    return r;
  };
  const RISK_ALANLARI = { bolge: 'Bölge', tehlike: 'Tehlike', risk: 'Risk' };
  /** Riskin düzeltme geçmişi (yeniden eskiye): kim, ne zaman, neden, eski ve yeni metin. */
  // id null: bütün risklerinki, risk → liste (artık geçerli olmayanlar listesi risk başına okumasın)
  const riskDuzeltmeleri = (id) => (id == null
    ? grupla(store.all("SELECT *, nesne AS _k FROM duzeltme WHERE tur = 'risk' ORDER BY id DESC")).entries().reduce((m, [k, l]) => m.set(k, l.map(duzeltmeNesne)), new Map())
    : store.all("SELECT * FROM duzeltme WHERE tur = 'risk' AND nesne = ? ORDER BY id DESC", id).map((x) => duzeltmeNesne(x)));
  const duzeltmeNesne = (x) => ({ tarih: x.tarih, kim: kisiAdi(x.kim), gerekce: x.gerekce, islem: json(x.eski, {}).islem, eski: json(x.eski, {}).degerler ?? null, yeni: json(x.yeni, null) });
  /** Riskin kontrolüne dayandığı varlıklar: aynı bölgedeki o türden varlıklar; bölgede yoksa o türün hepsi. */
  // liste ve dis: liste ekranı bunları bir kez okuyup verir (kurumda ikisi de meta sorgusu; risk başına okunuyordu).
  const riskVarliklari = (r, liste = kat().varliklar, dis = kullanimDisi()) => json(r.kontrol, []).flatMap((tur) => {
    const ayni = liste.filter((v) => v.tur === tur && v.bolge === r.bolge);
    return (ayni.length ? ayni : liste.filter((v) => v.tur === tur)).filter((v) => !dis[v.kod]);
  });
  /** Depodaki satır → DÖF: iptal ayrı sütundadır, burada duruma çevrilir. DÖF okuyan her yer bundan geçer. */
  const dofOku = (d) => (d && d.iptal ? { ...d, durum: 'iptal' } : d);
  const dofAl = (id) => dofOku(store.get('SELECT * FROM dof WHERE id = ?', id));
  const KONTROL_SUTUN = 'varlik, id, rowid AS sira, tarih, kayit, sonuc, not_metni, yapan, rapor_no';
  const varlikDurumu = (v, an = simdi(), kayitlar = store.all(`SELECT ${KONTROL_SUTUN} FROM kontrol WHERE varlik = ? AND iptal IS NULL`, v.kod), A = ayar()) =>
    ({ varlik: v.kod, ad: v.ad, tur: v.tur, bolge: v.bolge, durum: kontrolDurumu(kayitlar.map(({ varlik: _, ...k }) => k), kontrolTuruBul(v.tur), an, A), kayitSayisi: kayitlar.length });
  /** Bütün ekipmanın durumu: kontrol kayıtları ekipman başına değil bir kez okunur (KAL-01, 24 Aralık 2026). */
  const varlikDurumlari = (liste, an) => {
    const A = ayar(), grup = Map.groupBy(store.all(`SELECT ${KONTROL_SUTUN} FROM kontrol WHERE iptal IS NULL`), (k) => k.varlik);
    return liste.map((v) => varlikDurumu(v, an, grup.get(v.kod) ?? [], A));
  };
  /** Kontrol kayıtları ekipmana göre gruplu (her grup tarih sırasında, ekipman başına sorgudaki gibi); kodlar verilirse yalnız onlar. */
  const kontrolGrubu = (kodlar) => Map.groupBy(kodlar
    ? store.all(`SELECT ${KONTROL_SUTUN} FROM kontrol INDEXED BY kontrol_varlik WHERE varlik IN (SELECT value FROM json_each(?)) AND iptal IS NULL ORDER BY varlik, tarih`, JSON.stringify(kodlar))
    : store.all(`SELECT ${KONTROL_SUTUN} FROM kontrol INDEXED BY kontrol_varlik WHERE iptal IS NULL ORDER BY varlik, tarih`), (k) => k.varlik);
  /** Aynı kişi adı bir istekte bir kez okunur (kurumda kisiAdi bir sorgudur). */
  const onbellekli = (fn) => { const m = new Map(); return (k) => { if (!m.has(k)) m.set(k, fn(k)); return m.get(k); }; };
  /** Satırları anahtar sütununa göre gruplar; anahtar sütunu (sonda seçilir) nesneden çıkar, öteki alanların sırası kalır. */
  const grupla = (satirlar, anahtar = '_k') => {
    const m = new Map();
    for (const { [anahtar]: k, ...x } of satirlar) { const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); }
    return m;
  };
  /** Bu DÖF'e dayanan son puan düşüşünün zamanı (yoksa null). */
  const dofDususu = (risk, dof) => store.get("SELECT max(tarih) t FROM puan_gecmisi WHERE risk = ? AND dof = ? AND tur = 'degisiklik' AND yeni_o * yeni_f * yeni_s < eski_o * eski_f * eski_s", risk, dof).t;
  const sonGozden = (id) => store.get('SELECT max(tarih) t FROM puan_gecmisi WHERE risk = ?', id)?.t || 0;
  /**
   * Risk listesinin (risk kaydı, pano) risk başına okumaları tek seferde (sorgu bütçesi, 25 Aralık 2026). Risk başına 6-8 sorgu
   * atılıyordu: örnek alanda pano 165, beş kat veride 781 sorgu. Her sorgu, risk başına sorgunun kullandığı dizinle ve aynı sırada
   * okur (bildirim_risk, bildirim_risk_islem, kontrol_varlik); sonuç aynı kalır, sayı veriden bağımsızdır (tests/sorgu-butcesi.test.js).
   */
  // CROSS JOIN: risk dış döngüde kalır, bildirim dizinden risk başına aranır (tersine dizinin tamamı taranırdı).
  const riskToplu = (an, A = ayar()) => {
    const sayim = (sql, ...p) => new Map(store.all(sql, ...p).map((x) => [x.k, x.n]));
    return {
      A, liste: kat().varliklar, dis: kullanimDisi(), kontrol: kontrolGrubu(),
      sonGozden: sayim('SELECT risk AS k, max(tarih) AS n FROM puan_gecmisi GROUP BY risk'),
      dusus: sayim("SELECT risk || ' ' || dof AS k, max(tarih) AS n FROM puan_gecmisi WHERE dof IS NOT NULL AND tur = 'degisiklik' AND yeni_o * yeni_f * yeni_s < eski_o * eski_f * eski_s GROUP BY risk, dof"),
      pencere: grupla(store.all(`SELECT b.id, b.tarih, b.islem_tarihi AS baglanma, b.tur, b.risk AS _k FROM risk r CROSS JOIN bildirim b INDEXED BY bildirim_risk
        ON b.risk = r.id AND b.tarih >= ? AND b.tarih <= ? WHERE b.tur = 'ramak_kala' AND b.ayni_olay IS NULL`, an - A.ramakKalaGun * GUN, an)),
      bakilmamis: grupla(store.all(`SELECT b.id, b.tarih, b.islem_tarihi AS baglanma, b.tur, b.risk AS _k FROM risk r CROSS JOIN bildirim b INDEXED BY bildirim_risk_islem
        ON b.risk = r.id AND b.islem_tarihi > coalesce((SELECT max(p.tarih) FROM puan_gecmisi p WHERE p.risk = r.id), 0) WHERE b.tarih <= ? AND b.tur = 'ramak_kala' AND b.ayni_olay IS NULL`, an)),
      dof: grupla(store.all('SELECT id, durum, onlem_turu AS onlemTuru, yeniden_acilma AS yenidenAcilma, yeniden_acilma_tarihi AS yenidenAcilmaTarihi, risk AS _k FROM dof WHERE iptal IS NULL')),
      acikDof: sayim("SELECT risk AS k, count(*) AS n FROM dof WHERE durum != 'kapandi' GROUP BY risk"),
      b90: sayim('SELECT r.id AS k, (SELECT count(*) FROM bildirim b WHERE b.risk = r.id AND b.tarih >= ? AND b.ayni_olay IS NULL) AS n FROM risk r', an - 90 * GUN),
    };
  };
  const riskOnerileri = (r, an = simdi(), A = ayar(), T = null) => oneriler(
    { o: r.o, f: r.f, s: r.s },
    {
      // Öneri yalnız son ramakKalaGun günün ramak kalalarına bakar: hepsini okumak kurum veritabanında (1000 kişi, aylarca
      // bildirim) risk listesini saniyelere çıkarıyordu (yük testi, Aralık 2026). (risk, tarih) dizini kullanılır.
      // Ayrıca son gözden geçirmeden sonra bağlanan ramak kalalar (tarihleri ne olursa olsun): RD Yön. md. 12(2)(ç) her
      // birinde gözden geçirme ister (B4). (risk, islem_tarihi) dizini taramayı yalnız bakılmamış kayıtlarla sınırlar.
      bildirimler: T ? [...(T.pencere.get(r.id) ?? []), ...(T.bakilmamis.get(r.id) ?? [])] : [
        // "Aynı olay" olarak birleştirilen bildirim sayılmaz: olay bir kez sayılır (karar 18 Aralık 2026).
        ...store.all("SELECT id, tarih, islem_tarihi AS baglanma, tur FROM bildirim INDEXED BY bildirim_risk WHERE risk = ? AND tarih >= ? AND tarih <= ? AND tur = 'ramak_kala' AND ayni_olay IS NULL", r.id, an - A.ramakKalaGun * GUN, an),
        ...store.all("SELECT id, tarih, islem_tarihi AS baglanma, tur FROM bildirim INDEXED BY bildirim_risk_islem WHERE risk = ? AND islem_tarihi > ? AND tarih <= ? AND tur = 'ramak_kala' AND ayni_olay IS NULL", r.id, sonGozden(r.id), an),
      ],
      kontroller: T ? riskVarliklari(r, T.liste, T.dis).map((v) => varlikDurumu(v, an, T.kontrol.get(v.kod) ?? [], A)) : riskVarliklari(r).map((v) => varlikDurumu(v, an)),
      doflar: (T ? T.dof.get(r.id) ?? [] : store.all('SELECT id, durum, onlem_turu AS onlemTuru, yeniden_acilma AS yenidenAcilma, yeniden_acilma_tarihi AS yenidenAcilmaTarihi FROM dof WHERE risk = ? AND iptal IS NULL', r.id))
        .map((d) => ({ ...d, dusus: d.yenidenAcilma > 0 && (T ? T.dusus.get(`${r.id} ${d.id}`) ?? null : dofDususu(r.id, d.id)) != null })),
      sonGozden: T ? T.sonGozden.get(r.id) || 0 : sonGozden(r.id),
    }, an, A,
  );
  /** DÖF'ün puan düşüşüne dayanak olma durumu: kuralın istediği "bu DÖF'le yapılan son düşüş" ile birlikte. */
  const dayanak = (d, sonDayanak) => d && { ...d, sonDayanak: sonDayanak === undefined ? dofDususu(d.risk, d.id) : sonDayanak };
  const dayanakNedeni = (d, an, sonDayanak) => { try { dofDayanagi(dayanak(d, sonDayanak), an, ayar()); return null; } catch (e) { return e.message; } };
  /** T: riskToplu() (liste ekranı); verilmezse tek risk için ayrı sorgular. */
  const riskOzet = (r, an = simdi(), T = null) => {
    const R = puan(r.o, r.f, r.s);
    return {
      id: r.id, bolge: r.bolge, bolgeAd: bolgeAl(r.bolge)?.ad ?? r.bolge, tehlike: r.tehlike, risk: r.risk, onlem: r.onlem, gecersiz: r.gecersiz ?? null,
      o: r.o, f: r.f, s: r.s, R, sinif: sinif(R).kod, sinifAd: sinif(R).ad,
      oneriler: r.gecersiz ? [] : riskOnerileri(r, an, T?.A, T),
      acikDof: T ? T.acikDof.get(r.id) ?? 0 : store.get("SELECT count(*) n FROM dof WHERE risk = ? AND durum != 'kapandi'", r.id).n,
      bildirim90: T ? T.b90.get(r.id) ?? 0 : store.get("SELECT count(*) n FROM bildirim WHERE risk = ? AND tarih >= ? AND ayni_olay IS NULL", r.id, an - 90 * GUN).n,
    };
  };
  const fotoNesne = (f, ad = kisiAdi) => ({ id: f.id, asama: f.asama, sahne: f.sahne, url: f.sahne ? `sahne/${f.sahne}.svg` : `api/fotograf/${f.id}`, tarih: f.tarih, yukleyen: ad(f.yukleyen) });
  const fotolar = (tur, id) => store.all('SELECT id, asama, sahne, tarih, yukleyen FROM fotograf WHERE sahip_tur = ? AND sahip_id = ? AND (sahne IS NOT NULL OR dosya IS NOT NULL) ORDER BY tarih', tur, id)
    .map((f) => fotoNesne(f));
  /** Listedeki kayıtların fotoğrafları tek sorguda: sahip → fotoğraflar (sahip başına sorgudaki sıra: tarih, sonra ekleniş). */
  const fotoToplu = (tur, ids, ad = kisiAdi) => {
    if (!ids.length) return new Map();
    const m = grupla(store.all('SELECT rowid AS _s, id, asama, sahne, tarih, yukleyen, sahip_id AS _k FROM fotograf WHERE sahip_tur = ? AND sahip_id IN (SELECT value FROM json_each(?)) AND (sahne IS NOT NULL OR dosya IS NOT NULL)', tur, JSON.stringify(ids)));
    for (const [k, l] of m) m.set(k, l.sort((a, b) => a.tarih - b.tarih || a._s - b._s).map((f) => fotoNesne(f, ad)));
    return m;
  };
  /** Bildirim listesinin (gelen kutusu, düzeltmeler, risk kartı) fotoğrafları ve kişi adları bir kez okunur. */
  const bildirimToplu = (satirlar) => { const ad = onbellekli(kisiAdi); return { ad, foto: fotoToplu('bildirim', satirlar.map((b) => b.id), ad) }; };
  /** DÖF listesinin (DÖF ekranı, pano, risk kartı) DÖF başına okumaları tek seferde. */
  const dofToplu = (liste) => {
    const ad = onbellekli(kisiAdi), dog = liste.filter((d) => d.durum === 'dogrulama');
    return {
      ad, amirler: amirler(),
      gecersiz: new Map(store.all('SELECT id, gecersiz FROM risk').map((r) => [r.id, r.gecersiz])),
      sonOlay: grupla(store.all('SELECT eski, tarih, kim, not_metni, dof AS _k FROM dof_olay WHERE id IN (SELECT max(id) FROM dof_olay WHERE tur IS NULL GROUP BY dof)')),
      foto: fotoToplu('dof', dog.map((d) => d.id), ad),
      risk: dog.length ? new Map(store.all('SELECT * FROM risk').map((r) => [r.id, r])) : new Map(),
      kontrol: dog.length ? kontrolGrubu() : new Map(),
      liste: dog.length ? kat().varliklar : [], dis: dog.length ? kullanimDisi() : {},
    };
  };
  /** Geri çevrilmiş ve henüz yeniden gönderilmemiş işte uzmanın nedeni: amir neyi düzelteceğini kartta görür. */
  const geriCevirme = (d, K = null) => {
    if (d.durum !== 'yapiliyor') return null;
    const o = K ? K.sonOlay.get(d.id)?.[0] : store.get('SELECT eski, tarih, kim, not_metni FROM dof_olay WHERE dof = ? AND tur IS NULL ORDER BY id DESC LIMIT 1', d.id);
    return o?.eski === 'dogrulama' ? { neden: o.not_metni, tarih: o.tarih, kim: (K?.ad ?? kisiAdi)(o.kim) } : null;
  };
  /** K: dofToplu() (liste ekranı); verilmezse tek DÖF için ayrı sorgular. */
  const dofOzet = (d, an = simdi(), K = null) => ({
    id: d.id, risk: d.risk, aciklama: d.aciklama, onlemTuru: d.onlem_turu, onlemTuruAd: ONLEM_TURLERI.find((t) => t.kod === d.onlem_turu)?.ad ?? null,
    sorumlu: d.sorumlu, sorumluAd: (K?.ad ?? kisiAdi)(d.sorumlu), termin: d.termin,
    // Sorumlu artık operasyon yöneticisi değil (kurumda silinmiş ya da rolü değişmiş): iş sahipsiz kalmasın, uzman devretsin.
    sorumluGecersiz: !dofBitti(d) && !(K?.amirler ?? amirler()).some((k) => k.kod === d.sorumlu) || undefined,
    durum: d.durum, durumAd: DOF_DURUMLARI[d.durum], olusturma: d.olusturma, kapanis: d.kapanis,
    ilkTermin: d.ilk_termin ?? null, uzatma: d.uzatma ?? 0,
    gecikti: !dofBitti(d) && d.durum !== 'dogrulama' && d.termin < gunBasi(an),
    // Denetim 2026-12-02: uzman doğrulamayı listeden yapar; önce/sonra kanıtı listede de gelir
    // Riskin dayandığı uygunsuz kontrol onaydan önce görünür: onarım bitmiş olabilir ama yeniden kontrol girilmemiş demektir.
    ...(d.durum === 'dogrulama' ? { fotolar: K ? K.foto.get(d.id) ?? [] : fotolar('dof', d.id),
      uygunsuzKontroller: (K ? riskVarliklari(K.risk.get(d.risk) ?? riskSatiri(d.risk), K.liste, K.dis).map((v) => varlikDurumu(v, an, K.kontrol.get(v.kod) ?? [])) : riskVarliklari(riskSatiri(d.risk)).map((v) => varlikDurumu(v, an))).filter((k) => k.durum.durum === 'uygunsuz').map((k) => ({ ad: k.ad, tarih: k.durum.son.tarih, not: k.durum.son.not_metni })) } : {}),
    yenidenKontrol: d.yeniden_kontrol, kalicilik: d.kalicilik_tarih, kalicilikIlk: d.yeniden_kontrol == null ? null : kalicilikIlkGun(d.yeniden_kontrol),
    // Artık geçerli olmayan riskte 30. gün fotoğrafı beklenmez: makine yerinde yok
    kalicilikBekliyor: d.durum === 'kapandi' && !d.kalicilik_tarih && d.yeniden_kontrol != null && !(K ? K.gecersiz.get(d.risk) : store.get('SELECT gecersiz FROM risk WHERE id = ?', d.risk)?.gecersiz),
    yenidenAcilma: d.yeniden_acilma, sonNot: d.son_not, geriCevirme: geriCevirme(d, K),
  });
  /**
   * Anonim ramak kalanın saati (karar 19 Aralık 2026, B): vardiyada o saatte o bölgede kimin olduğunu bilen amir, saniyeli
   * saatten bildireni tahmin edebiliyordu. İSG uzmanı dışındaki herkese (amir, müdür, MCP) saat 15 dakikaya aşağı yuvarlanır;
   * uzman olayı incelerken tam saati görür. Adını yazdıranın bildirimi ve saha turu bulgusu adlı olduğu için yuvarlanmaz.
   */
  const ANONIM_SAAT_MS = 15 * 60_000;
  const anonimMi = (b) => b.tur === 'ramak_kala' && !b.bildiren;
  const bildirimSaati = (oturum, b, t = b.tarih) => (anonimMi(b) && oturum?.rol !== 'uzman' && t != null ? Math.floor(t / ANONIM_SAAT_MS) * ANONIM_SAAT_MS : t);
  /**
   * Uzman dışındakilere giden liste ekranda görünen saate göre sıralanır (yeniden eskiye; artan = true eskiden yeniye). Tam saate
   * göre sıra, yuvarlanmış anonim satırı adlıların tam saatleri arasına yerleştirip 15 dakikalık yuvarlamayı deliyordu
   * (karar 19 Aralık 2026, "anonime ayrı seri" ile birlikte). Eşitlikte numara: sıra tam saatten bilgi taşımaz.
   */
  const gorunenSira = (oturum, liste, { artan = false } = {}) => (oturum?.rol === 'uzman' ? liste
    : [...liste].sort((a, b) => (artan ? 1 : -1) * ((a.tarih - b.tarih) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))));
  /** F: bildirimToplu() (liste ekranı); verilmezse fotoğraflar bildirim başına okunur. */
  const bildirimOzet = (b, oturum, { kisiler = true, F = null } = {}) => ({
    id: b.id, tur: b.tur, etiket: b.etiket.split(','), kategori: b.kategori, kategoriAd: KATEGORILER.find((k) => k.kod === b.kategori)?.ad,
    bolge: b.bolge, bolgeAd: bolgeAl(b.bolge)?.ad ?? b.bolge, x: b.x, y: b.y, aciklama: b.aciklama, tarih: bildirimSaati(oturum, b), durum: b.durum, risk: b.risk,
    saatYaklasik: (anonimMi(b) && oturum?.rol !== 'uzman') || undefined,
    bildiren: kisiler ? (b.bildiren ? (F?.ad ?? kisiAdi)(b.bildiren) : 'Anonim') : undefined, uzmanNotu: b.uzman_notu, islemTarihi: b.islem_tarihi, ayniOlay: b.ayni_olay ?? null,
    // Fotoğrafın yükleme saati de bildirim anına yakındır: aynı yuvarlama.
    fotolar: (F ? F.foto.get(b.id) ?? [] : fotolar('bildirim', b.id)).map((f) => ({ ...f, tarih: bildirimSaati(oturum, b, f.tarih) })),
  });

  /** Aynı dosya, riskin DÖF ve önlem kayıtlarından birinde zaten kanıt mı? Bir kanıt puanı bir kez düşürür. */
  function kanitKullanildi(foto, sahipTur, sahipId) {
    if (!['dof', 'onlem'].includes(sahipTur)) return false;
    const risk = store.get(`SELECT risk FROM ${sahipTur} WHERE id = ?`, sahipId).risk;
    const onceki = store.all(`SELECT id, dosya, ozet FROM fotograf WHERE (sahip_tur = 'dof' AND sahip_id IN (SELECT id FROM dof WHERE risk = ?))
      OR (sahip_tur = 'onlem' AND sahip_id IN (SELECT id FROM onlem WHERE risk = ?))`, risk, risk);
    for (const e of onceki) if (!e.ozet && e.dosya) fotoTazele(e);
    const ozet = store.get("SELECT ozet FROM fotograf WHERE id = ? AND sahip_tur = 'bekleyen'", foto)?.ozet;
    return !!ozet && onceki.some((e) => ozet === (e.ozet ?? store.get('SELECT ozet FROM fotograf WHERE id = ?', e.id).ozet));
  }

  /**
   * Fotoğraf/sahne ekler. Demoda yalnız hazır sahne kodu; kurumda önceden yüklenmiş ve henüz bağlanmamış fotoğraf kimliği.
   * kim: kayda yazılacak kişi (anonim bildirimde null); yukleyen: yükleyen oturum (yalnız "kendi yüklediği mi" denetimi için).
   */
  function fotoEkle(liste, sahipTur, sahipId, asama, kim, an, yukleyen = kim) {
    const eklenen = [];
    // Anonim ramak kalanın fotoğrafı kendi serisini alır (FA-00001…; karar 19 Aralık 2026, "anonime ayrı seri"): tek seride
    // numarası, adlı kayıtların fotoğraflarının numaraları arasına sıkışıp yükleme anını daraltıyordu. Numara bağlanırken
    // verilir (yüklemede bildirimin anonim olacağı bilinmez): adlı F- serisinde boşluk kalmaz.
    const onek = sahipTur === 'bildirim' && kim == null ? 'FA-' : 'F-';
    for (const f of (Array.isArray(liste) ? liste : []).slice(0, 3)) {
      if (typeof f !== 'string') continue;
      if (demo && SAHNELER.some((s) => s.kod === f)) {   // kurumda çizim kanıt değildir
        const id = store.sonrakiId('fotograf', onek, 5);
        store.run('INSERT INTO fotograf (id, sahip_tur, sahip_id, asama, sahne, dosya, tarih, yukleyen) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)', id, sahipTur, sahipId, asama, f, an, kim);
        eklenen.push(id);
      } else if (!demo && YUKLEME_ANAHTARI.test(f)) {
        // Önce bağlanabilir mi (bekleyen ve aynı yükleyenin): numara yalnız gerçekten bağlanacak fotoğrafa harcanır.
        if (!store.get("SELECT 1 FROM fotograf WHERE id = ? AND sahip_tur = 'bekleyen' AND yukleyen IS ?", f, yukleyen ?? null)) continue;
        if (kanitKullanildi(f, sahipTur, sahipId)) throw new KuralHatasi('Bu fotoğraf bu riskte daha önce kanıt olarak kullanıldı. Aynı yerin yeni fotoğrafını çekin.', { kod: 'foto_ayni' });
        // 0.6.3'ten önce yüklenip bekleyen F- numarası adlı kayda bağlanırsa numarasını korur; anonim kayda bağlanırsa FA- alır.
        const id = f.startsWith('F-') && onek === 'F-' ? f : store.sonrakiId('fotograf', onek, 5);
        store.run("UPDATE fotograf SET id = ?, sahip_tur = ?, sahip_id = ?, asama = ?, yukleyen = ? WHERE id = ? AND sahip_tur = 'bekleyen'",
          id, sahipTur, sahipId, asama, kim ?? null, f);
        eklenen.push(id);
      }
    }
    return eklenen;
  }

  /** Yeniden açılan DÖF'te eski kapanışın izleri silinir: yeni kapanış kendi 30. gün fotoğrafını ister. */
  const dofYenidenAcilir = (id, an) => store.run("UPDATE dof SET durum = 'yapiliyor', yeniden_acilma = yeniden_acilma + 1, yeniden_acilma_tarihi = ?, kapanis = NULL, yeniden_kontrol = NULL, kalicilik_tarih = NULL WHERE id = ?", an, id);
  const dofIptaliGeriAl = (id) => store.run("UPDATE dof SET durum = 'yapiliyor', iptal = NULL, kapanis = NULL WHERE id = ?", id);

  /**
   * Bağlanan bildirim, yakın zamanda kapanmış bir DÖF'ün konusuysa DÖF'ü yeniden açar. Süre bildirimin yazıldığı güne göre
   * sayılır: uzmanın geç bağlaması 30 günü uzatmaz, kapanıştan önce yazılmış bildirim DÖF'ü geri açmaz.
   */
  function dofYenidenAc(riskId, bildirimTarihi, an) {
    const d = store.get("SELECT * FROM dof WHERE risk = ? AND durum = 'kapandi' AND iptal IS NULL AND kapanis <= ? AND kapanis >= ? ORDER BY kapanis DESC LIMIT 1", riskId, bildirimTarihi, gunBasi(bildirimTarihi) - ayar().dofGeriGun * GUN);
    if (!d) return null;
    dofGecisi(d, 'yapiliyor', 'sistem');
    // Eski kapanışın izleri denetime yazılır: bağlama yanlışsa DÖF aynen geri kapatılabilsin (bildirimGeriAl)
    const once = { kapanis: d.kapanis, yeniden_kontrol: d.yeniden_kontrol, kalicilik_tarih: d.kalicilik_tarih, yeniden_acilma_tarihi: d.yeniden_acilma_tarihi };
    dofYenidenAcilir(d.id, an);
    store.run('INSERT INTO dof_olay (dof, tarih, kim, eski, yeni, not_metni) VALUES (?, ?, ?, ?, ?, ?)', d.id, an, 'sistem', 'kapandi', 'yapiliyor',
      `Kapanıştan ${Math.round((gunBasi(bildirimTarihi) - gunBasi(d.kapanis)) / GUN)} gün sonra aynı konu yeniden bildirildi; DÖF yeniden açıldı.`);
    store.denetim('sistem', 'dof_yeniden_acildi', d.id, { risk: riskId, once }, an);
    return d.id;
  }

  /**
   * "Aynı olay" (karar 18 Aralık 2026): aynı olayın ikinci bildirimi önceki (işlenmiş) bildirime birleştirilir. Durumu ve riski
   * öncekinden alır; ramak kala sayımına, 3/90 eğilim uyarısına ve mevzuat gözden geçirme önerisine girmez (olay bir kez sayılır),
   * kapanmış DÖF'ü yeniden açmaz (önceki bildirim açtıysa açmıştır). Bildirene takip kodunda yalnız "birleştirildi" bilgisi gider:
   * öbür bildirimin kodu, metni, bildireni verilmez.
   */
  function ayniOlay(oturum, b, g, an) {
    const asilId = String(g.asil ?? '').trim().toUpperCase();
    if (!BILDIRIM_NO.test(asilId)) throw new KuralHatasi('Aynı olayın önceki bildirimini seçin (B-0000 ya da anonimse A-0000).');
    if (asilId === b.id) throw new KuralHatasi('Bildirim kendisiyle birleştirilemez.');
    const asil = store.get('SELECT * FROM bildirim WHERE id = ?', asilId);
    if (!asil) throw new KuralHatasi(`${asilId} bulunamadı.`, { durum: 404 });
    if (asil.ayni_olay) throw new KuralHatasi(`${asilId} de bir başka bildirimle birleştirilmiş; ilk bildirimi (${asil.ayni_olay}) seçin.`);
    if (asil.durum === 'yeni') throw new KuralHatasi(`Önce ${asilId} bildirimini işleyin (riske bağlayın ya da kapatın); aynı olayın öbür bildirimleri sonra ona birleştirilir.`, { durum: 409 });
    const not = String(g.not ?? '').trim().slice(0, 300) || 'Aynı olay daha önce bildirilmişti; birlikte incelendi. Teşekkürler.';
    return store.islem(() => {
      store.run('UPDATE bildirim SET durum = ?, risk = ?, ayni_olay = ?, uzman_notu = ?, islem_tarihi = ?, isleyen = ? WHERE id = ?',
        asil.durum, asil.risk, asil.id, not, an, oturum.kisi, b.id);
      store.denetim(oturum.kisi, 'bildirim_islendi', b.id, { islem: 'ayni_olay', asil: asil.id, risk: asil.risk, not }, an);
      return { id: b.id, durum: asil.durum, risk: asil.risk, ayniOlay: asil.id, yenidenAcilanDof: null };
    });
  }

  /** Yanlış bağlamanın yeniden açtığı DÖF'ü eski hâliyle kapatır. O arada üzerinde çalışıldıysa dokunulmaz: null döner. */
  function dofGeriKapat(id, bildirim, gerekce, kim, an) {
    const d = store.get('SELECT * FROM dof WHERE id = ?', id);
    const son = store.get('SELECT * FROM dof_olay WHERE dof = ? ORDER BY id DESC LIMIT 1', id);
    if (d?.durum !== 'yapiliyor' || son?.kim !== 'sistem' || son.eski !== 'kapandi') return null;
    const satir = store.get("SELECT ayrinti FROM denetim WHERE eylem = 'dof_yeniden_acildi' AND nesne = ? ORDER BY id DESC LIMIT 1", id);
    // 0.6.8 ve öncesinde açılan DÖF'te eski değerler yazılmamıştı: kapanış günü olaylardan bulunur
    const kapanis = store.get("SELECT max(tarih) t FROM dof_olay WHERE dof = ? AND yeni = 'kapandi' AND eski != 'kapandi' AND id < ?", id, son.id).t ?? son.tarih;
    const once = json(satir?.ayrinti, {}).once ?? { kapanis, yeniden_kontrol: gunBasi(kapanis) + ayar().yenidenKontrolGun * GUN,
      kalicilik_tarih: store.get("SELECT max(tarih) t FROM dof_olay WHERE dof = ? AND eski = 'kapandi' AND yeni = 'kapandi' AND tarih >= ?", id, kapanis).t, yeniden_acilma_tarihi: null };
    store.run("UPDATE dof SET durum = 'kapandi', kapanis = ?, yeniden_kontrol = ?, kalicilik_tarih = ?, yeniden_acilma_tarihi = ?, yeniden_acilma = max(0, yeniden_acilma - 1) WHERE id = ?",
      once.kapanis, once.yeniden_kontrol, once.kalicilik_tarih, once.yeniden_acilma_tarihi, id);
    store.run("INSERT INTO dof_olay (dof, tarih, kim, eski, yeni, not_metni, tur) VALUES (?, ?, ?, 'yapiliyor', 'kapandi', ?, 'duzeltme')", id, an, kim, `${bildirim} yanlış bağlanmıştı, geri alındı; DÖF eski kapanışıyla durur. Gerekçe: ${gerekce}`);
    return id;
  }
  const duzeltmeYaz = (oturum, tur, nesne, gerekce, eski, yeni, an) => {
    store.run('INSERT INTO duzeltme (tarih, kim, tur, nesne, gerekce, eski, yeni) VALUES (?, ?, ?, ?, ?, ?, ?)', an, oturum.kisi, tur, nesne, gerekce, JSON.stringify(eski), yeni ? JSON.stringify(yeni) : null);
    const { degerler, ...sade } = eski;   // riskte eski metinler nesnedir: denetim satırında okunur cümle olur
    const degisen = degerler ? Object.keys(degerler).map((a) => `${RISK_ALANLARI[a]}: "${degerler[a]}" → "${yeni[a]}"`).join('; ') : undefined;
    const islem = tur === 'risk' ? { duzelt: 'metin düzeltildi', gecersiz: 'artık geçerli değil', gecerli: 'yeniden geçerli' }[eski.islem] : eski.islem;
    store.denetim(oturum.kisi, { kontrol: 'kontrol_duzeltildi', bildirim: 'bildirim_geri_alindi', risk: 'risk_duzeltildi' }[tur], nesne, { ...sade, islem, degisen, ...(yeni ? { yeniKayit: yeni.id } : {}), gerekce }, an);
  };
  const kontrolSatiri = (k) => ({ id: k.id, varlik: k.varlik, ad: varlikAl(k.varlik)?.ad ?? k.varlik, tarih: k.tarih, sonuc: k.sonuc, yapan: k.yapan, raporNo: k.rapor_no, not: k.not_metni });

  const yeniTakip = () => {
    for (;;) {
      const k = Array.from({ length: 8 }, () => TAKIP_ALFABESI[randomInt(TAKIP_ALFABESI.length)]).join('');
      if (!store.get('SELECT 1 FROM bildirim WHERE takip = ?', k)) return k;
    }
  };

  return {
    /**
     * Fotoğrafı bu oturum görebilir mi? Okuma yetkisi gerekir; DÖF fotoğrafı yalnız o DÖF'ü görebilene (karar 18 Aralık 2026:
     * amir yalnız kendine atanan DÖF'ü görür). Tur 2 (19 Aralık): fotoğraf ucu yalnız rol bakıyordu; amir başka amirin DÖF
     * fotoğrafını sıradaki numarayla (F-00002) indirebiliyordu.
     */
    fotografGorur(oturum, foto) {
      if (!oturum || !ROLLER[oturum.rol]?.yetki.includes('oku')) return false;
      if (foto.sahip_tur !== 'dof') return true;
      const d = store.get('SELECT sorumlu FROM dof WHERE id = ?', foto.sahip_id);
      return !!d && dofGorur(oturum, d);
    },

    /** Arayüzün ihtiyaç duyduğu sabit listeler. */
    katalog() {
      const t = olcek();
      return {
        bolgeler: kat().bolgeler, isaretler: kat().isaretler, kategoriler: KATEGORILER, sahneler: SAHNELER,
        olasilik: t.olasilik, frekans: t.frekans, siddet: t.siddet, olcek: { kod: t.kod, ad: t.ad, kaynak: t.kaynak },
        siniflar: SINIFLAR, kontrolTurleri: KONTROL_TURLERI, onlemTurleri: ONLEM_TURLERI,
        varliklar: kat().varliklar, roller: Object.fromEntries(Object.entries(ROLLER).map(([k, v]) => [k, v.ad])),
        amirler: amirler(), ekipRolleri: EKIP_ROLLERI,
        dofDurumlari: DOF_DURUMLARI, kontrolDurumlari: KONTROL_DURUMLARI, ayarlar: ayar(), demo,
      };
    },

    // --- Ayarlar (İSG uzmanı) -----------------------------------------------------------
    /** Ayar ekranının verisi: eşikler (varsayılanla), Fine-Kinney tablosu, kurum bilgisi, bekleyen etiket geçişi. Okuma yetkisi yeter. */
    ayarlar(oturum) {
      yetki(oturum, 'oku');
      const A = ayar(), t = olcek();
      return {
        esikler: AYAR_TANIMLARI.map((d) => ({ ...d, deger: A[d.kod], varsayilan: AYARLAR[d.kod] })),
        olcek: { secili: t.kod, tablo: t, varsayilan: OLCEK_TR, kurum: json(store.meta('olcek_kurum'), null) },
        kurum: kurumBilgisi(),
        tehlikeSiniflari: TEHLIKE_SINIFLARI, naceListesi: NACE_LISTESI, naceKaynagi: NACE_KAYNAGI,
        olcekGecisi: this.olcekGecisi(oturum),
        duzenleyebilir: ROLLER[oturum.rol]?.yetki.includes('ayar') ?? false,
        liste: { bolge: kat().bolgeler.length, varlik: kat().varliklar.length, iceAktarma: !demo },
      };
    },

    /**
     * Eşikleri değiştirir. Her değişen eşik denetim kaydına (eski → yeni, gerekçe) yazılır; öneriler bir sonraki okumada yeni
     * eşikle hesaplanır (saklanmaz, her okumada türetilir). RD Yön. md. 12(2)(ç) önerisi bir ayar değildir.
     */
    ayarKaydet(oturum, g) {
      yetki(oturum, 'ayar');
      const an = simdi();
      const gerekce = metin(g?.gerekce, 'Gerekçe', { min: 10, max: 400 });
      const { ayar: yeni, degisen } = ayarDogrula(g?.esikler, ayar());
      if (!degisen.length) throw new KuralHatasi('Değişen bir eşik yok.');
      store.islem(() => {
        const fark = Object.fromEntries(AYAR_TANIMLARI.filter((d) => yeni[d.kod] !== AYARLAR[d.kod]).map((d) => [d.kod, yeni[d.kod]]));
        store.meta('ayarlar', JSON.stringify(fark));
        store.denetim(oturum.kisi, 'ayar_degisti', null, { degisen, gerekce }, an);
      });
      ayarOnbellek = null;
      return { tamam: true, degisen, esikler: ayar() };
    },

    /** Eşikleri Kalkan varsayılanına döndürür (denetim kaydıyla). */
    ayarSifirla(oturum, g) {
      yetki(oturum, 'ayar');
      const an = simdi();
      const gerekce = metin(g?.gerekce, 'Gerekçe', { min: 10, max: 400 });
      const eski = ayar();
      const degisen = AYAR_TANIMLARI.filter((d) => eski[d.kod] !== AYARLAR[d.kod]).map((d) => ({ kod: d.kod, eski: eski[d.kod], yeni: AYARLAR[d.kod] }));
      if (!degisen.length) throw new KuralHatasi('Eşikler zaten varsayılan değerlerde.');
      store.islem(() => { store.meta('ayarlar', '{}'); store.denetim(oturum.kisi, 'ayar_degisti', null, { degisen, gerekce, varsayilana: true }, an); });
      ayarOnbellek = null;
      return { tamam: true, degisen, esikler: ayar() };
    },

    /**
     * Fine-Kinney etiket tablosunu seçer: "tr" (Türkiye'de yaygın tablo) ya da "kurum" (g.tablo ile yüklenen). Puanlar ve
     * sınıflar değişmez; anlamı değişen basamaktaki riskler uzmana bir kez listelenir (olcekGecisi).
     */
    olcekKaydet(oturum, g) {
      yetki(oturum, 'ayar');
      const an = simdi();
      const gerekce = metin(g?.gerekce, 'Gerekçe', { min: 10, max: 400 });
      const eski = olcek();
      const yeni = g?.secim === 'tr' ? OLCEK_TR : g?.secim === 'kurum' ? olcekDogrula(g.tablo) : null;
      if (!yeni) throw new KuralHatasi('Tablo seçimi "tr" ya da "kurum" olmalı.');
      if (JSON.stringify(yeni) === JSON.stringify(eski)) throw new KuralHatasi('Tabloda değişiklik yok.');
      store.islem(() => {
        if (yeni.kod === 'kurum') store.meta('olcek_kurum', JSON.stringify(yeni));
        store.meta('olcek_tablosu', yeni.kod);
        olcekGecisiYaz(eski, yeni, an, oturum.kisi);
        store.denetim(oturum.kisi, 'olcek_tablosu_degisti', null, { eski: eski.ad, yeni: yeni.ad, kaynak: yeni.kaynak, gerekce }, an);
      });
      return { tamam: true, olcek: { kod: yeni.kod, ad: yeni.ad, kaynak: yeni.kaynak }, gecis: this.olcekGecisi(oturum) };
    },

    /** Bekleyen etiket geçişi: anlamı değişen basamaklar ve o basamaklardaki riskler (güncel puanlarıyla). Yoksa null. */
    olcekGecisi(oturum) {
      yetki(oturum, 'oku');
      const b = json(store.meta('olcek_bekleyen'), null);
      if (!b?.riskler?.length) return null;
      const t = olcek();
      const etiket = (k, d) => t[k].find(([x]) => x === d)?.[1] ?? '';
      const SUTUN = { olasilik: 'o', frekans: 'f', siddet: 's' };
      const OLCEK_AD = Object.fromEntries(OLCEKLER);
      return {
        eskiAd: b.eskiAd, yeniAd: b.yeniAd, tarih: b.tarih,
        degisen: b.degisen.map((d) => ({ ...d, olcekAd: OLCEK_AD[d.olcek] })),
        riskler: b.riskler.map((id) => store.get('SELECT id, tehlike, o, f, s FROM risk WHERE id = ? AND gecersiz IS NULL', id)).filter(Boolean).map((r) => {
          const R = puan(r.o, r.f, r.s);
          return { id: r.id, tehlike: r.tehlike, o: r.o, f: r.f, s: r.s, R, sinif: sinif(R).kod, sinifAd: sinif(R).ad,
            basamaklar: b.degisen.filter((d) => r[SUTUN[d.olcek]] === d.deger).map((d) => `${OLCEK_AD[d.olcek]} ${d.deger}: ${etiket(d.olcek, d.deger)}`) };
        }),
      };
    },

    /** Uzman listeyi gördü: bekleyen geçiş silinir, gördüğü riskler denetim kaydına yazılır. Puan değişmez. */
    olcekGecisiGoruldu(oturum) {
      yetki(oturum, 'ayar');
      const b = json(store.meta('olcek_bekleyen'), null);
      if (!b) throw new KuralHatasi('Bekleyen bir etiket geçişi yok.', { durum: 409 });
      const an = simdi();
      store.islem(() => {
        store.db.prepare("DELETE FROM meta WHERE anahtar = 'olcek_bekleyen'").run();
        store.denetim(oturum.kisi, 'olcek_gecisi_goruldu', null, { riskler: b.riskler, degisen: b.degisen.map((d) => `${d.olcek} ${d.deger}`) }, an);
      });
      return { tamam: true };
    },

    /**
     * Kurum: NACE kodu → tehlike sınıfı (doğrulanmış listeden ya da elle, gerekçeyle) ve RD tarihi → geçerlilik tarihi
     * (RD Yön. md. 11(1)(c), 12(1)). Denetim kaydına eski ve yeni değerle yazılır.
     */
    kurumKaydet(oturum, g) {
      yetki(oturum, 'ayar');
      const an = simdi();
      const yeni = kurumDogrula(g, an);
      const eski = json(store.meta('kurum'), null);
      store.islem(() => {
        store.meta('kurum', JSON.stringify(yeni));
        store.denetim(oturum.kisi, 'kurum_degisti', null, { eski, yeni }, an);
      });
      return { tamam: true, kurum: kurumBilgisi(an) };
    },

    // --- Bölge ve ekipman listesi (kurum) ------------------------------------------------
    /**
     * Kurumun bölge ya da ekipman listesini dosyadan (CSV / .xlsx) yükler; yalnız İSG uzmanı, yalnız kurum kurulumunda.
     * Bütün dosya denetlenir; hatalı satır varsa hiçbir şey yazılmaz (hatalar satır numarasıyla). Kod silinmez.
     */
    listeIceAktar(oturum, tur, ham) {
      yetki(oturum, 'ayar');
      if (demo) throw new KuralHatasi('Demoda bölge ve ekipman listesi örnek depoya aittir; içe aktarma kurum kurulumunda açılır. Şablon dosyalarını indirip inceleyebilirsin.', { kod: 'demo' });
      if (tur !== 'bolgeler' && tur !== 'varliklar') throw new KuralHatasi('Liste türü bolgeler ya da varliklar olmalı.', { durum: 404 });
      const an = simdi();
      const satirlar = satirlariOku(ham);
      const k = kat();
      const sonuc = listeDogrula(tur, satirlar, {
        mevcut: tur === 'bolgeler' ? k.bolgeler.map(({ kod, ad, kisa }) => ({ kod, ad, kisa })) : k.varliklar.map(({ kod, ad, tur: t, bolge, x, y }) => ({ kod, ad, tur: t, bolge, ...(x != null ? { x, y } : {}) })),
        bolgeler: k.bolgeler,
        kontrolluVarliklar: new Set(store.all('SELECT DISTINCT varlik FROM kontrol').map((r) => r.varlik)),
      });
      store.islem(() => {
        store.meta(tur === 'bolgeler' ? 'kurum_bolgeler' : 'kurum_varliklar', JSON.stringify(sonuc.liste));
        store.denetim(oturum.kisi, 'liste_ice_aktarildi', tur, { eklenen: sonuc.eklenen, guncellenen: sonuc.guncellenen, degismeyen: sonuc.degismeyen, dosyadaOlmayan: sonuc.dosyadaOlmayan, toplam: sonuc.liste.length }, an);
      });
      const { liste, ...ozet } = sonuc;
      return { tamam: true, tur, toplam: liste.length, ...ozet };
    },

    /** İçe aktarma şablonu (başlık + silinmesi gereken örnek satır). */
    listeSablonu(tur) {
      if (tur !== 'bolgeler' && tur !== 'varliklar') throw new KuralHatasi('Liste türü bolgeler ya da varliklar olmalı.', { durum: 404 });
      return sablon(tur);
    },

    // --- Bildirim --------------------------------------------------------------------
    /**
     * Ramak kala (herkes, giriş gerekmez) ya da saha turu bulgusu (amir, uzman).
     * Bağlantısız bildirim: telefon bağlantı yokken saklar, sonra gönderir. istemciId aynı bildirimi bir kez yazdırır;
     * tarihMs bildirimin telefonda yazıldığı an (en çok 24 saat geriye; daha eskisi gönderildiği ana yazılır).
     */
    bildirimEkle(oturum, g) {
      const simdiki = simdi();
      const istemciId = g.istemciId == null ? null : String(g.istemciId);
      if (istemciId != null && !/^[A-Za-z0-9-]{8,64}$/.test(istemciId)) throw new KuralHatasi('İstemci kimliği geçersiz.');
      if (istemciId) {
        const onceki = store.get('SELECT id, takip, tur FROM bildirim WHERE istemci_id = ?', istemciId);
        if (onceki) return { ...onceki, tekrar: true };
      }
      const an = istemciId && sayiMi(g.tarihMs) && g.tarihMs <= simdiki && g.tarihMs >= simdiki - 24 * 3_600_000 ? Math.round(g.tarihMs) : simdiki;
      const tur = g.tur === 'bulgu' ? 'bulgu' : 'ramak_kala';
      if (tur === 'bulgu') yetki(oturum, 'bulgu');
      const etiket = tur === 'bulgu'
        ? [...new Set((Array.isArray(g.etiket) ? g.etiket : [g.etiket]).filter((e) => e === 'isg' || e === '5s'))].sort().join(',')
        : 'isg';
      if (!etiket) throw new KuralHatasi('Bulgu İSG ya da 5S olarak etiketlenmeli.');
      if (!KATEGORILER.some((k) => k.kod === g.kategori)) throw new KuralHatasi('Bir kategori seçin.');
      const bolge = bolgeAl(g.bolge);
      if (!bolge) throw new KuralHatasi(kat().bolgeler.length ? 'Bölge seçin.' : 'Bölge listesi henüz yüklenmedi: İSG uzmanı Ayarlar → Bölge ve ekipman listesinden yükler.', { kod: kat().bolgeler.length ? 'kural' : 'katalog_bos' });
      let x = null, y = null;
      if (sayiMi(g.x) && sayiMi(g.y)) {
        if (g.x < bolge.x || g.x > bolge.x + bolge.w || g.y < bolge.y || g.y > bolge.y + bolge.h) throw new KuralHatasi('İşaretlenen nokta seçilen bölgenin dışında.');
        [x, y] = [Math.round(g.x), Math.round(g.y)];
      }
      const aciklama = metin(g.aciklama, 'Açıklama', { min: 10, max: 600 });
      // Ramak kala anonim olabilir: çalışan adını yazmayı seçmedikçe kimlik tutulmaz.
      const bildiren = oturum?.kisi && (tur === 'bulgu' || g.adimiYaz === true) ? oturum.kisi : null;
      // Telefonda beklemiş bildirim yazanın adını taşır: ortak telefonda sonra giren kişinin adıyla kaydedilmez.
      // İstemci yazanı /api/oturum'daki kimlikle gönderir: kurumda e-posta (DÖF sorumlusu da e-postadır), oturumdaki kişi
      // ise personel kodu olabilir. Yalnız koda bakınca kodlu her amirin bulgusu 403 alıyordu (gece yük testi, 18 Aralık 2026).
      if (bildiren && g.yazan != null && g.yazan !== bildiren && g.yazan !== oturum.eposta) throw new KuralHatasi('Bu bildirimi başka biri yazdı; o kişi giriş yapınca gönderilir.', { durum: 403, kod: 'baska_kisi' });
      const yaz = () => store.islem(() => {
        // Anonim ramak kala kendi serisini alır (A-0001…; karar 19 Aralık 2026): tek seride numarası, öncesindeki ve sonrasındaki
        // adlı bildirimlerin tam saatleri arasına sıkışıp 15 dakikalık yuvarlamayı deliyordu. Eski kayıtlar numarasını korur.
        const id = store.sonrakiId('bildirim', anonimMi({ tur, bildiren }) ? 'A-' : 'B-', 4);
        const takip = yeniTakip();
        store.run(`INSERT INTO bildirim (id, takip, tur, etiket, kategori, bolge, x, y, aciklama, bildiren, tarih, durum, istemci_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'yeni', ?)`, id, takip, tur, etiket, g.kategori, bolge.kod, x, y, aciklama, bildiren, an, istemciId);
        const foto = fotoEkle(g.fotolar, 'bildirim', id, 'kanit', bildiren, an, oturum?.kisi ?? null);
        // Denetimde de yalnız adını yazdıran görünür: giriş yapmış kişi anonim bildirdiyse satır "anonim"dir.
        store.denetim(bildiren || 'anonim', 'bildirim_eklendi', id, { tur, etiket, foto: foto.length, gecikmeli: simdiki - an > GECIKME_MS || undefined }, simdiki);
        return { id, takip, tur, tekrar: false };
      });
      try {
        return yaz();
      } catch (err) {
        // Aynı bildirim iki sekmeden aynı anda geldi: ikincisi ilkinin kaydını döner.
        const onceki = istemciId && /UNIQUE/.test(err.message) ? store.get('SELECT id, takip, tur FROM bildirim WHERE istemci_id = ?', istemciId) : null;
        if (!onceki) throw err;
        return { ...onceki, tekrar: true };
      }
    },

    /** Bu istemciId ile daha önce yazılmış bildirim (yanıtı kaybolan gönderimin tekrarı); yoksa null. */
    bildirimTekrari(istemciId) {
      const b = typeof istemciId === 'string' ? store.get('SELECT id, takip, tur FROM bildirim WHERE istemci_id = ?', istemciId) : null;
      return b ? { ...b, tekrar: true } : null;
    },

    /** Takip kodu ile sorgu: bildiren kişi ad vermeden ne olduğunu görür. Başka kişi adı dönmez. */
    takip(kod) {
      const k = String(kod || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!takipKoduGecerli(k)) throw new KuralHatasi('Takip kodu 8 karakterdir (ör. K7M2Q9PX).');
      const b = store.get('SELECT * FROM bildirim WHERE takip = ?', k);
      if (!b) throw new KuralHatasi('Bu kodla bir bildirim bulunamadı.', { durum: 404 });
      const d = b.risk ? dofOku(store.get("SELECT id, durum, iptal, aciklama FROM dof WHERE risk = ? AND (bildirim = ? OR durum != 'kapandi') ORDER BY olusturma DESC LIMIT 1", b.risk, b.id)) : null;
      return {
        takip: k, tur: b.tur, tarih: b.tarih, kategori: KATEGORILER.find((x) => x.kod === b.kategori)?.ad, bolge: bolgeAl(b.bolge)?.ad ?? b.bolge,
        durum: b.durum, durumAd: { yeni: 'İnceleme bekliyor', baglandi: 'Risk kaydına işlendi', kapandi: 'İncelendi, kapatıldı' }[b.durum],
        // Aynı olayın başka bir bildirimiyle birleştirildi: öbür bildirimin kodu, metni ya da bildireni verilmez (anonimlik sözü).
        ayniOlay: b.ayni_olay ? 'Aynı olay daha önce de bildirilmişti; bildirimin o kayıtla birleştirildi ve birlikte incelendi.' : null,
        not: b.uzman_notu, islemTarihi: b.islem_tarihi,
        faaliyet: d ? { aciklama: d.aciklama, durum: DOF_DURUMLARI[d.durum] } : null,
      };
    },

    bildirimler(oturum, q = {}) {
      yetki(oturum, 'oku');
      const kosul = [], p = [];
      if (q.durum) { kosul.push('durum = ?'); p.push(String(q.durum)); }
      if (q.tur) { kosul.push('tur = ?'); p.push(String(q.tur)); }
      if (q.etiket) { kosul.push("(',' || etiket || ',') LIKE ?"); p.push(`%,${String(q.etiket)},%`); }
      // Amirin "açık 5S bulguları" yalnız 5S satırlarının kısmi dizininden okunur (bildirim_5s_liste; koşul dizinle aynı yazılmalı)
      if (q.etiket === '5s') kosul.push("etiket LIKE '%5s%'");
      if (q.bolge) { kosul.push('bolge = ?'); p.push(String(q.bolge)); }
      if (q.risk) { kosul.push('risk = ?'); p.push(String(q.risk)); }
      const limit = Math.min(500, Math.max(1, Number(q.limit) || 100));
      const satirlar = store.all(`SELECT * FROM bildirim ${kosul.length ? 'WHERE ' + kosul.join(' AND ') : ''} ORDER BY tarih DESC LIMIT ?`, ...p, limit);
      const F = bildirimToplu(satirlar);
      return { bildirimler: gorunenSira(oturum, satirlar.map((b) => bildirimOzet(b, oturum, { F }))) };
    },

    /**
     * Uzman bildirimi işler: mevcut riske bağlar, yeni risk olarak ekler, aynı olayın önceki bildirimiyle birleştirir ya da kapatır.
     * 5S bulgusunu amir de kapatabilir (alan düzenlendi); 5S bulgusu "sonra" fotoğrafı olmadan kapanmaz (karar 18 Aralık 2026).
     */
    bildirimIsle(oturum, id, g) {
      const an = simdi();
      const b = store.get('SELECT * FROM bildirim WHERE id = ?', id);
      if (!b) throw new KuralHatasi('Bildirim bulunamadı.', { durum: 404 });
      if (b.durum !== 'yeni') throw new KuralHatasi('Bu bildirim zaten işlenmiş.', { durum: 409 });
      const sadece5S = b.etiket === '5s';
      if (g.islem === 'kapat' && sadece5S) yetki(oturum, 'bulgu');
      else yetki(oturum, 'sinifla');
      if (g.islem === 'ayni_olay') return ayniOlay(oturum, b, g, an);
      const not = metin(g.not, 'Bildirene not', { min: 5, max: 300 });
      const besS = b.etiket.split(',').includes('5s');
      return store.islem(() => {
        let riskId = null, yeniden = null, foto = 0;
        if (g.islem === 'kapat' && besS) {
          // 5S'te kanıt düzenlenmiş alanın fotoğrafıdır; hazır not ("Alan düzenlendi") kanıt yerine geçmez.
          foto = fotoEkle(g.fotolar, 'bildirim', id, 'sonra', oturum.kisi, an).length;
          if (!foto) throw new KuralHatasi('5S bulgusunu kapatmak için düzenlenmiş alanın "sonra" fotoğrafını ekleyin.', { kod: 'foto_yok' });
        }
        if (g.islem === 'bagla') {
          if (sadece5S) throw new KuralHatasi('Yalnız 5S etiketli bulgu risk kaydına bağlanmaz; alan düzenlenince kapatılır.');
          riskId = etkinRisk(String(g.risk)).id;
          yeniden = dofYenidenAc(riskId, b.tarih, an);
        } else if (g.islem === 'yeni_risk') {
          if (sadece5S) throw new KuralHatasi('Yalnız 5S etiketli bulgudan risk açılmaz.');
          riskId = this.riskEkle(oturum, { ...g.yeniRisk, bolge: g.yeniRisk?.bolge || b.bolge }, { islemIcinde: true }).id;
        } else if (g.islem !== 'kapat') throw new KuralHatasi('İşlem bagla, yeni_risk ya da kapat olmalı.');
        store.run('UPDATE bildirim SET durum = ?, risk = ?, uzman_notu = ?, islem_tarihi = ?, isleyen = ? WHERE id = ?',
          riskId ? 'baglandi' : 'kapandi', riskId, not, an, oturum.kisi, id);
        store.denetim(oturum.kisi, 'bildirim_islendi', id, { islem: g.islem, risk: riskId, yenidenAcilanDof: yeniden, not, foto: foto || undefined }, an);
        return { id, durum: riskId ? 'baglandi' : 'kapandi', risk: riskId, yenidenAcilanDof: yeniden };
      });
    },

    // --- Düzeltme (KAL-05, 24 Aralık 2026): tek tıklama hatası sayıları kalıcı bozmasın -----------------
    /**
     * İşlenmiş bildirimi gelen kutusuna döndürür (İSG uzmanı ve depo müdürü, gerekçeyle). Eski bağ "düzeltme" kaydında durur; risk
     * sayımına, eğilim uyarısına ve mevzuat önerisine artık girmez. Bağlama kapanmış bir DÖF'ü yeniden açtıysa DÖF de eski hâline
     * döner; o arada üzerinde çalışıldıysa açık kalır ve bu söylenir. Bildirimden açılan risk silinmez.
     */
    bildirimGeriAl(oturum, id, g) {
      yetki(oturum, 'duzelt');
      const an = simdi();
      const b = store.get('SELECT * FROM bildirim WHERE id = ?', id);
      if (!b) throw new KuralHatasi('Bildirim bulunamadı.', { durum: 404 });
      if (b.durum === 'yeni') throw new KuralHatasi('Bu bildirim henüz işlenmemiş; geri alınacak bir şey yok.', { durum: 409 });
      const gerekce = metin(g?.gerekce, 'Gerekçe', { min: 5, max: 300 });
      const birlesen = store.all('SELECT id FROM bildirim WHERE ayni_olay = ?', id).map((r) => r.id);
      if (birlesen.length) throw new KuralHatasi(`Bu bildirimle birleştirilmiş kayıt var (${birlesen.slice(0, 5).join(', ')}). Önce onu geri alın.`, { durum: 409 });
      const dof = b.ayni_olay ? null : store.get("SELECT id FROM dof WHERE bildirim = ? AND iptal IS NULL AND durum != 'kapandi'", id);
      if (dof) throw new KuralHatasi(`Bu bildirime dayanarak ${dof.id} açılmış. Önce faaliyeti iptal edin.`, { durum: 409 });
      const islem = json(store.get("SELECT ayrinti FROM denetim WHERE eylem = 'bildirim_islendi' AND nesne = ? ORDER BY id DESC LIMIT 1", id)?.ayrinti, {});
      return store.islem(() => {
        const acilan = islem.yenidenAcilanDof ?? null;
        const kapanan = acilan && dofGeriKapat(acilan, id, gerekce, oturum.kisi, an);
        store.run("UPDATE bildirim SET durum = 'yeni', risk = NULL, ayni_olay = NULL, uzman_notu = NULL, islem_tarihi = NULL, isleyen = NULL WHERE id = ?", id);
        duzeltmeYaz(oturum, 'bildirim', id, gerekce, { islem: islem.islem ?? (b.risk ? 'bagla' : 'kapat'), risk: b.risk ?? undefined, asil: b.ayni_olay ?? undefined, not: b.uzman_notu ?? undefined, islemTarihi: b.islem_tarihi, isleyen: b.isleyen, dofKapandi: kapanan ?? undefined }, null, an);
        return { id, durum: 'yeni', eskiRisk: b.risk, dofKapandi: kapanan, dofAcikKaldi: acilan && !kapanan && dofAl(acilan)?.durum !== 'kapandi' ? acilan : null, kalanRisk: islem.islem === 'yeni_risk' ? b.risk : null };
      });
    },

    /** Yanlış girilen kontrolü hesaptan çıkarır; yeni verilirse doğrusu aynı işlemde ve aynı kurallarla yazılır (hep ya hiç). */
    kontrolDuzelt(oturum, id, g) {
      yetki(oturum, 'duzelt');
      const an = simdi();
      const k = store.get('SELECT * FROM kontrol WHERE id = ?', id);
      if (!k) throw new KuralHatasi('Kontrol kaydı bulunamadı.', { durum: 404 });
      if (k.iptal) throw new KuralHatasi('Bu kontrol kaydı zaten düzeltilmiş.', { durum: 409 });
      const gerekce = metin(g?.gerekce, 'Gerekçe', { min: 5, max: 300 });
      return store.islem(() => {
        store.run('UPDATE kontrol SET iptal = ? WHERE id = ?', an, id);
        const yeni = g.yeni ? this.kontrolEkle(oturum, { ...g.yeni, varlik: g.yeni.varlik || k.varlik }, { duzeltme: true }) : null;
        const { id: _, ...eski } = kontrolSatiri(k);
        duzeltmeYaz(oturum, 'kontrol', id, gerekce, { varlik: eski.varlik, kontrolTarihi: trGunu(k.tarih), sonuc: k.sonuc, yapan: k.yapan ?? undefined, raporNo: k.rapor_no ?? undefined, not: k.not_metni ?? undefined }, yeni && { id: yeni.id }, an);
        const v = varlikAl(k.varlik);
        return { id, yeniId: yeni?.id ?? null, durum: v ? varlikDurumu(v, an).durum : null };
      });
    },

    /** Düzeltilebilecek son kayıtlar ve düzeltme geçmişi. */
    duzeltmeler(oturum) {
      yetki(oturum, 'duzelt');
      const risk = new Map(store.all('SELECT id, tehlike FROM risk').map((r) => [r.id, r.tehlike]));
      const bildirimler = store.all("SELECT * FROM bildirim WHERE durum != 'yeni' ORDER BY islem_tarihi DESC LIMIT 20"), F = bildirimToplu(bildirimler);
      return {
        bildirimler: bildirimler.map((b) => ({ ...bildirimOzet(b, oturum, { F }), riskAd: risk.get(b.risk) ?? null })),
        kontroller: store.all('SELECT * FROM kontrol WHERE iptal IS NULL ORDER BY rowid DESC LIMIT 200').map(kontrolSatiri),
        gecmis: store.all('SELECT * FROM duzeltme ORDER BY id DESC LIMIT 50').map((x) => ({ id: x.id, tarih: x.tarih, kim: F.ad(x.kim), tur: x.tur, nesne: x.nesne, gerekce: x.gerekce, eski: json(x.eski, {}), yeni: json(x.yeni, null) })),
      };
    },

    // --- Risk kaydı -----------------------------------------------------------------
    riskler(oturum) {
      yetki(oturum, 'oku');
      const an = simdi();
      const T = riskToplu(an);
      const liste = store.all('SELECT * FROM risk WHERE gecersiz IS NULL').map((r) => riskOzet(r, an, T)).sort((a, b) => b.R - a.R || a.id.localeCompare(b.id));
      // Artık geçerli olmayanlar silinmez: ayrı listede, neden ve tarihle (KAL-07)
      const gecersiz = store.all('SELECT * FROM risk WHERE gecersiz IS NOT NULL ORDER BY gecersiz DESC');
      const duzeltme = gecersiz.length ? riskDuzeltmeleri(null) : new Map();
      const gecersizler = gecersiz.map((r) => {
        const d = (duzeltme.get(r.id) ?? []).find((x) => x.islem === 'gecersiz');
        return { ...riskOzet(r, an, T), gerekce: d?.gerekce ?? '', kim: d?.kim ?? '' };
      });
      return { riskler: liste, gecersizler };
    },

    riskDetay(oturum, id) {
      yetki(oturum, 'oku');
      const an = simdi();
      const r = riskSatiri(id);
      const t = olcek();
      const etiket = (k, d) => t[k].find(([x]) => x === d)?.[1] ?? null;
      // Risk kartının listeleri (bildirim, DÖF) satır başına okumaz: fotoğraf, kişi adı, son olay ve dayanak tek seferde
      const bildirimler = store.all('SELECT * FROM bildirim WHERE risk = ? ORDER BY tarih DESC LIMIT 30', id), F = bildirimToplu(bildirimler);
      const doflar = store.all('SELECT * FROM dof WHERE risk = ? ORDER BY olusturma DESC', id).map(dofOku).filter((d) => dofGorur(oturum, d)), K = dofToplu(doflar);
      const dusus = new Map(store.all("SELECT dof, max(tarih) t FROM puan_gecmisi WHERE risk = ? AND dof IS NOT NULL AND tur = 'degisiklik' AND yeni_o * yeni_f * yeni_s < eski_o * eski_f * eski_s GROUP BY dof", id).map((x) => [x.dof, x.t]));
      return {
        ...riskOzet(r, an),
        etiketler: { o: etiket('olasilik', r.o), f: etiket('frekans', r.f), s: etiket('siddet', r.s), tablo: t.ad, kaynak: t.kaynak },
        gecmis: store.all('SELECT * FROM puan_gecmisi WHERE risk = ? ORDER BY tarih DESC', id).map((p) => ({
          tarih: p.tarih, tur: p.tur, eski: p.eski_o == null ? null : { o: p.eski_o, f: p.eski_f, s: p.eski_s, R: puan(p.eski_o, p.eski_f, p.eski_s) },
          yeni: { o: p.yeni_o, f: p.yeni_f, s: p.yeni_s, R: puan(p.yeni_o, p.yeni_f, p.yeni_s) }, gerekce: p.gerekce, dof: p.dof, yeniOnlem: p.yeni_onlem,
          kanitlar: json(p.kanitlar, []), onaylayan: F.ad(p.onaylayan), ekip: ekipOzet(json(p.ekip, []) || []),
        })),
        bildirimler: gorunenSira(oturum, bildirimler.map((b) => bildirimOzet(b, oturum, { F }))),
        doflar: doflar.map((d) => ({ ...dofOzet(d, an, K), dayanakNedeni: d.durum === 'kapandi' ? dayanakNedeni(d, an, dusus.get(d.id) ?? null) : undefined })),
        kontroller: (() => { const v = riskVarliklari(r), g = kontrolGrubu(v.map((x) => x.kod)); return v.map((x) => varlikDurumu(x, an, g.get(x.kod) ?? [])); })(),
        duzeltmeler: riskDuzeltmeleri(id),
      };
    },

    /**
     * Risk kaydının metnini ya da bölgesini düzeltir (yalnız İSG uzmanı, gerekçe zorunlu; KAL-07, 24 Aralık 2026). Eski değer
     * düzeltme kaydında durur. Puan, önlem ve dayandığı kontrol türleri buradan değişmez: puanın kendi kuralları vardır. Bölge
     * değişince riskin dayandığı ekipman da değişir; uygunsuz ya da süresi geçmiş kontrol varken bölge değişmez, yoksa puan
     * kilidi bölge değiştirilerek aşılırdı.
     */
    riskDuzelt(oturum, id, g) {
      yetki(oturum, 'puanla');
      const an = simdi();
      const r = etkinRisk(id);
      const gerekce = metin(g?.gerekce, 'Gerekçe', { min: 5, max: 300 });
      const yeni = {
        bolge: g.bolge === undefined ? r.bolge : bolgeAl(g.bolge)?.kod,
        tehlike: g.tehlike === undefined ? r.tehlike : metin(g.tehlike, 'Tehlike', { min: 5, max: 200 }),
        risk: g.risk === undefined ? r.risk : metin(g.risk, 'Risk', { min: 5, max: 200 }),
      };
      if (!yeni.bolge) throw new KuralHatasi('Bölge seçin.');
      const degisen = Object.keys(RISK_ALANLARI).filter((a) => yeni[a] !== r[a]);
      if (!degisen.length) throw new KuralHatasi('Hiçbir değer değişmedi.');
      if (degisen.includes('bolge')) {
        const sorun = riskVarliklari(r).map((v) => varlikDurumu(v, an)).filter((k) => ['uygunsuz', 'gecti'].includes(k.durum.durum));
        if (sorun.length) throw new KuralHatasi(`Bölge şu an değişmez: ${sorun.map((k) => k.ad).join(', ')} için kontrol uygunsuz ya da süresi geçmiş ve bu risk ona dayanıyor. Önce yeni kontrol kaydını girin.`, { durum: 409, kod: 'kontrol' });
      }
      const sec = (x) => Object.fromEntries(degisen.map((a) => [a, a === 'bolge' ? bolgeAl(x[a])?.ad ?? x[a] : x[a]]));
      return store.islem(() => {
        store.run('UPDATE risk SET bolge = ?, tehlike = ?, risk = ? WHERE id = ?', yeni.bolge, yeni.tehlike, yeni.risk, id);
        duzeltmeYaz(oturum, 'risk', id, gerekce, { islem: 'duzelt', degerler: sec(r) }, sec(yeni), an);
        return { id, degisen };
      });
    },

    /**
     * Riski "artık geçerli değil" diye işaretler ya da geri alır (yalnız İSG uzmanı, gerekçeyle). Silinmez: listeden, haritadan,
     * panodan ve önerilerden çıkar; kartı, puan geçmişi ve Excel satırı durur. Açık DÖF varken işaretlenmez.
     */
    riskGecerlilik(oturum, id, g) {
      yetki(oturum, 'puanla');
      const an = simdi();
      const r = riskSatiri(id);
      if (typeof g?.gecerli !== 'boolean') throw new KuralHatasi('gecerli true ya da false olmalı.');
      const gerekce = metin(g.gerekce, 'Gerekçe', { min: 5, max: 300 });
      if (g.gecerli === !r.gecersiz) throw new KuralHatasi(r.gecersiz ? 'Bu risk zaten "artık geçerli değil" diye işaretli.' : 'Bu risk zaten geçerli.', { durum: 409 });
      if (!g.gecerli) {
        const acik = store.all("SELECT id FROM dof WHERE risk = ? AND durum != 'kapandi' ORDER BY id", id).map((d) => d.id);
        if (acik.length) throw new KuralHatasi(`Bu riskin açık faaliyeti var (${acik.slice(0, 5).join(', ')}). Önce kapatın ya da iptal edin.`, { durum: 409, kod: 'acik_dof' });
      }
      return store.islem(() => {
        store.run('UPDATE risk SET gecersiz = ? WHERE id = ?', g.gecerli ? null : an, id);
        duzeltmeYaz(oturum, 'risk', id, gerekce, { islem: g.gecerli ? 'gecerli' : 'gecersiz' }, null, an);
        return { id, gecersiz: g.gecerli ? null : an };
      });
    },

    riskEkle(oturum, g, { islemIcinde = false } = {}) {
      yetki(oturum, 'puanla');
      const an = simdi();
      const istemciId = islemIcinde ? null : istemciKimligi(g);
      const onceki = istemciId && store.get('SELECT id, o, f, s FROM risk WHERE istemci_id = ?', istemciId);
      if (onceki) return { id: onceki.id, R: puan(onceki.o, onceki.f, onceki.s), tekrar: true };
      const bolge = bolgeAl(g.bolge);
      if (!bolge) throw new KuralHatasi('Bölge seçin.');
      const tehlike = metin(g.tehlike, 'Tehlike', { min: 5, max: 200 });
      const riskMetni = metin(g.risk, 'Risk', { min: 5, max: 200 });
      const onlem = metin(g.onlem, 'Mevcut önlem', { min: 2, max: 400 });
      const kontrol = (Array.isArray(g.kontrol) ? g.kontrol : []).filter((k) => kontrolTuruBul(k));
      const ekip = ekipDogrula(g.ekip);
      const o = Number(g.o), f = Number(g.f), s = Number(g.s);
      if (![o, f, s].every(Number.isFinite) || !OLASILIK.some(([x]) => x === o) || !FREKANS.some(([x]) => x === f) || !SIDDET.some(([x]) => x === s)) {
        throw new KuralHatasi('Olasılık, frekans ve şiddet Fine-Kinney ölçeğinden seçilmeli.');
      }
      const yaz = () => {
        const id = store.sonrakiId('risk', 'R-', 2);
        store.run('INSERT INTO risk (id, bolge, tehlike, risk, onlem, o, f, s, kontrol, olusturma, istemci_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          id, bolge.kod, tehlike, riskMetni, onlem, o, f, s, JSON.stringify(kontrol), an, istemciId);
        store.run(`INSERT INTO puan_gecmisi (risk, tarih, tur, yeni_o, yeni_f, yeni_s, gerekce, onaylayan, ekip) VALUES (?, ?, 'ilk', ?, ?, ?, ?, ?, ?)`,
          id, an, o, f, s, metin(g.gerekce || 'Bildirimden yeni tehlike olarak eklendi.', 'Gerekçe', { max: 400 }), oturum.kisi, ekip.length ? JSON.stringify(ekip) : null);
        store.denetim(oturum.kisi, 'risk_eklendi', id, { R: puan(o, f, s) }, an);
        return { id, R: puan(o, f, s) };
      };
      return islemIcinde ? yaz() : store.islem(yaz);
    },

    /**
     * Puan değişikliği: yalnız uzman; düşüş doğrulanmış DÖF'e ya da kanıtlı önlem kaydına bağlı olmalı (kurallar.puanDegisikligi).
     * Önlem kaydı (g.onlem): { aciklama, sorumlu (amir), uygulama: 'YYYY-AA-GG' ya da 'GG.AA.YYYY', fotolar: [sahne kodu ya da yükleme anahtarı FG-…] }.
     * Önlem, fotoğrafları ve puan kaydı tek işlemde yazılır; kural tutmazsa hiçbiri kalmaz. Kayıt yalnız eklenir (geçmiş karar korunur).
     */
    puanGuncelle(oturum, id, g) {
      yetki(oturum, 'puanla');
      const an = simdi();
      const r = etkinRisk(id);
      puanGuncelMi(r, g.gorulen);
      const dof = g.dof ? dayanak(dofOku(store.get('SELECT * FROM dof WHERE id = ? AND risk = ?', String(g.dof), id))) : null;
      if (g.dof && !dof) throw new KuralHatasi('Seçilen DÖF bu riske ait değil.');
      if (g.yeniOnlem && !g.onlem) throw new KuralHatasi('Yalnız metinle önlem yazmak puan düşüşü için yeterli değil: önlemi sorumlu, uygulama tarihi ve fotoğrafla kaydedin.', { kod: 'kanitsiz_dusus' });
      const yeni = [Number(g.o), Number(g.f), Number(g.s)];
      const ekip = ekipDogrula(g.ekip);
      const A = ayar();
      const og = g.onlem && typeof g.onlem === 'object' ? g.onlem : null;
      const onlemGirdi = og ? {
        aciklama: String(og.aciklama || '').trim().slice(0, 300),
        sorumlu: amirler().find((k) => k.kod === og.sorumlu)?.kod || '',
        uygulama: gunOku(og.uygulama, '12:00:00'),
        fotoSayisi: Array.isArray(og.fotolar) ? og.fotolar.length : 0, // ön denetim; asıl sayı bağlanan fotoğraflardan
        tur: onlemTuru(og.tur),
      } : null;
      if (og && og.sorumlu && !onlemGirdi.sorumlu) throw new KuralHatasi('Önlem sorumlusu bir operasyon yöneticisi olmalı.', { kod: 'kanitsiz_dusus' });
      // Ön denetim (yazmadan önce): ölçek, gerekçe, kanıt alanları.
      const sonuc = puanDegisikligi({ eski: [r.o, r.f, r.s], yeni, gerekce: g.gerekce, dof, onlem: onlemGirdi, kontroller: riskVarliklari(r).map((v) => varlikDurumu(v, an)), simdi: an, ayar: A });
      const dofTamam = dof && dof.durum === 'kapandi';
      const uyarilar = hiyerarsiUyarilari({ eski: [r.o, r.f, r.s], yeni, tur: dofTamam ? dof.onlem_turu : onlemGirdi?.tur ?? dof?.onlem_turu ?? null });
      // Uyarı kayıttan önce okunur: gerekçe kayıttan sonra değiştirilemez, "nedenini gerekçeye yazın" demek için geç kalınır.
      if (uyarilar.length && g.uyariOkundu !== true) throw new KuralHatasi(uyarilar.join(' '), { durum: 409, kod: 'uyari' });
      const onlemKullan = !!onlemGirdi;
      const kanitlar = riskOnerileri(r, an).flatMap((o) => o.kanitlar);
      return store.islem(() => {
        let onlemId = null;
        let yeniOnlem = null;
        if (onlemKullan) {
          onlemId = store.sonrakiId('onlem', 'ON-', 4);
          store.run('INSERT INTO onlem (id, risk, aciklama, onlem_turu, sorumlu, uygulama, dogrulayan, dogrulama) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            onlemId, id, onlemGirdi.aciklama, onlemGirdi.tur, onlemGirdi.sorumlu, onlemGirdi.uygulama, oturum.kisi, an);
          const bagli = fotoEkle(og.fotolar, 'onlem', onlemId, 'sonra', oturum.kisi, an);
          // Asıl denetim: gerçekten bağlanabilen fotoğraf sayısıyla (başkasının ya da var olmayan fotoğraf sayılmaz).
          if (sonuc.yon === 'dusus' && !dofTamam) onlemDogrula({ ...onlemGirdi, fotoSayisi: bagli.length }, an, A);
          yeniOnlem = `${onlemGirdi.aciklama} [${onlemId}]`;
          kanitlar.push(onlemId);
        }
        store.run('UPDATE risk SET o = ?, f = ?, s = ?, onlem = ? WHERE id = ?', ...yeni, yeniOnlem ? `${r.onlem}; ${yeniOnlem}` : r.onlem, id);
        store.run(`INSERT INTO puan_gecmisi (risk, tarih, tur, eski_o, eski_f, eski_s, yeni_o, yeni_f, yeni_s, gerekce, dof, yeni_onlem, kanitlar, onaylayan, ekip)
          VALUES (?, ?, 'degisiklik', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, an, r.o, r.f, r.s, ...yeni, String(g.gerekce).trim().slice(0, 400), dof?.id ?? null, yeniOnlem, JSON.stringify(kanitlar), oturum.kisi, ekip.length ? JSON.stringify(ekip) : null);
        const kayit = store.get('SELECT max(id) AS id FROM puan_gecmisi WHERE risk = ?', id).id;
        if (onlemId) store.run('UPDATE onlem SET puan_kaydi = ? WHERE id = ?', kayit, onlemId);
        store.denetim(oturum.kisi, 'puan_degisti', id, { eski: sonuc.eskiR, yeni: sonuc.yeniR, dof: dof?.id ?? null, onlem: onlemId, gerekce: String(g.gerekce).trim().slice(0, 400), uyarilar: uyarilar.length ? uyarilar : undefined, ekip: ekip.length ? ekip : undefined }, an);
        return { id, ...sonuc, sinif: sinif(sonuc.yeniR).ad, onlem: onlemId, uyarilar };
      });
    },

    /** "Gözden geçirdim, değişiklik gerekmiyor": öneriyi kapatır, puanı değiştirmez. */
    gozdenGecir(oturum, id, g) {
      yetki(oturum, 'puanla');
      const an = simdi();
      const r = etkinRisk(id);
      puanGuncelMi(r, g.gorulen);
      const gerekce = metin(g.gerekce, 'Gerekçe', { min: 10, max: 400 });
      const ekip = ekipDogrula(g.ekip);
      store.islem(() => {
        store.run(`INSERT INTO puan_gecmisi (risk, tarih, tur, eski_o, eski_f, eski_s, yeni_o, yeni_f, yeni_s, gerekce, onaylayan, ekip)
          VALUES (?, ?, 'gozden', ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, an, r.o, r.f, r.s, r.o, r.f, r.s, gerekce, oturum.kisi, ekip.length ? JSON.stringify(ekip) : null);
        store.denetim(oturum.kisi, 'gozden_gecirildi', id, { gerekce, ekip: ekip.length ? ekip : undefined }, an);
      });
      return { id, tamam: true };
    },

    // --- DÖF -------------------------------------------------------------------------
    doflar(oturum, q = {}) {
      yetki(oturum, 'oku');
      const an = simdi();
      const satirlar = store.all('SELECT * FROM dof ORDER BY olusturma DESC').map(dofOku).filter((d) => !q.durum || d.durum === String(q.durum)).filter((d) => dofGorur(oturum, d));
      const K = dofToplu(satirlar);
      return { doflar: satirlar.map((d) => dofOzet(d, an, K)) };
    },

    /**
     * DÖF'ün sorumlusunu değiştirir (yalnız İSG uzmanı; karar 18 Aralık 2026). Eski ve yeni sorumlu DÖF'ün olay geçmişine ve
     * denetim kaydına yazılır. Kapanmış DÖF'ün sorumlusu değişmez (kapanış onu yapan kişiye aittir). Durum değişmez.
     */
    dofSorumlu(oturum, id, g) {
      yetki(oturum, 'dof_ac');
      const an = simdi();
      const d = dofAl(id);
      if (!d) throw new KuralHatasi('DÖF bulunamadı.', { durum: 404 });
      if (dofBitti(d)) throw new KuralHatasi('Kapanmış ya da iptal edilmiş DÖF\'ün sorumlusu değiştirilemez.', { durum: 409 });
      const yeni = amirler().find((k) => k.kod === g?.sorumlu);
      if (!yeni) throw new KuralHatasi('Yeni sorumlu bir operasyon yöneticisi olmalı.');
      if (yeni.kod === d.sorumlu) throw new KuralHatasi('DÖF zaten bu kişide.');
      const gerekce = String(g?.gerekce ?? '').trim().slice(0, 300);
      const eskiAd = kisiAdi(d.sorumlu);
      return store.islem(() => {
        store.run('UPDATE dof SET sorumlu = ? WHERE id = ?', yeni.kod, id);
        store.run("INSERT INTO dof_olay (dof, tarih, kim, eski, yeni, not_metni, tur) VALUES (?, ?, ?, ?, ?, ?, 'sorumlu')", id, an, oturum.kisi, d.durum, d.durum,
          `Sorumlu değişti: ${eskiAd} → ${yeni.ad}${gerekce ? `. Gerekçe: ${gerekce}` : ''}`);
        store.denetim(oturum.kisi, 'dof_sorumlu', id, { eski: d.sorumlu, yeni: yeni.kod, gerekce: gerekce || undefined }, an);
        return { id, sorumlu: yeni.kod, sorumluAd: yeni.ad, eski: d.sorumlu };
      });
    },

    /**
     * Termini değiştirir (yalnız İSG uzmanı, gerekçe zorunlu). İlk termin ve kaçıncı uzatma görünür kalır: yedek parça gecikince iş
     * kalıcı "gecikmiş" görünmesin, ama öteleme de gizlenmesin (KAL-03, 24 Aralık 2026).
     */
    dofTermin(oturum, id, g) {
      yetki(oturum, 'dof_ac');
      const an = simdi();
      const d = dofAl(id);
      if (!d) throw new KuralHatasi('DÖF bulunamadı.', { durum: 404 });
      if (dofBitti(d)) throw new KuralHatasi('Kapanmış ya da iptal edilmiş DÖF\'ün termini değiştirilemez.', { durum: 409 });
      const termin = gunOku(g.termin, '00:00:00');
      if (!Number.isFinite(termin)) throw new KuralHatasi(`Termin takvimde olan bir gün olmalı, biçimi ${TARIH_BICIMI}.`);
      if (termin < gunBasi(an)) throw new KuralHatasi('Termin geçmiş bir tarih olamaz.');
      if (termin > an + 366 * GUN) throw new KuralHatasi('Termin en çok bir yıl sonrası olabilir.');
      if (gunBasi(termin) === gunBasi(d.termin)) throw new KuralHatasi('Termin zaten bu gün.');
      const gerekce = metin(g.gerekce, 'Gerekçe', { min: 10, max: 300 });
      const r = riskSatiri(d.risk), R = puan(r.o, r.f, r.s), A = ayar();
      const uyarilar = [terminUyarisi({ R, termin, simdi: an }, A), esasliTerminUyarisi({ R, termin, simdi: an }, A)].filter(Boolean);
      const uzadi = termin > d.termin;
      return store.islem(() => {
        store.run('UPDATE dof SET termin = ?, ilk_termin = coalesce(ilk_termin, ?), uzatma = uzatma + ? WHERE id = ?', termin, d.termin, uzadi ? 1 : 0, id);
        store.run("INSERT INTO dof_olay (dof, tarih, kim, eski, yeni, not_metni, tur) VALUES (?, ?, ?, ?, ?, ?, 'termin')", id, an, oturum.kisi, d.durum, d.durum,
          `Termin ${uzadi ? 'uzatıldı' : 'öne alındı'}: ${gunYaz(trGunu(d.termin))} → ${gunYaz(trGunu(termin))}. Gerekçe: ${gerekce}`);
        store.denetim(oturum.kisi, 'dof_termin', id, { eskiTermin: trGunu(d.termin), yeniTermin: trGunu(termin), gerekce, uyarilar: uyarilar.length ? uyarilar : undefined }, an);
        return { id, termin, uzatma: (d.uzatma ?? 0) + (uzadi ? 1 : 0), uyarilar };
      });
    },

    /** Yanlış açılan DÖF'ü iptal eder (yalnız İSG uzmanı, gerekçe zorunlu). İptal edilen DÖF puan düşüşüne dayanak olmaz; uzman geri açabilir. */
    dofIptal(oturum, id, g) {
      yetki(oturum, 'dof_ac');
      const an = simdi();
      const d = dofAl(id);
      if (!d) throw new KuralHatasi('DÖF bulunamadı.', { durum: 404 });
      if (dofBitti(d)) throw new KuralHatasi('DÖF zaten kapanmış ya da iptal edilmiş.', { durum: 409 });
      const gerekce = metin(g.gerekce, 'Gerekçe', { min: 10, max: 300 });
      return store.islem(() => {
        store.run("UPDATE dof SET durum = 'kapandi', iptal = ?, kapanis = ?, yeniden_kontrol = NULL, kalicilik_tarih = NULL, son_not = ? WHERE id = ?", an, an, gerekce, id);
        store.run("INSERT INTO dof_olay (dof, tarih, kim, eski, yeni, not_metni, tur) VALUES (?, ?, ?, ?, 'iptal', ?, 'iptal')", id, an, oturum.kisi, d.durum, `İptal gerekçesi: ${gerekce}`);
        store.denetim(oturum.kisi, 'dof_iptal', id, { eski: d.durum, gerekce }, an);
        return { id, durum: 'iptal', durumAd: DOF_DURUMLARI.iptal };
      });
    },

    /** Kişinin açık (kapanmamış) DÖF'leri: kişi silinmeden ya da rolü değişmeden önce devredilmesi gerekenler. */
    acikDoflari(kodlar) {
      const k = [...new Set(kodlar.filter(Boolean))];
      if (!k.length) return [];
      return store.all(`SELECT id, risk, aciklama, durum, termin, sorumlu FROM dof WHERE durum != 'kapandi' AND sorumlu IN (${k.map(() => '?').join(', ')}) ORDER BY id`, ...k);
    },

    /** Dışa aktarma (Excel'de açılan CSV): risk kaydı ve DÖF listesi. Okuma yetkisi gerekir; kişisel veri yalnız sorumlu adı. */
    disaRiskler(oturum, q = {}) {
      const gun = (ms) => (ms ? trGunu(ms) : '');
      return {
        // 17 Aralık 2026: değerlendirme ekibi (RD Yön. md. 6, son puan kaydından), ölçek tablosu, tehlike sınıfı ve RD geçerlilik
        // tarihi (md. 11(1)(c), 12(1)). CSV düz tablodur: kurum bilgisi her satırda tekrar eder (Excel'de süzülünce de görünsün).
        basliklar: ['Risk no', 'Bölge', 'Tehlike', 'Risk', 'Mevcut önlem', 'Olasılık (O)', 'Frekans (F)', 'Şiddet (Ş)', 'Risk puanı (R = O×F×Ş)', 'Sınıf', 'Açık DÖF', 'Durum', 'Son 90 gün bildirim ve bulgu',
          'Son değerlendirme', 'Değerlendirme ekibi (son kayıt)', 'Ölçek tablosu', 'NACE', 'Tehlike sınıfı', 'RD tarihi', 'RD geçerlilik tarihi', 'Dışa aktarma günü'],
        satirlar: (() => {
          const k = kurumBilgisi(), t = olcek();
          const son = (id) => store.get('SELECT tarih, ekip FROM puan_gecmisi WHERE risk = ? ORDER BY tarih DESC, id DESC LIMIT 1', id);
          const { riskler, gecersizler } = this.riskler(oturum);
          return [...riskler, ...gecersizler].filter((r) => !q.bolge || r.bolge === q.bolge).map((r) => {
            const p = son(r.id);
            return [r.id, r.bolgeAd, r.tehlike, r.risk, r.onlem, r.o, r.f, r.s, r.R, r.sinifAd, r.acikDof, r.gecersiz ? 'Artık geçerli değil' : r.oneriler.length ? 'Gözden geçir' : '', r.bildirim90,
              gun(p?.tarih), ekipMetni(json(p?.ekip, []) || []), t.ad, k?.nace ?? '', k?.sinifAd ?? '', k?.rdTarihi ?? '', k?.gecerlilik ? gun(k.gecerlilik.gecerlilik) : '', gun(simdi())];
          });
        })(),
      };
    },
    disaDoflar(oturum, q = {}) {
      const gun = (ms) => (ms ? trGunu(ms) : '');
      return {
        basliklar: ['DÖF no', 'Risk no', 'Faaliyet', 'Önlem türü', 'Sorumlu', 'Termin', 'Durum', 'Şu an gecikmiş', 'Geç kapandı (gün)', 'Yeniden açılma', 'Açılış', 'Kapanış', 'Son not'],
        satirlar: this.doflar(oturum, q).doflar.map((d) => [d.id, d.risk, d.aciklama, d.onlemTuruAd, d.sorumluAd, gun(d.termin), d.durumAd, d.gecikti, d.kapanis && d.durum !== 'iptal' ? Math.max(0, Math.round((gunBasi(d.kapanis) - gunBasi(d.termin)) / GUN)) : '', d.yenidenAcilma, gun(d.olusturma), gun(d.kapanis), d.sonNot]),
      };
    },

    dofDetay(oturum, id) {
      yetki(oturum, 'oku');
      const d = dofAl(id);
      if (!d) throw new KuralHatasi('DÖF bulunamadı.', { durum: 404 });
      dofSahibi(oturum, d);
      const r = riskSatiri(d.risk);
      return {
        ...dofOzet(d), riskOzet: { id: r.id, tehlike: r.tehlike, R: puan(r.o, r.f, r.s) },
        olaylar: store.all('SELECT * FROM dof_olay WHERE dof = ? ORDER BY tarih, id', id).map((o) => ({
          tarih: o.tarih, kim: kisiAdi(o.kim), eski: o.eski && DOF_DURUMLARI[o.eski], yeni: DOF_DURUMLARI[o.yeni], not: o.not_metni, tur: o.tur ?? 'durum',
        })),
        sorumluSecenekleri: ROLLER[oturum.rol]?.yetki.includes('dof_ac') && !dofBitti(d) ? amirler().filter((k) => k.kod !== d.sorumlu) : [],
        fotolar: fotolar('dof', id),
        kaynak: d.bildirim ? bildirimOzet(store.get('SELECT * FROM bildirim WHERE id = ?', d.bildirim), oturum) : null,
      };
    },

    dofAc(oturum, g) {
      yetki(oturum, 'dof_ac');
      const an = simdi();
      const istemciId = istemciKimligi(g);
      const onceki = istemciId && store.get('SELECT id FROM dof WHERE istemci_id = ?', istemciId);
      if (onceki) return { id: onceki.id, uyarilar: [], tekrar: true };
      const r = etkinRisk(String(g.risk));
      const aciklama = metin(g.aciklama, 'Faaliyet', { min: 10, max: 400 });
      const tur = onlemTuru(g.onlemTuru);
      const sorumlu = amirler().find((k) => k.kod === g.sorumlu);
      if (!sorumlu) throw new KuralHatasi('Sorumlu bir operasyon yöneticisi olmalı.');
      const termin = gunOku(g.termin, '00:00:00');
      if (!Number.isFinite(termin)) throw new KuralHatasi(`Termin takvimde olan bir gün olmalı, biçimi ${TARIH_BICIMI}.`);
      if (termin < gunBasi(an)) throw new KuralHatasi('Termin geçmiş bir tarih olamaz.');
      if (termin > an + 366 * GUN) throw new KuralHatasi('Termin en çok bir yıl sonrası olabilir.');
      // B3: "Tolerans gösterilemez" riske uzak termin → uyarı; uzman gerekçe yazarak devam eder (puan uyarısıyla aynı 409 akışı).
      const A = ayar();
      const uyari = terminUyarisi({ R: puan(r.o, r.f, r.s), termin, simdi: an }, A);
      const terminGerekce = uyari ? String(g.terminGerekce ?? '').trim().slice(0, 400) : '';
      if (uyari && terminGerekce.length < 10) throw new KuralHatasi(uyari, { durum: 409, kod: 'uyari' });
      // Esaslı bant: uzak termin yalnız uyarı (engel değil); yanıtta ve denetim kaydında görünür.
      const esasliUyari = esasliTerminUyarisi({ R: puan(r.o, r.f, r.s), termin, simdi: an }, A);
      const uyarilar = [uyari, esasliUyari].filter(Boolean);
      const bildirim = g.bildirim ? store.get('SELECT id FROM bildirim WHERE id = ? AND risk = ?', String(g.bildirim), r.id)?.id ?? null : null;
      return store.islem(() => {
        const id = store.sonrakiId('dof', 'D-', 3);
        store.run(`INSERT INTO dof (id, risk, aciklama, onlem_turu, sorumlu, termin, durum, olusturma, bildirim, istemci_id) VALUES (?, ?, ?, ?, ?, ?, 'acik', ?, ?, ?)`, id, r.id, aciklama, tur, sorumlu.kod, termin, an, bildirim, istemciId);
        store.run('INSERT INTO dof_olay (dof, tarih, kim, eski, yeni, not_metni) VALUES (?, ?, ?, NULL, ?, ?)', id, an, oturum.kisi, 'acik', uyari ? `DÖF açıldı. Uzun termin gerekçesi: ${terminGerekce}` : 'DÖF açıldı.');
        store.denetim(oturum.kisi, 'dof_acildi', id, { risk: r.id, sorumlu: sorumlu.kod, onlemTuru: tur, terminGerekce: uyari ? terminGerekce : undefined, uyarilar: uyarilar.length ? uyarilar : undefined }, an);
        return { id, uyarilar };
      });
    },

    /** Durum değişikliği: kurallar.dofGecisi kimin neyi yapabileceğini söyler. */
    dofDurum(oturum, id, g) {
      yetki(oturum, 'dof_yurut');
      const an = simdi();
      const d = dofAl(id);
      if (!d) throw new KuralHatasi('DÖF bulunamadı.', { durum: 404 });
      dofSahibi(oturum, d);   // amir yalnız kendine atananı yürütür
      const not = String(g.not || '').trim().slice(0, 300) || null;
      // Dört göz kuralı (gönderen kendi gönderdiğini kapatamaz, 0.4.1) kullanıcı kararıyla geri alındı (18 Aralık 2026, 0.5.1):
      // DÖF'ü doğrulamaya gönderen uzman onu kendisi kapatabilir. Kim gönderdi, kim kapattı dof_olay ve denetimde kalır.
      return store.islem(() => {
        const yeniFoto = fotoEkle(g.fotolar, 'dof', id, g.durum === 'dogrulama' ? 'sonra' : 'once', oturum.kisi, an);
        // Her tur kendi "sonra" fotoğrafını ister: geri çevrilen ya da yeniden açılan işin eski fotoğrafı yeni kanıt değildir.
        dofGecisi(d, g.durum, oturum.rol, { sonraFotoSayisi: g.durum === 'dogrulama' ? yeniFoto.length : 0, not });
        if (dofBitti(d)) etkinRisk(d.risk);   // kapanmış ya da iptal edilmiş iş, artık geçerli olmayan riskte yeniden açılmaz
        if (g.durum === 'kapandi') {
          store.run('UPDATE dof SET durum = ?, kapanis = ?, yeniden_kontrol = ?, kalicilik_tarih = NULL, son_not = ? WHERE id = ?', 'kapandi', an, gunBasi(an) + ayar().yenidenKontrolGun * GUN, not, id);
        } else {
          if (d.durum === 'kapandi') dofYenidenAcilir(id, an);
          if (d.durum === 'iptal') dofIptaliGeriAl(id);
          store.run('UPDATE dof SET durum = ?, son_not = ? WHERE id = ?', g.durum, not, id);
        }
        store.run('INSERT INTO dof_olay (dof, tarih, kim, eski, yeni, not_metni) VALUES (?, ?, ?, ?, ?, ?)', id, an, oturum.kisi, d.durum, g.durum, not);
        store.denetim(oturum.kisi, 'dof_durum', id, { eski: d.durum, yeni: g.durum, foto: yeniFoto.length, not: not ?? undefined }, an);
        return { id, durum: g.durum, durumAd: DOF_DURUMLARI[g.durum] };
      });
    },

    /** Kapanıştan sonra kalıcılık fotoğrafı (30. gün). DÖF durumu değişmez. */
    kalicilik(oturum, id, g) {
      yetki(oturum, 'dof_yurut');
      const an = simdi();
      const d = dofAl(id);
      if (!d) throw new KuralHatasi('DÖF bulunamadı.', { durum: 404 });
      dofSahibi(oturum, d);
      if (d.durum !== 'kapandi') throw new KuralHatasi('Kalıcılık fotoğrafı yalnız kapanmış DÖF için eklenir.');
      if (d.kalicilik_tarih) throw new KuralHatasi('Bu DÖF\'ün kalıcılık fotoğrafı zaten var.', { durum: 409 });
      const ilkGun = kalicilikIlkGun(d.yeniden_kontrol ?? gunBasi(d.kapanis) + ayar().yenidenKontrolGun * GUN);
      if (gunBasi(an) < ilkGun) {
        throw new KuralHatasi(`Kalıcılık fotoğrafı en erken ${gunYaz(trGunu(ilkGun))} günü eklenir: işin kalıcı olduğunu ancak o zaman gösterir.`, { kod: 'kalicilik_erken' });
      }
      return store.islem(() => {
        const eklenen = fotoEkle(g.fotolar, 'dof', id, 'kalicilik', oturum.kisi, an);
        if (!eklenen.length) throw new KuralHatasi('Bir fotoğraf ekleyin.');
        store.run('UPDATE dof SET kalicilik_tarih = ? WHERE id = ?', an, id);
        store.run('INSERT INTO dof_olay (dof, tarih, kim, eski, yeni, not_metni) VALUES (?, ?, ?, ?, ?, ?)', id, an, oturum.kisi, 'kapandi', 'kapandi', '30. gün kalıcılık fotoğrafı eklendi.');
        store.denetim(oturum.kisi, 'dof_kalicilik', id, null, an);
        return { id, tamam: true };
      });
    },

    // --- Periyodik kontroller -------------------------------------------------------
    kontroller(oturum) {
      yetki(oturum, 'oku');
      const an = simdi();
      // Risk → ekipman eşlemesi istek başında bir kez kurulur. Her ekipman için bütün riskler yeniden okunup bütün ekipman
      // süzülüyordu: 1.000 ekipmanda ekranı açan bir kişi sunucuyu 14 saniye herkese kapatıyordu (KAL-01).
      const riskleri = new Map();
      const varliklar = kat().varliklar, dis = kullanimDisi();
      for (const r of store.all('SELECT id, kontrol, bolge FROM risk WHERE gecersiz IS NULL')) for (const kod of new Set(riskVarliklari(r, varliklar, dis).map((v) => v.kod))) riskleri.set(kod, [...(riskleri.get(kod) ?? []), r.id]);
      const liste = varlikDurumlari(etkinVarliklar(), an).map((vd) =>
        ({ ...vd, turAd: kontrolTuruBul(vd.tur)?.ad ?? vd.tur, bolgeAd: bolgeAl(vd.bolge)?.ad ?? vd.bolge, riskler: riskleri.get(vd.varlik) ?? [] }));
      const sira = { uygunsuz: 0, gecti: 1, yok: 2, yaklasiyor: 3, zamaninda: 4 };
      liste.sort((a, b) => sira[a.durum.durum] - sira[b.durum.durum] || (a.durum.kalanGun ?? 0) - (b.durum.kalanGun ?? 0));
      // dis yukarıda okundu (kontroller sırasında değişmez)
      return { kontroller: liste, kullanimDisi: kat().varliklar.filter((v) => dis[v.kod]).map((v) => ({ varlik: v.kod, ad: v.ad, turAd: kontrolTuruBul(v.tur)?.ad ?? v.tur, bolgeAd: bolgeAl(v.bolge)?.ad ?? v.bolge,
        tarih: dis[v.kod].tarih, gerekce: dis[v.kod].gerekce, kim: kisiAdi(dis[v.kod].kim) })) };
    },

    /**
     * Ekipmanı kullanım dışı bırakır ya da yeniden kullanıma alır (yalnız İSG uzmanı, gerekçeyle). Hurdaya ayrılan forklift panoda
     * sürekli "sorunlu kontrol" kalıyor, bağlı riskin puanı ancak olmayan araca kontrol uydurularak düşürülebiliyordu.
     */
    varlikDurumDegistir(oturum, g) {
      yetki(oturum, 'dof_ac');
      const an = simdi();
      const v = varlikAl(g.varlik);
      if (!v) throw new KuralHatasi('Ekipman bulunamadı.', { durum: 404 });
      const dis = kullanimDisi();
      const kapat = g.kullanimDisi === true;
      if (kapat === !!dis[v.kod]) throw new KuralHatasi(kapat ? 'Bu ekipman zaten kullanım dışı.' : 'Bu ekipman zaten kullanımda.', { durum: 409 });
      const gerekce = metin(g.gerekce, 'Gerekçe', { min: 5, max: 300 });
      return store.islem(() => {
        if (kapat) dis[v.kod] = { tarih: an, gerekce, kim: oturum.kisi }; else delete dis[v.kod];
        store.meta('kullanim_disi', JSON.stringify(dis));
        store.denetim(oturum.kisi, kapat ? 'ekipman_kullanim_disi' : 'ekipman_kullanima_alindi', v.kod, { gerekce }, an);
        return { varlik: v.kod, ad: v.ad, kullanimDisi: kapat };
      });
    },

    kontrolEkle(oturum, g, { duzeltme = false } = {}) {
      if (!duzeltme) yetki(oturum, 'kontrol_gir');   // düzeltmede yetki ve işlem kontrolDuzelt'tedir
      const an = simdi();
      const istemciId = duzeltme ? null : istemciKimligi(g);
      const tekrar = istemciId && store.get('SELECT id, varlik FROM kontrol WHERE istemci_id = ?', istemciId);
      if (tekrar) return { id: tekrar.id, durum: varlikDurumu(varlikAl(tekrar.varlik), an).durum, tekrar: true };
      const v = varlikAl(g.varlik);
      if (!v) throw new KuralHatasi('Kontrol edilen varlığı seçin.');
      if (kullanimDisi()[v.kod]) throw new KuralHatasi(`${v.ad} kullanım dışı. Yeniden kullanılacaksa önce İSG uzmanı kullanıma alsın.`, { durum: 409 });
      if (!['uygun', 'kismen', 'uygunsuz'].includes(g.sonuc)) throw new KuralHatasi('Sonuç uygun, kısmen ya da uygunsuz olmalı.');
      const tarih = gunOku(g.tarih, '12:00:00');
      if (!Number.isFinite(tarih)) throw new KuralHatasi(`Kontrol tarihi geçerli değil: takvimde olan bir gün, biçimi ${TARIH_BICIMI}.`);
      if (gunBasi(tarih) > gunBasi(an)) throw new KuralHatasi('Kontrol tarihi gelecekte olamaz.');
      if (tarih < an - 400 * GUN) throw new KuralHatasi('Bir yıldan eski kontrol girilemez.');
      const not = String(g.not || '').trim().slice(0, 300) || null;
      if (g.sonuc !== 'uygun' && !not) throw new KuralHatasi('Uygunsuz ya da kısmen uygun sonuçta bulguyu yazın.');
      const yapan = String(g.yapan || '').trim().slice(0, 80) || null;
      // Uygunsuz çıkan ekipman (ör. "fren tutmuyor") ancak onarılıp yeniden kontrol edilince kullanılır. Yalnız "uygun" seçen
      // ikinci bir kayıt, kim kontrol ettiği ve ne onarıldığı yazmadan ekipmanı bir yıl "Zamanında" gösteriyordu (ön test, 18 Aralık 2026).
      const onceki = varlikDurumu(v, an).durum;
      if (g.sonuc !== 'uygunsuz' && onceki.durum === 'uygunsuz' && gunBasi(tarih) >= gunBasi(onceki.son.tarih)) {
        if (!yapan || !not || not.length < 5) {
          throw new KuralHatasi(`Bu ekipmanın son kontrolü uygunsuz${onceki.son.not_metni ? ` ("${onceki.son.not_metni}")` : ''}. Yeni sonucu kaydetmek için yeniden kontrolü kimin yaptığını ve notta neyin onarıldığını yazın.`, { kod: 'onarim_kaniti' });
        }
      }
      const raporNo = String(g.raporNo || '').trim().slice(0, 40) || null;
      // Karar (24 Aralık 2026): raf, kaldırma ekipmanı ve elektrik kontrolünü yetkili kişi yapar ve rapor düzenler. Raporsuz "uygun",
      // aracı tek dokunuşla bir yıl kontrollü gösteriyordu. "Uygunsuz" beklemeden yazılır: tehlikeyi bildirmek belgeye takılmasın.
      if (g.sonuc !== 'uygunsuz' && kontrolTuruBul(v.tur)?.raporlu && (!yapan || yapan.length < 3 || !raporNo)) {
        throw new KuralHatasi('Bu kontrolün raporu olmalı: kontrolü yapan kişi ya da firmayı ve rapor numarasını yazın.', { kod: 'rapor_gerekli' });
      }
      return (duzeltme ? (fn) => fn() : store.islem)(() => {
        const id = store.sonrakiId('kontrol', 'K-', 4);
        store.run('INSERT INTO kontrol (id, varlik, tur, tarih, sonuc, not_metni, yapan, rapor_no, kaydeden, kayit, istemci_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          id, v.kod, v.tur, tarih, g.sonuc, not, yapan, raporNo, oturum.kisi, an, istemciId);
        fotoEkle(g.fotolar, 'kontrol', id, 'rapor', oturum.kisi, an);
        store.denetim(oturum.kisi, 'kontrol_eklendi', id, { varlik: v.kod, sonuc: g.sonuc, raporNo: raporNo ?? undefined, not: not ?? undefined }, an);
        return { id, durum: varlikDurumu(v, an).durum };
      });
    },

    // --- Harita ve pano ----------------------------------------------------------------
    harita(oturum) {
      yetki(oturum, 'oku');
      const an = simdi();
      const riskler = store.all('SELECT * FROM risk WHERE gecersiz IS NULL').map((r) => ({ ...r, R: puan(r.o, r.f, r.s) }));
      return {
        bolgeler: kat().bolgeler.map((b) => {
          const br = riskler.filter((r) => r.bolge === b.kod);
          const enYuksek = br.reduce((m, r) => (r.R > (m?.R ?? -1) ? r : m), null);
          return { ...b, enYuksekR: enYuksek?.R ?? 0, sinif: enYuksek ? sinif(enYuksek.R).kod : 'onemsiz', riskSayisi: br.length };
        }),
        noktalar: gorunenSira(oturum, store.all("SELECT id, tur, etiket, x, y, bolge, tarih, durum, aciklama, bildiren FROM bildirim WHERE x IS NOT NULL AND ayni_olay IS NULL AND (tarih >= ? OR durum = 'yeni') ORDER BY tarih", an - 30 * GUN)
          .map(({ bildiren, ...b }) => ({ ...b, etiket: b.etiket.split(','), tarih: bildirimSaati(oturum, { ...b, bildiren }) })), { artan: true }),
        varliklar: ((l) => varlikDurumlari(l, an).map((vd, i) => ({ kod: l[i].kod, ad: l[i].ad, x: l[i].x, y: l[i].y, tur: l[i].tur, durum: vd.durum.durum })))(etkinVarliklar().filter((v) => v.x != null)),
        isaretler: kat().isaretler,
      };
    },

    pano(oturum) {
      yetki(oturum, 'oku');
      const an = simdi();
      const T = riskToplu(an);
      const riskler = store.all('SELECT * FROM risk WHERE gecersiz IS NULL').map((r) => riskOzet(r, an, T)).sort((a, b) => b.R - a.R);
      const dofSatirlari = store.all('SELECT * FROM dof').map(dofOku).filter((d) => dofGorur(oturum, d)), K = dofToplu(dofSatirlari);
      const doflar = dofSatirlari.map((d) => dofOzet(d, an, K));
      const kontroller = varlikDurumlari(etkinVarliklar(), an);
      const ayBasi = (t) => { const d = new Date(t + 3 * 3_600_000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 3 * 3_600_000; };
      // 12 ayın sayımı özet tablosundan (bildirim_ay, tetikleyicilerle tutulur; bkz. store.js BUYUK_VERI): eskiden her pano
      // çağrısı bütün bildirimleri ay ay sayıyordu, gece yük testinde 24 bin bildirimde 30 ms ve olay döngüsü doluyordu
      // (19 Aralık 2026). Ay anahtarı Türkiye saatiyle (UTC+3). Yarından sonraya tarihli satır (saat geri alınmışsa) eskisi
      // gibi sayılmaz: bu satırlar tarih dizininden düşülür (olağan durumda hiç yoktur).
      const aylar = [];
      const ilkAy = (() => { const d = new Date(ayBasi(an) + 3 * 3_600_000); d.setUTCMonth(d.getUTCMonth() - 11); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 3 * 3_600_000; })();
      const ayAnahtari = (t) => new Date(t + 3 * 3_600_000).toISOString().slice(0, 7);
      const aySayim = new Map(store.all('SELECT ay, ramak_kala AS ramakKala, isg_bulgu AS isgBulgu, bes_s AS besS FROM bildirim_ay WHERE ay >= ?', ayAnahtari(ilkAy)).map((r) => [r.ay, { ...r }]));
      for (const r of store.all(`SELECT strftime('%Y-%m', (tarih + 10800000) / 1000, 'unixepoch') AS ay,
          sum(tur = 'ramak_kala') AS ramakKala, sum(tur = 'bulgu' AND etiket LIKE '%isg%') AS isgBulgu, sum(tur = 'bulgu' AND etiket LIKE '%5s%') AS besS
        FROM bildirim WHERE tarih >= ? AND ayni_olay IS NULL GROUP BY ay`, an + GUN)) {
        const s = aySayim.get(r.ay);
        if (s) for (const k of ['ramakKala', 'isgBulgu', 'besS']) s[k] -= r[k];
      }
      for (let i = 11, b = ayBasi(an); i >= 0; i--) {
        const d = new Date(b + 3 * 3_600_000); d.setUTCMonth(d.getUTCMonth() - i);
        const ay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().slice(0, 7);
        const r = aySayim.get(ay);
        aylar.push({ ay, ramakKala: r?.ramakKala ?? 0, isgBulgu: r?.isgBulgu ?? 0, besS: r?.besS ?? 0 });
      }
      const bolgeSayim = new Map(store.all(`SELECT bolge, sum(durum = 'yeni') AS acik, sum(tarih >= ?) AS son30
        FROM bildirim WHERE etiket LIKE '%5s%' AND ayni_olay IS NULL GROUP BY bolge`, an - 30 * GUN).map((r) => [r.bolge, r]));
      const besS = kat().bolgeler.map((b) => ({ bolge: b.kod, ad: b.ad, acik: bolgeSayim.get(b.kod)?.acik ?? 0, son30: bolgeSayim.get(b.kod)?.son30 ?? 0 }));
      return {
        simdi: an,
        kurum: kurumBilgisi(an),
        olcekGecisi: this.olcekGecisi(oturum),
        sayilar: {
          toleransYok: riskler.filter((r) => r.sinif === 'tolerans_yok').length,
          esasli: riskler.filter((r) => r.sinif === 'esasli').length,
          oneri: riskler.reduce((n, r) => n + (r.oneriler.length ? 1 : 0), 0),
          gelen: store.get("SELECT count(*) n FROM bildirim WHERE durum = 'yeni'").n,
          gecikenDof: doflar.filter((d) => d.gecikti).length,
          dogrulama: doflar.filter((d) => d.durum === 'dogrulama').length,
          kalicilik: doflar.filter((d) => d.kalicilikBekliyor && d.kalicilikIlk <= an).length,
          kontrolSorun: kontroller.filter((k) => ['gecti', 'uygunsuz', 'yok'].includes(k.durum.durum)).length,
          kontrolYaklasan: kontroller.filter((k) => k.durum.durum === 'yaklasiyor').length,
          ramak30: store.get("SELECT count(*) n FROM bildirim WHERE tur = 'ramak_kala' AND tarih >= ? AND ayni_olay IS NULL", an - 30 * GUN).n,
        },
        enYuksek: riskler.slice(0, 6),
        oneriKuyrugu: riskler.filter((r) => r.oneriler.length).map((r) => ({ id: r.id, tehlike: r.tehlike, R: r.R, sinif: r.sinif, oneriler: r.oneriler })),
        doflar: doflar.filter((d) => !dofBitti(d) || d.kalicilikBekliyor),
        kontroller: kontroller.filter((k) => k.durum.durum !== 'zamaninda').map((k) => ({ ...k, turAd: kontrolTuruBul(k.tur)?.ad ?? k.tur })),
        aylar,
        besS,
      };
    },

    denetimKaydi(oturum, q = {}) {
      yetki(oturum, 'denetim');
      const limit = Math.min(500, Math.max(1, Number(q.limit) || 100));
      // Anonim bildirimin denetim satırı da saati ele verir: müdür için aynı 15 dakikalık yuvarlama (uzman tam saati görür).
      const anonimSatir = (d) => d.eylem === 'bildirim_eklendi' && d.kim === 'anonim' && oturum.rol !== 'uzman';
      // Müdüre satır numarası (id) gitmez ve satırlar görünen saate göre sıralanır: ardışık numara ya da tam saat sırası,
      // anonim satırın adlı satırlar arasındaki yerini, dolayısıyla tam saatini verirdi (karar 19 Aralık 2026).
      const uzman = oturum.rol === 'uzman';
      const kayitlar = store.all('SELECT * FROM denetim ORDER BY tarih DESC, id DESC LIMIT ?', limit).map(({ id, ...d }) => ({
        ...(uzman ? { id } : {}), ...d, kim: kisiAdi(d.kim) || d.kim, ayrinti: json(d.ayrinti, null), ...(anonimSatir(d) ? { tarih: Math.floor(d.tarih / ANONIM_SAAT_MS) * ANONIM_SAAT_MS, saatYaklasik: true } : {}),
      }));
      return { kayitlar: uzman ? kayitlar : kayitlar.sort((a, b) => b.tarih - a.tarih) };
    },
  };
}
