// Çalışma alanları.
//   Demo: her ziyaretçiye ayrı SQLite dosyası (data/demo/<kimlik>.db), sentetik veriyle dolu. Son kullanımdan
//         demoSaat sonra silinir; aynı anda en çok demoMax alan; IP başına saatte demoIpSaat alan.
//   Vitrin: demo kurulumunda MCP'nin okuduğu ortak alan (data/vitrin.db), her gün yeniden üretilir.
//   Kurum: tek dosya (data/kalkan.db), sentetik veri yok.
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openStore } from './store.js';
import { alaniDoldur, gunBasi, URETICI_SURUMU } from '../src/cekirdek/uretici.js';
import { KuralHatasi } from '../src/cekirdek/kurallar.js';

const KIMLIK = /^[A-Za-z0-9_-]{22}$/;
// Bellekte açık tutulan alan sayısı (fazlası kapatılır, dosya kalır) DEMO_MAX'tan türer: aynı anda en çok DEMO_MAX alan
// olabildiğine göre hepsi (ve vitrin) bellekte kalabilir. Eskiden sabit 100'dü, canlıda DEMO_MAX 200: 100'den çok etkin
// ziyaretçide neredeyse her istek alanı diskten yeniden açıyordu (gece yük testi, 20 Aralık 2026; Zimmet'te 15 Aralık'ta
// aynı nedenle 200'e çıkarılmıştı). Yük testi: 40 → p95 73 ms, 100 → 18 ms.
// Bellek hesabı: alan başına 0,22–0,26 MB (Kalkan, yerel ölçüm: 400 alan açıp sorgu) ile 0,45–0,6 MB (Zimmet ölçümü);
// hesapta üst değer 0,6 MB. Yük testinde 100 açık alanla en çok 147–193 MB; DEMO_MAX 200 → +100 × 0,6 = +60 MB ≈ 255 MB
// (384 MB kap sınırının %66'sı). DEMO_MAX tavandan büyük verilirse açık alan tavanda kalır (açılışta günlüğe yazılır; kap
// sınırı da büyütülmeli). Koruma: tests/alanlar.test.js, tests/alan-bellek.test.js.
// Tavan 300 → 200 (26 Aralık 2026): hesap yalnız açık alanların anonim belleğini sayıyordu. Gece yük testinde (DEMO_MAX 5000,
// 1000 ziyaretçi) 301 açık alanla anon bellek 223 MB, demo dosyalarının sayfaları 179 MB oldu: 384 MB'ı aşınca dosya
// sayfaları önbellekten düştü, yeniden açılan alan diskten okundu (disk beklemesi %19, olay döngüsü 432 ms). Bütçe dosya
// sayfalarını da sayar: Zimmet 200 alanla aynı kapta yeşil. Canlıda DEMO_MAX 200: değişmez, hepsi bellekte.
export const ACIK_TAVAN = 200;
/** Bellekte açık tutulacak alan sayısı: DEMO_MAX kadar demo alanı + vitrin, en çok ACIK_TAVAN + vitrin. */
export const acikEnCok = (demoMax) => Math.min(Math.max(1, Number(demoMax) || 1), ACIK_TAVAN) + 1;
// Kullanımdaki alan kapatılmaz (yük testi, Aralık 2026): alanı almış bir istek gövdesini okurken (await) alan kapanırsa
// "database is not open" ile 500 alıyordu. İlk düzeltme kapatmayı 5 sn ertelemekti; 500 eşzamanlı alanda her istek bir
// alan açıp birini kapattığı için bekleyen bağlantılar binlere çıktı, bellek 384 MB konteyner sınırını aştı. Doğrusu sayaç:
// ac(id, sahip) alanı sahibin (HTTP yanıtı) 'close' olayına kadar kullanımda sayar; fazlası yalnız boştakilerden kapanır.
// Bellekte açık alan sayısı böylece en çok acikEnCok(DEMO_MAX) + o an süren istek sayısıdır.

export function alanYoneticisi({ config, simdi = Date.now, log = () => {} }) {
  const demoDir = join(config.dataDir, 'demo');
  mkdirSync(demoDir, { recursive: true });
  const acik = new Map(); // kimlik → { store, son, kullanan }
  const ipSayac = new Map(); // ip özeti → [zamanlar]
  const enCok = acikEnCok(config.demoMax);
  let istek = 0, yenidenAcilis = 0; // alan isteyen istek ve diskten yeniden açılan alan sayısı (TANI satırı okur ve sıfırlar)
  if (config.demoMax > ACIK_TAVAN) log(`UYARI: DEMO_MAX ${config.demoMax}, bellekte en çok ${ACIK_TAVAN} demo alanı açık tutulur; fazlası her istekte diskten açılır.`);

  const dosya = (id) => join(demoDir, `${id}.db`);
  function kapatFazla() {
    if (acik.size <= enCok) return;
    const bos = [...acik.entries()].filter(([, a]) => !a.kullanan).sort((a, b) => a[1].son - b[1].son).slice(0, acik.size - enCok);
    for (const [id, a] of bos) { a.store.close(); acik.delete(id); }
  }
  const sayi = () => readdirSync(demoDir).filter((f) => f.endsWith('.db')).length;

  return {
    /** Yeni demo alanı. ipAnahtari: IP'nin tuzlu özeti (IP yazılmaz). */
    olustur(ipAnahtari) {
      const an = simdi();
      const liste = (ipSayac.get(ipAnahtari) || []).filter((t) => an - t < 3_600_000);
      if (liste.length >= config.demoIpSaat) throw new KuralHatasi('Bu bağlantıdan bu saat içinde çok sayıda deneme alanı açıldı. Biraz sonra tekrar deneyin.', { durum: 429 });
      if (sayi() >= config.demoMax) throw new KuralHatasi('Şu anda çok sayıda deneme alanı açık. Birkaç saat sonra tekrar deneyin.', { durum: 503 });
      const id = randomBytes(16).toString('base64url').slice(0, 22);
      const store = openStore(dosya(id), { gecici: true });
      alaniDoldur(store, an);
      acik.set(id, { store, son: an, kullanan: 0 });
      ipSayac.set(ipAnahtari, [...liste, an]);
      kapatFazla();
      return id;
    },
    /** Var olan demo alanını açar; yoksa ya da kimlik bozuksa null. sahip (HTTP yanıtı) verilirse alan, sahip
     *  'close' olayını yayana kadar kullanımda sayılır ve kapatılmaz. */
    ac(id, sahip) {
      if (typeof id !== 'string' || !KIMLIK.test(id)) return null;
      const an = simdi();
      istek++;
      let a = acik.get(id);
      if (!a) {
        if (!existsSync(dosya(id))) return null;
        a = { store: openStore(dosya(id), { gecici: true }), son: 0, kullanan: 0 };
        acik.set(id, a);
        yenidenAcilis++;
      }
      if (sahip) {
        a.kullanan++;
        sahip.once('close', () => { a.kullanan--; kapatFazla(); });
      }
      if (an - a.son > 60_000) { try { utimesSync(dosya(id), new Date(an), new Date(an)); } catch { /* dosya silinmiş olabilir */ } }
      // Son kullanım kapatmadan önce yazılır (Zimmet'teki düzeltme): yeniden açılan alan (son = 0) sahipsiz çağrıda en eski
      // sayılıp az önce açıldığı halde kapanmasın, çağıran kapalı veritabanı almasın.
      a.son = an;
      kapatFazla();
      return a.store;
    },
    /** TANI satırı için: açık ve kullanımdaki alan; son okumadan beri alan isteyen istek ve diskten yeniden açılan alan. */
    tani() {
      let kullanimda = 0;
      for (const a of acik.values()) if (a.kullanan) kullanimda++;
      const sonuc = { acik: acik.size, kullanimda, istek, yenidenAcilis };
      istek = 0; yenidenAcilis = 0;
      return sonuc;
    },
    /** Süresi dolan demo alanlarını siler. Saatlik çağrılır. */
    temizle() {
      const an = simdi(), sinir = config.demoSaat * 3_600_000;
      let silinen = 0;
      for (const f of readdirSync(demoDir)) {
        const tam = join(demoDir, f);
        const id = f.replace(/\.db(-wal|-shm)?$/, '');
        if (!KIMLIK.test(id)) continue;
        try {
          if (an - statSync(join(demoDir, `${id}.db`)).mtimeMs < sinir) continue;
        } catch { /* ana dosya yoksa yan dosyalar da gider */ }
        const a = acik.get(id);
        if (a?.kullanan) continue; // süren isteği olan alan bir sonraki temizlikte silinir
        if (a) { a.store.close(); acik.delete(id); }
        rmSync(tam, { force: true });
        if (f.endsWith('.db')) silinen++;
      }
      for (const [k, v] of ipSayac) if (!v.some((t) => an - t < 3_600_000)) ipSayac.delete(k);
      if (silinen) log(`Demo temizliği: ${silinen} alan silindi.`);
      return silinen;
    },
    /** Vitrin alanı (MCP için). Günü eskimişse yeniden üretilir. */
    vitrin() {
      const yol = join(config.dataDir, 'vitrin.db');
      let a = acik.get('vitrin');
      const tazeMi = (s) => s.meta('uretici') === URETICI_SURUMU && gunBasi(Number(s.meta('uretim_zamani'))) === gunBasi(simdi());
      if (a && tazeMi(a.store)) return a.store;
      if (a) { a.store.close(); acik.delete('vitrin'); }
      for (const ek of ['', '-wal', '-shm']) rmSync(yol + ek, { force: true });
      const store = openStore(yol);
      alaniDoldur(store, simdi());
      acik.set('vitrin', { store, son: Number.MAX_SAFE_INTEGER, kullanan: 0 });
      return store;
    },
    /** Bellekte açık alan sayısı (test ve izleme için). */
    acikSayisi: () => acik.size,
    kapat() { for (const a of acik.values()) a.store.close(); acik.clear(); },
  };
}
