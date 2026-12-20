// Demo alan yöneticisi: bellekte en çok acikEnCok(DEMO_MAX) alan açık tutulur. Yük testi (Aralık 2026, 100 eşzamanlı ziyaretçi)
// fazla alanı kapatırken o alanı az önce almış, gövdesini okuyan isteğin "database is not open" ile 500 aldığını gösterdi.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ACIK_TAVAN, acikEnCok, alanYoneticisi } from '../server/alanlar.js';
import { loadConfig } from '../server/config.js';

// Gece yük testi (20 Aralık 2026): bellekte tutulan alan sayısı sabit 100'dü, canlıda DEMO_MAX 200. 100'den çok etkin
// ziyaretçide her istek alanı diskten yeniden açıyordu. Canlıdaki (varsayılan ve örnek .env) DEMO_MAX alanın hepsi
// bellekte kalabilmeli.
test('bellekte tutulan alan sayısı canlı DEMO_MAX\'tan küçük olamaz', () => {
  const degerler = { varsayilan: loadConfig({ DATA_DIR: tmpdir() }).demoMax };
  for (const f of ['.env.example', 'kurulum/.env.ornek']) {
    const m = /^DEMO_MAX=(\d+)/m.exec(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
    if (m) degerler[f] = Number(m[1]);
  }
  for (const [kaynak, demoMax] of Object.entries(degerler)) {
    assert.ok(demoMax <= ACIK_TAVAN, `${kaynak}: DEMO_MAX ${demoMax} bellek tavanını (${ACIK_TAVAN}) aşıyor; tavanı ve kap sınırını birlikte büyüt`);
    assert.ok(acikEnCok(demoMax) - 1 >= demoMax, `${kaynak}: DEMO_MAX ${demoMax}, bellekte en çok ${acikEnCok(demoMax) - 1} demo alanı`);
  }
});

test('DEMO_MAX kadar alan ve vitrin açıkken hiçbir alan diskten yeniden açılmaz', () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'kalkan-alan-'));
  const demoMax = 200;
  let saat = Date.now();
  const alanlar = alanYoneticisi({ config: { dataDir, demoIpSaat: 1000, demoMax, demoSaat: 24 }, simdi: () => saat });
  try {
    alanlar.vitrin();
    const ilk = alanlar.olustur('ip');
    const ilkStore = alanlar.ac(ilk);
    for (let i = 1; i < demoMax; i++) { saat += 1; alanlar.olustur(`ip${i}`); }
    assert.equal(alanlar.acikSayisi(), demoMax + 1, 'bütün demo alanları ve vitrin bellekte');
    assert.equal(alanlar.ac(ilk), ilkStore, 'en eski alan kapatılıp diskten yeniden açılmadı');
  } finally {
    alanlar.kapat();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('fazla alan kapatılırken uçuştaki isteğin elindeki veritabanı açık kalır', () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'kalkan-alan-'));
  let saat = Date.now();
  // DEMO_MAX bellek tavanından büyük: açık alan sınırı (EN_COK) DEMO_MAX'tan küçük kalır, fazlası kapatılır
  const alanlar = alanYoneticisi({ config: { dataDir, demoIpSaat: 1000, demoMax: 1000, demoSaat: 24 }, simdi: () => saat });
  const EN_COK = acikEnCok(1000);
  try {
    const ilk = alanlar.olustur('ip');
    const yanit = new EventEmitter(); // HTTP yanıtı yerine
    const store = alanlar.ac(ilk, yanit); // istek alanı aldı, gövdeyi okumayı bekliyor
    const kimlikler = [];
    for (let i = 0; i < EN_COK + 5; i++) { saat += 1; kimlikler.push(alanlar.olustur(`ip${i}`)); } // bu sırada çok ziyaretçi daha geldi
    assert.ok(store.get('SELECT COUNT(*) n FROM bildirim').n >= 0, 'elindeki veritabanı kapanmamalı');
    assert.equal(alanlar.ac(ilk), store, 'kullanımdaki alan yeniden istenirse aynı bağlantı döner');
    assert.equal(alanlar.acikSayisi(), EN_COK, 'boşta alan varken sınır aşılmaz; kapatılan kullanımda olmayanlardan');
    yanit.emit('close');

    // Sınırdan fazla alan aynı anda kullanımdaysa hepsi açık kalır; istekler bitince sınıra iner.
    const yanitlar = kimlikler.map((id) => { const y = new EventEmitter(); alanlar.ac(id, y); return y; });
    assert.equal(alanlar.acikSayisi(), EN_COK + 5);
    for (const y of yanitlar) y.emit('close');
    assert.equal(alanlar.acikSayisi(), EN_COK, 'istekler bitince fazlası kapanır (bellek sınırlı kalır)');
  } finally {
    alanlar.kapat();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
