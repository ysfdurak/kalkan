// Kalkan sunucusu — başlatma.  Kullanım: npm start   (ayarlar: .env.example, docs/SUNUCU_KURULUMU.md)
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { loadConfig } from './config.js';
import { createApp } from './app.js';

const log = (msg) => console.log(`${new Date().toISOString()} ${msg}`);
const config = loadConfig();
if (config.errors.length) {
  console.error('Kalkan başlatılamadı, ayarları kontrol et:\n - ' + config.errors.join('\n - '));
  process.exit(1);
}
mkdirSync(config.dataDir, { recursive: true });
const app = createApp({ config, log });
setInterval(() => app.bakim(), 3600e3).unref();
app.bakim();

const server = createServer(app.handle);
server.requestTimeout = 30_000;
server.headersTimeout = 15_000;
// Boşta bağlantı 65 sn açık kalır (Node varsayılanı 5 sn): Caddy ve tarayıcı bağlantıyı yeniden kullanır. 5 sn'de
// kapanınca yük altında her istek yeni bağlantı açıyor, kabul kuyruğu taşıyordu (Zimmet yük testi, Aralık 2026).
server.keepAliveTimeout = 65_000;
server.listen({ port: config.port, host: config.host, backlog: 2048 }, () => {
  log(`Kalkan: ${config.appUrl} (dinlenen ${config.host}:${config.port}) · mod: ${config.demo ? `demo (alan ${config.demoSaat} saat, en çok ${config.demoMax})` : 'kurum'} · MCP: ${config.mcpEnabled ? 'açık' : 'kapalı'}${config.yukTestiAnahtari ? ' · UYARI: yük testi anahtarı AÇIK (test bitince .env\'den YUK_TESTI_ANAHTARI satırını sil)' : ''}`);
});

function shutdown(signal) {
  log(`${signal} alındı, kapanıyor…`);
  server.close(() => { app.kapat(); process.exit(0); });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
