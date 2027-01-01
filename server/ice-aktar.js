// Kurumun bölge ve ekipman listesini içe aktarma (karar 18 Aralık 2026): CSV (UTF-8 ya da Türkçe Excel'in Windows-1254'ü;
// ayraç ; , ya da sekme) ve Excel .xlsx (ilk sayfa). Kural:
//   - Dosya bütün olarak denetlenir: tek satır hatalıysa hiçbir şey yazılmaz, hatalar satır numarasıyla döner.
//   - Şablondaki örnek satır (kodu "ÖRNEK" ile başlar) reddedilir: değiştirilmeden yüklenen şablon gerçek kayıt olmaz.
//   - Satır sınırı aşılırsa sessizce kesilmez, reddedilir.
//   - Kod silinmez (eski kayıtlar o koda bağlı kalır); dosyada olmayan kod listede kalır, yanıtta sayısı söylenir.
//   - Kontrol kaydı olan ekipmanın türü değiştirilemez (kayıtlar o türün periyoduyla sayılır).
import { inflateRawSync } from 'node:zlib';
import { KONTROL_TURLERI } from '../src/cekirdek/katalog.js';
import { KuralHatasi } from '../src/cekirdek/kurallar.js';
import { IceAktarmaHatasi, alanSayisiDenetle, kodMetni, metinCoz, satirlariOku as paketSatirlari, yazmaEngeli } from '../src/cekirdek/ice-aktarma.js';
import { adAnahtari } from '../src/cekirdek/ortak-metin.js';

export const ICE_AKTAR_SINIRI = 2 * 1024 * 1024;
export const EN_COK_SATIR = 2000;
const KOD = /^[A-Z0-9][A-Z0-9_-]{0,19}$/;
const ORNEK = /^(ÖRNEK|ORNEK)/i;

export const SABLON = {
  bolgeler: {
    basliklar: ['Kod', 'Ad', 'Kısa ad'],
    ornek: ['ÖRNEK-1', 'Örnek: Mal kabul ve rampalar (bu satırı silin)', 'Mal kabul'],
    aciklama: 'Kod: harf (A-Z), rakam, - ya da _; en çok 20 karakter, Türkçe harf olmaz. Kısa ad isteğe bağlı (planda yazılır).',
  },
  varliklar: {
    basliklar: ['Kod', 'Ad', 'Kontrol türü', 'Bölge kodu'],
    ornek: ['ÖRNEK-FL1', 'Örnek: Forklift 1 (bu satırı silin)', 'kaldirma', 'ÖRNEK-1'],
    aciklama: `Kontrol türü: ${KONTROL_TURLERI.map((t) => `${t.kod} (${t.ad})`).join(', ')}. Bölge kodu önce yüklenen bölge listesinde olmalı.`,
  },
};

/** Ham dosya → satırlar (her satır hücre dizisi; ilk satır başlık). */
export function satirlariOku(ham) {
  if (!ham?.length) throw new KuralHatasi('Dosya boş.');
  if (ham[0] === 0x50 && ham[1] === 0x4b) return xlsxOku(ham);
  if (ham[0] === 0xd0 && ham[1] === 0xcf) throw new KuralHatasi('Eski Excel biçimi (.xls) okunmuyor: Excel\'de "Farklı kaydet → Excel Çalışma Kitabı (.xlsx)" ya da "CSV UTF-8" seçin.');
  // Kodlama (UTF-8, UTF-16, Türkçe Excel'in Windows-1254'ü), ayraç ve tırnak kuralı ortak pakette (src/cekirdek/ice-aktarma.js).
  try {
    const { satirlar, ayrac, uyarilar } = paketSatirlari(metinCoz(ham).metin);
    // "Tek satır hatalıysa hiçbir şey yazılmaz" kuralı okuyucuyu da kapsar (29 Aralık 2026): fazla ayraçla kayan ya da yanlış
    // yerdeki tırnağın yuttuğu satır sessiz geçmez. Sonunda isteğe bağlı sütunu yazılmamış kısa satır sağlamdır.
    const bas = satirlar.findIndex((s) => s.some((h) => h.trim()));
    if (bas < 0) return satirlar;
    const d = alanSayisiDenetle(satirlar, bas, ayrac);
    const sorunlu = (yazmaEngeli({ ...d, uyarilar: [...uyarilar, ...d.uyarilar] })?.satirlar ?? []).filter((x) => x.neden !== 'dolduruldu');
    if (sorunlu.length) {
      const hatalar = sorunlu.map((x) => ({ satir: x.satir, hata: kodMetni(x.neden) }));
      throw new KuralHatasi(`${hatalar.length} satır hatalı; hiçbir satır yazılmadı. ${hatalar.slice(0, 5).map((x) => `${x.satir}. satır: ${x.hata}`).join(' ')}`, { ayrinti: hatalar });
    }
    return satirlar;
  } catch (err) {
    if (err instanceof IceAktarmaHatasi) {
      if (['kapanmayan-tirnak', 'baslik-uyusmuyor', 'kodlama'].includes(err.kod)) {
        throw new KuralHatasi(`${err.ayrinti.dosyaSatiri ? `${err.ayrinti.dosyaSatiri}. satır: ` : ''}${kodMetni(err.kod)} Hiçbir satır yazılmadı.`);
      }
      throw new KuralHatasi(err.kod === 'bos' ? 'Dosya boş.' : 'Dosya metin (CSV) ya da .xlsx değil.');
    }
    throw err;
  }
}

// --- .xlsx: zip içinden ilk çalışma sayfası ve paylaşılan metinler (ek paket yok) ------------------------------------
function zipDosyalari(ham) {
  let son = -1;
  for (let i = ham.length - 22; i >= Math.max(0, ham.length - 65_557); i--) if (ham.readUInt32LE(i) === 0x06054b50) { son = i; break; }
  if (son < 0) throw new KuralHatasi('Excel dosyası okunamadı (bozuk ya da .xlsx değil).');
  const adet = ham.readUInt16LE(son + 10);
  let p = ham.readUInt32LE(son + 16);
  const dosyalar = new Map();
  for (let n = 0; n < adet; n++) {
    if (p + 46 > ham.length || ham.readUInt32LE(p) !== 0x02014b50) throw new KuralHatasi('Excel dosyası okunamadı (bozuk).');
    const yontem = ham.readUInt16LE(p + 10), boy = ham.readUInt32LE(p + 20), acik = ham.readUInt32LE(p + 24);
    const adBoy = ham.readUInt16LE(p + 28), ekBoy = ham.readUInt16LE(p + 30), notBoy = ham.readUInt16LE(p + 32), yerel = ham.readUInt32LE(p + 42);
    const ad = ham.subarray(p + 46, p + 46 + adBoy).toString('utf8');
    dosyalar.set(ad, { yontem, boy, acik, yerel });
    p += 46 + adBoy + ekBoy + notBoy;
  }
  const oku = (ad) => {
    const f = dosyalar.get(ad);
    if (!f) return null;
    if (f.acik > 20 * 1024 * 1024) throw new KuralHatasi('Excel dosyası çok büyük.');
    const bas = f.yerel + 30 + ham.readUInt16LE(f.yerel + 26) + ham.readUInt16LE(f.yerel + 28);
    const veri = ham.subarray(bas, bas + f.boy);
    try {
      return (f.yontem === 0 ? veri : inflateRawSync(veri, { maxOutputLength: 20 * 1024 * 1024 })).toString('utf8');
    } catch { throw new KuralHatasi('Excel dosyası okunamadı (bozuk).'); }
  };
  return { adlar: [...dosyalar.keys()], oku };
}
const xmlCoz = (s) => s.replace(/&(lt|gt|quot|apos|amp|#x[0-9a-f]+|#\d+);/gi, (_, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e.toLowerCase()]
  ?? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))));
const metinler = (x) => [...x.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => xmlCoz(m[1])).join('');
const sutunNo = (r) => [...r.replace(/\d+$/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

function xlsxOku(ham) {
  const z = zipDosyalari(ham);
  const sayfa = z.adlar.filter((a) => /^xl\/worksheets\/sheet\d+\.xml$/.test(a)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))[0];
  if (!sayfa) throw new KuralHatasi('Excel dosyasında çalışma sayfası bulunamadı.');
  const paylasilan = [...(z.oku('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => metinler(m[1]));
  const satirlar = [];
  for (const m of z.oku(sayfa).matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const satir = [];
    for (const c of (m[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const r = /\br="([A-Z]+\d+)"/.exec(c[1])?.[1];
      const t = /\bt="(\w+)"/.exec(c[1])?.[1];
      const ic = c[2] ?? '';
      const v = /<v>([\s\S]*?)<\/v>/.exec(ic)?.[1];
      const deger = t === 's' ? paylasilan[Number(v)] ?? '' : t === 'inlineStr' ? metinler(ic) : v != null ? xmlCoz(v) : '';
      satir[r ? sutunNo(r) : satir.length] = deger;
    }
    // Boş satırlar dosyada hiç yazılmaz: satır, kendi numarasındaki (r) yere konur, arası boş kalır. Yoksa "7. satır" hatası
    // "3. satır" diye söyleniyordu (1 Ocak 2027). Numara yoksa ya da geriye gidiyorsa art arda dizilir.
    const no = Number(/^<row\b[^>]*?\sr="(\d{1,7})"/.exec(m[0])?.[1]);
    // Aradaki satırlar dizide delik kalır (LibreOffice 1.048.576. satırı da yazabilir; bir milyon boş dizi kurulmaz).
    satirlar[Math.max(satirlar.length, no - 1 || 0)] = Array.from(satir, (x) => x ?? '');
  }
  return satirlar;
}

// --- Denetim ---------------------------------------------------------------------------------------------------------
const sade = adAnahtari;
const BASLIK_ESI = {
  kod: ['kod', 'kodu'], ad: ['ad', 'adı', 'adi', 'isim'], kisa: ['kısa ad', 'kisa ad', 'kısa', 'kisa'],
  tur: ['kontrol türü', 'kontrol turu', 'tür', 'tur', 'türü'], bolge: ['bölge kodu', 'bolge kodu', 'bölge', 'bolge'],
};
const turBul = (v) => {
  const s = sade(v);
  return KONTROL_TURLERI.find((t) => t.kod === s || sade(t.ad) === s || sade(t.ad).startsWith(s) && s.length >= 4)?.kod;
};

/**
 * Satırları denetler. tur: 'bolgeler' | 'varliklar'. mevcut: o anki liste; bolgeler: (varlık için) geçerli bölge kodları;
 * kontrolluVarliklar: kontrol kaydı olan ekipman kodları. Hata varsa KuralHatasi (ayrinti: [{satir, hata}]).
 */
export function listeDogrula(tur, satirlar, { mevcut = [], bolgeler = [], kontrolluVarliklar = new Set() } = {}) {
  const dolu = satirlar.map((s, i) => ({ no: i + 1, h: s.map((x) => String(x ?? '').trim()) })).filter((s) => s.h.some(Boolean));
  if (!dolu.length) throw new KuralHatasi('Dosya boş.');
  const [baslik, ...veri] = dolu;
  const sutun = {};
  baslik.h.forEach((b, i) => { for (const [ad, esler] of Object.entries(BASLIK_ESI)) if (sutun[ad] == null && esler.map(sade).includes(sade(b))) sutun[ad] = i; });
  const gerekli = tur === 'bolgeler' ? ['kod', 'ad'] : ['kod', 'ad', 'tur', 'bolge'];
  const eksik = gerekli.filter((g) => sutun[g] == null);
  const ETIKET = { kod: 'Kod', ad: 'Ad', kisa: 'Kısa ad', tur: 'Kontrol türü', bolge: 'Bölge kodu' };
  if (eksik.length) throw new KuralHatasi(`İlk satır başlık olmalı: ${SABLON[tur].basliklar.join(', ')}. Bulunamayan: ${eksik.map((e) => ETIKET[e]).join(', ')}. Şablon dosyasını indirip onu doldurun.`, { kod: 'baslik' });
  if (!veri.length) throw new KuralHatasi('Başlıktan sonra satır yok.');
  if (veri.length > EN_COK_SATIR) throw new KuralHatasi(`Dosyada ${veri.length} satır var; bir yüklemede en çok ${EN_COK_SATIR} satır alınır. Dosyayı bölüp ayrı ayrı yükleyin.`, { kod: 'cok_satir' });
  const hatalar = [], liste = [], gorulen = new Map();
  const bolgeKodlari = new Set(bolgeler.map((b) => b.kod));
  for (const { no, h } of veri) {
    const al = (ad) => (sutun[ad] == null ? '' : h[sutun[ad]] ?? '');
    const kod = al('kod').toUpperCase();
    const ad = al('ad');
    const hata = (m) => hatalar.push({ satir: no, hata: m });
    if (ORNEK.test(al('kod'))) { hata('Şablondaki örnek satır: silip kendi satırlarınızı yazın.'); continue; }
    if (!KOD.test(kod)) { hata(`Kod "${al('kod').slice(0, 30)}" geçersiz: harf (A-Z, Türkçe harf olmadan), rakam, - ya da _; en çok 20 karakter.`); continue; }
    if (gorulen.has(kod)) { hata(`${kod} kodu ${gorulen.get(kod)}. satırda da var.`); continue; }
    gorulen.set(kod, no);
    if (ad.length < 2 || ad.length > 80) { hata(`${kod}: ad 2-80 karakter olmalı.`); continue; }
    if (tur === 'bolgeler') {
      const kisa = al('kisa');
      if (kisa.length > 30) { hata(`${kod}: kısa ad en çok 30 karakter.`); continue; }
      liste.push({ kod, ad, kisa: kisa || ad.slice(0, 30) });
    } else {
      const t = turBul(al('tur'));
      if (!t) { hata(`${kod}: kontrol türü "${al('tur').slice(0, 30)}" tanınmadı (${KONTROL_TURLERI.map((x) => x.kod).join(', ')}).`); continue; }
      const b = al('bolge').toUpperCase();
      if (!bolgeKodlari.has(b)) { hata(`${kod}: bölge kodu "${al('bolge').slice(0, 30)}" bölge listesinde yok. Önce bölge listesini yükleyin.`); continue; }
      const eski = mevcut.find((v) => v.kod === kod);
      if (eski && eski.tur !== t && kontrolluVarliklar.has(kod)) { hata(`${kod}: kontrol kaydı olan ekipmanın türü değiştirilemez (${eski.tur} → ${t}). Yeni kodla ekleyin.`); continue; }
      liste.push({ kod, ad, tur: t, bolge: b });
    }
  }
  if (hatalar.length) throw new KuralHatasi(`${hatalar.length} satır hatalı; hiçbir satır yazılmadı. ${hatalar.slice(0, 5).map((x) => `${x.satir}. satır: ${x.hata}`).join(' ')}${hatalar.length > 5 ? ` …ve ${hatalar.length - 5} satır daha.` : ''}`, { kod: 'satir_hatasi', ayrinti: hatalar.slice(0, 200) });
  // Birleştirme: dosyadaki kodlar eklenir ya da güncellenir; dosyada olmayan kod silinmez.
  const yeni = mevcut.map((m) => ({ ...m }));
  let eklenen = 0, guncellenen = 0, degismeyen = 0;
  for (const x of liste) {
    const i = yeni.findIndex((m) => m.kod === x.kod);
    if (i < 0) { yeni.push(x); eklenen++; continue; }
    const once = yeni[i];
    const sonra = tur === 'bolgeler' ? { ...once, ad: x.ad, kisa: x.kisa } : { ...once, ad: x.ad, tur: x.tur, bolge: x.bolge };
    if (JSON.stringify(once) === JSON.stringify(sonra)) degismeyen++; else { yeni[i] = sonra; guncellenen++; }
  }
  return { liste: yeni, eklenen, guncellenen, degismeyen, dosyadaOlmayan: mevcut.filter((m) => !gorulen.has(m.kod)).length };
}

/**
 * Bölgelere plan yerleşimi: koordinatı olan bölge (demo, eski kurum listesi) olduğu gibi kalır; olmayanlar 1000 × 600
 * plana ızgara olarak dizilir. Kurumun gerçek krokisi yok: plan bölgeleri gösterir, ölçek değildir.
 */
export function yerlesim(bolgeler) {
  const liste = bolgeler.filter((b) => b && typeof b.kod === 'string');
  if (liste.every((b) => [b.x, b.y, b.w, b.h].every(Number.isFinite))) return liste;
  const sutun = Math.max(1, Math.ceil(Math.sqrt(liste.length * 5 / 3)));
  const satir = Math.max(1, Math.ceil(liste.length / sutun));
  const w = Math.floor(1000 / sutun), h = Math.floor(600 / satir);
  return liste.map((b, i) => ({ kod: b.kod, ad: b.ad, kisa: b.kisa || b.ad, x: (i % sutun) * w, y: Math.floor(i / sutun) * h, w, h }));
}

/** Şablon CSV satırları (başlık, örnek satır). */
export function sablon(tur) {
  const s = SABLON[tur];
  return { basliklar: s.basliklar, satirlar: [s.ornek] };
}
