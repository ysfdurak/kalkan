// Yük testi (Aralık 2026): demo alanı geçici kipte (TRUNCATE, synchronous=OFF), kurum dosyası WAL'da kalır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.js';

test('demo alanı geçici kipte, kurum dosyası WAL ve tam eşitlemede', () => {
  const d = mkdtempSync(join(tmpdir(), 'gecici-'));
  const demo = openStore(join(d, 'demo.db'), { gecici: true });
  const kurum = openStore(join(d, 'kurum.db'));
  try {
    assert.equal(demo.db.prepare('PRAGMA journal_mode').get().journal_mode, 'truncate');
    assert.equal(demo.db.prepare('PRAGMA synchronous').get().synchronous, 0);
    assert.equal(kurum.db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
    assert.equal(kurum.db.prepare('PRAGMA synchronous').get().synchronous, 2);
  } finally { demo.close(); kurum.close(); }
});
