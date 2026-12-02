// Denetim 2026-12-02 (pilot çıkışı): uzmanın doğrulayacağı DÖF'te "sonra" kanıtı görünür ve konuyla ilgilidir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.js';
import { alaniDoldur } from '../src/cekirdek/uretici.js';
import { servisOlustur } from '../server/servis.js';

const SIMDI = Date.parse('2026-11-27T11:00:00+03:00');
const UZMAN = { rol: 'uzman', kisi: 'K-ESAHIN' };
function alan() {
  const store = openStore(join(mkdtempSync(join(tmpdir(), 'kalkan-den-')), 'a.db'));
  alaniDoldur(store, SIMDI);
  return servisOlustur({ store, simdi: () => SIMDI });
}

test('DEN-K1 Doğrulama bekleyen DÖF listede önce/sonra fotoğraflarıyla gelir (Masam\'da "sonra fotoğrafına bak" diyor)', () => {
  const s = alan();
  const bekleyen = s.doflar(UZMAN, { durum: 'dogrulama' }).doflar;
  assert.ok(bekleyen.length > 0);
  for (const d of bekleyen) assert.ok((d.fotolar || []).some((f) => f.asama === 'sonra'), `${d.id}: sonra fotoğrafı listede yok`);
});

test('DEN-K2 Teknik onarımın kanıtı konuya uygun: fren, kablo, emniyet anahtarı "düzenlenmiş alan" görseliyle kapanmaz', () => {
  const s = alan();
  const hepsi = s.doflar(UZMAN).doflar;
  const teknik = hepsi.filter((d) => /fren|kablo|emniyet anahtarı|ışık bariyeri/i.test(d.aciklama));
  assert.ok(teknik.length >= 3);
  for (const d of teknik) {
    const det = s.dofDetay(UZMAN, d.id);
    for (const f of det.fotolar.filter((x) => x.asama === 'sonra')) assert.notEqual(f.sahne, 'duzenli-alan', `${d.id} (${d.aciklama.slice(0, 40)}…): sonra kanıtı "düzenlenmiş alan"`);
  }
});
