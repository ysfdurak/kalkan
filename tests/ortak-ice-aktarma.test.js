// Ortak çatı paket 1 (içe aktarma): Kalkan'ın bölge/ekipman CSV'si ortak paketle okunur (22 Aralık 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { satirlariOku, listeDogrula } from '../server/ice-aktar.js';

const utf16 = (m) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(m, 'utf16le')]);

test('Excel\'in "Unicode metin" (UTF-16, sekme) kaydı okunur; önceki okuyucu "metin değil" diyordu', () => {
  assert.deepEqual(satirlariOku(utf16('Kod\tAd\r\nMK\tMal kabul ve şarj\r\n')), [['Kod', 'Ad'], ['MK', 'Mal kabul ve şarj']]);
});

test('ayraç bütün tablodan seçilir: başlığında ayraçtan çok virgül olan dosya bölünmez', () => {
  const s = satirlariOku(Buffer.from('Kod;Ad;Not (kat, raf, göz, yön)\r\nMK;Mal kabul;1\r\nSK;Stok;2\r\n'));
  assert.deepEqual(s[1], ['MK', 'Mal kabul', '1']);
});

test('boş satır Excel satır numarasını kaydırmaz; hücre ortasındaki tırnak satır yutmaz', () => {
  const s = satirlariOku(Buffer.from('Kod;Ad\r\nMK;12" boru sahası\r\n;\r\nş;Hatalı\r\n'));
  assert.equal(s[1][1], '12" boru sahası');
  assert.throws(() => listeDogrula('bolgeler', s), (e) => e.ayrinti?.[0]?.satir === 4 || /4\. satır/.test(e.message));
});

test('metin olmayan ve boş dosya anlaşılır iletiyle reddedilir', () => {
  assert.throws(() => satirlariOku(Buffer.from([65, 0, 66, 0, 1])), /metin \(CSV\) ya da \.xlsx değil/);
  assert.throws(() => satirlariOku(Buffer.alloc(0)), /boş/);
});

test('bozuk satır sessiz geçmez: hiçbir satır yazılmaz, satır numarası söylenir (29 Aralık 2026)', () => {
  const oku = (m) => satirlariOku(Buffer.from(m));
  assert.throws(() => oku('Kod;Ad;Kısa ad\nA1;"Rampa;R\nA2;Koridor;K\nA3;Ofis;O\n'), /2\. satır.*tırnak/);
  assert.throws(() => oku('Kod;Ad;Kısa ad\nA1;Rampa;R\nA2;Kori;dor;K\nA3;Ofis;O\n'), (e) => e.ayrinti?.[0]?.satir === 3);
  assert.equal(oku('Kod;Ad;Kısa ad\nA1;Rampa\nA2;Koridor\nA3;Ofis;O\n').length, 4, 'boş son sütunu yazılmamış satır sağlamdır');
});
