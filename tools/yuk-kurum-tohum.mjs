// Yalnız yük testi kabında: kurum veritabanını gerçekçi bir geçmişle doldurur ve rol başına bir giriş hesabı açar.
// Kurum kipi testinde (tek veritabanı, girişli kullanıcı) veri boş kalırsa ölçüm iyimser çıkar; bu yüzden demo alanlarının
// sentetik geçmişi (bölgeler, riskler, DÖF'ler, bildirimler) kurum dosyasına yazılır.
//   YUK_KURUM_TOHUM=1 YUK_KURUM_PAROLA='…' node tools/yuk-kurum-tohum.mjs
// Güvenlik: YUK_KURUM_TOHUM=1 ve YUK_TESTI_ANAHTARI olmadan çalışmaz; içinde kullanıcı olan bir veritabanına dokunmaz.
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { alaniDoldur } from '../src/cekirdek/uretici.js';

const parola = process.env.YUK_KURUM_PAROLA || '';
if (process.env.YUK_KURUM_TOHUM !== '1' || !process.env.YUK_TESTI_ANAHTARI || parola.length < 12) {
  console.error('Yalnız yük testi kabında: YUK_KURUM_TOHUM=1, YUK_TESTI_ANAHTARI ve en az 12 karakterlik YUK_KURUM_PAROLA gerekli.');
  process.exit(1);
}
const config = loadConfig({ ...process.env, DEMO_MODE: 'false' });
const app = createApp({ config });
const db = app.kurumStore;
if (db.get('SELECT COUNT(*) AS n FROM kullanici').n > 0) {
  console.error('Bu veritabanında kullanıcı var: dokunulmadı.');
  process.exit(1);
}
alaniDoldur(db, Date.now());
// Rol başına hesap; kişi kodu sentetik verideki kişiyle eşlenir (ekranlarda "sana atanmış" dolu gelsin)
for (const [rol, ad, kisi] of [['amir', 'Yük Testi Amir', 'K-SKARA'], ['uzman', 'Yük Testi Uzman', 'K-ESAHIN'], ['mudur', 'Yük Testi Müdür', 'K-NBOZKURT']]) {
  db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, ?)', `yuk-${rol}@firma.test`, ad, rol, kisi, app.parolaOzeti(parola), Date.now());
}
console.log('Kurum yük testi verisi hazır: 3 hesap (yuk-amir/uzman/mudur@firma.test).');
app.kapat();
process.exit(0);
