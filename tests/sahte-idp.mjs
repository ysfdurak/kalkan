// Testler için küçük bir OpenID sağlayıcı: keşif, yetkilendirme (kullanıcıyı sormadan onaylar), token.
// Kaynak: ysfdurak.com/sablonlar/kurum-paketi/test/sahte-idp.mjs (sürüm 1). Gerçek sağlayıcı yerine geçmez;
// akışın ve denetimlerin (iss, aud, nonce, exp, PKCE, istemci sırrı) doğru kurulduğunu gösterir.
// bozuk: 'aud' | 'nonce' | 'iss' | 'exp' → jetonu o alanda bozar (olumsuz testler).
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

export async function sahteIdp({ istemci = 'kurum-uygulama', sir = 'gizli-istemci-sirri', kullanici = {}, bozuk = null } = {}) {
  const kodlar = new Map();
  const durum = { kullanici: { sub: 'u-1', email: 'ayse@firma.test', name: 'Ayşe Koç', groups: [], ...kullanici }, bozuk };
  const srv = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const kok = `http://127.0.0.1:${srv.address().port}`;
    const json = (k, v) => { res.writeHead(k, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
    if (u.pathname === '/.well-known/openid-configuration') {
      return json(200, { issuer: kok, authorization_endpoint: `${kok}/yetki`, token_endpoint: `${kok}/token` });
    }
    if (u.pathname === '/yetki') {
      const p = u.searchParams;
      if (p.get('client_id') !== istemci || p.get('code_challenge_method') !== 'S256') return json(400, { error: 'invalid_request' });
      const kod = randomBytes(12).toString('hex');
      kodlar.set(kod, { nonce: p.get('nonce'), challenge: p.get('code_challenge'), redirect: p.get('redirect_uri') });
      const geri = new URL(p.get('redirect_uri'));
      geri.searchParams.set('code', kod);
      geri.searchParams.set('state', p.get('state'));
      res.writeHead(302, { location: geri.toString() });
      return res.end();
    }
    if (u.pathname === '/token' && req.method === 'POST') {
      let govde = '';
      for await (const c of req) govde += c;
      const p = new URLSearchParams(govde);
      const [ki, si] = Buffer.from(String(req.headers.authorization || '').replace(/^Basic /, ''), 'base64').toString().split(':').map(decodeURIComponent);
      if (ki !== istemci || si !== sir) return json(401, { error: 'invalid_client' });
      const k = kodlar.get(p.get('code'));
      kodlar.delete(p.get('code'));
      if (!k || k.redirect !== p.get('redirect_uri')) return json(400, { error: 'invalid_grant' });
      if (createHash('sha256').update(p.get('code_verifier') || '').digest('base64url') !== k.challenge) return json(400, { error: 'invalid_grant', error_description: 'PKCE' });
      const an = Math.floor(Date.now() / 1000);
      const c = { iss: kok, aud: istemci, exp: an + 300, iat: an, nonce: k.nonce, ...durum.kullanici };
      if (durum.bozuk === 'aud') c.aud = 'baska-uygulama';
      if (durum.bozuk === 'nonce') c.nonce = 'baska';
      if (durum.bozuk === 'iss') c.iss = 'https://kotu.example';
      if (durum.bozuk === 'exp') c.exp = an - 3600;
      const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
      return json(200, { access_token: 'a', token_type: 'Bearer', id_token: `${b({ alg: 'RS256', typ: 'JWT' })}.${b(c)}.imza` });
    }
    json(404, {});
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { adres: `http://127.0.0.1:${srv.address().port}`, istemci, sir, durum, kapat: () => new Promise((r) => srv.close(r)) };
}
