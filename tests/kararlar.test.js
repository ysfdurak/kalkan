// Yöntem uygunluğu kararları (kullanıcı, 17 Aralık 2026): Fine-Kinney tablosu, eşik ayar ekranı, termin bantları,
// değerlendirme ekibi, NACE → tehlike sınıfı ve RD geçerliliği. Her test kararın somut örneğini sayılarıyla kullanır.
// Kararlar: lens-eval/yontem/fix/kalkan_kararlar.md (1–5), docs/KIYAS.md §1b ve §5.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { servisOlustur } from '../server/servis.js';
import { alan, UZMAN, AMIR, CALISAN, gun, SAAT, kod, ramakKala, sunucu } from './yardimci.mjs';

const oku = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const MUDUR = { rol: 'mudur', kisi: 'K-NBOZKURT' };
const GUN_MS = 24 * SAAT;
const hata = (fn) => { try { fn(); } catch (e) { return e; } return null; };

// --- 1. Fine-Kinney tablosu ---------------------------------------------------------------------------
test('K1: varsayılan etiketler Türkiye tablosu, kaynağı katalogda (Ş 7 dış ilk yardım, Ş 15 iş kaybı, Ş 40 öldürücü)', () => {
  const { servis } = alan();
  const k = servis.katalog();
  assert.match(k.olcek.kaynak, /Ankara Üniversitesi/);
  assert.equal(k.olcek.kod, 'tr');
  const s = Object.fromEntries(k.siddet);
  assert.match(s[7], /dış ilk yardım/);
  assert.match(s[15], /iş kaybı/);
  assert.match(s[40], /Öldürücü/);
  assert.doesNotMatch(JSON.stringify(k.siddet), /iş günü kaybı|uzuv kaybı/, 'karma etiketler kalmadı');
  assert.deepEqual(k.olasilik.map(([v]) => v), [0.2, 0.5, 1, 3, 6, 10], 'basamak değerleri aynı');
});

test('K1: karma etiketlerle puanlanmış kurum dosyası: puan aynı kalır, anlamı değişen basamaktaki riskler bir kez listelenir', () => {
  const { servis, store, saat } = alan();
  const once = Object.fromEntries(servis.riskler(UZMAN).riskler.map((r) => [r.id, [r.R, r.sinif]]));
  store.db.prepare("DELETE FROM meta WHERE anahtar IN ('olcek_tablosu', 'olcek_bekleyen')").run();   // 0.3.3 dosyası: tablo kaydı yok
  const s2 = servisOlustur({ store, simdi: () => saat.an });
  const g = s2.olcekGecisi(UZMAN);
  const beklenen = store.all('SELECT id FROM risk WHERE s IN (3, 7, 15) ORDER BY id').map((r) => r.id);
  assert.ok(beklenen.includes('R-06'), 'R-06 (Ş 7, "iş günü kaybı") listede');
  assert.deepEqual(g.riskler.map((r) => r.id), beklenen);
  assert.deepEqual(g.degisen.map((d) => `${d.olcek} ${d.deger}`), ['siddet 3', 'siddet 7', 'siddet 15']);
  const r06 = g.riskler.find((r) => r.id === 'R-06');
  assert.equal(r06.R, 126, 'R-06 = 3 × 6 × 7 = 126, yeniden sınıflanmadı');
  assert.equal(r06.sinifAd, 'Önemli');
  assert.match(r06.basamaklar[0], /Şiddet \(Ş\) 7: Önemli hasar\/yaralanma, dış ilk yardım/);
  assert.deepEqual(Object.fromEntries(s2.riskler(UZMAN).riskler.map((r) => [r.id, [r.R, r.sinif]])), once, 'hiçbir puan ve sınıf değişmedi');
  assert.equal(kod(() => s2.olcekGecisiGoruldu(MUDUR)), 'yetki');
  s2.olcekGecisiGoruldu(UZMAN);
  assert.equal(s2.olcekGecisi(UZMAN), null, 'bir kez gösterilir');
  assert.match(store.get("SELECT ayrinti FROM denetim WHERE eylem = 'olcek_gecisi_goruldu'").ayrinti, /R-06/);
  assert.equal(servisOlustur({ store, simdi: () => saat.an }).olcekGecisi(UZMAN), null, 'yeniden açılışta tekrar çıkmaz');
});

test('K1: kurum kendi etiket tablosunu yükler; değerler sabit, etiket değişen basamaktaki riskler listelenir', () => {
  const { servis, store } = alan();
  const tr = servis.ayarlar(UZMAN).olcek.varsayilan;
  const tablo = { ad: 'Yıldız RD prosedürü Tablo 2', kaynak: 'YEY-İSG-PR-04 rev. 3, 2026', olasilik: tr.olasilik, frekans: tr.frekans,
    siddet: tr.siddet.map(([v, e]) => [v, v === 40 ? 'Tek ölüm' : e]) };
  const g = { secim: 'kurum', tablo, gerekce: 'İşyerinin RD prosedürü bu tabloyu kullanıyor.' };
  assert.equal(kod(() => servis.olcekKaydet(AMIR, g)), 'yetki');
  assert.match(hata(() => servis.olcekKaydet(UZMAN, { ...g, tablo: { ...tablo, olasilik: [[0.1, 'Neredeyse imkânsız'], ...tablo.olasilik.slice(1)] } })).message, /basamak değerleri/);
  assert.match(hata(() => servis.olcekKaydet(UZMAN, { ...g, tablo: { ...tablo, siddet: tablo.siddet.map(([v, e]) => [v, v === 1 ? 'x'.repeat(81) : e]) } })).message, /2 ile 80/);
  const r = servis.olcekKaydet(UZMAN, g);
  assert.equal(r.olcek.ad, 'Yıldız RD prosedürü Tablo 2');
  assert.equal(Object.fromEntries(servis.katalog().siddet)[40], 'Tek ölüm');
  const s40 = store.all('SELECT id FROM risk WHERE s = 40 ORDER BY id').map((x) => x.id);
  assert.deepEqual(r.gecis.riskler.map((x) => x.id), s40, 'yalnız Ş 40 riskleri (R-02, R-03…)');
  assert.ok(s40.includes('R-02'));
  assert.equal(servis.riskDetay(UZMAN, 'R-02').R, 240, 'R-02 puanı aynı');
  assert.match(store.get("SELECT ayrinti FROM denetim WHERE eylem = 'olcek_tablosu_degisti'").ayrinti, /YEY-İSG-PR-04/);
  // Türkiye tablosuna geri dönmek de listelenir (Ş 40 yine değişti).
  servis.olcekGecisiGoruldu(UZMAN);
  assert.deepEqual(servis.olcekKaydet(UZMAN, { secim: 'tr', gerekce: 'Prosedür Türkiye tablosuna döndü.' }).gecis.riskler.map((x) => x.id), s40);
});

// --- 2. Eşikler için uzman yetkili ayar ekranı ---------------------------------------------------------
test('K2: ayar ekranı yalnız uzmanın; aralık dışı ve bilinmeyen anahtar reddedilir; md. 12(2)(ç) kapatılamaz', () => {
  const { servis } = alan();
  const g = { esikler: { ramakKalaEsik: 2 }, gerekce: 'Pilot depoda erken uyarı isteniyor.' };
  assert.equal(kod(() => servis.ayarKaydet(AMIR, g)), 'yetki');
  assert.equal(kod(() => servis.ayarKaydet(MUDUR, g)), 'yetki');
  for (const [k, v] of [['dayanakGun', -5], ['dayanakGun', 99999], ['ramakKalaEsik', 2.5], ['ramakKalaGun', 'doksan'], ['toleransYokTerminGun', -1], ['esasliTerminGun', 400]]) {
    assert.equal(hata(() => servis.ayarKaydet(UZMAN, { ...g, esikler: { [k]: v } }))?.durum, 400, `${k} = ${v}`);
  }
  const m = hata(() => servis.ayarKaydet(UZMAN, { ...g, esikler: { mevzuatOnerisi: false } }));
  assert.equal(m.kod, 'mevzuat');
  assert.match(m.message, /kapatılamaz/);
  assert.equal(hata(() => servis.ayarKaydet(UZMAN, { ...g, gerekce: 'kısa' }))?.durum, 400, 'gerekçe zorunlu');
  assert.match(hata(() => servis.ayarKaydet(UZMAN, { ...g, esikler: { toleransYokTerminGun: 30, esasliTerminGun: 20 } })).message, /kısa olamaz/);
});

test('K2: eşik değişince öneriler yeniden hesaplanır (R-09\'a 90 günde 2 ramak kala: eşik 3 → eğilim yok, eşik 2 → "olasılık" önerisi) ve denetime yazılır', () => {
  const { servis, saat, store } = alan();
  assert.equal(store.get("SELECT count(*) n FROM bildirim WHERE risk = 'R-09' AND tur = 'ramak_kala' AND tarih >= ?", saat.an - 90 * GUN_MS).n, 0);
  for (const a of ['Sorterde sıkışan koliye uzanıldı.', 'Koruyucu kapak açıkken bant çalıştı.']) {
    const b = servis.bildirimEkle(CALISAN, { ...ramakKala, bolge: 'SV', kategori: 'makine', aciklama: a });
    saat.an += SAAT;
    servis.bildirimIsle(UZMAN, b.id, { islem: 'bagla', risk: 'R-09', not: 'İncelendi, bağlandı.' });
  }
  assert.deepEqual(servis.riskDetay(UZMAN, 'R-09').oneriler.map((o) => o.tur), ['mevzuat'], 'varsayılan eşik 3: yalnız mevzuat önerisi');
  servis.ayarKaydet(UZMAN, { esikler: { ramakKalaEsik: 2 }, gerekce: 'Pilot depoda erken uyarı isteniyor.' });
  const o = servis.riskDetay(UZMAN, 'R-09').oneriler;
  assert.deepEqual(o.map((x) => x.tur), ['mevzuat', 'olasilik']);
  assert.match(o[1].mesaj, /eşiği 2/);
  const d = JSON.parse(store.get("SELECT ayrinti FROM denetim WHERE eylem = 'ayar_degisti'").ayrinti);
  assert.deepEqual(d.degisen, [{ kod: 'ramakKalaEsik', eski: 3, yeni: 2 }]);
  assert.equal(servis.katalog().ayarlar.ramakKalaEsik, 2, 'ekran yeni değeri görür');
  // En büyük eşikte bile mevzuat önerisi kalır.
  servis.ayarKaydet(UZMAN, { esikler: { ramakKalaEsik: 20 }, gerekce: 'Eğilim uyarısını fiilen kapatma denemesi.' });
  assert.deepEqual(servis.riskDetay(UZMAN, 'R-09').oneriler.map((x) => x.tur), ['mevzuat']);
  servis.ayarSifirla(UZMAN, { gerekce: 'Deneme bitti, varsayılana dönüldü.' });
  assert.equal(servis.katalog().ayarlar.ramakKalaEsik, 3);
});

test('K2: dayanak süresi ayardan gelir (R-09 önlemi 60 gün önce: ayar 30 red, varsayılan 90 kabul)', () => {
  const { servis, saat } = alan();
  const g = { o: 0.5, f: 6, s: 15, gerekce: 'Kilitli kapak takıldı, fotoğraflı.', onlem: { aciklama: 'Sorter çıkışına kilitli koruyucu kapak takıldı', tur: 'muhendislik', sorumlu: 'K-SKARA', uygulama: gun(saat.an - 60 * GUN_MS), fotolar: ['duzenli-alan'] } };
  servis.ayarKaydet(UZMAN, { esikler: { dayanakGun: 30 }, gerekce: 'Kurum prosedürü 30 gün diyor.' });
  assert.match(hata(() => servis.puanGuncelle(UZMAN, 'R-09', g)).message, /30 günden eski/);
  servis.ayarSifirla(UZMAN, { gerekce: 'Varsayılana dönüldü, 90 gün.' });
  assert.equal(servis.puanGuncelle(UZMAN, 'R-09', g).yon, 'dusus');
});

test('K2: demoda ayar ziyaretçinin kendi alanındadır; başka alan ve yeni alan varsayılanla açılır', async (t) => {
  const s = await sunucu({ DEMO_MODE: 'true' });
  t.after(s.kapat);
  const a = s.tarayici(), b = s.tarayici();
  assert.equal((await a('/api/demo', {})).durum, 201);
  assert.equal((await b('/api/demo', {})).durum, 201);
  assert.equal((await a('/api/ayarlar', { esikler: { esasliTerminGun: 30 }, gerekce: 'Ziyaretçi A denemesi yapıyor.' })).durum, 200);
  assert.equal((await a('/api/katalog')).veri.ayarlar.esasliTerminGun, 30);
  assert.equal((await b('/api/katalog')).veri.ayarlar.esasliTerminGun, 90, 'B etkilenmez');
  await a('/api/rol', { rol: 'amir' });
  assert.equal((await a('/api/ayarlar', { esikler: { esasliTerminGun: 40 }, gerekce: 'Amir denemesi yapıyor.' })).durum, 403);
  const yeni = s.tarayici();
  await yeni('/api/demo', {});
  assert.equal((await yeni('/api/ayarlar')).veri.esikler.find((e) => e.kod === 'esasliTerminGun').deger, 90, 'yeni alan varsayılanla');
});

// --- 3. Termin bantları -----------------------------------------------------------------------------
test('K3: Esaslı riske (R-02 = 240) 120 gün terminli DÖF açılır ama uyarı döner; 90 gün uyarısız; sınır ayardan değişir', () => {
  const { servis, saat, store } = alan();
  assert.equal(servis.riskDetay(UZMAN, 'R-02').R, 240);
  const g = { risk: 'R-02', aciklama: 'Rampa takozu ve trafik ışığı konacak', onlemTuru: 'muhendislik', sorumlu: 'K-SKARA' };
  const d = servis.dofAc(UZMAN, { ...g, termin: gun(saat.an + 120 * GUN_MS) });
  assert.equal(d.uyarilar.length, 1, 'engel değil, uyarı');
  assert.match(d.uyarilar[0], /Esaslı/);
  assert.match(d.uyarilar[0], /birkaç ay/);
  assert.match(d.uyarilar[0], /Birgören \(2017, Tablo 4\) "hemen önlem alınmalıdır"/, 'kaynak adıyla');
  assert.doesNotMatch(d.uyarilar[0], /bazı Türkçe kaynaklar/);
  assert.match(d.uyarilar[0], /mevzuat gün vermez/);
  assert.match(store.get("SELECT ayrinti FROM denetim WHERE eylem = 'dof_acildi' AND nesne = ?", d.id).ayrinti, /Esaslı/);
  assert.deepEqual(servis.dofAc(UZMAN, { ...g, termin: gun(saat.an + 90 * GUN_MS) }).uyarilar, []);
  servis.ayarKaydet(UZMAN, { esikler: { esasliTerminGun: 30 }, gerekce: 'Kurum esaslı için 30 gün istiyor.' });
  assert.equal(servis.dofAc(UZMAN, { ...g, termin: gun(saat.an + 60 * GUN_MS) }).uyarilar.length, 1);
  // Önemli bantta (R-06 = 126) uyarı yok.
  assert.deepEqual(servis.dofAc(UZMAN, { ...g, risk: 'R-06', termin: gun(saat.an + 300 * GUN_MS) }).uyarilar, []);
});

test('K3: tolerans gösterilemez sınırı ayardan gelir (R-01 = 540; sınır 14 gün → 10 gün gerekçesiz açılır)', () => {
  const { servis, saat } = alan();
  servis.puanGuncelle(UZMAN, 'R-01', { o: 6, f: 6, s: 15, gerekce: 'Rampa 3 te art arda ramak kala var' });
  const g = { risk: 'R-01', aciklama: 'Rampa önüne yaya bariyeri konacak', onlemTuru: 'muhendislik', sorumlu: 'K-SKARA', termin: gun(saat.an + 10 * GUN_MS) };
  assert.equal(kod(() => servis.dofAc(UZMAN, g)), 'uyari', 'varsayılan 7 gün');
  servis.ayarKaydet(UZMAN, { esikler: { toleransYokTerminGun: 14 }, gerekce: 'Bariyer tedariki 2 hafta sürüyor.' });
  assert.equal(kod(() => servis.dofAc(UZMAN, g)), 'kabul');
});

// --- 4. Puanı kim veriyor: değerlendirme ekibi ------------------------------------------------------------
test('K4: puan kaydına değerlendirme ekibi yazılır, geçmişte ve dışa aktarımda görünür; onay akışı yok', () => {
  const { servis } = alan();
  const ekip = [{ rol: 'isveren', ad: 'Nihat Bozkurt' }, { rol: 'temsilci', ad: 'Ali Yılmaz' }, { rol: '', ad: '' }];
  servis.puanGuncelle(UZMAN, 'R-06', { o: 6, f: 6, s: 7, gerekce: 'Elle taşımada iki ramak kala geldi.', ekip });
  const g = servis.riskDetay(UZMAN, 'R-06').gecmis[0];
  assert.deepEqual(g.ekip.map((u) => [u.rol, u.ad]), [['isveren', 'Nihat Bozkurt'], ['temsilci', 'Ali Yılmaz']], 'boş satır atıldı');
  assert.equal(g.ekip[0].rolAd, 'İşveren / işveren vekili');
  assert.equal(servis.riskDetay(UZMAN, 'R-06').R, 252, 'puan hemen değişti (ekip onayı beklenmez)');
  const csv = servis.disaRiskler(UZMAN);
  const i = csv.basliklar.indexOf('Değerlendirme ekibi (son kayıt)');
  assert.ok(i > 0);
  assert.equal(csv.satirlar.find((r) => r[0] === 'R-06')[i], 'İşveren / işveren vekili: Nihat Bozkurt; Çalışan temsilcisi: Ali Yılmaz');
  // İsteğe bağlı: ekipsiz kayıt da geçer; gözden geçirmeye de yazılır.
  servis.gozdenGecir(UZMAN, 'R-05', { gerekce: 'Temizlik planı yerinde, değişiklik yok.', ekip: [{ rol: 'hekim', ad: 'Dr. Deniz Aydın' }] });
  assert.equal(servis.riskDetay(UZMAN, 'R-05').gecmis[0].ekip[0].ad, 'Dr. Deniz Aydın');
  for (const kotu of [[{ rol: 'patron', ad: 'Biri' }], [{ rol: 'uzman', ad: 'x'.repeat(81) }], [{ rol: 'uzman', ad: '' }], 'Elif', Array.from({ length: 13 }, () => ({ rol: 'calisan', ad: 'Ad Soyad' }))]) {
    assert.equal(hata(() => servis.gozdenGecir(UZMAN, 'R-05', { gerekce: 'Temizlik planı yerinde, değişiklik yok.', ekip: kotu }))?.durum, 400, JSON.stringify(kotu).slice(0, 40));
  }
});

test('K4: belgeler RD\'yi "uzmanın imzası" diye değil, RD Yön. md. 5–6 ve 11(2)\'ye göre ekip işi diye anlatır', () => {
  const r = oku('docs/PROJE_REHBERI.md');
  assert.doesNotMatch(r, /yasal olarak (İSG )?uzmanın (ve işverenin )?imzası/);
  assert.match(r, /md\. 5–6/);
  assert.match(r, /11\(2\)/);
});

// --- 5. NACE → tehlike sınıfı, RD geçerliliği ----------------------------------------------------------
test('K5: NACE 52.10.90 → Tehlikeli → RD 4 yılda bir; panoda geri sayım, dışa aktarımda alan', () => {
  const { servis, saat } = alan();
  const k = servis.kurumKaydet(UZMAN, { nace: '52.10.90', rdTarihi: '2025-12-17' }).kurum;
  assert.equal(k.sinif, 'tehlikeli');
  assert.equal(k.kaynak, 'liste');
  assert.equal(gun(k.gecerlilik.gecerlilik), '2029-12-17');
  assert.equal(k.gecerlilik.kalanGun, 1096, '17.12.2026 → 17.12.2029');
  assert.equal(servis.pano(MUDUR).kurum.gecerlilik.kalanGun, 1096);
  const csv = servis.disaRiskler(UZMAN);
  for (const [b, v] of [['NACE', '52.10.90'], ['Tehlike sınıfı', 'Tehlikeli'], ['RD tarihi', '2025-12-17'], ['RD geçerlilik tarihi', '2029-12-17']]) {
    assert.equal(csv.satirlar[0][csv.basliklar.indexOf(b)], v, b);
  }
  // Çok tehlikeli (52.10.04) → 2 yıl; 29 Şubat → 28 Şubat.
  assert.equal(gun(servis.kurumKaydet(UZMAN, { nace: '52.10.04', rdTarihi: '2024-02-29' }).kurum.gecerlilik.gecerlilik), '2026-02-28');
  assert.equal(servis.pano(MUDUR).kurum.gecerlilik.durum, 'gecti');
  assert.ok(saat.an);
});

test('K5: listede olmayan ya da geçersiz NACE; uzman sınıfı elle değiştirir (gerekçe + denetim)', () => {
  const { servis, store } = alan();
  assert.equal(hata(() => servis.kurumKaydet(UZMAN, { nace: 'depo', rdTarihi: '2025-12-17' }))?.durum, 400);
  assert.equal(hata(() => servis.kurumKaydet(UZMAN, { nace: '52.10', rdTarihi: '2025-12-17' }))?.durum, 400);
  assert.equal(hata(() => servis.kurumKaydet(UZMAN, { nace: '99.99.99', rdTarihi: '2025-12-17' }))?.kod, 'nace_yok');
  assert.equal(hata(() => servis.kurumKaydet(UZMAN, { nace: '47.11.01', sinif: 'az', rdTarihi: '2025-12-17' }))?.kod, 'gerekce');
  const k = servis.kurumKaydet(UZMAN, { nace: '47.11.01', sinif: 'az', gerekce: 'Tebliğ Ek-1 47.11.01 satırı: Az tehlikeli.', rdTarihi: '2025-12-17' }).kurum;
  assert.equal(k.kaynak, 'elle');
  assert.equal(gun(k.gecerlilik.gecerlilik), '2031-12-17', 'az tehlikeli 6 yıl');
  assert.equal(hata(() => servis.kurumKaydet(UZMAN, { nace: '52.10.90', sinif: 'az', rdTarihi: '2025-12-17' }))?.kod, 'gerekce', 'listeden farklı sınıf gerekçe ister');
  assert.equal(servis.kurumKaydet(UZMAN, { nace: '52.10.90', sinif: 'cok', gerekce: 'Tesiste tehlikeli kimyasal da depolanıyor.', rdTarihi: '2025-12-17' }).kurum.kaynak, 'elle');
  assert.equal(kod(() => servis.kurumKaydet(AMIR, { nace: '52.10.90', rdTarihi: '2025-12-17' })), 'yetki');
  assert.equal(hata(() => servis.kurumKaydet(UZMAN, { nace: '52.10.90', rdTarihi: '2027-01-01' }))?.durum, 400, 'gelecek tarih');
  assert.equal(hata(() => servis.kurumKaydet(UZMAN, { nace: '52.10.90', rdTarihi: '2026-02-30' }))?.durum, 400, 'olmayan gün');
  const d = store.all("SELECT ayrinti FROM denetim WHERE eylem = 'kurum_degisti' ORDER BY id").map((x) => JSON.parse(x.ayrinti));
  assert.equal(d.at(-1).eski.sinif, 'az');
  assert.equal(d.at(-1).yeni.sinif, 'cok');
});

test('K5/K6: tehlike sınıfı listesi "ikincil kaynaklara göre" diye işaretli; listede yalnız doğrulanan satırlar', () => {
  const { servis } = alan();
  const a = servis.ayarlar(UZMAN);
  assert.match(a.naceKaynagi, /ikincil kaynaklara göre/);
  assert.match(a.naceKaynagi, /doğrulanacak/);
  assert.deepEqual(a.naceListesi.map((x) => x.nace), ['52.10.02', '52.10.03', '52.10.04', '52.10.05', '52.10.90', '52.24.10', '53.20.10']);
  assert.match(oku('web/app.js'), /naceKaynagi/, 'ekranda gösterilir');
  assert.equal(a.kurum.nace, '52.10.90', 'demo kurumu');
});

test('K3: esaslı bandın "hemen önlem" ifadesi adlı kaynağa dayanır (ekran, kural, KIYAS)', () => {
  for (const p of ['web/app.js', 'src/cekirdek/kurallar.js', 'src/cekirdek/katalog.js', 'docs/KIYAS.md']) {
    assert.doesNotMatch(oku(p), /bazı Türkçe kaynaklar/, p);
    assert.match(oku(p), /Birgören/, p);
  }
  assert.match(oku('docs/KIYAS.md'), /Uluslararası Mühendislik Araştırma ve Geliştirme Dergisi 9\(1\), Tablo 4/);
});

test('K4: yeni risk ekleme formu da değerlendirme ekibini gönderir; ilk puan kaydında görünür', () => {
  const kaynak = oku('web/app.js');
  const form = kaynak.slice(kaynak.indexOf('function yeniRiskFormu'), kaynak.indexOf('const geriCevirmeNotu'));
  assert.match(form, /ekipSecici\(\)/, 'formda ekip bileşeni');
  assert.match(form, /ekip: ekip\.deger\(\)/, 'gönderilen gövdede ekip');
  assert.match(form, /ekip\.dugum/, 'ekranda görünür');
  const { servis } = alan();
  const b = servis.bildirimEkle(CALISAN, { ...ramakKala, bolge: 'SV', kategori: 'makine', aciklama: 'Sorter çıkışında bant sıkıştırdı.' });
  const r = servis.bildirimIsle(UZMAN, b.id, { islem: 'yeni_risk', not: 'Yeni tehlike olarak eklendi.', yeniRisk: { tehlike: 'Sorter çıkış bandı', risk: 'El banda kapılır', onlem: 'yok', o: 3, f: 6, s: 7,
    ekip: [{ rol: 'uzman', ad: 'Elif Şahin' }, { rol: 'temsilci', ad: 'Ali Yılmaz' }] } });
  const g = servis.riskDetay(UZMAN, r.risk).gecmis[0];
  assert.equal(g.tur, 'ilk');
  assert.deepEqual(g.ekip.map((u) => u.ad), ['Elif Şahin', 'Ali Yılmaz']);
  assert.equal(hata(() => servis.bildirimIsle(UZMAN, servis.bildirimEkle(CALISAN, { ...ramakKala }).id, { islem: 'yeni_risk', not: 'Yeni tehlike olarak eklendi.', yeniRisk: { tehlike: 'Koridor yağı', risk: 'Kayma düşme', onlem: 'yok', o: 3, f: 6, s: 3, ekip: [{ rol: 'patron', ad: 'Biri' }] } }))?.durum, 400);
});
