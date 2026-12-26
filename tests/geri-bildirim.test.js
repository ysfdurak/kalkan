// Kurum kurulumunda "Geri bildirim ver" (ysfdurak.com/sablonlar/geri-bildirim): ağ isteği göndermeyen düğme resmî demo
// dışında yüklenir; kurum adresi ve kapatma ortam değişkeninden <meta name="geri-bildirim"> etiketine yazılır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.js';
import { createApp, geriBildirimMeta } from '../server/app.js';

async function sayfa(env, yollar) {
  const config = loadConfig({ DEMO_MODE: 'true', DATA_DIR: mkdtempSync(join(tmpdir(), 'kalkan-gb-')), APP_URL: 'http://127.0.0.1/', ...env });
  assert.deepEqual(config.errors, []);
  const app = createApp({ config });
  const srv = createServer(app.handle);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const kok = `http://127.0.0.1:${srv.address().port}`;
  try {
    const sonuc = {};
    for (const y of yollar) { const r = await fetch(kok + y); sonuc[y] = { durum: r.status, metin: await r.text() }; }
    return sonuc;
  } finally { srv.close(); app.kapat?.(); }
}
const meta = (html) => html.match(/<meta name="geri-bildirim"[^>]*>/)?.[0] || '';

test('kurum kipi: sayfada meta etiketi, /geri-bildirim.js 200, /olcum.js 404', async () => {
  const s = await sayfa({ DEMO_MODE: 'false', BILDIRIM_KODU: 'test1234kod' }, ['/', '/geri-bildirim.js', '/olcum.js']);
  assert.equal(s['/'].durum, 200);
  assert.match(meta(s['/'].metin), /data-proje="Kalkan" data-depo="ysfdurak\/kalkan"/);
  assert.doesNotMatch(meta(s['/'].metin), /data-adres|data-kapali/, 'ayar yoksa geliştiriciye gider');
  assert.equal(s['/geri-bildirim.js'].durum, 200);
  assert.match(s['/geri-bildirim.js'].metin, /Kaynak: ysfdurak\.com\/sablonlar\/geri-bildirim/);
  assert.equal(s['/olcum.js'].durum, 404);
});

test('kurum adresi süzülerek yazılır, kapatma çalışır', async () => {
  let s = await sayfa({ DEMO_MODE: 'false', BILDIRIM_KODU: 'test1234kod', KALKAN_GERI_BILDIRIM_ADRES: ' isg@kurum.example"><script>alert(1)</script> ' }, ['/']);
  assert.match(meta(s['/'].metin), / data-adres="isg@kurum.examplescriptalert1script">$/);
  s = await sayfa({ DEMO_MODE: 'false', BILDIRIM_KODU: 'test1234kod', KALKAN_GERI_BILDIRIM: 'kapali', KALKAN_GERI_BILDIRIM_ADRES: 'isg@kurum.example' }, ['/']);
  assert.match(meta(s['/'].metin), / data-kapali>$/);
  assert.equal(geriBildirimMeta('<meta name="geri-bildirim" data-proje="X">'), '<meta name="geri-bildirim" data-proje="X">');
});

test('istemci: ölçüm yalnız resmî adreste, değilse şablon yüklenir', () => {
  const app = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  assert.match(app, /\} else \{\n(?:  \/\/[^\n]*\n)+  const g = document\.createElement\('script'\);\n  g\.src = '\/geri-bildirim\.js';/);
});

test('arayüz dosyaları genel istek sınırına girmez, API girer (sayfa başına bir dosya daha: geri-bildirim.js)', async () => {
  const config = loadConfig({ DATA_DIR: mkdtempSync(join(tmpdir(), 'kalkan-gb-')), APP_URL: 'http://127.0.0.1/', DEMO_MODE: 'false', BILDIRIM_KODU: 'test1234kod', DAKIKALIK_ISTEK: '10' });
  const app = createApp({ config });
  const srv = createServer(app.handle);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const kok = `http://127.0.0.1:${srv.address().port}`;
    const durumlar = [];
    for (const y of [...Array(12).fill('/geri-bildirim.js'), ...Array(12).fill('/')]) durumlar.push((await fetch(kok + y)).status);
    assert.deepEqual(durumlar, Array(24).fill(200));
    const api = [];
    for (let i = 0; i < 14; i++) api.push((await fetch(kok + '/api/oturum')).status);
    assert.ok(api.includes(429), 'API isteği sınıra girmeli: ' + api.join(','));
  } finally { srv.close(); app.kapat?.(); }
});
