// Çok gözlü tarama (17 Aralık 2026): anonimlik, gün sınırı, puan düşürme ve doğrulama kuralları, bildirim sınırı.
// Zaman hep elle verilir: testler günün her saatinde aynı sonucu verir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { openStore } from '../server/store.js';
import { servisOlustur } from '../server/servis.js';
import { alaniDoldur } from '../src/cekirdek/uretici.js';
import { GUN } from '../src/cekirdek/kurallar.js';

const SAAT = 3_600_000;
const UZMAN = { rol: 'uzman', kisi: 'K-ESAHIN' };
const AMIR = { rol: 'amir', kisi: 'K-AKOC' };
const CALISAN = { rol: 'calisan', kisi: 'K-O01' };
const gun = (t) => new Date(t + 3 * SAAT).toISOString().slice(0, 10);

function alan(bas = '2026-12-17T01:30:00+03:00') {
  const saat = { an: Date.parse(bas) };
  const store = openStore(join(mkdtempSync(join(tmpdir(), 'kalkan-t18-')), 'a.db'));
  alaniDoldur(store, saat.an);
  return { store, saat, servis: servisOlustur({ store, simdi: () => saat.an }) };
}
const ramakKala = { tur: 'ramak_kala', kategori: 'kayma', bolge: 'TP', aciklama: 'Koridorda yağ lekesi vardı, kaydım.' };
const kod = (fn) => { try { fn(); } catch (e) { return e.kod; } return 'kabul'; };

// --- 1. Anonimlik ---------------------------------------------------------------------
test('T18-A1 anonim bildirimin göndereni hiçbir okuma ucunda ve tabloda yok (çalışan ve amir)', () => {
  const { store, servis } = alan();
  for (const [kim, ad] of [[CALISAN, 'Ali Yılmaz'], [AMIR, 'Ayşe Koç']]) {
    const r = servis.bildirimEkle(kim, { ...ramakKala, fotolar: ['zemin-atik'] });
    const satir = servis.denetimKaydi(UZMAN, { limit: 1 }).kayitlar[0];
    assert.equal(satir.nesne, r.id);
    assert.equal(satir.kim, 'Anonim bildiren');
    servis.bildirimIsle(UZMAN, r.id, { islem: 'bagla', risk: 'R-06', not: 'Riske bağlandı.' });
    const b = servis.riskDetay(UZMAN, 'R-06').bildirimler.find((x) => x.id === r.id);
    assert.ok(!JSON.stringify([b, servis.takip(r.takip)]).includes(ad));
    for (const [tablo, sutun] of [['denetim', 'nesne'], ['bildirim', 'id'], ['fotograf', 'sahip_id']]) {
      const metin = JSON.stringify(store.all(`SELECT * FROM ${tablo} WHERE ${sutun} = ?`, r.id));
      assert.ok(!metin.includes(kim.kisi), `${tablo}: ${kim.kisi}`);
    }
  }
  const adli = servis.bildirimEkle(CALISAN, { ...ramakKala, adimiYaz: true });
  assert.equal(servis.denetimKaydi(UZMAN, { limit: 1 }).kayitlar[0].kim, 'Ali Yılmaz', `${adli.id}: adını yazdıran görünür`);
});

test('T18-A2 eski sürümün denetime yazdığı ad, dosya açılınca silinir; adlı bildirim korunur', () => {
  const yol = join(mkdtempSync(join(tmpdir(), 'kalkan-t18-')), 'a.db');
  const s = openStore(yol);
  alaniDoldur(s, Date.parse('2026-12-17T01:30:00+03:00'));
  const anonim = s.get('SELECT id FROM bildirim WHERE bildiren IS NULL').id, adli = s.get('SELECT id FROM bildirim WHERE bildiren IS NOT NULL').id;
  s.denetim('K-AKOC', 'bildirim_eklendi', anonim, null);
  s.denetim('K-TOZTURK', 'bildirim_eklendi', adli, null);
  s.db.exec('PRAGMA user_version = 0');
  s.close();
  const y = openStore(yol);
  assert.equal(y.get("SELECT kim FROM denetim WHERE nesne = ? AND eylem = 'bildirim_eklendi'", anonim).kim, 'anonim');
  assert.equal(y.get("SELECT kim FROM denetim WHERE nesne = ? AND eylem = 'bildirim_eklendi'", adli).kim, 'K-TOZTURK');
  assert.equal(y.get("SELECT count(*) n FROM denetim WHERE eylem = 'anonimlik_duzeltmesi'").n, 1);
  y.close();
});

// --- 2. Gün sınırı ---------------------------------------------------------------------
test('T18-G1 bugün tarihli kontrol günün her saatinde sayılır; yarın tarihli hiçbir saatte girilemez', () => {
  for (let sa = 0; sa < 24; sa++) {
    const { servis, saat } = alan(`2026-12-17T${String(sa).padStart(2, '0')}:05:00+03:00`);
    const kontrol = (varlik, sonuc, tarih) => servis.kontrolEkle(AMIR, { varlik, sonuc, tarih, not: 'Fren tutmuyor' }).durum.durum;
    assert.equal(kontrol('FL-05', 'uygunsuz', gun(saat.an)), 'uygunsuz', `saat ${sa}`);
    assert.ok(servis.pano(UZMAN).oneriKuyrugu.some((r) => r.id === 'R-10'), `saat ${sa}: R-10 kuyrukta`);
    assert.equal(kontrol('FL-05', 'uygun', gun(saat.an)), 'zamaninda', `saat ${sa}: aynı gün sonra girilen geçerli`);
    assert.equal(kontrol('RAF-C', 'uygun', gun(saat.an)), 'zamaninda', `saat ${sa}`);
    assert.throws(() => kontrol('FL-05', 'uygun', gun(saat.an + GUN)), /gelecekte/, `saat ${sa}`);
  }
});

test('T18-G2 önlemin uygulama tarihi: bugün ve 90 gün öncesi geçerli, yarın ve 91 gün öncesi değil (her saatte)', () => {
  for (const sa of ['00', '11', '13', '23']) {
    for (const [fark, beklenen] of [[0, 'kabul'], [90, 'kabul'], [-1, 'kanitsiz_dusus'], [91, 'kanitsiz_dusus']]) {
      const { servis, saat } = alan(`2026-12-17T${sa}:30:00+03:00`);
      const onlem = { aciklama: 'Rampa 3 yaya bariyeri takıldı', tur: 'muhendislik', sorumlu: 'K-AKOC', uygulama: gun(saat.an - fark * GUN), fotolar: ['rampa-yaya'] };
      assert.equal(kod(() => servis.puanGuncelle(UZMAN, 'R-01', { o: 1, f: 6, s: 15, gerekce: 'Bariyer takıldı, yol ayrıldı', onlem })), beklenen, `saat ${sa}, ${fark} gün önce`);
    }
  }
});

test('T18-G3 uzman baktıktan sonra girilen uygunsuz kontrol ve sonradan bağlanan ramak kala yeniden kuyruğa düşer', () => {
  const { servis, saat } = alan('2026-12-17T09:00:00+03:00');
  const kuyrukta = (id) => servis.pano(UZMAN).oneriKuyrugu.some((r) => r.id === id);
  const uygunsuz = () => servis.kontrolEkle(AMIR, { varlik: 'FL-04', sonuc: 'uygunsuz', tarih: '2026-12-16', not: 'Direksiyon boşluğu' });
  uygunsuz();
  saat.an += SAAT;
  servis.gozdenGecir(UZMAN, 'R-10', { gerekce: 'FL-04 kontrolüne bakıldı.' });
  assert.ok(!kuyrukta('R-10'), 'görülen kanıt susar');
  saat.an += SAAT;
  uygunsuz();
  assert.ok(kuyrukta('R-10'), 'görülmeyen kanıt yeniden sorar');

  const idler = [1, 2, 3].map(() => servis.bildirimEkle(null, { ...ramakKala, kategori: 'ergonomi' }).id);
  saat.an += SAAT;
  servis.gozdenGecir(UZMAN, 'R-06', { gerekce: 'Üç aylık gözden geçirme yapıldı.' });
  saat.an += SAAT;
  for (const id of idler) servis.bildirimIsle(UZMAN, id, { islem: 'bagla', risk: 'R-06', not: 'Riske bağlandı.' });
  assert.ok(kuyrukta('R-06'));
});

// --- 3. Puan düşürme, kalıcılık, doğrulama ------------------------------------------------
test('T18-P1 dayandığı kontrol uygunsuz ya da süresi geçmişken puan düşmez; yeni uygun kontrolden sonra düşer', () => {
  const { servis, saat } = alan();
  const dof = servis.doflar(UZMAN).doflar.find((d) => d.risk === 'R-14');
  assert.ok(dof.uygunsuzKontroller?.some((k) => /Forklift 7/.test(k.ad)), 'onay ekranı uygunsuz kontrolü söyler');
  servis.dofDurum(UZMAN, dof.id, { durum: 'kapandi' });
  const dusur = () => servis.puanGuncelle(UZMAN, 'R-14', { o: 0.2, f: 6, s: 15, gerekce: 'Fren ve korna onarıldı', dof: dof.id });
  assert.equal(kod(dusur), 'kontrol_sorunlu');
  const onlem = { aciklama: 'Üst seviye palet düzeltildi', tur: 'muhendislik', sorumlu: 'K-AKOC', uygulama: gun(saat.an), fotolar: ['raf-darbe'] };
  assert.equal(kod(() => servis.puanGuncelle(UZMAN, 'R-04', { o: 0.5, f: 6, s: 15, gerekce: 'Paletler düzeltildi', onlem })), 'kontrol_sorunlu', 'raf C muayenesinin süresi geçti');
  assert.ok(servis.puanGuncelle(UZMAN, 'R-14', { o: 3, f: 6, s: 15, gerekce: 'Fren yine tutmadı, artış' }).yeniR > 90, 'artış serbest');
  servis.kontrolEkle(AMIR, { varlik: 'FL-07', sonuc: 'uygun', tarih: gun(saat.an), yapan: 'Ekol Muayene' });
  assert.equal(dusur().yon, 'dusus');
});

test('T18-P2 aynı DÖF ikinci kez, 90 günden eski DÖF hiç dayanak olmaz', () => {
  const { servis } = alan();
  const doflar = servis.doflar(UZMAN).doflar;
  const eski = doflar.find((d) => d.risk === 'R-09'), yeni = doflar.find((d) => d.risk === 'R-08');
  assert.equal(kod(() => servis.puanGuncelle(UZMAN, 'R-09', { o: 0.5, f: 6, s: 15, gerekce: 'Emniyet anahtarı var', dof: eski.id })), 'dayanak_eski');
  const g = { f: 3, s: 40, gerekce: 'Kablolar yenilendi, liste var', dof: yeni.id };
  assert.equal(servis.puanGuncelle(UZMAN, 'R-08', { ...g, o: 0.2 }).yon, 'dusus');
  assert.equal(kod(() => servis.puanGuncelle(UZMAN, 'R-08', { ...g, o: 0.2, f: 2 })), 'dayanak_kullanildi');
  assert.match(servis.riskDetay(UZMAN, 'R-08').doflar.find((d) => d.id === yeni.id).dayanakNedeni, /ikinci kez/);
});

test('T18-P3 kontrol hiyerarşisi uyarısı kayıttan önce gelir; okundu denmeden puan yazılmaz', () => {
  const { servis, saat } = alan();
  const g = { o: 1, f: 6, s: 15, gerekce: 'Yaya yeleği dağıtıldı', onlem: { aciklama: 'Yaya yeleği dağıtıldı herkese', tur: 'kkd', sorumlu: 'K-AKOC', uygulama: gun(saat.an), fotolar: ['rampa-yaya'] } };
  assert.equal(kod(() => servis.puanGuncelle(UZMAN, 'R-01', g)), 'uyari');
  assert.equal(servis.riskDetay(UZMAN, 'R-01').R, 270);
  assert.equal(servis.puanGuncelle(UZMAN, 'R-01', { ...g, uyariOkundu: true }).uyarilar.length, 1);
});

test('T18-D1 geri çevrilen ve yeniden açılan DÖF eski "sonra" fotoğrafıyla doğrulamaya gitmez', () => {
  const { servis, saat } = alan();
  const id = servis.doflar(UZMAN).doflar.find((d) => d.risk === 'R-14').id;
  const gonder = (fotolar) => kod(() => servis.dofDurum(AMIR, id, { durum: 'dogrulama', fotolar }));
  servis.dofDurum(UZMAN, id, { durum: 'yapiliyor', not: 'Muayene raporu yok' });
  assert.equal(gonder([]), 'foto_yok');
  assert.equal(gonder(['test-kaydi']), 'kabul');
  servis.dofDurum(UZMAN, id, { durum: 'kapandi' });
  saat.an += 2 * GUN;
  const b = servis.bildirimEkle(null, ramakKala).id;
  assert.equal(servis.bildirimIsle(UZMAN, b, { islem: 'bagla', risk: 'R-14', not: 'Riske bağlandı.' }).yenidenAcilanDof, id);
  assert.equal(gonder([]), 'foto_yok');
});

test('T18-D2 30. gün fotoğrafı erken eklenmez; yeniden açılıp kapanan DÖF yenisini ister', () => {
  const { servis, saat } = alan();
  const id = servis.doflar(UZMAN).doflar.find((d) => d.risk === 'R-14').id;
  const ekle = () => kod(() => servis.kalicilik(AMIR, id, { fotolar: ['test-kaydi'] }));
  servis.dofDurum(UZMAN, id, { durum: 'kapandi' });
  assert.equal(ekle(), 'kalicilik_erken');
  saat.an += 22 * GUN;
  assert.equal(ekle(), 'kalicilik_erken', '22. gün');
  saat.an += GUN;
  assert.equal(ekle(), 'kabul', '23. gün: beklenen günden 7 gün önce');
  const b = servis.bildirimEkle(null, ramakKala).id;
  servis.bildirimIsle(UZMAN, b, { islem: 'bagla', risk: 'R-14', not: 'Riske bağlandı.' });
  servis.dofDurum(AMIR, id, { durum: 'dogrulama', fotolar: ['test-kaydi'] });
  servis.dofDurum(UZMAN, id, { durum: 'kapandi' });
  assert.ok(servis.dofDetay(UZMAN, id).kalicilikBekliyor, 'ikinci kapanış kendi 30. gün fotoğrafını bekler');
});

test('T18-D3 DÖF yeniden açılması bildirimin yazıldığı güne bakar: kapanıştan önceki açmaz, geç bağlanan açar', () => {
  const { servis, saat } = alan();
  const id = servis.doflar(UZMAN).doflar.find((d) => d.risk === 'R-14').id;
  const once = servis.bildirimEkle(null, ramakKala).id;
  saat.an += SAAT;
  servis.dofDurum(UZMAN, id, { durum: 'kapandi' });
  saat.an += SAAT;
  const bagla = (b) => servis.bildirimIsle(UZMAN, b, { islem: 'bagla', risk: 'R-14', not: 'Riske bağlandı.' }).yenidenAcilanDof;
  assert.equal(bagla(once), null);
  saat.an += 29 * GUN;
  const sonra = servis.bildirimEkle(null, ramakKala).id;
  saat.an += 3 * GUN;
  assert.equal(bagla(sonra), id);
});

test('T18-D5 uzmanın elle yeniden açtığı DÖF bildirimle açılanla aynı izi bırakır; geri çevirme nedeni kartta ve denetimde', () => {
  const { servis } = alan();
  const id = servis.doflar(UZMAN).doflar.find((d) => d.risk === 'R-14').id;
  servis.dofDurum(UZMAN, id, { durum: 'yapiliyor', not: 'Korna testi eksik' });
  const kart = servis.pano(AMIR).doflar.find((d) => d.id === id);
  assert.deepEqual([kart.geriCevirme?.neden, kart.geriCevirme?.kim], ['Korna testi eksik', 'Elif Şahin']);
  assert.equal(servis.denetimKaydi(UZMAN, { limit: 1 }).kayitlar[0].ayrinti.not, 'Korna testi eksik');
  servis.dofDurum(AMIR, id, { durum: 'dogrulama', fotolar: ['test-kaydi'] });
  servis.dofDurum(UZMAN, id, { durum: 'kapandi' });
  servis.dofDurum(UZMAN, id, { durum: 'yapiliyor', not: 'Onarım tutmadı' });
  const d = servis.dofDetay(UZMAN, id);
  assert.deepEqual([d.kapanis, d.yenidenAcilma, d.geriCevirme], [null, 1, null]);
  const oneri = servis.riskDetay(UZMAN, 'R-14').oneriler.find((o) => o.tur === 'dof_geri');
  assert.match(oneri.mesaj, /Önlem tutmadı/, 'bu DÖF ile puan düşmemişti');
});

test('T18-E1 gecikmeli işareti yalnız bağlantısız bekleyende; dışa aktarma süzgeci ve geç kapanan gün sayısı', () => {
  const { servis, saat } = alan();
  const ayrinti = (ms) => { servis.bildirimEkle(null, { ...ramakKala, istemciId: `t18-kimlik-${ms}`, tarihMs: saat.an - ms }); return servis.denetimKaydi(UZMAN, { limit: 1 }).kayitlar[0].ayrinti; };
  assert.equal(ayrinti(800).gecikmeli, undefined);
  assert.equal(ayrinti(2 * SAAT).gecikmeli, true);
  const r = servis.disaRiskler(UZMAN, { bolge: 'SJ' });
  assert.deepEqual(r.satirlar.map((x) => x[0]).sort(), ['R-07', 'R-08']);
  const d = servis.disaDoflar(UZMAN), s = d.basliklar.indexOf('Geç kapandı (gün)');
  assert.equal(d.satirlar.find((x) => x[1] === 'R-08')[s], 13, 'termin 21. gün, kapanış 34. gün');
});

// --- 4. HTTP: sınır, fotoğraf, MCP, kanca ----------------------------------------------------
async function sunucu(env) {
  const config = loadConfig({ DATA_DIR: mkdtempSync(join(tmpdir(), 'kalkan-t18-')), APP_URL: 'http://127.0.0.1/', DAKIKALIK_ISTEK: '5000', DEMO_PER_IP_HOUR: '50', ...env });
  assert.deepEqual(config.errors, []);
  const giden = [];
  const app = createApp({ config, fetchFn: async (_u, o) => { giden.push(String(o.body)); return new Response(null, { status: 204 }); } });
  const srv = createServer(app.handle);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  /** Her tarayıcının kendi çerez kabı var; hepsi aynı IP'den gelir. */
  const tarayici = () => {
    const cerez = new Map();
    return async (yol, govde, ek = {}) => {
      const r = await fetch(`http://127.0.0.1:${srv.address().port}${yol}`, { method: govde === undefined ? 'GET' : 'POST', body: govde === undefined || govde instanceof Buffer ? govde : JSON.stringify(govde), headers: { cookie: [...cerez].map((x) => x.join('=')).join('; '), ...ek } });
      for (const c of r.headers.getSetCookie()) cerez.set(...c.split(';')[0].split(/=(.*)/s, 2));
      return { durum: r.status, veri: await r.json() };
    };
  };
  return { app, giden, tarayici, kapat: () => { srv.close(); app.kapat(); } };
}

test('T18-S1 demo: bir ziyaretçi kendi sınırını doldurur, aynı ağdaki öteki ilk bildirimini gönderir', async (t) => {
  const s = await sunucu({ SAATLIK_BILDIRIM: '3' });
  t.after(s.kapat);
  const ac = async () => { const b = s.tarayici(); await b('/api/demo', {}); await b('/api/rol', { rol: 'calisan' }); return b; };
  const a = await ac(), b = await ac();
  const durumlar = [];
  for (let i = 0; i < 4; i++) durumlar.push((await a('/api/bildirim', ramakKala)).durum);
  assert.deepEqual(durumlar, [201, 201, 201, 429]);
  assert.equal((await b('/api/bildirim', ramakKala)).durum, 201);
});

test('T18-S2 kurum: telefon ve ağ sınırı ayrı; çerezsiz istekler ağın yarısından fazlasını dolduramaz; eksik form sayılmaz', async (t) => {
  const s = await sunucu({ DEMO_MODE: 'false', BILDIRIM_KODU: 'depoqr2026', SAATLIK_BILDIRIM: '3', SAATLIK_BILDIRIM_AG: '10' });
  t.after(s.kapat);
  const g = { ...ramakKala, kod: 'depoqr2026' };
  const telefon = async () => { const b = s.tarayici(); await b('/api/oturum'); return b; };
  const a = await telefon(), b = await telefon();
  for (let i = 0; i < 5; i++) assert.equal((await a('/api/bildirim', { ...g, aciklama: 'kısa' })).durum, 400);
  for (const d of [201, 201, 201, 429]) assert.equal((await a('/api/bildirim', g)).durum, d);
  assert.equal((await b('/api/bildirim', g)).durum, 201, 'öteki telefon etkilenmez');
  let gecen = 0;
  for (let i = 0; i < 12; i++) gecen += (await s.tarayici()('/api/bildirim', g, { cookie: `kalkan_cihaz=uydurma${i}.imza` })).durum === 201;
  assert.equal(gecen, 5, 'çerezsiz ya da uydurma çerezli istekler payın yarısında durur');
  assert.equal((await b('/api/bildirim', g)).durum, 201, 'uygulamayı açmış telefon hâlâ gönderir');
  const c = await telefon();
  const son = []; for (let i = 0; i < 2; i++) son.push((await c('/api/bildirim', g)).durum);
  assert.deepEqual(son, [429, 429], 'ağ toplamı 10: kötüye kullanım sınırı kalır');
});

const jpeg = (ek) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x04, 0x01, 0x02]), Buffer.from(ek.padEnd(16, '.')), Buffer.from([0xff, 0xd9])]);
async function kurum(t, env = {}) {
  const s = await sunucu({ DEMO_MODE: 'false', BILDIRIM_KODU: 'depoqr2026', ...env });
  t.after(s.kapat);
  const db = s.app.kurumStore, ozet = s.app.parolaOzeti('cok-gizli-parola-1');
  for (const [e, ad, rol] of [['elif@firma.test', 'Elif Şahin', 'uzman'], ['ayse@firma.test', 'Ayşe Koç', 'amir']]) db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, 1)', e, ad, rol, e, ozet);
  const giris = async (eposta) => { const b = s.tarayici(); assert.equal((await b('/api/giris', { eposta, parola: 'cok-gizli-parola-1' })).durum, 200); return b; };
  return { ...s, db, uzman: await giris('elif@firma.test'), amir: await giris('ayse@firma.test') };
}

test('T18-A3 kurum: giriş yapmış amirin anonim bildirimi fotoğrafıyla gelir; adı kayıtta, kancada ve denetimde yok', async (t) => {
  const s = await kurum(t, { KANCA_URL: 'http://127.0.0.1:9/kanca', KANCA_SIRRI: 'k'.repeat(40) });
  const f = await s.amir('/api/fotograf', jpeg('bir'));
  assert.equal(f.durum, 201, JSON.stringify(f.veri));
  const r = await s.amir('/api/bildirim', { ...ramakKala, fotolar: [f.veri.id] });
  assert.equal(r.durum, 201);
  const b = (await s.uzman('/api/bildirimler?durum=yeni')).veri.bildirimler[0];
  assert.equal(b.bildiren, 'Anonim');
  assert.equal(b.fotolar.length, 1, 'fotoğraf bildirime bağlandı');
  for (let i = 0; i < 100 && !s.giden.length; i++) await new Promise((x) => setTimeout(x, 10));
  assert.equal(s.giden.length, 1, 'kanca olayı gitti');
  const denetim = (await s.uzman('/api/denetim')).veri.kayitlar.filter((k) => k.nesne === r.veri.id);
  assert.equal(denetim.length, 1);
  const hepsi = JSON.stringify([b, denetim, s.giden, s.db.all('SELECT * FROM bildirim'), s.db.all('SELECT * FROM fotograf')]);
  assert.doesNotMatch(hepsi, /Ayşe|ayse@/);
});

test('T18-D4 kurum: aynı fotoğraf dosyası bir DÖF\'te ikinci kez kanıt sayılmaz', async (t) => {
  const s = await kurum(t);
  await s.uzman('/api/riskler', { bolge: 'MK', tehlike: 'Rampa önü yaya geçişi', risk: 'Forklift çarpması', onlem: 'Zemin çizgisi', o: 3, f: 6, s: 15 });
  const d = (await s.uzman('/api/dof', { risk: 'R-01', aciklama: 'Kör nokta aynası takılacak.', onlemTuru: 'muhendislik', sorumlu: 'ayse@firma.test', termin: gun(Date.now() + 7 * GUN) })).veri.id;
  const gonder = async (icerik) => (await s.amir(`/api/dof/${d}/durum`, { durum: 'dogrulama', fotolar: [(await s.amir('/api/fotograf', jpeg(icerik))).veri.id] }));
  assert.equal((await gonder('ayna')).durum, 200);
  assert.equal((await s.uzman(`/api/dof/${d}/durum`, { durum: 'yapiliyor', not: 'Ayna yanlış yerde' })).durum, 200);
  const ayni = await gonder('ayna');
  assert.equal(ayni.veri.kod, 'foto_ayni', JSON.stringify(ayni.veri));
  assert.equal((await gonder('ayna yeni yerinde')).durum, 200);
});

test('T18-A4 MCP risk_detayi ve dof_detayi bildiren adını taşımaz', async (t) => {
  const s = await sunucu({ MCP_ENABLED: 'true', MCP_ANAHTARLARI: 'k'.repeat(40) });
  t.after(s.kapat);
  const b = s.tarayici(), bas = { authorization: `Bearer ${'k'.repeat(40)}`, accept: 'application/json, text/event-stream', 'content-type': 'application/json' };
  const cagir = async (name, args) => JSON.parse((await b('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, bas)).veri.result.content[0].text);
  for (const { id } of (await cagir('risk_kaydi', {})).riskler) for (const x of (await cagir('risk_detayi', { id })).bildirimler) assert.ok(!('bildiren' in x) && !('fotolar' in x), `${id} ${x.id}`);
  for (const { id } of (await cagir('dof_listesi', {})).doflar) { const k = (await cagir('dof_detayi', { id })).kaynak; assert.ok(!k || !('bildiren' in k), id); }
});
