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
export const ACIK_EN_COK = 100; // bellekte açık tutulan alan sayısı (fazlası kapatılır, dosya kalır). Yük testi: 40 → p95 73 ms, 100 → 18 ms; bellek 171 → 215 MB (384 MB sınır)
// Kullanımdaki alan kapatılmaz (yük testi, Aralık 2026): alanı almış bir istek gövdesini okurken (await) alan kapanırsa
// "database is not open" ile 500 alıyordu. İlk düzeltme kapatmayı 5 sn ertelemekti; 500 eşzamanlı alanda her istek bir
// alan açıp birini kapattığı için bekleyen bağlantılar binlere çıktı, bellek 384 MB konteyner sınırını aştı. Doğrusu sayaç:
// ac(id, sahip) alanı sahibin (HTTP yanıtı) 'close' olayına kadar kullanımda sayar; fazlası yalnız boştakilerden kapanır.
// Bellekte açık alan sayısı böylece en çok ACIK_EN_COK + o an süren istek sayısıdır.

export function alanYoneticisi({ config, simdi = Date.now, log = () => {} }) {
  const demoDir = join(config.dataDir, 'demo');
  mkdirSync(demoDir, { recursive: true });
  const acik = new Map(); // kimlik → { store, son, kullanan }
  const ipSayac = new Map(); // ip özeti → [zamanlar]

  const dosya = (id) => join(demoDir, `${id}.db`);
  function kapatFazla() {
    if (acik.size <= ACIK_EN_COK) return;
    const bos = [...acik.entries()].filter(([, a]) => !a.kullanan).sort((a, b) => a[1].son - b[1].son).slice(0, acik.size - ACIK_EN_COK);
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
      let a = acik.get(id);
      if (!a) {
        if (!existsSync(dosya(id))) return null;
        a = { store: openStore(dosya(id), { gecici: true }), son: 0, kullanan: 0 };
        acik.set(id, a);
      }
      if (sahip) {
        a.kullanan++;
        sahip.once('close', () => { a.kullanan--; kapatFazla(); });
      }
      kapatFazla();
      if (an - a.son > 60_000) { try { utimesSync(dosya(id), new Date(an), new Date(an)); } catch { /* dosya silinmiş olabilir */ } }
      a.son = an;
      return a.store;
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
