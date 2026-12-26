// Demo alanlarının açılış maliyeti ve bellek bütçesi (ortak yük testi, 24-25 Aralık 2026). Kalkan tek kipte p95 9 → 232 ms;
// profilde openStore işlemcinin %24'ü. Aynı desen Zimmet'te ölçüldü: aynı kod bir koşuda p95 24 ms, ötekinde 700 ms.
// İki neden: (1) her yeniden açılışta bütün şema ve göçler yeniden derleniyordu; (2) açık alanların SQLite sayfa
// önbellekleri dosyanın kopyasını tutup 384 MB kabı doldurunca demo dosyalarının sayfaları işletim sisteminin önbelleğinden
// düşüyor, yeniden açılan alan diskten 4 KB'lık ayrı okumalarla geliyor, olay döngüsü okuma bitene kadar duruyordu.
// İstek uzadıkça ziyaretçinin ardışık istekleri arasında alan önbellekten düşüyor, yeniden açılış artıyordu (geri besleme).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { acikEnCok, alanYoneticisi } from '../server/alanlar.js';
import { SEMA_OZETI, openStore } from '../server/store.js';

const ayar = (dataDir) => ({ dataDir, demoIpSaat: 1000, demoMax: 1000, demoSaat: 24 });

test('demo alanı okumayı işletim sisteminin önbelleğinden yapar; kurum dosyası varsayılan önbellekte', () => {
  const d = mkdtempSync(join(tmpdir(), 'kalkan-mmap-'));
  const alanlar = alanYoneticisi({ config: ayar(d) });
  const kurum = openStore(join(d, 'kurum.db'));
  try {
    const id = alanlar.olustur('ip');
    const demo = alanlar.ac(id);
    assert.equal(demo.db.prepare('PRAGMA journal_mode').get().journal_mode, 'truncate');
    assert.ok(demo.db.prepare('PRAGMA cache_size').get().cache_size >= -128, 'demo alanının kendi sayfa önbelleği küçük (≤128 KB)');
    assert.ok(demo.db.prepare('PRAGMA mmap_size').get().mmap_size >= 2 * statSync(join(d, 'demo', `${id}.db`)).size, 'demo alanı bellek eşlemesiyle okunur, büyümeye yer var');
    assert.equal(demo.db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1, 'şema atlansa da bağlantı ayarları her açılışta');
    assert.equal(kurum.db.prepare('PRAGMA mmap_size').get().mmap_size, 0, 'kurum dosyası mmap kullanmaz');
    assert.equal(kurum.db.prepare('PRAGMA cache_size').get().cache_size, -2000, 'kurum dosyası varsayılan önbellekte');
    assert.equal(demo.db.prepare('PRAGMA page_size').get().page_size, 1024, 'yeni demo dosyası 1 KB sayfalı (küçük dosya, az disk sayfası)');
    assert.equal(kurum.db.prepare('PRAGMA page_size').get().page_size, 4096, 'kurum dosyası varsayılan sayfa boyutunda');
  } finally { alanlar.kapat(); kurum.close(); rmSync(d, { recursive: true, force: true }); }
});

test('şeması güncel demo alanında şema ve göçler yeniden çalışmaz; sürümsüz dosyada çalışır', () => {
  const d = mkdtempSync(join(tmpdir(), 'kalkan-sema-'));
  try {
    const yol = join(d, 'a.db');
    openStore(yol, { gecici: true }).close();
    const ham = new DatabaseSync(yol);
    assert.equal(ham.prepare('PRAGMA user_version').get().user_version, SEMA_OZETI, 'kurulan şemanın özeti dosyada');
    ham.exec('DROP INDEX bildirim_istemci'); // şema yeniden çalışırsa geri gelir
    ham.close();
    openStore(yol, { gecici: true }).close();
    const dizinVar = () => { const h = new DatabaseSync(yol); const r = h.prepare("SELECT 1 FROM sqlite_master WHERE name = 'bildirim_istemci'").get(); h.close(); return !!r; };
    assert.equal(dizinVar(), false, 'özet aynıyken şema atlandı');
    const h = new DatabaseSync(yol); h.exec('PRAGMA user_version = 0'); h.close(); // eski sürümün dosyası
    openStore(yol, { gecici: true }).close();
    assert.equal(dizinVar(), true, 'özet yoksa şema ve göçler çalışır');
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('önbellek doluyken diskten açılan alan, az önce açıldığı için kapatılmaz; TANI sayaçları', () => {
  const d = mkdtempSync(join(tmpdir(), 'kalkan-alan-'));
  let saat = Date.now();
  const alanlar = alanYoneticisi({ config: ayar(d), simdi: () => saat });
  const EN_COK = acikEnCok(1000);
  try {
    const ilk = alanlar.olustur('ip');
    for (let i = 0; i < EN_COK; i++) { saat += 1; alanlar.olustur(`ip${i}`); } // ilk alan bellekten düşer
    alanlar.tani();
    saat += 1;
    const store = alanlar.ac(ilk); // sahipsiz: eski kodda kapatma son kullanımdan önce çalışıyor, alan hemen kapanıyordu
    assert.ok(store.get('SELECT COUNT(*) n FROM risk').n > 0, 'dönen veritabanı açık olmalı');
    assert.equal(alanlar.acikSayisi(), EN_COK, 'sınır korunur: yerine en eski boştaki kapandı');
    const y = new EventEmitter();
    alanlar.ac(ilk, y); y.emit('close'); // bellekten
    assert.deepEqual(alanlar.tani(), { acik: EN_COK, kullanimda: 0, istek: 2, yenidenAcilis: 1 });
    assert.deepEqual(alanlar.tani(), { acik: EN_COK, kullanimda: 0, istek: 0, yenidenAcilis: 0 });
  } finally { alanlar.kapat(); rmSync(d, { recursive: true, force: true }); }
});

// Bütçe: bellek tavanındaki (ACIK_TAVAN 200) açık alanlar kap sınırının (384 MB) en çok %40'ı; kalanı Node ve etkin alanların
// dosya sayfaları içindir. Ölçüm (Node 26, 25 Aralık 2026, uzman ve amir ekranları): alan başına ~0,44 MB. Kalkan'ın demo
// dosyası küçük (~200 KB), sayfa önbelleğinin payı ~0,04 MB; asıl kazanç şemanın atlanması (açılış 0,71 → 0,14 ms).
// Ölçüm ayrı süreçte (aynı süreçte serbest kalan bellek yeniden kullanılıp ölçümü sıfırlıyordu).
const ALAN_BASINA_MB = 0.5;
const KAP_MB = 384;
const OLCUM = `
  const { readFileSync } = await import('node:fs');
  const { alanYoneticisi } = await import(process.env.ALANLAR);
  const { servisOlustur } = await import(process.env.SERVIS);
  const anon = () => Number(/RssAnon:\\s+(\\d+)/.exec(readFileSync('/proc/self/status', 'utf8'))[1]) * 1024;
  const kimlikler = JSON.parse(process.env.KIMLIKLER);
  const alanlar = alanYoneticisi({ config: { dataDir: process.env.VERI, demoIpSaat: 1, demoMax: 1000, demoSaat: 24 } });
  const roller = [{ rol: 'uzman', kisi: 'K-ESAHIN', ad: 'Uzman', demo: true }, { rol: 'amir', kisi: 'K-SKARA', ad: 'Amir', demo: true }];
  const servisler = [];
  const ekranlar = (id) => {
    const store = alanlar.ac(id);
    if (process.env.VARSAYILAN) store.db.exec('PRAGMA cache_size = -2000; PRAGMA mmap_size = 0'); // karşılaştırma: SQLite varsayılanı
    const s = servisOlustur({ store, simdi: Date.now, demo: true });
    for (const o of roller) for (const e of ['pano', 'riskler', 'doflar', 'bildirimler', 'kontroller']) s[e](o);
    servisler.push(s);
  };
  for (const id of kimlikler.slice(0, 5)) ekranlar(id);
  gc(); gc();
  const once = anon();
  for (const id of kimlikler.slice(5)) ekranlar(id);
  gc(); gc();
  console.log(JSON.stringify({ alanBasinaMb: (anon() - once) / (kimlikler.length - 5) / 1048576 }));
`;

test('açık demo alanı başına bellek bütçeyi aşmaz (ekranlar açıldıktan sonra)', { skip: process.platform !== 'linux' && 'RssAnon yalnız Linux\'ta' }, () => {
  const d = mkdtempSync(join(tmpdir(), 'kalkan-butce-'));
  let saat = Date.now();
  const alanlar = alanYoneticisi({ config: ayar(d), simdi: () => saat });
  try {
    const kimlikler = [];
    for (let i = 0; i < 155; i++) { saat += 1; kimlikler.push(alanlar.olustur(`ip${i}`)); }
    alanlar.kapat();
    const olc = (varsayilan) => {
      const r = spawnSync(process.execPath, ['--expose-gc', '--disable-warning=ExperimentalWarning', '--input-type=module', '-e', OLCUM], {
        encoding: 'utf8',
        env: { ...process.env, VERI: d, KIMLIKLER: JSON.stringify(kimlikler), VARSAYILAN: varsayilan ? '1' : '', ALANLAR: new URL('../server/alanlar.js', import.meta.url).href, SERVIS: new URL('../server/servis.js', import.meta.url).href },
      });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(r.stdout.trim().split('\n').pop()).alanBasinaMb;
    };
    const alanBasina = olc(false), varsayilanda = olc(true);
    if (process.env.OLCUM) console.log('alan basina MB', alanBasina.toFixed(3), 'varsayilanda', varsayilanda.toFixed(3));
    assert.ok(alanBasina <= varsayilanda + 0.02, 'demo bağlantısı SQLite varsayılanından fazla bellek kullanmamalı');
    if (Number(process.versions.node.split('.')[0]) >= 26) assert.ok(alanBasina <= ALAN_BASINA_MB, `açık alan başına ${alanBasina.toFixed(2)} MB (bütçe ${ALAN_BASINA_MB} MB)`);
    assert.ok((acikEnCok(1000) - 1) * ALAN_BASINA_MB <= KAP_MB * 0.4, 'bellek tavanı × alan başına bütçe kap sınırının %40\'ını aşıyor');
    // Dosya sayfaları da bütçede (26 Aralık 2026 gece yük testi: 301 açık alanda anon 223 MB + dosya sayfaları 179 MB > 384 MB,
    // disk beklemesi %19). Açık alanların dosyaları işletim sisteminin önbelleğinde kalmalı: tavan × (alan belleği + dosya)
    // kap sınırının yarısını aşmaz; kalanı Node, bağlantılar ve yeni açılan alanlar içindir. Eski kodda (300 × (0,5 + 0,2) =
    // 210 MB > 192 MB) kırmızı.
    const dosyaMb = statSync(join(d, 'demo', `${kimlikler[0]}.db`)).size / 1048576;
    assert.ok((acikEnCok(1000) - 1) * (ALAN_BASINA_MB + dosyaMb) <= KAP_MB * 0.5,
      `bellek tavanı × (alan ${ALAN_BASINA_MB} MB + dosya ${dosyaMb.toFixed(2)} MB) kap sınırının yarısını aşıyor`);
  } finally { alanlar.kapat(); rmSync(d, { recursive: true, force: true }); }
});
