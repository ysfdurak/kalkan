// Saf kurallar: puan, sınıf, puan değişikliği denetimi, DÖF durum makinesi, kontrol durumu, öneriler.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GUN, KuralHatasi, basamakYukari, dofGecisi, kontrolDurumu, oneriler, puan, puanDegisikligi, sinif, takipKoduGecerli } from '../src/cekirdek/kurallar.js';
import { OLASILIK } from '../src/cekirdek/katalog.js';

test('Fine-Kinney puanı ve sınıf sınırları', () => {
  assert.equal(puan(3, 6, 15), 270);
  assert.equal(puan(0.5, 6, 40), 120);
  assert.equal(puan(0.2, 0.5, 1), 0.1);
  assert.equal(sinif(400.5).kod, 'tolerans_yok');
  assert.equal(sinif(400).kod, 'esasli');            // kaynaklarda "R > 400" (docs/KIYAS.md)
  assert.equal(sinif(399.9).kod, 'esasli');
  assert.equal(sinif(200).kod, 'esasli');
  assert.equal(sinif(70).kod, 'onemli');
  assert.equal(sinif(20).kod, 'olasi');
  assert.equal(sinif(19.9).kod, 'onemsiz');
});

test('basamak yukarı en üstte durur', () => {
  assert.equal(basamakYukari(OLASILIK, 3), 6);
  assert.equal(basamakYukari(OLASILIK, 10), 10);
});

test('puan düşüşü kanıt ister; artış istemez', () => {
  const eski = [3, 6, 15];
  assert.throws(() => puanDegisikligi({ eski, yeni: [1, 6, 15], gerekce: 'yeterince uzun gerekçe' }), (e) => e instanceof KuralHatasi && e.kod === 'kanitsiz_dusus');
  assert.throws(() => puanDegisikligi({ eski, yeni: [1, 6, 15], gerekce: 'yeterince uzun gerekçe', dof: { durum: 'dogrulama' } }), /doğrulanmış/);
  assert.equal(puanDegisikligi({ eski, yeni: [1, 6, 15], gerekce: 'DÖF doğrulandı, ayna takıldı', dof: { durum: 'kapandi' } }).yon, 'dusus');
  // GH-016: yalnız metin önlem artık yetmez; sorumlu, tarih ve fotoğraf ister.
  const simdi = Date.parse('2026-12-01T10:00:00+03:00');
  const onlem = (ek = {}) => ({ aciklama: 'Rampa 3 yaya bariyeri takıldı', sorumlu: 'amir-1', uygulama: simdi - 2 * 86_400_000, fotoSayisi: 1, ...ek });
  assert.throws(() => puanDegisikligi({ eski, yeni: [1, 6, 15], gerekce: 'Yeni önlem eklendi, bariyer', yeniOnlem: 'Yaya bariyeri' }), (e) => e.kod === 'kanitsiz_dusus');
  assert.equal(puanDegisikligi({ eski, yeni: [1, 6, 15], gerekce: 'Yeni önlem eklendi, bariyer', onlem: onlem(), simdi }).yeniR, 90);
  assert.throws(() => puanDegisikligi({ eski, yeni: [1, 6, 15], gerekce: 'Yeni önlem eklendi, bariyer', onlem: onlem({ fotoSayisi: 0 }), simdi }), /fotoğraf/);
  assert.throws(() => puanDegisikligi({ eski, yeni: [1, 6, 15], gerekce: 'Yeni önlem eklendi, bariyer', onlem: onlem({ sorumlu: '' }), simdi }), /sorumlu/);
  assert.throws(() => puanDegisikligi({ eski, yeni: [1, 6, 15], gerekce: 'Yeni önlem eklendi, bariyer', onlem: onlem({ uygulama: simdi + 5 * 86_400_000 }), simdi }), /gelecekte/);
  assert.throws(() => puanDegisikligi({ eski, yeni: [1, 6, 15], gerekce: 'Yeni önlem eklendi, bariyer', onlem: onlem({ uygulama: simdi - 120 * 86_400_000 }), simdi }), /90 günden eski/);
  assert.throws(() => puanDegisikligi({ eski, yeni: [1, 6, 15], gerekce: 'Yeni önlem eklendi, bariyer', onlem: onlem({ aciklama: 'bariyer' }), simdi }), /10 karakter/);
  assert.equal(puanDegisikligi({ eski, yeni: [6, 6, 15], gerekce: 'Ramak kalalar sıklaştı' }).yon, 'artis');
  assert.throws(() => puanDegisikligi({ eski, yeni: [4, 6, 15], gerekce: 'ölçek dışı değer denemesi' }), /ölçeğindeki/);
  assert.throws(() => puanDegisikligi({ eski, yeni: [6, 6, 15], gerekce: 'kısa' }), /10 karakter/);
  assert.throws(() => puanDegisikligi({ eski, yeni: [3, 6, 15], gerekce: 'aynı değerler gönderildi' }), /değişmiyor/);
});

test('DÖF durum makinesi: amir kapatamaz, foto olmadan doğrulamaya gidemez', () => {
  assert.equal(dofGecisi({ durum: 'acik' }, 'yapiliyor', 'amir'), 'yapiliyor');
  assert.throws(() => dofGecisi({ durum: 'yapiliyor' }, 'dogrulama', 'amir', { sonraFotoSayisi: 0 }), (e) => e.kod === 'foto_yok');
  assert.equal(dofGecisi({ durum: 'yapiliyor' }, 'dogrulama', 'amir', { sonraFotoSayisi: 1 }), 'dogrulama');
  assert.throws(() => dofGecisi({ durum: 'dogrulama' }, 'kapandi', 'amir'), (e) => e.durum === 403);
  assert.equal(dofGecisi({ durum: 'dogrulama' }, 'kapandi', 'uzman'), 'kapandi');
  assert.throws(() => dofGecisi({ durum: 'dogrulama' }, 'yapiliyor', 'uzman', { not: '' }), /nedenini/);
  assert.throws(() => dofGecisi({ durum: 'acik' }, 'kapandi', 'uzman'), (e) => e.kod === 'gecersiz_gecis');
  assert.equal(dofGecisi({ durum: 'kapandi' }, 'yapiliyor', 'sistem'), 'yapiliyor');
  assert.throws(() => dofGecisi({ durum: 'kapandi' }, 'yapiliyor', 'mudur'), (e) => e.durum === 403);
});

test('kontrol durumu: zamanında, yaklaşıyor, geçti, uygunsuz', () => {
  const tur = { periyotAy: 12 };
  const simdi = Date.UTC(2026, 10, 27);
  assert.equal(kontrolDurumu([], tur, simdi).durum, 'yok');
  assert.equal(kontrolDurumu([{ tarih: simdi - 100 * GUN, sonuc: 'uygun' }], tur, simdi).durum, 'zamaninda');
  assert.equal(kontrolDurumu([{ tarih: simdi - 350 * GUN, sonuc: 'uygun' }], tur, simdi).durum, 'yaklasiyor');
  const gecti = kontrolDurumu([{ tarih: simdi - 400 * GUN, sonuc: 'uygun' }], tur, simdi);
  assert.equal(gecti.durum, 'gecti');
  assert.ok(gecti.kalanGun < 0);
  assert.equal(kontrolDurumu([{ tarih: simdi - 10 * GUN, sonuc: 'uygunsuz' }, { tarih: simdi - 300 * GUN, sonuc: 'uygun' }], tur, simdi).durum, 'uygunsuz');
  assert.equal(kontrolDurumu([{ tarih: simdi - 10 * GUN, sonuc: 'uygun' }, { tarih: simdi - 30 * GUN, sonuc: 'uygunsuz' }], tur, simdi).durum, 'zamaninda');
  assert.equal(kontrolDurumu([{ tarih: simdi + GUN, sonuc: 'uygunsuz' }], tur, simdi).durum, 'yok', 'gelecekteki kayıt sayılmaz');
});

test('öneriler: eşik, gözden geçirme sonrası susma, kontrol ve geri gelen DÖF', () => {
  const simdi = Date.UTC(2026, 10, 27);
  const risk = { o: 3, f: 6, s: 15 };
  const ramak = (gun) => ({ id: `B-${gun}`, tur: 'ramak_kala', tarih: simdi - gun * GUN });
  const temel = { kontroller: [], doflar: [] };
  // 3/90 eğilim uyarısı (tür "olasilik", Kalkan'ın kuralı). Mevzuat önerisi (tür "mevzuat") ayrı testte.
  const egilim = (...a) => oneriler(...a).filter((x) => x.tur === 'olasilik');
  assert.equal(egilim(risk, { ...temel, bildirimler: [ramak(10), ramak(40)] }, simdi).length, 0, 'iki bildirim eşik altında');
  const o = egilim(risk, { ...temel, bildirimler: [ramak(10), ramak(40), ramak(80)] }, simdi);
  assert.equal(o.length, 1);
  assert.match(o[0].mesaj, /3 → 6/);
  assert.match(o[0].mesaj, /mevzuat değil/, 'eşiğin Kalkan\'ın kuralı olduğu yazar');
  assert.equal(egilim(risk, { ...temel, bildirimler: [ramak(10), ramak(40), ramak(95)] }, simdi).length, 0, '90 gün dışındaki sayılmaz');
  assert.equal(oneriler(risk, { ...temel, bildirimler: [ramak(10), ramak(40), ramak(80)], sonGozden: simdi - 5 * GUN }, simdi).length, 0, 'uzman baktıktan sonra aynı kanıt susar');
  assert.deepEqual(oneriler(risk, { ...temel, bildirimler: [ramak(1), ramak(40), ramak(80)], sonGozden: simdi - 5 * GUN }, simdi).map((x) => x.tur), ['mevzuat', 'olasilik'], 'yeni kanıt yeniden öneri üretir');
  const kontrol = { varlik: 'RAF-C', ad: 'Raf bloğu C', durum: { durum: 'gecti', kalanGun: -12, sonraki: simdi - 12 * GUN, son: { tarih: simdi - 377 * GUN } } };
  assert.equal(oneriler(risk, { bildirimler: [], doflar: [], kontroller: [kontrol] }, simdi)[0].tur, 'kontrol');
  const dof = { id: 'D-002', durum: 'yapiliyor', yenidenAcilma: 1, yenidenAcilmaTarihi: simdi - 3 * GUN };
  assert.equal(oneriler(risk, { bildirimler: [], kontroller: [], doflar: [dof] }, simdi)[0].tur, 'dof_geri');
});

test('takip kodu alfabesi karışan harfleri dışlar', () => {
  assert.ok(takipKoduGecerli('K7M2Q9PX'));
  assert.ok(!takipKoduGecerli('K7M2Q9P0'), '0 yok');
  assert.ok(!takipKoduGecerli('K7M2Q9PI'), 'I yok');
  assert.ok(!takipKoduGecerli('K7M2Q9P'), '8 karakter');
});

test('iş kazası bildirimi: 3 iş günü, hafta sonu ve tatil düşülür', async () => {
  const { kazaBildirimSonGunu, kazaBildirimDurumu } = await import('../src/cekirdek/kurallar.js');
  assert.equal(kazaBildirimSonGunu('2026-12-01'), '2026-12-04'); // salı → cuma
  assert.equal(kazaBildirimSonGunu('2026-12-03'), '2026-12-08'); // perşembe → cuma, pzt, salı
  assert.equal(kazaBildirimSonGunu('2026-12-05'), '2026-12-09'); // cumartesi kazası → pzt, salı, çarşamba
  assert.equal(kazaBildirimSonGunu('2026-12-30', { tatiller: ['2027-01-01'] }), '2027-01-05'); // 31 Ara, (1 Oca tatil), 4 Oca, 5 Oca
  assert.equal(kazaBildirimSonGunu('2026-12-03', { cumartesiIsGunu: true }), '2026-12-07');
  assert.throws(() => kazaBildirimSonGunu('2026-02-30'), /biçiminde/);

  assert.deepEqual(kazaBildirimDurumu({ kazaTarihi: '2026-12-03', bugun: '2026-12-04' }), { sonGun: '2026-12-08', kalanIsGunu: 2, durum: 'suresinde' });
  assert.equal(kazaBildirimDurumu({ kazaTarihi: '2026-12-03', bugun: '2026-12-08' }).durum, 'son_gun');
  assert.equal(kazaBildirimDurumu({ kazaTarihi: '2026-12-03', bugun: '2026-12-09' }).durum, 'gecikti');
  assert.equal(kazaBildirimDurumu({ kazaTarihi: '2026-12-03', bildirimTarihi: '2026-12-08' }).durum, 'bildirildi');
  assert.equal(kazaBildirimDurumu({ kazaTarihi: '2026-12-03', bildirimTarihi: '2026-12-09' }).durum, 'gec_bildirildi');
});
