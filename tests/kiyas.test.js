// Kıyas (docs/KIYAS.md): Kalkan'ın Fine-Kinney tablosu yayımlanmış tabloyla, puan düşüşü kontrol hiyerarşisiyle sınanır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FREKANS, OLASILIK, ONLEM_TURLERI, SIDDET } from '../src/cekirdek/katalog.js';
import { hiyerarsiUyarilari, onlemTuru, puan, sinif } from '../src/cekirdek/kurallar.js';

// Bağımsız referans: Uluslararası Ar-Ge Dergisi 9/1 (2017), Fine-Kinney Tablo 1-4 ve Ankara Üni. ders notu (Türkiye
// uyarlaması). Sınıf sınırları Kinney ve Wiruth (1976) ile aynıdır; basamak etiketleri değildir (docs/KIYAS.md §1b).
// Bu test yalnız sayıları sınar, etiketleri sınamaz. Ölçekler ve sınıflar burada ayrıca yazılır; Kalkan'ın koduyla aynı kaynaktan alınmaz.
const REF_O = [0.2, 0.5, 1, 3, 6, 10];
const REF_F = [0.5, 1, 2, 3, 6, 10];
const REF_S = [1, 3, 7, 15, 40, 100];
const refSinif = (R) => (R > 400 ? 'tolerans_yok' : R >= 200 ? 'esasli' : R >= 70 ? 'onemli' : R >= 20 ? 'olasi' : 'onemsiz');

test('ölçekler yayımlanmış Fine-Kinney basamaklarıyla aynı', () => {
  assert.deepEqual(OLASILIK.map(([x]) => x), REF_O);
  assert.deepEqual(FREKANS.map(([x]) => x), REF_F);
  assert.deepEqual(SIDDET.map(([x]) => x), REF_S);
});

test('216 birleşimin hepsinde sınıf referans tabloyla aynı (sınırdaki 12 birleşim dahil)', () => {
  let sinirda = 0;
  for (const o of REF_O) for (const f of REF_F) for (const s of REF_S) {
    const R = puan(o, f, s);
    if ([20, 70, 200, 400].includes(R)) sinirda++;
    assert.equal(sinif(R).kod, refSinif(R), `O ${o} × F ${f} × Ş ${s} = ${R}`);
  }
  assert.equal(sinirda, 12);
  // R = 400 iki birleşimle çıkar; ikisi de "esaslı"dır, "tolerans gösterilemez" değil
  assert.equal(sinif(puan(10, 1, 40)).kod, 'esasli');
  assert.equal(sinif(puan(1, 10, 40)).kod, 'esasli');
});

test('kontrol hiyerarşisi: önlem türleri 6331 md. 5 / ISO 45001 8.1.2 sırasında; tür zorunlu', () => {
  assert.deepEqual(ONLEM_TURLERI.map((t) => t.kod), ['eleme', 'ikame', 'muhendislik', 'idari', 'kkd']);
  assert.equal(onlemTuru('kkd'), 'kkd');
  assert.throws(() => onlemTuru(undefined), /Önlem türü seçilmeli/);
  assert.throws(() => onlemTuru('baret'), /Önlem türü seçilmeli/);
});

test('esaslı risk yalnız idari önlem ya da KKD ile düşürülürse uyarı; mühendislik önleminde yok', () => {
  const eski = [6, 6, 15];                                // R 540: tolerans gösterilemez
  const yeni = [3, 6, 15];                                // R 270
  assert.equal(hiyerarsiUyarilari({ eski, yeni, tur: 'muhendislik' }).length, 0);
  assert.match(hiyerarsiUyarilari({ eski, yeni, tur: 'idari' })[0], /Tolerans gösterilemez bir risk yalnız idari önlem ile/);
  assert.match(hiyerarsiUyarilari({ eski, yeni, tur: 'kkd' })[0], /kişisel koruyucu donanım ile/);
  assert.equal(hiyerarsiUyarilari({ eski: [3, 3, 7], yeni: [1, 3, 7], tur: 'kkd' }).length, 0, 'olası risk: uyarı yok');
  assert.equal(hiyerarsiUyarilari({ eski, yeni, tur: null }).length, 0, 'türü olmayan eski kayıt');
  assert.equal(hiyerarsiUyarilari({ eski: yeni, yeni: eski, tur: 'idari' }).length, 0, 'artış uyarı gerektirmez');
});

test('idari önlemle şiddet düşmez: uyarı', () => {
  const u = hiyerarsiUyarilari({ eski: [3, 3, 15], yeni: [3, 3, 7], tur: 'idari' });
  assert.equal(u.length, 1);
  assert.match(u[0], /şiddetini değiştirmez/);
  assert.equal(hiyerarsiUyarilari({ eski: [3, 3, 15], yeni: [3, 3, 7], tur: 'kkd' }).length, 0, 'KKD şiddeti düşürebilir');
});

test('idari önlemli DÖF yeniden açıldıysa öneri üst basamağı söyler', async () => {
  const { oneriler } = await import('../src/cekirdek/kurallar.js');
  const risk = { o: 3, f: 6, s: 7 }, an = Date.now();
  const o = oneriler(risk, { bildirimler: [], kontroller: [], doflar: [{ id: 'D-004', durum: 'yapiliyor', onlemTuru: 'idari', yenidenAcilma: 1, yenidenAcilmaTarihi: an - 1000 }] }, an);
  assert.match(o.find((x) => x.tur === 'dof_geri').mesaj, /üst basamak/);
  const m = oneriler(risk, { bildirimler: [], kontroller: [], doflar: [{ id: 'D-009', durum: 'yapiliyor', onlemTuru: 'muhendislik', yenidenAcilma: 1, yenidenAcilmaTarihi: an - 1000 }] }, an);
  assert.doesNotMatch(m.find((x) => x.tur === 'dof_geri').mesaj, /üst basamak/);
});
