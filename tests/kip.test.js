// Kip açıkça yazılır (26 Aralık 2026). Eskiden DEMO_MODE yoksa demo açılırdı: elle kurulumda unutulan ayar uygulamayı
// girişsiz açardı (aynı sınıf: hata defteri "Nabız kurum kiti kurumu demo kipinde açıyordu", 15 Aralık 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.js';

const kok = new URL('..', import.meta.url);
const oku = (yol) => readFileSync(new URL(yol, kok), 'utf8');
const kipHatasi = (env) => loadConfig(env).errors.filter((e) => e.startsWith('DEMO_MODE yazılmamış'));

test('kip yazılmadıysa ya da tanınmıyorsa ayar hatası; true ve false hatasız', () => {
  for (const env of [{}, { DEMO_MODE: '' }, { DEMO_MODE: 'evet' }, { DEMO_MODE: 'TRUE' }, { DEMO_MODE: '1' }]) assert.equal(kipHatasi(env).length, 1, JSON.stringify(env));
  assert.match(kipHatasi({})[0], /npm run demo/, 'hata ne yazılacağını söyler');
  assert.deepEqual(loadConfig({ DEMO_MODE: 'true', APP_URL: 'http://127.0.0.1/' }).errors, []);
  assert.deepEqual(loadConfig({ DEMO_MODE: 'false', BILDIRIM_KODU: 'depoqr2026kiosk', APP_URL: 'http://127.0.0.1/' }).errors, []);
});

test('sunucu kipsiz başlamaz: çıkış kodu 1, iletide DEMO_MODE', () => {
  const env = { ...process.env, DATA_DIR: mkdtempSync(join(tmpdir(), 'kip-')), PORT: '0' };
  delete env.DEMO_MODE;
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: kok, env, encoding: 'utf8', timeout: 20000 });
  assert.equal(r.status, 1, r.stderr || 'sunucu kipsiz açıldı');
  assert.match(r.stderr, /DEMO_MODE yazılmamış/);
});

test('portföy sunucusu ve demo komutu kipi açıkça yazar', () => {
  assert.match(oku('deploy/docker-compose.ortak.yml'), /^\s+DEMO_MODE: "true"$/m, 'dağıtım dosyasında kip yok: güncelleme sonrası sunucu başlamaz');
  const p = JSON.parse(oku('package.json')).scripts;
  assert.match(p.demo, /server\/index\.js --demo$/); assert.match(p['start:dev'], /--demo$/);
  assert.match(oku('.env.example'), /^DEMO_MODE=true$/m);
  // İş akışlarında sunucuyu başlatan her satır kipi yazar (yoksa test ortamı sessizce düşer, sağlık beklemesi zaman aşımına uğrar).
  for (const f of ['test.yml', 'hoyrat.yml']) {
    for (const satir of oku(`.github/workflows/${f}`).split('\n')) {
      if (/^\s+DATA_DIR=\S+ PORT=/.test(satir)) assert.fail(`${f}: kipsiz başlatma: ${satir.trim().slice(0, 80)}`);
    }
  }
});
