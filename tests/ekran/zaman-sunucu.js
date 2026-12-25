// Zaman matrisinin sunucusu (sablonlar/ekran-testleri/zaman_matrisi.py): Kalkan, saati istek başına değiştirilebilir olarak açılır.
// Tarayıcının saatini sabitlemek yetmez: deneme alanı, vardiya ve "son N gün" hesapları sunucuda. Matris her isteğe o anı
// X-Test-Saat başlığıyla ekler; başlık o isteğin simdi()'si olur (AsyncLocalStorage). Anlar paralel denenebilir: tek, ortak bir
// sunucu saati paralel anlarda birbirini ezer (25 Aralık 2026, ilk sürüm: vardiya ekranında "-122381 dk").
// Yeni deneme alanı o anda üretilmiş veriyle açılır (gece yarısı, ay sonu, Pazartesi). Yalnız testte; npm start'ta bu yol yok.
//   DATA_DIR=./tmp/zaman PORT=8083 APP_URL=http://localhost:8083/ node tests/ekran/zaman-sunucu.js
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { loadConfig } from '../../server/config.js';
import { createApp } from '../../server/app.js';

const saat = new AsyncLocalStorage();
const config = loadConfig();
if (config.errors.length) { console.error(config.errors.join('\n')); process.exit(1); }
mkdirSync(config.dataDir, { recursive: true });
const app = createApp({ config, simdi: () => saat.getStore() ?? Date.now() });
createServer((istek, yanit) => {
  const an = Date.parse(istek.headers['x-test-saat'] || '');
  return Number.isNaN(an) ? app.handle(istek, yanit) : saat.run(an, () => app.handle(istek, yanit));
}).listen(config.port, config.host, () => console.log(`Kalkan zaman sunucusu: ${config.appUrl}`));
