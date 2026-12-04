// Sıradaki kimlik (store.sonrakiId): sayaç meta tablosunda, tablo taranmaz. Doğruluk kuralları:
// boş tablo, sayaçsız eski dosya (bir kez taranır, uzunluk sırası: B-9…9 < B-10…0), sayaç dışı yazılan kimlik
// (atlanır), geri alınan işlem (numara yakmaz), önek bağımsızlığı.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.js';

function bosDepo() {
  const s = openStore(join(mkdtempSync(join(tmpdir(), 'sira-')), 'a.db'), { gecici: true });
  s.db.exec('PRAGMA foreign_keys = OFF; PRAGMA ignore_check_constraints = ON'); // yalnız kimlik üretimi sınanır
  const ekle = (tablo, id) => {
    const zorunlu = s.db.prepare(`PRAGMA table_info(${tablo})`).all().filter((c) => c.notnull && c.name !== 'id');
    s.db.prepare(`INSERT INTO ${tablo} (id${zorunlu.map((c) => ', ' + c.name).join('')}) VALUES (?${zorunlu.map(() => ', ?').join('')})`)
      .run(id, ...zorunlu.map((c) => (/INT|REAL/i.test(c.type) ? 0 : `${c.name}-${id}`)));
  };
  return { s, ekle };
}

test('boş tablo 1 den başlar, sıra sürer', () => {
  const { s, ekle } = bosDepo();
  const a = s.sonrakiId('bildirim', 'B-', 4); ekle('bildirim', a);
  const b = s.sonrakiId('bildirim', 'B-', 4); ekle('bildirim', b);
  assert.deepEqual([a, b], ['B-' + '1'.padStart(4, '0'), 'B-' + '2'.padStart(4, '0')]);
});

test('sayaçsız eski dosya: bir kez taranır, uzun kimlik büyük sayılır', () => {
  const { s, ekle } = bosDepo();
  ekle('bildirim', 'B-' + '9'.repeat(4));
  ekle('bildirim', 'B-' + '1' + '0'.repeat(4)); // hane dolunca kimlik uzar; metin sırasında küçük görünür
  ekle('bildirim', 'B-' + '5'.padStart(4, '0'));
  assert.equal(s.sonrakiId('bildirim', 'B-', 4), 'B-' + '1' + '0'.repeat(4 - 1) + '1');
});

test('sayaç dışında yazılmış kimlik atlanır (örnek veri üreteci gibi)', () => {
  const { s, ekle } = bosDepo();
  ekle('bildirim', s.sonrakiId('bildirim', 'B-', 4));
  ekle('bildirim', 'B-' + '2'.padStart(4, '0')); // sayaçtan habersiz
  assert.equal(s.sonrakiId('bildirim', 'B-', 4), 'B-' + '3'.padStart(4, '0'));
});

test('geri alınan işlem numara yakmaz', () => {
  const { s, ekle } = bosDepo();
  assert.throws(() => s.islem(() => { ekle('bildirim', s.sonrakiId('bildirim', 'B-', 4)); throw new Error('kural'); }));
  assert.equal(s.sonrakiId('bildirim', 'B-', 4), 'B-' + '1'.padStart(4, '0'));
});

test('önekler ve tablolar birbirinin sayacını etkilemez', () => {
  const { s, ekle } = bosDepo();
  for (let i = 0; i < 3; i++) ekle('bildirim', s.sonrakiId('bildirim', 'B-', 4));
  assert.equal(s.sonrakiId('dof', 'D-', 3), 'D-' + '1'.padStart(3, '0'));
});
