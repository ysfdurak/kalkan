// KAL-05 (24 Aralık 2026): yanlış riske bağlanan bildirim ve yanlış tarihli kontrol düzeltilemiyordu; tek tıklama hatası
// sayıları, eğilim uyarısını ve kontrol tarihini kalıcı bozuyordu. Eski kayıt silinmez, hesaba girmez.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AMIR, CALISAN, UZMAN, alan, gun, kod, kurum, ramakKala } from './yardimci.mjs';
import { mcpTalimati } from '../server/mcp.js';

const GUN = 86_400_000, MUDUR = { rol: 'mudur', kisi: 'K-NBOZKURT' };
const NOT = 'İncelendi, kanıt olarak eklendi.', NEDEN = 'Yanlış riske bağlandı, TP koridoru başka risk';
const bildir = (servis) => servis.bildirimEkle(CALISAN, { ...ramakKala, ad: true }).id;
const reddeder = (fn, durum) => { assert.throws(fn, (e) => (durum ? e.durum === durum : true)); };

test('bildirim geri alınır: gelen kutusuna döner, eski riskin sayısı ve önerisi eskisi gibi olur, sonra doğru riske bağlanır', () => {
  const { servis, saat } = alan();
  const [yanlis, dogru] = servis.riskler(UZMAN).riskler.filter((r) => !r.oneriler.length).slice(0, 2);
  const once = servis.riskDetay(UZMAN, yanlis.id);
  const id = bildir(servis);
  servis.bildirimIsle(UZMAN, id, { islem: 'bagla', risk: yanlis.id, not: NOT });
  const bagli = servis.riskDetay(UZMAN, yanlis.id);
  assert.equal(bagli.bildirim90, once.bildirim90 + 1);
  assert.ok(bagli.oneriler.length > once.oneriler.length, 'bağlanan ramak kala gözden geçirme ister');
  saat.an += 60_000;
  for (const kim of [AMIR, CALISAN]) reddeder(() => servis.bildirimGeriAl(kim, id, { gerekce: NEDEN }), 403);
  reddeder(() => servis.bildirimGeriAl(UZMAN, id, { gerekce: '' }), 400);
  assert.equal(servis.bildirimGeriAl(MUDUR, id, { gerekce: NEDEN }).eskiRisk, yanlis.id, 'depo müdürü de düzeltebilir');
  const sonra = servis.riskDetay(UZMAN, yanlis.id);
  assert.equal(sonra.bildirim90, once.bildirim90);
  assert.deepEqual(sonra.oneriler, once.oneriler);
  assert.ok(servis.bildirimler(UZMAN, { durum: 'yeni' }).bildirimler.some((b) => b.id === id));
  reddeder(() => servis.bildirimGeriAl(UZMAN, id, { gerekce: NEDEN }), 409);
  servis.bildirimIsle(UZMAN, id, { islem: 'bagla', risk: dogru.id, not: NOT });
  const [g] = servis.duzeltmeler(UZMAN).gecmis;
  assert.deepEqual([g.nesne, g.eski.risk, g.eski.not, g.gerekce], [id, yanlis.id, NOT, NEDEN], 'eski bağ kayıtta durur');
  assert.ok(servis.denetimKaydi(UZMAN, {}).kayitlar.some((k) => k.eylem === 'bildirim_geri_alindi' && k.nesne === id));
});

/** Yakında kapanmış bir DÖF'ü olan risk: örnek alandaki D-001 gibi. */
function kapanmisDof({ store, saat }) {
  const d = store.get("SELECT * FROM dof WHERE durum = 'kapandi' AND iptal IS NULL ORDER BY kapanis DESC LIMIT 1");
  saat.an = Math.max(saat.an, d.kapanis + 2 * GUN);
  return d;
}

test('yanlış bağlamanın yeniden açtığı DÖF eski kapanışıyla kapanır; üzerinde çalışıldıysa açık kalır ve söylenir', () => {
  for (const eskiSurum of [false, true]) {
    const a = alan(), { servis, store } = a, d = kapanmisDof(a), id = bildir(servis);
    assert.equal(servis.bildirimIsle(UZMAN, id, { islem: 'bagla', risk: d.risk, not: NOT }).yenidenAcilanDof, d.id);
    // 0.6.8 ve öncesinde açılan DÖF'ün denetim satırında eski değerler yoktu
    if (eskiSurum) store.run("UPDATE denetim SET ayrinti = ? WHERE eylem = 'dof_yeniden_acildi' AND nesne = ?", JSON.stringify({ risk: d.risk }), d.id);
    assert.equal(servis.bildirimGeriAl(UZMAN, id, { gerekce: NEDEN }).dofKapandi, d.id);
    const s = store.get('SELECT * FROM dof WHERE id = ?', d.id);
    const kapanis = (x) => (eskiSurum ? gun(x.kapanis) : x.kapanis);   // eski sürümde gün olaylardan bulunur (örnek veride dakika farklı)
    assert.deepEqual([s.durum, kapanis(s), s.yeniden_kontrol, s.kalicilik_tarih, s.yeniden_acilma], [d.durum, kapanis(d), d.yeniden_kontrol, d.kalicilik_tarih, d.yeniden_acilma], `eski sürüm: ${eskiSurum}`);
    assert.match(servis.dofDetay(UZMAN, d.id).olaylar.at(-1).not, /yanlış bağlanmıştı/);
  }
  const a = alan(), { servis, store } = a, d = kapanmisDof(a), id = bildir(servis);
  servis.bildirimIsle(UZMAN, id, { islem: 'bagla', risk: d.risk, not: NOT });
  store.run("INSERT INTO dof_olay (dof, tarih, kim, eski, yeni, not_metni) VALUES (?, ?, 'K-SKARA', 'yapiliyor', 'yapiliyor', 'Parça söküldü')", d.id, a.saat.an);
  const r = servis.bildirimGeriAl(UZMAN, id, { gerekce: NEDEN });
  assert.deepEqual([r.dofKapandi, r.dofAcikKaldi], [null, d.id]);
  assert.equal(store.get('SELECT durum FROM dof WHERE id = ?', d.id).durum, 'yapiliyor');
});

test('geri alma sırası: birleştirilmiş bildirim ve ondan açılmış DÖF önce çözülür; açılan yeni risk kalır ve söylenir', () => {
  const { servis, saat } = alan();
  const risk = servis.riskler(UZMAN).riskler[0].id, asil = bildir(servis), ikinci = bildir(servis);
  servis.bildirimIsle(UZMAN, asil, { islem: 'bagla', risk, not: NOT });
  servis.bildirimIsle(UZMAN, ikinci, { islem: 'ayni_olay', asil });
  assert.throws(() => servis.bildirimGeriAl(UZMAN, asil, { gerekce: NEDEN }), new RegExp(ikinci));
  servis.bildirimGeriAl(UZMAN, ikinci, { gerekce: 'Aynı olay değilmiş' });
  const dof = servis.dofAc(UZMAN, { risk, aciklama: 'Koridora yağ emici konacak', onlemTuru: 'muhendislik', sorumlu: AMIR.kisi, termin: gun(saat.an + 3 * GUN), bildirim: asil }).id;
  assert.throws(() => servis.bildirimGeriAl(UZMAN, asil, { gerekce: NEDEN }), new RegExp(dof));
  servis.dofIptal(UZMAN, dof, { gerekce: 'Yanlış bildirime dayandı' });
  servis.bildirimGeriAl(UZMAN, asil, { gerekce: NEDEN });
  const b = servis.bildirimler(UZMAN, { durum: 'yeni' }).bildirimler;
  assert.ok([asil, ikinci].every((x) => b.some((y) => y.id === x && !y.ayniOlay && !y.risk)));
});

test('yanlış tarihli kontrol düzeltilir: eski kayıt durur, hesaba girmez; doğru tarih geçerli olur', () => {
  const { servis, store, saat } = alan();
  const durum = () => servis.kontroller(UZMAN).kontroller.find((k) => k.varlik === 'YT-01').durum;
  store.run("DELETE FROM kontrol WHERE varlik = 'YT-01'");
  const { id } = servis.kontrolEkle(AMIR, { varlik: 'YT-01', sonuc: 'uygun', tarih: gun(saat.an) });
  assert.ok(durum().kalanGun > 360);
  reddeder(() => servis.kontrolDuzelt(AMIR, id, { gerekce: 'Tarih yanlış' }), 403);
  reddeder(() => servis.kontrolDuzelt(UZMAN, id, { gerekce: ' ' }), 400);
  // Hep ya hiç: yeni kayıt kurala uymuyorsa eskisi de geçerli kalır
  assert.throws(() => servis.kontrolDuzelt(UZMAN, id, { gerekce: 'Tarih yanlış girildi', yeni: { sonuc: 'uygun', tarih: gun(saat.an + 5 * GUN) } }), /gelecekte/);
  assert.equal(durum().son.id, id);
  const r = servis.kontrolDuzelt(MUDUR, id, { gerekce: 'Tarih yanlış girildi', yeni: { sonuc: 'uygun', tarih: gun(saat.an - 340 * GUN) } });
  assert.equal(durum().son.id, r.yeniId);
  assert.ok(durum().kalanGun <= 26, `kalan ${durum().kalanGun} gün`);
  assert.equal(store.get('SELECT count(*) n FROM kontrol WHERE id = ?', id).n, 1, 'eski kayıt silinmedi');
  reddeder(() => servis.kontrolDuzelt(UZMAN, id, { gerekce: 'Tarih yanlış girildi' }), 409);
  servis.kontrolDuzelt(UZMAN, r.yeniId, { gerekce: 'Bu ekipmanda hiç kontrol yapılmamış' });
  assert.equal(durum().durum, 'yok', 'yenisi verilmezse kayıt yalnız hesaptan çıkar');
  const g = servis.duzeltmeler(MUDUR);
  assert.deepEqual(g.gecmis.map((x) => x.nesne), [r.yeniId, id]);
  assert.ok(!g.kontroller.some((k) => [id, r.yeniId].includes(k.id)));
});

test('yanlış "uygunsuz" düzeltilince riskin puan kilidi kalkar; raporlu ekipmanın kuralı düzeltmede de geçerli', () => {
  const { servis, saat } = alan();
  const bugun = gun(saat.an);
  const { id } = servis.kontrolEkle(AMIR, { varlik: 'FL-01', sonuc: 'uygunsuz', tarih: bugun, not: 'Fren tutmuyor' });
  const fl = () => servis.kontroller(UZMAN).kontroller.find((k) => k.varlik === 'FL-01').durum.durum;
  assert.equal(fl(), 'uygunsuz');
  assert.equal(kod(() => servis.kontrolDuzelt(UZMAN, id, { gerekce: 'Başka forklifte aitti', yeni: { sonuc: 'uygun', tarih: bugun } })), 'rapor_gerekli');
  servis.kontrolDuzelt(UZMAN, id, { gerekce: 'Kayıt FL-02 içindi', yeni: { varlik: 'FL-02', sonuc: 'uygunsuz', tarih: bugun, not: 'Fren tutmuyor' } });
  assert.notEqual(fl(), 'uygunsuz');
  assert.equal(servis.kontroller(UZMAN).kontroller.find((k) => k.varlik === 'FL-02').durum.durum, 'uygunsuz');
});

test('uçlar: kurumda uzman düzeltir, operasyon yöneticisi 403 alır', async (t) => {
  const { uzman, amir } = await kurum(t);
  const k = await uzman('/api/kontroller', { varlik: 'YT-01', sonuc: 'uygun', tarih: gun(Date.now()) });
  assert.equal((await amir(`/api/kontroller/${k.veri.id}/duzelt`, { gerekce: 'Tarih yanlış' })).durum, 403);
  assert.equal((await amir('/api/duzeltmeler')).durum, 403);
  assert.equal((await uzman(`/api/kontroller/${k.veri.id}/duzelt`, { gerekce: 'Tarih yanlış' })).veri.durum.durum, 'yok');
  assert.equal((await uzman('/api/bildirimler/B-0001/geri-al', { gerekce: 'Yanlış risk' })).durum, 404);
});

test('MCP talimatı kurumda kurgusal şirketi anlatmaz (Arıza Defteri AD-09 türdeşi)', () => {
  assert.match(mcpTalimati(true), /Yıldız Ev & Yaşam/);
  assert.doesNotMatch(mcpTalimati(false), /Yıldız Ev/);
});
