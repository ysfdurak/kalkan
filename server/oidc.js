// Kurum girişi: OpenID Connect (Microsoft Entra ID, Google Workspace, Keycloak, Okta, ADFS 2019+).
// Kaynak: ysfdurak.com/sablonlar/kurum-paketi/node/oidc.js (sürüm 2). Bağımlılık yok (yalnız node:crypto ve fetch).
//
// Akış (yetkilendirme kodu + PKCE):
//   tarayıcı → GET /api/giris/oidc            → 302 kimlik sağlayıcı (state, nonce, code_challenge)
//   kullanıcı kurum hesabıyla girer           → 302 /api/giris/oidc/donus?code=…&state=…
//   sunucu kodu token ucunda değiştirir        → id_token'daki iss, aud, azp, exp, iat, nonce denetlenir
//   state, girişi başlatan tarayıcının çereziyle aynı olmalı (stateCerezi): sunucudaki listede olması yetmez, yoksa
//   saldırgan kendi yarım kalmış giriş bağlantısını başkasına açtırıp onu kendi hesabıyla içeri alabilir (giriş CSRF'i)
//   e-posta ve gruplar uygulamanın kullanıcısına eşlenir → uygulamanın kendi oturum çerezi verilir
//
// İmza neden doğrulanmıyor? id_token tarayıcıdan değil, sunucunun TLS ile doğrudan konuştuğu token ucundan gelir.
// OIDC Core 1.0 madde 3.1.3.7/6 bu durumda imza yerine TLS sunucu doğrulamasının kullanılabileceğini söyler. Bu yüzden
// OIDC_ISSUER https olmak zorundadır (yalnız yerel denemede http://localhost) ve NODE_TLS_REJECT_UNAUTHORIZED kapatılmamalıdır.
// Kurum kiracısına özgü issuer kullanılmalıdır (Entra: https://login.microsoftonline.com/<kiraci-id>/v2.0; "common" değil).
import { createHash, randomBytes } from 'node:crypto';

export class OidcHatasi extends Error {}

/** Girişi başlatan tarayıcıyı işaretleyen çerezin adı (HttpOnly, SameSite=Lax, 10 dk). Strict olamaz: dönüş başka siteden gelir. */
export const STATE_CEREZI = 'oidc_state';
/** baslat() adresindeki state: uygulama bunu çereze yazar, dönüşte tamamla()'ya geri verir. */
export const adrestenState = (adres) => new URL(adres).searchParams.get('state');

const b64u = (b) => Buffer.from(b).toString('base64url');
const sonEgik = (s) => String(s || '').replace(/\/+$/, '');
const yerel = (u) => ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);

/** Ortam değişkenlerinden ayar. OIDC_ISSUER boşsa kurum girişi kapalıdır (yalnız e-posta + parola). */
export function oidcAyari(env) {
  const issuer = sonEgik(env.OIDC_ISSUER);
  const hatalar = [];
  if (!issuer) return { acik: false, hatalar };
  let u;
  try { u = new URL(issuer); } catch { hatalar.push('OIDC_ISSUER geçerli bir adres değil.'); }
  if (u && u.protocol !== 'https:' && !yerel(u)) hatalar.push('OIDC_ISSUER https olmalı (yalnız yerel denemede http://localhost).');
  const istemci = String(env.OIDC_ISTEMCI || '').trim();
  const sir = String(env.OIDC_SIRRI || '').trim();
  if (!istemci) hatalar.push('OIDC_ISTEMCI (client id) gerekli.');
  if (sir.length < 8) hatalar.push('OIDC_SIRRI (client secret) gerekli.');
  // OIDC_ROLLER: "grup=rol,grup=rol". Grup adı ya da kimliği (Entra'da grup nesne kimliği gelir).
  const esleme = [];
  for (const parca of String(env.OIDC_ROLLER || '').split(',').map((x) => x.trim()).filter(Boolean)) {
    const i = parca.lastIndexOf('=');
    if (i < 1) { hatalar.push(`OIDC_ROLLER: "${parca}" anlaşılmadı (grup=rol biçiminde olmalı).`); continue; }
    esleme.push([parca.slice(0, i).trim(), parca.slice(i + 1).trim()]);
  }
  return {
    acik: true, issuer, istemci, sir, esleme, hatalar,
    grupAlani: String(env.OIDC_GRUP_ALANI || 'groups').trim(),
    dugmeMetni: String(env.OIDC_DUGME || 'Kurum hesabıyla giriş').trim().slice(0, 60),
  };
}

/** Gruplardan rol: OIDC_ROLLER'daki sırayla ilk eşleşen (en yetkiliyi başa yazın). Eşleşme yoksa null. */
export function rolBul(gruplar, esleme) {
  const g = new Set(gruplar);
  return esleme.find(([grup]) => g.has(grup))?.[1] ?? null;
}

function jwtGovde(jwt) {
  const p = String(jwt).split('.');
  if (p.length !== 3) throw new OidcHatasi('id_token biçimi geçersiz.');
  try { return JSON.parse(Buffer.from(p[1], 'base64url').toString('utf8')); } catch { throw new OidcHatasi('id_token okunamadı.'); }
}

export function oidcOlustur({ issuer, istemci, sir, donusUrl, grupAlani = 'groups', kapsam = 'openid email profile', fetchFn = globalThis.fetch, simdi = Date.now }) {
  let kesif = null;
  const bekleyen = new Map(); // state → { nonce, dogrulayici, bitis }

  async function kesfet() {
    if (kesif && kesif.zaman > simdi() - 3_600_000) return kesif.veri;
    const r = await fetchFn(`${issuer}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new OidcHatasi(`Kimlik sağlayıcıya ulaşılamadı (keşif HTTP ${r.status}).`);
    const v = await r.json();
    if (sonEgik(v.issuer) !== issuer) throw new OidcHatasi('Kimlik sağlayıcının issuer değeri ayarla uyuşmuyor.');
    if (!v.authorization_endpoint || !v.token_endpoint) throw new OidcHatasi('Keşif belgesinde uç adresleri eksik.');
    kesif = { veri: v, zaman: simdi() };
    return v;
  }

  return {
    /** Kimlik sağlayıcının giriş adresi. state 10 dakika geçerlidir, tek kullanımlıktır. */
    async baslat() {
      const v = await kesfet();
      const an = simdi();
      for (const [k, b] of bekleyen) if (b.bitis < an) bekleyen.delete(k);
      if (bekleyen.size >= 10_000) throw new OidcHatasi('Çok fazla yarım kalmış giriş var; birkaç dakika sonra deneyin.');
      const state = b64u(randomBytes(24)), nonce = b64u(randomBytes(24)), dogrulayici = b64u(randomBytes(32));
      bekleyen.set(state, { nonce, dogrulayici, bitis: an + 10 * 60_000 });
      const u = new URL(v.authorization_endpoint);
      u.search = new URLSearchParams({
        response_type: 'code', client_id: istemci, redirect_uri: donusUrl, scope: kapsam, state, nonce,
        code_challenge: b64u(createHash('sha256').update(dogrulayici).digest()), code_challenge_method: 'S256',
      }).toString();
      return u.toString();
    },

    /**
     * Dönüş: kodu jetona çevirir, denetler. Dönüş: { sub, eposta, ad, gruplar }.
     * cerezState: girişi başlatan tarayıcının STATE_CEREZI değeri; adresteki state ile aynı değilse giriş açılmaz.
     */
    async tamamla({ code, state, error, error_description: aciklama }, cerezState) {
      if (!state || !cerezState || String(cerezState) !== String(state)) throw new OidcHatasi('Giriş bu tarayıcıda başlatılmadı. Yeniden deneyin.');
      if (error) throw new OidcHatasi(`Kimlik sağlayıcı girişi tamamlamadı: ${String(aciklama || error).slice(0, 200)}`);
      const b = state ? bekleyen.get(String(state)) : null;
      if (state) bekleyen.delete(String(state));
      if (!b || b.bitis < simdi()) throw new OidcHatasi('Giriş isteğinin süresi doldu ya da tanınmadı. Yeniden deneyin.');
      if (!code) throw new OidcHatasi('Kimlik sağlayıcı kod göndermedi.');
      const v = await kesfet();
      const r = await fetchFn(v.token_endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          authorization: `Basic ${Buffer.from(`${encodeURIComponent(istemci)}:${encodeURIComponent(sir)}`).toString('base64')}`,
        },
        body: new URLSearchParams({ grant_type: 'authorization_code', code: String(code), redirect_uri: donusUrl, code_verifier: b.dogrulayici }).toString(),
        signal: AbortSignal.timeout(8000),
      });
      const t = await r.json().catch(() => ({}));
      if (!r.ok || !t.id_token) throw new OidcHatasi('Kimlik sağlayıcıdan jeton alınamadı.');
      const c = jwtGovde(t.id_token);
      const an = Math.floor(simdi() / 1000);
      const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
      if (sonEgik(c.iss) !== issuer) throw new OidcHatasi('Jetonun yayıncısı (iss) beklenen değil.');
      if (!aud.includes(istemci)) throw new OidcHatasi('Jeton bu uygulama için verilmemiş (aud).');
      if (aud.length > 1 && c.azp !== istemci) throw new OidcHatasi('Jetonun azp değeri bu uygulama değil.');
      if (!(c.exp > an - 60)) throw new OidcHatasi('Jetonun süresi dolmuş.');
      if (c.iat && c.iat > an + 300) throw new OidcHatasi('Jetonun zamanı ileride (saat ayarı?).');
      if (c.nonce !== b.nonce) throw new OidcHatasi('Jeton bu giriş isteğine ait değil (nonce).');
      // Sağlayıcı "doğrulanmadı" diyorsa adres başkasının olabilir (ör. açık kayıtlı Keycloak). Alan hiç yoksa (Entra) sorulmaz.
      if (c.email && (c.email_verified === false || c.email_verified === 'false')) throw new OidcHatasi('Kimlik sağlayıcıdaki e-posta adresi doğrulanmamış.');
      const eposta = String(c.email || c.preferred_username || c.upn || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+$/.test(eposta)) throw new OidcHatasi('Kimlik sağlayıcı e-posta göndermedi (email ya da preferred_username).');
      const ham = c[grupAlani];
      const gruplar = Array.isArray(ham) ? ham.map(String) : ham ? [String(ham)] : [];
      return { sub: String(c.sub), eposta, ad: String(c.name || eposta).slice(0, 120), gruplar };
    },
  };
}
