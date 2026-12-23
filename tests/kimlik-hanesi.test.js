// Numara hane sınırını aşınca kayıt kaybolmamalı (23 Aralık 2026): sonrakiId ilk haneler dolunca bir hane uzatır (99999 → 100000),
// ama adres ve doğrulama kalıpları sabit hane istediği için o kayıt "bulunamadı" oluyordu. Sunucudaki her kalıp uzun kimliği de kabul etmeli.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const klasor = new URL('../server/', import.meta.url);
const kaynak = readdirSync(klasor).filter((d) => d.endsWith('.js')).map((d) => [d, readFileSync(new URL(d, klasor), 'utf8')]);

test('kimlik kalıpları üretilen numaranın uzayan hâlini de kabul ediyor', () => {
  const uretilen = kaynak.flatMap(([, k]) => [...k.matchAll(/sonrakiId\('(\w+)', [^;]*?'([A-Z]+-)'[^;]*?, (\d)\)/g)].map((m) => [m[2], Number(m[3])]));
  assert.ok(uretilen.length >= 3, 'sonrakiId çağrıları bulunamadı');
  // [AB]-\d{4,9} · R-\d{2,9} · FA?-\d{5,9} biçimindeki parçalar
  const kaliplar = kaynak.flatMap(([d, k]) => [...k.matchAll(/((?:\[[A-Z]+\]|[A-Z]\??)+-)\\d\{(\d+)(?:,(\d+))?\}/g)].map((m) => ({ d, kalip: m[0], on: new RegExp(`^${m[1]}$`) })));
  let bakilan = 0;
  for (const [onek, hane] of uretilen) for (const x of kaliplar.filter((y) => y.on.test(onek))) {
    bakilan++;
    for (const n of [1, 10 ** hane - 1, 10 ** hane, 10 ** (hane + 1) + 7]) {
      const id = onek + String(n).padStart(hane, '0');
      assert.match(id, new RegExp(`^${x.kalip}$`), `${x.d}: ${x.kalip} → ${id}`);
    }
  }
  assert.ok(bakilan >= 3, 'hiç kalıp denenmedi');
});
