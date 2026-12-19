// Kullanıcı kararları, 19 Aralık 2026 (tur 2 soruları):
//   K19-1 Giriş sınırı: hesap başına 10, ağ (IP) başına 100 yanlış / 15 dk; hesap kilidinde ayrı ileti ve denetim kaydı (C).
//   K19-2 Anonim ramak kalanın saati amire, müdüre ve MCP'ye 15 dakikaya yuvarlanır; İSG uzmanı tam saati görür (B).
//   (K19-3 ortak cihaz `?ortak=1` tarayıcıda: tests/tarayici/ortak-cihaz.test.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jpeg, kurum, ramakKala } from './yardimci.mjs';

const PAROLA = 'cok-gizli-parola-1';

test('K19-1 depoda tek dış IP: 10 yanlış deneme artık herkesi dışarıda bırakmaz; ağ sınırı 100', async (t) => {
  const s = await kurum(t);
  const kotu = s.tarayici();
  // Kötü niyetli biri 10 farklı (olmayan) hesaba birer yanlış parola dener: eskiden 11. istekte bütün depo 429 alıyordu.
  for (let i = 0; i < 10; i++) assert.equal((await kotu('/api/giris', { eposta: `yok${i}@firma.test`, parola: 'x' })).durum, 401);
  assert.equal((await s.tarayici()('/api/giris', { eposta: 'ayse@firma.test', parola: PAROLA })).durum, 200, 'amir aynı ağdan girebilir');
  // Toplu tarama yine durur: ağdan 100 yanlış denemeden sonra ağ kilidi.
  for (let i = 10; i < 100; i++) assert.equal((await kotu('/api/giris', { eposta: `yok${i}@firma.test`, parola: 'x' })).durum, 401, `${i + 1}. deneme`);
  // Ek karar (19 Aralık 2026): ağ kilidinde doğru parola girer, yanlış parola 429 alır (tests/ek-kararlar-19.test.js).
  assert.equal((await s.tarayici()('/api/giris', { eposta: 'elif@firma.test', parola: PAROLA })).durum, 200);
  const ag = await s.tarayici()('/api/giris', { eposta: 'elif@firma.test', parola: 'yanlis' });
  assert.equal(ag.durum, 429);
  assert.equal(ag.veri.kod, 'ag_kilitli');
});

test('K19-1 hesap kilidi: 10 yanlışta hesap 15 dk kilitli, ileti hesabı söyler, denetime bir kez yazılır; başka hesap etkilenmez', async (t) => {
  const s = await kurum(t);
  const kotu = s.tarayici();
  for (let i = 0; i < 10; i++) assert.equal((await kotu('/api/giris', { eposta: 'Ayse@firma.test ', parola: `yanlis${i}` })).durum, 401);
  const r = await s.tarayici()('/api/giris', { eposta: 'ayse@firma.test', parola: PAROLA });
  assert.equal(r.durum, 429, 'doğru parola da kilitte bekler');
  assert.equal(r.veri.kod, 'hesap_kilitli');
  assert.match(r.veri.hata, /Bu hesap için çok fazla yanlış parola/);
  for (let i = 0; i < 3; i++) await kotu('/api/giris', { eposta: 'ayse@firma.test', parola: 'yine' });
  assert.equal((await s.tarayici()('/api/giris', { eposta: 'elif@firma.test', parola: PAROLA })).durum, 200, 'başka hesap girer');
  const kayit = s.db.all("SELECT kim, nesne, ayrinti FROM denetim WHERE eylem = 'hesap_kilitlendi'");
  assert.equal(kayit.length, 1, JSON.stringify(kayit));
  assert.equal(kayit[0].nesne, 'ayse@firma.test');
  assert.equal(kayit[0].kim, 'sistem');
  const liste = (await s.uzman('/api/denetim?limit=20')).veri.kayitlar;
  assert.ok(liste.some((k) => k.eylem === 'hesap_kilitlendi'), 'uzmanın denetim ekranında görünür');
  // Olmayan e-postaya denemeler denetimi doldurmaz.
  for (let i = 0; i < 12; i++) await kotu('/api/giris', { eposta: 'hayalet@firma.test', parola: 'x' });
  assert.equal(s.db.all("SELECT 1 FROM denetim WHERE eylem = 'hesap_kilitlendi'").length, 1);
});

test('K19-1 aynı anda gönderilen 20 yanlış deneme hesap sınırını aşmaz ve tek denetim satırı yazar', async (t) => {
  const s = await kurum(t);
  const sonuc = await Promise.all(Array.from({ length: 20 }, (_, i) => s.tarayici()('/api/giris', { eposta: 'ayse@firma.test', parola: `p${i}` })));
  const sayi = (d) => sonuc.filter((r) => r.durum === d).length;
  assert.ok(sayi(401) <= 10, `401: ${sayi(401)}`);
  assert.equal(sayi(401) + sayi(429), 20);
  assert.equal(s.db.all("SELECT 1 FROM denetim WHERE eylem = 'hesap_kilitlendi'").length, 1);
});

test('K19-2 anonim ramak kalanın saati amir, müdür ve MCP için 15 dakikaya yuvarlanır; uzman tam saati görür', async (t) => {
  const AN = Date.parse('2026-12-17T14:37:12.345+03:00');
  const YUVARLAK = Date.parse('2026-12-17T14:30:00+03:00');
  const ANAHTAR = 'k'.repeat(40);
  const s = await kurum(t, { MCP_ENABLED: 'true', MCP_ANAHTARLARI: `nur@firma.test=${ANAHTAR}` }, { simdi: () => AN });
  s.db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, 1)', 'nur@firma.test', 'Nur Bozkurt', 'mudur', 'nur@firma.test', s.app.parolaOzeti(PAROLA));
  const mudur = s.tarayici();
  assert.equal((await mudur('/api/giris', { eposta: 'nur@firma.test', parola: PAROLA })).durum, 200);
  const qr = s.tarayici();
  const foto = await qr('/api/fotograf?kod=depoqr2026', jpeg('anonim'), { 'content-type': 'image/jpeg' });
  assert.equal(foto.durum, 201, JSON.stringify(foto.veri));
  const tp = (await s.uzman('/api/katalog')).veri.bolgeler.find((b) => b.kod === 'TP');
  const ar = await qr('/api/bildirim', { ...ramakKala, x: tp.x + 1, y: tp.y + 1, kod: 'depoqr2026', fotolar: [foto.veri.id] });
  assert.equal(ar.durum, 201, JSON.stringify(ar.veri));
  const anonim = ar.veri.id;
  const adliR = await s.amir('/api/bildirim', { ...ramakKala, tur: 'bulgu', etiket: ['isg'], aciklama: 'Rafta eğilme var, kontrol edilmeli.' });
  assert.equal(adliR.durum, 201, JSON.stringify(adliR.veri));
  const adli = adliR.veri.id;

  const bul = async (b) => (await b('/api/bildirimler')).veri.bildirimler;
  for (const [ad, b] of [['amir', s.amir], ['müdür', mudur]]) {
    const l = await bul(b);
    const a = l.find((x) => x.id === anonim);
    assert.equal(a.tarih, YUVARLAK, `${ad}: anonim saat yuvarlanır (eskiden ${AN})`);
    assert.equal(a.saatYaklasik, true);
    assert.ok(a.fotolar.every((f) => f.tarih % (15 * 60_000) === 0), `${ad}: fotoğraf saati de yuvarlanır`);
    assert.equal(l.find((x) => x.id === adli).tarih, AN, `${ad}: adlı bulgunun saati tam`);
    const nokta = (await b('/api/harita')).veri.noktalar.find((x) => x.id === anonim);
    assert.equal(nokta.tarih, YUVARLAK, `${ad}: haritadaki nokta`);
    assert.ok(!('bildiren' in nokta), 'harita bildireni taşımaz');
  }
  // Aşma yolu: müdürün denetim ekranı bildirim satırını tam saatle veriyordu.
  const dm = (await mudur('/api/denetim?limit=50')).veri.kayitlar.find((d) => d.eylem === 'bildirim_eklendi' && d.nesne === anonim);
  assert.equal(dm.tarih, YUVARLAK, 'müdür denetim kaydında da yuvarlanmış');
  const du = (await s.uzman('/api/denetim?limit=50')).veri.kayitlar.find((d) => d.eylem === 'bildirim_eklendi' && d.nesne === anonim);
  assert.equal(du.tarih, AN, 'uzman denetimde tam saat');
  const u = (await bul(s.uzman)).find((x) => x.id === anonim);
  assert.equal(u.tarih, AN, 'uzman tam saati görür');
  assert.equal(u.saatYaklasik, undefined);
  assert.equal(u.fotolar[0].tarih, AN);
  // MCP
  const bas = { authorization: `Bearer ${ANAHTAR}`, accept: 'application/json, text/event-stream', 'content-type': 'application/json' };
  const m = await s.tarayici()('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'bildirimler', arguments: {} } }, bas);
  const mb = JSON.parse(m.veri.result.content[0].text).bildirimler;
  assert.equal(mb.find((x) => x.id === anonim).tarih, YUVARLAK, 'MCP: yuvarlanmış');
});
