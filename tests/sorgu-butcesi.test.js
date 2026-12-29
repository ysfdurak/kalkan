// Sorgu bütçesi: yük senaryosunun (tests/yuk/senaryo.py) ve MCP'nin çağırdığı uçların SQL sayısı veriden bağımsızdır ve
// tests/sorgu-butcesi.json'daki bütçeyi aşmaz. Şablon: ysfdurak.com/sablonlar/sorgu-butcesi (kopya: sorgu-butcesi.mjs).
//
// Neden (25 Aralık 2026): Zimmet'te satır başına sorgu PR testlerinden geçip gece 1000 kullanıcıda p95'i 11 → 433 ms yaptı;
// Kalkan aynı gece tek kipte 9 → 232 ms oldu (istek başına işlemci +%51, profilde openStore %24). Gece testi gürültülüdür ve
// birleştikten sonra koşar; sorgu sayısı gürültüsüzdür. Her uç HTTP üzerinden iki alanda çağrılır: örnek demo alanı ve
// bütün kayıtları 5 katına çıkarılmış alan. Sayı büyürse ya da bütçeyi aşarsa kırmızı; ileti en çok yinelenen sorguyu söyler.
// Bütçeyi güncellemek: SORGU_BUTCESI_YAZ=1 node --test tests/sorgu-butcesi.test.js (sayıyı düşüren düzeltmede bütçe de düşer).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { openStore } from '../server/store.js';
import { sunucu, kurum } from './yardimci.mjs';
import { alaniDoldur } from '../src/cekirdek/uretici.js';
import { sorguSayaci, nodeSqliteSay, butceDenetle, butceOku } from './sorgu-butcesi.mjs';

const KAT = 4; // her kayda 4 kopya: 5 kat veri

/** Alandaki kayıtları kopyalar; kimlikler ve aralarındaki bağlar (risk, dof, aynı olay) kopyada da tutarlı. */
function cogalt(s) {
  const sutun = (t) => s.db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  const kimlik = (c, k) => `CASE WHEN ${c} IS NULL THEN NULL ELSE substr(${c}, 1, instr(${c}, '-')) || (${k * 100000} + CAST(substr(${c}, instr(${c}, '-') + 1) AS INTEGER)) END`;
  const kopya = (tablo, ifade, k) => {
    const cs = sutun(tablo).filter((c) => !(c === 'id' && ifade.id === null));
    s.db.exec(`INSERT INTO ${tablo} (${cs.join(', ')}) SELECT ${cs.map((c) => (ifade[c] ? ifade[c](k) : c)).join(', ')} FROM ${tablo} WHERE ${ifade._kaynak || '1'}`);
  };
  s.islem(() => {
    for (let k = 1; k <= KAT; k++) {
      const asil = (c) => `CAST(substr(${c}, instr(${c}, '-') + 1) AS INTEGER) < 100000`; // yalnız asıl kayıtlar kopyalanır (kopyanın kopyası olmaz)
      kopya('risk', { id: (k) => kimlik('id', k), _kaynak: asil('id') }, k);
      kopya('puan_gecmisi', { id: null, risk: (k) => kimlik('risk', k), dof: (k) => kimlik('dof', k), _kaynak: asil('risk') }, k);
      kopya('onlem', { id: (k) => kimlik('id', k), risk: (k) => kimlik('risk', k), _kaynak: asil('id') }, k);
      kopya('bildirim', { id: (k) => kimlik('id', k), risk: (k) => kimlik('risk', k), ayni_olay: (k) => kimlik('ayni_olay', k), takip: (k) => `takip || '${k}'`, istemci_id: (k) => `istemci_id || '-${k}'`, _kaynak: asil('id') }, k);
      kopya('dof', { id: (k) => kimlik('id', k), risk: (k) => kimlik('risk', k), _kaynak: asil('id') }, k);
      kopya('dof_olay', { id: null, dof: (k) => kimlik('dof', k), _kaynak: asil('dof') }, k);
      kopya('kontrol', { id: (k) => kimlik('id', k), _kaynak: asil('id') }, k);
      kopya('fotograf', { id: (k) => kimlik('id', k), sahip_id: (k) => kimlik('sahip_id', k), _kaynak: `${asil('id')} AND sahip_tur IN ('bildirim', 'dof')` }, k);
      kopya('denetim', { id: null, nesne: (k) => kimlik('nesne', k), _kaynak: `nesne IS NULL OR ${asil('nesne')}` }, k);
    }
  });
  return s.get('SELECT (SELECT count(*) FROM bildirim) b, (SELECT count(*) FROM dof) d, (SELECT count(*) FROM risk) r');
}

/** Demo alanı açılmış bir sunucu; buyuk: alanın kayıtları 5 katı. */
async function kur(buyuk, acik) {
  const s = await sunucu({});
  acik.push(s); // hata olsa da kapanır (açık sunucu testi bekletir)
  const b = s.tarayici();
  assert.equal((await b('/api/demo', {})).durum, 201);
  if (buyuk) {
    const klasor = join(s.config.dataDir, 'demo');
    const alan = openStore(join(klasor, readdirSync(klasor).find((f) => f.endsWith('.db'))), { gecici: true });
    const n = cogalt(alan);
    alan.close();
    assert.ok(n.b > 300 && n.d >= 40, JSON.stringify(n));
  }
  const rol = async (r) => assert.equal((await b('/api/rol', { rol: r })).durum, 200);
  /** İstek; 2xx değilse test o uçta ne olduğunu söyler (bozuk istek sıfır sorguyla "geçmesin"). */
  const iste = async (r, yol, govde) => {
    await rol(r);
    const y = await b(yol, govde);
    assert.ok(y.durum < 300, `${yol}: ${y.durum} ${JSON.stringify(y.veri).slice(0, 200)}`);
    return y.veri;
  };
  // Açık bir DÖF (detay ekranı); kimliği ölçümden önce okunur
  const dof = (await iste('uzman', '/api/dof')).doflar.find((d) => d.durum !== 'kapandi')?.id;
  assert.ok(dof, 'açık DÖF yok');
  return { iste, dof };
}

const UCLAR = {
  // Çalışan (telefon): bildirir, takip eder
  'POST /api/bildirim': (o) => o.iste('calisan', '/api/bildirim', { tur: 'ramak_kala', kategori: 'kayma', bolge: 'TP', aciklama: 'Koridorda devrilmek üzere palet, forklift geçişinde dikkat.' }),
  'GET /api/katalog': (o) => o.iste('calisan', '/api/katalog'),
  // Operasyon yöneticisi: günün bildirimleri, harita
  'GET /api/bildirimler': (o) => o.iste('amir', '/api/bildirimler?limit=300'),
  'GET /api/harita': (o) => o.iste('amir', '/api/harita'),
  // İSG uzmanı: masa, risk, DÖF
  'GET /api/riskler': (o) => o.iste('uzman', '/api/riskler'),
  'GET /api/riskler/:id': (o) => o.iste('uzman', '/api/riskler/R-01'),
  'GET /api/dof': (o) => o.iste('uzman', '/api/dof'),
  'GET /api/dof/:id': (o) => o.iste('uzman', `/api/dof/${o.dof}`),
  'POST /api/dof': (o) => o.iste('uzman', '/api/dof', { risk: 'R-01', aciklama: 'Rampa 3 yaya bariyeri ve zemin işareti yenilenecek.', onlemTuru: 'muhendislik', sorumlu: 'K-SKARA', termin: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) }),
  'GET /api/kontroller': (o) => o.iste('uzman', '/api/kontroller'),
  'GET /api/duzeltmeler': (o) => o.iste('uzman', '/api/duzeltmeler'),
  'GET /api/denetim': (o) => o.iste('uzman', '/api/denetim?limit=150'),
  'GET /api/ayarlar': (o) => o.iste('uzman', '/api/ayarlar'),
  // Depo müdürü
  'GET /api/pano': (o) => o.iste('mudur', '/api/pano'),
};

test('yük senaryosunun uçları: sorgu sayısı veriyle büyümez ve bütçede kalır', async (t) => {
  const sayac = sorguSayaci();
  await nodeSqliteSay(sayac);
  t.after(() => sayac.kaldir());
  const acik = [];
  t.after(() => { for (const s of acik) s.kapat(); });
  // Uç ölçülürken rol değiştirme isteği de sayılır; o istek alan açmaktan başka sorgu atmaz (bütçe içinde sabit).
  const { olcum, hatalar } = await butceDenetle({
    sayac, uclar: UCLAR, butce: butceOku(new URL('./sorgu-butcesi.json', import.meta.url)),
    kur: (buyuk) => kur(buyuk, acik),
  });
  assert.ok(olcum.length >= 14);
  assert.deepEqual(hatalar, []);
});

// Kurum kipi (tek veritabanı, girişli): kişi adı ve bölge/ekipman listesi orada sorgudur (demoda katalogdan gelir); oturum her
// istekte okunur. Kurum verisi örnek üreticiyle doldurulur, büyükte 5 katı.
const KURUM_UCLARI = {
  'GET /api/bildirimler': (o) => o.iste('amir', '/api/bildirimler?limit=300'),
  'GET /api/harita': (o) => o.iste('amir', '/api/harita'),
  'GET /api/riskler': (o) => o.iste('uzman', '/api/riskler'),
  'GET /api/riskler/:id': (o) => o.iste('uzman', '/api/riskler/R-01'),
  'GET /api/dof': (o) => o.iste('uzman', '/api/dof'),
  'GET /api/dof/:id': (o) => o.iste('uzman', `/api/dof/${o.dof}`),
  'GET /api/kontroller': (o) => o.iste('uzman', '/api/kontroller'),
  'GET /api/duzeltmeler': (o) => o.iste('uzman', '/api/duzeltmeler'),
  'GET /api/denetim': (o) => o.iste('uzman', '/api/denetim?limit=150'),
  'GET /api/pano': (o) => o.iste('uzman', '/api/pano'),
};

test('kurum kipi: aynı uçlar kişi ve katalog sorgusunu satır başına atmaz', async (t) => {
  const sayac = sorguSayaci();
  await nodeSqliteSay(sayac);
  t.after(() => sayac.kaldir());
  const kurBir = async (buyuk) => {
    const s = await kurum(t);
    alaniDoldur(s.db, Date.now());
    if (buyuk) cogalt(s.db);
    const iste = async (rol, yol) => {
      const y = await s[rol](yol);
      assert.ok(y.durum < 300, `${yol}: ${y.durum} ${JSON.stringify(y.veri).slice(0, 200)}`);
      return y.veri;
    };
    const dof = (await iste('uzman', '/api/dof')).doflar.find((d) => d.durum !== 'kapandi')?.id;
    assert.ok(dof, 'açık DÖF yok');
    return { iste, dof };
  };
  const { hatalar } = await butceDenetle({ sayac, uclar: KURUM_UCLARI, butce: butceOku(new URL('./sorgu-butcesi-kurum.json', import.meta.url)), kur: kurBir });
  assert.deepEqual(hatalar, []);
});
