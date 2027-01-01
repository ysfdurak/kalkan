// 1 Ocak 2027: bayat ekrandan puan, yanıtı kaybolan kayıt ve sekmede kalan eski hesap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AMIR, UZMAN, alan, gun, kod, kurum } from './yardimci.mjs';

const GEREKCE = 'Maruziyet azaldı, vardiya sayısı düştü';
const yeniRisk = { bolge: 'TP', tehlike: 'Kaygan zemin deneme', risk: 'Düşme ve kırık', onlem: 'Uyarı levhası', o: 6, f: 6, s: 15 };

test('puan: ekranda görülen eski puan kayıttakinden farklıysa durur, güncel puanı söyler; göndermeyen eski istemci çalışır', () => {
  const { servis } = alan();
  const id = servis.riskEkle(UZMAN, yeniRisk).id, gorulen = { o: 6, f: 6, s: 15 };
  const am = servis.katalog().amirler[0].kod, saha = servis.katalog().sahneler[0].kod;
  // İlk sekme kanıtla 540 → 45
  const onlem = { aciklama: 'Zemine epoksi kaplama yapıldı', sorumlu: am, uygulama: '2026-12-16', fotolar: [saha], tur: 'muhendislik' };
  servis.puanGuncelle(UZMAN, id, { o: 1, f: 3, s: 15, gerekce: 'Kaymaz zemin kaplandı', onlem, uyariOkundu: true, gorulen });
  // İkinci sekme hâlâ 540 gösteriyor; 6 × 3 × 15 = 270 onun için düşüş, gerçekte artış
  for (const fn of [() => servis.puanGuncelle(UZMAN, id, { o: 6, f: 3, s: 15, gerekce: GEREKCE, gorulen }), () => servis.gozdenGecir(UZMAN, id, { gerekce: GEREKCE, gorulen })]) {
    assert.throws(fn, (e) => e.kod === 'puan_degisti' && e.durum === 409 && e.ayrinti.R === 45 && /= 45/.test(e.message));
  }
  assert.deepEqual([servis.riskDetay(UZMAN, id).R, servis.riskDetay(UZMAN, id).gecmis.length], [45, 2]);
  assert.equal(servis.puanGuncelle(UZMAN, id, { o: 3, f: 3, s: 15, gerekce: GEREKCE, gorulen: { o: 1, f: 3, s: 15 } }).yeniR, 135);
  assert.equal(servis.puanGuncelle(UZMAN, id, { o: 6, f: 3, s: 15, gerekce: GEREKCE }).yeniR, 270, 'eski istemci');
});

test('puan: kesirli basamakta (0,5) aynı ekran durdurulmaz', () => {
  const { servis } = alan();
  const id = servis.riskEkle(UZMAN, { ...yeniRisk, o: 0.5, f: 0.5 }).id;
  assert.equal(servis.puanGuncelle(UZMAN, id, { o: 1, f: 0.5, s: 15, gerekce: GEREKCE, gorulen: { o: 0.5, f: 0.5, s: 15 } }).yeniR, 7.5);
});

test('aynı istemciId ile DÖF, risk ve kontrol bir kez yazılır; kimliksiz ya da başka kimlikli kayıt ayrıdır', () => {
  const { servis, saat } = alan();
  const say = { dof: () => servis.doflar(UZMAN).doflar.length, risk: () => servis.riskler(UZMAN).riskler.length };
  const risk = servis.riskEkle(UZMAN, { ...yeniRisk, istemciId: 'risk-deneme-1' });
  const r0 = say.risk();
  assert.deepEqual(servis.riskEkle(UZMAN, { ...yeniRisk, istemciId: 'risk-deneme-1' }), { ...risk, tekrar: true });
  assert.equal(say.risk(), r0);
  const dof = { risk: risk.id, aciklama: 'Zemine kaymaz bant yapıştırılacak', onlemTuru: 'muhendislik', sorumlu: servis.katalog().amirler[0].kod, termin: gun(saat.an + 5 * 86_400_000) };
  const ilk = servis.dofAc(UZMAN, { ...dof, istemciId: 'dof-deneme-01' }), d0 = say.dof();
  const tekrar = servis.dofAc(UZMAN, { ...dof, istemciId: 'dof-deneme-01' });
  assert.deepEqual([tekrar.id, tekrar.tekrar, say.dof()], [ilk.id, true, d0]);
  assert.notEqual(servis.dofAc(UZMAN, { ...dof, istemciId: 'dof-deneme-02' }).id, ilk.id);
  assert.notEqual(servis.dofAc(UZMAN, dof).id, servis.dofAc(UZMAN, dof).id, 'eski istemci kimlik göndermez');
  const v = servis.kontroller(UZMAN).kontroller.find((k) => k.durum.durum !== 'uygunsuz');
  const k = { varlik: v.varlik, tarih: gun(saat.an), sonuc: 'uygunsuz', not: 'Fren tutmuyor', istemciId: 'kontrol-deneme-1' };
  const k1 = servis.kontrolEkle(AMIR, k), k2 = servis.kontrolEkle(AMIR, k);
  assert.deepEqual([k2.id, k2.tekrar, k2.durum.durum], [k1.id, true, 'uygunsuz']);
  assert.equal(kod(() => servis.dofAc(UZMAN, { ...dof, istemciId: '<b>' })), 'kural');
});

test('kurum: sekmede kalan eski hesap adına yazılmaz (409); başlık göndermeyen istemci ve bildirim etkilenmez', async (t) => {
  const s = await kurum(t);
  const baslik = (e) => ({ 'x-hesap': encodeURIComponent(e) });
  const r = await s.uzman('/api/riskler', yeniRisk, baslik('ayse@firma.test'));
  assert.deepEqual([r.durum, r.veri.kod], [409, 'hesap_degisti']);
  assert.match(r.veri.hata, /Elif Şahin/);
  assert.equal((await s.uzman('/api/riskler')).veri.riskler.length, 0);
  assert.equal((await s.uzman('/api/riskler', undefined, baslik('ayse@firma.test'))).durum, 409, 'okuma da durur: ekran yenilenir');
  assert.equal((await s.uzman('/api/riskler', yeniRisk, baslik('elif@firma.test'))).durum, 201);
  assert.equal((await s.uzman('/api/riskler', yeniRisk)).durum, 201);
  const b = { tur: 'ramak_kala', kategori: 'kayma', bolge: 'TP', aciklama: 'Koridorda yağ lekesi vardı, kaydım.', kod: 'depoqr2026' };
  assert.equal((await s.uzman('/api/bildirim', b, baslik('ayse@firma.test'))).durum, 201, 'bildirimin kendi "yazan" denetimi var');
  assert.equal((await s.tarayici()('/api/riskler', yeniRisk, baslik('ayse@firma.test'))).veri.kod, 'giris');
});

test('risk metni: yalnız değişen alanı gönderen iki sekmenin düzeltmesi de durur; görünmez karakter metin sayılmaz', () => {
  const { servis } = alan();
  const id = servis.riskEkle(UZMAN, yeniRisk).id, gerekce = 'Yazım yanlışı düzeltildi';
  servis.riskDuzelt(UZMAN, id, { tehlike: 'Yağ sızıntısı olan zemin', gerekce });
  servis.riskDuzelt(UZMAN, id, { risk: 'Düşme, kırık ve kesik', gerekce });
  const r = servis.riskDetay(UZMAN, id);
  assert.deepEqual([r.tehlike, r.risk, r.bolge], ['Yağ sızıntısı olan zemin', 'Düşme, kırık ve kesik', 'TP']);
  assert.throws(() => servis.riskDuzelt(UZMAN, id, { tehlike: '\u200b'.repeat(8), gerekce }), /en az 5 karakter/);
});
