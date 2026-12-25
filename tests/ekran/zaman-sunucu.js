// Zaman matrisinin sunucusu (sablonlar/ekran-testleri/zaman_matrisi.py): Kalkan, saati değiştirilebilir olarak açılır.
// Tarayıcının saatini sabitlemek yetmez: deneme alanı, vardiya ve "son N gün" hesapları sunucuda. Matris her andan önce
// /__test/saat?an=<ISO> çağırır; yeni deneme alanı o anda üretilmiş veriyle açılır (gece yarısı, ay sonu, Pazartesi).
// Yalnız testte: npm start ile açılan sunucuda bu yol yoktur.
//   DATA_DIR=./tmp/zaman PORT=8083 APP_URL=http://localhost:8083/ node tests/ekran/zaman-sunucu.js
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { loadConfig } from '../../server/config.js';
import { createApp } from '../../server/app.js';

let SIMDI = Date.now();
const config = loadConfig();
if (config.errors.length) { console.error(config.errors.join('\n')); process.exit(1); }
mkdirSync(config.dataDir, { recursive: true });
const app = createApp({ config, simdi: () => SIMDI });
createServer((istek, yanit) => {
  if (!istek.url.startsWith('/__test/saat')) return app.handle(istek, yanit);
  const an = Date.parse(new URL(istek.url, 'http://x').searchParams.get('an') || '');
  if (Number.isNaN(an)) { yanit.writeHead(400); return yanit.end('an=<ISO> gerekli'); }
  SIMDI = an;
  yanit.end(new Date(SIMDI).toISOString());
}).listen(config.port, config.host, () => console.log(`Kalkan zaman sunucusu: ${config.appUrl}`));
