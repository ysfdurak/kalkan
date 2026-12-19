// Kullanıcı kararı, 19 Aralık 2026 ("Kalkan, fotoğraf numarası: anonime ayrı seri") ve DÖF termin biçimi düzeltmesi:
//   FOTO-1 Anonim ramak kalanın fotoğrafları kendi serisini alır (FA-00001…); adlı kayıtların (adlı bildirim, bulgu, DÖF,
//          önlem, kontrol) fotoğrafları F- serisinde ARDIŞIK kalır. Tek seride anonim fotoğrafın numarası, öncesindeki ve
//          sonrasındaki adlı fotoğrafların numaraları arasına sıkışıp yükleme anını daraltıyordu (bildirim numarasındaki
//          SON-1'in fotoğraf karşılığı). Numara yüklemede değil kayda bağlanırken verilir: yükleme anında bildirimin anonim
//          olacağı bilinmez; yükleme rastgele geçici anahtar (FG-…) döner, sıralı numara harcamaz. Eski numaralar değişmez.
//   FOTO-2 Fotoğraf erişim kuralı (#38, T2-1) aynen: DÖF fotoğrafı yalnız o DÖF'ü görebilene; bildirim fotoğrafı (anonim dahil)
//          okuma yetkisi olana; bağlanmamış yükleme kimseye verilmez.
//   TERMIN-1 DÖF termin iletisi "GG.AA.YYYY" diyordu ama API yalnız YYYY-AA-GG kabul ediyordu. İki biçim de kabul edilir;
//          iletideki örnekler ayrıştırıcıdan geçer; takvimde olmayan gün yine reddedilir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jpeg, kurum, ramakKala } from './yardimci.mjs';

const PAROLA = 'cok-gizli-parola-1';
const GUN_MS = 86_400_000;

async function kur(t) {
  const saat = { an: Date.parse('2026-12-17T14:31:00+03:00') };
  const s = await kurum(t, {}, { simdi: () => saat.an });
  for (const [e, ad, rol] of [['tolga@firma.test', 'Tolga Öztürk', 'amir'], ['nur@firma.test', 'Nur Bozkurt', 'mudur']]) {
    s.db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, 1)', e, ad, rol, e, s.app.parolaOzeti(PAROLA));
  }
  const giris = async (eposta) => { const b = s.tarayici(); assert.equal((await b('/api/giris', { eposta, parola: PAROLA })).durum, 200); return b; };
  const yukle = async (b, ad, adres = '/api/fotograf') => {
    const r = await b(adres, jpeg(ad), { 'content-type': 'image/jpeg' });
    assert.equal(r.durum, 201, JSON.stringify(r.veri));
    return r.veri.id;
  };
  /** Amirin adlı bulgusu, yeni bir fotoğrafla (+ isteğe bağlı başka yüklenmiş fotoğraflar). */
  const bulgu = async (ad, ek = []) => {
    const f = await yukle(s.amir, ad);
    const r = await s.amir('/api/bildirim', { ...ramakKala, tur: 'bulgu', etiket: ['isg'], aciklama: 'Rafta eğilme var, kontrol edilmeli.', fotolar: [...ek, f] });
    assert.equal(r.durum, 201, JSON.stringify(r.veri));
    return r.veri.id;
  };
  /** Girişsiz QR'dan anonim ramak kala, yeni bir fotoğrafla. */
  const qr = async (ad, ek = []) => {
    const b = s.tarayici();
    const f = await yukle(b, ad, '/api/fotograf?kod=depoqr2026');
    const r = await b('/api/bildirim', { ...ramakKala, kod: 'depoqr2026', fotolar: [...ek, f] });
    assert.equal(r.durum, 201, JSON.stringify(r.veri));
    return r.veri.id;
  };
  const fotoNo = (bildirim) => s.db.all("SELECT id FROM fotograf WHERE sahip_tur = 'bildirim' AND sahip_id = ? ORDER BY id", bildirim).map((x) => x.id);
  const getir = async (b, id) => {
    const r = await fetch(`${s.adres}/api/fotograf/${id}`, { headers: { cookie: b.cerez } });
    await r.arrayBuffer();
    return r.status;
  };
  const cerez = async (eposta) => {
    const r = await fetch(`${s.adres}/api/giris`, { method: 'POST', body: JSON.stringify({ eposta, parola: PAROLA }) });
    assert.equal(r.status, 200);
    return { cerez: r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
  };
  return { ...s, saat, giris, yukle, bulgu, qr, fotoNo, getir, cerez };
}

test('FOTO-1 anonim fotoğraf FA- serisini alır; adlı fotoğraf numaraları anonimler araya girse de ardışık; eski numaralar değişmez', async (t) => {
  const s = await kur(t);
  // Önceki sürümün tek seride yazdığı fotoğraflar: bağlanmış iki fotoğraf ve iki bekleyen yükleme (biri amirin, biri QR'ın).
  s.db.run("INSERT INTO bildirim (id, takip, tur, etiket, kategori, bolge, aciklama, tarih, durum) VALUES ('B-0001', 'ESKI0001', 'ramak_kala', 'isg', 'kayma', 'TP', 'Eski anonim bildirim, kaydım.', 1, 'yeni')");
  s.db.run("INSERT INTO bildirim (id, takip, tur, etiket, kategori, bolge, aciklama, bildiren, tarih, durum) VALUES ('B-0002', 'ESKI0002', 'bulgu', 'isg', 'kayma', 'TP', 'Eski adlı bulgu, kontrol.', 'ayse@firma.test', 2, 'yeni')");
  const eskiFoto = (id, sahipTur, sahipId, yukleyen) => s.db.run('INSERT INTO fotograf (id, sahip_tur, sahip_id, asama, sahne, dosya, tarih, yukleyen) VALUES (?, ?, ?, \'kanit\', NULL, ?, ?, ?)',
    id, sahipTur, sahipId, `${id}.jpg`, s.saat.an - 60_000, yukleyen);
  eskiFoto('F-00001', 'bildirim', 'B-0001', null);
  eskiFoto('F-00002', 'bildirim', 'B-0002', 'ayse@firma.test');
  eskiFoto('F-00003', 'bekleyen', 'bekleyen', 'ayse@firma.test');
  eskiFoto('F-00004', 'bekleyen', 'bekleyen', null);

  // Hepsi aynı 15 dakikalık dilimde: adlı 14:31, anonim 14:33, adlı 14:36, anonim 14:38, adlı 14:41.
  const kayit = [];
  for (const [dk, tur, ek] of [[31, 'adli', []], [33, 'anonim', []], [36, 'adli', ['F-00003']], [38, 'anonim', ['F-00004']], [41, 'adli', []]]) {
    s.saat.an = Date.parse(`2026-12-17T14:${dk}:00+03:00`);
    const id = tur === 'adli' ? await s.bulgu(`adli-${dk}`, ek) : await s.qr(`anonim-${dk}`, ek);
    kayit.push({ tur, id });
  }
  const adliFotolar = kayit.filter((x) => x.tur === 'adli').flatMap((x) => s.fotoNo(x.id));
  const anonimFotolar = kayit.filter((x) => x.tur === 'anonim').flatMap((x) => s.fotoNo(x.id));
  // Tek seride: F-00005 (adlı), F-00006 (anonim), F-00007 (adlı) … anonimin numarası iki adlının arasına sıkışırdı.
  assert.deepEqual(adliFotolar, ['F-00005', 'F-00003', 'F-00006', 'F-00007'], 'adlı yeni fotoğraflar ardışık (F-00005, F-00006, F-00007); eski bekleyen F-00003 numarasını korur');
  assert.deepEqual(anonimFotolar, ['FA-00001', 'FA-00002', 'FA-00003'], 'anonim fotoğraflar kendi serisinde; eski bekleyen anonim yükleme de bağlanınca FA- alır');
  assert.deepEqual(s.db.all("SELECT id, sahip_id FROM fotograf WHERE id IN ('F-00001', 'F-00002')").map((x) => [x.id, x.sahip_id]), [['F-00001', 'B-0001'], ['F-00002', 'B-0002']], 'bağlanmış eski fotoğrafların numarası aynı');
  assert.equal(s.db.get("SELECT count(*) n FROM fotograf WHERE id LIKE 'FG-%' AND sahip_tur != 'bekleyen'").n, 0, 'bağlanmış fotoğrafta geçici anahtar kalmaz');

  // Yükleme sıralı numara harcamaz: dönen anahtar rastgele, iki yükleme ardışık değil, bağlanmadan okunmaz.
  const g1 = await s.yukle(s.amir, 'gecici-1'), g2 = await s.yukle(s.amir, 'gecici-2');
  for (const g of [g1, g2]) assert.match(g, /^FG-[0-9a-f]{24}$/);
  assert.notEqual(g1, g2);
  assert.equal((await s.amir(`/api/fotograf/${g1}`)).durum, 404, 'bağlanmamış yükleme okunmaz');
  // Bekleyen yüklemeler bağlanınca sıra kaldığı yerden sürer (yükleme sayacı tüketmedi).
  s.saat.an = Date.parse('2026-12-17T14:44:00+03:00');
  const son = await s.bulgu('adli-44');
  assert.deepEqual(s.fotoNo(son), ['F-00008']);

  // Amirin ve müdürün gördüğü liste: anonim fotoğraf FA- numarası ve adresiyle gelir, saati yuvarlanmıştır.
  s.saat.an = Date.parse('2026-12-17T15:10:00+03:00');
  const mudur = await s.giris('nur@firma.test');
  for (const [ad, b] of [['amir', s.amir], ['müdür', mudur]]) {
    const l = (await b('/api/bildirimler')).veri.bildirimler;
    const anonim = l.filter((x) => kayit.some((k) => k.tur === 'anonim' && k.id === x.id)).flatMap((x) => x.fotolar);
    assert.deepEqual(anonim.map((f) => f.id).sort(), ['FA-00001', 'FA-00002', 'FA-00003'], ad);
    assert.ok(anonim.every((f) => f.url === `api/fotograf/${f.id}` && f.tarih === Date.parse('2026-12-17T14:30:00+03:00') && f.yukleyen == null), `${ad}: ${JSON.stringify(anonim)}`);
  }
});

test('FOTO-2 erişim kuralı aynen: DÖF fotoğrafı yalnız o DÖF\'ü görebilene; anonim (FA-) fotoğraf okuma yetkisi olana', async (t) => {
  const s = await kur(t);
  const tolga = await s.giris('tolga@firma.test');
  const r = await s.uzman('/api/riskler', { bolge: 'TP', tehlike: 'Koridorda yağ', risk: 'Kayma ve düşme', onlem: 'Yok', o: 3, f: 6, s: 7 });
  const termin = new Date(s.saat.an + 10 * GUN_MS + 3 * 3_600_000).toISOString().slice(0, 10);
  const dT = (await s.uzman('/api/dof', { risk: r.veri.id, aciklama: 'Kaymaz zemin kaplaması', onlemTuru: 'muhendislik', sorumlu: 'tolga@firma.test', termin })).veri.id;
  const yuklenen = await s.yukle(tolga, 'tolga-sonra');
  assert.equal((await tolga(`/api/dof/${dT}/durum`, { durum: 'dogrulama', fotolar: [yuklenen], not: 'Kaplandı' })).durum, 200);
  const dofFoto = (await s.uzman(`/api/dof/${dT}`)).veri.fotolar.map((f) => f.id);
  assert.deepEqual(dofFoto, ['F-00001'], 'DÖF fotoğrafı bağlanınca F- numarasını alır');

  const anonim = await s.qr('anonim-foto');
  const [fa] = s.fotoNo(anonim);
  assert.equal(fa, 'FA-00001');

  const [ayse, tolgaC, elif, nur, anonimC] = [await s.cerez('ayse@firma.test'), await s.cerez('tolga@firma.test'), await s.cerez('elif@firma.test'), await s.cerez('nur@firma.test'), { cerez: '' }];
  // #38 (T2-1): başka amirin DÖF fotoğrafı numarayla indirilmez; sorumlu, uzman, müdür görür.
  assert.equal(await s.getir(ayse, 'F-00001'), 404, 'başka amirin DÖF fotoğrafı');
  assert.equal(await s.getir(tolgaC, 'F-00001'), 200, 'sorumlu');
  assert.equal(await s.getir(elif, 'F-00001'), 200, 'uzman');
  assert.equal(await s.getir(nur, 'F-00001'), 200, 'müdür');
  // Anonim bildirim fotoğrafı: amirin okumasında kaldı (yeni numarayla da); girişsiz okunmaz.
  for (const [ad, c] of [['amir', ayse], ['öteki amir', tolgaC], ['uzman', elif], ['müdür', nur]]) assert.equal(await s.getir(c, fa), 200, ad);
  assert.equal(await s.getir(anonimC, fa), 401, 'girişsiz');
  // Yükleme anahtarı ve olmayan numara: 404.
  assert.equal(await s.getir(elif, yuklenen), 404, 'eski geçici anahtar bağlandıktan sonra kayıtlı değil');
  assert.equal(await s.getir(elif, 'FA-99999'), 404);
  // Başkasının bekleyen yüklemesi (amir ya da QR) bağlanamaz: anahtar tahmin edilemez, bilinse de yükleyen tutmaz.
  const tolganinBekleyen = await s.yukle(tolga, 'tolga-bekleyen');
  const b = await s.amir('/api/bildirim', { ...ramakKala, tur: 'bulgu', etiket: ['isg'], aciklama: 'Başkasının fotoğrafını bağlamayı dener.', fotolar: [tolganinBekleyen] });
  assert.equal(b.durum, 201);
  assert.deepEqual(s.fotoNo(b.veri.id), [], 'başkasının yüklemesi bağlanmadı');
});

test('TERMIN-1 DÖF termini YYYY-AA-GG ve GG.AA.YYYY ile kabul edilir; ileti iki biçimi de söyler ve örnekleri geçer', async (t) => {
  const s = await kur(t);
  const r = await s.uzman('/api/riskler', { bolge: 'TP', tehlike: 'Koridorda yağ', risk: 'Kayma ve düşme', onlem: 'Yok', o: 3, f: 6, s: 7 });
  const dof = (termin) => s.uzman('/api/dof', { risk: r.veri.id, aciklama: 'Kaymaz zemin kaplaması', onlemTuru: 'muhendislik', sorumlu: 'ayse@firma.test', termin });
  const iso = await dof('2026-12-27');
  assert.equal(iso.durum, 201, JSON.stringify(iso.veri));
  const tr = await dof('27.12.2026');
  assert.equal(tr.durum, 201, `eski kodda 400: ${JSON.stringify(tr.veri)}`);
  const terminler = s.db.all('SELECT termin FROM dof ORDER BY id').map((x) => x.termin);
  assert.equal(terminler[0], terminler[1], 'iki biçim aynı güne çıkar');
  assert.equal(terminler[0], Date.parse('2026-12-27T00:00:00+03:00'));

  // Takvimde olmayan gün ve bozuk biçim yine reddedilir; ileti kabul edilen iki biçimi söyler.
  for (const kotu of ['31.02.2027', '2027-02-31', '27/12/2026', '7.1.2027', '27.12.26', '', null]) {
    const k = await dof(kotu);
    assert.equal(k.durum, 400, `${kotu}: ${JSON.stringify(k.veri)}`);
    assert.match(k.veri.hata, /YYYY-AA-GG/);
    assert.match(k.veri.hata, /GG\.AA\.YYYY/);
  }
  // İletideki örnek tarihlerin her biri ayrıştırıcıdan geçer (biçim hatası değil, en çok "geçmiş tarih" olabilir).
  const ileti = (await dof('yarın')).veri.hata;
  const ornekler = ileti.match(/\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4}/g) ?? [];
  assert.ok(ornekler.length >= 2, ileti);
  for (const o of ornekler) {
    const k = await dof(o);
    assert.doesNotMatch(String(k.veri.hata ?? ''), /biçim/, `${o} iletide örnek ama reddedildi: ${JSON.stringify(k.veri)}`);
  }
});
