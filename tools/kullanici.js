// Kurum kurulumunda kullanıcı ekler, rolünü değiştirir ya da siler. Parola ekrana yazılmaz; ortam değişkeninden ya da
// standart girişten okunur ve veritabanına yalnız scrypt özeti yazılır.
//
//   KALKAN_PAROLA='…' node tools/kullanici.js ekle elif@firma.com "Elif Şahin" uzman
//   node tools/kullanici.js liste
//   node tools/kullanici.js sil ayse@firma.com                          (açık DÖF'ü varsa silmez, listeler)
//   node tools/kullanici.js sil ayse@firma.com --devret tolga@firma.com (açık DÖF'leri devreder, sonra siler)
// Docker'da: sudo docker exec -it kalkan node tools/kullanici.js ekle …
//
// Açık DÖF'ü olan operasyon yöneticisi silinmez ve rolü amirlikten alınmaz: önce DÖF'ler --devret ile başka bir amire verilir
// (karar 18 Aralık 2026). Her devir DÖF'ün olay geçmişine ve denetim kaydına eski/yeni sorumluyla yazılır.
import { mkdirSync } from 'node:fs';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { ROLLER } from '../src/cekirdek/katalog.js';
import { adAnahtari } from '../src/cekirdek/ortak-metin.js';

const config = loadConfig({ ...process.env, DEMO_MODE: 'false', BILDIRIM_KODU: process.env.BILDIRIM_KODU || 'araccalisiyor' });
// Elle kurulumda veri klasörü sunucu hiç başlamadan yoksa SQLite anlaşılmaz bir hatayla düşüyordu (ön test, 18 Aralık 2026).
mkdirSync(config.dataDir, { recursive: true });
const app = createApp({ config });
const db = app.kurumStore;
const servis = app.servis();
const argv = process.argv.slice(2);
const devretIndeks = argv.indexOf('--devret');
const devret = devretIndeks >= 0 ? String(argv[devretIndeks + 1] || '').trim().toLowerCase() : null;
const [komut, eposta, ad, rol] = argv.filter((_, i) => devretIndeks < 0 || (i !== devretIndeks && i !== devretIndeks + 1));
const ARAC = { rol: 'uzman', kisi: 'arac', ad: 'Kullanıcı aracı' };   // devir uzman yetkisiyle yapılır; denetimde "arac" görünür

/** Kişinin açık DÖF'leri: yoksa true. Varsa --devret ile devreder ya da listeleyip false döner. */
function acikDofIsi(k, eylem) {
  const acik = servis.acikDoflari([k.eposta, k.kisi]);
  if (!acik.length) return true;
  if (!devret) {
    console.error(`${k.eposta} ${eylem}: ${acik.length} açık DÖF'ün sorumlusu.`);
    for (const d of acik) console.error(`  ${d.id}  ${d.risk}  termin ${new Date(d.termin + 3 * 3_600_000).toISOString().slice(0, 10)}  ${d.aciklama.slice(0, 70)}`);
    console.error(`Önce başka bir operasyon yöneticisine devredin: node tools/kullanici.js ${komut} ${k.eposta}${komut === 'ekle' ? ` "${ad}" ${rol}` : ''} --devret <amir-e-postası>`);
    return false;
  }
  if (devret === k.eposta) { console.error('Kişi kendisine devredilemez.'); return false; }
  const hedef = db.get("SELECT eposta, ad FROM kullanici WHERE eposta = ? AND rol = 'amir'", devret);
  if (!hedef) { console.error(`${devret} bir operasyon yöneticisi değil (önce ekleyin).`); return false; }
  for (const d of acik) servis.dofSorumlu(ARAC, d.id, { sorumlu: hedef.eposta, gerekce: `${k.eposta} ${eylem === 'silinemedi' ? 'silindiği için' : 'amirlikten alındığı için'}` });
  console.log(`${acik.length} açık DÖF ${hedef.ad} (${hedef.eposta}) kişisine devredildi: ${acik.map((d) => d.id).join(', ')}.`);
  return true;
}

let cikis = 0;
if (komut === 'ekle') {
  const e = String(eposta || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || !ad || !ROLLER[rol] || rol === 'calisan') {
    console.error(`Kullanım: node tools/kullanici.js ekle <e-posta> "<ad soyad>" <${Object.keys(ROLLER).filter((r) => r !== 'calisan').join('|')}>`);
    process.exit(1);
  }
  const eski = db.get('SELECT eposta, kisi, rol FROM kullanici WHERE eposta = ?', e);
  const parola = await parolaOku();
  if (parola.length < 12) { console.error('Parola en az 12 karakter olmalı.'); process.exit(1); }
  if (eski?.rol === 'amir' && rol !== 'amir' && !acikDofIsi(eski, 'amirlikten alınamadı')) { app.kapat(); process.exit(1); }
  db.run(`INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(eposta) DO UPDATE SET ad = excluded.ad, rol = excluded.rol, parola = excluded.parola`, e, ad, rol, e, app.parolaOzeti(parola), Date.now());
  db.denetim('arac', eski ? 'kullanici_rolu' : 'kullanici_eklendi', e, { rol, eskiRol: eski?.rol });
  console.log(`Tamam: ${e} (${ROLLER[rol].ad}).`);
} else if (komut === 'liste') {
  for (const k of db.all('SELECT eposta, ad, rol FROM kullanici ORDER BY rol, eposta')) console.log(`${k.eposta}\t${k.ad}\t${ROLLER[k.rol]?.ad}`);
} else if (komut === 'sil') {
  const e = String(eposta || '').trim().toLowerCase();
  const k = db.get('SELECT eposta, ad, kisi, rol FROM kullanici WHERE eposta = ?', e);
  if (!k) console.log('Böyle bir kullanıcı yok.');
  else if (!acikDofIsi(k, 'silinemedi')) cikis = 1;
  else {
    db.run('DELETE FROM oturum WHERE eposta = ?', e);
    db.run('DELETE FROM kullanici WHERE eposta = ?', e);
    db.denetim('arac', 'kullanici_silindi', e, devret ? { devredilen: devret } : null);
    console.log('Silindi.');
    // Kişinin başka e-postayla ikinci hesabı açık kalmasın; adaş da olabilir, bu yüzden silinmez, söylenir (1 Ocak 2027)
    const ayniAd = db.all('SELECT eposta, ad, rol FROM kullanici ORDER BY eposta').filter((x) => adAnahtari(x.ad) === adAnahtari(k.ad));
    if (ayniAd.length) {
      console.log(`DİKKAT: aynı adla ${ayniAd.length} hesap daha açık:`);
      for (const x of ayniAd) console.log(`  ${x.eposta}  ${x.ad}  ${ROLLER[x.rol]?.ad ?? x.rol}`);
      console.log('Aynı kişiyse onu da silin: node tools/kullanici.js sil <e-posta>');
    }
  }
} else {
  console.log('Komutlar: ekle, liste, sil. Ayrıntı dosyanın başında.');
}
app.kapat();
process.exit(cikis);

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
