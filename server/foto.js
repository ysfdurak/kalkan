// Fotoğraf yükleme (yalnız kurum kurulumu; demoda hazır sahne görselleri kullanılır).
// Konum ve cihaz bilgisi fotoğrafın içinde (EXIF) gelir. Dosya diske yazılmadan önce bu bölümler atılır:
//   JPEG: APP1…APP15 (EXIF, XMP, ICC dışı üreticiye özel) ve COM segmentleri silinir; APP0 (JFIF) ve görüntü kalır.
//         EXIF'teki yön bilgisi (1-8 arası tek sayı) korunur: telefon dik fotoğrafı yan kaydedip yönünü oraya yazar, silinirse fotoğraf yan görünür.
//         İlk görüntünün bitişinden (EOI) sonrası atılır: hareketli fotoğraf ve HDR'de oraya ikinci JPEG, EXIF, video eklenir.
//   PNG : yalnız görüntü için gereken parçalar (IHDR, PLTE, tRNS, IDAT, IEND, sRGB, gAMA) kalır; tEXt/iTXt/eXIf vb. silinir.
// Yeniden kodlama yapılmaz (ek kütüphane gerektirir); bu yüzden yalnız biçimi doğrulanabilen JPEG ve PNG kabul edilir.
import { KuralHatasi } from '../src/cekirdek/kurallar.js';

export const FOTO_SINIRI = 3 * 1024 * 1024;
const PNG_IMZA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_KALAN = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'sRGB', 'gAMA']);

/** @returns {{ tur: 'jpg'|'png', veri: Buffer }} */
export function fotoTemizle(buf) {
  if (buf.length < 16) throw new KuralHatasi('Dosya bir fotoğraf değil.');
  if (buf[0] === 0xff && buf[1] === 0xd8) return { tur: 'jpg', veri: jpegTemizle(buf) };
  if (buf.subarray(0, 8).equals(PNG_IMZA)) return { tur: 'png', veri: pngTemizle(buf) };
  throw new KuralHatasi('Yalnız JPEG ve PNG fotoğraflar kabul edilir.');
}

/** APP1 (EXIF) bölümündeki yön: 1-8, yoksa ya da okunamıyorsa 0. */
function exifYonu(b) {
  if (b.length < 24 || b.toString('latin1', 4, 10) !== 'Exif\0\0') return 0;
  const t = b.subarray(10), sira = t.toString('latin1', 0, 2);
  if (sira !== 'II' && sira !== 'MM') return 0;
  const o16 = (k) => (sira === 'II' ? t.readUInt16LE(k) : t.readUInt16BE(k));
  const ifd = sira === 'II' ? t.readUInt32LE(4) : t.readUInt32BE(4);
  if (ifd + 2 > t.length) return 0;
  for (let n = o16(ifd), k = ifd + 2; n > 0 && k + 12 <= t.length; n--, k += 12) {
    if (o16(k) !== 0x0112) continue;
    const yon = o16(k + 8);
    return yon >= 1 && yon <= 8 ? yon : 0;
  }
  return 0;
}

/** Yalnız yönü taşıyan EXIF bölümü; başka hiçbir bilgi içermez. */
const yonBolumu = (yon) => Buffer.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8,
  0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, yon, 0, 0, 0, 0, 0, 0]);

function jpegTemizle(buf) {
  const parcalar = [buf.subarray(0, 2)];
  let i = 2, yon = 0;
  while (i < buf.length) {
    if (buf[i] !== 0xff) throw new KuralHatasi('JPEG dosyası bozuk.');
    const isaret = buf[i + 1];
    if (isaret === 0xff) { i++; continue; } // dolgu
    if (isaret === 0xd9) { parcalar.push(buf.subarray(i, i + 2)); break; } // EOI: sonrası görüntü değil
    if (isaret >= 0xd0 && isaret <= 0xd7) { parcalar.push(buf.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > buf.length) throw new KuralHatasi('JPEG dosyası bozuk.');
    const uzunluk = buf.readUInt16BE(i + 2);
    const son = i + 2 + uzunluk;
    if (uzunluk < 2 || son > buf.length) throw new KuralHatasi('JPEG dosyası bozuk.');
    const ust = (isaret >= 0xe1 && isaret <= 0xef) || isaret === 0xfe; // APP1-APP15, COM
    if (!ust) parcalar.push(buf.subarray(i, son));
    else if (isaret === 0xe1 && !yon) yon = exifYonu(buf.subarray(i, son));
    i = son;
    if (isaret === 0xda) { // SOS: sıkıştırılmış veri, sonraki gerçek işarete kadar (FF00 kaçış, FFD0-D7 ara işaret). Aşamalı JPEG'de birkaç kez.
      while (i < buf.length && !(buf[i] === 0xff && i + 1 < buf.length && buf[i + 1] !== 0 && !(buf[i + 1] >= 0xd0 && buf[i + 1] <= 0xd7))) i++;
      parcalar.push(buf.subarray(son, i));
    }
  }
  if (yon > 1) parcalar.splice(1, 0, yonBolumu(yon));
  return Buffer.concat(parcalar);
}

function pngTemizle(buf) {
  const parcalar = [PNG_IMZA];
  let i = 8, sonGeldi = false;
  while (i + 12 <= buf.length) {
    const uzunluk = buf.readUInt32BE(i);
    const tur = buf.toString('latin1', i + 4, i + 8);
    const son = i + 12 + uzunluk;
    if (son > buf.length) throw new KuralHatasi('PNG dosyası bozuk.');
    if (PNG_KALAN.has(tur)) parcalar.push(buf.subarray(i, son));
    i = son;
    if (tur === 'IEND') { sonGeldi = true; break; }
  }
  if (!sonGeldi) throw new KuralHatasi('PNG dosyası bozuk.');
  return Buffer.concat(parcalar);
}
