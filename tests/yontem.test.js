// Yöntem uygunluğu denetimi (H grubu, 17 Aralık 2026): kaynağa ve mevzuata dayanan bulguların testleri.
// Her test denetim raporundaki somut örneği sayılarıyla kullanır (lens-eval/yontem/kalkan.md → B1, B3, B4, B5, B7, B9).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AYARLAR, KAZA_BILDIRIM, SINIFLAR } from '../src/cekirdek/katalog.js';
import { ayEkle, kontrolDurumu, terminUyarisi } from '../src/cekirdek/kurallar.js';
import { alan, UZMAN, CALISAN, gun, SAAT, kod, ramakKala } from './yardimci.mjs';

const oku = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const trAn = (t, saat = '12:00') => Date.parse(`${t}T${saat}:00+03:00`);

test('B4: tek ramak kala R-11\'e bağlanınca RD Yön. md. 12(2)(ç) gözden geçirme önerisi doğar', () => {
  const { servis, saat } = alan();
  assert.deepEqual(servis.riskDetay(UZMAN, 'R-11').oneriler, [], 'başlangıçta R-11 sakin');
  const b = servis.bildirimEkle(CALISAN, { ...ramakKala, bolge: 'TP', kategori: 'kayma', aciklama: 'Streç atığına bastım, kayıyordum.' });
  saat.an += SAAT;
  servis.bildirimIsle(UZMAN, b.id, { islem: 'bagla', risk: 'R-11', not: 'İncelendi, bağlandı.' });
  const o = servis.riskDetay(UZMAN, 'R-11').oneriler;
  assert.equal(o.length, 1, 'bir ramak kala yeter (eşik 1 olay)');
  assert.equal(o[0].tur, 'mevzuat');
  assert.match(o[0].mesaj, /md\. 12\(2\)\(ç\)/);
  assert.deepEqual(o[0].kanitlar, [b.id]);
  assert.ok(servis.pano({ rol: 'mudur', kisi: 'K-NBOZKURT' }).oneriKuyrugu.some((r) => r.id === 'R-11'), 'pano kuyruğunda görünür');
  // Uzman gözden geçirince susar; sonraki ramak kala yeniden doğurur.
  saat.an += SAAT;
  servis.gozdenGecir(UZMAN, 'R-11', { gerekce: 'Ramak kala incelendi, ışık bariyeri çalışıyor.' });
  assert.deepEqual(servis.riskDetay(UZMAN, 'R-11').oneriler, []);
  saat.an += SAAT;
  const b2 = servis.bildirimEkle(CALISAN, { ...ramakKala, bolge: 'ST', kategori: 'makine', aciklama: 'Dönen tablaya çok yaklaştım.' });
  saat.an += SAAT;
  servis.bildirimIsle(UZMAN, b2.id, { islem: 'bagla', risk: 'R-11', not: 'İncelendi, bağlandı.' });
  const sonra = servis.riskDetay(UZMAN, 'R-11').oneriler;
  assert.equal(sonra[0].tur, 'mevzuat');
  assert.deepEqual(sonra[0].kanitlar, [b2.id], 'yalnız gözden geçirmeden sonraki olay');
});

test('B4: 90 günden eski ama yeni bağlanan ramak kala da öneri doğurur; 3/90 eğilim uyarısı ayrı kalır', () => {
  const { servis, saat, store } = alan();
  const b = servis.bildirimEkle(CALISAN, { ...ramakKala, bolge: 'ST', kategori: 'makine', aciklama: 'Dönen tablaya çok yaklaştım.' });
  store.run('UPDATE bildirim SET tarih = ? WHERE id = ?', saat.an - 100 * 24 * SAAT, b.id);   // 100 gün önceki olay, geç bağlandı (90 gün penceresinin dışında)
  servis.bildirimIsle(UZMAN, b.id, { islem: 'bagla', risk: 'R-11', not: 'İncelendi, bağlandı.' });
  assert.deepEqual(servis.riskDetay(UZMAN, 'R-11').oneriler.map((x) => x.tur), ['mevzuat']);
  assert.equal(AYARLAR.ramakKalaEsik, 3, 'eğilim eşiği değişmedi');
});

test('B3: "Tolerans gösterilemez" riske 365 gün terminli DÖF uyarı verir, gerekçeyle açılır', () => {
  const { servis, saat, store } = alan();
  servis.puanGuncelle(UZMAN, 'R-01', { o: 6, f: 6, s: 15, gerekce: 'Rampa 3 te art arda ramak kala var' });   // 540
  const g = { risk: 'R-01', aciklama: 'Rampa önüne yaya bariyeri konacak', onlemTuru: 'muhendislik', sorumlu: 'K-SKARA', termin: gun(saat.an + 365 * 24 * SAAT) };
  let hata;
  try { servis.dofAc(UZMAN, g); } catch (e) { hata = e; }
  assert.equal(hata?.kod, 'uyari', 'gerekçesiz uzun termin kabul edilmez');
  assert.equal(hata.durum, 409);
  assert.match(hata.message, /consider discontinuing/);
  assert.match(hata.message, /Kinney ve Wiruth \(1976\)/);
  assert.doesNotMatch(hata.message, /iş durdurulur/i, 'kaynaktan güçlü mutlak ifade yok');
  assert.equal(kod(() => servis.dofAc(UZMAN, { ...g, terminGerekce: 'kısa' })), 'uyari', 'gerekçe en az 10 karakter');
  const d = servis.dofAc(UZMAN, { ...g, terminGerekce: 'Rampa 3 kapatıldı; bariyer tedariki 12 ay sürüyor.' });
  assert.equal(d.uyarilar.length, 1);
  assert.match(store.get("SELECT not_metni FROM dof_olay WHERE dof = ? AND yeni = 'acik'", d.id).not_metni, /Uzun termin gerekçesi: Rampa 3 kapatıldı/);
  assert.match(store.get("SELECT ayrinti FROM denetim WHERE eylem = 'dof_acildi' AND nesne = ?", d.id).ayrinti, /terminGerekce/);
  // Kısa termin ve daha düşük bantlar uyarısız.
  assert.equal(kod(() => servis.dofAc(UZMAN, { ...g, termin: gun(saat.an + AYARLAR.toleransYokTerminGun * 24 * SAAT) })), 'kabul');
  assert.equal(kod(() => servis.dofAc(UZMAN, { ...g, risk: 'R-02' })), 'kabul', 'R-02 = 240 Esaslı: uyarı yok');
});

test('B3: bandın eylem metni kaynağa uygun ("durdurulması düşünülmeli"), mutlak değil', () => {
  const t = SINIFLAR.find((s) => s.kod === 'tolerans_yok');
  assert.doesNotMatch(t.eylem, /İş durdurulur/);
  assert.match(t.eylem, /düşünülmeli/);
  assert.equal(terminUyarisi({ R: 400, termin: Date.UTC(2027, 11, 1), simdi: Date.UTC(2026, 11, 1) }), null, 'R = 400 esaslıdır');
});

test('B9: iş kazası bildirimi dayanağı 6331 md. 14/2-a (b meslek hastalığı)', () => {
  assert.match(KAZA_BILDIRIM.dayanak, /14\/2-a/);
  for (const p of ['src/cekirdek/katalog.js', 'docs/PROJE_REHBERI.md']) assert.doesNotMatch(oku(p), /14\/2-b/, p);
});

test('B5: belgedeki eşik iddiası gerçek yolla aynı: 0.4.0\'dan beri Ayarlar ekranı var, "kodda sabit" yazmıyor', () => {
  for (const p of ['src/cekirdek/katalog.js', 'docs/PROJE_REHBERI.md', 'README.md', 'web/app.js', 'DURUM.md']) {
    assert.doesNotMatch(oku(p), /"varsayılan" etiketiyle|kodda sabit|ayar ekranı (yok|kullanıcı kararı bekliyor)/i, p);
  }
  assert.equal(typeof alan().servis.ayarKaydet, 'function', 'değiştirme yolu var (ayrıntı: tests/kararlar.test.js K2)');
});

test('B7: 12 aylık periyot takvim yılıdır; artık yıl ve yıldönümü günü', () => {
  const tur = { periyotAy: 12 };
  const k = [{ tarih: trAn('2023-03-01'), sonuc: 'uygun' }];
  const yildonumu = kontrolDurumu(k, tur, trAn('2024-03-01', '09:00'));
  assert.equal(yildonumu.kalanGun, 0, '01.03.2024 son gün (eski hesap 29.02.2024 diyordu)');
  assert.notEqual(yildonumu.durum, 'gecti');
  assert.equal(kontrolDurumu(k, tur, trAn('2024-03-02', '00:30')).durum, 'gecti', 'ertesi gün geçer');
  assert.equal(gun(kontrolDurumu([{ tarih: trAn('2025-03-01'), sonuc: 'uygun' }], tur, trAn('2025-06-01')).sonraki), '2026-03-01');
  assert.equal(gun(ayEkle(trAn('2024-02-29'), 12)), '2025-02-28', '29 Şubat → 28 Şubat');
  assert.equal(gun(ayEkle(trAn('2024-02-29'), 48)), '2028-02-29');
  assert.equal(gun(ayEkle(trAn('2026-01-31', '23:30'), 1)), '2026-02-28', 'gece yarısına yakın saat Türkiye gününde kalır');
});

test('B1/B2: belge ve test şiddet tablosunu "Kinney ve Wiruth 1976\'dan" diye anmaz', () => {
  for (const p of ['docs/KIYAS.md', 'tests/kiyas.test.js', 'docs/PROJE_REHBERI.md']) {
    assert.doesNotMatch(oku(p), /Wiruth 1976'dan/, p);
  }
  assert.match(oku('docs/KIYAS.md'), /fatality/, 'K&W\'nin şiddet tanımıyla fark yazılı');
});
