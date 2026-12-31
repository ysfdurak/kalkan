// Yazılı kuralların sınırları (31 Aralık 2026). Koda her seferinde tek bir yanlış yazılıp (tests/bozma.json) takım koşturuldu;
// kuralın tam sınırını deneyen test olmayınca takım yeşil kalıyordu. Buradaki her test, adındaki kural bozulunca kırmızı olur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AYARLAR } from '../src/cekirdek/katalog.js';
import {
  GUN, ayEkle, dofDayanagi, dofGecisi, esasliTerminUyarisi, gunBasi, hiyerarsiUyarilari, kalicilikIlkGun, kazaBildirimDurumu, kontrolDurumu,
  oneriler, onlemDogrula, puanDegisikligi, rdGecerlilik, terminUyarisi,
} from '../src/cekirdek/kurallar.js';
import { AMIR, CALISAN, UZMAN, alan, ramakKala } from './yardimci.mjs';

const SIMDI = Date.parse('2026-12-17T10:00:00+03:00');
const once = (g) => SIMDI - g * GUN;
const sonra = (g) => SIMDI + g * GUN;
const kod = (fn) => { try { fn(); } catch (e) { return e.kod; } return 'kabul'; };

test('varsayılan süreler belgede yazanlarla aynı', () => {
  // Sayılar bilerek elle yazılı: AYARLAR'dan okunursa varsayılanın değişmesi hiçbir testi kırmızı yapmaz.
  assert.deepEqual(
    { ramak: [AYARLAR.ramakKalaEsik, AYARLAR.ramakKalaGun], geri: AYARLAR.dofGeriGun, yeniden: AYARLAR.yenidenKontrolGun, erken: AYARLAR.kalicilikErkenGun,
      dayanak: AYARLAR.dayanakGun, kontrol: AYARLAR.kontrolUyariGun, toleransYok: AYARLAR.toleransYokTerminGun, esasli: AYARLAR.esasliTerminGun },
    { ramak: [3, 90], geri: 30, yeniden: 30, erken: 7, dayanak: 90, kontrol: 30, toleransYok: 7, esasli: 90 },
  );
  assert.equal(kalicilikIlkGun(SIMDI), gunBasi(once(7)));
});

test('termin uyarısı: tam sınır günü uyarmaz, ertesi gün uyarır', () => {
  assert.equal(terminUyarisi({ R: 540, termin: gunBasi(sonra(7)), simdi: SIMDI }), null);
  assert.match(terminUyarisi({ R: 540, termin: gunBasi(sonra(8)), simdi: SIMDI }), /8 gün sonraki/);
  assert.equal(esasliTerminUyarisi({ R: 270, termin: gunBasi(sonra(90)), simdi: SIMDI }), null);
  assert.match(esasliTerminUyarisi({ R: 270, termin: gunBasi(sonra(91)), simdi: SIMDI }), /91 gün sonra/);
});

test('puan düşüşünün dayanağı: aynı kapanış bir kez, en çok 90 gün, kalıcılık fotoğrafı süreyi yeniler', () => {
  const dof = (ek) => ({ id: 'D-001', durum: 'kapandi', kapanis: once(90), kalicilik_tarih: null, sonDayanak: null, ...ek });
  assert.equal(kod(() => dofDayanagi(dof(), SIMDI)), 'kabul');
  assert.throws(() => dofDayanagi(dof({ kapanis: once(91) }), SIMDI), /90 günden önce/);
  assert.equal(kod(() => dofDayanagi(dof({ kapanis: once(200), kalicilik_tarih: once(10) }), SIMDI)), 'kabul');
  // Kapanışla aynı anda düşürülmüş puan da "kullanıldı" sayılır
  assert.equal(kod(() => dofDayanagi(dof({ sonDayanak: once(90) }), SIMDI)), 'dayanak_kullanildi');
  assert.equal(kod(() => dofDayanagi(dof({ kapanis: once(5), sonDayanak: once(90) }), SIMDI)), 'kabul', 'yeniden açılıp kapanan DÖF yeni dayanaktır');
});

test('önlem kaydı bugün ve 90 gün önce kabul; yarın ve 91 gün önce ret', () => {
  const onlem = (uygulama) => ({ aciklama: 'Yaya bariyeri takıldı', sorumlu: 'K-SKARA', uygulama, fotoSayisi: 1 });
  assert.deepEqual([0, -90, 1, -91].map((g) => kod(() => onlemDogrula(onlem(sonra(g)), SIMDI))), ['kabul', 'kabul', 'kanitsiz_dusus', 'kanitsiz_dusus']);
});

test('kontrolün süresi geçmişken ya da kontrol uygunsuzken puan düşmez', () => {
  const dene = (durum) => () => puanDegisikligi({ eski: [3, 6, 15], yeni: [1, 6, 15], gerekce: 'DÖF doğrulandı, ayna takıldı', dof: { durum: 'kapandi' }, simdi: SIMDI,
    kontroller: [{ ad: 'Forklift 7', durum: { durum } }] });
  assert.throws(dene('gecti'), /süresi geçti/);
  assert.throws(dene('uygunsuz'), /uygunsuz/);
  assert.doesNotThrow(dene('yaklasiyor'));
});

test('kontrol hiyerarşisi: R = 200 ve idari önlem uyarır, mühendislik uyarmaz; idari önlem şiddeti düşürmez', () => {
  const u = (tur, yeni = [1, 1, 40]) => hiyerarsiUyarilari({ eski: [1, 5, 40], yeni, tur }).length;   // 1 × 5 × 40 = 200
  assert.deepEqual([u('idari'), u('kkd'), u('muhendislik')], [1, 1, 0]);
  assert.match(hiyerarsiUyarilari({ eski: [1, 3, 40], yeni: [1, 3, 15], tur: 'idari' }).join(), /şiddetini değiştirmez/);
});

test('DÖF: amir ne kapatır, ne doğrulamadan geri çevirir, ne de iptali geri alır; fotoğrafsız doğrulamaya gidilmez', () => {
  const dene = (durum, hedef, rol, ek = { not: 'neden yazıldı' }) => kod(() => dofGecisi({ durum }, hedef, rol, ek));
  for (const [a, b] of [['dogrulama', 'kapandi'], ['dogrulama', 'yapiliyor'], ['iptal', 'yapiliyor']]) {
    assert.equal(dene(a, b, 'amir'), 'yetki', `${a} → ${b}`);
    assert.equal(dene(a, b, 'uzman'), 'kabul', `${a} → ${b}`);
  }
  assert.equal(dene('yapiliyor', 'dogrulama', 'amir', { sonraFotoSayisi: 0 }), 'foto_yok');
});

test('periyodik kontrol: son gün geçmiş değil, 30 gün kala yaklaşıyor, uygunsuz önce gelir, gelecek tarihli sayılmaz', () => {
  const tur = { periyotAy: 12 };
  const son = Date.parse('2025-12-17T09:00:00+03:00');   // yıldönümü: 17.12.2026
  const durum = (kayitlar, gun) => kontrolDurumu(kayitlar, tur, Date.parse(`${gun}T10:00:00+03:00`)).durum;
  const uygun = [{ tarih: son, sonuc: 'uygun' }];
  assert.deepEqual(['2026-11-16', '2026-11-17', '2026-12-17', '2026-12-18'].map((g) => durum(uygun, g)), ['zamaninda', 'yaklasiyor', 'yaklasiyor', 'gecti']);
  assert.equal(durum([{ tarih: son, sonuc: 'uygunsuz' }], '2027-02-01'), 'uygunsuz');
  assert.equal(durum([...uygun, { tarih: Date.parse('2026-06-01T09:00:00+03:00'), sonuc: 'uygunsuz' }], '2026-03-01'), 'zamaninda');
  // Aynı güne iki kayıt: sonra girilen (sira büyük) geçerli, saati daha erken olsa da
  const ayniGun = [{ tarih: son + 3_600_000, sonuc: 'uygunsuz', sira: 1 }, { tarih: son, sonuc: 'uygun', sira: 2 }];
  assert.equal(durum(ayniGun, '2026-03-01'), 'zamaninda');
});

test('31 Ocak + 1 ay şubatın son günüdür', () => {
  assert.equal(new Date(ayEkle(Date.parse('2027-01-31T12:00:00+03:00'), 1)).toISOString().slice(0, 10), '2027-02-28');
});

test('uzmanın baktığı an gelen kanıt yeniden önerilmez', () => {
  const dof = { id: 'D-002', durum: 'yapiliyor', yenidenAcilma: 1, yenidenAcilmaTarihi: once(3) };
  const say = (sonGozden) => oneriler({ o: 3, f: 6, s: 15 }, { bildirimler: [], kontroller: [], doflar: [dof], sonGozden }, SIMDI).length;
  assert.deepEqual([say(once(4)), say(once(3))], [1, 0]);
});

test('risk değerlendirmesinin geçerliliği: son gün geçerli, 180 gün kala yaklaşıyor', () => {
  const durum = (gun) => rdGecerlilik({ rdTarihi: '2024-12-17', sinif: 'cok' }, Date.parse(`${gun}T10:00:00+03:00`));
  const son = durum('2026-12-17');
  assert.deepEqual([son.kalanGun, son.durum, durum('2026-12-18').durum], [0, 'yaklasiyor', 'gecti']);
  const [k180, k181] = [180, 181].map((g) => rdGecerlilik({ rdTarihi: '2024-12-17', sinif: 'cok' }, son.gecerlilik - g * GUN));
  assert.deepEqual([k180.kalanGun, k180.durum, k181.durum], [180, 'yaklasiyor', 'gecerli']);
});

test('iş kazası: son gün yapılan bildirim süresinde, tatil iş günü sayılmaz', () => {
  const g = { kazaTarihi: '2026-12-30' };
  const durum = (bildirimTarihi) => kazaBildirimDurumu({ ...g, bildirimTarihi }, { tatiller: ['2027-01-01'] });
  assert.deepEqual([durum('2027-01-05').durum, durum('2027-01-06').durum], ['bildirildi', 'gec_bildirildi']);
});

test('amir başkasına atanmış DÖF\'ü göremez', () => {
  const { servis } = alan();
  const hepsi = servis.doflar(UZMAN, {});
  const liste = Array.isArray(hepsi) ? hepsi : hepsi.liste ?? hepsi.doflar ?? hepsi.satirlar;
  const baska = liste.find((d) => (d.sorumluKod ?? d.sorumlu) !== AMIR.kisi);
  assert.ok(baska, 'örnek veride başka sorumlunun DÖF\'ü yok: test bir şey sınamıyor');
  assert.equal(kod(() => servis.dofDetay(AMIR, baska.id)), 'yetki');
});

test('isimsiz ramak kalanın saati uzman dışına yuvarlanır', () => {
  const { servis } = alan('2026-12-17T10:07:23+03:00');
  const b = servis.bildirimEkle({ rol: 'calisan' }, { ...ramakKala });
  const saat = (oturum) => { const l = servis.bildirimler(oturum, {}); return (Array.isArray(l) ? l : l.liste ?? l.bildirimler ?? l.satirlar).find((x) => x.id === b.id)?.tarih; };
  assert.equal(saat(UZMAN), Date.parse('2026-12-17T10:07:23+03:00'));
  assert.equal(saat({ rol: 'mudur', kisi: 'K-NBOZKURT' }), Date.parse('2026-12-17T10:00:00+03:00'));
});
