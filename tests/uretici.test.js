// Sentetik veri: hikâyenin desenleri gerçekten veride mi, aynı tohum aynı veriyi mi veriyor, tutarlılık kuralları korunuyor mu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.js';
import { alaniDoldur } from '../src/cekirdek/uretici.js';
import { servisOlustur } from '../server/servis.js';
import { AYARLAR } from '../src/cekirdek/katalog.js';
import { GUN } from '../src/cekirdek/kurallar.js';

const SIMDI = Date.parse('2026-11-27T11:00:00+03:00');
function alan(simdi = SIMDI) {
  const store = openStore(join(mkdtempSync(join(tmpdir(), 'kalkan-')), 'a.db'));
  alaniDoldur(store, simdi);
  return { store, servis: servisOlustur({ store, simdi: () => simdi }) };
}
const MUDUR = { rol: 'mudur', kisi: 'K-NBOZKURT' };

test('hikâyenin altı deseni veride', () => {
  const { servis } = alan();
  const p = servis.pano(MUDUR);
  const oneri = Object.fromEntries(p.oneriKuyrugu.map((r) => [r.id, r.oneriler.map((o) => o.tur)]));
  assert.deepEqual(oneri['R-01'], ['mevzuat', 'olasilik'], 'A: Rampa 3 ramak kalaları: RD Yön. md. 12(2)(ç) ve eşik aşıldı');
  assert.deepEqual(oneri['R-05'], ['mevzuat', 'dof_geri'], 'B: kayma DÖF\'ü geri geldi (geri getiren ramak kala da gözden geçirme ister)');
  // Arka plan ramak kalalarına uzman baktı; yalnız son günlerde bağlanan ve henüz bakılmayan kalır.
  for (const [id, t] of Object.entries(oneri)) if (!['R-01', 'R-05'].includes(id)) assert.ok(!t.includes('mevzuat') || id === 'R-07', `${id}: beklenmeyen mevzuat önerisi`);
  assert.deepEqual(oneri['R-14'], ['kontrol'], 'D: FL-07 kontrolü uygunsuz');
  assert.ok(oneri['R-03'].includes('kontrol'), 'F: raf C muayenesi geçti');
  const doflar = servis.doflar(MUDUR).doflar;
  const r13 = doflar.find((d) => d.risk === 'R-13');
  assert.equal(r13.durum, 'kapandi', 'C: acil çıkış DÖF\'ü kapandı');
  assert.ok(r13.kalicilik, 'C: 30. gün fotoğrafı var');
  assert.ok(doflar.find((d) => d.risk === 'R-12').gecikti, 'E: söndürücü DÖF\'ünün termini geçti');
  assert.equal(doflar.find((d) => d.risk === 'R-14').durum, 'dogrulama');
  assert.ok(doflar.find((d) => d.risk === 'R-08').kalicilikBekliyor, 'G: 30. gün fotoğrafı bekleniyor');
  assert.equal(p.sayilar.gelen, 3, 'gelen kutusunda üç işlenmemiş bildirim');
  const r13Gecmis = servis.riskDetay({ rol: 'uzman', kisi: 'K-ESAHIN' }, 'R-13').gecmis.find((g) => g.tur === 'degisiklik');
  assert.ok(r13Gecmis.dof, 'puan düşüşü doğrulanmış DÖF\'e bağlı');
  assert.ok(r13Gecmis.yeni.R < r13Gecmis.eski.R);
});

test('aynı tohum aynı veriyi üretir', () => {
  const a = alan().store, b = alan().store;
  const ozet = (s) => s.all('SELECT tur, kategori, bolge, aciklama, tarih FROM bildirim ORDER BY id');
  assert.deepEqual(ozet(a), ozet(b));
});

test('tutarlılık: kapanmış DÖF\'ün izleme penceresinde bağlı bildirim yok', () => {
  for (const gun of [0, 3, 17]) {
    const { store } = alan(SIMDI - gun * GUN);
    for (const d of store.all("SELECT * FROM dof WHERE durum = 'kapandi'")) {
      const n = store.get('SELECT count(*) n FROM bildirim WHERE risk = ? AND tarih > ? AND tarih <= ?', d.risk, d.kapanis, d.kapanis + AYARLAR.dofGeriGun * GUN).n;
      assert.equal(n, 0, `${d.id} kapandıktan sonra ${n} bağlı bildirim var ama DÖF yeniden açılmamış (gün kayması ${gun})`);
    }
  }
});

test('hiçbir kayıt gelecekte değil; DÖF geçmişi sıralı', () => {
  const { store } = alan();
  assert.equal(store.get('SELECT count(*) n FROM bildirim WHERE tarih > ?', SIMDI).n, 0);
  assert.equal(store.get('SELECT count(*) n FROM kontrol WHERE tarih > ?', SIMDI).n, 0);
  assert.equal(store.get('SELECT count(*) n FROM dof_olay WHERE tarih > ?', SIMDI).n, 0);
  for (const d of store.all('SELECT id FROM dof')) {
    const olaylar = store.all('SELECT tarih FROM dof_olay WHERE dof = ? ORDER BY id', d.id).map((o) => o.tarih);
    assert.deepEqual(olaylar, [...olaylar].sort((a, b) => a - b), `${d.id} olayları zaman sırasında`);
  }
});
