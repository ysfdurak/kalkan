// HTTP katmanı: /api (arayüz), /mcp (Claude, anahtarla), arayüz dosyaları. Kural içermez: isteği servise iletir,
// hatayı HTTP'ye çevirir, oturumu çözer, güvenlik başlıklarını ve sınırları uygular.
//
// Oturum:
//   Demo  : "kalkan_alan" çerezi ziyaretçinin kendi alanını, "kalkan_rol" çerezi seçtiği rolü taşır (rol seçimi demonun parçası).
//   Kurum : "kalkan_oturum" çerezi; veritabanında yalnız özeti durur. Giriş yapmadan yalnız ramak kala bildirilebilir
//           (QR'daki BILDIRIM_KODU ile) ve takip kodu sorgulanabilir.
import { createHash, createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { gercekIp, sinirAnahtari } from './gercek-ip.js';
import { KuralHatasi, servisOlustur, yeniYuklemeAnahtari } from './servis.js';
import { createMcpHandler } from './mcp.js';
import { alanYoneticisi } from './alanlar.js';
import { csv, csvGonder } from './csv.js';
import { OidcHatasi, STATE_CEREZI, adrestenState, oidcOlustur, rolBul } from './oidc.js';
import { kancaOlustur } from './kanca.js';
import { openStore } from './store.js';
import { FOTO_SINIRI, fotoTemizle } from './foto.js';
import { ICE_AKTAR_SINIRI } from './ice-aktar.js';
import { KISILER, ROLLER } from '../src/cekirdek/katalog.js';
import { anahtarBul, sunulanAnahtar } from './ortak-mcp.js';
import { statikSunucu } from './statik.js';
import { trGunu } from '../src/cekirdek/ortak-zaman.js';

const TURLER = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const GOVDE_SINIRI = 16 * 1024;
// Tek dış adres ortak ölçüm servisi; betiği yalnız resmî demo adresinde yüklenir (web/app.js). Dış yazı tipi yok.
const CSP = "default-src 'self'; script-src 'self' https://olcum.ysfdurak.com; style-src 'self'; img-src 'self' blob:; connect-src 'self' https://olcum.ysfdurak.com; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
const DEMO_KISI = { calisan: 'K-O01', amir: 'K-SKARA', uzman: 'K-ESAHIN', mudur: 'K-NBOZKURT' };

const SURUM = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

export function createApp({ config, log = () => {}, simdi = Date.now, fetchFn = globalThis.fetch }) {
  const BASLANGIC = simdi();
  const ozet = (v) => createHash('sha256').update(String(v)).digest();
  const mcpAnahtarlari = config.mcpAnahtarlari.map((a) => ({ kisi: a.kisi, ozet: ozet(a.anahtar) }));
  const appOrigin = new URL(config.appUrl).origin;
  const tuz = randomBytes(16).toString('hex'); // IP özeti için; yeniden başlatınca değişir (IP hiçbir yere yazılmaz)
  const alanlar = config.demo ? alanYoneticisi({ config, simdi, log }) : null;
  const kurumStore = config.demo ? null : openStore(join(config.dataDir, 'kalkan.db'));
  // Web kancası (KANCA_URL): bildirim ve DÖF olayları kurumun sistemine. Kişisel veri: bildiren gönderilmez.
  const kanca = kancaOlustur({ ...config.kanca, proje: 'kalkan', surum: SURUM, depo: kurumStore?.db, fetchFn, gunluk: log, simdi }); // kalıcı kuyruk: kurum veritabanında
  const fotoDir = join(config.dataDir, 'foto');
  if (!config.demo) mkdirSync(fotoDir, { recursive: true });
  /**
   * Özeti olmayan (eski sürümde yüklenmiş) fotoğraf: yeniden temizlenir (görüntünün sonuna eklenmiş konum/cihaz verisi silinir)
   * ve özeti yazılır. Biçimi bozuksa dosya olduğu gibi kalır, yalnız özeti yazılır.
   */
  function fotoTazele(f) {
    const tam = join(fotoDir, f.dosya);
    if (!existsSync(tam)) { kurumStore.run("UPDATE fotograf SET ozet = '' WHERE id = ?", f.id); return; }
    let veri = readFileSync(tam);
    try {
      const temiz = fotoTemizle(veri).veri;
      if (temiz.length !== veri.length) { writeFileSync(`${tam}.yeni`, temiz, { mode: 0o600 }); renameSync(`${tam}.yeni`, tam); }
      veri = temiz;
    } catch (err) { if (!(err instanceof KuralHatasi)) throw err; }
    kurumStore.run('UPDATE fotograf SET ozet = ? WHERE id = ?', ozet(veri).toString('hex'), f.id);
  }
  const servisler = new WeakMap();
  const servisAl = (store) => {
    let s = servisler.get(store);
    if (!s) servisler.set(store, (s = servisOlustur({ store, simdi, demo: config.demo, fotoTazele })));
    return s;
  };
  // MCP okuyucusu: anahtarın bağlı olduğu kişinin rolü (web oturumunun aynısı; kapsamı servis uygular). Bağsız anahtar
  // yalnız demoda (müdür gözü). Okuma yetkisi olmayan rol (çalışan) ve silinen kullanıcı reddedilir.
  const mcpOkuyucu = (kim) => {
    if (!kim) return config.demo ? { rol: 'mudur', kisi: 'mcp', ad: 'MCP' } : null;
    const k = config.demo ? KISILER.find((x) => x.kod.toLowerCase() === kim)
      : kurumStore.get('SELECT eposta, ad, rol, kisi FROM kullanici WHERE eposta = ?', kim);
    if (!k || !ROLLER[k.rol]?.yetki.includes('oku')) return null;
    return config.demo ? { rol: k.rol, kisi: k.kod, ad: k.ad } : { rol: k.rol, kisi: k.kisi || k.eposta, ad: k.ad, eposta: k.eposta };
  };
  const mcp = config.mcpEnabled ? createMcpHandler({ servis: () => servisAl(config.demo ? alanlar.vitrin() : kurumStore), demo: config.demo, log }) : null;

  // Arayüz dosyaları açılışta belleğe alınır (web/ ve bir alt klasör); yalnız bilinen türler (dizin gezme olmaz).
  const statikGonder = statikSunucu();
  const dosyalar = new Map();
  const yukle = (dizin, onek) => {
    for (const ad of readdirSync(dizin)) {
      const tam = join(dizin, ad);
      if (statSync(tam).isDirectory()) { if (!onek) yukle(tam, `/${ad}`); continue; }
      if (TURLER[extname(ad)]) dosyalar.set(`${onek}/${ad}`, { tur: TURLER[extname(ad)], icerik: readFileSync(tam) });
    }
  };
  yukle(config.webDir, '');
  // Kurum geri bildirimi (ysfdurak.com/sablonlar/geri-bildirim): index.html'deki <meta name="geri-bildirim"> etiketine
  // KALKAN_GERI_BILDIRIM_ADRES (data-adres: GitHub ve geliştirici adresi gizlenir) ya da KALKAN_GERI_BILDIRIM=kapali (data-kapali)
  // yazılır. Kurum hazır imajı kullandığı için ayar dosyadan değil ortamdan gelir.
  const anaSayfa = dosyalar.get('/index.html');
  if (anaSayfa) anaSayfa.icerik = Buffer.from(geriBildirimMeta(anaSayfa.icerik.toString('utf8'), config.geriBildirim));

  const ziyaretci = (req) => ozet(tuz + sinirAnahtari(gercekIp(req))).toString('base64url').slice(0, 22);
  // Geçici yük testi anahtarı (YUK_TESTI_ANAHTARI): yalnız tanımlıyken ve X-Yuk-Testi başlığı tutuyorsa istek
  // sınırlara girmez. Tek IP'den çok kullanıcıyı taklit eden test, korumayı değil kapasiteyi ölçebilsin diye.
  const yukOzet = config.yukTestiAnahtari ? ozet(config.yukTestiAnahtari) : null;
  const yukTestiMi = (req) => {
    const v = req.headers['x-yuk-testi'];
    return !!yukOzet && typeof v === 'string' && v.length > 0 && timingSafeEqual(ozet(v), yukOzet);
  };
  const testIstekleri = new WeakSet();
  const sayaclar = new Map();
  /** Basit pencere sayacı: anahtar başına pencerede en çok `sinir` istek. Yük testi isteği sayılmaz. */
  function sinirla(anahtar, sinir, pencere, req) {
    if (req && testIstekleri.has(req)) return true;
    const an = simdi();
    const k = sayaclar.get(anahtar);
    if (!k || an - k.bas > pencere) { sayaclar.set(anahtar, { bas: an, n: 1, pencere }); return true; }
    return ++k.n <= sinir;
  }

  /**
   * Girişsiz bildirim ve fotoğraf sınırı, üç kat. Aynı ağdan (tek dış IP) bütün saha gelir: bir kişinin çok göndermesi
   * başkasını susturmamalı. Cihaz sınırı o telefonu durdurur; ağ sınırı kötüye kullanımın toplamını keser. Tanınmayan istekler
   * (çerezsiz ya da çerezi son bir saatte alınmış) ağ payının en çok yarısını doldurabilir, kalanı tanınan telefonlara kalır;
   * yoksa her bildirimden önce yeni çerez alan tek kişi payı bitirir. Sınıra takılan bildirim telefonda bekler, kaybolmaz.
   * Yalnız başarılı gönderim sayılır (eksik form sınırdan yemez); sayaç bellektedir, kimlik ve IP yazılmaz.
   */
  const SAAT_MS = 3_600_000;
  const sayi = (anahtar) => { const k = sayaclar.get(anahtar); return k && simdi() - k.bas <= SAAT_MS ? k.n : 0; };
  function sahaSiniri(req, tur, cihaz, kim, cihazSinir, agSinir) {
    const payda = [[`${tur}:ag:${kim}`, agSinir]];
    if (cihaz?.no) payda.push([`${tur}:c:${cihaz.no}`, cihazSinir]);
    if (!cihaz?.tanidik) payda.push([`${tur}:yeni:${kim}`, Math.max(1, Math.floor(agSinir / 2))]);
    return {
      dolu: !testIstekleri.has(req) && payda.some(([a, s]) => sayi(a) >= s),
      say: () => { for (const [a, s] of payda) sinirla(a, s, SAAT_MS, req); },
      geriVer: () => { for (const [a] of payda) { const k = sayaclar.get(a); if (k?.n > 0 && !testIstekleri.has(req)) k.n--; } },
    };
  }
  // Cihaz çerezi (kurum): yalnız bu sınır için, rastgele ve imzalı; hiçbir kayda yazılmaz, bildirimle eşlenmez.
  const cihazImza = (no) => createHmac('sha256', tuz).update(no).digest('base64url').slice(0, 22);
  const cihazYaz = () => { const no = `${randomBytes(12).toString('base64url')}-${simdi().toString(36)}`; return `${no}.${cihazImza(no)}`; };
  const cihazOku = (v) => {
    const [no, imza] = String(v || '').split('.');
    if (!/^[A-Za-z0-9_-]{16}-[0-9a-z]{6,10}$/.test(no) || imza !== cihazImza(no)) return null;
    return { no, tanidik: simdi() - parseInt(no.slice(17), 36) > SAAT_MS };
  };

  /**
   * Yalnız BAŞARISIZ girişi sayan IP sınırı. Kurumda yöneticiler aynı dış IP'den (NAT) gelebilir; başarılı girişleri
   * de saymak sabah herkesin girdiği saatte kilitliyordu. Kaba kuvvet koruması yanlış tahmin sayısıdır.
   * Yük testi isteği de sayılır: tek IP'den 1000 sanal kullanıcı NAT arkasındaki bir şirketi taklit eder (4 Aralık 2026).
   */
  const hatalar = new Map();
  const ANONIM_KANCA_DILIMI = 15 * 60_000;   // anonim ramak kalanın kanca dilimi (amire gösterilen yuvarlama ile aynı)
  const GIRIS_HESAP_SINIRI = 10, GIRIS_AG_SINIRI = 100;   // 15 dakikada yanlış parola (karar 19 Aralık 2026)
  const hataDolu = (anahtar, sinir, pencere) => {
    const k = hatalar.get(anahtar);
    return !!k && simdi() - k.bas <= pencere && k.n >= sinir;
  };
  const hataSay = (anahtar, pencere) => {
    const an = simdi(), k = hatalar.get(anahtar);
    if (!k || an - k.bas > pencere) hatalar.set(anahtar, { bas: an, n: 1, pencere });
    else k.n++;
  };
  /** Şu an kilitli kurum hesapları (yalnız var olan kullanıcılar; olmayan e-postaya denemeler listelenmez). */
  const kilitliHesaplar = () => {
    const sonuc = [];
    for (const [anahtar, v] of hatalar) {
      if (!anahtar.startsWith('giris-hesap:') || !hataDolu(anahtar, GIRIS_HESAP_SINIRI, 15 * 60_000)) continue;
      const k = kurumStore?.get('SELECT eposta, ad, rol FROM kullanici WHERE eposta = ?', anahtar.slice(12));
      if (k) sonuc.push({ eposta: k.eposta, ad: k.ad, rol: k.rol, rolAd: ROLLER[k.rol]?.ad ?? k.rol, deneme: v.n, bitis: v.bas + 15 * 60_000 });
    }
    return sonuc.sort((a, b) => a.bitis - b.bitis);
  };

  function basliklar(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    // Kamera: kurumda telefondan fotoğraf çekmek için yalnız kendi alan adına izin.
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Content-Security-Policy', CSP);
    if (config.guvenli) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  function json(res, durum, veri) {
    res.statusCode = durum;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(veri));
  }
  const coz = (v) => { try { return decodeURIComponent(v); } catch { return ''; } };   // bozuk çerez yok sayılır, 500 vermez
  const cerezler = (req) => Object.fromEntries(String(req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p.length === 2 && p[0]).map(([k, v]) => [k, coz(v)]));
  function cerezYaz(res, ad, deger, saniye) {
    const parca = [`${ad}=${encodeURIComponent(deger)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${saniye}`];
    if (config.guvenli) parca.push('Secure');
    const onceki = res.getHeader('Set-Cookie');
    res.setHeader('Set-Cookie', [...(Array.isArray(onceki) ? onceki : onceki ? [onceki] : []), parca.join('; ')]);
  }

  function govdeOku(req, sinir) {
    return new Promise((resolve, reject) => {
      if (Number(req.headers['content-length'] || 0) > sinir) { req.resume(); return reject(new KuralHatasi('İstek çok büyük.', { durum: 413 })); }
      let boyut = 0;
      const parcalar = [];
      req.on('data', (p) => {
        boyut += p.length;
        if (boyut > sinir) { reject(new KuralHatasi('İstek çok büyük.', { durum: 413 })); req.destroy(); } else parcalar.push(p);
      });
      req.on('end', () => resolve(Buffer.concat(parcalar)));
      req.on('error', reject);
      req.on('close', () => reject(new KuralHatasi('Yükleme yarıda kesildi.')));   // tamamlanmışsa etkisizdir
    });
  }
  async function readJson(req) {
    const metin = (await govdeOku(req, GOVDE_SINIRI)).toString('utf8');
    try {
      // NUL karakteri SQLite'a yazılırken metni orada keser ("abc\u0000defghijk" → "abc"): uzunluk denetiminden geçen metin
      // sessizce kısalıyordu (tur 2, 19 Aralık 2026). Gövdedeki her metinden atılır; denetimler temiz metne uygulanır.
      const veri = metin ? JSON.parse(metin, (_k, v) => (typeof v === 'string' ? v.replaceAll('\u0000', '') : v)) : {};
      if (!veri || typeof veri !== 'object' || Array.isArray(veri)) throw new Error('nesne değil');
      return veri;
    } catch {
      throw new KuralHatasi('İstek gövdesi geçerli JSON nesnesi olmalı.');
    }
  }

  // --- Parola (kurum) ------------------------------------------------------------------
  const parolaOzeti = (parola) => {
    const tuzP = randomBytes(16);
    return `scrypt$${tuzP.toString('base64url')}$${scryptSync(parola, tuzP, 64).toString('base64url')}`; // olay-dongusu-izinli: yalnız parola konurken (seyrek); doğrulama await scrypt
  };
  // Arka iş parçacığında (yük testi, Aralık 2026: kurum kipinde 1000 girişte scryptSync olay döngüsünü kilitliyordu)
  const parolaDogru = async (parola, kayit) => {
    const [, t, h] = String(kayit).split('$');
    if (!t || !h) return false;
    const beklenen = Buffer.from(h, 'base64url');
    const gelen = await new Promise((ok, hata) => scrypt(String(parola), Buffer.from(t, 'base64url'), 64, (err, k) => (err ? hata(err) : ok(k))));
    return beklenen.length === gelen.length && timingSafeEqual(beklenen, gelen);
  };

  const ROL_ANASAYFA = { amir: '/bugun', uzman: '/masa', mudur: '/pano' }; // web/app.js ile aynı
  const oidc = config.oidc?.acik
    ? oidcOlustur({ issuer: config.oidc.issuer, istemci: config.oidc.istemci, sir: config.oidc.sir, grupAlani: config.oidc.grupAlani, donusUrl: `${config.appUrl}api/giris/oidc/donus`, fetchFn, simdi })
    : null;

  /** Kurum oturumu açar (parola ya da OIDC sonrası): çerez + denetim kaydı. */
  function oturumAc(res, k, yontem) {
    const token = randomBytes(32).toString('base64url');
    // Tek işlem: üç ayrı yazma, vardiya başında yüzlerce girişte üç ayrı diske eşitleme (fsync) demekti; süresi geçmiş
    // oturum silme oturum_bitis dizininden (gece yük testi, 19 Aralık 2026).
    kurumStore.islem(() => {
      kurumStore.run('DELETE FROM oturum WHERE bitis < ?', simdi());
      kurumStore.run('INSERT INTO oturum (ozet, eposta, bitis) VALUES (?, ?, ?)', ozet(token).toString('hex'), k.eposta, simdi() + config.oturumSaat * 3_600_000);
      kurumStore.denetim(k.kisi || k.eposta, 'giris', null, yontem === 'oidc' ? { yontem } : null, simdi());
    });
    cerezYaz(res, 'kalkan_oturum', token, config.oturumSaat * 3600);
  }

  const SAHTE_OZET = parolaOzeti(randomBytes(12).toString('hex')); // olmayan kullanıcıda da bir scrypt harcanır

  /** İsteğin bağlamı: hangi alan (store) ve kim (oturum). */
  function baglam(req, res) {
    const c = cerezler(req);
    if (config.demo) {
      const store = alanlar.ac(c.kalkan_alan, res); // yanıt bitene kadar alan kapanmaz
      if (!store) return { store: null, oturum: null };
      const rol = ROLLER[c.kalkan_rol] ? c.kalkan_rol : 'uzman';
      const kisi = KISILER.find((k) => k.kod === DEMO_KISI[rol]);
      return { store, oturum: { rol, kisi: kisi.kod, ad: kisi.ad, demo: true } };
    }
    const token = c.kalkan_oturum;
    if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
      const o = kurumStore.get('SELECT o.eposta, o.bitis, k.ad, k.rol, k.kisi FROM oturum o JOIN kullanici k ON k.eposta = o.eposta WHERE o.ozet = ?', ozet(token).toString('hex'));
      if (o && o.bitis > simdi()) return { store: kurumStore, oturum: { rol: o.rol, kisi: o.kisi || o.eposta, ad: o.ad, eposta: o.eposta } };
    }
    return { store: kurumStore, oturum: null };
  }

  async function api(req, res, path, sorgu) {
    const yontem = req.method;
    if (yontem !== 'GET' && yontem !== 'HEAD') {
      // Başka bir siteden gelen form ya da fetch reddedilir (çerezler SameSite=Lax; bu ikinci katman).
      const origin = req.headers.origin;
      if (origin && origin !== appOrigin) return json(res, 403, { hata: 'İstek kaynağı reddedildi.' });
      if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) return json(res, 403, { hata: 'İstek kaynağı reddedildi.' });
    }
    const kim = ziyaretci(req);
    const { store, oturum } = baglam(req, res);
    const q = Object.fromEntries(sorgu);

    // --- Alan ve oturum gerektirmeyenler ---------------------------------------
    // Demoda cihazın yerine ziyaretçinin kendi alanı geçer.
    const cihaz = config.demo ? (store ? { no: cerezler(req).kalkan_alan, tanidik: true } : null) : cihazOku(cerezler(req).kalkan_cihaz);
    if (path === '/api/oturum' && yontem === 'GET') {
      if (!config.demo && !cihaz) cerezYaz(res, 'kalkan_cihaz', cihazYaz(), 7 * 86_400);
      return json(res, 200, { demo: config.demo, alan: !!store && config.demo, oidc: oidc ? { dugme: config.oidc.dugmeMetni } : null, oturum: oturum && { kisi: oturum.eposta ?? oturum.kisi, rol: oturum.rol, ad: oturum.ad, rolAd: ROLLER[oturum.rol].ad } });
    }
    if (path === '/api/demo' && yontem === 'POST') {
      if (!config.demo) return json(res, 404, { hata: 'Bulunamadı.' });
      // Yük testinde her alan ayrı sayılır (IP başına saatlik alan sınırı ölçümü bozmasın); toplam alan sınırı (DEMO_MAX) yine geçerli.
      const id = alanlar.olustur(testIstekleri.has(req) ? `yuk:${randomBytes(8).toString('hex')}` : kim);
      cerezYaz(res, 'kalkan_alan', id, config.demoSaat * 3600);
      return json(res, 201, { tamam: true, saat: config.demoSaat });
    }
    if (path === '/api/giris' && yontem === 'POST') {
      if (config.demo) return json(res, 404, { hata: 'Bulunamadı.' });
      // Hesap başına 10, ağ (IP) başına 100 yanlış / 15 dk (karar 19 Aralık 2026, C). Depoda herkes aynı dış IP'den çıkar:
      // IP sınırı 10 iken kötü niyetli biri 10 denemeyle bütün amir ve uzmanları 15 dakika dışarıda bırakabiliyordu. Kaba
      // kuvveti hesap sınırı durdurur; IP sınırı yalnız toplu taramaya (çok hesaba püskürtme) karşıdır. Hesap kilitlenince
      // ileti bunu söyler ve (hesap varsa) denetim kaydına bir satır yazılır: uzman, kimin hesabına deneme yapıldığını görür.
      // Ek karar (19 Aralık 2026, "kişi başı kilit" tam): ağ sınırı dolduğunda DOĞRU parola yine girer; yalnız yanlış parola
      // 429 alır. Ağ kilidindeki yanlışlar da hesap sayacına yazılır: yoksa ağ kilidi altında "429 = yanlış, 200 = doğru"
      // farkı sınırsız tahmin olurdu. Hesap kilidini İSG uzmanı Ayarlar'dan açar (POST /api/kilitler/ac, denetime yazılır).
      // Parola özeti arka planda hesaplandığı için sınır doğrulamadan SONRA bir daha sorulur: aynı anda gönderilen onlarca
      // denemenin hepsi ilk soruda sayacı boş görüyordu (güvenlik turu, 17 Aralık 2026).
      const g = await readJson(req);
      const eposta = String(g.eposta || '').trim().toLowerCase().slice(0, 254);
      const hesap = `giris-hesap:${eposta}`;
      const PENCERE = 15 * 60_000;
      const hesapDolu = () => hataDolu(hesap, GIRIS_HESAP_SINIRI, PENCERE);
      const agDolu = () => hataDolu(`giris:${kim}`, GIRIS_AG_SINIRI, PENCERE);
      const cokDeneme = (neden) => json(res, 429, neden === 'hesap'
        ? { hata: 'Bu hesap için çok fazla yanlış parola denendi; hesap 15 dakika kilitli. Sen denemediysen İSG uzmanına haber ver; uzman kilidi Ayarlar\'dan açabilir.', kod: 'hesap_kilitli' }
        : { hata: 'Bu ağdan çok fazla yanlış deneme yapıldı. Doğru parolayla girebilirsin; yanlış denemeler 15 dakika sayılır.', kod: 'ag_kilitli' });
      if (hesapDolu()) return cokDeneme('hesap');
      const k = kurumStore.get('SELECT * FROM kullanici WHERE eposta = ?', eposta);
      // Kullanıcı yoksa da aynı süreyi harca (var olan e-postaları zamanlamayla ayırt etmek zorlaşsın).
      const dogru = k ? await parolaDogru(g.parola, k.parola) : (await parolaDogru(String(g.parola), SAHTE_OZET), false);
      if (hesapDolu()) return cokDeneme('hesap');
      if (!dogru) {
        const agKilitli = agDolu();
        hataSay(`giris:${kim}`, PENCERE); hataSay(hesap, PENCERE);
        // Kilit bu denemeyle başladıysa bir kez denetime yazılır (yalnız var olan hesap: olmayan e-postalar kaydı doldurmasın).
        if (k && hatalar.get(hesap)?.n === GIRIS_HESAP_SINIRI) kurumStore.denetim('sistem', 'hesap_kilitlendi', k.eposta, { deneme: GIRIS_HESAP_SINIRI, dakika: 15 }, simdi());
        if (agKilitli) return cokDeneme('ag');
        return json(res, 401, { hata: 'E-posta ya da parola hatalı.' });
      }
      oturumAc(res, k, 'parola');
      return json(res, 200, { tamam: true });
    }
    // Kurum hesabıyla giriş (OIDC). Rol: OIDC_ROLLER eşlemesi varsa gruplardan (kullanıcı ilk girişte açılır, rolü her
    // girişte gruptan güncellenir); yoksa yalnız önceden eklenmiş kullanıcı girer ve rolü Kalkan'daki kayıttır.
    if (path === '/api/giris/oidc' && yontem === 'GET') {
      if (!oidc) return json(res, 404, { hata: 'Bulunamadı.' });
      if (!sinirla(`giris:${kim}`, 30, 15 * 60_000, req)) return json(res, 429, { hata: 'Çok fazla deneme. 15 dakika sonra tekrar deneyin.' });
      let hedef;
      try {
        hedef = await oidc.baslat();
        cerezYaz(res, STATE_CEREZI, adrestenState(hedef), 600); // dönüş yalnız bu tarayıcıdan kabul edilir
      } catch (err) {
        if (!(err instanceof OidcHatasi) && err?.name !== 'TimeoutError' && !(err instanceof TypeError)) throw err;
        log(`OIDC: kimlik sağlayıcıya ulaşılamadı: ${err.message}`);
        hedef = `${config.appUrl}#/giris?oidc=hata`;
      }
      res.writeHead(302, { location: hedef, 'cache-control': 'no-store' });
      return res.end();
    }
    if (path === '/api/giris/oidc/donus' && yontem === 'GET') {
      if (!oidc) return json(res, 404, { hata: 'Bulunamadı.' });
      const geri = (kod) => { res.writeHead(302, { location: `${config.appUrl}#/giris?oidc=${kod}`, 'cache-control': 'no-store' }); res.end(); };
      let kimlik;
      cerezYaz(res, STATE_CEREZI, '', 0); // tek kullanımlık
      try {
        kimlik = await oidc.tamamla(Object.fromEntries(new URL(req.url, 'http://x').searchParams), cerezler(req)[STATE_CEREZI]);
      } catch (err) {
        if (!(err instanceof OidcHatasi)) throw err;
        log(`OIDC girişi tamamlanamadı: ${err.message}`);
        return geri('hata');
      }
      const rol = rolBul(kimlik.gruplar, config.oidc.esleme);
      let k = kurumStore.get('SELECT * FROM kullanici WHERE eposta = ?', kimlik.eposta);
      if (rol && (!k || k.rol !== rol)) {
        kurumStore.run(`INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, 'oidc', ?)
          ON CONFLICT(eposta) DO UPDATE SET rol = excluded.rol`, kimlik.eposta, kimlik.ad, rol, kimlik.eposta, simdi());
        kurumStore.denetim('oidc', k ? 'kullanici_rolu' : 'kullanici_eklendi', kimlik.eposta, { rol, kaynak: 'kurum grubu' }, simdi());
        k = kurumStore.get('SELECT * FROM kullanici WHERE eposta = ?', kimlik.eposta);
      }
      if (!k || (config.oidc.esleme.length && !rol)) {
        log(`OIDC: ${kimlik.eposta} için Kalkan'da hesap ya da rol yok.`);
        return geri('yetki');
      }
      oturumAc(res, k, 'oidc');
      res.writeHead(302, { location: `${config.appUrl}#${ROL_ANASAYFA[k.rol] ?? '/'}`, 'cache-control': 'no-store' });
      return res.end();
    }
    if (path === '/api/cikis' && yontem === 'POST') {
      const token = cerezler(req).kalkan_oturum;
      if (!config.demo && token) kurumStore.run('DELETE FROM oturum WHERE ozet = ?', ozet(token).toString('hex'));
      cerezYaz(res, config.demo ? 'kalkan_rol' : 'kalkan_oturum', '', 0);
      return json(res, 200, { tamam: true });
    }
    if (!store) return json(res, 401, { hata: 'Deneme alanın yok ya da süresi doldu. Ana sayfadan yeni bir alan aç.', kod: 'alan_yok' });
    const servis = servisAl(store);

    if (path === '/api/rol' && yontem === 'POST') {
      if (!config.demo) return json(res, 404, { hata: 'Bulunamadı.' });
      const { rol } = await readJson(req);
      if (!ROLLER[rol]) throw new KuralHatasi('Bilinmeyen rol.');
      cerezYaz(res, 'kalkan_rol', rol, config.demoSaat * 3600);
      return json(res, 200, { rol, ad: ROLLER[rol].ad });
    }
    if (path === '/api/katalog' && yontem === 'GET') return json(res, 200, servis.katalog());
    const takip = /^\/api\/takip\/([A-Za-z0-9-]{1,20})$/.exec(path);
    if (takip && yontem === 'GET') {
      if (!sinirla(`takip:${kim}`, 30, 60_000, req)) return json(res, 429, { hata: 'Çok hızlı sorgu.' });
      return json(res, 200, servis.takip(takip[1]));
    }
    if (path === '/api/bildirim' && yontem === 'POST') {
      const g = await readJson(req);
      if (!oturum && !config.demo && String(g.kod || '') !== config.bildirimKodu) {
        return json(res, 403, { hata: 'Bildirim bağlantısı geçersiz. Sahadaki QR kodu okutun.', kod: 'bildirim_kodu' });
      }
      const tekrar = servis.bildirimTekrari(g.istemciId);   // kaydedilmiş ama yanıtı kaybolmuş bildirim sınıra takılmaz
      if (tekrar) return json(res, 201, tekrar);
      const sinir = !oturum?.rol || oturum.rol === 'calisan' ? sahaSiniri(req, 'bildirim', cihaz, kim, config.saatlikBildirim, config.saatlikBildirimAg) : null;
      if (sinir?.dolu) return json(res, 429, { hata: 'Bu saat içinde çok sayıda bildirim gönderildi. Acil bir durumsa amirine hemen haber ver.', kod: 'sinir' });
      const r = servis.bildirimEkle(oturum, g);
      if (!r.tekrar) sinir?.say();
      // Anonim ramak kala (ad yazılmamış) kancaya 15 dakikalık dilimin sonunda, o dilimin öteki anonim bildirimleriyle birlikte
      // gider (karar 19 Aralık 2026): anında gönderim, alıcı sistemde (ör. amirlerin okuduğu kanal) tam saati verirdi ve amire
      // gösterilen 15 dakikalık yuvarlamayı delerdi. Adlı bildirim ve bulgu bugünkü gibi hemen gider.
      if (!r.tekrar) {
        const anonim = r.tur === 'ramak_kala' && !store.get('SELECT bildiren FROM bildirim WHERE id = ?', r.id)?.bildiren;
        kanca.gonder('bildirim_alindi', { id: r.id, takip: r.takip, tur: r.tur, kategori: g.kategori, bolge: g.bolge }, anonim ? { dilimMs: ANONIM_KANCA_DILIMI } : undefined);
      }
      return json(res, 201, r);
    }
    if (path === '/api/fotograf' && yontem === 'POST') {
      if (config.demo) throw new KuralHatasi('Demoda gerçek fotoğraf yüklenmez; hazır sahne görsellerinden seçin.');
      if (!oturum && String(sorgu.get('kod') || '') !== config.bildirimKodu) return json(res, 403, { hata: 'Yükleme bağlantısı geçersiz.', kod: 'bildirim_kodu' });
      // Bildirim başına en çok 3 fotoğraf: fotoğraf sınırı bildirim sınırından önce dolup bildirimi düşürmesin.
      const sinir = sahaSiniri(req, 'foto', oturum ? { no: `k:${oturum.kisi}`, tanidik: true } : cihaz, kim, Math.max(30, config.saatlikBildirim * 3), config.saatlikBildirimAg * 3);
      if (sinir.dolu) return json(res, 429, { hata: 'Bu saat içinde çok sayıda fotoğraf yüklendi. Acil bir durumsa fotoğrafsız bildir ya da amirine haber ver.', kod: 'sinir' });
      // Yer gövde okunmadan ayrılır (aynı anda başlayan yüklemeler sınırı aşmasın), yükleme tutmazsa geri verilir.
      sinir.say();
      let temiz;
      try { temiz = fotoTemizle(await govdeOku(req, FOTO_SINIRI)); } catch (err) { sinir.geriVer(); throw err; }
      const { tur, veri } = temiz;
      // Sıralı numara yüklemede değil kayda bağlanırken verilir (anonim ramak kala FA-, adlılar F-; karar 19 Aralık 2026):
      // yükleme anında bildirimin anonim olacağı bilinmez. Geçici anahtar rastgeledir; başkasının yüklemesi tahmin edilemez.
      const id = yeniYuklemeAnahtari();
      writeFileSync(join(fotoDir, `${id}.${tur}`), veri, { mode: 0o600 });
      store.run("INSERT INTO fotograf (id, sahip_tur, sahip_id, asama, sahne, dosya, tarih, yukleyen, ozet) VALUES (?, 'bekleyen', 'bekleyen', 'kanit', NULL, ?, ?, ?, ?)", id, `${id}.${tur}`, simdi(), oturum?.kisi ?? null, ozet(veri).toString('hex'));
      return json(res, 201, { id });
    }

    // --- Oturum gerektirenler (rol denetimi serviste) -------------------------
    if (!oturum) return json(res, 401, { hata: 'Giriş yapmalısınız.', kod: 'giris' });
    // Sayfa başka hesapla açıldıysa (öteki sekmede çıkılıp yeniden girildi) işlem şimdiki kişinin adına yazılmaz. Başlığı
    // göndermeyen istemci (önbellekteki eski sayfa, CSV bağlantısı) eskisi gibi çalışır. Demoda hesap yok, rol seçilir: denetlenmez.
    const sayfaninHesabi = req.headers['x-hesap'];
    if (!config.demo && sayfaninHesabi && coz(sayfaninHesabi) !== (oturum.eposta ?? oturum.kisi)) {
      return json(res, 409, { hata: `Bu sekme başka bir hesapla açıldı; tarayıcıda şu an ${oturum.ad} oturumu var. Kaydedilmedi: yazdığını kopyalayıp sayfayı yenile.`, kod: 'hesap_degisti' });
    }
    // Kilitli hesaplar (ek karar 19 Aralık 2026): İSG uzmanı (Ayarlar yetkisi) yanlış parola kilidini görür ve açar; açma
    // denetim kaydına yazılır. Operasyon yöneticisi ve müdür açamaz (hesap yönetimi uzmanda); kimse kendi kilidini açamaz.
    if (path === '/api/kilitler' || path === '/api/kilitler/ac') {
      if (config.demo) return json(res, 404, { hata: 'Bulunamadı.' });
      if (!ROLLER[oturum.rol]?.yetki.includes('ayar')) return json(res, 403, { hata: 'Hesap kilidini yalnız İSG uzmanı açar.', kod: 'yetki' });
      if (path === '/api/kilitler' && yontem === 'GET') return json(res, 200, { kilitler: kilitliHesaplar() });
      if (path === '/api/kilitler/ac' && yontem === 'POST') {
        const g = await readJson(req);
        const eposta = String(g.eposta || '').trim().toLowerCase().slice(0, 254);
        if (eposta === oturum.eposta) return json(res, 403, { hata: 'Kendi hesabının kilidini açamazsın; başka bir İSG uzmanı açar ya da 15 dakika bekle.', kod: 'kendi' });
        const kilit = kilitliHesaplar().find((x) => x.eposta === eposta);
        if (!kilit) return json(res, 404, { hata: 'Bu hesap kilitli değil (süresi dolmuş ya da başka biri açmış olabilir).', kod: 'kilitli_degil' });
        hatalar.delete(`giris-hesap:${eposta}`);
        kurumStore.denetim(oturum.eposta, 'hesap_kilidi_acildi', eposta, { deneme: kilit.deneme }, simdi());
        return json(res, 200, { tamam: true, eposta });
      }
      return json(res, 405, { hata: 'Yöntem desteklenmiyor.' });
    }
    const foto = /^\/api\/fotograf\/(FA?-\d{5,9})$/.exec(path);   // adlı F-, anonim ramak kala FA- (bağlanmamış FG- okunmaz)
    if (foto && yontem === 'GET') {
      const f = store.get("SELECT dosya, sahip_tur, sahip_id FROM fotograf WHERE id = ? AND dosya IS NOT NULL AND sahip_tur != 'bekleyen'", foto[1]);
      if (!f || !servis.fotografGorur(oturum, f) || !existsSync(join(fotoDir, f.dosya))) return json(res, 404, { hata: 'Bulunamadı.' });
      res.statusCode = 200;
      res.setHeader('Content-Type', f.dosya.endsWith('.png') ? 'image/png' : 'image/jpeg');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      return res.end(readFileSync(join(fotoDir, f.dosya)));
    }
    // Kurumun bölge ve ekipman listesi: şablon (CSV) ve içe aktarma (ham dosya gövdesi; CSV ya da .xlsx). Yetki serviste.
    const liste = /^\/api\/katalog\/(bolgeler|varliklar)$/.exec(path);
    if (liste && yontem === 'POST') return json(res, 200, servis.listeIceAktar(oturum, liste[1], await govdeOku(req, ICE_AKTAR_SINIRI)));
    const sablonYolu = /^\/api\/katalog\/sablon\/(bolgeler|varliklar)\.csv$/.exec(path);
    if (sablonYolu && yontem === 'GET') {
      const { basliklar, satirlar } = servis.listeSablonu(sablonYolu[1]);
      return csvGonder(res, `kalkan-${sablonYolu[1] === 'bolgeler' ? 'bolge' : 'ekipman'}-sablonu.csv`, csv(basliklar, satirlar));
    }
    if (yontem === 'GET' || yontem === 'HEAD') {
      if (path === '/api/pano') return json(res, 200, servis.pano(oturum));
      if (path === '/api/harita') return json(res, 200, servis.harita(oturum));
      if (path === '/api/bildirimler') return json(res, 200, servis.bildirimler(oturum, q));
      if (path === '/api/riskler') return json(res, 200, servis.riskler(oturum));
      if (path === '/api/dof') return json(res, 200, servis.doflar(oturum, q));
      // Excel'de açılan dışa aktarma (formül önlemli CSV; sablonlar/kurum-paketi/node/csv.js)
      if (path === '/api/disa/riskler.csv' || path === '/api/disa/dof.csv') {
        const { basliklar, satirlar } = path.endsWith('riskler.csv') ? servis.disaRiskler(oturum, q) : servis.disaDoflar(oturum, q);
        const gun = trGunu(simdi());
        return csvGonder(res, `kalkan-${path.endsWith('riskler.csv') ? 'risk-kaydi' : 'dof'}-${gun}.csv`, csv(basliklar, satirlar));
      }
      if (path === '/api/kontroller') return json(res, 200, servis.kontroller(oturum));
      if (path === '/api/duzeltmeler') return json(res, 200, servis.duzeltmeler(oturum));
      if (path === '/api/denetim') return json(res, 200, servis.denetimKaydi(oturum, q));
      if (path === '/api/ayarlar') return json(res, 200, servis.ayarlar(oturum));
      let m;
      if ((m = /^\/api\/riskler\/(R-\d{2,9})$/.exec(path))) return json(res, 200, servis.riskDetay(oturum, m[1]));
      if ((m = /^\/api\/dof\/(D-\d{3,9})$/.exec(path))) return json(res, 200, servis.dofDetay(oturum, m[1]));
      return json(res, 404, { hata: 'Bulunamadı.' });
    }
    if (yontem !== 'POST') return json(res, 405, { hata: 'Yöntem desteklenmiyor.' });
    const g = await readJson(req);
    let m;
    if ((m = /^\/api\/bildirimler\/([AB]-\d{4,9})\/isle$/.exec(path))) return json(res, 200, servis.bildirimIsle(oturum, m[1], g));
    if ((m = /^\/api\/bildirimler\/([AB]-\d{4,9})\/geri-al$/.exec(path))) return json(res, 200, servis.bildirimGeriAl(oturum, m[1], g));
    if ((m = /^\/api\/kontroller\/(K-\d{4,9})\/duzelt$/.exec(path))) return json(res, 200, servis.kontrolDuzelt(oturum, m[1], g));
    if (path === '/api/riskler') return json(res, 201, servis.riskEkle(oturum, g));
    if ((m = /^\/api\/riskler\/(R-\d{2,9})\/puan$/.exec(path))) return json(res, 200, servis.puanGuncelle(oturum, m[1], g));
    if ((m = /^\/api\/riskler\/(R-\d{2,9})\/gozden$/.exec(path))) return json(res, 200, servis.gozdenGecir(oturum, m[1], g));
    if ((m = /^\/api\/riskler\/(R-\d{2,9})\/duzelt$/.exec(path))) return json(res, 200, servis.riskDuzelt(oturum, m[1], g));
    if ((m = /^\/api\/riskler\/(R-\d{2,9})\/gecerlilik$/.exec(path))) return json(res, 200, servis.riskGecerlilik(oturum, m[1], g));
    if (path === '/api/dof') {
      const r = servis.dofAc(oturum, g);
      if (!r.tekrar) kanca.gonder('dof_acildi', { id: r.id, risk: String(g.risk), onlemTuru: g.onlemTuru ?? null, sorumlu: g.sorumlu ?? null, termin: g.termin ?? null });
      return json(res, 201, r);
    }
    if ((m = /^\/api\/dof\/(D-\d{3,9})\/durum$/.exec(path))) return json(res, 200, servis.dofDurum(oturum, m[1], g));
    if ((m = /^\/api\/dof\/(D-\d{3,9})\/sorumlu$/.exec(path))) {
      const r = servis.dofSorumlu(oturum, m[1], g);
      kanca.gonder('dof_sorumlu_degisti', { id: r.id, sorumlu: r.sorumlu, eski: r.eski });
      return json(res, 200, r);
    }
    if ((m = /^\/api\/dof\/(D-\d{3,9})\/termin$/.exec(path))) return json(res, 200, servis.dofTermin(oturum, m[1], g));
    if ((m = /^\/api\/dof\/(D-\d{3,9})\/iptal$/.exec(path))) return json(res, 200, servis.dofIptal(oturum, m[1], g));
    if (path === '/api/kontroller/ekipman') return json(res, 200, servis.varlikDurumDegistir(oturum, g));
    if ((m = /^\/api\/dof\/(D-\d{3,9})\/kalicilik$/.exec(path))) return json(res, 200, servis.kalicilik(oturum, m[1], g));
    if (path === '/api/kontroller') return json(res, 201, servis.kontrolEkle(oturum, g));
    // Ayarlar (İSG uzmanı; rol denetimi serviste): eşikler, Fine-Kinney etiket tablosu, kurum (NACE, RD tarihi)
    if (path === '/api/ayarlar') return json(res, 200, servis.ayarKaydet(oturum, g));
    if (path === '/api/ayarlar/sifirla') return json(res, 200, servis.ayarSifirla(oturum, g));
    if (path === '/api/olcek') return json(res, 200, servis.olcekKaydet(oturum, g));
    if (path === '/api/olcek/goruldu') return json(res, 200, servis.olcekGecisiGoruldu(oturum));
    if (path === '/api/kurum') return json(res, 200, servis.kurumKaydet(oturum, g));
    return json(res, 404, { hata: 'Bulunamadı.' });
  }

  async function handle(req, res) {
    basliklar(res);
    let url;
    try {
      url = new URL(req.url, 'http://x');
      decodeURIComponent(url.pathname);
    } catch {
      return json(res, 400, { hata: 'Geçersiz adres.' });
    }
    const path = url.pathname;
    try {
      // İzleme (Uptime Kuma vb.): sürüm ve çalışma süresi; süre küçülürse sunucu yeniden başlamıştır. Sürüm GitHub'da zaten açık.
      if (path === '/healthz') return json(res, 200, { ok: true, surum: SURUM, calismaSn: Math.round((simdi() - BASLANGIC) / 1000) });
      if (yukTestiMi(req)) testIstekleri.add(req);
      // Bellekten sunulan arayüz dosyaları (index.html, app.js, geri-bildirim.js…) genel sınıra girmez: ucuzdur ve her
      // sayfa açılışında birkaç tane birden gelir; sınır API'yi korur. 15 Aralık 2026: geri-bildirim.js sayfa başına bir
      // istek ekledi; Nabız'da aynı sınır duman testinde 429 verdi, kurumda tek NAT IP'sini paylaşan ekip için de geçerli.
      const statikDosya = (req.method === 'GET' || req.method === 'HEAD') && dosyalar.has(path === '/' ? '/index.html' : path);
      if (!statikDosya && !sinirla(`genel:${ziyaretci(req)}`, config.dakikalikIstek, 60_000, req)) {
        res.setHeader('Retry-After', '60');
        return json(res, 429, { hata: 'Çok hızlı istek gönderiyorsun. Bir dakika sonra tekrar dene.' });
      }
      if (path === '/mcp' || path.startsWith('/mcp/')) {
        if (!mcp) return json(res, 404, { hata: 'MCP kapısı bu kurulumda kapalı.' });
        const eslesen = anahtarBul(sunulanAnahtar(req, path), mcpAnahtarlari);
        if (!eslesen) return json(res, 401, { hata: 'Geçerli bir MCP erişim anahtarı gerekli.' });
        if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return json(res, 405, { hata: 'Yöntem desteklenmiyor.' }); }
        const okuyucu = mcpOkuyucu(eslesen.kisi);
        if (!okuyucu) return json(res, 403, { hata: 'Bu MCP anahtarının bağlı olduğu kullanıcı yok ya da okuma yetkisi yok (çalışan rolü).' });
        return await mcp.handle(req, res, await readJson(req), okuyucu);
      }
      if (path.startsWith('/api/')) return await api(req, res, path, url.searchParams);
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { hata: 'Yöntem desteklenmiyor.' });
      const dosya = dosyalar.get(path === '/' ? '/index.html' : path);
      if (!dosya) return json(res, 404, { hata: 'Bulunamadı.' });
      res.statusCode = 200;
      res.setHeader('Content-Type', dosya.tur);
      res.setHeader('Cache-Control', dosya.tur.startsWith('text/html') ? 'no-cache' : 'public, max-age=300');
      return statikGonder(req, res, path === '/' ? '/index.html' : path, dosya.icerik);
    } catch (err) {
      if (res.headersSent) return res.end();
      if (err instanceof KuralHatasi) return json(res, err.durum, { hata: err.message, kod: err.kod, ...(err.ayrinti !== undefined ? { ayrinti: err.ayrinti } : {}) });
      log(`Beklenmeyen hata: ${err?.stack || err}`);
      return json(res, 500, { hata: 'İstek işlenemedi.' });
    }
  }

  /** Saatlik: sayaçlar, demo alanları, eski oturumlar. */
  function bakim() {
    const an = simdi();
    for (const [k, v] of sayaclar) if (an - v.bas > v.pencere) sayaclar.delete(k);
    for (const [k, v] of hatalar) if (an - v.bas > v.pencere) hatalar.delete(k);
    if (alanlar) { alanlar.temizle(); return; }
    kurumStore.run('DELETE FROM oturum WHERE bitis < ?', an);
    // Eski sürümün fotoğrafları parça parça yeniden temizlenir (saatte en çok 200; sunucu beklemesin).
    for (const f of kurumStore.all('SELECT id, dosya FROM fotograf WHERE dosya IS NOT NULL AND ozet IS NULL LIMIT 200')) fotoTazele(f);
    // Fotoğraf saklama (KVKK: gereğinden uzun tutma). Bağlanmamış yüklemeler 1 gün, kapanmış kayıtların fotoğrafları
    // FOTO_SAKLAMA_GUN sonra silinir; satır kalır (dosya: NULL), denetimde "fotoğraf vardı, süresi dolunca silindi" görünür.
    const sil = (satirlar, neden) => {
      for (const f of satirlar) {
        rmSync(join(fotoDir, f.dosya), { force: true });
        kurumStore.run("UPDATE fotograf SET dosya = NULL, yukleyen = CASE sahip_tur WHEN 'bekleyen' THEN NULL ELSE yukleyen END WHERE id = ?", f.id);
      }
      if (satirlar.length) kurumStore.denetim('sistem', 'foto_silindi', null, { adet: satirlar.length, neden }, an);
    };
    sil(kurumStore.all("SELECT id, dosya FROM fotograf WHERE sahip_tur = 'bekleyen' AND dosya IS NOT NULL AND tarih < ?", an - 86_400_000), 'bağlanmadı');
    if (config.fotoSaklamaGun > 0) {
      const sinir = an - config.fotoSaklamaGun * 86_400_000;
      sil(kurumStore.all(`SELECT f.id, f.dosya FROM fotograf f WHERE f.dosya IS NOT NULL AND f.tarih < ? AND (
        (f.sahip_tur = 'bildirim' AND EXISTS (SELECT 1 FROM bildirim b WHERE b.id = f.sahip_id AND b.durum != 'yeni'))
        OR (f.sahip_tur = 'dof' AND EXISTS (SELECT 1 FROM dof d WHERE d.id = f.sahip_id AND d.durum = 'kapandi'))
        OR f.sahip_tur = 'kontrol')`, sinir), 'saklama süresi');
    }
  }
  const kapat = () => { kanca.kapat(); alanlar?.kapat(); kurumStore?.close(); };

  // servisAl: kullanıcı aracı (tools/kullanici.js) kişi silinmeden açık DÖF'lerini devretmek için servisi kullanır.
  return { handle, bakim, kapat, parolaOzeti, kurumStore, servis: () => (kurumStore ? servisAl(kurumStore) : null), alanTani: () => alanlar?.tani() ?? null };
}

/** <meta name="geri-bildirim"> etiketine kurum ayarını ekler; adres yalnız [A-Za-z0-9.@_+-] (config.js süzer). */
export function geriBildirimMeta(html, gb = {}) {
  const ek = gb.kapali ? ' data-kapali' : gb.adres ? ` data-adres="${String(gb.adres).replace(/[^A-Za-z0-9.@_+-]/g, '')}"` : '';
  return ek ? html.replace(/(<meta name="geri-bildirim"[^>]*?)>/, `$1${ek}>`) : html;
}
