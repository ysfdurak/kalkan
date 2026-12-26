// tarama18 testlerinin ortak kurulumu: saati elle verilen alan, aynı IP'den birçok tarayıcı, kurum hesapları.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { openStore } from '../server/store.js';
import { servisOlustur } from '../server/servis.js';
import { alaniDoldur } from '../src/cekirdek/uretici.js';
import { BOLGELER, VARLIKLAR } from '../src/cekirdek/katalog.js';

/**
 * Kurum testlerinin bölge ve ekipman listesi: örnek deponunki (kurum kendi listesini içe aktarır; testler kodları MK, FL-07… kullanır).
 * Boş kurum açılışı ve içe aktarma ayrıca sınanır (on-test-18-kararlar.test.js).
 */
export function demoKatalogu(store) {
  store.meta('kurum_bolgeler', JSON.stringify(BOLGELER));
  store.meta('kurum_varliklar', JSON.stringify(VARLIKLAR));
}

export const SAAT = 3_600_000;
export const UZMAN = { rol: 'uzman', kisi: 'K-ESAHIN' };
export const AMIR = { rol: 'amir', kisi: 'K-SKARA' };
export const CALISAN = { rol: 'calisan', kisi: 'K-O01' };
export const gun = (t) => new Date(t + 3 * SAAT).toISOString().slice(0, 10);

export function alan(bas = '2026-12-17T01:30:00+03:00') {
  const saat = { an: Date.parse(bas) };
  const store = openStore(join(mkdtempSync(join(tmpdir(), 'kalkan-t18-')), 'a.db'));
  alaniDoldur(store, saat.an);
  return { store, saat, servis: servisOlustur({ store, simdi: () => saat.an }) };
}
export const ramakKala = { tur: 'ramak_kala', kategori: 'kayma', bolge: 'TP', aciklama: 'Koridorda yağ lekesi vardı, kaydım.' };
export const kod = (fn) => { try { fn(); } catch (e) { return e.kod; } return 'kabul'; };

export async function sunucu(env, { simdi } = {}) {
  const config = loadConfig({ DEMO_MODE: 'true', DATA_DIR: env.DATA_DIR ?? mkdtempSync(join(tmpdir(), 'kalkan-t18-')), APP_URL: 'http://127.0.0.1/', DAKIKALIK_ISTEK: '5000', DEMO_PER_IP_HOUR: '50', ...env });
  assert.deepEqual(config.errors, []);
  const giden = [];
  const app = createApp({ config, ...(simdi ? { simdi } : {}), fetchFn: async (_u, o) => { giden.push(String(o.body)); return new Response(null, { status: 204 }); } });
  if (app.kurumStore && env.BOS_KATALOG !== '1') demoKatalogu(app.kurumStore);
  const srv = createServer(app.handle);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  /** Her tarayıcının kendi çerez kabı var; hepsi aynı IP'den gelir. */
  const tarayici = () => {
    const cerez = new Map();
    return async (yol, govde, ek = {}) => {
      const r = await fetch(`http://127.0.0.1:${srv.address().port}${yol}`, { method: govde === undefined ? 'GET' : 'POST', body: govde === undefined || govde instanceof Buffer ? govde : JSON.stringify(govde), headers: { cookie: [...cerez].map((x) => x.join('=')).join('; '), ...ek } });
      for (const c of r.headers.getSetCookie()) cerez.set(...c.split(';')[0].split(/=(.*)/s, 2));
      return { durum: r.status, veri: await r.json() };
    };
  };
  return { app, config, adres: `http://127.0.0.1:${srv.address().port}`, giden, tarayici, kapat: () => { srv.close(); app.kapat(); } };
}

export const jpeg = (ek) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x04, 0x01, 0x02]), Buffer.from(ek.padEnd(16, '.')), Buffer.from([0xff, 0xd9])]);
export async function kurum(t, env = {}, ek = {}) {
  const s = await sunucu({ DEMO_MODE: 'false', BILDIRIM_KODU: 'depoqr2026', ...env }, ek);
  t.after(s.kapat);
  const db = s.app.kurumStore, ozet = s.app.parolaOzeti('cok-gizli-parola-1');
  for (const [e, ad, rol] of [['elif@firma.test', 'Elif Şahin', 'uzman'], ['ayse@firma.test', 'Ayşe Koç', 'amir']]) db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT DO NOTHING', e, ad, rol, e, ozet);
  const giris = async (eposta) => { const b = s.tarayici(); assert.equal((await b('/api/giris', { eposta, parola: 'cok-gizli-parola-1' })).durum, 200); return b; };
  return { ...s, db, uzman: await giris('elif@firma.test'), amir: await giris('ayse@firma.test') };
}
