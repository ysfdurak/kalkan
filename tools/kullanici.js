// Kurum kurulumunda kullanıcı ekler, rolünü değiştirir ya da siler. Parola ekrana yazılmaz; ortam değişkeninden ya da
// standart girişten okunur ve veritabanına yalnız scrypt özeti yazılır.
//
//   KALKAN_PAROLA='…' node tools/kullanici.js ekle elif@firma.com "Elif Şahin" uzman
//   node tools/kullanici.js liste
//   node tools/kullanici.js sil elif@firma.com
// Docker'da: sudo docker exec -it kalkan node tools/kullanici.js ekle …
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { ROLLER } from '../src/cekirdek/katalog.js';

const config = loadConfig({ ...process.env, DEMO_MODE: 'false', BILDIRIM_KODU: process.env.BILDIRIM_KODU || 'araccalisiyor' });
const app = createApp({ config });
const db = app.kurumStore;
const [komut, eposta, ad, rol] = process.argv.slice(2);

async function parolaOku() {
  if (process.env.KALKAN_PAROLA) return process.env.KALKAN_PAROLA;
  process.stdout.write('Parola (en az 12 karakter, ekranda görünmez): ');
  process.stdin.setRawMode?.(true);
  let p = '';
  for await (const parca of process.stdin) {
    for (const c of parca.toString('utf8')) {
      if (c === '\r' || c === '\n') { process.stdin.setRawMode?.(false); process.stdout.write('\n'); return p; }
      if (c === '\u0003') process.exit(1);
      p = c === '\u007f' ? p.slice(0, -1) : p + c;
    }
  }
  return p;
}

if (komut === 'ekle') {
  const e = String(eposta || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || !ad || !ROLLER[rol] || rol === 'calisan') {
    console.error(`Kullanım: node tools/kullanici.js ekle <e-posta> "<ad soyad>" <${Object.keys(ROLLER).filter((r) => r !== 'calisan').join('|')}>`);
    process.exit(1);
  }
  const parola = await parolaOku();
  if (parola.length < 12) { console.error('Parola en az 12 karakter olmalı.'); process.exit(1); }
  db.run(`INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(eposta) DO UPDATE SET ad = excluded.ad, rol = excluded.rol, parola = excluded.parola`, e, ad, rol, e, app.parolaOzeti(parola), Date.now());
  db.denetim('arac', 'kullanici_eklendi', e, { rol });
  console.log(`Tamam: ${e} (${ROLLER[rol].ad}).`);
} else if (komut === 'liste') {
  for (const k of db.all('SELECT eposta, ad, rol FROM kullanici ORDER BY rol, eposta')) console.log(`${k.eposta}\t${k.ad}\t${ROLLER[k.rol]?.ad}`);
} else if (komut === 'sil') {
  db.run('DELETE FROM oturum WHERE eposta = ?', String(eposta).toLowerCase());
  const r = db.run('DELETE FROM kullanici WHERE eposta = ?', String(eposta).toLowerCase());
  db.denetim('arac', 'kullanici_silindi', eposta);
  console.log(r.changes ? 'Silindi.' : 'Böyle bir kullanıcı yok.');
} else {
  console.log('Komutlar: ekle, liste, sil. Ayrıntı dosyanın başında.');
}
app.kapat();
process.exit(0);
