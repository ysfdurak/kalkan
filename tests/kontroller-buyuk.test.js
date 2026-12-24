// KAL-01 (24 Aralık 2026): Kontroller ekranı ekipman sayısıyla karesel yavaşlıyordu (1.000 ekipmanda 14 sn, sunucu herkese
// kapanıyordu). Kurum kipi, 1.000 ekipman, 60 risk, 3.000 kontrol: süre ve sonuç birlikte denetlenir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sunucu } from './yardimci.mjs';

const N = 1000, GUN = 864e5;
const BOLGE = ['MK', 'YR', 'TP', 'SJ', 'SV', 'ST', 'OF'], TUR = ['yangin', 'yangin', 'yangin', 'yangin', 'raf', 'raf', 'kaldirma', 'elektrik'];

test('1.000 ekipmanda Kontroller, pano ve harita sunucuyu bekletmez; sonuç doğru', { timeout: 120_000 }, async () => {
  const s = await sunucu({ DEMO_MODE: 'false', BILDIRIM_KODU: 'depoqr2026' });
  try {
    const db = s.app.kurumStore, an = Date.now();
    db.run('INSERT INTO kullanici (eposta,ad,rol,kisi,parola,olusturma) VALUES (?,?,?,?,?,1)', 'u1@f.test', 'Uzman', 'uzman', 'u1@f.test', s.app.parolaOzeti('cok-gizli-parola-1'));
    const u = s.tarayici();
    await u('/api/giris', { eposta: 'u1@f.test', parola: 'cok-gizli-parola-1' });
    const varlik = Array.from({ length: N }, (_, i) => ({ kod: `X-${i}`, tur: TUR[i % 8], bolge: BOLGE[i % 7] }));
    for (let i = 0; i < N; i += 500) assert.equal((await u('/api/katalog/varliklar', Buffer.from(`Kod;Ad;Kontrol türü;Bölge kodu\n${varlik.slice(i, i + 500).map((v) => `${v.kod};Ekipman ${v.kod};${v.tur};${v.bolge}`).join('\n')}`))).durum, 200);
    db.islem(() => varlik.slice(1).forEach((v, i) => { for (let k = 0; k < 3; k++) db.run('INSERT INTO kontrol (id,varlik,tur,tarih,sonuc,kaydeden,kayit) VALUES (?,?,?,?,?,?,?)', `K-${10000 + i * 3 + k}`, v.kod, v.tur, an - (5 + k * 360) * GUN, k === 0 && v.kod === 'X-9' ? 'uygunsuz' : 'uygun', 'u', an); }));
    const riskler = [];
    for (let i = 0; i < 60; i++) {
      const r = { bolge: BOLGE[i % 7], kontrol: i % 2 ? ['yangin', 'raf'] : ['kaldirma'] };
      const y = await u('/api/riskler', { ...r, tehlike: `Tehlike no ${i}`, risk: `Risk metni ${i}`, onlem: 'Önlem', o: 3, f: 6, s: 7 });
      riskler.push({ ...r, id: y.veri.id ?? y.veri.risk?.id });
    }
    for (const yol of ['kontroller', 'pano', 'harita']) {
      const bas = performance.now(), y = await u(`/api/${yol}`), sure = performance.now() - bas;
      assert.equal(y.durum, 200, yol);
      assert.ok(sure < 1500, `${yol}: ${Math.round(sure)} ms`);
    }
    const { kontroller } = (await u('/api/kontroller')).veri;
    const hepsi = kontroller.map((k) => ({ kod: k.varlik, tur: k.tur, bolge: k.bolge })); // yardımcının kurduğu ekipman dahil
    assert.ok(varlik.every((v) => hepsi.some((x) => x.kod === v.kod)));
    const bul = (k) => kontroller.find((x) => x.varlik === k);
    assert.equal(kontroller[0].varlik, 'X-9', 'uygunsuz ekipman en başta');
    assert.equal(bul('X-0').durum.durum, 'yok');
    assert.deepEqual([bul('X-0').kayitSayisi, bul('X-5').kayitSayisi], [0, 3]);
    // Beklenen eşleme koddan bağımsız: aynı bölgede o türden ekipman varsa yalnız onlar, yoksa depodaki bütün o tür.
    for (const v of varlik.filter((_, i) => i % 37 === 0)) {
      const beklenen = riskler.filter((r) => r.kontrol.includes(v.tur) && (r.bolge === v.bolge || !hepsi.some((x) => x.tur === v.tur && x.bolge === r.bolge))).map((r) => r.id);
      assert.deepEqual(bul(v.kod).riskler, beklenen, v.kod);
    }
  } finally { s.kapat(); }
});

test('kurulum örneği: istek sınırı ve ters vekil başlığı', () => {
  assert.ok(Number(/^DAKIKALIK_ISTEK=(\d+)$/m.exec(readFileSync(new URL('../kurulum/.env.ornek', import.meta.url), 'utf8'))[1]) >= 2000);
  assert.match(readFileSync(new URL('../kurulum/KURULUM.md', import.meta.url), 'utf8'), /X-Forwarded-For \$remote_addr/);
});
