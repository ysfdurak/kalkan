// Kalkan sunucusu — başlatma.  Kullanım: npm start   (ayarlar: .env.example, docs/SUNUCU_KURULUMU.md)
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { monitorEventLoopDelay, PerformanceObserver } from 'node:perf_hooks';
import { getHeapStatistics } from 'node:v8';
import { loadConfig } from './config.js';
import { createApp } from './app.js';

const log = (msg) => console.log(`${new Date().toISOString()} ${msg}`);
// `npm run demo` (node server/index.js --demo): ayar dosyası olmadan örnek veriyle açar; DEMO_MODE yazılıysa ona dokunmaz.
const config = loadConfig(process.argv.includes('--demo') ? { DEMO_MODE: 'true', ...process.env } : process.env);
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

// Yük testi tanısı (yalnız YUK_TESTI_ANAHTARI açıkken; Zimmet'teki satırın aynısı): 5 sn'de bir olay döngüsü gecikmesi,
// GC, bellek, bağlantı, diskten okunan bayt ve demoda açık / kullanımdaki / diskten yeniden açılan alan. 20 Aralık ve
// 24 Aralık gece testlerinde Kalkan tek kipte p95 9 → 232 ms çıktı; sunucu tarafında neden işlemci, bellek ya da disk
// ayırt edilemiyordu. disk_okuma büyüyorsa etkin alanların dosyaları kabın belleğine sığmıyor (Zimmet, 25 Aralık 2026).
if (config.yukTestiAnahtari) {
  const h = monitorEventLoopDelay({ resolution: 20 }); h.enable();
  let gc = 0, gcEnUzun = 0;
  new PerformanceObserver((l) => { for (const e of l.getEntries()) { gc += e.duration; gcEnUzun = Math.max(gcEnUzun, e.duration); } }).observe({ entryTypes: ['gc'] });
  const diskOkunan = () => { try { return Number(/^read_bytes: (\d+)/m.exec(readFileSync('/proc/self/io', 'utf8'))[1]); } catch { return null; } };
  let sonDisk = diskOkunan();
  setInterval(() => {
    const m = process.memoryUsage(), hs = getHeapStatistics();
    server.getConnections((_, baglanti) => {
      const at = app.alanTani();
      const disk = diskOkunan(), diskMb = disk == null || sonDisk == null ? null : (disk - sonDisk) / 1048576;
      sonDisk = disk;
      log(`TANI dongu_max=${(h.max / 1e6).toFixed(0)}ms dongu_p99=${(h.percentile(99) / 1e6).toFixed(0)}ms gc=${gc.toFixed(0)}ms gc_en_uzun=${gcEnUzun.toFixed(0)}ms yigin=${(m.heapUsed / 1048576).toFixed(0)}/${(hs.heap_size_limit / 1048576).toFixed(0)}MB rss=${(m.rss / 1048576).toFixed(0)}MB harici=${(m.external / 1048576).toFixed(0)}MB baglanti=${baglanti}${diskMb == null ? '' : ` disk_okuma=${diskMb.toFixed(1)}MB`}${at ? ` alan_acik=${at.acik} alan_kullanimda=${at.kullanimda} alan_istek=${at.istek} alan_yeniden_acilis=${at.yenidenAcilis}` : ''}`);
      h.reset(); gc = 0; gcEnUzun = 0;
    });
  }, 5000).unref();
}

function shutdown(signal) {
  log(`${signal} alındı, kapanıyor…`);
  server.close(() => { app.kapat(); process.exit(0); });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
