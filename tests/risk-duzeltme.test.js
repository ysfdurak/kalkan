// KAL-07 (24 Aralık 2026): risk kaydının metni ve bölgesi düzeltilemiyor, kaldırılan makinenin riski kapatılamıyordu.
// Yetki yalnız İSG uzmanında, gerekçe zorunlu; eski değer ve kayıt silinmez.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AMIR, CALISAN, UZMAN, alan, kod, kurum, ramakKala } from './yardimci.mjs';
import { openStore } from '../server/store.js';
import { servisOlustur } from '../server/servis.js';

const MUDUR = { rol: 'mudur', kisi: 'K-NBOZKURT' }, NEDEN = 'Makine 12 Aralık\'ta söküldü';
const durum = (fn) => { try { fn(); } catch (e) { return e.durum; } return 200; };
/** Açık faaliyeti ve sorunlu kontrolü olmayan risk */
const sakin = (servis, kosul = () => true) => servis.riskler(UZMAN).riskler.find((r) => !r.acikDof && kosul(r) && servis.riskDetay(UZMAN, r.id).kontroller.every((k) => !['uygunsuz', 'gecti'].includes(k.durum.durum)));

test('metin ve bölge düzeltilir; eski değer, kişi ve gerekçe kartta durur; puan değişmez', () => {
  const { servis } = alan();
  const r = sakin(servis), bolge = servis.katalog().bolgeler.find((b) => b.kod !== r.bolge);
  servis.riskDuzelt(UZMAN, r.id, { tehlike: 'Forklift yolunda kör nokta', bolge: bolge.kod, gerekce: 'Yanlış bölge yazılmış' });
  const y = servis.riskDetay(UZMAN, r.id);
  assert.deepEqual([y.tehlike, y.bolge, y.risk, y.R, y.gecmis.length], ['Forklift yolunda kör nokta', bolge.kod, r.risk, r.R, servis.riskDetay(UZMAN, r.id).gecmis.length]);
  assert.deepEqual([y.duzeltmeler[0].eski, y.duzeltmeler[0].yeni], [{ bolge: r.bolgeAd, tehlike: r.tehlike }, { bolge: bolge.ad, tehlike: 'Forklift yolunda kör nokta' }]);
  const d = servis.denetimKaydi(UZMAN).kayitlar[0];
  assert.equal(d.eylem, 'risk_duzeltildi');
  assert.ok(d.ayrinti.degisen.includes(`Tehlike: "${r.tehlike}" → "Forklift yolunda kör nokta"`) && typeof d.ayrinti.degisen === 'string');
  assert.equal(durum(() => servis.riskDuzelt(UZMAN, r.id, { tehlike: 'Forklift yolunda kör nokta', gerekce: NEDEN })), 400, 'değişiklik yoksa yazılmaz');
  assert.equal(durum(() => servis.riskDuzelt(UZMAN, r.id, { tehlike: 'Yeni bir tehlike' })), 400, 'gerekçe zorunlu');
  assert.equal(durum(() => servis.riskDuzelt(UZMAN, r.id, { bolge: 'YOK', gerekce: NEDEN })), 400);
});

test('"artık geçerli değil": listeden, haritadan, panodan ve önerilerden çıkar; kartı, geçmişi ve Excel satırı durur; geri alınır', () => {
  const { servis } = alan();
  const r = sakin(servis), once = servis.riskler(UZMAN).riskler.length, gecmis = servis.riskDetay(UZMAN, r.id).gecmis.length;
  const sayi = (b) => servis.harita(UZMAN).bolgeler.find((x) => x.kod === b).riskSayisi, haritada = sayi(r.bolge);
  servis.riskGecerlilik(UZMAN, r.id, { gecerli: false, gerekce: NEDEN });
  const l = servis.riskler(UZMAN);
  assert.equal(l.riskler.length, once - 1);
  assert.deepEqual([l.gecersizler[0].id, l.gecersizler[0].gerekce], [r.id, NEDEN]);
  assert.equal(sayi(r.bolge), haritada - 1);
  const p = servis.pano(UZMAN);
  assert.ok(![...p.enYuksek, ...p.oneriKuyrugu].some((x) => x.id === r.id));
  assert.ok(!servis.kontroller(UZMAN).kontroller.some((k) => k.riskler.includes(r.id)));
  assert.equal(servis.riskDetay(UZMAN, r.id).gecmis.length, gecmis, 'puan geçmişi durur');
  const csv = servis.disaRiskler(UZMAN), satir = csv.satirlar.find((x) => x[0] === r.id);
  assert.equal(satir[csv.basliklar.indexOf('Durum')], 'Artık geçerli değil');
  // Üzerinde işlem yapılmaz
  const amir = servis.katalog().amirler[0].kod, gerekce = 'Yeniden değerlendirildi, uygun';
  const b = servis.bildirimEkle(CALISAN, ramakKala).id;
  for (const fn of [() => servis.gozdenGecir(UZMAN, r.id, { gerekce }), () => servis.puanGuncelle(UZMAN, r.id, { o: 10, f: 10, s: 100, gerekce }),
    () => servis.dofAc(UZMAN, { risk: r.id, aciklama: 'Bariyer takılacak buraya', onlemTuru: 'muhendislik', sorumlu: amir, termin: '2026-12-30' }),
    () => servis.bildirimIsle(UZMAN, b, { islem: 'bagla', risk: r.id, not: gerekce }), () => servis.riskDuzelt(UZMAN, r.id, { tehlike: 'Başka tehlike', gerekce })]) assert.equal(kod(fn), 'gecersiz');
  assert.equal(durum(() => servis.riskGecerlilik(UZMAN, r.id, { gecerli: false, gerekce: NEDEN })), 409);
  servis.riskGecerlilik(UZMAN, r.id, { gecerli: true, gerekce: 'Makine yeniden kuruldu' });
  assert.equal(servis.riskler(UZMAN).riskler.length, once);
  assert.deepEqual(servis.riskDetay(UZMAN, r.id).duzeltmeler.map((x) => x.islem), ['gecerli', 'gecersiz']);
});

test('açık faaliyeti olan risk işaretlenmez; uygunsuz kontrol varken bölge değiştirerek puan kilidi aşılmaz', () => {
  const { servis } = alan();
  const acik = servis.riskler(UZMAN).riskler.find((r) => r.acikDof);
  assert.equal(kod(() => servis.riskGecerlilik(UZMAN, acik.id, { gecerli: false, gerekce: NEDEN })), 'acik_dof');
  const kilitli = servis.riskler(UZMAN).riskler.find((r) => servis.riskDetay(UZMAN, r.id).kontroller.some((k) => ['uygunsuz', 'gecti'].includes(k.durum.durum)));
  const baska = servis.katalog().bolgeler.find((b) => b.kod !== kilitli.bolge).kod;
  assert.equal(kod(() => servis.riskDuzelt(UZMAN, kilitli.id, { bolge: baska, gerekce: NEDEN })), 'kontrol');
  servis.riskDuzelt(UZMAN, kilitli.id, { tehlike: 'Raf dikmesi hasarlı olabilir', gerekce: NEDEN });
  assert.equal(servis.riskDetay(UZMAN, kilitli.id).bolge, kilitli.bolge, 'metin düzeltmesi serbest');
});

test('yetki: amir, müdür ve çalışan 403 alır; girişsiz istek reddedilir', async (t) => {
  const { servis } = alan(), r = sakin(servis);
  for (const kim of [AMIR, MUDUR, CALISAN]) {
    assert.equal(durum(() => servis.riskDuzelt(kim, r.id, { tehlike: 'Değişti mi acaba', gerekce: NEDEN })), 403, kim.rol);
    assert.equal(durum(() => servis.riskGecerlilik(kim, r.id, { gecerli: false, gerekce: NEDEN })), 403, kim.rol);
  }
  const s = await kurum(t);
  const id = (await s.uzman('/api/riskler', { bolge: 'TP', tehlike: 'Eski streç makinesi', risk: 'El sıkışması', onlem: 'Koruyucu', o: 1, f: 3, s: 7 })).veri.id;
  assert.equal((await s.tarayici()(`/api/riskler/${id}/gecerlilik`, { gecerli: false, gerekce: NEDEN })).durum, 401);
  assert.equal((await s.amir(`/api/riskler/${id}/duzelt`, { tehlike: 'Değişti mi acaba', gerekce: NEDEN })).durum, 403);
  assert.equal((await s.uzman(`/api/riskler/${id}/duzelt`, { tehlike: 'Streç sarma makinesi', gerekce: NEDEN })).durum, 200);
  assert.equal((await s.uzman(`/api/riskler/${id}/gecerlilik`, { gecerli: false, gerekce: NEDEN })).durum, 200);
  assert.equal((await s.uzman('/api/riskler')).veri.gecersizler.length, 1);
});

test('eski veritabanı açılınca sütun eklenir, riskler geçerli kalır', () => {
  const db = join(mkdtempSync(join(tmpdir(), 'kalkan-rd-')), 'k.db');
  copyFileSync(new URL('./veri/surum-0.2.0.db', import.meta.url).pathname, db);
  const servis = servisOlustur({ store: openStore(db), simdi: Date.now });
  const l = servis.riskler(UZMAN);
  assert.ok(l.riskler.length > 0 && l.gecersizler.length === 0);
});
