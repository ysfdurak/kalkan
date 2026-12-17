// Kurum girişi (OIDC): sahte sağlayıcıyla (tests/sahte-idp.mjs, şablondan) uçtan uca. Modülün kendisi
// ysfdurak.com/sablonlar/kurum-paketi'de sertifikalı oidc-provider'a karşı da denenmiştir.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { sahteIdp } from './sahte-idp.mjs';

async function kurum(idp, ek = {}) {
  const config = loadConfig({
    DATA_DIR: mkdtempSync(join(tmpdir(), 'kalkan-oidc-')), APP_URL: 'http://127.0.0.1/', DEMO_MODE: 'false', BILDIRIM_KODU: 'qrkodu1234',
    OIDC_ISSUER: idp.adres, OIDC_ISTEMCI: idp.istemci, OIDC_SIRRI: idp.sir, ...ek,
  });
  assert.deepEqual(config.errors, []);
  const app = createApp({ config });
  const srv = createServer(app.handle);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const kok = `http://127.0.0.1:${srv.address().port}`;
  let cerez = '';
  const al = async (yol) => {
    const r = await fetch(kok + yol, { headers: cerez ? { cookie: cerez } : {}, redirect: 'manual' });
    for (const c of r.headers.getSetCookie()) cerez = c.split(';')[0];
    return r;
  };
  /** Tarayıcı gibi: Kalkan → sağlayıcı → Kalkan dönüşü. Dönüşün yönlendirdiği adres döner. */
  const giris = async () => {
    const r1 = await al('/api/giris/oidc');
    assert.equal(r1.status, 302);
    const r2 = await fetch(r1.headers.get('location'), { redirect: 'manual' });
    const donus = new URL(r2.headers.get('location'));
    assert.equal(donus.pathname, '/api/giris/oidc/donus');
    const r3 = await al(donus.pathname + donus.search);
    assert.equal(r3.status, 302);
    return r3.headers.get('location');
  };
  const oturum = async () => (await (await al('/api/oturum')).json()).oturum;
  return { app, al, giris, oturum, cikis: () => { cerez = ''; }, kapat: () => { srv.close(); app.kapat(); } };
}

test('OIDC: gruptan rol, ilk girişte hesap açılır, rol her girişte gruptan güncellenir', async (t) => {
  const idp = await sahteIdp({ istemci: 'kalkan', kullanici: { email: 'Ayse.Koc@Firma.test', name: 'Ayşe Koç', groups: ['ISG-Uzman'] } });
  t.after(idp.kapat);
  const s = await kurum(idp, { OIDC_ROLLER: 'ISG-Uzman=uzman,Vardiya-Amirleri=amir' });
  t.after(s.kapat);
  assert.match(await s.giris(), /#\/masa$/);
  assert.deepEqual(await s.oturum(), { kisi: 'ayse.koc@firma.test', rol: 'uzman', ad: 'Ayşe Koç', rolAd: 'İSG uzmanı' });
  s.cikis();
  idp.durum.kullanici.groups = ['Vardiya-Amirleri'];
  assert.match(await s.giris(), /#\/bugun$/);
  assert.equal((await s.oturum()).rol, 'amir', 'grup değişince rol değişir');
  s.cikis();
  idp.durum.kullanici.groups = ['Muhasebe'];
  assert.match(await s.giris(), /#\/giris\?oidc=yetki$/, 'eşlenen grupta değilse girmez');
  assert.equal(await s.oturum(), null);
  const k = s.app.kurumStore.get("SELECT parola FROM kullanici WHERE eposta = 'ayse.koc@firma.test'");
  assert.equal(k.parola, 'oidc', 'OIDC ile açılan hesap parolayla giremez');
});

test('OIDC: eşleme yoksa yalnız önceden eklenen kullanıcı girer, rolü Kalkan kaydından', async (t) => {
  const idp = await sahteIdp({ istemci: 'kalkan', kullanici: { email: 'mudur@firma.test', name: 'Nur Bozkurt' } });
  t.after(idp.kapat);
  const s = await kurum(idp);
  t.after(s.kapat);
  assert.match(await s.giris(), /oidc=yetki$/, 'tanımsız kullanıcı girmez');
  s.app.kurumStore.run("INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES ('mudur@firma.test', 'Nur Bozkurt', 'mudur', 'mudur@firma.test', 'x', 0)");
  assert.match(await s.giris(), /#\/pano$/);
  assert.equal((await s.oturum()).rol, 'mudur');
  const d = s.app.kurumStore.get("SELECT ayrinti FROM denetim WHERE eylem = 'giris' ORDER BY id DESC LIMIT 1");
  assert.match(d.ayrinti, /oidc/, 'denetim kaydı giriş yöntemini yazar');
});

test('OIDC: bozuk jeton girişi açmaz; demo ve çalışan rolü ayarda reddedilir', async (t) => {
  const idp = await sahteIdp({ istemci: 'kalkan', kullanici: { email: 'a@firma.test', groups: ['G'] }, bozuk: 'aud' });
  t.after(idp.kapat);
  const s = await kurum(idp, { OIDC_ROLLER: 'G=uzman' });
  t.after(s.kapat);
  assert.match(await s.giris(), /oidc=hata$/);
  assert.equal(await s.oturum(), null);
  const ortak = { DATA_DIR: tmpdir(), APP_URL: 'http://127.0.0.1/', OIDC_ISSUER: idp.adres, OIDC_ISTEMCI: 'k', OIDC_SIRRI: 'sir-12345678' };
  assert.ok(loadConfig(ortak).errors.some((e) => e.includes('DEMO_MODE=false')));
  assert.ok(loadConfig({ ...ortak, DEMO_MODE: 'false', BILDIRIM_KODU: 'qrkodu1234', OIDC_ROLLER: 'Herkes=calisan' }).errors.some((e) => e.includes('giriş yapabilen bir rol değil')));
});

test('OIDC: kimlik sağlayıcıya ulaşılamazsa giriş ekranına iletiyle döner (500 değil)', async (t) => {
  const idp = await sahteIdp({ istemci: 'kalkan' });
  const s = await kurum(idp);
  t.after(s.kapat);
  await idp.kapat(); // sağlayıcı kapandı
  const r = await s.al('/api/giris/oidc');
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), /#\/giris\?oidc=hata$/);
});

test('OIDC: giriş bağlantısı başka tarayıcıda açılınca oturum açmaz (giriş CSRF\'i)', async (t) => {
  const idp = await sahteIdp({ istemci: 'kalkan', kullanici: { email: 'ayse.koc@firma.test', groups: ['G'] } });
  t.after(idp.kapat);
  const s = await kurum(idp, { OIDC_ROLLER: 'G=uzman' });
  t.after(s.kapat);
  // Saldırgan kendi hesabıyla girişi başlatır, dönüş adresini kullanmadan kurbana gönderir.
  const r1 = await s.al('/api/giris/oidc');
  assert.match(r1.headers.get('set-cookie'), /^oidc_state=[\w-]{32}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=600/);
  const donus = new URL((await fetch(r1.headers.get('location'), { redirect: 'manual' })).headers.get('location'));
  s.cikis(); // kurbanın tarayıcısı: çerez yok
  const r2 = await s.al(donus.pathname + donus.search);
  assert.match(r2.headers.get('location'), /oidc=hata$/);
  assert.equal(await s.oturum(), null);
});
