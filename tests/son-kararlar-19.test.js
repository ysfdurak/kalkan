// Son kullanıcı kararı, 19 Aralık 2026 ("Anonime ayrı seri"):
//   SON-1 Anonim ramak kala (adı yazılmamış) kendi numara serisini alır (A-0001, A-0002…); adlı bildirimler ve bulgular B-
//         serisinde kalır. Sıralı tek seride anonim bildirimin numarası öncesindeki ve sonrasındaki adlı bildirimlerin TAM
//         saatleri arasına sıkışıyor, 15 dakikalık yuvarlamayı deliyordu. Eski kayıtların numaraları değişmez.
//   SON-2 Aynı sızıntının liste sırası yolu: uzman dışındaki herkes (amir, müdür, MCP) listeyi, haritayı ve denetim kaydını
//         EKRANDA GÖRDÜĞÜ saate göre sıralı alır; anonim satır adlıların tam saatleri arasına yerleşmez. Müdürün denetim
//         satırlarında sıra numarası (id) yoktur.
//   SON-3 Yeni seri her yerde aynı görünür: bildirim listesi, DÖF kaynağı, harita, web kancası, MCP, "aynı olay" birleştirme,
//         risk kaydı dışa aktarımı (bildirim sayısı).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kurum, ramakKala } from './yardimci.mjs';

const PAROLA = 'cok-gizli-parola-1';
const DK = 60_000;
const ANAHTAR = 'k'.repeat(40);

async function kur(t, env = {}) {
  const saat = { an: Date.parse('2026-12-17T14:31:00+03:00') };
  const s = await kurum(t, { MCP_ENABLED: 'true', MCP_ANAHTARLARI: `nur@firma.test=${ANAHTAR}`, ...env }, { simdi: () => saat.an });
  s.db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, 1)', 'nur@firma.test', 'Nur Bozkurt', 'mudur', 'nur@firma.test', s.app.parolaOzeti(PAROLA));
  const mudur = s.tarayici();
  assert.equal((await mudur('/api/giris', { eposta: 'nur@firma.test', parola: PAROLA })).durum, 200);
  const mcp = async (name, args = {}) => {
    const r = await s.tarayici()('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { authorization: `Bearer ${ANAHTAR}`, accept: 'application/json, text/event-stream', 'content-type': 'application/json' });
    return JSON.parse(r.veri.result.content[0].text);
  };
  const qr = async (ek = {}) => { const r = await s.tarayici()('/api/bildirim', { ...ramakKala, kod: 'depoqr2026', ...ek }); assert.equal(r.durum, 201, JSON.stringify(r.veri)); return r.veri.id; };
  const bulgu = async (ek = {}) => { const r = await s.amir('/api/bildirim', { ...ramakKala, tur: 'bulgu', etiket: ['isg'], aciklama: 'Rafta eğilme var, kontrol edilmeli.', ...ek }); assert.equal(r.durum, 201, JSON.stringify(r.veri)); return r.veri.id; };
  return { ...s, saat, mudur, mcp, qr, bulgu };
}

test('SON-1 anonim ramak kala A- serisini alır; adlı ramak kala ve bulgu B- serisinde; eski kayıtların numarası değişmez', async (t) => {
  const s = await kur(t);
  // Önceki sürümün tek seride yazdığı kayıtlar: anonim B-0001, adlı B-0002.
  s.db.run("INSERT INTO bildirim (id, takip, tur, etiket, kategori, bolge, aciklama, tarih, durum) VALUES ('B-0001', 'ESKI0001', 'ramak_kala', 'isg', 'kayma', 'TP', 'Eski anonim bildirim, kaydım.', 1, 'yeni')");
  s.db.run("INSERT INTO bildirim (id, takip, tur, etiket, kategori, bolge, aciklama, bildiren, tarih, durum) VALUES ('B-0002', 'ESKI0002', 'bulgu', 'isg', 'kayma', 'TP', 'Eski adlı bulgu, kontrol.', 'ayse@firma.test', 2, 'yeni')");
  const anonim1 = await s.qr();
  const adli = await s.bulgu();
  const adliRamak = await s.amir('/api/bildirim', { ...ramakKala, adimiYaz: true, aciklama: 'Adımla bildiriyorum, kaydım.' });
  const anonimAmir = await s.amir('/api/bildirim', { ...ramakKala, aciklama: 'Amir de adsız bildirdi, kaydım.' });
  // Eskiden: B-0003, B-0004, B-0005, B-0006 (tek seri).
  assert.deepEqual([anonim1, adli, adliRamak.veri.id, anonimAmir.veri.id], ['A-0001', 'B-0003', 'B-0004', 'A-0002']);
  assert.deepEqual(s.db.all("SELECT id, takip FROM bildirim WHERE takip LIKE 'ESKI%' ORDER BY id").map((x) => [x.id, x.takip]), [['B-0001', 'ESKI0001'], ['B-0002', 'ESKI0002']], 'eski numaralar aynı');
  // Eski anonim kayıt (B-) yine işlenebilir; yeni anonim (A-) de.
  assert.equal((await s.uzman('/api/bildirimler/B-0001/isle', { islem: 'kapat', not: 'İncelendi, kapatıldı.' })).durum, 200);
  assert.equal((await s.uzman(`/api/bildirimler/${anonim1}/isle`, { islem: 'kapat', not: 'İncelendi, kapatıldı.' })).durum, 200);
  // Uydurma önek kabul edilmez.
  assert.equal((await s.uzman('/api/bildirimler/X-0001/isle', { islem: 'kapat', not: 'İncelendi, kapatıldı.' })).durum, 404);
});

test('SON-1/SON-2 ayrı aralıklar: adlı numaralarda boşluk kalmaz, anonim satır adlıların tam saatleri arasına sıralanmaz', async (t) => {
  const s = await kur(t);
  // Hepsi aynı 15 dakikalık dilimde (14:30–14:45): adlı 14:31, anonim 14:33, adlı 14:36, anonim 14:38, adlı 14:41.
  const sira = [];
  for (const [dk, tur] of [[31, 'adli'], [33, 'anonim'], [36, 'adli'], [38, 'anonim'], [41, 'adli']]) {
    s.saat.an = Date.parse(`2026-12-17T14:${dk}:00+03:00`);
    sira.push({ dk, tur, id: tur === 'adli' ? await s.bulgu({ x: 300, y: 300 }) : await s.qr({ x: 300, y: 300 }) });
  }
  const adlilar = sira.filter((x) => x.tur === 'adli').map((x) => x.id), anonimler = sira.filter((x) => x.tur === 'anonim').map((x) => x.id);
  // Tek seride adlılar B-0001, B-0003, B-0005 olurdu: B-0002'nin 14:31 ile 14:36 arasında geldiği numaradan okunurdu.
  assert.deepEqual(adlilar, ['B-0001', 'B-0002', 'B-0003'], 'adlı numaralar ardışık: arada anonim için boşluk yok');
  assert.deepEqual(anonimler, ['A-0001', 'A-0002']);
  // Numara ancak kendi serisindeki komşularla karşılaştırılabilir; o komşular da anonim ve saatleri yuvarlanmış.
  const YUVARLAK = Date.parse('2026-12-17T14:30:00+03:00');
  s.saat.an = Date.parse('2026-12-17T15:10:00+03:00');
  const beklenen = ['B-0003', 'B-0002', 'B-0001', 'A-0002', 'A-0001'];   // ekrandaki saate göre yeniden eskiye
  for (const [ad, b] of [['amir', s.amir], ['müdür', s.mudur]]) {
    const l = (await b('/api/bildirimler')).veri.bildirimler;
    assert.deepEqual(l.map((x) => x.id), beklenen, `${ad}: anonimler 14:30 olarak sıralanır (eskiden 14:41, A, 14:36, A, 14:31)`);
    assert.ok(l.filter((x) => x.id.startsWith('A-')).every((x) => x.tarih === YUVARLAK && x.saatYaklasik));
    const n = (await b('/api/harita')).veri.noktalar.map((x) => x.id);
    assert.deepEqual(n, [...beklenen].reverse(), `${ad}: harita eskiden yeniye, anonimler 14:30 olarak`);
  }
  const mb = (await s.mcp('bildirimler')).bildirimler.map((x) => x.id);
  assert.deepEqual(mb, beklenen, 'MCP aynı sırayı verir');
  // Müdürün denetim kaydı: anonim satırlar yuvarlanmış saatiyle sıralanır ve sıra numarası (id) taşımaz.
  const dm = (await s.mudur('/api/denetim?limit=50')).veri.kayitlar.filter((d) => d.eylem === 'bildirim_eklendi');
  assert.deepEqual(dm.map((d) => d.nesne), beklenen);
  assert.ok(dm.every((d) => !('id' in d)), 'müdüre denetim satır numarası gitmez');
  // Uzman tam saati ve gerçek sırayı görür.
  assert.deepEqual((await s.uzman('/api/bildirimler')).veri.bildirimler.map((x) => x.id), ['B-0003', 'A-0002', 'B-0002', 'A-0001', 'B-0001']);
  assert.ok((await s.uzman('/api/denetim?limit=50')).veri.kayitlar.every((d) => 'id' in d));
});

test('SON-3 yeni seri DÖF kaynağında, haritada, kancada, MCP\'de, aynı olay birleştirmede ve dışa aktarımda aynı', async (t) => {
  const s = await kur(t, { KANCA_URL: 'https://kanca.firma.test/k', KANCA_SIRRI: 'k'.repeat(40) });
  const anonim = await s.qr({ x: 300, y: 300 });
  const ikinci = await s.qr({ aciklama: 'Aynı yağ lekesi, ben de kaydım.' });
  assert.deepEqual([anonim, ikinci], ['A-0001', 'A-0002']);
  // Uzman bağlar, aynı olayı birleştirir (asıl A-), DÖF açar (kaynak A-).
  s.db.run("INSERT INTO risk (id, bolge, tehlike, risk, onlem, o, f, s, kontrol, olusturma) VALUES ('R-01', 'TP', 'Zeminde yağ', 'Kayıp düşme', 'Temizlik', 3, 6, 7, '[]', 1)");
  const risk = 'R-01';
  assert.equal((await s.uzman(`/api/bildirimler/${anonim}/isle`, { islem: 'bagla', risk, not: 'Riske bağlandı, teşekkürler.' })).durum, 200);
  const birlestir = await s.uzman(`/api/bildirimler/${ikinci}/isle`, { islem: 'ayni_olay', asil: anonim.toLowerCase() });
  assert.equal(birlestir.durum, 200, JSON.stringify(birlestir.veri));
  assert.equal(s.db.get('SELECT ayni_olay FROM bildirim WHERE id = ?', ikinci).ayni_olay, anonim);
  const termin = new Date(s.saat.an + 10 * 86_400_000 + 3 * 3_600_000).toISOString().slice(0, 10);
  const dof = await s.uzman('/api/dof', { risk, aciklama: 'Yağ kaçağını gider, zemini temizle.', onlemTuru: 'muhendislik', sorumlu: 'ayse@firma.test', termin, bildirim: anonim });
  assert.equal(dof.durum, 201, JSON.stringify(dof.veri));
  for (const [ad, b] of [['uzman', s.uzman], ['amir (sorumlu)', s.amir], ['müdür', s.mudur]]) {
    const d = (await b(`/api/dof/${dof.veri.id}`)).veri;
    assert.equal(d.kaynak?.id, anonim, `${ad}: DÖF kaynağı ${JSON.stringify(d.kaynak)}`);
    assert.equal(d.kaynak.bildiren, 'Anonim');
  }
  assert.equal((await s.mcp('dof_detayi', { id: dof.veri.id })).kaynak.id, anonim, 'MCP dof_detayi');
  assert.ok((await s.mcp('risk_detayi', { id: risk })).bildirimler.some((x) => x.id === anonim), 'MCP risk_detayi');
  assert.ok((await s.mudur('/api/harita')).veri.noktalar.some((x) => x.id === anonim), 'harita');
  // Risk kaydı dışa aktarımı ("Son 90 gün bildirim" sütunu riskler listesinden gelir): anonim bildirim bir kez sayılır.
  const tablo = (await s.uzman('/api/riskler')).veri.riskler.find((r) => r.id === risk);
  assert.equal(tablo.bildirim90, 1, 'dışa aktarılan "Son 90 gün bildirim" anonim bildirimi bir kez sayar');
  // Kanca: anonimler dilim sonunda A- numarasıyla gidecek (kalıcı kuyruk); gövdede tam saat yok.
  const kuyruk = s.db.all('SELECT govde FROM kanca_kuyruk').map((x) => JSON.parse(x.govde)).filter((g) => g.tur === 'bildirim_alindi');
  assert.deepEqual(kuyruk.map((g) => g.veri.id), [anonim, ikinci]);
  assert.ok(kuyruk.every((g) => g.zaman === '2026-12-17T11:45:00.000Z'));
  assert.ok(!s.giden.some((g) => g.includes('bildirim_alindi')), 'anonimler henüz gitmedi');
});
