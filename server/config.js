// Ayarlar: hepsi ortam değişkeninden okunur (.env.example). Hatalar toplu döner; sunucu eksik ayarla başlamaz.
import { dirname, join, resolve } from 'node:path';
import { kancaAyari } from './kanca.js';
import { fileURLToPath } from 'node:url';
import { oidcAyari } from './oidc.js';
import { ROLLER } from '../src/cekirdek/katalog.js';

const kok = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sayi = (v, varsayilan, alt, ust) => Math.min(ust, Math.max(alt, Number.isFinite(Number(v)) && v !== '' && v != null ? Math.round(Number(v)) : varsayilan));

/** "a,b,c" → anahtar listesi; her biri en az 32 karakter, yalnız güvenli karakterler. */
function anahtarlar(deger, ad, errors) {
  const liste = String(deger || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (liste.some((a) => a.length < 32 || !/^[A-Za-z0-9_-]+$/.test(a))) {
    errors.push(`${ad}: her anahtar en az 32 karakter olmalı ve yalnızca harf, rakam, tire, alt çizgi içermeli (üretmek için: openssl rand -hex 32).`);
  }
  return liste;
}

export function loadConfig(env = process.env) {
  const errors = [];
  let appUrl = String(env.APP_URL || 'http://localhost:8080/').trim();
  if (!appUrl.endsWith('/')) appUrl += '/';
  try {
    new URL(appUrl);
  } catch {
    errors.push('APP_URL geçerli bir adres olmalı (ör. https://kalkan.ysfdurak.com/).');
  }
  // Kip açıkça yazılır (26 Aralık 2026): eskiden ayar yoksa demo açılırdı; elle kurulumda unutulan ayar uygulamayı girişsiz
  // açardı. Artık ayarsız başlamaz. Aşağıdaki denetimler eskisi gibi hesaplanır ki tek hata yerine hepsi birden görünsün.
  if (env.DEMO_MODE !== 'true' && env.DEMO_MODE !== 'false') {
    errors.push('DEMO_MODE yazılmamış. Örnek veriyle denemek için: npm run demo (ya da DEMO_MODE=true). Kurum kurulumu için: DEMO_MODE=false. Ayar unutulunca uygulama girişsiz açılmasın diye varsayılan yok.');
  }
  const demo = env.DEMO_MODE !== 'false';
  const yukTestiAnahtari = String(env.YUK_TESTI_ANAHTARI || '').trim() || null;
  if (yukTestiAnahtari && !/^[A-Za-z0-9_-]{32,128}$/.test(yukTestiAnahtari)) errors.push('YUK_TESTI_ANAHTARI: en az 32 harf/rakam/tire olmalı (üretmek için: openssl rand -hex 32).');
  const bildirimKodu = String(env.BILDIRIM_KODU || '').trim();
  // Kurum kurulumunda giriş yapmadan ramak kala bildirmek QR'daki bu kodla olur; kod yoksa internetten herkes bildirebilirdi.
  if (!demo && !/^[A-Za-z0-9]{8,64}$/.test(bildirimKodu)) errors.push('DEMO_MODE=false için BILDIRIM_KODU gerekli: 8-64 harf/rakam (QR bağlantısına girer).');
  const mcpEnabled = env.MCP_ENABLED === 'true';
  // MCP anahtarı bir kişiye bağlanır: "<e-posta>=<anahtar>" (demoda kişi kodu, ör. K-SKARA=<anahtar>). Araçlar o kişinin
  // rolüyle okur: amir yalnız kendine atanan DÖF'ü görür, çalışan okuyamaz. 19 Aralık 2026 MCP turu: bağsız anahtar her
  // zaman müdür kapsamında okuyordu. Bağsız anahtar yalnız demoda kabul edilir (vitrin verisi, müdür gözü).
  const mcpAnahtarlari = String(env.MCP_ANAHTARLARI || '').split(',').map((x) => x.trim()).filter(Boolean).map((g) => {
    const i = g.lastIndexOf('=');
    return i < 0 ? { kisi: null, anahtar: g } : { kisi: g.slice(0, i).trim().toLowerCase(), anahtar: g.slice(i + 1).trim() };
  });
  anahtarlar(mcpAnahtarlari.map((a) => a.anahtar).join(','), 'MCP_ANAHTARLARI', errors);
  if (!demo && mcpAnahtarlari.some((a) => !a.kisi)) {
    errors.push('MCP_ANAHTARLARI: kurum kurulumunda her anahtar bir kullanıcıya bağlı olmalı, ör. MCP_ANAHTARLARI=isg@firma.com=<anahtar>. Araçlar o kişinin rolüyle okur.');
  }
  if (mcpEnabled && !mcpAnahtarlari.length) errors.push('MCP_ENABLED=true için MCP_ANAHTARLARI gerekli (anahtarsız MCP kapısı açılmaz).');

  // Kurum girişi (OpenID Connect: Entra ID, Google Workspace, Keycloak...). Boşsa yalnız e-posta + parola.
  const oidc = oidcAyari(env);
  errors.push(...oidc.hatalar);
  if (oidc.acik && demo) errors.push('OIDC_ISSUER yalnız kurum kurulumunda kullanılır (DEMO_MODE=false).');
  for (const [, rol] of oidc.esleme ?? []) {
    if (!ROLLER[rol] || rol === 'calisan') errors.push(`OIDC_ROLLER: "${rol}" giriş yapabilen bir rol değil (${Object.keys(ROLLER).filter((r) => r !== 'calisan').join(', ')}).`);
  }

  const dataDir = resolve(env.DATA_DIR || join(kok, 'tmp', 'data'));
  // Web kancası: olaylar kurumun kendi sistemine (Teams/Power Automate, ERP ara katmanı) imzalı JSON olarak gider. Boşsa kapalı.
  const kanca = kancaAyari(env);
  errors.push(...kanca.hatalar);
  return {
    errors,
    appUrl,
    guvenli: appUrl.startsWith('https://'),
    port: sayi(env.PORT, 8080, 1, 65535),
    host: env.HOST || '0.0.0.0',
    dataDir,
    webDir: join(kok, 'web'),
    // Kurum kurulumunda "Geri bildirim ver" (ağ isteği yok): kurumun adresine yönlendirir ya da kapatır (.env.example).
    geriBildirim: { adres: String(env.KALKAN_GERI_BILDIRIM_ADRES || '').trim().replace(/[^A-Za-z0-9.@_+-]/g, ''), kapali: env.KALKAN_GERI_BILDIRIM === 'kapali' },
    demo,
    // Demo: her ziyaretçiye ayrı, sentetik verili alan. Son kullanımdan bu kadar saat sonra silinir.
    demoSaat: sayi(env.DEMO_TTL_HOURS, 24, 1, 168),
    demoMax: sayi(env.DEMO_MAX, 200, 1, 5000),
    demoIpSaat: sayi(env.DEMO_PER_IP_HOUR, 5, 1, 100),
    bildirimKodu,
    oturumSaat: sayi(env.OTURUM_SAAT, 12, 1, 72),
    dakikalikIstek: sayi(env.DAKIKALIK_ISTEK, 300, 10, 5000), // kurumda herkes aynı NAT IP'sinden gelebilir
    // Girişsiz bildirim, saatte: telefon (demoda alan) başına SAATLIK_BILDIRIM, ağ (dış IP) başına SAATLIK_BILDIRIM_AG.
    // Bütün saha tek dış IP'yi (NAT) paylaşır: IP başına 10 sınırında bir kişi vardiyayı susturuyordu (17 Aralık 2026).
    saatlikBildirim: sayi(env.SAATLIK_BILDIRIM, 20, 1, 5000),
    saatlikBildirimAg: sayi(env.SAATLIK_BILDIRIM_AG, 300, 1, 20000),
    // Fotoğraf saklama (kurum): bu kadar günden eski ve kapanmış kayıtlara ait fotoğraflar silinir. 0 = silme.
    fotoSaklamaGun: sayi(env.FOTO_SAKLAMA_GUN, 730, 0, 3650),
    mcpEnabled,
    mcpAnahtarlari,
    // Geçici yük testi anahtarı: X-Yuk-Testi başlığıyla gelen istekler hız ve alan sınırlarına girmez. Test bitince silinmeli.
    yukTestiAnahtari,
    kanca: { url: kanca.url, sir: kanca.sir },
    oidc,
  };
}
