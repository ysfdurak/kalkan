// Fotoğraf yönü: telefon dik fotoğrafı yan kaydedip yönünü EXIF'e yazar. Temizlik konumu siler, yönü korur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fotoTemizle } from '../server/foto.js';

const p = (...x) => Buffer.from(x);
const gorsel = Buffer.concat([p(0xff, 0xe0, 0, 4, 1, 2), p(0xff, 0xda, 0, 4, 1, 2), p(0x10, 0xff, 0x00, 0x20), p(0xff, 0xd9)]);
/** İki alanlı EXIF: marka (0x010f) ve yön (0x0112), arkasında konum metni. */
function fotograf(yon, buyuk) {
  const t = Buffer.alloc(8 + 2 + 24 + 4);
  const y16 = (v, k) => (buyuk ? t.writeUInt16BE(v, k) : t.writeUInt16LE(v, k));
  const y32 = (v, k) => (buyuk ? t.writeUInt32BE(v, k) : t.writeUInt32LE(v, k));
  t.write(buyuk ? 'MM' : 'II', 0, 'latin1'); y16(42, 2); y32(8, 4); y16(2, 8);
  y16(0x010f, 10); y16(2, 12); y32(4, 14); t.write('S24', 18, 'latin1');
  y16(0x0112, 22); y16(3, 24); y32(1, 26); y16(yon, 30);
  const govde = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t, Buffer.from('GPS41.0123N')]);
  const bas = p(0xff, 0xe1, 0, 0); bas.writeUInt16BE(govde.length + 2, 2);
  return Buffer.concat([p(0xff, 0xd8), bas, govde, gorsel]);
}

test('yan ve ters çekilen fotoğrafın yönü korunur, konum ve cihaz silinir (iki bayt sırası)', () => {
  for (const buyuk of [true, false]) for (const yon of [3, 6, 8]) {
    const c = fotoTemizle(fotograf(yon, buyuk)).veri;
    assert.equal(c.toString('latin1', 6, 12), 'Exif\0\0');
    assert.equal(c.readUInt16BE(30), yon);
    assert.equal(c.length, 2 + 36 + gorsel.length, 'yalnız yön bölümü eklenir');
    assert.ok(!c.includes('GPS') && !c.includes('S24'));
    assert.deepEqual(fotoTemizle(c).veri, c, 'ikinci temizlik değiştirmez');
  }
});

test('yön düzse, geçersizse ya da EXIF bozuksa hiçbir EXIF kalmaz', () => {
  const duz = Buffer.concat([p(0xff, 0xd8), gorsel]);
  for (const yon of [0, 1, 9, 65535]) assert.deepEqual(fotoTemizle(fotograf(yon, true)).veri, duz);
  const bozuk = fotograf(6, true); bozuk.writeUInt32BE(0xffffffff, 16);
  assert.deepEqual(fotoTemizle(bozuk).veri, duz);
});
