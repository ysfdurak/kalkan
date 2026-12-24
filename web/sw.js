// Bağlantı yokken bildirim (KAL-06, 24 Aralık 2026). QR kapsama olmayan yerde okutulunca sayfa hiç açılmıyordu; telefondaki
// kuyruk ancak sayfa zaten açıksa çalışıyordu. Bu servis çalışanı yalnız sayfanın kendi dosyalarını saklar, /api'ye dokunmaz.
//
// Sürüm karmaşası olmasın diye:
//   - Bağlantı varken hiçbir şey saklanandan verilmez: sayfa her zaman sunucudan gelir (güncelleme bir kez açınca görünür).
//   - Dosyalar tek seferde, hepsi birden saklanır: biri alınamazsa eski takım olduğu gibi kalır, iki sürüm karışmaz.
//   - Sayfası saklanandan açılan pencere öteki dosyaları da saklanandan alır; sunucudan açılan pencere hiç almaz.
const DEPO = 'kalkan-bildirim', GECICI = 'kalkan-bildirim-yeni';
const DOSYALAR = ['./', 'app.js', 'style.css', 'favicon.svg', 'ortak-arayuz.js', 'ortak-zaman.js', 'geri-bildirim.js'];
const BEKLE_MS = 6000;   // zayıf çekimde istek dakikalarca asılı kalır: bu süreden sonra saklanan sayfa açılır
const kok = new URL('./', self.location).href;
const saklanandan = new Set();   // sayfası saklanandan açılan pencereler

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

/** Sayfa bağlantı varken açılınca ister: bütün dosyaları sunucudan alıp eskisinin yerine koyar. */
async function sakla(sahneler) {
  await caches.delete(GECICI);
  const yeni = await caches.open(GECICI);
  await yeni.addAll([...DOSYALAR, ...sahneler].map((y) => new Request(new URL(y, kok), { cache: 'reload' })));
  await caches.delete(DEPO);
  const depo = await caches.open(DEPO);
  for (const i of await yeni.keys()) await depo.put(i, await yeni.match(i));
  await caches.delete(GECICI);
}
self.addEventListener('message', (e) => {
  if (e.data?.tur !== 'sakla') return;
  const sahneler = (Array.isArray(e.data.sahneler) ? e.data.sahneler : []).filter((s) => /^sahne\/[a-z0-9-]+\.svg$/.test(s)).slice(0, 40);
  e.waitUntil(sakla(sahneler).then(() => e.ports[0]?.postMessage('tamam'), () => { /* yer yok ya da ağ koptu: eski takım durur */ }));
});

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  if (e.request.mode === 'navigate') {
    if (u.origin + u.pathname !== kok) return;
    e.respondWith((async () => {
      const ag = fetch(e.request);
      try {
        return await Promise.race([ag, new Promise((_, red) => { setTimeout(() => red(new Error('süre')), BEKLE_MS); })]);
      } catch {
        const sayfa = await (await caches.open(DEPO)).match(kok);
        if (!sayfa) return ag;   // hiç saklanmamış: tarayıcının kendi iletisi
        ag.catch(() => {});
        saklanandan.add(e.resultingClientId);
        return sayfa;
      }
    })());
    return;
  }
  if (saklanandan.has(e.clientId) && !u.pathname.startsWith('/api/')) e.respondWith(caches.open(DEPO).then((d) => d.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
