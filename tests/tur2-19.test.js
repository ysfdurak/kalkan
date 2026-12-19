// Tur 2 (19 Aralık 2026): her ekran, her göz, kötü niyet dahil. Bulunan saldırı yollarının kalıcı koruması.
//   T2-1 amir başka amirin DÖF fotoğrafını sıradaki numarayla (F-00001…) indiremez (karar 18 Aralık: amir yalnız kendi DÖF'ü)
//   T2-2 metindeki NUL karakteri kaydı sessizce kısaltmaz (SQLite metni NUL'da kesiyordu: "abc\u0000defghijk" → "abc")
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jpeg, kurum, ramakKala } from './yardimci.mjs';

const GUN_MS = 86_400_000;

/** Fotoğraf ikili döner; yardımcıdaki tarayıcı JSON okur. Çerezi aynı kaptan almak için oturum açan tarayıcıyla giriş yapılır. */
async function fotoGetir(adres, cerez, id) {
  const r = await fetch(`${adres}/api/fotograf/${id}`, { headers: { cookie: cerez } });
  await r.arrayBuffer();
  return r.status;
}
async function girisCerezi(adres, eposta) {
  const r = await fetch(`${adres}/api/giris`, { method: 'POST', body: JSON.stringify({ eposta, parola: 'cok-gizli-parola-1' }) });
  assert.equal(r.status, 200);
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

test('T2-1 amir başka amirin DÖF fotoğrafını numarayla indiremez; kendi DÖF fotoğrafını, uzman ve müdür hepsini görür', async (t) => {
  const s = await kurum(t);
  for (const [e, ad, rol] of [['tolga@firma.test', 'Tolga Öztürk', 'amir'], ['nur@firma.test', 'Nur Bozkurt', 'mudur']]) {
    s.db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, 1)', e, ad, rol, e, s.app.parolaOzeti('cok-gizli-parola-1'));
  }
  const tolga = s.tarayici();
  assert.equal((await tolga('/api/giris', { eposta: 'tolga@firma.test', parola: 'cok-gizli-parola-1' })).durum, 200);
  const r = await s.uzman('/api/riskler', { bolge: 'TP', tehlike: 'Koridorda yağ', risk: 'Kayma ve düşme', onlem: 'Yok', o: 3, f: 6, s: 7 });
  const termin = new Date(Date.now() + 10 * GUN_MS + 3 * 3_600_000).toISOString().slice(0, 10);
  const dT = (await s.uzman('/api/dof', { risk: r.veri.id, aciklama: 'Kaymaz zemin kaplaması', onlemTuru: 'muhendislik', sorumlu: 'tolga@firma.test', termin })).veri.id;
  const foto = await tolga('/api/fotograf', jpeg('tolga-sonra'), { 'content-type': 'image/jpeg' });
  assert.equal(foto.durum, 201, JSON.stringify(foto.veri));
  assert.equal((await tolga(`/api/dof/${dT}/durum`, { durum: 'dogrulama', fotolar: [foto.veri.id], not: 'Kaplandı' })).durum, 200);
  // 0.6.3: yükleme geçici anahtar döner, sıralı numara (F-00001) kayda bağlanınca verilir; saldırgan bu numarayı dener.
  const fotoNo = (await s.uzman(`/api/dof/${dT}`)).veri.fotolar[0].id;
  assert.equal(fotoNo, 'F-00001');

  const ayse = await girisCerezi(s.adres, 'ayse@firma.test');
  assert.equal(await fotoGetir(s.adres, ayse, fotoNo), 404, 'başka amirin DÖF fotoğrafı indirilmez');
  assert.equal(await fotoGetir(s.adres, await girisCerezi(s.adres, 'tolga@firma.test'), fotoNo), 200, 'sorumlu kendi fotoğrafını görür');
  assert.equal(await fotoGetir(s.adres, await girisCerezi(s.adres, 'elif@firma.test'), fotoNo), 200, 'uzman görür');
  assert.equal(await fotoGetir(s.adres, await girisCerezi(s.adres, 'nur@firma.test'), fotoNo), 200, 'müdür görür');
  // DÖF devredilince yeni sorumlu görür, eskisi görmez
  assert.equal((await s.uzman(`/api/dof/${dT}/sorumlu`, { sorumlu: 'ayse@firma.test', gerekce: 'Tolga izinde' })).durum, 200);
  assert.equal(await fotoGetir(s.adres, ayse, fotoNo), 200);
  assert.equal(await fotoGetir(s.adres, await girisCerezi(s.adres, 'tolga@firma.test'), fotoNo), 404);
  // Bildirim fotoğrafı (anonim ramak kala dahil) amirin okuma yetkisindedir: değişmedi
  const qrFoto = await s.tarayici()('/api/fotograf?kod=depoqr2026', jpeg('qr'), { 'content-type': 'image/jpeg' });
  const qr = await s.tarayici()('/api/bildirim', { ...ramakKala, kod: 'depoqr2026', fotolar: [qrFoto.veri.id] });
  assert.equal(qr.durum, 201);
  const qrNo = s.db.get("SELECT id FROM fotograf WHERE sahip_tur = 'bildirim' AND sahip_id = ?", qr.veri.id).id;
  assert.equal(qrNo, 'FA-00001', 'anonim ramak kalanın fotoğrafı kendi serisinde (karar 19 Aralık 2026)');
  assert.equal(await fotoGetir(s.adres, ayse, qrNo), 200);
});

test('T2-2 NUL karakteri metni sessizce kısaltmaz: atılır, uzunluk denetimi temiz metne uygulanır', async (t) => {
  const s = await kurum(t);
  const qr = s.tarayici();
  const r = await qr('/api/bildirim', { ...ramakKala, aciklama: 'abc\u0000defghijk', kod: 'depoqr2026' });
  assert.equal(r.durum, 201, JSON.stringify(r.veri));
  const kayit = (await s.uzman('/api/bildirimler')).veri.bildirimler.find((b) => b.id === r.veri.id);
  assert.equal(kayit.aciklama, 'abcdefghijk', 'eski kodda "abc" olarak kaydediliyordu');
  assert.equal((await qr('/api/bildirim', { ...ramakKala, aciklama: '\u0000'.repeat(12) + 'abc', kod: 'depoqr2026' })).durum, 400, 'yalnız NUL ile 10 harf sayılmaz');
});
