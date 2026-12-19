// Ek kullanıcı kararları, 19 Aralık 2026 (uygulama sonrası):
//   EK-1 Genel "kişi başı kilit" tam: ağ sınırı dolunca DOĞRU parola yine girer (yanlış 429 alır ve hesap sayacına sayılır);
//        İSG uzmanı hesap kilidini Ayarlar'dan açar, açma denetim kaydına yazılır.
//   EK-2 Web kancası: anonim ramak kala 15 dakikalık dilimin sonunda toplu gider (gövdedeki `zaman` dilim sonu); dilim
//        dolmadan sunucu yeniden başlarsa olay veritabanındaki kuyruktan gönderilir. Adlı bildirimler hemen gider.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { kurum, ramakKala, sunucu } from './yardimci.mjs';
import { kancaOlustur, dilimSonu } from '../server/kanca.js';

const PAROLA = 'cok-gizli-parola-1';
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

test('EK-1 ağ sınırı dolunca doğru parola girer; yanlış parola 429 alır ve hesap sayacına sayılır', async (t) => {
  const s = await kurum(t);
  const kotu = s.tarayici();
  for (let i = 0; i < 100; i++) assert.equal((await kotu('/api/giris', { eposta: `yok${i}@firma.test`, parola: 'x' })).durum, 401, `${i + 1}. deneme`);
  // Eskiden: doğru parola da 429 ag_kilitli (bütün depo 15 dakika dışarıda).
  assert.equal((await s.tarayici()('/api/giris', { eposta: 'elif@firma.test', parola: PAROLA })).durum, 200, 'uzman ağ kilidinde doğru parolayla girer');
  const yanlis = await s.tarayici()('/api/giris', { eposta: 'ayse@firma.test', parola: 'yanlis' });
  assert.equal(yanlis.durum, 429);
  assert.equal(yanlis.veri.kod, 'ag_kilitli');
  assert.match(yanlis.veri.hata, /Doğru parolayla girebilirsin/);
  // Ağ kilidinde tahmin sınırsız olmasın: yanlışlar hesap sayacına yazılır, 10'da hesap kilitlenir, doğru parola da bekler.
  for (let i = 1; i < 10; i++) assert.equal((await kotu('/api/giris', { eposta: 'ayse@firma.test', parola: `y${i}` })).durum, 429);
  const r = await s.tarayici()('/api/giris', { eposta: 'ayse@firma.test', parola: PAROLA });
  assert.equal(r.durum, 429);
  assert.equal(r.veri.kod, 'hesap_kilitli');
  assert.equal(s.db.all("SELECT 1 FROM denetim WHERE eylem = 'hesap_kilitlendi' AND nesne = 'ayse@firma.test'").length, 1);
});

test('EK-1 ağ kilidinde aynı anda gönderilen 30 yanlış + doğru: en çok 10 yanlış sayılır, kilitten sonra doğru da girmez', async (t) => {
  const s = await kurum(t);
  const kotu = s.tarayici();
  for (let i = 0; i < 100; i++) await kotu('/api/giris', { eposta: `yok${i}@firma.test`, parola: 'x' });
  const sonuc = await Promise.all(Array.from({ length: 30 }, (_, i) => s.tarayici()('/api/giris', { eposta: 'ayse@firma.test', parola: `p${i}` })));
  assert.ok(sonuc.every((x) => x.durum === 429), JSON.stringify(sonuc.map((x) => x.durum)));
  assert.equal((await s.tarayici()('/api/giris', { eposta: 'ayse@firma.test', parola: PAROLA })).veri.kod, 'hesap_kilitli');
});

/** Ayşe'nin (amir) hesabını 10 yanlışla kilitler. */
async function kilitle(s, eposta = 'ayse@firma.test') {
  const kotu = s.tarayici();
  for (let i = 0; i < 10; i++) await kotu('/api/giris', { eposta, parola: `yanlis${i}` });
  assert.equal((await s.tarayici()('/api/giris', { eposta, parola: PAROLA })).veri.kod, 'hesap_kilitli');
}

test('EK-1 İSG uzmanı kilitli hesabı görür ve açar; açma denetime yazılır; kişi hemen girer', async (t) => {
  const s = await kurum(t);
  await kilitle(s);
  const liste = await s.uzman('/api/kilitler');
  assert.equal(liste.durum, 200);
  assert.deepEqual(liste.veri.kilitler.map((k) => [k.eposta, k.ad, k.rol, k.deneme]), [['ayse@firma.test', 'Ayşe Koç', 'amir', 10]]);
  const ac = await s.uzman('/api/kilitler/ac', { eposta: ' Ayse@firma.test ' });
  assert.equal(ac.durum, 200, JSON.stringify(ac.veri));
  assert.equal((await s.tarayici()('/api/giris', { eposta: 'ayse@firma.test', parola: PAROLA })).durum, 200, 'kilit açılınca doğru parola girer');
  const d = s.db.all("SELECT kim, nesne, ayrinti FROM denetim WHERE eylem = 'hesap_kilidi_acildi'");
  assert.deepEqual(d.map((x) => [x.kim, x.nesne, JSON.parse(x.ayrinti).deneme]), [['elif@firma.test', 'ayse@firma.test', 10]]);
  const ekran = (await s.uzman('/api/denetim?limit=10')).veri.kayitlar.find((k) => k.eylem === 'hesap_kilidi_acildi');
  assert.equal(ekran.kim, 'Elif Şahin', 'denetim ekranında açan kişinin adı');
  assert.deepEqual((await s.uzman('/api/kilitler')).veri.kilitler, []);
  assert.equal((await s.uzman('/api/kilitler/ac', { eposta: 'ayse@firma.test' })).durum, 404, 'kilitli olmayan hesap');
  // Olmayan e-postaya yapılan denemeler listede görünmez (e-posta varlığı sızmasın, liste dolmasın).
  for (let i = 0; i < 10; i++) await s.tarayici()('/api/giris', { eposta: 'hayalet@firma.test', parola: 'x' });
  assert.deepEqual((await s.uzman('/api/kilitler')).veri.kilitler, []);
  assert.equal((await s.uzman('/api/kilitler/ac', { eposta: 'hayalet@firma.test' })).durum, 404);
});

test('EK-1 kilidi yalnız İSG uzmanı açar: amir, müdür, oturumsuz, başka site ve MCP açamaz; kimse kendi kilidini açamaz', async (t) => {
  const ANAHTAR = 'k'.repeat(40);
  const s = await kurum(t, { MCP_ENABLED: 'true', MCP_ANAHTARLARI: `elif@firma.test=${ANAHTAR}` });
  s.db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, 1)', 'nur@firma.test', 'Nur Bozkurt', 'mudur', 'nur@firma.test', s.app.parolaOzeti(PAROLA));
  s.db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, 1)', 'can@firma.test', 'Can Er', 'uzman', 'can@firma.test', s.app.parolaOzeti(PAROLA));
  const mudur = s.tarayici();
  assert.equal((await mudur('/api/giris', { eposta: 'nur@firma.test', parola: PAROLA })).durum, 200);
  await kilitle(s, 'elif@firma.test');   // uzman Elif'in hesabı kilitli; Elif'in açık oturumu (s.uzman) duruyor
  for (const [ad, b] of [['amir', s.amir], ['müdür', mudur]]) {
    assert.equal((await b('/api/kilitler')).durum, 403, `${ad} listeyi göremez`);
    assert.equal((await b('/api/kilitler/ac', { eposta: 'elif@firma.test' })).durum, 403, `${ad} açamaz`);
  }
  assert.equal((await s.tarayici()('/api/kilitler/ac', { eposta: 'elif@firma.test' })).durum, 401, 'oturumsuz');
  const kendi = await s.uzman('/api/kilitler/ac', { eposta: 'elif@firma.test' });
  assert.equal(kendi.durum, 403, 'kendi kilidini açamaz');
  assert.equal(kendi.veri.kod, 'kendi');
  const can = s.tarayici();
  assert.equal((await can('/api/giris', { eposta: 'can@firma.test', parola: PAROLA })).durum, 200);
  assert.equal((await can('/api/kilitler/ac', { eposta: 'elif@firma.test' }, { origin: 'https://kotu.example' })).durum, 403, 'başka siteden istek');
  // MCP salt okunurdur: kilitle ilgili araç yok.
  const mcp = await fetch(`${s.adres}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${ANAHTAR}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) });
  const araclar = await mcp.text();
  assert.equal(mcp.status, 200, araclar);
  assert.doesNotMatch(araclar, /kilit/i);
  assert.equal(s.db.all("SELECT 1 FROM denetim WHERE eylem = 'hesap_kilidi_acildi'").length, 0, 'buraya kadar hiçbiri açmadı');
  assert.equal((await can('/api/kilitler/ac', { eposta: 'elif@firma.test' })).durum, 200, 'öbür uzman açar');
});

test('EK-1 demoda kilit uçları yok (404)', async (t) => {
  const s = await sunucu({});
  t.after(s.kapat);
  const b = s.tarayici();
  await b('/api/demo', {});
  assert.equal((await b('/api/kilitler')).durum, 404);
  assert.equal((await b('/api/kilitler/ac', { eposta: 'x@y.z' })).durum, 404);
});

test('EK-2 dilim sonu: 14:37:12 → 14:45:00; tam sınır bir sonraki dilime', () => {
  const D = 15 * 60_000;
  assert.equal(new Date(dilimSonu(Date.parse('2026-12-17T14:37:12.345+03:00'), D)).toISOString(), '2026-12-17T11:45:00.000Z');
  assert.equal(new Date(dilimSonu(Date.parse('2026-12-17T14:45:00+03:00'), D)).toISOString(), '2026-12-17T12:00:00.000Z');
});

test('EK-2 kanca (kalıcı kuyruk): dilimli olaylar dilim sonunda birlikte gider, gövdede ve tabloda dilim içindeki an yok; dilimsiz hemen', async () => {
  const depo = new DatabaseSync(':memory:');
  const saat = { an: Date.parse('2026-12-17T14:37:12.345+03:00') };
  const giden = [], zamanlayicilar = [];
  const k = kancaOlustur({ url: 'https://kanca.firma.test/k', sir: 's'.repeat(40), proje: 'kalkan', surum: 't', depo, simdi: () => saat.an,
    fetchFn: async (_u, o) => { giden.push({ an: saat.an, ...JSON.parse(o.body) }); return new Response(null, { status: 204 }); },
    zamanla: (fn, ms) => { const z = { fn, ms }; zamanlayicilar.push(z); return z; } });
  try {
    k.gonder('bildirim_alindi', { id: 'B-0001' }, { dilimMs: 15 * 60_000 });
    saat.an += 4 * 60_000;   // 14:41:12
    k.gonder('bildirim_alindi', { id: 'B-0002' }, { dilimMs: 15 * 60_000 });
    k.gonder('bildirim_alindi', { id: 'B-0003' });   // adlı: hemen
    await bekle(20);
    assert.deepEqual(giden.map((g) => g.veri.id), ['B-0003'], 'dilimliler bekler, adlı hemen gider');
    const satir = depo.prepare("SELECT olusma, sonraki, govde FROM kanca_kuyruk ORDER BY rowid").all();
    const SON = Date.parse('2026-12-17T14:45:00+03:00');
    assert.deepEqual(satir.map((x) => [x.olusma, x.sonraki]), [[SON, SON], [SON, SON]], 'tablo da yalnız dilim sonunu tutar');
    assert.ok(satir.every((x) => JSON.parse(x.govde).zaman === new Date(SON).toISOString()));
    assert.deepEqual(zamanlayicilar.map((z) => z.ms), [Math.round(SON - Date.parse('2026-12-17T14:37:12.345+03:00')), SON - Date.parse('2026-12-17T14:41:12.345+03:00')]);
    saat.an = SON;   // dilim sonu
    zamanlayicilar[0].fn();
    await bekle(20);
    assert.deepEqual(giden.map((g) => g.veri.id), ['B-0003', 'B-0001', 'B-0002'], 'dilimin olayları birlikte');
    assert.ok(giden.slice(1).every((g) => g.an === SON && g.zaman === new Date(SON).toISOString()));
    assert.doesNotMatch(JSON.stringify(giden.slice(1)), /14:37|11:37|11:41/);
    assert.equal(depo.prepare('SELECT count(*) n FROM kanca_kuyruk').get().n, 0, 'teslim edilenler silinir');
  } finally { k.kapat(); }
});

test('EK-2 sunucu: anonim QR ramak kala dilim sonunu bekler, adlı bulgu hemen gider; sunucu yeniden başlarsa bekleyen kaybolmaz', async (t) => {
  const DATA_DIR = mkdtempSync(join(tmpdir(), 'kalkan-ek19-'));
  const saat = { an: Date.parse('2026-12-17T14:37:12.345+03:00') };
  const env = { DATA_DIR, DEMO_MODE: 'false', BILDIRIM_KODU: 'depoqr2026', KANCA_URL: 'https://kanca.firma.test/k', KANCA_SIRRI: 'k'.repeat(40) };
  const s1 = await sunucu(env, { simdi: () => saat.an });
  const db = s1.app.kurumStore;
  db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, 1)', 'ayse@firma.test', 'Ayşe Koç', 'amir', 'ayse@firma.test', s1.app.parolaOzeti(PAROLA));
  const qr = s1.tarayici();
  const a = await qr('/api/bildirim', { ...ramakKala, kod: 'depoqr2026' });
  assert.equal(a.durum, 201, JSON.stringify(a.veri));
  const amir = s1.tarayici();
  assert.equal((await amir('/api/giris', { eposta: 'ayse@firma.test', parola: PAROLA })).durum, 200);
  const anonimAmir = await amir('/api/bildirim', { ...ramakKala, aciklama: 'Amir de adsız bildirdi, kaydım.' });
  const adli = await amir('/api/bildirim', { ...ramakKala, tur: 'bulgu', etiket: ['isg'], aciklama: 'Rafta eğilme var, kontrol edilmeli.' });
  const adliRamak = await amir('/api/bildirim', { ...ramakKala, adimiYaz: true, aciklama: 'Adımla bildiriyorum, kaydım.' });
  assert.deepEqual([anonimAmir.durum, adli.durum, adliRamak.durum], [201, 201, 201]);
  for (let i = 0; i < 50 && s1.giden.length < 2; i++) await bekle(10);
  await bekle(50);
  const idler = (g) => g.map((x) => JSON.parse(x).veri.id);
  assert.deepEqual(idler(s1.giden).sort(), [adli.veri.id, adliRamak.veri.id].sort(), 'yalnız adlılar hemen gitti (eskiden anonimler de anında gidiyordu)');
  s1.kapat();   // dilim dolmadan sunucu kapandı

  saat.an = Date.parse('2026-12-17T14:45:00.500+03:00');
  const s2 = await sunucu(env, { simdi: () => saat.an });
  t.after(s2.kapat);
  for (let i = 0; i < 100 && s2.giden.length < 2; i++) await bekle(10);
  assert.deepEqual(idler(s2.giden), [a.veri.id, anonimAmir.veri.id], 'yeniden başlayınca dilimin bekleyenleri gitti');
  for (const g of s2.giden.map((x) => JSON.parse(x))) {
    assert.equal(g.zaman, '2026-12-17T11:45:00.000Z');
    assert.equal(g.tur, 'bildirim_alindi');
  }
  assert.doesNotMatch(s2.giden.join(''), /Ayşe|ayse@|11:37/);
  assert.equal(s2.app.kurumStore.get('SELECT count(*) n FROM kanca_kuyruk').n, 0);
});
