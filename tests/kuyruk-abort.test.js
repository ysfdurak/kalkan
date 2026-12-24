// Cihaz deposu işlem kapanırken dolarsa tarayıcı yalnız "abort" bildirir (24 Aralık 2026; Zaman Etüdü ve Duruş'taki hatanın türdeşi).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('bağlantısız bildirim kuyruğu: abort gelince söz reddedilir, asılı kalmaz', async () => {
  const kod = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8').match(/function kuyrukIslem\(mod, fn\) \{[\s\S]*?\n\}\n/)[0];
  const islem = { objectStore: () => ({ put: () => ({}) }), error: new Error('QuotaExceededError') };
  const indexedDB = { open: () => { const ac = { result: { transaction: () => islem, close() {} } }; setImmediate(() => { ac.onsuccess(); setImmediate(() => islem.onabort?.()); }); return ac; } };
  const kuyrukIslem = new Function('indexedDB', `${kod}; return kuyrukIslem;`)(indexedDB);
  await assert.rejects(Promise.race([kuyrukIslem('readwrite', (s) => s.put({})), new Promise((ok) => setTimeout(ok, 500))]), /Quota/);
});
