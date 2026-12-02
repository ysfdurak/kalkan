// Demo alan yöneticisi: bellekte en çok ACIK_EN_COK alan açık tutulur. Yük testi (Aralık 2026, 100 eşzamanlı ziyaretçi)
// fazla alanı kapatırken o alanı az önce almış, gövdesini okuyan isteğin "database is not open" ile 500 aldığını gösterdi.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ACIK_EN_COK, alanYoneticisi } from '../server/alanlar.js';

test('fazla alan kapatılırken uçuştaki isteğin elindeki veritabanı açık kalır', () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'kalkan-alan-'));
  let saat = Date.now();
  const alanlar = alanYoneticisi({ config: { dataDir, demoIpSaat: 1000, demoMax: 1000, demoSaat: 24 }, simdi: () => saat });
  try {
    const ilk = alanlar.olustur('ip');
    const yanit = new EventEmitter(); // HTTP yanıtı yerine
    const store = alanlar.ac(ilk, yanit); // istek alanı aldı, gövdeyi okumayı bekliyor
    const kimlikler = [];
    for (let i = 0; i < ACIK_EN_COK + 5; i++) { saat += 1; kimlikler.push(alanlar.olustur(`ip${i}`)); } // bu sırada çok ziyaretçi daha geldi
    assert.ok(store.get('SELECT COUNT(*) n FROM bildirim').n >= 0, 'elindeki veritabanı kapanmamalı');
    assert.equal(alanlar.ac(ilk), store, 'kullanımdaki alan yeniden istenirse aynı bağlantı döner');
    assert.equal(alanlar.acikSayisi(), ACIK_EN_COK, 'boşta alan varken sınır aşılmaz; kapatılan kullanımda olmayanlardan');
    yanit.emit('close');

    // Sınırdan fazla alan aynı anda kullanımdaysa hepsi açık kalır; istekler bitince sınıra iner.
    const yanitlar = kimlikler.map((id) => { const y = new EventEmitter(); alanlar.ac(id, y); return y; });
    assert.equal(alanlar.acikSayisi(), ACIK_EN_COK + 5);
    for (const y of yanitlar) y.emit('close');
    assert.equal(alanlar.acikSayisi(), ACIK_EN_COK, 'istekler bitince fazlası kapanır (bellek sınırlı kalır)');
  } finally {
    alanlar.kapat();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
