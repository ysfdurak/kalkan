// Portföy denetimi E paketi (24 Aralık 2026): KAL-02 kullanım dışı ekipman, KAL-03 DÖF termini ve iptali, KAL-04 raporlu kontrol.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../server/store.js';
import { AMIR, UZMAN, alan, gun, kod } from './yardimci.mjs';

const GUN = 86_400_000;

test('KAL-04: raf, forklift ve elektrikte "uygun" için yapan ve rapor no zorunlu; uygunsuz beklemez, yangın tüpü istemez', () => {
  const { servis, store, saat } = alan();
  const bugun = gun(saat.an);
  for (const varlik of ['FL-07', 'RAF-A', 'EP-01']) {
    for (const ek of [{}, { yapan: 'Ekol Muayene' }, { raporNo: 'KE-9' }]) assert.equal(kod(() => servis.kontrolEkle(AMIR, { varlik, sonuc: 'uygun', tarih: bugun, not: 'onarıldı, denendi', ...ek })) === 'kabul', false, `${varlik} ${JSON.stringify(ek)}`);
  }
  servis.kontrolEkle(AMIR, { varlik: 'FL-01', sonuc: 'uygunsuz', tarih: bugun, not: 'Fren tutmuyor' });
  servis.kontrolEkle(AMIR, { varlik: 'YT-01', sonuc: 'uygun', tarih: bugun });
  const r = servis.kontrolEkle(AMIR, { varlik: 'FL-02', sonuc: 'uygun', tarih: bugun, yapan: 'Ekol Muayene', raporNo: 'KE-2026-118' });
  assert.equal(r.durum.son.rapor_no, 'KE-2026-118');
  assert.equal(store.get("SELECT count(*) n FROM kontrol WHERE tur != 'yangin' AND sonuc != 'uygunsuz' AND rapor_no IS NULL").n, 0, 'demo verisi de kurala uyar');
});

test('KAL-02: hurdaya çıkan ekipman periyottan ve puan kilidinden çıkar, geçmişi kalır; yalnız uzman, gerekçeyle, geri alınabilir', () => {
  const { servis, saat } = alan();
  const once = servis.kontroller(UZMAN).kontroller, sorun = servis.pano(UZMAN).sayilar.kontrolSorun;
  const fl7 = once.find((k) => k.varlik === 'FL-07');
  assert.equal(fl7.durum.durum, 'uygunsuz'); assert.ok(fl7.riskler.length);
  assert.notEqual(kod(() => servis.varlikDurumDegistir(AMIR, { varlik: 'FL-07', kullanimDisi: true, gerekce: 'Hurdaya ayrıldı' })), 'kabul');
  assert.notEqual(kod(() => servis.varlikDurumDegistir(UZMAN, { varlik: 'FL-07', kullanimDisi: true, gerekce: '' })), 'kabul');
  servis.varlikDurumDegistir(UZMAN, { varlik: 'FL-07', kullanimDisi: true, gerekce: 'Hurdaya ayrıldı' });
  const sonra = servis.kontroller(UZMAN);
  assert.ok(!sonra.kontroller.some((k) => k.varlik === 'FL-07'));
  assert.deepEqual(sonra.kullanimDisi.map((k) => [k.varlik, k.gerekce]), [['FL-07', 'Hurdaya ayrıldı']]);
  assert.equal(servis.pano(UZMAN).sayilar.kontrolSorun, sorun - 1);
  for (const id of fl7.riskler) assert.ok(!servis.riskDetay(UZMAN, id).kontroller.some((k) => k.varlik === 'FL-07'), id);
  assert.notEqual(kod(() => servis.kontrolEkle(AMIR, { varlik: 'FL-07', sonuc: 'uygun', tarih: gun(saat.an), yapan: 'Ekol', raporNo: 'KE-1', not: 'onarıldı' })), 'kabul');
  servis.varlikDurumDegistir(UZMAN, { varlik: 'FL-07', kullanimDisi: false, gerekce: 'Onarılıp döndü' });
  assert.equal(servis.kontroller(UZMAN).kontroller.find((k) => k.varlik === 'FL-07').durum.durum, 'uygunsuz', 'geçmişi duruyor');
});

test('KAL-03: termin gerekçeyle uzar, gecikme düşer, ilk termin ve uzatma sayısı görünür', () => {
  const { servis, saat } = alan();
  const risk = servis.riskler(UZMAN).riskler.at(-1).id, sorumlu = AMIR.kisi;
  const { id } = servis.dofAc(UZMAN, { risk, aciklama: 'Rampa kenarı bariyeri değişecek', onlemTuru: 'muhendislik', sorumlu, termin: gun(saat.an + 5 * GUN) });
  saat.an += 9 * GUN;
  assert.equal(servis.dofDetay(UZMAN, id).gecikti, true);
  const yeni = gun(saat.an + 20 * GUN);
  assert.notEqual(kod(() => servis.dofTermin(AMIR, id, { termin: yeni, gerekce: 'Yedek parça gecikti' })), 'kabul', 'amir kendi terminini uzatamaz');
  assert.notEqual(kod(() => servis.dofTermin(UZMAN, id, { termin: yeni, gerekce: 'x' })), 'kabul', 'gerekçesiz olmaz');
  assert.notEqual(kod(() => servis.dofTermin(UZMAN, id, { termin: gun(saat.an - GUN), gerekce: 'Yedek parça gecikti' })), 'kabul', 'geçmiş gün olmaz');
  servis.dofTermin(UZMAN, id, { termin: yeni, gerekce: 'Yedek parça gecikti' });
  servis.dofTermin(UZMAN, id, { termin: gun(saat.an + 25 * GUN), gerekce: 'Tedarikçi yeniden erteledi' });
  const d = servis.dofDetay(UZMAN, id);
  assert.equal(d.gecikti, false); assert.equal(d.uzatma, 2);
  assert.equal(gun(d.ilkTermin), gun(saat.an - 4 * GUN), 'ilk termin ilk uzatmadan önceki gün');
  assert.equal(d.olaylar.filter((o) => o.tur === 'termin' && /Yedek parça|Tedarikçi/.test(o.not)).length, 2);
});

test('KAL-03: iptal gerekçeyle, yalnız uzman; açık ve geciken sayılmaz, puana dayanak olmaz, geri alınabilir', () => {
  const { servis, saat } = alan();
  const r = servis.riskler(UZMAN).riskler.find((x) => x.f > 0.5 && !x.acikDof);
  const { id } = servis.dofAc(UZMAN, { risk: r.id, aciklama: 'Yanlış riske açılan faaliyet', onlemTuru: 'muhendislik', sorumlu: AMIR.kisi, termin: gun(saat.an + 3 * GUN) });
  assert.notEqual(kod(() => servis.dofIptal(AMIR, id, { gerekce: 'Yanlış açıldı, D-004 var' })), 'kabul');
  assert.notEqual(kod(() => servis.dofIptal(UZMAN, id, {})), 'kabul');
  servis.dofIptal(UZMAN, id, { gerekce: 'Yanlış açıldı, D-004 var' });
  saat.an += 10 * GUN;
  const d = servis.dofDetay(UZMAN, id);
  assert.deepEqual([d.durum, d.durumAd, d.gecikti, d.kalicilikBekliyor], ['iptal', 'İptal edildi', false, false]);
  assert.equal(servis.riskler(UZMAN).riskler.find((x) => x.id === r.id).acikDof, 0);
  assert.deepEqual(servis.doflar(UZMAN, { durum: 'iptal' }).doflar.map((x) => x.id), [id]);
  assert.ok(!servis.doflar(UZMAN, { durum: 'kapandi' }).doflar.some((x) => x.id === id));
  assert.ok(!servis.pano(UZMAN).doflar.some((x) => x.id === id));
  assert.equal(kod(() => servis.puanGuncelle(UZMAN, r.id, { o: 0.1, f: r.f, s: r.s, gerekce: 'DÖF ile risk azaldı', dof: id, uyariOkundu: true, ekip: [{ rol: 'isveren', ad: 'Nihat Bozkurt' }, { rol: 'isg_uzmani', ad: 'Elif' }] })) === 'kabul', false, 'iptal dayanak olmaz');
  servis.dofDurum(UZMAN, id, { durum: 'yapiliyor' });
  const g = servis.dofDetay(UZMAN, id);
  assert.deepEqual([g.durum, g.kapanis, g.yenidenAcilma], ['yapiliyor', null, 0], 'yanlış iptal geri alınır, "yeniden açıldı" sayılmaz');
});

test('eski kurum dosyası (0.6.7) açılınca yeni sütunlar eklenir, DÖF ve kontroller aynı kalır', () => {
  const dosya = join(mkdtempSync(join(tmpdir(), 'kalkan-24-')), 'k.db');
  openStore(dosya).close();
  const db = new DatabaseSync(dosya);
  for (const [t, c] of [['dof', 'ilk_termin'], ['dof', 'uzatma'], ['dof', 'iptal'], ['kontrol', 'rapor_no']]) db.exec(`ALTER TABLE ${t} DROP COLUMN ${c}`);
  db.exec("INSERT INTO risk (id, bolge, tehlike, risk, onlem, o, f, s, olusturma) VALUES ('R-01','MK','a','b','c',1,1,1,1)");
  db.exec("INSERT INTO dof (id, risk, aciklama, sorumlu, termin, durum, olusturma) VALUES ('D-001','R-01','iş','K-1',1,'acik',1)");
  db.close();
  const s = openStore(dosya);
  assert.deepEqual({ ...s.get("SELECT durum, uzatma, iptal, ilk_termin FROM dof WHERE id = 'D-001'") }, { durum: 'acik', uzatma: 0, iptal: null, ilk_termin: null });
  s.close();
});
