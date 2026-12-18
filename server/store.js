// SQLite deposu (Node'un yerleşik node:sqlite modülü; ek paket yok). Her SQL parametrelidir.
// Bir dosya = bir çalışma alanı: kurum kurulumunda tek dosya (kalkan.db), demoda her ziyaretçiye ayrı dosya.
//
//   risk           yaşayan risk kaydı (güncel O, F, Ş)
//   puan_gecmisi   her puan değişikliği ve gözden geçirme: eski/yeni değerler, gerekçe, kanıt, onaylayan, değerlendirme ekibi. Yalnız eklenir.
//   meta           ayarlar (eşikler), kurum (NACE, tehlike sınıfı, RD tarihi), olcek_tablosu / olcek_kurum / olcek_bekleyen (Fine-Kinney etiketleri),
//                  kurum_bolgeler / kurum_varliklar (kurumun içe aktardığı bölge ve ekipman listesi; demoda katalog sabit)
//   bildirim       ramak kala ve saha turu bulguları (İSG / 5S etiketli), takip koduyla
//   fotograf       kanıt fotoğrafları: demoda hazır sahne kodu, kurumda diskteki dosyanın adı
//   dof            düzeltici/önleyici faaliyet (önlem türüyle: eleme … KKD); dof_olay her durum ve sorumlu değişikliği
//   kontrol        periyodik kontrol kayıtları
//   kullanici, oturum   yalnız kurum kurulumunda (demoda rol seçilir)
//   denetim        kim, ne zaman, neyi değiştirdi (yalnız eklenir)
import { DatabaseSync } from 'node:sqlite';

const SEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS meta (anahtar TEXT PRIMARY KEY, deger TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS risk (
    id TEXT PRIMARY KEY, bolge TEXT NOT NULL, tehlike TEXT NOT NULL, risk TEXT NOT NULL, onlem TEXT NOT NULL,
    o REAL NOT NULL, f REAL NOT NULL, s REAL NOT NULL, kontrol TEXT NOT NULL DEFAULT '[]', olusturma INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS puan_gecmisi (
    id INTEGER PRIMARY KEY AUTOINCREMENT, risk TEXT NOT NULL REFERENCES risk(id), tarih INTEGER NOT NULL,
    tur TEXT NOT NULL CHECK (tur IN ('ilk', 'degisiklik', 'gozden')),
    eski_o REAL, eski_f REAL, eski_s REAL, yeni_o REAL NOT NULL, yeni_f REAL NOT NULL, yeni_s REAL NOT NULL,
    gerekce TEXT NOT NULL, dof TEXT, yeni_onlem TEXT, kanitlar TEXT NOT NULL DEFAULT '[]', onaylayan TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS puan_risk ON puan_gecmisi (risk, tarih);
  CREATE TABLE IF NOT EXISTS bildirim (
    id TEXT PRIMARY KEY, takip TEXT NOT NULL UNIQUE, tur TEXT NOT NULL CHECK (tur IN ('ramak_kala', 'bulgu')),
    etiket TEXT NOT NULL, kategori TEXT NOT NULL, bolge TEXT NOT NULL, x REAL, y REAL, aciklama TEXT NOT NULL,
    bildiren TEXT, tarih INTEGER NOT NULL, durum TEXT NOT NULL CHECK (durum IN ('yeni', 'baglandi', 'kapandi')),
    risk TEXT REFERENCES risk(id), uzman_notu TEXT, islem_tarihi INTEGER, isleyen TEXT);
  CREATE INDEX IF NOT EXISTS bildirim_tarih ON bildirim (tarih);
  CREATE INDEX IF NOT EXISTS bildirim_risk ON bildirim (risk, tarih);
  CREATE INDEX IF NOT EXISTS bildirim_risk_islem ON bildirim (risk, islem_tarihi);   -- RD Yön. md. 12(2)(ç): bakılmamış ramak kalalar
  CREATE INDEX IF NOT EXISTS bildirim_takip ON bildirim (takip);
  CREATE INDEX IF NOT EXISTS bildirim_durum ON bildirim (durum);
  CREATE INDEX IF NOT EXISTS bildirim_bolge ON bildirim (bolge, tarih);
  CREATE INDEX IF NOT EXISTS bildirim_tur ON bildirim (tur, tarih);
  CREATE TABLE IF NOT EXISTS fotograf (
    id TEXT PRIMARY KEY, sahip_tur TEXT NOT NULL, sahip_id TEXT NOT NULL,
    asama TEXT NOT NULL CHECK (asama IN ('kanit', 'once', 'sonra', 'kalicilik', 'rapor')),
    sahne TEXT, dosya TEXT, tarih INTEGER NOT NULL, yukleyen TEXT);
  CREATE INDEX IF NOT EXISTS fotograf_sahip ON fotograf (sahip_tur, sahip_id);
  CREATE TABLE IF NOT EXISTS dof (
    id TEXT PRIMARY KEY, risk TEXT NOT NULL REFERENCES risk(id), aciklama TEXT NOT NULL, sorumlu TEXT NOT NULL,
    termin INTEGER NOT NULL, durum TEXT NOT NULL CHECK (durum IN ('acik', 'yapiliyor', 'dogrulama', 'kapandi')),
    olusturma INTEGER NOT NULL, kapanis INTEGER, yeniden_kontrol INTEGER, kalicilik_tarih INTEGER,
    yeniden_acilma INTEGER NOT NULL DEFAULT 0, yeniden_acilma_tarihi INTEGER, bildirim TEXT, son_not TEXT);
  CREATE TABLE IF NOT EXISTS dof_olay (
    id INTEGER PRIMARY KEY AUTOINCREMENT, dof TEXT NOT NULL REFERENCES dof(id), tarih INTEGER NOT NULL,
    kim TEXT NOT NULL, eski TEXT, yeni TEXT NOT NULL, not_metni TEXT);
  CREATE TABLE IF NOT EXISTS kontrol (
    id TEXT PRIMARY KEY, varlik TEXT NOT NULL, tur TEXT NOT NULL, tarih INTEGER NOT NULL,
    sonuc TEXT NOT NULL CHECK (sonuc IN ('uygun', 'kismen', 'uygunsuz')), not_metni TEXT, yapan TEXT, kaydeden TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS kontrol_varlik ON kontrol (varlik, tarih);
  CREATE TABLE IF NOT EXISTS kullanici (
    eposta TEXT PRIMARY KEY, ad TEXT NOT NULL, rol TEXT NOT NULL, kisi TEXT, parola TEXT NOT NULL, olusturma INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS oturum (ozet TEXT PRIMARY KEY, eposta TEXT NOT NULL, bitis INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS onlem (
    id TEXT PRIMARY KEY, risk TEXT NOT NULL REFERENCES risk(id), aciklama TEXT NOT NULL, sorumlu TEXT NOT NULL,
    uygulama INTEGER NOT NULL, dogrulayan TEXT NOT NULL, dogrulama INTEGER NOT NULL, puan_kaydi INTEGER);
  CREATE INDEX IF NOT EXISTS onlem_risk ON onlem (risk, dogrulama);
  CREATE TABLE IF NOT EXISTS denetim (
    id INTEGER PRIMARY KEY AUTOINCREMENT, tarih INTEGER NOT NULL, kim TEXT NOT NULL, eylem TEXT NOT NULL, nesne TEXT, ayrinti TEXT);
`;

// Demo alanları geçicidir (saatler içinde silinir): WAL yerine TRUNCATE ve synchronous=OFF. Yük testi (Aralık 2026):
// 1000 eşzamanlı ziyaretçide alanlar sürekli açılıp kapanıyor; WAL'da her açılış -wal/-shm dosyası kurup her kapanış
// checkpoint ve fsync yapıyordu (işlemcinin üçte biri). Geçici kipte açılış+sorgu+kapanış 1,4 ms → 0,14 ms.
// Kurum dosyası ve vitrin WAL + tam eşitlemede kalır (veri kaybı olmasın).
const SEMA_GECICI = SEMA.replace('PRAGMA journal_mode = WAL;', 'PRAGMA journal_mode = TRUNCATE;\n  PRAGMA synchronous = OFF;');

/**
 * Eski sürümlerin bıraktığı izler. Kurum dosyasında her açılışta koşar (demo alanı saatler içinde silinir, orada koşmaz): eski sürüme dönülüp yeniden yükseltilince de temizler.
 *  - Anonim bildirimin göndereni denetim satırında (ve bağlanmamış fotoğrafta) kişi koduyla duruyordu. Denetim yalnız eklenir;
 *    tek istisna budur ve kaç satırın değiştiği denetime yazılır. Sonunda VACUUM: silinen ad dosyanın boş sayfalarında kalmasın.
 *  - Yeniden açılan DÖF'te kapanış ve 30. gün fotoğrafı kalıyordu: yeni kapanış eski fotoğrafla kalıcı sayılıyordu.
 */
function eskiIzler(db) {
  const acik = db.prepare("SELECT d.id, (SELECT max(o.tarih) FROM dof_olay o WHERE o.dof = d.id AND o.eski = 'kapandi' AND o.yeni = 'yapiliyor') AS t FROM dof d WHERE d.durum != 'kapandi' AND d.kapanis IS NOT NULL").all();
  for (const d of acik) db.prepare('UPDATE dof SET yeniden_acilma = yeniden_acilma + 1, yeniden_acilma_tarihi = coalesce(?, yeniden_acilma_tarihi), kapanis = NULL WHERE id = ?').run(d.t, d.id);
  db.exec("UPDATE dof SET yeniden_kontrol = NULL, kalicilik_tarih = NULL WHERE durum != 'kapandi' AND (yeniden_kontrol IS NOT NULL OR kalicilik_tarih IS NOT NULL)");
  db.exec("UPDATE dof SET kalicilik_tarih = NULL WHERE durum = 'kapandi' AND kalicilik_tarih < kapanis");
  const n = db.prepare("UPDATE denetim SET kim = 'anonim' WHERE eylem = 'bildirim_eklendi' AND kim != 'anonim' AND nesne IN (SELECT id FROM bildirim WHERE bildiren IS NULL)").run().changes;
  const f = db.prepare("UPDATE fotograf SET yukleyen = NULL WHERE yukleyen IS NOT NULL AND ((sahip_tur = 'bekleyen' AND dosya IS NULL) OR (sahip_tur = 'bildirim' AND sahip_id IN (SELECT id FROM bildirim WHERE bildiren IS NULL)))").run().changes;
  if (n) db.prepare("INSERT INTO denetim (tarih, kim, eylem, ayrinti) VALUES (?, 'sistem', 'anonimlik_duzeltmesi', ?)").run(Date.now(), JSON.stringify({ adet: Number(n) }));
  if (!n && !f) return;
  // Yer yoksa ya da dosya başka süreçte açıksa sunucu yine başlar; ad satırlardan silinmiştir, boş sayfalar sonra temizlenir.
  try { db.exec('VACUUM'); db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').all(); } catch (e) { console.warn(`Kalkan: dosya sıkıştırılamadı (${e.message})`); }
}

/** Bir çalışma alanı dosyasını açar (yoksa oluşturur). gecici: demo alanı (bkz. SEMA_GECICI). */
export function openStore(dosya, { gecici = false } = {}) {
  const db = new DatabaseSync(dosya);
  db.exec(gecici ? SEMA_GECICI : SEMA);
  // Önlem türü (kontrol hiyerarşisi, Aralık 2026): eski dosyalara sütun eklenir; eski kayıtlarda boş kalır.
  for (const tablo of ['dof', 'onlem']) {
    if (!db.prepare(`PRAGMA table_info(${tablo})`).all().some((c) => c.name === 'onlem_turu')) db.exec(`ALTER TABLE ${tablo} ADD COLUMN onlem_turu TEXT`);
  }
  // Bağlantısız bildirim: telefonda bekleyen bildirim tekrar gönderilirse bir kez yazılsın (istemci kimliği).
  if (!db.prepare('PRAGMA table_info(bildirim)').all().some((c) => c.name === 'istemci_id')) db.exec('ALTER TABLE bildirim ADD COLUMN istemci_id TEXT');
  // Aralık 2026: kontrolün girildiği an (uzman, görmediği kaydı sonradan girilse de kuyrukta görür) ve yüklenen fotoğrafın
  // özeti (aynı fotoğraf bir DÖF'te ikinci kez kanıt sayılmaz). Eski kayıtlarda boş kalır.
  if (!db.prepare('PRAGMA table_info(kontrol)').all().some((c) => c.name === 'kayit')) db.exec('ALTER TABLE kontrol ADD COLUMN kayit INTEGER');
  if (!db.prepare('PRAGMA table_info(fotograf)').all().some((c) => c.name === 'ozet')) db.exec('ALTER TABLE fotograf ADD COLUMN ozet TEXT');
  // 17 Aralık 2026: puan kaydında "değerlendirme ekibinde kimler vardı" (RD Yön. md. 6; JSON [{rol, ad}]). Eski kayıtlarda boş kalır:
  // geçmişte ekip yazılmamıştı, sonradan uydurulmaz.
  if (!db.prepare('PRAGMA table_info(puan_gecmisi)').all().some((c) => c.name === 'ekip')) db.exec('ALTER TABLE puan_gecmisi ADD COLUMN ekip TEXT');
  // 18 Aralık 2026: "aynı olay" (aynı olayın ikinci bildirimi ilkine bağlanır, sayımlara bir kez girer) ve DÖF olayının türü
  // (NULL = durum değişikliği, 'sorumlu' = sorumlu değişikliği; dört göz ve geri çevirme yalnız durum olaylarına bakar).
  if (!db.prepare('PRAGMA table_info(bildirim)').all().some((c) => c.name === 'ayni_olay')) db.exec('ALTER TABLE bildirim ADD COLUMN ayni_olay TEXT');
  if (!db.prepare('PRAGMA table_info(dof_olay)').all().some((c) => c.name === 'tur')) db.exec('ALTER TABLE dof_olay ADD COLUMN tur TEXT');
  if (!gecici) eskiIzler(db);
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS bildirim_istemci ON bildirim (istemci_id) WHERE istemci_id IS NOT NULL');
  const hazir = new Map();
  /** Hazırlanmış sorgular önbelleklenir (aynı SQL tekrar derlenmez). */
  const q = (sql) => {
    let s = hazir.get(sql);
    if (!s) hazir.set(sql, (s = db.prepare(sql)));
    return s;
  };
  return {
    db,
    q,
    all: (sql, ...p) => q(sql).all(...p),
    get: (sql, ...p) => q(sql).get(...p),
    run: (sql, ...p) => q(sql).run(...p),
    /** Birden çok yazma tek işlemde: hepsi ya yazılır ya hiçbiri. */
    islem(fn) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const sonuc = fn();
        db.exec('COMMIT');
        return sonuc;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    meta(anahtar, deger) {
      if (deger === undefined) return q('SELECT deger FROM meta WHERE anahtar = ?').get(anahtar)?.deger ?? null;
      q('INSERT INTO meta (anahtar, deger) VALUES (?, ?) ON CONFLICT(anahtar) DO UPDATE SET deger = excluded.deger').run(anahtar, String(deger));
      return deger;
    },
    /** Sıradaki kimlik: "B-0042", "D-007". Önek + sıfırla doldurulmuş sayı. */
    // Sayaç meta tablosunda (yük testi, Aralık 2026): eski sorgu her eklemede tüm kimlikleri tarayıp sıralıyordu; kurum
    // veritabanında on binlerce bildirimde işlemcinin %9'u buydu. Sayaç yoksa (eski dosya) bir kez taranır. Kimliği
    // sayaç dışında yazan olursa (örnek veri üreteci) çakışmasın diye boş kimliğe kadar ilerlenir (birincil anahtar dizini).
    sonrakiId(tablo, onek, hane) {
      if (!['bildirim', 'dof', 'kontrol', 'fotograf', 'risk', 'onlem'].includes(tablo)) throw new Error('bilinmeyen tablo');
      const anahtar = `sira:${tablo}:${onek}`;
      let n = Number(q('SELECT deger FROM meta WHERE anahtar = ?').get(anahtar)?.deger || 0);
      if (!n) {
        const r = q(`SELECT id FROM ${tablo} WHERE id LIKE ? ORDER BY length(id) DESC, id DESC LIMIT 1`).get(onek + '%');
        n = r ? Number(r.id.slice(onek.length)) : 0;
      }
      let id;
      do { n += 1; id = onek + String(n).padStart(hane, '0'); } while (q(`SELECT 1 FROM ${tablo} WHERE id = ?`).get(id));
      q('INSERT INTO meta (anahtar, deger) VALUES (?, ?) ON CONFLICT(anahtar) DO UPDATE SET deger = excluded.deger').run(anahtar, String(n));
      return id;
    },
    denetim(kim, eylem, nesne, ayrinti, tarih = Date.now()) {
      q('INSERT INTO denetim (tarih, kim, eylem, nesne, ayrinti) VALUES (?, ?, ?, ?, ?)').run(tarih, kim, eylem, nesne ?? null, ayrinti == null ? null : JSON.stringify(ayrinti));
    },
    close: () => db.close(),
  };
}
