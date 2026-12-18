// Tarama 18'in yeniden denetimi (N1-N11): ilk düzeltmelerin kapatmadığı yollar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.js';
import { fotoTemizle } from '../server/foto.js';
import { GUN } from '../src/cekirdek/kurallar.js';
import { AMIR, SAAT, UZMAN, alan, gun, jpeg, kurum, ramakKala, sunucu } from './yardimci.mjs';

const QR = { DEMO_MODE: 'false', BILDIRIM_KODU: 'depoqr2026' };
const RISK = { bolge: 'MK', tehlike: 'Rampa önü yaya geçişi', risk: 'Forklift çarpması', onlem: 'Zemin çizgisi', o: 3, f: 6, s: 15 };
const dofAc = async (s) => (await s.uzman('/api/dof', { risk: 'R-01', aciklama: 'Kör nokta aynası takılacak.', onlemTuru: 'muhendislik', sorumlu: 'ayse@firma.test', termin: gun(Date.now() + 7 * GUN) })).veri.id;
const yukle = async (kim, icerik) => (await kim('/api/fotograf', jpeg(icerik))).veri.id;

test('T18Y-N1 eşzamanlı, gövdesi geç gelen yüklemeler fotoğraf sınırını aşamaz; yarıda kesilen ve bozuk yükleme sınırdan yemez', async (t) => {
  const s = await sunucu({ ...QR, SAATLIK_BILDIRIM: '1', SAATLIK_BILDIRIM_AG: '20' }); // ağda 60 fotoğraf, çerezsiz pay 30
  t.after(s.kapat);
  const yolla = (govde, { kes = false } = {}) => new Promise((ok) => {
    const r = request(`${s.adres}/api/fotograf?kod=depoqr2026`, { method: 'POST', headers: { 'content-length': govde.length } }, (c) => { c.resume(); ok(c.statusCode); });
    r.on('error', () => ok(0));
    r.write(govde.subarray(0, 4));
    setTimeout(() => (kes ? r.destroy() : r.end(govde.subarray(4))), 250);
  });
  await Promise.all(Array.from({ length: 20 }, () => yolla(jpeg('yarım'), { kes: true })));
  await Promise.all(Array.from({ length: 20 }, () => yolla(Buffer.alloc(40, 1))));
  await new Promise((r) => setTimeout(r, 100));
  const d = await Promise.all(Array.from({ length: 60 }, (_, i) => yolla(jpeg(`foto ${i}`))));
  assert.deepEqual([d.filter((x) => x === 201).length, d.filter((x) => x === 429).length], [30, 30]);
});

test('T18Y-N2 kurumda hazır çizim kodu fotoğraf yerine geçmez (doğrulama, önlem, 30. gün)', async (t) => {
  const s = await kurum(t);
  await s.uzman('/api/riskler', RISK);
  const d = await dofAc(s);
  const sahne = { fotolar: ['zemin-atik'] };
  assert.equal((await s.amir(`/api/dof/${d}/durum`, { durum: 'dogrulama', ...sahne })).veri.kod, 'foto_yok');
  const onlem = { aciklama: 'Yaya bariyeri takıldı', tur: 'muhendislik', sorumlu: 'ayse@firma.test', uygulama: gun(Date.now()), ...sahne };
  assert.equal((await s.uzman('/api/riskler/R-01/puan', { o: 1, f: 6, s: 15, gerekce: 'Bariyer takıldı, yol ayrıldı', onlem })).durum, 400);
  assert.equal((await s.amir(`/api/dof/${d}/durum`, { durum: 'dogrulama', fotolar: [await yukle(s.amir, 'ayna')] })).durum, 200);
  assert.equal((await s.uzman(`/api/dof/${d}/durum`, { durum: 'kapandi' })).durum, 200);
  s.db.run('UPDATE dof SET yeniden_kontrol = 1, kapanis = 1 WHERE id = ?', d);
  assert.equal((await s.amir(`/api/dof/${d}/kalicilik`, sahne)).durum, 400);
});

test('T18Y-N3 eski sürümden kalan kapanış ve 30. gün izleri açılışta silinir; kapanış kalıcılığı sıfırlar', () => {
  const yol = join(mkdtempSync(join(tmpdir(), 'kalkan-t18y-')), 'a.db');
  let s = openStore(yol);
  s.run("INSERT INTO risk (id, bolge, tehlike, risk, onlem, o, f, s, olusturma) VALUES ('R-01', 'MK', 't', 'r', 'o', 1, 1, 1, 1)");
  const ekle = (id, durum, kapanis, kalicilik) => {
    s.run("INSERT INTO dof (id, risk, aciklama, sorumlu, termin, durum, olusturma, kapanis, yeniden_kontrol, kalicilik_tarih) VALUES (?, 'R-01', 'a', 's', 1, ?, 1, ?, 500, ?)", id, durum, kapanis, kalicilik);
    s.run("INSERT INTO dof_olay (dof, tarih, kim, eski, yeni) VALUES (?, 300, 'u', 'kapandi', 'yapiliyor')", id);
  };
  ekle('D-001', 'yapiliyor', 100, 200);   // elle yeniden açılmış
  ekle('D-002', 'kapandi', 400, 200);     // yeniden açılıp tekrar kapanmış, eski fotoğraf geçerli sayılmış
  ekle('D-003', 'kapandi', 100, 200);     // sağlam kayıt: dokunulmaz
  s.close();
  for (let i = 0; i < 2; i++) { s = openStore(yol); s.close(); }
  s = openStore(yol);
  const oku = (id) => ({ ...s.get('SELECT kapanis, yeniden_kontrol yk, kalicilik_tarih k, yeniden_acilma n, yeniden_acilma_tarihi t FROM dof WHERE id = ?', id) });
  assert.deepEqual(oku('D-001'), { kapanis: null, yk: null, k: null, n: 1, t: 300 });
  assert.equal(oku('D-002').k, null);
  assert.equal(oku('D-003').k, 200);
  s.close();
});

test('T18Y-N3 özeti boş eski fotoğrafın aynısı yeni kanıt sayılmaz; eski dosyadaki konum bakımda silinir', async (t) => {
  const s = await kurum(t);
  await s.uzman('/api/riskler', RISK);
  const d = await dofAc(s);
  const f = await yukle(s.amir, 'ayna');
  await s.amir(`/api/dof/${d}/durum`, { durum: 'dogrulama', fotolar: [f] });
  await s.uzman(`/api/dof/${d}/durum`, { durum: 'yapiliyor', not: 'Ayna yanlış yerde' });
  const dosya = join(s.config.dataDir, 'foto', `${f}.jpg`);
  writeFileSync(dosya, Buffer.concat([jpeg('ayna'), Buffer.from('GPS41.0123N Samsung')]));   // eski sürüm sondaki veriyi saklıyordu
  s.db.run('UPDATE fotograf SET ozet = NULL');
  const r = await s.amir(`/api/dof/${d}/durum`, { durum: 'dogrulama', fotolar: [await yukle(s.amir, 'ayna')] });
  assert.equal(r.veri.kod, 'foto_ayni', JSON.stringify(r.veri));
  s.db.run('UPDATE fotograf SET ozet = NULL');
  writeFileSync(dosya, Buffer.concat([jpeg('ayna'), Buffer.from('GPS41.0123N Samsung')]));
  s.app.bakim();
  assert.ok(!readFileSync(dosya).includes('GPS41'));
  assert.equal(s.db.get('SELECT count(*) n FROM fotograf WHERE ozet IS NULL').n, 0);
});

test('T18Y-N4 JPEG: ilk görüntünün bitişinden sonrası atılır; çok taramalı görüntü ve kaçışlı FF bozulmaz', () => {
  const p = (...x) => Buffer.from(x.flat());
  const app0 = p(0xff, 0xe0, 0, 4, 1, 2), sos = p(0xff, 0xda, 0, 4, 1, 2), dht = p(0xff, 0xc4, 0, 4, 9, 9), son = p(0xff, 0xd9);
  const veri = p(0x10, 0xff, 0x00, 0x20, 0xff, 0xd0, 0x30);   // FF00 kaçışı ve RST0 görüntünün parçası
  const exif = Buffer.concat([p(0xff, 0xe1, 0, 15), Buffer.from('Exif GPS41.01')]);
  const temiz = Buffer.concat([p(0xff, 0xd8), app0, sos, veri, dht, sos, veri, son]);
  const ikinci = Buffer.concat([p(0xff, 0xd8), exif, sos, veri, son]);
  for (const [ad, ham] of [['sonda ikinci JPEG', [temiz, ikinci]], ['sonda serbest metin', [temiz, Buffer.from('MotionPhoto GPS41.0123N Samsung S24')]], ['temiz', [temiz]]]) {
    assert.deepEqual(fotoTemizle(Buffer.concat(ham)).veri, temiz, ad);
  }
  const arada = Buffer.concat([p(0xff, 0xd8), app0, sos, veri, exif, sos, veri, p(0xff), son]);   // taramalar arasındaki EXIF ve dolgu FF
  assert.ok(!fotoTemizle(arada).veri.includes('GPS41'));
});

test('T18Y-N5 aynı fotoğraf dosyası aynı riskte ikinci kez dayanak olmaz (önlem → önlem, DÖF → önlem, önlem → DÖF)', async (t) => {
  const s = await kurum(t);
  await s.uzman('/api/riskler', RISK);
  const dusur = async (o, icerik) => (await s.uzman('/api/riskler/R-01/puan', { o, f: 6, s: 15, gerekce: 'Bariyer takıldı, yol ayrıldı',
    onlem: { aciklama: 'Yaya bariyeri takıldı', tur: 'muhendislik', sorumlu: 'ayse@firma.test', uygulama: gun(Date.now()), fotolar: [await yukle(s.uzman, icerik)] } })).veri;
  assert.equal((await dusur(1, 'bariyer')).yeniR, 90);
  assert.equal((await dusur(0.5, 'bariyer')).kod, 'foto_ayni');
  const d = await dofAc(s);
  const gonder = async (icerik) => (await s.amir(`/api/dof/${d}/durum`, { durum: 'dogrulama', fotolar: [await yukle(s.amir, icerik)] })).veri;
  assert.equal((await gonder('bariyer')).kod, 'foto_ayni');
  assert.equal((await gonder('ayna')).durum, 'dogrulama');
  assert.equal((await dusur(0.5, 'ayna')).kod, 'foto_ayni');
  assert.equal((await s.uzman('/api/riskler/R-01')).veri.R, 90, 'reddedilen düşüş iz bırakmaz');
  assert.equal((await dusur(0.5, 'yeni korkuluk')).yeniR, 45);
});

test('T18Y-N6 sunucu: bekleyen adlı bildirim başkasının oturumuyla yazılmaz; oturum yanıtı kişiyi söyler', async (t) => {
  const s = await kurum(t);
  const bulgu = { tur: 'bulgu', etiket: ['isg'], kategori: 'kayma', bolge: 'TP', aciklama: 'Koridorda yağ lekesi var.', yazan: 'ayse@firma.test', istemciId: 'bekleyen-0001' };
  assert.equal((await s.amir('/api/oturum')).veri.oturum.kisi, 'ayse@firma.test');
  const r = await s.uzman('/api/bildirim', bulgu);
  assert.deepEqual([r.durum, r.veri.kod], [403, 'baska_kisi']);
  assert.equal((await s.amir('/api/bildirim', bulgu)).durum, 201);
  assert.equal(s.db.get('SELECT bildiren FROM bildirim').bildiren, 'ayse@firma.test');
  assert.equal((await s.uzman('/api/bildirim', { ...ramakKala, yazan: 'ayse@firma.test' })).durum, 201, 'anonim bildirimde yazanın önemi yok');
  assert.equal((await s.tarayici()('/api/fotograf', jpeg('x'))).veri.kod, 'bildirim_kodu');
});

test('T18Y-N6b personel kodu e-postasından farklı amir: kendi adlı bulgusu gider, başkasınınki gitmez', async (t) => {
  const s = await kurum(t);
  s.db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, 1)', 'mert@firma.test', 'Mert Aydın', 'amir', 'P-0042', s.app.parolaOzeti('cok-gizli-parola-1'));
  const mert = s.tarayici();
  assert.equal((await mert('/api/giris', { eposta: 'mert@firma.test', parola: 'cok-gizli-parola-1' })).durum, 200);
  // İstemci yazan alanına bunu koyar. Kurumda e-posta kalır: DÖF sorumlusu (amirler()) ve "bana atananlar" e-postayla eşleşir.
  const kisi = (await mert('/api/oturum')).veri.oturum.kisi;
  assert.equal(kisi, 'mert@firma.test');
  const bulgu = { tur: 'bulgu', etiket: ['isg'], kategori: 'kayma', bolge: 'TP', aciklama: 'Koridorda yağ lekesi var.', yazan: kisi, istemciId: 'kodlu-kisi-0001' };
  const r = await mert('/api/bildirim', bulgu);
  assert.equal(r.durum, 201, JSON.stringify(r.veri));
  assert.equal(s.db.get("SELECT bildiren FROM bildirim WHERE istemci_id = 'kodlu-kisi-0001'").bildiren, 'P-0042');
  assert.equal((await s.amir('/api/bildirim', { ...bulgu, istemciId: 'kodlu-kisi-0002' })).veri.kod, 'baska_kisi', 'başkasının oturumuyla yine gitmez');
});

test('T18Y-N7 yeni alınan çerezler ağ payının yarısında durur; önceden tanınan telefon yine gönderir', async (t) => {
  let an = Date.now();
  const s = await sunucu({ ...QR, SAATLIK_BILDIRIM: '3', SAATLIK_BILDIRIM_AG: '10' }, { simdi: () => an });
  t.after(s.kapat);
  const g = { ...ramakKala, kod: 'depoqr2026' };
  const eski = s.tarayici();
  await eski('/api/oturum');
  an += 2 * SAAT;
  let gecen = 0;
  for (let i = 0; i < 20; i++) { const b = s.tarayici(); await b('/api/oturum'); gecen += (await b('/api/bildirim', g)).durum === 201; }
  assert.equal(gecen, 5);
  assert.equal((await eski('/api/bildirim', g)).durum, 201);
});

test('T18Y-N8 eski sürüme dönüp yeniden yükseltince yazılan ad da silinir; dosyanın ham baytlarında kalmaz', () => {
  const klasor = mkdtempSync(join(tmpdir(), 'kalkan-t18y-')), yol = join(klasor, 'a.db');
  let s = openStore(yol);
  s.run("INSERT INTO bildirim (id, takip, tur, etiket, kategori, bolge, aciklama, tarih, durum) VALUES ('B-0001', 'K7M2Q9PX', 'ramak_kala', 'isg', 'kayma', 'TP', 'x', 1, 'yeni')");
  s.close();
  for (let i = 1; i < 3; i++) {
    s = openStore(yol);
    s.denetim('gizli.amir@firma.test', 'bildirim_eklendi', 'B-0001', null);   // eski sürümün yazdığı satır
    s.close();
    s = openStore(yol);
    assert.equal(s.get("SELECT count(*) n FROM denetim WHERE kim = 'anonim'").n, i);
    for (const f of readdirSync(klasor)) assert.ok(!readFileSync(join(klasor, f)).includes('gizli.amir'), `${i}. yükseltme: ${f}`);
    s.close();
  }
});

test('T18Y-N9 son gününde gözden geçirilen risk, ertesi gün süre geçince kuyruğa düşer', () => {
  const { servis, saat, store } = alan('2026-12-17T09:00:00+03:00');
  const durum = () => servis.kontroller(UZMAN).kontroller.find((k) => k.varlik === 'YT-05').durum;
  const oneri = () => servis.riskDetay(UZMAN, 'R-12').oneriler.some((o) => o.tur === 'kontrol');
  saat.an = durum().sonraki + 2 * SAAT;
  if (gun(saat.an) !== gun(durum().sonraki)) saat.an = durum().sonraki + 60_000;
  assert.equal(durum().durum, 'yaklasiyor');
  servis.gozdenGecir(UZMAN, 'R-12', { gerekce: 'Söndürücü önü boş, görüldü.' });
  assert.ok(store && !oneri());
  saat.an += 3 * GUN;
  assert.equal(durum().durum, 'gecti');
  assert.ok(oneri());
  servis.gozdenGecir(UZMAN, 'R-12', { gerekce: 'Servis randevusu alındı.' });
  assert.ok(!oneri(), 'görülen kanıt susar');
});

test('T18Y-N10 sınır doluyken kaydedilmiş bildirimin tekrarı yanıtını alır; bozuk çerez sayfayı düşürmez', async (t) => {
  const s = await sunucu({ ...QR, SAATLIK_BILDIRIM: '1' });
  t.after(s.kapat);
  const b = s.tarayici();
  await b('/api/oturum');
  const g = { ...ramakKala, kod: 'depoqr2026', istemciId: 'tekrar-kimlik-1' };
  const ilk = await b('/api/bildirim', g);
  assert.equal((await b('/api/bildirim', { ...g, istemciId: 'tekrar-kimlik-2' })).durum, 429);
  const tekrar = await b('/api/bildirim', g);
  assert.deepEqual([tekrar.durum, tekrar.veri.takip, tekrar.veri.tekrar], [201, ilk.veri.takip, true]);
  assert.equal((await b('/api/oturum', undefined, { cookie: 'kalkan_cihaz=%E0%A4%A; kalkan_oturum=%' })).durum, 200);
});

test('T18Y-N11 DÖF dışa aktarması ekrandaki durum süzgecini uygular', () => {
  const { servis } = alan();
  // 18 Aralık 2026: amir yalnız kendine atananları görür (on-test-18-kararlar.test.js › K1); süzgeç uzmanın tam listesinde sınanır.
  assert.equal(servis.disaDoflar(UZMAN, { durum: 'dogrulama' }).satirlar.length, 1);
  assert.equal(servis.disaDoflar(UZMAN).satirlar.length, 8);
});
