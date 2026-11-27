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
const ACIK_EN_COK = 40; // bellekte açık tutulan alan sayısı (fazlası kapatılır, dosya kalır)

export function alanYoneticisi({ config, simdi = Date.now, log = () => {} }) {
  const demoDir = join(config.dataDir, 'demo');
  mkdirSync(demoDir, { recursive: true });
  const acik = new Map(); // kimlik → { store, son }
  const ipSayac = new Map(); // ip özeti → [zamanlar]

  const dosya = (id) => join(demoDir, `${id}.db`);
  function kapatFazla() {
    if (acik.size <= ACIK_EN_COK) return;
    const eski = [...acik.entries()].sort((a, b) => a[1].son - b[1].son).slice(0, acik.size - ACIK_EN_COK);
    for (const [id, a] of eski) { a.store.close(); acik.delete(id); }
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
      const store = openStore(dosya(id));
      alaniDoldur(store, an);
      acik.set(id, { store, son: an });
      ipSayac.set(ipAnahtari, [...liste, an]);
      kapatFazla();
      return id;
    },
    /** Var olan demo alanını açar; yoksa ya da kimlik bozuksa null. */
    ac(id) {
      if (typeof id !== 'string' || !KIMLIK.test(id)) return null;
      const an = simdi();
      let a = acik.get(id);
      if (!a) {
        if (!existsSync(dosya(id))) return null;
        a = { store: openStore(dosya(id)), son: 0 };
        acik.set(id, a);
        kapatFazla();
      }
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
      acik.set('vitrin', { store, son: Number.MAX_SAFE_INTEGER });
      return store;
    },
    kapat() { for (const a of acik.values()) a.store.close(); acik.clear(); },
  };
}
