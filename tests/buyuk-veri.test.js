// Büyük veride sık çağrılan ekranlar tabloyu baştan sona okumaz (gece yük testi, 17-19 Aralık 2026).
// Yük testinde her POST /api/bildirim kurum veritabanına bir satır ekler: 10 dakikada ~20 bin bildirim. Pano her çağrıda
// bütün bildirimleri ay ay sayıyor, uzman masası "yeni" bildirimlerin hepsini tarihe göre sıralıyor, 5S sayımı tabloyu
// LIKE ile tarıyordu. İstek başına iş veriyle büyüdü; tek iş parçacıklı sunucuda olay döngüsü doldu, p95 üç gecede
// 38 → 193 → 600 ms çıktı (giriş isteği olay döngüsünü iki kez beklediği için en yavaş uç göründü).
// Bu test sıcak yollardaki her SQL'in sorgu planına bakar: büyüyen tablolarda (bildirim, oturum, denetim, fotograf)
// tam tarama ve sıralama için geçici ağaç olmamalı. Kısmi dizin (yalnız 5S ya da konumlu satırlar) üzerinden tarama serbest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.js';
import { alan, AMIR, UZMAN, SAAT, kurum } from './yardimci.mjs';

const MUDUR = { rol: 'mudur', kisi: 'K-NBOZKURT' };
const BUYUYEN = ['bildirim', 'oturum', 'denetim', 'fotograf', 'kanca_kuyruk'];
const GUN = 24 * SAAT;

/** Yük testinin bir gecede yazdığı kadar bildirim (karışık tür, bölge, 5S, konum, son 60 gün). */
function doldur(store, an, adet = 20_000) {
  const ekle = store.db.prepare(`INSERT INTO bildirim (id, takip, tur, etiket, kategori, bolge, x, y, aciklama, bildiren, tarih, durum)
    VALUES (?, ?, ?, ?, 'kayma', ?, ?, ?, 'Koridorda devrilmek üzere palet, forklift geçişinde dikkat.', ?, ?, ?)`);
  store.islem(() => {
    for (let i = 0; i < adet; i++) {
      const tur = i % 4 === 0 ? 'bulgu' : 'ramak_kala';
      const etiket = tur === 'bulgu' ? (i % 8 === 0 ? '5s' : 'isg') : 'isg';
      ekle.run(`Y-${String(i).padStart(6, '0')}`, `Y${String(i).padStart(7, '0')}`, tur, etiket, ['TP', 'SV', 'MK'][i % 3],
        i % 10 === 0 ? 100 : null, i % 10 === 0 ? 100 : null, tur === 'bulgu' ? 'K-SKARA' : null, an - (i % 60) * GUN - i, i % 5 === 0 ? 'kapandi' : 'yeni');
    }
  });
}

/** Store üzerinden geçen her sorguyu parametresiyle kaydeder. */
function izle(store) {
  const gorulen = [];
  for (const ad of ['all', 'get', 'run']) {
    const eski = store[ad];
    store[ad] = (sql, ...p) => { gorulen.push([sql, p]); return eski(sql, ...p); };
  }
  return gorulen;
}

/** Büyüyen tabloyu tam tarayan ya da sıralamak için geçici ağaç kuran sorgular. */
function planSorunlari(store, gorulen) {
  const kismi = new Set(store.db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND sql LIKE '% WHERE %'").all().map((r) => r.name));
  const sorun = new Set();
  for (const [sql, p] of gorulen) {
    if (!/^\s*(SELECT|UPDATE|DELETE)/i.test(sql)) continue;
    const tablolar = BUYUYEN.filter((t) => new RegExp(`\\b${t}\\b`).test(sql));
    if (!tablolar.length) continue;
    // Takma adlar (FROM bildirim b): planda takma ad görünür
    const adlar = new Set(tablolar);
    for (const m of sql.matchAll(/\b(bildirim|oturum|denetim|fotograf|kanca_kuyruk)\s+(?:AS\s+)?([a-z])\b/gi)) adlar.add(m[2]);
    const plan = store.db.prepare('EXPLAIN QUERY PLAN ' + sql).all(...p).map((r) => r.detail);
    const kisa = sql.replace(/\s+/g, ' ').slice(0, 140);
    const siraliAgac = plan.some((d) => /TEMP B-TREE FOR (ORDER BY|RIGHT PART OF ORDER BY)/.test(d));
    if (siraliAgac) sorun.add(`USE TEMP B-TREE FOR ORDER BY  ←  ${kisa}`);
    for (const d of plan) {
      const m = /^SCAN (\w+)(?:.* INDEX (\w+))?/.exec(d);
      if (!m || !adlar.has(m[1])) continue;
      if (m[2] && kismi.has(m[2])) continue;                            // yalnız 5S / konumlu satırların dizini
      if (m[2] && /\bLIMIT\b/i.test(sql) && !siraliAgac) continue;      // dizin sırasıyla ilk N satır: LIMIT'te durur
      sorun.add(`${d}  ←  ${kisa}`);
    }
  }
  return [...sorun];
}

test('pano, harita, bildirim listeleri ve bildirim ekleme 20 bin bildirimde tabloyu taramaz', () => {
  const { store, saat, servis } = alan();
  doldur(store, saat.an);
  const gorulen = izle(store);
  for (const o of [UZMAN, AMIR, MUDUR]) { servis.pano(o); servis.harita(o); }
  servis.bildirimler(UZMAN, { durum: 'yeni' });            // uzman masası: gelen kutusu
  servis.bildirimler(AMIR, { durum: 'yeni', etiket: '5s' }); // amir Bugün: açık 5S bulguları
  servis.bildirimler(UZMAN, { limit: 300 });               // uzman masası: son bildirimler
  servis.bildirimler(UZMAN, {});
  const b = servis.bildirimEkle(null, { tur: 'ramak_kala', kategori: 'kayma', bolge: 'TP', aciklama: 'Koridorda yağ lekesi vardı, kaydım.', istemciId: 'buyuk-veri-0001' });
  servis.bildirimTekrari('buyuk-veri-0001');
  servis.takip(b.takip);
  assert.deepEqual(planSorunlari(store, gorulen), []);
});

// Planı "SEARCH … (tarih>? AND tarih<?)" olan ama aralığı bütün tabloyu kapsayan sayım plandan görünmez (panonun 12 aylık
// sayımı böyleydi): süreye bakılır. 40 kat veride pano en çok 4 kat yavaşlayabilir (eski kodda ~20 kat). Gürültüye karşı
// her ölçüm 7 denemenin en kısasıdır.
test('pano süresi bildirim sayısıyla büyümez (600 → 24 bin bildirim)', () => {
  const { store, saat, servis } = alan();
  const olc = () => {
    servis.pano(UZMAN);
    let en = Infinity;
    // 25 ölçümün en küçüğü: paylaşılan CI makinesinde 7 ölçüm gürültüyü ayıklamaya yetmedi (26 Aralık 2026, ana dalda
    // 0,95 → 4,22 ms ile kırmızı; aynı kod yeniden koşunca yeşil).
    for (let i = 0; i < 25; i++) { const t = performance.now(); servis.pano(UZMAN); en = Math.min(en, performance.now() - t); }
    return en;
  };
  doldur(store, saat.an, 600);
  const az = olc();
  store.db.exec("DELETE FROM bildirim WHERE id LIKE 'Y-%'");
  doldur(store, saat.an, 24_000);
  const cok = olc();
  // Sınır 6 kat: dizinler yerindeyken oran ~2,4, liste dizinleri silinince ~10 (yerel ölçüm). 4 kat sağlam kodu da
  // gürültüyle kırmızıya düşürüyordu.
  assert.ok(cok < Math.max(6 * az, 3), `pano 600 bildirimde ${az.toFixed(2)} ms, 24 binde ${cok.toFixed(2)} ms`);
});

test('kurum girişi oturum tablosunu taramaz ve tek yazma işlemiyle oturum açar', async (t) => {
  const s = await kurum(t);
  const db = s.db;
  const an = Date.now();
  db.islem(() => { for (let i = 0; i < 5000; i++) db.run('INSERT INTO oturum (ozet, eposta, bitis) VALUES (?, ?, ?)', `eski-${i}`, 'elif@firma.test', an + (i % 2 ? 1 : -1) * SAAT); });
  const gorulen = izle(db);
  let islem = 0;
  const eskiIslem = db.islem;
  db.islem = (fn) => { islem++; return eskiIslem.call(db, fn); };
  const b = s.tarayici();
  assert.equal((await b('/api/giris', { eposta: 'elif@firma.test', parola: 'cok-gizli-parola-1' })).durum, 200);
  // Süresi geçmiş oturum silme + yeni oturum + denetim satırı: üç ayrı diske yazma (fsync) yerine bir işlem
  const yazma = gorulen.filter(([sql]) => /^\s*(INSERT|UPDATE|DELETE)/i.test(sql) && /oturum/.test(sql));
  assert.ok(yazma.length === 2 && islem === 1, `giriş yazmaları tek işlemde olmalı (işlem: ${islem}, oturum yazması: ${yazma.length})`);
  assert.equal(db.get('SELECT count(*) n FROM oturum WHERE bitis < ?', an).n, 0, 'süresi geçmiş oturumlar silindi');
  assert.equal((await b('/api/pano')).durum, 200);
  assert.deepEqual(planSorunlari(db, gorulen), []);
});

test('panonun ay sayımı bildirim eklenince, aynı olayla birleşince ve eski dosya açılınca doğru', () => {
  const { store, saat, servis } = alan();
  doldur(store, saat.an, 600);
  const dogrudan = () => {
    const ilk = saat.an - 400 * GUN;
    const m = new Map(store.db.prepare(`SELECT strftime('%Y-%m', (tarih + 10800000) / 1000, 'unixepoch') AS ay,
      sum(tur = 'ramak_kala') AS ramakKala, sum(tur = 'bulgu' AND etiket LIKE '%isg%') AS isgBulgu, sum(tur = 'bulgu' AND etiket LIKE '%5s%') AS besS
      FROM bildirim WHERE tarih >= ? AND tarih < ? AND ayni_olay IS NULL GROUP BY ay`).all(ilk, saat.an + GUN).map((r) => [r.ay, { ...r }]));
    return servis.pano(UZMAN).aylar.map((a) => ({ ay: a.ay, ramakKala: m.get(a.ay)?.ramakKala ?? 0, isgBulgu: m.get(a.ay)?.isgBulgu ?? 0, besS: m.get(a.ay)?.besS ?? 0 }));
  };
  assert.deepEqual(servis.pano(UZMAN).aylar, dogrudan());
  // Yeni bildirim ve "aynı olay" birleştirmesi (sayımdan düşer)
  const a = servis.bildirimEkle(null, { tur: 'ramak_kala', kategori: 'kayma', bolge: 'TP', aciklama: 'Koridorda yağ lekesi vardı, kaydım.' });
  const ikinci = servis.bildirimEkle(null, { tur: 'ramak_kala', kategori: 'kayma', bolge: 'TP', aciklama: 'Aynı yağ lekesi, ben de kaydım.' });
  servis.bildirimIsle(UZMAN, a.id, { islem: 'kapat', not: 'Temizlendi, teşekkürler.' });
  const once = servis.pano(UZMAN).aylar.at(-1).ramakKala;
  servis.bildirimIsle(UZMAN, ikinci.id, { islem: 'ayni_olay', asil: a.id });
  assert.equal(servis.pano(UZMAN).aylar.at(-1).ramakKala, once - 1, 'aynı olay bir kez sayılır');
  assert.deepEqual(servis.pano(UZMAN).aylar, dogrudan());
  // Saat geri alınırsa (ileri tarihli satır) eski sorgu gibi yarından sonrası sayılmaz
  saat.an -= 3 * GUN;
  assert.deepEqual(servis.pano(UZMAN).aylar, dogrudan());
});

test('özet tablosu olmayan eski dosya açılınca sayım baştan kurulur', () => {
  const dosya = join(mkdtempSync(join(tmpdir(), 'buyuk-veri-')), 'k.db');
  const an = Date.parse('2026-12-17T10:00:00+03:00');
  let s = openStore(dosya);
  doldur(s, an, 300);
  const beklenen = s.db.prepare(`SELECT strftime('%Y-%m', (tarih + 10800000) / 1000, 'unixepoch') AS ay, count(*) AS n
    FROM bildirim WHERE ayni_olay IS NULL GROUP BY ay ORDER BY ay`).all().map((r) => ({ ...r }));
  // Önceki sürümün dosyası: özet tablosu ve tetikleyiciler yok
  for (const r of s.db.prepare("SELECT type, name FROM sqlite_master WHERE name LIKE 'bildirim_ay%' AND type IN ('trigger', 'table')").all()) s.db.exec(`DROP ${r.type} ${r.name}`);
  s.close();
  s = openStore(dosya);
  const ozet = s.db.prepare('SELECT ay, ramak_kala + isg_bulgu + bes_s AS n FROM bildirim_ay WHERE ramak_kala + isg_bulgu + bes_s > 0 ORDER BY ay').all().map((r) => ({ ...r }));
  assert.deepEqual(ozet, beklenen);
  s.close();
});
