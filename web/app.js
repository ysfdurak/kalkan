// Anonim kullanım ölçümü ve geri bildirim düğmesi (ortak servis: olcum.ysfdurak.com; kaynak: ysfdurak.com → sunucu/olcum).
// Yalnız resmî demo adresinde yüklenir: kurum kurulumları dışarıya hiç istek atmaz.
// Gönderilenler: ekran adı ("masa", "pano"…), yapılan işlemin adı ("bildirim gönderdi"), aktif süre, cihaz türü, dil. Bildirim, risk ya da kişi içeriği gönderilmez; çerez yok; DNT/GPC'ye uyar.
if (location.hostname === 'kalkan.ysfdurak.com') {
  window.olcumKuyruk ||= [];
  const s = document.createElement('script');
  s.src = 'https://olcum.ysfdurak.com/olcum.js';
  s.defer = true;
  s.dataset.proje = 'kalkan';
  document.head.appendChild(s);
} else {
  // Resmî demo dışında (kurum kurulumu, yerel kopya) ortak ölçüm yüklenmez; yerine ağ isteği göndermeyen
  // "Geri bildirim ver" düğmesi gelir (ysfdurak.com/sablonlar/geri-bildirim). Ayarı index.html'deki
  // <meta name="geri-bildirim">; kurum adresi ve kapatma sunucuda KALKAN_GERI_BILDIRIM_ADRES / KALKAN_GERI_BILDIRIM=kapali.
  const g = document.createElement('script');
  g.src = '/geri-bildirim.js';
  g.defer = true;
  document.head.appendChild(g);
}

// Kalkan arayüzü: tek sayfa, adres çubuğundaki # ile gezinir (#/masa, #/risk/R-01…).
// Güvenlik: sayfaya giden her metin textContent ile yazılır; innerHTML kullanılmaz. Stil yalnız style.css ve CSSOM.
'use strict';

const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';

/** el('li', { class: 'x', onclick: f }, 'metin', çocuk) */
function el(etiket, ozellik = {}, ...cocuklar) {
  const e = document.createElement(etiket);
  for (const [k, v] of Object.entries(ozellik || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  ekle(e, cocuklar);
  return e;
}
function ekle(e, cocuklar) {
  for (const c of cocuklar.flat(Infinity)) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}
function svg(etiket, ozellik = {}, ...cocuklar) {
  const e = document.createElementNS(NS, etiket);
  for (const [k, v] of Object.entries(ozellik || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, String(v));
  }
  for (const c of cocuklar.flat(Infinity)) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}

// --- Biçim -----------------------------------------------------------------------------
const GUN = 86_400_000;
const tarih = (t) => (t ? new Date(t).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' }) : '–');
const tarihSaat = (t) => (t ? new Date(t).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–');
const sayi = (x) => (x == null ? '–' : Number(x).toLocaleString('tr-TR', { maximumFractionDigits: 1 }));
function once(t) {
  const g = Math.floor((Date.now() - t) / GUN);
  if (g <= 0) return 'bugün';
  if (g === 1) return 'dün';
  if (g < 30) return `${g} gün önce`;
  if (g < 365) return `${Math.round(g / 30)} ay önce`;
  return `${Math.round(g / 365)} yıl önce`;
}
const isoGun = (t = Date.now()) => OrtakZaman.trGunu(t);

// --- Durum ---------------------------------------------------------------------------
const D = { oturum: null, demo: true, alan: false, katalog: null };
const ROL_ANASAYFA = { calisan: '#/bildir', amir: '#/bugun', uzman: '#/masa', mudur: '#/pano' };
const MENU = {
  calisan: [['#/bildir', 'Bildir'], ['#/takip', 'Bildirimim ne oldu?']],
  amir: [['#/bugun', 'Bugün'], ['#/bildir', 'Bulgu / bildirim'], ['#/kontroller', 'Kontroller'], ['#/harita', 'Harita'], ['#/riskler', 'Risk kaydı']],
  uzman: [['#/masa', 'Masam'], ['#/riskler', 'Risk kaydı'], ['#/dof', 'DÖF'], ['#/kontroller', 'Kontroller'], ['#/harita', 'Harita'], ['#/denetim', 'Denetim kaydı'], ['#/ayarlar', 'Ayarlar']],
  mudur: [['#/pano', 'Pano'], ['#/riskler', 'Risk kaydı'], ['#/dof', 'DÖF'], ['#/harita', 'Harita'], ['#/denetim', 'Denetim kaydı'], ['#/ayarlar', 'Ayarlar']],
};

class ApiHatasi extends Error {
  constructor(mesaj, durum, kod, ayrinti) { super(mesaj); this.durum = durum; this.kod = kod; this.ayrinti = ayrinti; }
}
// fetch yalnız ağ düzeyinde (bağlantı yok, DNS, sunucu kapalı) düşer ve tarayıcının ham İngilizce iletisini taşır ("Failed to
// fetch" Chrome'da, "Load failed" Safari'de). Kullanıcı ne olduğunu ve ne yapacağını Türkçe görsün. Hata durum 0 ve ag=true ile
// işaretlenir: bağlantısız kuyruk ve ekranlar onu ağ hatası olarak tanımaya devam eder.
// (Kullanıcı gibi deneyen ajan, ortak gece yük testi, Aralık 2026.)
const BAGLANTI_OKU = 'Sunucuya ulaşılamıyor. İnternet bağlantını kontrol et; bağlantı gelince sayfayı yenile.';
// Yazma isteği sunucuya ulaşıp yalnız yanıtı kaybolmuş olabilir: "kaydedilmedi" demek yanlış, ikinci kayıt açtırıyordu (1 Ocak 2027).
const BAGLANTI_YAZ = 'Bağlantı koptu, kaydedilip edilmediği bilinmiyor. Yazdıkların silinmedi; bağlantı gelince tekrar dene.';
// 200 durumuyla HTML: araya giren ağ girişi ya da vekil sayfası. Sunucuya hiç ulaşılmadı; "kaydedildi" denmez.
const YANIT_OKU = 'Sunucudan beklenmeyen bir yanıt geldi. Araya ağın giriş sayfası girmiş olabilir; sayfayı yenile.';
const YANIT_YAZ = 'Sunucudan beklenmeyen bir yanıt geldi, kaydedilmemiş olabilir. Araya ağın giriş sayfası girmiş olabilir: yeni bir sekmede aç, sonra burada tekrar dene. Yazdıkların silinmedi.';
function baglantiHatasi(kayit, sebep, yanit = false) {
  const m = yanit ? (kayit ? YANIT_YAZ : YANIT_OKU) : kayit ? BAGLANTI_YAZ : BAGLANTI_OKU;
  const h = new ApiHatasi(m, 0, 'ag'); h.ag = true; h.cause = sebep; return h;
}
/**
 * Anonim ölçümde sayılan işlemler (1 Ocak 2027): istek başarıyla bitince yalnız adı gider ("islem:bildirim"). Kod, kişi, not ve
 * gövde gitmez. window.olcumKuyruk yalnız resmî demo adresinde vardır; kurum kurulumunda bu işlev hiçbir şey yapmaz.
 * Yol listesi sunucudaki uçlarla tests/islem-olcumu.test.js'de karşılaştırılır.
 */
const OLCUM_ISLEM = [
  [/^bildirim$/, 'islem:bildirim'],
  [/^bildirimler\/[^/]+\/isle$/, 'islem:bildirim_isle'],
  [/^riskler\/[^/]+\/(?:puan|gozden)$/, 'islem:risk_degerlendir'],
  [/^dof$/, 'islem:dof_ac'],
  [/^dof\/[^/]+\/durum$/, 'islem:dof_durum'],
  [/^kontroller$/, 'islem:kontrol'],
];
function olcumIslem(yol) {
  const ad = OLCUM_ISLEM.find(([k]) => k.test(yol))?.[1];
  if (ad && window.olcumKuyruk) window.olcumKuyruk.push(['olay', ad]);
}
async function api(yol, govde, secenek = {}) {
  const istek = { method: govde === undefined ? 'GET' : 'POST', headers: {}, credentials: 'same-origin' };
  if (govde !== undefined) {
    if (govde instanceof Blob) { istek.body = govde; istek.headers['Content-Type'] = govde.type || 'application/octet-stream'; }
    else { istek.body = JSON.stringify(govde); istek.headers['Content-Type'] = 'application/json'; }
  }
  // Sayfanın açıldığı hesap: başka sekmede hesap değiştiyse sunucu 409 döner, işlem yeni kişinin adına yazılmaz.
  if (D.oturum && !D.demo) istek.headers['X-Hesap'] = encodeURIComponent(D.oturum.kisi);
  let r;
  try { r = await fetch(`api/${yol}`, istek); } catch (e) { throw baglantiHatasi(istek.method !== 'GET', e); }
  const veri = await r.json().catch((e) => { if (r.ok) throw baglantiHatasi(istek.method !== 'GET', e, true); return {}; });
  if (!r.ok) {
    if (veri.kod === 'alan_yok' && !secenek.sessiz) { D.alan = false; location.hash = '#/'; }
    throw new ApiHatasi(veri.hata || 'İstek başarısız oldu.', r.status, veri.kod, veri.ayrinti);
  }
  if (govde !== undefined) olcumIslem(yol);
  return veri;
}

/**
 * Bağlantısız bildirim kuyruğu (IndexedDB). Raf arasında ya da şarj odasında bağlantı yoksa ramak kala ve saha turu
 * bulgusu telefonda saklanır; fotoğraf dosyası da (Blob olarak) birlikte. Bağlantı gelince, sayfa açılınca ve dakikada bir
 * gönderilir. Her bildirimin istemciId'si vardır: sunucu aynı bildirimi iki kez yazmaz. Adlı bildirim yazanın kimliğini
 * taşır (ortak telefonda başkası girince onun adıyla gitmesin); anonim bildirimde telefonda da kimlik tutulmaz.
 */
const istemciKimligi = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);
/** Form başına kimlik: aynı içerikle yeniden basmak (yanıtı kaybolan kayıt) ikinci kayıt açmaz; içerik değişirse yeni kayıttır. */
function tekKayit() {
  let son = null, kimlik = null;
  return (govde) => {
    const icerik = JSON.stringify(govde);
    if (icerik !== son) { son = icerik; kimlik = istemciKimligi(); }
    return { ...govde, istemciId: kimlik };
  };
}
const agHatasi = (e) => e instanceof TypeError || e?.ag === true;
function kuyrukIslem(mod, fn) {
  return new Promise((ok, red) => {
    const ac = indexedDB.open('kalkan-kuyruk', 1);
    ac.onupgradeneeded = () => ac.result.createObjectStore('bildirim', { keyPath: 'istemciId' });
    ac.onerror = () => red(ac.error);
    ac.onsuccess = () => {
      const t = ac.result.transaction('bildirim', mod);
      const r = fn(t.objectStore('bildirim'));
      t.oncomplete = () => { ac.result.close(); ok(r?.result); };
      // Depo dolunca tarayıcı bazen yalnız abort der (error gelmez): dinlenmezse söz hiç bitmez, bildirim sessizce kaybolurdu
      t.onerror = t.onabort = () => { ac.result.close(); red(t.error || new Error('depo')); };
    };
  });
}
const kuyruk = {
  ekle: (k) => kuyrukIslem('readwrite', (s) => s.put(k)),
  liste: () => kuyrukIslem('readonly', (s) => s.getAll()).catch(() => []),
  sil: (id) => kuyrukIslem('readwrite', (s) => s.delete(id)),
};
/**
 * Ortak cihaz (karar 19 Aralık 2026, C): kurum, vardiyanın ortak tabletine QR'ı `?ortak=1` ile açtırır. O cihazda takip kodu
 * hiç saklanmaz, yalnız gönderince ekranda bir kez gösterilir; yoksa sonraki kişi (amir dahil) öncekilerin kodunu görüyordu.
 * İşaret cihazda kalır (adres paylaşılmasa da tablet ortak kalır); `ortak=0` ile kaldırılamaz, kaldırmak için site verisi silinir.
 */
const ORTAK_CIHAZ = 'kalkan_ortak_cihaz';
const ortakCihaz = () => { try { return localStorage.getItem(ORTAK_CIHAZ) === '1'; } catch { return false; } };
function ortakCihazYap() {
  try { localStorage.setItem(ORTAK_CIHAZ, '1'); localStorage.removeItem('kalkan_takiplerim'); } catch { /* özel pencere: zaten saklanmaz */ }
}
let tekSeferlikKod = null;   // ortak cihazda "Durumuna bak": kod adrese (tarayıcı geçmişine) yazılmaz, yalnız bellekte bir kez
/** Takip kodları telefonda saklanır (son 10): ad vermeden bildiren kişi kodunu kaybetmesin. Ortak cihazda saklanmaz. */
const takiplerim = {
  oku: () => { if (ortakCihaz()) return []; try { return JSON.parse(localStorage.getItem('kalkan_takiplerim') || '[]'); } catch { return []; } },
  ekle(kod) { if (ortakCihaz()) return; try { localStorage.setItem('kalkan_takiplerim', JSON.stringify([{ kod, tarih: Date.now() }, ...this.oku().filter((x) => x.kod !== kod)].slice(0, 10))); } catch { /* özel pencere */ } },
};
let bekleyenKart = null;   // ekranda duran "telefonda saklandı" kartı: bildirim gidince kodla değişir
/** Bekleyen kaydın neyi beklediği: ağ (kendiliğinden gider), giriş (yazan kişi ya da oturum), düzeltme (sunucu içeriği reddetti). */
function beklemeNedeni(k) {
  if (k.hata) return 'duzelt';
  return k.bekle === 'giris' || (k.kisi && D.oturum?.kisi !== k.kisi) ? 'giris' : 'ag';
}
async function bekleyenSerit() {
  const l = await kuyruk.liste(), s = $('bekleyen-serit');
  const grup = (n) => l.filter((k) => beklemeNedeni(k) === n);
  const ag = grup('ag'), giris = grup('giris'), duzelt = grup('duzelt');
  const adlar = [...new Set(giris.map((k) => k.ad).filter(Boolean))].join(', ');
  s.classList.toggle('gizli', !l.length);
  s.replaceChildren();
  ekle(s, [
    ag.length ? el('span', {}, `${ag.length} bildirim telefonda bekliyor: bağlantı gelince ya da sınır açılınca kendiliğinden gönderilecek. `) : null,
    giris.length ? el('span', {}, `${giris.length} bildirim telefonda duruyor, kaybolmadı: ${adlar || 'bir yetkili'} giriş yapınca gönderilecek. `) : null,
    duzelt.map((k) => el('span', {}, `Bir bildirim gönderilemedi (${k.hata}) `, el('a', { href: `#/bildir?bekleyen=${k.istemciId}` }, 'Formda aç, düzelt'), ' ')),
  ]);
}
let sonKod = null;                  // sahadaki QR'ın en son okunan kodu (kod değiştiyse bekleyenler yenisiyle gider)
const yuklenenler = new Map();      // istemciId → { kim, idler }: yeniden denemede aynı fotoğraf tekrar yüklenmesin (yalnız bellekte)
/**
 * Bekleyenleri gönderir. Kural: metin ancak sunucu kaydettiyse telefondan silinir.
 *   ağ yok → dur; sunucu meşgul ya da sınır → sonra; 401/403 → giriş bekle; fotoğraf reddi → fotoğrafsız gönder; içerik reddi → düzeltmeye aç.
 */
async function kuyruguGonder() {
  if (!window.indexedDB) return;
  if (kuyruguGonder.calisiyor) { kuyruguGonder.yine = true; return; }
  kuyruguGonder.calisiyor = true;
  try {
    for (const k of await kuyruk.liste()) {
      if (k.kisi && D.oturum?.kisi !== k.kisi) continue;   // adlı bildirim yalnız yazanın oturumuyla gider
      const kim = D.oturum?.kisi ?? '';
      const kod = sonKod || k.govde.kod;
      let yuklu = yuklenenler.get(k.istemciId);
      if (yuklu?.kim !== kim) yuklenenler.set(k.istemciId, yuklu = { kim, idler: [] });
      try {
        while (yuklu.idler.length < (k.dosyalar || []).length) {
          const f = k.dosyalar[yuklu.idler.length];
          try { yuklu.idler.push((await api(`fotograf${kod ? `?kod=${encodeURIComponent(kod)}` : ''}`, f, { sessiz: true })).id); } catch (e) {
            if (e.durum !== 400 && e.durum !== 413) throw e;
            k.dosyalar = k.dosyalar.filter((x) => x !== f);   // kabul edilmeyen fotoğraf metni tutmasın
            k.fotoAtildi = true;
            await kuyruk.ekle(k);
          }
        }
        const r = await api('bildirim', { ...k.govde, kod, yazan: k.kisi, fotolar: [...(k.sahneler || []), ...yuklu.idler] }, { sessiz: true });
        await kuyruk.sil(k.istemciId);
        yuklenenler.delete(k.istemciId);
        takiplerim.ekle(r.takip);
        // Ortak cihazda kod bildiren ekrandaysa (kart) bir kez görünür; bildirimde yazmaz, cihazı o an tutan başkası olabilir.
        toast(`Bekleyen bildirim gönderildi${k.fotoAtildi ? ' (fotoğraf kabul edilmedi, metin fotoğrafsız gitti)' : ''}.${ortakCihaz() ? '' : ` Takip kodu: ${r.takip}`}`);
        if (bekleyenKart?.id === k.istemciId && bekleyenKart.kok.isConnected) bekleyenKart.goster(r);
      } catch (e) {
        if (agHatasi(e)) break;
        if (!e.durum) throw e;
        const bekle = e.durum === 401 || e.durum === 403 ? 'giris' : undefined;
        const hata = !bekle && e.durum < 500 && ![408, 429].includes(e.durum) ? e.message : undefined;
        if (k.bekle !== bekle || k.hata !== hata) await kuyruk.ekle({ ...k, bekle, hata });
      }
    }
  } finally {
    kuyruguGonder.calisiyor = false;
    bekleyenSerit();
    if (kuyruguGonder.yine) { kuyruguGonder.yine = false; kuyruguGonder(); }
  }
}

let toastZaman;
function toast(m) {
  const t = $('toast');
  t.textContent = m;
  t.classList.add('goster');
  clearTimeout(toastZaman);
  toastZaman = setTimeout(() => t.classList.remove('goster'), 3600);
}

/** Bir düğmeyi işlem süresince kilitler, hatayı formun altına yazar. */
async function islem(dugme, hataYeri, fn) {
  dugme.disabled = true;
  if (hataYeri) { hataYeri.textContent = ''; hataYeri.classList.add('gizli'); }
  try { return await fn(); } catch (e) {
    if (hataYeri) { hataYeri.textContent = e.message; hataYeri.classList.remove('gizli'); } else toast(e.message);
    return undefined;
  } finally { dugme.disabled = false; }
}
const hataKutusu = () => el('p', { class: 'form-hata gizli', role: 'alert' });

// --- Ortak parçalar ---------------------------------------------------------------------
function rozetR(R, sinifKod, sinifAd) {
  return el('span', { class: `rozet r ${sinifKod}`, title: `Fine-Kinney R = ${sayi(R)}` }, `${sayi(R)} · ${sinifAd}`);
}
const SINIF_AD = () => Object.fromEntries(D.katalog.siniflar.map((s) => [s.kod, s.ad]));
function sinifBul(R) { return D.katalog.siniflar.find((s) => (s.ustu ? R > s.alt : R >= s.alt)) || D.katalog.siniflar.at(-1); }
const R_hesap = (o, f, s) => Math.round(o * f * s * 10) / 10;
function dofRozet(d) {
  const sinif = d.gecikti ? 'kotu' : d.durum === 'dogrulama' ? 'uyari' : d.durum === 'kapandi' ? 'iyi' : d.durum === 'iptal' ? 'gri' : 'ana';
  return el('span', { class: `rozet ${sinif}` }, d.gecikti ? `${d.durumAd} · termin geçti` : d.kalicilikBekliyor ? `${d.durumAd} · 30. gün fotoğrafı bekleniyor` : d.durumAd);
}
const KONTROL_SINIF = { uygunsuz: 'kotu', gecti: 'kotu', yok: 'kotu', yaklasiyor: 'uyari', zamaninda: 'iyi' };
function kontrolRozet(durum) {
  const k = durum.durum;
  const ek = k === 'gecti' ? ` · ${-durum.kalanGun} gün` : k === 'yaklasiyor' ? ` · ${durum.kalanGun} gün kaldı` : '';
  const kismen = durum.son?.sonuc === 'kismen';
  return el('span', { class: `rozet ${k === 'zamaninda' && kismen ? 'uyari' : KONTROL_SINIF[k]}` }, D.katalog.kontrolDurumlari[k] + ek + (kismen ? ' · kısmen uygun' : ''));
}
/** Uygunsuz ekipmanda bir yıl sonrası "sonraki kontrol" değildir: onarım sonrası yeniden kontrol bekler. */
const sonrakiKontrol = (durum) => (durum.durum === 'uygunsuz' ? 'yeniden kontrol bekliyor' : tarih(durum.sonraki));
function fotoSira(fotolar) {
  if (!fotolar?.length) return null;
  const ASAMA = { kanit: 'Kanıt', once: 'Önce', sonra: 'Sonra', kalicilik: '30. gün', rapor: 'Rapor' };
  return el('div', { class: 'foto-sira' }, fotolar.map((f) => el('figure', {},
    el('img', { src: f.url, alt: f.sahne ? (D.katalog.sahneler.find((s) => s.kod === f.sahne)?.ad || 'Sahne görseli') : 'Kanıt fotoğrafı', loading: 'lazy' }),
    el('figcaption', {}, `${ASAMA[f.asama] || f.asama} · ${tarih(f.tarih)}`))));
}
function bolum(baslik, aciklama, ...icerik) {
  return el('section', { class: 'kart' }, el('h2', {}, baslik), aciklama ? el('p', { class: 'soluk kucuk' }, aciklama) : null, icerik);
}
/** Excel'e aktarma bağlantısı (CSV; Türkçe Excel'de doğrudan açılır). */
function disaAktar(yol) {
  return el('a', { class: 'dugme ikincil', href: yol, download: '' }, 'Excel\'e aktar (CSV)');
}

function sayfaBasi(baslik, aciklama, ...sag) {
  return el('div', { class: 'sayfa-bas' }, el('div', {}, el('h1', {}, baslik), aciklama ? el('p', {}, aciklama) : null), sag.length ? el('div', { class: 'dugmeler' }, sag) : null);
}

/**
 * Fotoğraf seçici. Demoda hazır sahne görselleri (gerçek fotoğraf yüklenmez); kurumda kameradan ya da dosyadan.
 * Döner: { dugum, al: async () => [kimlik/sahne kodu] }
 */
function fotoSecici({ etiket = 'Fotoğraf (isteğe bağlı)', enCok = 3, kod = null } = {}) {
  if (D.demo) {
    const secili = new Set();
    const not = el('p', { class: 'ipucu', role: 'status' }, `En çok ${enCok} görsel seçilebilir.`);
    const izgara = el('div', { class: 'sahne-sec', role: 'group', 'aria-label': etiket });
    for (const s of D.katalog.sahneler) {
      const b = el('button', { type: 'button', 'aria-pressed': 'false', onclick: () => {
        if (secili.has(s.kod)) secili.delete(s.kod); else if (secili.size < enCok) secili.add(s.kod);
        else { not.textContent = `En çok ${enCok} görsel: yenisi için önce birini bırak.`; not.className = 'form-hata'; return; }
        not.textContent = `${secili.size} / ${enCok} görsel seçildi.`; not.className = 'ipucu';
        b.setAttribute('aria-pressed', String(secili.has(s.kod)));
      } }, el('img', { src: `sahne/${s.kod}.svg`, alt: '' }), el('span', {}, s.ad));
      izgara.append(b);
    }
    return {
      dugum: el('div', {}, el('label', {}, etiket), el('p', { class: 'ipucu' }, 'Demoda gerçek fotoğraf yüklenmez: iş yeri fotoğrafında yüz, plaka ya da ticari bilgi olabilir. Sahneye en yakın görseli seç.'), izgara, not),
      al: async () => [...secili],
      dosyalar: () => [],
    };
  }
  const yuklenen = new WeakMap();   // kayıt reddedilip yeniden denenirse aynı dosya ikinci kez yüklenmez
  const girdi = el('input', { type: 'file', accept: 'image/jpeg,image/png', multiple: enCok > 1,
    onchange: () => {   // fazlası sessizce atılmaz: hangi fotoğrafların gideceği seçince görünür
      const f = [...girdi.files], fazla = f.length - enCok;
      not.hidden = fazla <= 0;
      not.textContent = fazla > 0 ? `En çok ${enCok} fotoğraf gönderilir. ${f.length} seçtin; yalnız şunlar gidecek: ${f.slice(0, enCok).map((x) => x.name.slice(0, 40)).join(', ')}. Başkasını istiyorsan yeniden seç.` : '';
    } });
  const not = el('p', { class: 'form-hata', role: 'alert', hidden: true });
  return {
    dugum: el('div', {}, el('label', {}, etiket, girdi), not, el('p', { class: 'ipucu' }, `En çok ${enCok} fotoğraf. ` + 'JPEG ya da PNG, en çok 3 MB. Konum ve cihaz bilgisi sunucuda silinir. Yüz ve plaka çekmemeye özen gösterin.')),
    al: async () => {
      const idler = [];
      for (const f of [...girdi.files].slice(0, enCok)) {
        if (f.size > 3 * 1024 * 1024) throw new Error(`${f.name} 3 MB'tan büyük.`);
        if (!yuklenen.has(f)) yuklenen.set(f, (await api(`fotograf${kod ? `?kod=${encodeURIComponent(kod)}` : ''}`, f)).id);
        idler.push(yuklenen.get(f));
      }
      return idler;
    },
    dosyalar: () => [...girdi.files].slice(0, enCok),
  };
}

/**
 * Yerleşim planı (SVG, 1000 × 600). bolgeRenk: kod → sınıf; noktalar: bildirimler; varliklar: kontrol durumu.
 * tikla(x, y, bolge) verilirse plan dokunulabilir olur.
 */
function plan({ bolgeRenk = {}, bolgeYazi = {}, noktalar = [], varliklar = [], isaret = null, secili = null, tikla = null, baslik = 'Depo yerleşim planı' }) {
  const s = svg('svg', { viewBox: '0 0 1000 600', class: 'plan', role: 'img', 'aria-label': baslik });
  const yazilar = [];   // en üste çizilir: işaretler bölge adını örtmesin
  s.append(svg('title', {}, baslik));
  for (const b of D.katalog.bolgeler) {
    const r = svg('rect', { x: b.x + 2, y: b.y + 2, width: b.w - 4, height: b.h - 4, rx: 10, class: `bolge${secili === b.kod ? ' secili' : ''}`, 'data-kod': b.kod });
    const sinif = bolgeRenk[b.kod];
    r.style.fill = sinif ? `var(--c-${sinif})` : 'var(--ana-acik)';
    r.style.fillOpacity = sinif === 'tolerans_yok' ? '0.55' : sinif ? '0.32' : '1';   // en ağır sınıf en koyu görünür
    r.append(svg('title', {}, b.ad));
    const yy = b.y + (b.kod === 'MK' ? 110 : 48);
    s.append(r);
    yazilar.push(svg('text', { x: b.x + 18, y: yy }, b.kisa || b.ad));
    if (bolgeYazi[b.kod]) yazilar.push(svg('text', { x: b.x + 18, y: yy + 32, class: 'ince' }, bolgeYazi[b.kod]));
  }
  for (const i of D.katalog.isaretler) s.append(svg('text', { x: i.x, y: i.y + 26, class: 'ince', 'text-anchor': i.x > 900 ? 'end' : i.x < 20 ? 'start' : 'middle' }, i.ad));
  for (const v of varliklar) {
    const renk = { uygunsuz: 'var(--kotu)', gecti: 'var(--kotu)', yok: 'var(--kotu)', yaklasiyor: 'var(--uyari)', zamaninda: 'var(--iyi)' }[v.durum];
    const g = svg('g', {}, svg('title', {}, `${v.ad}: ${D.katalog.kontrolDurumlari[v.durum]}`), svg('rect', { x: v.x - 9, y: v.y - 9, width: 18, height: 18, rx: 3 }));
    g.lastChild.style.fill = renk;
    g.lastChild.style.stroke = 'var(--kart)';
    g.lastChild.style.strokeWidth = '3';
    s.append(g);
  }
  for (const n of noktalar) {
    const yeni = n.durum === 'yeni';
    const c = n.tur === 'ramak_kala'
      ? svg('circle', { cx: n.x, cy: n.y, r: yeni ? 13 : 9 })
      : svg('path', { d: `M${n.x} ${n.y - 11} L${n.x + 11} ${n.y} L${n.x} ${n.y + 11} L${n.x - 11} ${n.y} Z` });
    c.style.fill = n.tur === 'ramak_kala' ? 'var(--vurgu)' : 'var(--ana)';
    c.style.stroke = yeni ? 'var(--yazi)' : 'var(--kart)';
    c.style.strokeWidth = yeni ? '4' : '2';
    c.append(svg('title', {}, `${n.tur === 'ramak_kala' ? 'Ramak kala' : 'Saha bulgusu'} · ${tarih(n.tarih)}${yeni ? ' · işlenmedi' : ''}`));
    s.append(c);
  }
  if (isaret) {
    const m = svg('circle', { cx: isaret.x, cy: isaret.y, r: 14 });
    m.style.fill = 'var(--vurgu)'; m.style.stroke = '#fff'; m.style.strokeWidth = '4';
    s.append(m);
  }
  s.append(...yazilar);
  if (tikla) {
    s.addEventListener('click', (e) => {
      const p = s.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
      const q = p.matrixTransform(s.getScreenCTM().inverse());
      const b = D.katalog.bolgeler.find((z) => q.x >= z.x && q.x <= z.x + z.w && q.y >= z.y && q.y <= z.y + z.h);
      if (b) tikla(Math.round(q.x), Math.round(q.y), b.kod);
    });
  }
  return s;
}
function planLejanti() {
  return el('div', { class: 'lejant' },
    D.katalog.siniflar.map((s) => el('span', {}, el('i', { class: s.kod }), s.ad)),
    el('span', {}, '● ramak kala (son 30 gün)'), el('span', {}, '◆ saha bulgusu'), el('span', {}, '■ kontrol edilen ekipman (yeşil zamanında, sarı yaklaşıyor, kırmızı geçti/uygunsuz)'),
    el('span', {}, 'Kalın çerçeve: henüz işlenmedi'), el('span', {}, 'Forklift ve reach truck gezicidir, planda yoktur; durumları Kontroller ekranında'));
}

// --- Sayfalar -------------------------------------------------------------------------
const SAYFALAR = {};

/** Başlangıç: demo alanı aç ya da rol seç; kurumda giriş. */
SAYFALAR[''] = async (main) => {
  if (D.demo && !D.alan) {
    const hata = hataKutusu();
    const dugme = el('button', { class: 'dugme', type: 'button', onclick: () => islem(dugme, hata, async () => {
      await api('demo', {}); D.alan = true; await oturumYenile(); location.hash = '#/'; yonlendir();
    }) }, 'Deneme alanını aç');
    main.append(
      el('section', { class: 'kart' },
        el('h1', {}, 'Risk değerlendirmesi dolapta durmasın.'),
        el('p', {}, 'Kalkan, sahadan gelen her ramak kala bildirimini, saha turu fotoğrafını ve süresi geçen kontrolü risk kaydına kanıt olarak bağlar. Puanı İSG uzmanı değiştirir; her değişikliğin arkasında kanıt, tarih ve onaylayan durur.'),
        el('ul', {}, el('li', {}, 'Çalışan 30 saniyede, istersen adını vermeden bildirir; takip koduyla ne olduğunu görür.'),
          el('li', {}, 'Düzeltici faaliyet (DÖF) "yapıldı" demekle kapanmaz: uzman onayı ve 30. gün fotoğrafı ister.'),
          el('li', {}, 'Süresi geçen raf, forklift, yangın tüpü ve elektrik kontrolü ilgili riski gözden geçirme kuyruğuna alır.')),
        el('p', { class: 'soluk kucuk' }, 'Deneme alanı Yıldız Ev & Yaşam adlı kurgusal deponun son 12 ayının sentetik verisiyle açılır. Yalnız sana aittir, 24 saat sonra silinir.'),
        el('div', { class: 'dugmeler' }, dugme), hata));
    return;
  }
  if (!D.demo && !D.oturum) return girisSayfasi(main);
  main.append(sayfaBasi('Kimin gözünden bakmak istersin?', 'Rolü istediğin an üstteki menüden değiştirebilirsin. Aynı veriye dört farklı iş açısından bakılır.'));
  const ROL_ACIKLAMA = {
    calisan: ['Çalışan', 'Telefondan ramak kala bildir, takip koduyla ne olduğunu gör. Risk kaydını görmez.'],
    amir: ['Operasyon yöneticisi', 'Saha turunda bulgu aç, sana atanan DÖF\'leri yürüt, periyodik kontrol gir.'],
    uzman: ['İSG uzmanı', 'Bildirimleri riske bağla, puanı kanıtla güncelle, DÖF aç ve doğrula.'],
    mudur: ['Depo müdürü', 'Karar gerektirenleri tek ekranda gör: esaslı riskler, geciken işler, eğilim.'],
  };
  main.append(el('div', { class: 'rol-kartlari' }, Object.entries(ROL_ACIKLAMA).map(([rol, [ad, ac]]) => el('button', {
    class: 'rol-karti', type: 'button', onclick: () => soyleyerek(async () => { await rolSec(rol); location.hash = ROL_ANASAYFA[rol]; }),
  }, el('b', {}, ad), el('span', { class: 'soluk' }, ac)))));
  if (D.demo) {
    main.append(bolum('3 dakikalık deneme', 'Projenin özü bu zincir: bildirim → kanıt → puan → faaliyet → doğrulama.',
      el('ol', { class: 'adimlar' },
        el('li', {}, el('b', {}, 'Çalışan: '), 'Rampa 3\'te bir ramak kala bildir, takip kodunu not et.'),
        el('li', {}, el('b', {}, 'İSG uzmanı: '), 'Masanda bildirimi R-01\'e bağla. R-01\'in önerilerini oku: ramak kala, Risk Değerlendirmesi Yönetmeliği md. 12(2)(ç) gereği gözden geçirme ister; ayrıca son 90 günde 3 ramak kala geldiği için Kalkan olasılığı yükseltmeyi önerir.'),
        el('li', {}, el('b', {}, 'İSG uzmanı: '), 'Doğrulama bekleyen FL-07 DÖF\'ünü onayla ya da gerekçeyle geri çevir.'),
        el('li', {}, el('b', {}, 'Çalışan: '), 'Takip koduyla bildiriminin ne olduğuna bak.'),
        el('li', {}, el('b', {}, 'Depo müdürü: '), 'Panoda bu hafta karar gerektirenlere bak.'))));
  }
};
SAYFALAR.giris = SAYFALAR[''];   // kurum girişi (OIDC) hata iletisiyle buraya döner

function girisSayfasi(main) {
  const eposta = el('input', { type: 'email', autocomplete: 'username', required: true });
  const parola = el('input', { type: 'password', autocomplete: 'current-password', required: true });
  const hata = hataKutusu();
  const dugme = el('button', { class: D.oidc ? 'dugme ikincil' : 'dugme', type: 'submit' }, 'Giriş yap'); // kurum girişi açıksa asıl yol o
  const form = el('form', { class: 'kart', onsubmit: (e) => { e.preventDefault(); islem(dugme, hata, async () => {
    await api('giris', { eposta: eposta.value, parola: parola.value }); await oturumYenile(); location.hash = ROL_ANASAYFA[D.oturum.rol]; yonlendir();
  }); } }, el('h1', {}, 'Kalkan\'a giriş'), ...kurumGirisi(), el('label', {}, 'E-posta', eposta), el('label', {}, 'Parola', parola), el('div', { class: 'dugmeler' }, dugme), hata,
  el('p', { class: 'ipucu' }, 'Ramak kala bildirmek için giriş gerekmez: sahadaki QR kodu okutun.'));
  main.append(form);
}

/** Kurum hesabıyla giriş (OIDC açıksa) ve dönüşteki hata iletisi. */
function kurumGirisi() {
  if (!D.oidc) return [];
  const kod = new URLSearchParams(location.hash.split('?')[1] || '').get('oidc');
  const ileti = { yetki: 'Kurum hesabınla giriş yapıldı ama Kalkan\'da rolün yok. İSG uzmanından seni eklemesini ya da BT\'den doğru gruba almasını iste.',
    hata: 'Kurum girişi tamamlanamadı. Yeniden dene; sürerse BT\'ye haber ver.' }[kod];
  return [ileti ? el('p', { class: 'form-hata', role: 'alert' }, ileti) : null,
    el('div', { class: 'dugmeler' }, el('a', { class: 'dugme', href: 'api/giris/oidc' }, D.oidc.dugme)),
    el('p', { class: 'ipucu' }, 'ya da e-posta ve parola ile:')];
}

/** Bildir: çalışan (ramak kala) ya da amir/uzman (saha turu bulgusu). */
SAYFALAR.bildir = async (sayfa, _p, q) => {
  // Gönderince sayfa içeriği değişir: yönlendirici geçici kabı taşıdığı için kalıcı bir kök kullanılır.
  const main = el('div');
  sayfa.append(main);
  const rol = D.oturum?.rol || 'calisan';
  const bulguYetkisi = rol === 'amir' || rol === 'uzman';
  const s = { tur: bulguYetkisi ? 'bulgu' : 'ramak_kala', etiket: new Set(['isg']), kategori: null, bolge: null, x: null, y: null };
  const hata = hataKutusu();
  const turCipleri = bulguYetkisi ? el('div', { class: 'cipler', role: 'group', 'aria-label': 'Ne bildiriyorsun?' },
    [['bulgu', 'Saha turu bulgusu'], ['ramak_kala', 'Ramak kala']].map(([k, a]) => el('button', { type: 'button', class: 'cip', 'aria-pressed': String(s.tur === k), 'data-k': k, onclick: (e) => {
      s.tur = k; for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b.dataset.k === k)); etiketKutu.classList.toggle('gizli', k !== 'bulgu'); kimlikYenile();
    } }, a))) : null;
  const etiketKutu = el('div', { class: bulguYetkisi ? '' : 'gizli' }, el('label', {}, 'Bulgu türü'),
    el('div', { class: 'cipler' }, [['isg', 'İSG (risk kaydına gider)'], ['5s', '5S (düzen ve temizlik)']].map(([k, a]) => el('button', { type: 'button', class: 'cip', 'aria-pressed': String(s.etiket.has(k)), onclick: (e) => {
      if (s.etiket.has(k)) s.etiket.delete(k); else s.etiket.add(k); e.currentTarget.setAttribute('aria-pressed', String(s.etiket.has(k)));
    } }, a))), el('p', { class: 'ipucu' }, 'İkisini birden seçebilirsin: güvenliği de ilgilendiren bir dağınıklık gibi.'));
  const kimlikNotu = el('p', { class: 'ipucu' });
  const kimlikYenile = () => { kimlikNotu.textContent = s.tur === 'bulgu' ? 'Saha turu bulgusu senin adınla kaydedilir.' : 'Ramak kala adın yazılmadan, anonim kaydedilir.'; };
  kimlikYenile();
  const kategoriler = el('div', { class: 'cipler', role: 'group', 'aria-label': 'Ne oldu?' }, D.katalog.kategoriler.map((k) => el('button', {
    type: 'button', class: 'cip', 'aria-pressed': 'false', onclick: (e) => { s.kategori = k.kod; for (const b of kategoriler.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); },
  }, k.ad)));
  const bolgeSec = el('select', { id: 'bildir-bolge', onchange: () => { s.bolge = bolgeSec.value || null; s.x = s.y = null; planYenile(); } },
    el('option', { value: '' }, 'Bölge seç ya da planda dokun'), D.katalog.bolgeler.map((b) => el('option', { value: b.kod }, b.ad)));
  const planYeri = el('div');
  const planYenile = () => planYeri.replaceChildren(plan({ secili: s.bolge, isaret: s.x != null ? { x: s.x, y: s.y } : null, baslik: 'Olduğu yeri planda işaretle', tikla: (x, y, b) => { s.x = x; s.y = y; s.bolge = b; bolgeSec.value = b; planYenile(); } }));
  planYenile();
  const aciklama = el('textarea', { maxlength: 600, placeholder: 'Ne oldu, ne olabilirdi? Örnek: Rampa 3\'te forklift geri çıkarken kornası duyulmadı.' });
  const foto = fotoSecici({ kod: q.get('kod') });
  // Sunucunun içeriğini reddettiği bekleyen bildirim, yalnız kullanıcı isteyince formda açılır (anonim metin kendiliğinden görünmez).
  const bekleyen = q.get('bekleyen') ? (await kuyruk.liste()).find((k) => k.istemciId === q.get('bekleyen') && (!k.kisi || k.kisi === D.oturum?.kisi)) : null;
  if (bekleyen) {
    const g = bekleyen.govde;
    Object.assign(s, { tur: g.tur, etiket: new Set(g.etiket), kategori: g.kategori, bolge: g.bolge, x: g.x, y: g.y });
    aciklama.value = g.aciklama;
    bolgeSec.value = g.bolge || '';
    [...kategoriler.children].forEach((b, i) => b.setAttribute('aria-pressed', String(D.katalog.kategoriler[i].kod === s.kategori)));
    planYenile();
  }
  const istemciId = bekleyen?.istemciId ?? istemciKimligi();   // form başına bir kimlik: yeniden basmak ikinci kayıt açmaz
  const adim = el('input', { type: 'checkbox' });
  const dugme = el('button', { class: 'dugme', type: 'submit' }, 'Gönder');
  const alindi = (r) => main.replaceChildren(bolum('Teşekkürler, bildirimin alındı.', null,
    el('p', {}, r.tur === 'ramak_kala' ? 'Bu kodu sakla; ad vermeden bildiriminin ne olduğunu görebilirsin:' : 'Bulgu uzmanın gelen kutusuna düştü. Kod:'),
    el('p', {}, el('span', { class: 'takip-kod' }, r.takip)),
    ortakCihaz() ? el('p', { class: 'oneri' }, 'Bu ortak bir cihaz: kod burada saklanmaz ve bir daha gösterilmez. Şimdi not al ya da fotoğrafını çek.') : null,
    el('div', { class: 'dugmeler' }, ortakCihaz()
      ? el('button', { class: 'dugme', type: 'button', onclick: () => { tekSeferlikKod = r.takip; location.hash = '#/takip'; } }, 'Durumuna bak')
      : el('a', { class: 'dugme', href: `#/takip?kod=${r.takip}` }, 'Durumuna bak'), el('button', { class: 'dugme ikincil', type: 'button', onclick: () => yonlendir() }, 'Yeni bildirim'))));
  const form = el('form', { class: 'kart', onsubmit: (e) => { e.preventDefault(); islem(dugme, hata, async () => {
    const govde = { tur: s.tur, etiket: [...s.etiket], kategori: s.kategori, bolge: s.bolge, x: s.x, y: s.y, aciklama: aciklama.value, adimiYaz: adim.checked, kod: q.get('kod') || bekleyen?.govde.kod, istemciId, tarihMs: bekleyen?.govde.tarihMs ?? Date.now() };
    const adli = D.oturum && (govde.tur === 'bulgu' || govde.adimiYaz) ? { kisi: D.oturum.kisi, ad: D.oturum.ad } : {};
    let r;
    try {
      r = await api('bildirim', { ...govde, yazan: adli.kisi, fotolar: await foto.al() }, { sessiz: true });
      if (bekleyen) { await kuyruk.sil(istemciId); bekleyenSerit(); }
    } catch (err) {
      // Yazılan kaybolmasın: ağ yoksa, sınır doluysa, sunucu meşgulse ya da oturum kapandıysa bildirim telefonda bekler.
      const oturumKapandi = !!D.oturum && (err.durum === 401 || err.durum === 403);
      const mesgul = err.durum === 429 || err.durum >= 500;
      if (!(agHatasi(err) || mesgul || oturumKapandi) || !window.indexedDB) throw err;
      if (String(govde.aciklama).trim().length < 10 || !govde.kategori || !govde.bolge || (govde.tur === 'bulgu' && !govde.etiket.length)) throw new Error('Şu an gönderilemiyor. Saklamadan önce ne olduğunu, nerede olduğunu ve en az bir cümle açıklamayı doldur.');
      bekleyenKart = { id: govde.istemciId, kok: main, goster: alindi };
      const dosyalar = [...foto.dosyalar(), ...(bekleyen?.dosyalar || [])].slice(0, 3);
      await kuyruk.ekle({ istemciId, ...adli, govde, dosyalar, sahneler: D.demo ? await foto.al() : [], olusturma: Date.now(), bekle: oturumKapandi ? 'giris' : undefined });
      bekleyenSerit();
      main.replaceChildren(bolum(`${oturumKapandi ? 'Oturumun kapanmış' : mesgul ? 'Şu an gönderilemedi' : 'Bağlantı yok'}: bildirimin telefonda saklandı`, null,
        oturumKapandi ? el('p', {}, adli.ad ? `${adli.ad} yeniden giriş yapınca gönderilecek. ` : 'Yeniden giriş yapılınca gönderilecek. ', el('a', { href: '#/', onclick: () => setTimeout(() => oturumYenile().then(yonlendir), 0) }, 'Giriş ekranına git')) : null,
        mesgul ? el('p', { class: 'kucuk' }, err.message) : null,
        el('p', {}, ortakCihaz() ? 'Kendiliğinden gönderilecek; 24 saat içinde giderse saati yazdığın an olur. Bu ortak cihazda takip kodu saklanmaz: gönderildiğinde bu ekran açıksa kod burada bir kez görünür.'
          : oturumKapandi ? 'Metin ve fotoğraf bu telefonda duruyor; 24 saat içinde giderse saati yazdığın an olur. Gönderilince takip kodu bu telefonda "Bildirimim ne oldu?" ekranında görünür.' : 'Kendiliğinden gönderilecek; 24 saat içinde giderse saati yazdığın an olur. Gönderilince takip kodu burada ve bu telefonda "Bildirimim ne oldu?" ekranında görünür.'),
        el('p', { class: 'ipucu' }, 'Tehlike sürüyorsa beklemeden amirine sözlü haber ver.'),
        el('div', { class: 'dugmeler' }, el('button', { class: 'dugme ikincil', type: 'button', onclick: () => yonlendir() }, 'Yeni bildirim'))));
      $('icerik').focus();
      return;
    }
    takiplerim.ekle(r.takip);
    alindi(r);
    $('icerik').focus();
    window.scrollTo(0, 0);
  }); } },
  bulguYetkisi ? [el('label', {}, 'Ne bildiriyorsun?'), turCipleri, kimlikNotu, etiketKutu] : null,
  el('label', {}, 'Ne oldu?'), kategoriler,
  el('label', { for: 'bildir-bolge' }, 'Nerede?'), bolgeSec, el('div', { class: 'ipucu' }, 'Plana dokunursan tam yeri de işaretlenir.'), planYeri,
  el('label', {}, 'Kısaca anlat', aciklama),
  foto.dugum,
  rol === 'calisan' && D.oturum ? el('label', { class: 'satir' }, adim, 'Adım yazılsın (isteğe bağlı). Yazılmazsa bildirim anonim kalır.') : null,
  bekleyen?.dosyalar?.length ? el('p', { class: 'ipucu' }, `Bekleyen bildirimin ${bekleyen.dosyalar.length} fotoğrafı formda taşınmaz; gerekiyorsa yeniden ekle.`) : null,
  el('div', { class: 'dugmeler' }, dugme, bekleyen ? el('button', { class: 'dugme ikincil', type: 'button', onclick: async () => {
    if (!confirm('Bu bildirim gönderilmeden telefondan silinsin mi? Geri alınamaz.')) return;
    await kuyruk.sil(istemciId); bekleyenSerit(); location.hash = '#/bildir';
  } }, 'Bekleyen bildirimi sil') : null), hata);
  if (!D.katalog.bolgeler.length) {
    main.append(sayfaBasi('Bildirim henüz açılmadı', 'Bölge listesi yüklenmedi: İSG uzmanı Ayarlar → Bölge ve ekipman listesinden yükleyince bildirim açılır.'),
      el('p', { class: 'ipucu' }, 'Tehlike sürüyorsa beklemeden amirine sözlü haber ver.'));
    return;
  }
  if (!D.cevrimdisi) cevrimdisiHazirla();
  else main.append(el('p', { class: 'oneri', role: 'status' }, 'Bağlantı yok. Formu doldurup gönder: bildirimin telefonda saklanır, bağlantı gelince kendiliğinden gider. Bildirim anonim kaydedilir.'));
  main.append(sayfaBasi(bulguYetkisi ? 'Bulgu ya da ramak kala' : 'Ramak kala bildir', bulguYetkisi ? 'Saha turunda gördüğünü kaydet. İSG bulgusu uzmanın masasına, 5S bulgusu bölgenin açık düzen bulgularına eklenir.' : 'Kaza olmadı ama olabilirdi. Bildirmek ceza değil; aynı şey bir daha olmasın diye.'), form);
};

SAYFALAR.takip = async (main, _p, q) => {
  const kod = el('input', { type: 'text', maxlength: 12, autocomplete: 'off', placeholder: 'Ör. K7M2Q9PX', value: q.get('kod') || tekSeferlikKod || '' });
  tekSeferlikKod = null;
  const sonuc = el('div');
  const hata = hataKutusu();
  const dugme = el('button', { class: 'dugme', type: 'submit' }, 'Sorgula');
  const sorgula = () => islem(dugme, hata, async () => {
    sonuc.replaceChildren();   // önceki bildirimin kartı, hata yazarken ekranda kalmasın
    const temiz = kod.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);   // "2qek pk9c" de geçerli
    if (!temiz) throw new Error('Takip kodunu yaz. Kod 8 karakterdir (ör. K7M2Q9PX).');
    const r = await api(`takip/${temiz}`);
    sonuc.replaceChildren(bolum(r.durumAd, `${r.tur === 'ramak_kala' ? 'Ramak kala' : 'Saha bulgusu'} · ${r.kategori} · ${r.bolge} · ${tarih(r.tarih)}`,
      r.ayniOlay ? el('p', { class: 'oneri' }, r.ayniOlay) : null,
      r.not ? el('p', {}, el('b', {}, 'İSG uzmanının notu: '), r.not) : el('p', { class: 'soluk' }, 'Henüz incelenmedi. Uzman genelde birkaç gün içinde bakar.'),
      r.faaliyet ? el('p', {}, el('b', {}, 'Bu konuda yapılan iş: '), r.faaliyet.aciklama, ' ', el('span', { class: 'rozet ana' }, r.faaliyet.durum)) : null));
  });
  const benim = takiplerim.oku();
  ekle(main, [sayfaBasi('Bildirimim ne oldu?', 'Takip koduyla, adını vermeden bildiriminin durumunu gör.'),
    el('form', { class: 'kart', onsubmit: (e) => { e.preventDefault(); sorgula(); } }, el('label', {}, 'Takip kodu', kod), el('div', { class: 'dugmeler' }, dugme), hata),
    ortakCihaz() ? el('p', { class: 'ipucu' }, 'Bu ortak bir cihaz: takip kodları burada saklanmaz. Kodunu yazarak sorgula.') : null,
    benim.length ? bolum('Bu telefondan gönderdiklerin', 'Kodlar yalnız bu telefonda saklanır.', el('ul', { class: 'liste' }, benim.map((b) => el('li', {}, el('a', { href: `#/takip?kod=${b.kod}` }, el('span', { class: 'takip-kod' }, b.kod)), ' ', el('span', { class: 'soluk kucuk' }, tarih(b.tarih)))))) : null,
    sonuc]);
  if (kod.value) sorgula();
};

/** Amirin günü: kendisine atanmış DÖF'ler, 30. gün fotoğrafı, kontroller, açık 5S. */
SAYFALAR.bugun = async (main) => {
  const [p, b5] = await Promise.all([api('pano'), api('bildirimler?durum=yeni&etiket=5s')]);
  const benim = p.doflar.filter((d) => d.sorumlu === kisiKodu() && !['kapandi', 'iptal'].includes(d.durum));
  const digerleri = p.doflar.filter((d) => d.sorumlu !== kisiKodu() && !['kapandi', 'iptal'].includes(d.durum));
  main.append(sayfaBasi(`Bugün · ${D.oturum.ad}`, 'Sana atanmış işler. Başka bir yöneticiye verilmesi gereken iş için İSG uzmanına söyle; sorumluyu o değiştirir.', el('a', { class: 'dugme', href: '#/bildir' }, 'Saha turu bulgusu aç')));
  main.append(bolum('Sana atanmış faaliyetler', 'DÖF "yapıldı" demekle kapanmaz: "sonra" fotoğrafıyla doğrulamaya gönderirsin, uzman onaylar.',
    benim.length ? el('ul', { class: 'liste' }, benim.map((d) => dofSatiri(d, true))) : el('p', { class: 'bos' }, 'Sana atanmış açık iş yok.')));
  const kalicilik = p.doflar.filter((d) => d.kalicilikBekliyor);
  if (kalicilik.length) main.append(bolum('30. gün fotoğrafı bekleyenler', 'Kapanan işin kalıcı olduğunu göstermek için aynı yerin yeni fotoğrafı.', el('ul', { class: 'liste' }, kalicilik.map((d) => dofSatiri(d, true)))));
  main.append(bolum('Periyodik kontroller', 'Süresi geçen ya da uygunsuz kontrol ilgili riski uzmanın kuyruğuna alır.',
    p.kontroller.length ? el('ul', { class: 'liste' }, p.kontroller.map((k) => el('li', {}, el('div', { class: 'satir-bas' }, el('b', {}, k.ad), kontrolRozet(k.durum), el('span', { class: 'soluk kucuk' }, k.turAd)),
      k.durum.son ? el('div', { class: 'soluk kucuk' }, `Son kontrol ${tarih(k.durum.son.tarih)}${k.durum.son.not_metni ? ` · ${k.durum.son.not_metni}` : ''}`) : null)))
      : el('p', { class: 'bos' }, 'Bütün kontroller zamanında.'),
    el('div', { class: 'dugmeler' }, el('a', { class: 'dugme ikincil', href: '#/kontroller' }, 'Kontrol kaydı gir'))));
  main.append(bolum('Açık 5S bulguları', 'Alan düzenlenince kapat; panodaki açık 5S sayısı buna göre değişir.',
    b5.bildirimler.length ? el('ul', { class: 'liste' }, b5.bildirimler.map((b) => bildirimSatiri(b, { kapat5S: true }))) : el('p', { class: 'bos' }, 'Açık 5S bulgusu yok.')));
  if (digerleri.length) main.append(bolum('Diğer açık faaliyetler', null, el('ul', { class: 'liste' }, digerleri.map((d) => dofSatiri(d, false)))));
};

/** Uzmanın masası: gelen kutusu, öneri kuyruğu, doğrulama bekleyen DÖF'ler. */
SAYFALAR.masa = async (main) => {
  const [p, gelen, riskler, son] = await Promise.all([api('pano'), api('bildirimler?durum=yeni'), api('riskler'), api('bildirimler?limit=300')]);
  const duz = await api('duzeltmeler');
  const dogrulama = p.doflar.filter((d) => d.durum === 'dogrulama');
  gelen.bildirimler.sort((a, b) => (a.etiket.includes('isg') ? 0 : 1) - (b.etiket.includes('isg') ? 0 : 1) || b.tarih - a.tarih);
  main.append(sayfaBasi('Masam', 'Önce gelen bildirimler, sonra kanıtın işaret ettiği riskler, sonra onay bekleyen işler.'));
  if (p.olcekGecisi) main.append(olcekGecisiKarti(p.olcekGecisi));
  main.append(el('p', { class: 'ozet-cumle' }, `${gelen.bildirimler.length} bildirim işlenmeyi, ${p.oneriKuyrugu.length} risk gözden geçirilmeyi, ${dogrulama.length} faaliyet onayını bekliyor.`
    + (p.sayilar.gecikenDof ? ` ${p.sayilar.gecikenDof} faaliyetin termini geçti.` : '')));
  main.append(bolum(`Gelen kutusu (${gelen.bildirimler.length})`, 'Bildirimi bir riske bağla, yeni tehlike olarak ekle ya da gerekçeyle kapat. Notun bildirene takip kodundan gider.',
    gelen.bildirimler.length ? el('ul', { class: 'liste' }, gelen.bildirimler.map((b) => bildirimSatiri(b, { isle: true, riskler: riskler.riskler, oncekiler: son.bildirimler }))) : el('p', { class: 'bos' }, 'Gelen kutusu boş.')));
  main.append(bolum(`Gözden geçirilecek riskler (${p.oneriKuyrugu.length})`, 'Kalkan puanı kendisi değiştirmez; kanıtın biriktiği riskleri buraya getirir. Puanı değiştirebilir ya da "gözden geçirdim" diyebilirsin.',
    p.oneriKuyrugu.length ? el('ul', { class: 'liste' }, p.oneriKuyrugu.map((r) => el('li', {},
      el('div', { class: 'satir-bas' }, el('a', { href: `#/risk/${r.id}` }, el('b', {}, `${r.id} · ${r.tehlike}`)), rozetR(r.R, r.sinif, SINIF_AD()[r.sinif])),
      r.oneriler.map((o) => el('div', { class: 'oneri' }, o.mesaj)),
      el('a', { class: 'dugme kucuk ikincil', href: `#/risk/${r.id}` }, 'Risk kartını aç')))) : el('p', { class: 'bos' }, 'Kanıtın işaret ettiği yeni bir şey yok.')));
  main.append(bolum(`Onay bekleyen faaliyetler (${dogrulama.length})`, 'Sonra fotoğrafına bak; sahada da gördüysen onayla, eksikse gerekçesiyle geri çevir.',
    dogrulama.length ? el('ul', { class: 'liste' }, dogrulama.map((d) => dofSatiri(d, true))) : el('p', { class: 'bos' }, 'Onay bekleyen faaliyet yok.')));
  main.append(sonIslenenler(duz));
  ekle(main, [duzeltmeGecmisi(duz.gecmis, 'bildirim')]);
};

/** Son işlenen bildirimler: yanlış tıklama buradan geri alınır (kapatılan bildirimin risk sayfası yoktur). */
const sonIslenenler = (duz) => el('details', { class: 'kart', id: 'son-islenen' }, el('summary', {}, `Son işlenen bildirimler (${duz.bildirimler.length})`),
  duz.bildirimler.length ? el('ul', { class: 'liste' }, duz.bildirimler.map((b) => { const li = bildirimSatiri(b, { duzelt: true });
    li.querySelector('p').after(el('p', { class: 'kucuk soluk' }, b.risk ? ['Bağlı: ', el('a', { href: `#/risk/${b.risk}` }, `${b.risk}${b.riskAd ? ` · ${b.riskAd}` : ''}`)] : 'Kapatıldı')); return li; })) : el('p', { class: 'bos' }, 'İşlenmiş bildirim yok.'));

function kisiKodu() { return D.demo ? { amir: 'K-SKARA', uzman: 'K-ESAHIN', mudur: 'K-NBOZKURT', calisan: 'K-O01' }[D.oturum.rol] : D.oturum.kisi; }

/** Bir bildirimin satırı; isle: uzman işlem formu; kapat5S: amir kapatma. */
function bildirimSatiri(b, { isle = false, riskler = [], kapat5S = false, oncekiler = [], duzelt = false } = {}) {
  const li = el('li', {},
    el('div', { class: 'satir-bas' }, el('b', {}, b.tur === 'ramak_kala' ? 'Ramak kala' : 'Saha bulgusu'),
      b.etiket.map((e) => el('span', { class: `rozet ${e === '5s' ? 'gri' : 'ana'}` }, e === '5s' ? '5S' : 'İSG')),
      b.ayniOlay ? el('span', { class: 'rozet gri', title: 'Sayımlarda bir kez sayılır' }, `Aynı olay: ${b.ayniOlay}`) : null,
      el('span', { class: 'soluk kucuk', title: b.saatYaklasik ? 'Anonim bildirimde saat 15 dakikaya yuvarlanır; tam saati İSG uzmanı görür.' : undefined }, `${b.kategoriAd} · ${b.bolgeAd} · ${b.saatYaklasik ? 'yaklaşık ' : ''}${tarihSaat(b.tarih)} · ${b.bildiren}`),
      el('span', { class: 'sag soluk kucuk' }, b.id)),
    el('p', {}, b.aciklama), fotoSira(b.fotolar));
  if (duzelt && b.durum !== 'yeni') li.append(geriAlFormu(b));
  const sadece5S = b.etiket.length === 1 && b.etiket[0] === '5s';
  // 5S kapanışının kanıtı düzenlenmiş alanın fotoğrafıdır; not hazır dolu açılmaz (karar 18 Aralık 2026).
  const besSFoto = () => fotoSecici({ etiket: 'Düzenlenmiş alanın "sonra" fotoğrafı (zorunlu)', enCok: 2 });
  if ((isle || kapat5S) && sadece5S) {
    const not = el('input', { type: 'text', maxlength: 300, placeholder: 'Ne yapıldı? Ör. Boş paletler rampaya taşındı.' });
    const foto = besSFoto();
    const hata = hataKutusu();
    const d = el('button', { class: 'dugme kucuk bes-s-kapat', type: 'button', onclick: () => islem(d, hata, async () => {
      if (not.value.trim().length < 5) throw new Error('Bildirene ne yapıldığını yaz.');
      const fotolar = await foto.al();
      if (!fotolar.length) throw new Error('Düzenlenmiş alanın "sonra" fotoğrafını ekle.');
      await api(`bildirimler/${b.id}/isle`, { islem: 'kapat', not: not.value, fotolar }); toast('5S bulgusu kapatıldı.'); yonlendir();
    }) }, 'Düzenlendi, kapat');
    li.append(el('details', {}, el('summary', {}, 'Alan düzenlendi: kapat'), foto.dugum, el('label', {}, 'Bildirene not', not), el('div', { class: 'dugmeler' }, d)), hata);
  } else if (kapat5S) {
    li.append(el('p', { class: 'ipucu' }, 'Aynı zamanda İSG bulgusu: İSG uzmanı işleyince bu listeden düşer.'));
  } else if (isle) {
    riskler = [...riskler].sort((a, b2) => a.id.localeCompare(b2.id));   // sabit sıra: puan değişince seçenekler yer değiştirmesin
    const ayni = riskler.filter((r) => r.bolge === b.bolge), diger = riskler.filter((r) => r.bolge !== b.bolge);
    const sec = el('select', {}, el('option', { value: '' }, 'Risk seç'), el('optgroup', { label: `${b.bolgeAd} bölgesindeki riskler` }, ayni.map((r) => el('option', { value: r.id }, `${r.id} · ${r.tehlike} (R ${sayi(r.R)})`))),
      el('optgroup', { label: 'Diğer bölgeler' }, diger.map((r) => el('option', { value: r.id }, `${r.id} · ${r.bolgeAd} · ${r.tehlike}`))));
    const not = el('input', { type: 'text', maxlength: 300, value: 'İncelendi, risk kaydına kanıt olarak eklendi. Teşekkürler.' });
    const hata = hataKutusu();
    const bagla = el('button', { class: 'dugme kucuk', type: 'button', onclick: () => islem(bagla, hata, async () => {
      if (!sec.value) throw new Error('Bildirimin hangi riske kanıt olduğunu seç.');
      const r = await api(`bildirimler/${b.id}/isle`, { islem: 'bagla', risk: sec.value, not: not.value });
      toast(`Bağlandı: ${r.risk}.${r.yenidenAcilanDof ? ` Yakında kapanmış ${r.yenidenAcilanDof} yeniden açıldı.` : ''}`);
      yonlendir();
    }) }, 'Riske bağla');
    const besS = b.etiket.includes('5s');
    const foto = besS ? besSFoto() : null;
    const kapat = el('button', { class: 'dugme kucuk ikincil', type: 'button', onclick: () => islem(kapat, hata, async () => {
      if (not.value.startsWith('İncelendi, risk kaydına')) throw new Error('Kapatırken nedenini bildirene yazın (ör. "Kontrol edildi, tehlike yok çünkü …").');
      const fotolar = foto ? await foto.al() : [];
      if (foto && !fotolar.length) throw new Error('5S bulgusu düzenlenmiş alanın "sonra" fotoğrafıyla kapanır: fotoğrafı ekle.');
      await api(`bildirimler/${b.id}/isle`, { islem: 'kapat', not: not.value, fotolar }); toast('Bildirim kapatıldı.'); yonlendir();
    }) }, 'Önlem gerekmiyor, kapat');
    const yeniRisk = yeniRiskFormu(b, hata);
    // ekle(): null olan parça (fotoğraf yoksa, aday yoksa) atlanır; Element.append null'ı "null" yazısı olarak ekler.
    ekle(li, [el('div', { class: 'izgara' }, el('div', {}, el('label', {}, 'Hangi riske kanıt?', sec)), el('div', {}, el('label', {}, 'Bildirene not', not))),
      foto ? el('details', {}, el('summary', {}, '5S: kapatmak için "sonra" fotoğrafı'), foto.dugum) : null,
      el('div', { class: 'dugmeler' }, bagla, kapat), ayniOlayFormu(b, oncekiler, hata), yeniRisk, hata]);
  }
  return li;
}

// Değer verilmezse seçiciler boş açılır: hazır puan, kimsenin vermediği bir değerlendirmeyi kayda geçirebilir.
function puanSecicileri(o = null, f = null, s = null) {
  const sec = (liste, deger, ad) => el('select', { 'aria-label': ad }, deger == null ? el('option', { value: '', selected: true }, 'Seç') : null, liste.map(([v, a]) => el('option', { value: v, selected: v === deger }, `${sayi(v)} · ${a}`)));
  const so = sec(D.katalog.olasilik, o, 'Olasılık'), sf = sec(D.katalog.frekans, f, 'Frekans'), ss = sec(D.katalog.siddet, s, 'Şiddet');
  const onizleme = el('div', { class: 'puan-kutu' });
  const tamam = () => Boolean(so.value && sf.value && ss.value);
  const yenile = () => {
    if (!tamam()) return onizleme.replaceChildren(el('span', { class: 'soluk kucuk' }, 'Üç değeri de seçince puan hesaplanır.'));
    const R = R_hesap(+so.value, +sf.value, +ss.value), sn = sinifBul(R);
    onizleme.replaceChildren(el('span', { class: 'formul' }, `${sayi(+so.value)} × ${sayi(+sf.value)} × ${sayi(+ss.value)} =`), rozetR(R, sn.kod, sn.ad), el('span', { class: 'soluk kucuk' }, sn.eylem));
  };
  for (const x of [so, sf, ss]) x.addEventListener('change', yenile);
  yenile();
  return { dugum: el('div', {}, el('div', { class: 'ucluk' }, el('label', {}, 'Olasılık (O)', so), el('label', {}, 'Frekans (F)', sf), el('label', {}, 'Şiddet (Ş)', ss)), onizleme, olcekNotu()),
    deger: () => ({ o: +so.value, f: +sf.value, s: +ss.value }), so, sf, ss, yenile, tamam };
}

/**
 * "Aynı olay": bu bildirim daha önce işlenmiş bir bildirimle aynı olaysa ona birleştirilir; ramak kala sayımına ve 3/90
 * eğilim uyarısına bir kez girer. Bildirene yalnız "birleştirildi" gider (öbür bildirimin kodu ve bildireni gitmez).
 */
function ayniOlayFormu(b, oncekiler, hata) {
  const adaylar = oncekiler.filter((x) => x.id !== b.id && !x.ayniOlay && x.durum !== 'yeni')
    .sort((a, c) => (a.bolge === b.bolge ? 0 : 1) - (c.bolge === b.bolge ? 0 : 1) || c.tarih - a.tarih).slice(0, 60);
  if (!adaylar.length) return null;
  const sec = el('select', { 'aria-label': 'Aynı olayın önceki bildirimi' }, el('option', { value: '' }, 'Önceki bildirimi seç'),
    adaylar.map((x) => el('option', { value: x.id }, `${x.id} · ${tarihSaat(x.tarih)} · ${x.bolgeAd} · ${x.aciklama.slice(0, 50)}${x.aciklama.length > 50 ? '…' : ''}`)));
  const d = el('button', { class: 'dugme kucuk ikincil', type: 'button', onclick: () => islem(d, hata, async () => {
    if (!sec.value) throw new Error('Aynı olayın önceki bildirimini seç.');
    await api(`bildirimler/${b.id}/isle`, { islem: 'ayni_olay', asil: sec.value });
    toast(`${b.id}, ${sec.value} ile birleştirildi; sayımlarda bir kez sayılır.`); yonlendir();
  }) }, 'Aynı olay olarak birleştir');
  return el('details', {}, el('summary', {}, 'Aynı olay daha önce bildirildi'),
    el('p', { class: 'ipucu' }, 'Aynı olayın ikinci bildirimi öncekine bağlanır: risk kaydında ve ramak kala sayımında bir kez sayılır. Bildirene yalnız "birleştirildi" bilgisi gider, öbür bildirim ve bildireni gösterilmez.'),
    el('label', {}, 'Önceki bildirim', sec), el('div', { class: 'dugmeler' }, d));
}

function yeniRiskFormu(b, hata) {
  const tehlike = el('input', { type: 'text', maxlength: 200, placeholder: 'Ör. Sorter çıkışında çalışan bant' });
  const risk = el('input', { type: 'text', maxlength: 200, placeholder: 'Ör. El ve kolun banda kapılması' });
  const onlem = el('input', { type: 'text', maxlength: 400, placeholder: 'Şu anki önlem (yoksa "yok")' });
  const puanlar = puanSecicileri();
  const ekip = ekipSecici();   // ilk değerlendirmenin ekibi (RD Yön. md. 6), puan formundakiyle aynı bileşen
  const d = el('button', { class: 'dugme kucuk', type: 'button', onclick: () => islem(d, hata, async () => {
    if (!puanlar.tamam()) throw new Error('Olasılık, frekans ve şiddeti seç.');
    const r = await api(`bildirimler/${b.id}/isle`, { islem: 'yeni_risk', not: 'Yeni bir tehlike olarak risk kaydına eklendi. Teşekkürler.',
      yeniRisk: { bolge: b.bolge, tehlike: tehlike.value, risk: risk.value, onlem: onlem.value, ...puanlar.deger(), gerekce: `${b.id} bildiriminden yeni tehlike.`, ekip: ekip.deger() } });
    toast(`${r.risk} olarak risk kaydına eklendi.`); yonlendir();
  }) }, 'Risk kaydına ekle');
  return el('details', {}, el('summary', {}, 'Mevcut risklere uymuyor: yeni tehlike olarak ekle'),
    el('label', {}, 'Tehlike', tehlike), el('label', {}, 'Risk (ne olabilir?)', risk), el('label', {}, 'Mevcut önlem', onlem), puanlar.dugum, ekip.dugum, el('div', { class: 'dugmeler' }, d));
}

const geriCevirmeNotu = (d) => (d.geriCevirme ? el('div', { class: 'oneri' }, `Geri çevrildi (${tarih(d.geriCevirme.tarih)}, ${d.geriCevirme.kim}): ${d.geriCevirme.neden}`) : null);

/** Termin uzatıldıysa ilk termin ve kaçıncı uzatma: öteleme gizlenmez. */
const uzatmaMetni = (d) => (d.uzatma ? ` (${d.uzatma} kez uzatıldı, ilk termin ${tarih(d.ilkTermin)})` : '');

/** DÖF satırı; eylem=true ise role ve duruma göre düğmeler. */
function dofSatiri(d, eylem) {
  const li = el('li', {},
    el('div', { class: 'satir-bas' }, el('a', { href: `#/dof/${d.id}` }, el('b', {}, d.id)), dofRozet(d), el('span', { class: 'soluk kucuk' }, `${d.risk} · ${d.sorumluAd} · termin ${tarih(d.termin)}${uzatmaMetni(d)}`),
      d.onlemTuruAd ? el('span', { class: `rozet ${['idari', 'kkd'].includes(d.onlemTuru) ? 'uyari' : 'ana'}`, title: 'Kontrol hiyerarşisindeki yeri' }, d.onlemTuruAd) : null,
      d.yenidenAcilma ? el('span', { class: 'rozet kotu' }, `${d.yenidenAcilma} kez yeniden açıldı`) : null,
      d.sorumluGecersiz ? el('span', { class: 'rozet kotu', title: 'Sorumlu artık operasyon yöneticisi değil' }, 'Sorumlu yok: devret') : null),
    el('p', {}, d.aciklama), geriCevirmeNotu(d), d.durum === 'dogrulama' ? fotoSira(d.fotolar) : null);
  if (eylem) li.append(dofEylemleri(d));
  return li;
}

function dofEylemleri(d) {
  const rol = D.oturum.rol;
  const kutu = el('div');
  const hata = hataKutusu();
  const gecis = (durum, metin, ek = {}) => {
    const b = el('button', { class: `dugme kucuk${ek.ikincil ? ' ikincil' : ''}`, type: 'button', onclick: () => islem(b, hata, async () => {
      const govde = { durum };
      if (ek.foto) govde.fotolar = await ek.foto.al();
      if (ek.not) govde.not = ek.not.value;
      await api(`dof/${d.id}/durum`, govde); toast(`${d.id}: ${D.katalog.dofDurumlari[durum]}`); yonlendir();
    }) }, metin);
    return b;
  };
  const yurutur = rol === 'amir' || rol === 'uzman';
  if (yurutur && d.durum === 'acik') kutu.append(el('div', { class: 'dugmeler' }, gecis('yapiliyor', 'Başladım')));
  if (yurutur && (d.durum === 'acik' || d.durum === 'yapiliyor')) {
    const foto = fotoSecici({ etiket: 'Yapılan işin "sonra" fotoğrafı (zorunlu)', enCok: 2 });
    const not = el('input', { type: 'text', maxlength: 300, placeholder: 'Ne yapıldı? (isteğe bağlı)' });
    kutu.append(el('details', {}, el('summary', {}, 'İş bitti: doğrulamaya gönder'), foto.dugum, el('label', {}, 'Not', not), el('div', { class: 'dugmeler' }, gecis('dogrulama', 'Doğrulamaya gönder', { foto, not }))));
  }
  if (rol === 'amir' && d.durum === 'dogrulama') kutu.append(el('p', { class: 'ipucu' }, 'İSG uzmanının onayını bekliyor. Geri çevrilirse nedeni burada görünür.'));
  if (rol === 'uzman' && d.durum === 'dogrulama') {
    const not = el('input', { type: 'text', maxlength: 300, placeholder: 'Onay notu ya da geri çevirme nedeni' });
    for (const k of d.uygunsuzKontroller || []) kutu.append(el('div', { class: 'oneri' }, `${k.ad}: son kontrol (${tarih(k.tarih)}) uygunsuz${k.not ? `, "${k.not}"` : ''}. Yeniden kontrol kaydı girilmeden bu riskin puanı düşürülemez.`));
    kutu.append(el('label', {}, 'Not', not), el('div', { class: 'dugmeler' }, gecis('kapandi', 'Onayla, kapat', { not }), gecis('yapiliyor', 'Geri çevir', { not, ikincil: true })),
      el('p', { class: 'ipucu' }, `Onaylarsan ${D.katalog.ayarlar.yenidenKontrolGun} gün sonra kalıcılık fotoğrafı istenir. Puanı ayrıca risk kartından düşürebilirsin.`));
  }
  if (yurutur && d.kalicilikBekliyor && d.kalicilikIlk > Date.now()) kutu.append(el('p', { class: 'ipucu' }, `${D.katalog.ayarlar.yenidenKontrolGun}. gün fotoğrafı ${tarih(d.kalicilikIlk)} gününden sonra eklenir (beklenen ${tarih(d.yenidenKontrol)}).`));
  else if (yurutur && d.kalicilikBekliyor) {
    const foto = fotoSecici({ etiket: `${D.katalog.ayarlar.yenidenKontrolGun}. gün: aynı yerin bugünkü fotoğrafı`, enCok: 1 });
    const b = el('button', { class: 'dugme kucuk', type: 'button', onclick: () => islem(b, hata, async () => {
      await api(`dof/${d.id}/kalicilik`, { fotolar: await foto.al() }); toast('Kalıcılık fotoğrafı eklendi.'); yonlendir();
    }) }, 'Fotoğrafı ekle');
    kutu.append(el('details', {}, el('summary', {}, `Kalıcılık fotoğrafı ekle${d.yenidenKontrol ? ` (beklenen ${tarih(d.yenidenKontrol)})` : ''}`), foto.dugum, el('div', { class: 'dugmeler' }, b)));
  }
  kutu.append(hata);
  return kutu;
}

SAYFALAR.riskler = async (main) => {
  const { riskler, gecersizler = [] } = await api('riskler');
  const filtre = el('select', { 'aria-label': 'Bölge' }, el('option', { value: '' }, 'Bütün bölgeler'), D.katalog.bolgeler.map((b) => el('option', { value: b.kod }, b.ad)));
  const govde = el('tbody');
  const aktar = disaAktar('api/disa/riskler.csv');
  const ciz = () => { aktar.setAttribute('href', `api/disa/riskler.csv${filtre.value ? `?bolge=${encodeURIComponent(filtre.value)}` : ''}`); govde.replaceChildren(...riskler.filter((r) => !filtre.value || r.bolge === filtre.value).map((r) => el('tr', { class: 'tikla', onclick: () => { location.hash = `#/risk/${r.id}`; } },
    el('td', {}, el('a', { href: `#/risk/${r.id}` }, r.id)), el('td', {}, r.bolgeAd), el('td', {}, el('b', {}, r.tehlike), el('div', { class: 'soluk kucuk' }, r.risk)),
    el('td', { class: 'sayi-h', 'data-ad': 'O × F × Ş' }, `${sayi(r.o)} × ${sayi(r.f)} × ${sayi(r.s)}`), el('td', {}, rozetR(r.R, r.sinif, r.sinifAd)),
    el('td', {}, r.oneriler.length ? el('span', { class: 'rozet uyari' }, 'Gözden geçir') : '', r.acikDof ? el('span', { class: 'rozet ana' }, `${r.acikDof} açık DÖF`) : ''),
    el('td', { class: 'sayi-h', 'data-ad': 'Bildirim ve bulgu (90 gün)' }, r.bildirim90)))); };
  filtre.addEventListener('change', ciz);
  ciz();
  main.append(sayfaBasi('Risk kaydı', `${riskler.length} risk, puana göre. R = olasılık × frekans × şiddet (Fine-Kinney).`, filtre, aktar),
    el('div', { class: 'kart tablo-sar' }, el('table', { class: 'kartli' }, el('thead', {}, el('tr', {}, ['Kod', 'Bölge', 'Tehlike / risk', 'O × F × Ş', 'Puan', 'Durum', 'Bildirim ve bulgu (90 gün)'].map((b) => el('th', { class: /O ×|90 gün/.test(b) ? 'sayi-h' : null }, b)))), govde)));
  if (gecersizler.length) main.append(el('details', { class: 'kart', id: 'gecersiz-riskler' }, el('summary', {}, `Artık geçerli olmayan riskler (${gecersizler.length})`),
    el('p', { class: 'soluk kucuk' }, 'Silinmez; sayılara, haritaya ve panoya girmez.'),
    el('ul', { class: 'liste' }, gecersizler.map((r) => el('li', {}, el('a', { href: `#/risk/${r.id}` }, el('b', {}, `${r.id} · ${r.tehlike}`)), el('div', { class: 'soluk kucuk' }, `${r.bolgeAd} · ${tarih(r.gecersiz)} · ${r.kim} · ${r.gerekce}`))))));
};

SAYFALAR.risk = async (main, [id]) => {
  const r = await api(`riskler/${id}`);
  const uzman = D.oturum.rol === 'uzman' && !r.gecersiz;
  main.append(sayfaBasi(`${r.id} · ${r.tehlike}`, `${r.bolgeAd} · ${r.risk}`, el('a', { class: 'dugme ikincil', href: '#/riskler' }, 'Risk kaydı')));
  if (r.gecersiz) main.append(gecersizKutu(r));
  const sol = el('div'), sag = el('div');
  sol.append(bolum('Güncel puan', null, el('div', { class: 'puan-kutu' }, el('span', { class: 'buyuk' }, sayi(r.R)), el('span', { class: `rozet r ${r.sinif}` }, r.sinifAd),
    el('span', { class: 'formul' }, `O ${sayi(r.o)} × F ${sayi(r.f)} × Ş ${sayi(r.s)}`)),
    r.etiketler ? el('ul', { class: 'kucuk etiketler' }, el('li', {}, `Olasılık ${sayi(r.o)}: ${r.etiketler.o}`), el('li', {}, `Frekans ${sayi(r.f)}: ${r.etiketler.f}`), el('li', {}, `Şiddet ${sayi(r.s)}: ${r.etiketler.s}`)) : null,
    r.etiketler ? el('p', { class: 'soluk kucuk' }, `Ölçek: ${r.etiketler.tablo} (${r.etiketler.kaynak}).`) : null,
    el('p', { class: 'kucuk' }, el('b', {}, 'Mevcut önlemler: '), r.onlem)));
  if (r.oneriler.length) sol.append(bolum('Kanıt ne diyor?', 'Bu öneriler puanı değiştirmez; uzmanın karar vermesini ister.', r.oneriler.map((o) => el('div', { class: 'oneri' }, o.mesaj))));
  if (uzman) sol.append(puanFormu(r), dofAcFormu(r), riskDuzeltFormu(r));
  sol.append(bolum('Puan geçmişi', 'Her değişiklik: eski ve yeni değer, gerekçe, varsa doğrulanmış DÖF, kaydeden ve değerlendirme ekibi. Silinmez.',
    el('ul', { class: 'zaman' }, r.gecmis.map((g) => el('li', { class: g.eski && g.yeni.R < g.eski.R ? 'dusus' : g.eski && g.yeni.R > g.eski.R ? 'artis' : '' },
      el('div', { class: 'satir-bas' }, el('b', {}, { ilk: 'İlk değerlendirme', degisiklik: 'Puan değişti', gozden: 'Gözden geçirildi' }[g.tur]), el('span', { class: 'soluk kucuk' }, `${tarih(g.tarih)} · ${g.onaylayan}`)),
      el('div', { class: 'kucuk' }, g.tur === 'degisiklik' ? `${sayi(g.eski.R)} → ${sayi(g.yeni.R)} (O ${sayi(g.eski.o)}→${sayi(g.yeni.o)}, F ${sayi(g.eski.f)}→${sayi(g.yeni.f)}, Ş ${sayi(g.eski.s)}→${sayi(g.yeni.s)})` : `R ${sayi(g.yeni.R)}`),
      el('div', { class: 'kucuk' }, g.gerekce), g.dof ? el('div', { class: 'kucuk' }, 'Dayanak: ', el('a', { href: `#/dof/${g.dof}` }, g.dof)) : null,
      g.yeniOnlem ? el('div', { class: 'kucuk' }, `Eklenen önlem: ${g.yeniOnlem}`) : null,
      g.ekip?.length ? el('div', { class: 'kucuk' }, `Değerlendirme ekibi: ${g.ekip.map((u) => `${u.ad} (${u.rolAd})`).join(', ')}`) : null)))));
  sag.append(bolum('Faaliyetler (DÖF)', null, r.doflar.length ? el('ul', { class: 'liste' }, r.doflar.map((d) => dofSatiri(d, false))) : el('p', { class: 'bos' }, 'Bu risk için faaliyet yok.')));
  if (r.kontroller.length) sag.append(bolum('Dayandığı kontroller', 'Bu kontrollerin süresi geçerse ya da sonuç uygunsuzsa önlem doğrulanamaz.',
    el('ul', { class: 'liste' }, r.kontroller.map((k) => el('li', {}, el('div', { class: 'satir-bas' }, el('b', {}, k.ad), kontrolRozet(k.durum)),
      k.durum.son ? el('div', { class: 'soluk kucuk' }, `Son: ${tarih(k.durum.son.tarih)} · sonraki: ${sonrakiKontrol(k.durum)}`) : null)))));
  sag.append(bolum(`Bağlı bildirimler (${r.bildirimler.length})`, 'Son 30 kayıt.', r.bildirimler.length ? el('ul', { class: 'liste' }, r.bildirimler.map((b) => bildirimSatiri(b, { duzelt: duzeltebilir() }))) : el('p', { class: 'bos' }, 'Bağlı bildirim yok.')));
  ekle(sag, [riskDuzeltmeGecmisi(r.duzeltmeler)]);
  main.append(el('div', { class: 'izgara-2' }, sol, sag));
};

/** Kayıt düzeltme ve "artık geçerli değil" (KAL-07): yalnız İSG uzmanı, gerekçeyle; eski değer kartta kalır. */
function riskDuzeltFormu(r) {
  const tehlike = el('input', { type: 'text', maxlength: 200, value: r.tehlike }), risk = el('input', { type: 'text', maxlength: 200, value: r.risk });
  const bolge = el('select', {}, D.katalog.bolgeler.map((b) => el('option', { value: b.kod, selected: b.kod === r.bolge }, b.ad)));
  const gerekce = el('input', { type: 'text', maxlength: 300, placeholder: 'Neden? Ör. Tehlike adı yanlış yazılmış; makine kaldırıldı.' });
  const hata = hataKutusu();
  const neden = () => { if (gerekce.value.trim().length < 5) throw new Error('Gerekçeyi yaz.'); return gerekce.value; };
  const kaydet = el('button', { class: 'dugme ikincil', type: 'button', onclick: () => islem(kaydet, hata, async () => {
    await api(`riskler/${r.id}/duzelt`, { tehlike: tehlike.value, risk: risk.value, bolge: bolge.value, gerekce: neden() });
    toast(`${r.id} düzeltildi.`); yonlendir();
  }) }, 'Metni ya da bölgeyi düzelt');
  const kaldir = el('button', { class: 'dugme ikincil', type: 'button', onclick: () => islem(kaldir, hata, async () => {
    await api(`riskler/${r.id}/gecerlilik`, { gecerli: false, gerekce: neden() });
    toast(`${r.id} artık geçerli değil diye işaretlendi.`); yonlendir();
  }) }, 'Artık geçerli değil');
  return el('details', { class: 'kart', id: 'risk-duzelt' }, el('summary', {}, 'Kaydı düzelt ya da "artık geçerli değil" diye işaretle'),
    el('label', {}, 'Tehlike', tehlike), el('label', {}, 'Risk', risk), el('label', {}, 'Bölge', bolge), el('label', {}, 'Gerekçe (zorunlu)', gerekce),
    el('div', { class: 'dugmeler' }, kaydet, kaldir), hata,
    el('p', { class: 'ipucu' }, 'Eski metin silinmez, kartta görünür. "Artık geçerli değil" denen risk listeden, haritadan ve panodan çıkar; kartı ve puan geçmişi durur. Açık faaliyeti varsa önce o kapatılır ya da iptal edilir.'));
}
function gecersizKutu(r) {
  const d = r.duzeltmeler.find((x) => x.islem === 'gecersiz');
  const kutu = el('div', { class: 'oneri', id: 'risk-gecersiz' }, el('b', {}, 'Artık geçerli değil. '), `${tarih(r.gecersiz)}${d ? ` · ${d.kim} · ${d.gerekce}` : ''}`);
  if (D.oturum.rol !== 'uzman') return kutu;
  const gerekce = el('input', { type: 'text', maxlength: 300, placeholder: 'Neden? Ör. Makine yeniden kuruldu.' }), hata = hataKutusu();
  const d2 = el('button', { class: 'dugme kucuk ikincil', type: 'button', onclick: () => islem(d2, hata, async () => {
    if (gerekce.value.trim().length < 5) throw new Error('Gerekçeyi yaz.');
    await api(`riskler/${r.id}/gecerlilik`, { gecerli: true, gerekce: gerekce.value }); toast(`${r.id} yeniden geçerli.`); yonlendir();
  }) }, 'Yeniden geçerli yap');
  ekle(kutu, [el('label', {}, 'Gerekçe', gerekce), el('div', { class: 'dugmeler' }, d2), hata]);
  return kutu;
}
const RISK_ALAN_AD = { bolge: 'Bölge', tehlike: 'Tehlike', risk: 'Risk' };
function riskDuzeltmeGecmisi(l) {
  if (!l?.length) return null;
  return bolum(`Kayıt düzeltmeleri (${l.length})`, 'Silinmez.', el('ul', { class: 'liste' }, l.map((x) => el('li', {},
    el('div', { class: 'satir-bas' }, el('b', {}, { duzelt: 'Düzeltildi', gecersiz: 'Artık geçerli değil', gecerli: 'Yeniden geçerli' }[x.islem] ?? x.islem), el('span', { class: 'soluk kucuk' }, `${tarihSaat(x.tarih)} · ${x.kim}`)),
    x.eski && x.yeni ? Object.keys(x.yeni).map((a) => el('div', { class: 'kucuk' }, `${RISK_ALAN_AD[a] ?? a}: "${x.eski[a]}" → "${x.yeni[a]}"`)) : null,
    el('div', { class: 'soluk kucuk' }, `Gerekçe: ${x.gerekce}`)))));
}

function puanFormu(r) {
  const p = puanSecicileri(r.o, r.f, r.s);
  const gerekce = el('textarea', { maxlength: 400, placeholder: 'Neden? Ör. Son 90 günde Rampa 3\'te 3 ramak kala; kör nokta aynası yok.' });
  const kapali = r.doflar.filter((d) => d.durum === 'kapandi');
  const dofSec = el('select', {}, el('option', { value: '' }, 'Doğrulanmış DÖF seç'), kapali.map((d) => el('option', { value: d.id, disabled: Boolean(d.dayanakNedeni) }, `${d.id} · ${d.dayanakNedeni ? `dayanak olamaz (kullanıldı ya da ${D.katalog.ayarlar.dayanakGun} günden eski) · ` : ''}${d.onlemTuruAd ? `${d.onlemTuruAd} · ` : ''}${d.aciklama.slice(0, 60)}`)));
  const sorunlu = r.kontroller.filter((k) => ['uygunsuz', 'gecti'].includes(k.durum.durum));
  // Önlem kaydı (GH-016): metin yetmez; sorumlu, uygulama tarihi ve "sonra" fotoğrafı zorunlu.
  const onlemMetin = el('input', { type: 'text', maxlength: 300, placeholder: 'Ne yapıldı, nereye? Ör. Rampa 3\'e yaya bariyeri takıldı' });
  const onlemTur = onlemTuruSecici();
  const onlemSorumlu = el('select', {}, el('option', { value: '' }, 'Uygulayan yönetici'), D.katalog.amirler.map((a) => el('option', { value: a.kod }, a.ad)));
  const onlemTarih = el('input', { type: 'date', value: isoGun(), max: isoGun(), min: isoGun(Date.now() - D.katalog.ayarlar.dayanakGun * GUN) });
  const onlemFoto = fotoSecici({ etiket: 'Önlemin "sonra" fotoğrafı (zorunlu)', enCok: 2 });
  const onlemKutu = el('div', { class: 'izgara' }, el('label', {}, 'Uygulanan önlem', onlemMetin), el('label', {}, 'Önlem türü', onlemTur), el('label', {}, 'Sorumlu', onlemSorumlu), el('label', {}, 'Uygulama tarihi', onlemTarih));
  const dususKutu = el('div', { class: 'oneri gizli' }, el('b', {}, 'Puan düşüyor: dayanağı ne?'),
    el('p', { class: 'kucuk' }, 'Puan yalnız doğrulanmış bir DÖF\'e ya da kanıtlı bir önlem kaydına dayanarak düşürülebilir. Önlem kaydı geçmişte kalır; fotoğrafı sonradan değişmez.'),
    sorunlu.length ? el('p', {}, el('b', {}, `Şu an düşürülemez: ${sorunlu.map((k) => k.ad).join(', ')} için kontrol uygunsuz ya da süresi geçmiş.`), ' Önce yeni kontrol kaydı girilmeli.') : null,
    dofSec, el('div', { class: 'ipucu' }, 'veya uygulanmış önlemi kanıtıyla kaydet'), onlemKutu, onlemFoto.dugum);
  const kontrol = () => dususKutu.classList.toggle('gizli', !(R_hesap(+p.so.value, +p.sf.value, +p.ss.value) < r.R));
  for (const x of [p.so, p.sf, p.ss]) x.addEventListener('change', kontrol);
  const hata = hataKutusu();
  const ekip = ekipSecici();
  // Kontrol hiyerarşisi uyarısı kayıttan önce okunur (gerekçe sonra değiştirilemez); ikinci basış onaydır.
  const KAYDET = 'Puanı değiştir';
  let uyariOkundu = false;
  // Ekrandaki eski puan istekle gider: başka sekmede ya da başka uzmanca değiştiyse sunucu durur (409). Form açık kalır ve
  // "puan düşüyor" denetimi artık güncel puana bakar.
  const gorulen = () => ({ o: r.o, f: r.f, s: r.s });
  const puanDegisti = (e) => { if (e.kod !== 'puan_degisti' || !e.ayrinti) return; Object.assign(r, e.ayrinti); uyariSifirla(); kontrol(); };
  const kaydet = el('button', { class: 'dugme', type: 'button', onclick: () => islem(kaydet, hata, async () => {
    const onlem = !dofSec.value && onlemMetin.value.trim()
      ? { aciklama: onlemMetin.value, tur: onlemTur.value, sorumlu: onlemSorumlu.value, uygulama: onlemTarih.value, fotolar: await onlemFoto.al() } : undefined;
    const s = await api(`riskler/${r.id}/puan`, { ...p.deger(), gerekce: gerekce.value, dof: dofSec.value || undefined, onlem, uyariOkundu, gorulen: gorulen(), ekip: ekip.deger() }).catch((e) => {
      if (e.kod === 'uyari') { uyariOkundu = true; kaydet.textContent = 'Uyarıyı okudum, yine de değiştir'; }
      puanDegisti(e);
      throw e;
    });
    toast(`${r.id}: ${sayi(s.eskiR)} → ${sayi(s.yeniR)} (${s.sinif})${s.onlem ? ` · ${s.onlem}` : ''}`);
    yonlendir();
  }) }, KAYDET);
  const uyariSifirla = () => { uyariOkundu = false; kaydet.textContent = KAYDET; };
  for (const x of [p.so, p.sf, p.ss, dofSec, onlemTur]) x.addEventListener('change', uyariSifirla);
  const gozden = el('button', { class: 'dugme ikincil', type: 'button', onclick: () => islem(gozden, hata, async () => {
    await api(`riskler/${r.id}/gozden`, { gerekce: gerekce.value, gorulen: gorulen(), ekip: ekip.deger() }).catch((e) => { puanDegisti(e); throw e; }); toast(`${r.id} gözden geçirildi.`); yonlendir();
  }) }, 'Gözden geçirdim, değişiklik yok');
  return bolum('Puanı güncelle', 'Gerekçe iki düğme için de zorunlu: denetimde "neden?" sorusunun cevabı.', p.dugum, dususKutu, el('label', {}, 'Gerekçe', gerekce), ekip.dugum, el('div', { class: 'dugmeler' }, kaydet, gozden), hata);
}

/** Önlem türü seçimi (kontrol hiyerarşisi). Seçenek metni örnekle: amir "levha" için idari, "koruyucu" için mühendislik der. */
function onlemTuruSecici() {
  return el('select', { required: true }, el('option', { value: '' }, 'Seçin: hiyerarşide nerede?'),
    D.katalog.onlemTurleri.map((t) => el('option', { value: t.kod }, `${t.sira}. ${t.ad} (${t.ornek.toLocaleLowerCase('tr')})`)));
}

function dofAcFormu(r) {
  const aciklama = el('textarea', { maxlength: 400, placeholder: 'Ne yapılacak? Ör. Rampa 3\'e kör nokta aynası ve yaya bariyeri.' });
  const tur = onlemTuruSecici();
  const sorumlu = el('select', {}, D.katalog.amirler.map((a) => el('option', { value: a.kod }, a.ad)));
  const toleransYok = r.sinif === 'tolerans_yok', esasli = r.sinif === 'esasli';
  const A = D.katalog.ayarlar;
  // "Tolerans gösterilemez" riskte varsayılan termin kısa açılır; uzak termin uyarı ve gerekçe ister (B3).
  const termin = el('input', { type: 'date', value: isoGun(Date.now() + (toleransYok ? A.toleransYokTerminGun : 14) * GUN), min: isoGun() });
  // Esaslı bant: uzak termin engel değil, uyarı (karar 17 Aralık 2026). Seçilen gün sınırı aşınca form hemen söyler.
  const terminUyari = el('p', { class: 'oneri gizli', role: 'status' });
  const terminKontrol = () => {
    const gun = Math.round((Date.parse(`${termin.value}T00:00:00+03:00`) - Date.parse(`${isoGun()}T00:00:00+03:00`)) / GUN);
    const asti = esasli && Number.isFinite(gun) && gun > A.esasliTerminGun;
    terminUyari.textContent = asti ? `Termin ${gun} gün sonra, Kalkan'ın esaslı bant sınırı ${A.esasliTerminGun} gün. Faaliyet yine açılır; uyarı denetim kaydına yazılır.` : '';
    terminUyari.classList.toggle('gizli', !asti);
  };
  termin.addEventListener('change', terminKontrol);
  termin.addEventListener('input', terminKontrol);
  const terminGerekce = el('textarea', { maxlength: 400, placeholder: 'Ör. Rampa 3 vardiya boyunca kapatıldı; bariyer tedarik süresi 3 hafta, o zamana kadar yaya geçişi yok.' });
  const gerekceKutu = el('label', { class: 'gizli' }, 'Uzun termin gerekçesi (durdurma ya da geçici önlem)', terminGerekce);
  const hata = hataKutusu(), tek = tekKayit();
  const d = el('button', { class: 'dugme', type: 'button', onclick: () => islem(d, hata, async () => {
    const s = await api('dof', tek({ risk: r.id, aciklama: aciklama.value, onlemTuru: tur.value, sorumlu: sorumlu.value, termin: termin.value, terminGerekce: terminGerekce.value || undefined })).catch((e) => {
      if (e.kod === 'uyari') { gerekceKutu.classList.remove('gizli'); terminGerekce.focus(); }
      throw e;
    });
    toast(s.uyarilar?.length && esasli ? `${s.id} açıldı. Uyarı: termin ${A.esasliTerminGun} günden uzak (Esaslı bant).` : `${s.id} açıldı.`); location.hash = `#/dof/${s.id}`;
  }) }, 'Faaliyet aç');
  return el('details', { class: 'kart' }, el('summary', {}, 'Düzeltici / önleyici faaliyet aç'),
    el('label', {}, 'Faaliyet', aciklama),
    el('label', {}, 'Önlem türü', tur),
    el('p', { class: 'ipucu' }, 'Sıra 6331 sayılı Kanun md. 5 ve ISO 45001\'e göredir: üstteki önlem alttakinden etkilidir. Yüksek bir risk yalnız talimat ya da KKD ile düşürülürse Kalkan uyarır.'),
    toleransYok ? el('p', { class: 'oneri' }, `Bu risk "Tolerans gösterilemez" bandında. Ankara ders notu "hemen önlem alınmalı ya da kapatılması düşünülmeli", Kinney ve Wiruth (1976) "consider discontinuing operation" der. ${A.toleransYokTerminGun} günden uzak termin gerekçe ister (sınır Kalkan'ın varsayılanıdır, mevzuat gün vermez; Ayarlar'dan değişir).`) : null,
    esasli ? el('p', { class: 'ipucu' }, `Bu risk "Esaslı" bandında. Kaynaklar farklı söylüyor: Ankara ders notu "kısa dönemde (birkaç ay içinde)", Birgören (2017, Tablo 4) "hemen önlem alınmalıdır" der; mevzuat gün vermez. Kalkan ${A.esasliTerminGun} günden uzak termine uyarır, engellemez (sınır Kalkan'ın varsayılanıdır; Ayarlar'dan değişir).`) : null,
    el('div', { class: 'izgara' }, el('label', {}, 'Sorumlu (operasyon yöneticisi)', sorumlu), el('label', {}, 'Termin', termin)), terminUyari, gerekceKutu, el('div', { class: 'dugmeler' }, d), hata);
}

SAYFALAR.dof = async (main, [id]) => {
  if (id) return dofDetay(main, id);
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const { doflar } = await api(`dof${q.get('durum') ? `?durum=${q.get('durum')}` : ''}`);
  const gruplar = [['Termini geçmiş', doflar.filter((d) => d.gecikti)], ['Onay bekliyor', doflar.filter((d) => d.durum === 'dogrulama')],
    ['Sürüyor', doflar.filter((d) => !d.gecikti && (d.durum === 'acik' || d.durum === 'yapiliyor'))], ['Kapandı', doflar.filter((d) => d.durum === 'kapandi')], ['İptal edildi', doflar.filter((d) => d.durum === 'iptal')]];
  main.append(sayfaBasi('Düzeltici ve önleyici faaliyetler', `${doflar.length} faaliyet. Kapanan bir işin konusu ${D.katalog.ayarlar.dofGeriGun} gün içinde yeniden bildirilirse faaliyet kendiliğinden yeniden açılır.`, disaAktar(`api/disa/dof.csv${q.get('durum') ? `?durum=${encodeURIComponent(q.get('durum'))}` : ''}`)));
  for (const [baslik, liste] of gruplar) if (liste.length) main.append(bolum(`${baslik} (${liste.length})`, null, el('ul', { class: 'liste' }, liste.map((d) => dofSatiri(d, D.oturum.rol === 'uzman' || D.oturum.rol === 'amir')))));
};

/** İSG uzmanı DÖF'ün sorumlusunu değiştirir (amir başkasının işini alamaz, kendi işini veremez). Eski ve yeni sorumlu geçmişe yazılır. */
function sorumluFormu(d) {
  if (!d.sorumluSecenekleri?.length) return null;
  const sec = el('select', { 'aria-label': 'Yeni sorumlu' }, el('option', { value: '' }, 'Yeni sorumlu seç'), d.sorumluSecenekleri.map((k) => el('option', { value: k.kod }, k.ad)));
  const gerekce = el('input', { type: 'text', maxlength: 300, placeholder: 'Neden? Ör. Sevgi Kara yıllık izinde, iş vardiya 2\'ye geçti.' });
  const hata = hataKutusu();
  const b = el('button', { class: 'dugme kucuk ikincil', type: 'button', onclick: () => islem(b, hata, async () => {
    if (!sec.value) throw new Error('Yeni sorumluyu seç.');
    const r = await api(`dof/${d.id}/sorumlu`, { sorumlu: sec.value, gerekce: gerekce.value });
    toast(`${d.id}: sorumlu ${r.sorumluAd}.`); yonlendir();
  }) }, 'Sorumluyu değiştir');
  return el('details', { open: d.sorumluGecersiz || undefined }, el('summary', {}, d.sorumluGecersiz ? 'Sorumlu artık operasyon yöneticisi değil: başkasına ver' : 'Sorumluyu değiştir'),
    el('label', {}, 'Yeni sorumlu', sec), el('label', {}, 'Gerekçe (isteğe bağlı)', gerekce), el('div', { class: 'dugmeler' }, b), hata,
    el('p', { class: 'ipucu' }, 'Eski ve yeni sorumlu DÖF\'ün olay geçmişine ve denetim kaydına yazılır.'));
}

/** İSG uzmanı termini gerekçeyle değiştirir; ilk termin ve uzatma sayısı DÖF'te görünür kalır (24 Aralık 2026). */
function terminFormu(d) {
  if (D.oturum.rol !== 'uzman' || ['kapandi', 'iptal'].includes(d.durum)) return null;
  const yeni = el('input', { type: 'date', min: isoGun() });
  const gerekce = el('input', { type: 'text', maxlength: 300, placeholder: 'Neden? Ör. Yedek parça 5 Ocak\'ta geliyor.' });
  const hata = hataKutusu();
  const b = el('button', { class: 'dugme kucuk ikincil', type: 'button', onclick: () => islem(b, hata, async () => {
    if (!yeni.value) throw new Error('Yeni termini seç.');
    const r = await api(`dof/${d.id}/termin`, { termin: yeni.value, gerekce: gerekce.value });
    toast(r.uyarilar.length ? r.uyarilar.join(' ') : `${d.id}: yeni termin ${tarih(r.termin)}.`); yonlendir();
  }) }, 'Termini değiştir');
  return el('details', {}, el('summary', {}, 'Termini değiştir'), el('label', {}, 'Yeni termin', yeni), el('label', {}, 'Gerekçe (zorunlu)', gerekce), el('div', { class: 'dugmeler' }, b), hata);
}

/** Yanlış açılan DÖF: uzman gerekçeyle iptal eder, gerekirse yeniden açar. */
function iptalFormu(d) {
  if (D.oturum.rol !== 'uzman' || d.durum === 'kapandi') return null;
  const hata = hataKutusu();
  if (d.durum === 'iptal') {
    const g = el('button', { class: 'dugme kucuk ikincil', type: 'button', onclick: () => islem(g, hata, async () => { await api(`dof/${d.id}/durum`, { durum: 'yapiliyor' }); toast(`${d.id} yeniden açıldı.`); yonlendir(); }) }, 'İptali geri al');
    return el('div', {}, el('div', { class: 'dugmeler' }, g), hata);
  }
  const gerekce = el('input', { type: 'text', maxlength: 300, placeholder: 'Neden? Ör. Aynı iş D-004 ile zaten açık.' });
  const b = el('button', { class: 'dugme kucuk ikincil', type: 'button', onclick: () => islem(b, hata, async () => {
    await api(`dof/${d.id}/iptal`, { gerekce: gerekce.value }); toast(`${d.id} iptal edildi.`); yonlendir();
  }) }, 'DÖF\'ü iptal et');
  return el('details', {}, el('summary', {}, 'Yanlış açıldı: iptal et'), el('label', {}, 'Gerekçe (zorunlu)', gerekce), el('div', { class: 'dugmeler' }, b), hata,
    el('p', { class: 'ipucu' }, 'İptal edilen faaliyet geçmişte kalır, puan düşürmeye dayanak olmaz.'));
}

async function dofDetay(main, id) {
  const d = await api(`dof/${id}`);
  main.append(sayfaBasi(`${d.id} · ${d.riskOzet.tehlike}`, d.aciklama, el('a', { class: 'dugme ikincil', href: `#/risk/${d.risk}` }, `${d.risk} risk kartı`)));
  main.append(el('div', { class: 'izgara-2' },
    el('div', {}, bolum('Durum', null, el('div', { class: 'satir-bas' }, dofRozet(d), d.yenidenAcilma ? el('span', { class: 'rozet kotu' }, `${d.yenidenAcilma} kez yeniden açıldı`) : null),
      el('p', { class: 'kucuk' }, `Sorumlu ${d.sorumluAd} · termin ${tarih(d.termin)}${uzatmaMetni(d)} · açılış ${tarih(d.olusturma)}${d.kapanis ? ` · ${d.durum === 'iptal' ? 'iptal' : 'kapanış'} ${tarih(d.kapanis)}` : ''}`),
      d.kalicilikBekliyor ? el('p', { class: 'oneri' }, `Kalıcılık fotoğrafı bekleniyor (${tarih(d.yenidenKontrol)}).`) : null,
      d.kalicilik ? el('p', { class: 'kucuk' }, `30. gün fotoğrafı ${tarih(d.kalicilik)} tarihinde eklendi.`) : null,
      geriCevirmeNotu(d), dofEylemleri(d), terminFormu(d), sorumluFormu(d), iptalFormu(d)),
    bolum('Fotoğraf kanıtları', null, fotoSira(d.fotolar) || el('p', { class: 'bos' }, 'Henüz fotoğraf yok.')),
    d.kaynak ? bolum('Kaynak bildirim', null, el('ul', { class: 'liste' }, bildirimSatiri(d.kaynak))) : null),
    bolum('Olaylar', 'Kim, ne zaman, hangi durumdan hangisine.', el('ul', { class: 'zaman' }, d.olaylar.map((o) => el('li', {},
      el('div', { class: 'satir-bas' }, el('b', {}, o.tur === 'sorumlu' ? 'Sorumlu değişti' : o.tur === 'termin' ? 'Termin değişti' : o.eski && o.eski !== o.yeni ? `${o.eski} → ${o.yeni}` : o.yeni), el('span', { class: 'soluk kucuk' }, `${tarihSaat(o.tarih)} · ${o.kim}`)),
      o.not ? el('div', { class: 'kucuk' }, o.not) : null))))));
}

SAYFALAR.kontroller = async (main) => {
  const [{ kontroller, kullanimDisi = [] }, duz] = await Promise.all([api('kontroller'), duzeltebilir() ? api('duzeltmeler') : null]);
  const sorunlu = kontroller.filter((k) => ['uygunsuz', 'gecti', 'yok'].includes(k.durum.durum)).length;
  main.append(sayfaBasi('Periyodik kontroller', `${kontroller.length} ekipman. ${sorunlu ? `${sorunlu} tanesinin kontrolü sorunlu.` : 'Hepsi zamanında ya da yaklaşıyor.'} Periyotlar ayar tablosundadır; iş yerinin kendi programı esastır.`));
  if (D.oturum.rol === 'amir' || D.oturum.rol === 'uzman') main.append(kontrolFormu(kontroller));
  main.append(el('div', { class: 'kart tablo-sar' }, el('table', { class: 'kartli' }, el('thead', {}, el('tr', {}, ['Ekipman', 'Kontrol', 'Durum', 'Son kontrol', 'Sonraki', 'Bağlı riskler'].map((b) => el('th', {}, b)))),
    el('tbody', {}, kontroller.map((k) => el('tr', {}, el('td', {}, el('b', {}, k.ad), el('div', { class: 'soluk kucuk' }, `${k.varlik} · ${k.bolgeAd}`)), el('td', {}, k.turAd), el('td', {}, kontrolRozet(k.durum)),
      el('td', { 'data-ad': 'Son' }, k.durum.son ? [tarih(k.durum.son.tarih), k.durum.son.sonuc !== 'uygun' ? el('div', { class: 'soluk kucuk' }, `${k.durum.son.sonuc === 'kismen' ? 'Kısmen uygun' : 'Uygunsuz'}: ${k.durum.son.not_metni || ''}`) : null] : '–'),
      el('td', { 'data-ad': 'Sonraki' }, sonrakiKontrol(k.durum)), el('td', {}, k.riskler.map((r) => el('a', { href: `#/risk/${r}`, class: 'rozet ana' }, r)))))))));
  if (duz) ekle(main, [kontrolDuzeltFormu(duz.kontroller), duzeltmeGecmisi(duz.gecmis, 'kontrol')]);
  if (D.oturum.rol === 'uzman') main.append(ekipmanDurumFormu(kontroller, kullanimDisi));
  else if (kullanimDisi.length) main.append(bolum('Kullanım dışı ekipman', null, kullanimDisiListe(kullanimDisi)));
};

// --- Düzeltme (KAL-05): yanlış bağlanan bildirim ve yanlış girilen kontrol. Eski kayıt silinmez, "düzeltildi" diye durur. ---
const duzeltebilir = () => D.oturum && ['uzman', 'mudur'].includes(D.oturum.rol);
const ISLEM_AD = { bagla: 'riske bağlanmıştı', yeni_risk: 'yeni risk açılmıştı', kapat: 'kapatılmıştı', ayni_olay: 'başka bildirimle birleştirilmişti' };
const SONUC_AD = { uygun: 'Uygun', kismen: 'Kısmen uygun', uygunsuz: 'Uygunsuz' };

/** İşlenmiş bildirimin altındaki "yanlış işlendi" formu. */
function geriAlFormu(b) {
  const gerekce = el('input', { type: 'text', maxlength: 300, placeholder: 'Neden? Ör. Bu olay rampada oldu, R-05 değil.' });
  const hata = hataKutusu();
  const d = el('button', { class: 'dugme kucuk ikincil', type: 'button', onclick: () => islem(d, hata, async () => {
    if (gerekce.value.trim().length < 5) throw new Error('Neden geri aldığını yaz.');
    const r = await api(`bildirimler/${b.id}/geri-al`, { gerekce: gerekce.value });
    toast([`${b.id} gelen kutusuna döndü.`, r.dofKapandi ? `${r.dofKapandi} eski kapanışına döndü.` : '', r.dofAcikKaldi ? `${r.dofAcikKaldi} açık kaldı: üzerinde çalışılmış.` : '',
      r.kalanRisk ? `Bu bildirimden açılan ${r.kalanRisk} risk kaydında kalır.` : ''].filter(Boolean).join(' '));
    yonlendir();
  }) }, 'Geri al');
  return el('details', { class: 'duzelt' }, el('summary', {}, 'Yanlış işlendi: geri al'), el('label', {}, 'Gerekçe (zorunlu)', gerekce), el('div', { class: 'dugmeler' }, d), hata,
    el('p', { class: 'ipucu' }, 'Bildirim gelen kutusuna döner ve bu riskin sayımından çıkar. Eski işlem kayıtta durur.'));
}

/** Yanlış girilen kontrol: eskisi hesaptan çıkar, istenirse doğrusu aynı anda yazılır. */
function kontrolDuzeltFormu(kayitlar) {
  if (!kayitlar.length) return null;
  const yaz = (k) => `${k.ad} (${k.varlik}) · ${tarih(k.tarih)} · ${SONUC_AD[k.sonuc]}`;
  const sec = el('select', {}, el('option', { value: '' }, 'Yanlış kaydı seç (en yenisi üstte)'), kayitlar.map((k) => el('option', { value: k.id }, yaz(k))));
  const gerekce = el('input', { type: 'text', maxlength: 300, placeholder: 'Neden? Ör. Rapor tarihi yerine bugünün tarihi girilmiş.' });
  const mod = el('select', {}, el('option', { value: 'dogru' }, 'Doğrusunu şimdi yaz'), el('option', { value: 'cikar' }, 'Yalnız hesaptan çıkar'));
  const ekipman = el('select', {}, D.katalog.varliklar.map((v) => el('option', { value: v.kod }, `${v.ad} (${v.kod})`)));
  const tarihG = el('input', { type: 'date', max: isoGun() });
  const sonuc = el('select', {}, Object.entries(SONUC_AD).map(([v, a]) => el('option', { value: v }, a)));
  const yapan = el('input', { type: 'text', maxlength: 80 }), raporNo = el('input', { type: 'text', maxlength: 40 }), not = el('input', { type: 'text', maxlength: 300 });
  const alanlar = el('div', {}, el('div', { class: 'izgara' }, el('label', {}, 'Ekipman', ekipman), el('label', {}, 'Doğru tarih', tarihG), el('label', {}, 'Sonuç', sonuc)),
    el('div', { class: 'izgara' }, el('label', {}, 'Yapan', yapan), el('label', {}, 'Rapor no', raporNo), el('label', {}, 'Bulgu', not)));
  const goster = () => { alanlar.hidden = mod.value !== 'dogru' || !sec.value; };
  // Seçilen kaydın değerleri dolu gelir: yalnız yanlış olan değiştirilir
  sec.addEventListener('change', () => { const k = kayitlar.find((x) => x.id === sec.value); if (k) { ekipman.value = k.varlik; tarihG.value = isoGun(k.tarih); sonuc.value = k.sonuc; yapan.value = k.yapan ?? ''; raporNo.value = k.raporNo ?? ''; not.value = k.not ?? ''; } goster(); });
  mod.addEventListener('change', goster); goster();
  const hata = hataKutusu();
  const d = el('button', { class: 'dugme ikincil', type: 'button', onclick: () => islem(d, hata, async () => {
    const k = kayitlar.find((x) => x.id === sec.value);
    if (!k) throw new Error('Düzeltilecek kaydı seç.');
    if (gerekce.value.trim().length < 5) throw new Error('Neden düzelttiğini yaz.');
    const yeni = { varlik: ekipman.value, tarih: tarihG.value, sonuc: sonuc.value, yapan: yapan.value, raporNo: raporNo.value, not: not.value };
    if (mod.value === 'dogru' && yeni.varlik === k.varlik && yeni.tarih === isoGun(k.tarih) && yeni.sonuc === k.sonuc && yeni.yapan === (k.yapan ?? '') && yeni.raporNo === (k.raporNo ?? '') && yeni.not === (k.not ?? '')) throw new Error('Hiçbir değer değişmedi. Yanlış olanı düzelt ya da "Yalnız hesaptan çıkar" seç.');
    const r = await api(`kontroller/${k.id}/duzelt`, { gerekce: gerekce.value, ...(mod.value === 'dogru' ? { yeni } : {}) });
    toast(r.yeniId ? `Düzeltildi. Yeni kayıt: ${r.yeniId}.` : 'Kayıt hesaptan çıktı.'); yonlendir();
  }) }, 'Düzelt');
  return el('details', { class: 'kart', id: 'kontrol-duzelt' }, el('summary', {}, 'Yanlış kontrol kaydını düzelt'), el('div', { class: 'izgara' }, el('label', {}, 'Yanlış kayıt', sec), el('label', {}, 'Ne yapılsın?', mod)), alanlar,
    el('label', {}, 'Gerekçe (zorunlu)', gerekce), el('div', { class: 'dugmeler' }, d), hata,
    el('p', { class: 'ipucu' }, 'Eski kayıt silinmez; "düzeltildi" diye durur ve durum, periyot ve puan hesabına girmez.'));
}

/** Düzeltilen kayıtlar: ne yanlıştı, kim, neden. tur: 'kontrol' | 'bildirim' */
function duzeltmeGecmisi(gecmis, tur) {
  const l = gecmis.filter((g) => g.tur === tur);
  if (!l.length) return null;
  const ad = (kod) => D.katalog.varliklar.find((v) => v.kod === kod)?.ad ?? kod;
  return bolum(`Düzeltilen kayıtlar (${l.length})`, 'Hesaba girmez, silinmez.', el('ul', { class: 'liste' }, l.map((g) => el('li', {},
    el('div', { class: 'satir-bas' }, el('b', {}, g.nesne), el('span', { class: 'rozet gri' }, 'Düzeltildi'), el('span', { class: 'soluk kucuk' }, `${tarihSaat(g.tarih)} · ${g.kim}`)),
    el('div', { class: 'kucuk' }, tur === 'kontrol' ? `${ad(g.eski.varlik)} · ${g.eski.kontrolTarihi.split('-').reverse().join('.')} · ${SONUC_AD[g.eski.sonuc]}${g.yeni ? ` → doğrusu ${g.yeni.id}` : ''}`
      : `${g.eski.risk ? `${g.eski.risk}: ` : ''}${ISLEM_AD[g.eski.islem] ?? g.eski.islem}`),
    el('div', { class: 'soluk kucuk' }, `Gerekçe: ${g.gerekce}`)))));
}

const kullanimDisiListe = (liste) => el('ul', { class: 'liste' }, liste.map((k) => el('li', {}, el('b', {}, `${k.ad} (${k.varlik})`), el('div', { class: 'soluk kucuk' }, `${tarih(k.tarih)} · ${k.kim} · ${k.gerekce}`))));

/** Hurdaya ayrılan ya da satılan ekipman: İSG uzmanı gerekçeyle kullanım dışı bırakır; periyot ve puan kilidine girmez, geçmişi kalır. */
function ekipmanDurumFormu(kontroller, dis) {
  const sec = el('select', {}, el('option', { value: '' }, 'Ekipman seç'), el('optgroup', { label: 'Kullanım dışı bırak' }, kontroller.map((k) => el('option', { value: `1:${k.varlik}` }, `${k.ad} (${k.varlik})`))),
    dis.length ? el('optgroup', { label: 'Yeniden kullanıma al' }, dis.map((k) => el('option', { value: `0:${k.varlik}` }, `${k.ad} (${k.varlik})`))) : null);
  const gerekce = el('input', { type: 'text', maxlength: 300, placeholder: 'Neden? Ör. Hurdaya ayrıldı, tutanak 2026/14.' });
  const hata = hataKutusu();
  const b = el('button', { class: 'dugme ikincil', type: 'button', onclick: () => islem(b, hata, async () => {
    if (!sec.value) throw new Error('Ekipmanı seç.');
    const r = await api('kontroller/ekipman', { varlik: sec.value.slice(2), kullanimDisi: sec.value[0] === '1', gerekce: gerekce.value });
    toast(`${r.ad} ${r.kullanimDisi ? 'kullanım dışı' : 'yeniden kullanımda'}.`); yonlendir();
  }) }, 'Kaydet');
  return el('details', { class: 'kart' }, el('summary', {}, `Kullanım dışı ekipman (${dis.length})`), dis.length ? kullanimDisiListe(dis) : null,
    el('div', { class: 'izgara' }, el('label', {}, 'Ekipman', sec), el('label', {}, 'Gerekçe (zorunlu)', gerekce)), el('div', { class: 'dugmeler' }, b), hata,
    el('p', { class: 'ipucu' }, 'Kullanım dışı ekipmanın kontrolü beklenmez ve bağlı risklerin puanını kilitlemez. Geçmiş kontrolleri silinmez.'));
}

function kontrolFormu(kontroller) {
  // Boş açılır: hazır "Uygun", kimsenin vermediği bir sonucu kayda geçirebilir.
  const varlik = el('select', { required: true }, el('option', { value: '' }, 'Ekipman seç'), kontroller.map((k) => el('option', { value: k.varlik }, `${k.ad} (${k.varlik}) · ${D.katalog.kontrolDurumlari[k.durum.durum]}`)));
  const tarihG = el('input', { type: 'date', value: isoGun(), max: isoGun() });
  const sonuc = el('select', { required: true }, [['', 'Sonuç seç'], ['uygun', 'Uygun'], ['kismen', 'Kısmen uygun'], ['uygunsuz', 'Uygunsuz']].map(([v, a]) => el('option', { value: v }, a)));
  const yapan = el('input', { type: 'text', maxlength: 80, placeholder: 'Kontrolü yapan kişi / firma' });
  const raporNo = el('input', { type: 'text', maxlength: 40, placeholder: 'Ör. KE-2026-118 (raf, forklift ve elektrikte zorunlu)' });
  const not = el('input', { type: 'text', maxlength: 300, placeholder: 'Bulgu ya da onarım (uygunsuz, kısmen ya da son kontrolü uygunsuz ekipmanda zorunlu)' });
  const foto = fotoSecici({ etiket: 'Rapor fotoğrafı (isteğe bağlı)', enCok: 1 });
  const hata = hataKutusu(), tek = tekKayit();
  const d = el('button', { class: 'dugme', type: 'button', onclick: () => islem(d, hata, async () => {
    if (!varlik.value) throw new Error('Kontrol edilen ekipmanı seç.');
    if (!tarihG.value) throw new Error('Kontrol tarihini seç.');
    if (!sonuc.value) throw new Error('Kontrolün sonucunu seç.');
    const r = await api('kontroller', tek({ varlik: varlik.value, tarih: tarihG.value, sonuc: sonuc.value, yapan: yapan.value, raporNo: raporNo.value, not: not.value, fotolar: await foto.al() }));
    toast(`Kontrol kaydedildi: ${D.katalog.kontrolDurumlari[r.durum.durum]}.`); yonlendir();
  }) }, 'Kaydet');
  return el('details', { class: 'kart' }, el('summary', {}, 'Kontrol kaydı gir'), el('div', { class: 'izgara' }, el('label', {}, 'Ekipman', varlik), el('label', {}, 'Tarih', tarihG), el('label', {}, 'Sonuç', sonuc)),
    el('div', { class: 'izgara' }, el('label', {}, 'Yapan', yapan), el('label', {}, 'Rapor no', raporNo), el('label', {}, 'Bulgu', not)), foto.dugum, el('div', { class: 'dugmeler' }, d), hata);
}

SAYFALAR.harita = async (main, _p, q) => {
  const [h, { riskler }] = await Promise.all([api('harita'), api('riskler')]);
  let secili = q.get('bolge') || null;
  const yer = el('div'), liste = el('div');
  const renk = Object.fromEntries(h.bolgeler.map((b) => [b.kod, b.sinif]));
  const yazi = Object.fromEntries(h.bolgeler.map((b) => [b.kod, b.riskSayisi ? `Puan ${sayi(b.enYuksekR)}` : 'risk yok']));
  // Klavye ve ekran okuyucu için plandaki bölgelerin düğme karşılığı
  const dugmeler = el('div', { class: 'cipler', role: 'group', 'aria-label': 'Bölge seç' }, h.bolgeler.map((b) => el('button', { type: 'button', class: 'cip', 'data-kod': b.kod, onclick: () => { secili = b.kod; ciz(); } }, `${b.kisa || b.ad} · ${yazi[b.kod]}`)));
  const ciz = () => {
    yer.replaceChildren(plan({ bolgeRenk: renk, bolgeYazi: yazi, noktalar: h.noktalar, varliklar: h.varliklar, secili, baslik: 'Risk haritası: bölgeler en yüksek riskin sınıfına göre renkli', tikla: (_x, _y, b) => { secili = b; ciz(); } }), planLejanti());
    for (const d of dugmeler.children) d.setAttribute('aria-pressed', String(d.dataset.kod === secili));
    const b = D.katalog.bolgeler.find((z) => z.kod === secili);
    liste.replaceChildren(b ? bolum(b.ad, `${h.noktalar.filter((n) => n.bolge === b.kod).length} bildirim (son 30 gün)`, el('ul', { class: 'liste' },
      riskler.filter((r) => r.bolge === b.kod).map((r) => el('li', {}, el('div', { class: 'satir-bas' }, el('a', { href: `#/risk/${r.id}` }, el('b', {}, `${r.id} · ${r.tehlike}`)), rozetR(r.R, r.sinif, r.sinifAd),
        r.oneriler.length ? el('span', { class: 'rozet uyari' }, 'Gözden geçir') : null)))))
      : el('p', { class: 'soluk' }, 'Bir bölge seç: riskleri burada listelenir.'));
  };
  ciz();
  main.append(sayfaBasi('Risk haritası', 'Bölgenin rengi oradaki en yüksek riskin sınıfı. Noktalar son 30 günün bildirimleri.'), el('div', { class: 'kart' }, yer, dugmeler), liste);
};

SAYFALAR.pano = async (main) => {
  const p = await api('pano');
  const s = p.sayilar;
  const cumle = [];
  if (s.esasli + s.toleransYok) cumle.push(`${s.toleransYok ? `${s.toleransYok} tolerans gösterilemez ve ` : ''}${s.esasli} esaslı risk var`);
  if (s.gecikenDof) cumle.push(`${s.gecikenDof} faaliyetin termini geçti`);
  if (s.kontrolSorun) cumle.push(`${s.kontrolSorun} periyodik kontrol sorunlu`);
  if (s.oneri) cumle.push(`kanıt ${s.oneri} riskin yeniden değerlendirilmesini istiyor`);
  main.append(sayfaBasi('Pano', `Depo müdürü için: bu hafta karar ya da kaynak gerektirenler. ${tarih(p.simdi)} itibarıyla.`));
  main.append(el('p', { class: 'ozet-cumle' }, cumle.length ? `${cumle.join('; ')}.` : 'Karar gerektiren bir şey yok.'));
  main.append(rdKarti(p.kurum));
  const kutu = (deger, ad, sinif, href) => el('a', { class: `sayi ${deger ? sinif : 'iyi'}`, href }, el('b', {}, deger), el('span', {}, ad));
  main.append(el('div', { class: 'sayilar' },
    kutu(s.toleransYok + s.esasli, 'esaslı ve üstü risk', 'kotu', '#/riskler'), kutu(s.oneri, 'gözden geçirilecek risk', 'uyari', D.oturum.rol === 'uzman' ? '#/masa' : '#/riskler'),
    kutu(s.gecikenDof, 'termini geçmiş DÖF', 'kotu', '#/dof'), kutu(s.dogrulama, 'onay bekleyen DÖF', 'uyari', '#/dof?durum=dogrulama'),
    kutu(s.kontrolSorun, 'sorunlu kontrol', 'kotu', '#/kontroller'), el('div', { class: 'sayi' }, el('b', {}, s.ramak30), el('span', {}, 'ramak kala (son 30 gün)'))));
  main.append(el('div', { class: 'izgara-2' },
    el('div', {}, bolum('En yüksek riskler', null, el('ul', { class: 'liste' }, p.enYuksek.map((r) => el('li', {}, el('div', { class: 'satir-bas' }, el('a', { href: `#/risk/${r.id}` }, el('b', {}, `${r.id} · ${r.tehlike}`)), rozetR(r.R, r.sinif, r.sinifAd)),
      el('div', { class: 'soluk kucuk' }, `${r.bolgeAd}${r.acikDof ? ` · ${r.acikDof} açık DÖF` : ' · açık DÖF yok'}${r.oneriler.length ? ' · kanıt gözden geçirme istiyor' : ''}`))))),
    bolum('Bildirimler ay ay', 'Ramak kala bildirimi artıyorsa ya tehlike artıyor ya da insanlar bildirmeye güveniyor; ikisi de bakılacak bir şey.', trendGrafik(p.aylar))),
    el('div', {}, bolum('Açık faaliyetler', 'Kapanmış olup 30. gün kalıcılık fotoğrafı beklenenler de burada.', el('ul', { class: 'liste' }, p.doflar.map((d) => dofSatiri(d, false)))),
      bolum('5S: açık düzen bulguları', 'Bölgedeki işlenmemiş 5S bulgusu sayısı ve son 30 günde gelen bulgu.', el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Bölge'), el('th', { class: 'sayi-h' }, 'Açık'), el('th', { class: 'sayi-h' }, 'Son 30 gün'))),
        el('tbody', {}, p.besS.map((b) => el('tr', {}, el('td', {}, b.ad), el('td', { class: 'sayi-h' }, b.acik), el('td', { class: 'sayi-h' }, b.son30)))))))));
};

/** Aylık bildirim grafiği: iki seri yan yana çubuk, lejant ve üzerine gelince değer. */
function trendGrafik(aylar) {
  const W = 640, H = 240, sol = 30, alt = 28, ust = 12;
  const en = Math.max(1, ...aylar.flatMap((a) => [a.ramakKala, a.isgBulgu]));
  const adim = Math.max(1, Math.ceil(en / 4));
  const tepe = adim * 4;
  const y = (v) => ust + (H - ust - alt) * (1 - v / tepe);
  const genislik = (W - sol) / aylar.length;
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'grafik', role: 'img', 'aria-label': 'Son 12 ayda aylık ramak kala ve İSG bulgusu sayısı' });
  for (let v = 0; v <= tepe; v += adim) g.append(svg('line', { x1: sol, x2: W, y1: y(v), y2: y(v), class: 'eksen' }), svg('text', { x: sol - 6, y: y(v) + 4, 'text-anchor': 'end' }, v));
  const AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  aylar.forEach((a, i) => {
    const x0 = sol + i * genislik + genislik * 0.18, w = genislik * 0.3;
    const cubuk = (v, x, sinif, ad) => {
      const h = Math.max(0, y(0) - y(v));
      const r = svg('path', { d: h > 4 ? `M${x} ${y(0)} V${y(v) + 4} q0 -4 4 -4 H${x + w - 4} q4 0 4 4 V${y(0)} Z` : `M${x} ${y(0)} V${y(0) - h} H${x + w} V${y(0)} Z`, class: sinif });
      r.append(svg('title', {}, `${AY[Number(a.ay.slice(5)) - 1]} ${a.ay.slice(0, 4)}: ${v} ${ad}`));
      return r;
    };
    g.append(cubuk(a.ramakKala, x0, 's2', 'ramak kala'), cubuk(a.isgBulgu, x0 + w + 2, 's1', 'İSG bulgusu'),
      svg('text', { x: sol + i * genislik + genislik / 2, y: H - 8, 'text-anchor': 'middle' }, AY[Number(a.ay.slice(5)) - 1]));
  });
  const tablo = el('details', {}, el('summary', {}, 'Tablo olarak gör'), el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Ay'), ['Ramak kala', 'İSG bulgusu', '5S bulgusu'].map((b) => el('th', { class: 'sayi-h' }, b)))),
    el('tbody', {}, aylar.map((a) => el('tr', {}, el('td', {}, `${AY[Number(a.ay.slice(5)) - 1]} ${a.ay.slice(0, 4)}`), el('td', { class: 'sayi-h' }, a.ramakKala), el('td', { class: 'sayi-h' }, a.isgBulgu), el('td', { class: 'sayi-h' }, a.besS))))));
  const lejant = el('div', { class: 'lejant' }, el('span', {}, el('i', { class: 'onemli' }), 'Ramak kala'), el('span', {}, el('i', { class: 'lejant-ana' }), 'İSG bulgusu (saha turu)'));
  lejant.lastChild.firstChild.style.background = 'var(--ana)';
  lejant.firstChild.firstChild.style.background = 'var(--vurgu)';
  return el('div', {}, g, lejant, tablo);
}

/** Ölçek tablosunun adı ve kaynağı: puan seçicinin altında (hangi tabloyla puanlandığı ekranda yazsın). */
function olcekNotu() {
  const o = D.katalog.olcek;
  return o ? el('p', { class: 'soluk kucuk' }, `Etiketler: ${o.ad} (${o.kaynak}). Sınıf sınırları 20 / 70 / 200 / 400.`) : null;
}

/**
 * Değerlendirme ekibi (RD Yönetmeliği md. 6): rol + ad satırları. İsteğe bağlı ama her puan kaydında görünür;
 * onay akışı yoktur. deger(): dolu satırlar [{rol, ad}].
 */
function ekipSecici() {
  const satirlar = el('div', { class: 'ekip-satirlari' });
  const satir = () => {
    const rol = el('select', { 'aria-label': 'Ekipteki rolü' }, el('option', { value: '' }, 'Rol seç'), D.katalog.ekipRolleri.map((r) => el('option', { value: r.kod }, r.ad)));
    const ad = el('input', { type: 'text', maxlength: 80, 'aria-label': 'Ad soyad', placeholder: 'Ad soyad' });
    const sil = el('button', { type: 'button', class: 'dugme kucuk ikincil', 'aria-label': 'Bu kişiyi çıkar', onclick: () => { s.remove(); } }, 'Çıkar');
    const s = el('div', { class: 'ekip-satir' }, rol, ad, sil);
    satirlar.append(s);
    return s;
  };
  satir();
  const ekleD = el('button', { type: 'button', class: 'dugme kucuk ikincil', onclick: () => { if (satirlar.children.length < 12) satir().querySelector('select').focus(); } }, 'Kişi ekle');
  return {
    dugum: el('fieldset', { class: 'ekip' }, el('legend', {}, 'Değerlendirme ekibinde kimler vardı? (isteğe bağlı)'),
      el('p', { class: 'ipucu' }, 'Risk değerlendirmesini işverenin kurduğu ekip yapar: işveren ya da vekili, iş güvenliği uzmanı, işyeri hekimi, çalışan temsilcisi, destek elemanı, bilgi sahibi çalışanlar (RD Yönetmeliği md. 6). Kayda ve Excel aktarımına yazılır; onay istemez.'),
      satirlar, el('div', { class: 'ekip-ekle' }, ekleD)),   // .dugmeler değil: formun ilk .dugmeler düğmesi "Puanı değiştir" kalsın (ekran testleri)
    deger: () => [...satirlar.children].map((x) => ({ rol: x.querySelector('select').value, ad: x.querySelector('input').value.trim() })).filter((u) => u.rol || u.ad),
  };
}

/** Etiket geçişi: anlamı değişen basamaktaki riskler (puan ve sınıf aynı). Uzman bir kez görür. */
function olcekGecisiKarti(g) {
  const hata = hataKutusu();
  const uzman = D.oturum.rol === 'uzman';
  const tamam = el('button', { class: 'dugme', type: 'button', onclick: () => islem(tamam, hata, async () => { await api('olcek/goruldu', {}); toast('Liste görüldü olarak kaydedildi.'); yonlendir(); }) }, 'Listeyi gördüm');
  return el('section', { class: 'kart vurgulu' }, el('h2', {}, `Fine-Kinney etiketleri değişti: ${g.riskler.length} riskin basamağının anlamı farklı`),
    el('p', {}, `${g.eskiAd} → ${g.yeniAd}. Puanlar ve sınıflar değişmedi (sayılar aynı); yalnız aşağıdaki basamakların anlamı değişti. Bu risklerin puanı yeni anlamla hâlâ doğru mu, risk kartından bakın.`),
    el('ul', { class: 'kucuk' }, g.degisen.map((d) => el('li', {}, `${d.olcekAd} ${sayi(d.deger)}: "${d.eski}" → "${d.yeni}"`))),
    el('ul', { class: 'liste' }, g.riskler.map((r) => el('li', {}, el('div', { class: 'satir-bas' }, el('a', { href: `#/risk/${r.id}` }, el('b', {}, `${r.id} · ${r.tehlike}`)), rozetR(r.R, r.sinif, r.sinifAd)),
      el('div', { class: 'soluk kucuk' }, r.basamaklar.join(' · '))))),
    uzman ? el('div', { class: 'dugmeler' }, tamam) : el('p', { class: 'soluk kucuk' }, 'İSG uzmanı listeyi görünce bu kart kalkar.'), hata);
}

/** Panoda RD geçerliliği: tehlike sınıfına göre 2/4/6 yıl (RD Yönetmeliği md. 12(1)). */
function rdKarti(k) {
  if (!k?.gecerlilik) {
    return el('section', { class: 'kart' }, el('h2', {}, 'Risk değerlendirmesinin geçerliliği'),
      el('p', {}, 'NACE kodu ve risk değerlendirmesinin yapıldığı tarih girilmedi: geçerlilik tarihi hesaplanamıyor (RD Yönetmeliği md. 11(1)(c), 12(1)).'),
      el('a', { class: 'dugme ikincil', href: '#/ayarlar' }, 'Ayarlar\'a git'));
  }
  const g = k.gecerlilik;
  const durum = g.durum === 'gecti' ? `${-g.kalanGun} gün önce doldu: yenilenmeli` : `${sayi(g.kalanGun)} gün kaldı`;
  return el('section', { class: `kart rd-kart ${g.durum}` }, el('h2', {}, 'Risk değerlendirmesinin geçerliliği'),
    el('p', { class: 'buyuk-satir' }, el('b', {}, tarih(g.gecerlilik)), ' · ', el('span', { class: `rozet ${g.durum === 'gecti' ? 'kotu' : g.durum === 'yaklasiyor' ? 'uyari' : 'iyi'}` }, durum)),
    el('p', { class: 'kucuk' }, `NACE ${k.nace}${k.naceAd ? ` (${k.naceAd})` : ''} · ${g.sinifAd}${k.kaynak === 'elle' ? ' (uzman elle seçti)' : ''} → en geç ${g.yil} yılda bir yenilenir (RD Yönetmeliği md. 12(1)). RD tarihi ${tarih(Date.parse(`${k.rdTarihi}T12:00:00+03:00`))}.`),
    el('p', { class: 'soluk kucuk' }, 'Ramak kala, iş kazası ya da değişiklik olursa süre dolmadan da kısmen yenilenir (md. 12(2)).'));
}

/** Ayarlar: kurum (NACE, RD tarihi), eşikler, Fine-Kinney etiket tablosu. Düzenleme yalnız İSG uzmanında; müdür okur. */
SAYFALAR.ayarlar = async (main) => {
  const a = await api('ayarlar');
  const yaz = a.duzenleyebilir;
  main.append(sayfaBasi('Ayarlar', yaz ? 'Kurum bilgisi, Kalkan\'ın eşikleri ve Fine-Kinney etiket tablosu. Her değişiklik gerekçesiyle denetim kaydına yazılır.' : 'Yalnız İSG uzmanı değiştirebilir; burada güncel değerleri görürsün.'));
  if (D.demo) main.append(el('p', { class: 'ipucu' }, 'Demoda ayarlar yalnız senin deneme alanında geçerlidir; alan silinince (24 saat) varsayılana döner.'));
  if (a.olcekGecisi) main.append(olcekGecisiKarti(a.olcekGecisi));
  // Kurumda İSG uzmanı yanlış parola kilidini görür ve açar (ek karar 19 Aralık 2026); demoda giriş yoktur.
  const kilit = yaz && !D.demo ? await kilitBolumu() : null;
  main.append(...[kilit, listeBolumu(a, yaz), kurumBolumu(a, yaz), esikBolumu(a, yaz), olcekBolumu(a, yaz)].filter(Boolean));
};

/** Kilitli hesaplar: 15 dakikada 10 yanlış parola. Açma denetim kaydına yazılır; kendi hesabının kilidi açılmaz. */
async function kilitBolumu() {
  const { kilitler } = await api('kilitler');
  const hata = hataKutusu();
  const ben = D.oturum?.kisi;
  const satirlar = kilitler.map((k) => {
    const ac = el('button', { class: 'dugme kucuk', type: 'button', onclick: () => islem(ac, hata, async () => {
      await api('kilitler/ac', { eposta: k.eposta });
      toast(`${k.ad} hesabının kilidi açıldı; denetim kaydına yazıldı.`); yonlendir();
    }) }, 'Kilidi aç');
    return el('tr', {}, el('td', {}, el('b', {}, k.ad), el('br'), el('span', { class: 'kucuk soluk' }, k.eposta)),
      el('td', { 'data-ad': 'Rol' }, k.rolAd), el('td', { 'data-ad': 'Yanlış deneme' }, String(k.deneme)),
      el('td', { 'data-ad': 'Kendiliğinden açılır' }, tarihSaat(k.bitis)),
      el('td', {}, k.eposta === ben ? el('span', { class: 'kucuk soluk' }, 'Kendi hesabın: başka bir uzman açar') : ac));
  });
  return bolum('Kilitli hesaplar', '15 dakikada 10 yanlış parola girilen hesap kilitlenir ve 15 dakika sonra kendiliğinden açılır. Kişinin kendisinin denediğini doğruladıysan kilidi buradan açabilirsin; açma denetim kaydına yazılır.',
    kilitler.length
      ? el('div', { class: 'tablo-sar' }, el('table', { class: 'kartli' }, el('thead', {}, el('tr', {}, ['Hesap', 'Rol', 'Yanlış deneme', 'Kendiliğinden açılır', ''].map((b) => el('th', {}, b)))), el('tbody', {}, satirlar)))
      : el('p', { class: 'soluk' }, 'Şu an kilitli hesap yok.'),
    hata);
}

/** Kurumun bölge ve ekipman listesi: şablon, içe aktarma (CSV / Excel .xlsx). Demoda liste örnek depoya aittir. */
function listeBolumu(a, yaz) {
  const l = a.liste;
  const sablon = (tur, ad) => el('a', { class: 'dugme kucuk ikincil', href: `api/katalog/sablon/${tur}.csv`, download: '' }, `${ad} şablonu (CSV)`);
  const yukleyici = (tur, ad) => {
    const girdi = el('input', { type: 'file', accept: '.csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'aria-label': `${ad} dosyası` });
    const sonuc = el('div', { role: 'status' });
    const hata = hataKutusu();
    const b = el('button', { class: 'dugme kucuk', type: 'button', onclick: () => islem(b, hata, async () => {
      sonuc.replaceChildren();
      const f = girdi.files[0];
      if (!f) throw new Error('Önce dosyayı seç.');
      if (f.size > 2 * 1024 * 1024) throw new Error('Dosya 2 MB\'tan büyük.');
      try {
        const r = await api(`katalog/${tur}`, f);
        toast(`${ad}: ${r.eklenen} eklendi, ${r.guncellenen} güncellendi.`);
        D.katalog = await api('katalog');
        sonuc.replaceChildren(el('p', { class: 'kucuk' }, `${r.eklenen} yeni, ${r.guncellenen} güncellenen, ${r.degismeyen} aynı. Listede ${r.toplam} kayıt.${r.dosyadaOlmayan ? ` Dosyada olmayan ${r.dosyadaOlmayan} kod silinmedi (eski kayıtlar o koda bağlı).` : ''}`));
      } catch (err) {
        if (err.ayrinti?.length) sonuc.replaceChildren(el('ul', { class: 'liste kucuk' }, err.ayrinti.map((x) => el('li', {}, `${x.satir}. satır: ${x.hata}`))));
        throw err;
      }
    }) }, 'Yükle');
    return el('div', {}, el('label', {}, `${ad} dosyası (CSV ya da Excel .xlsx)`, girdi), el('div', { class: 'dugmeler' }, b, sablon(tur, ad)), hata, sonuc);
  };
  return bolum('Bölge ve ekipman listesi', `Listede ${l.bolge} bölge, ${l.varlik} ekipman var.`,
    !l.iceAktarma ? el('p', { class: 'ipucu' }, 'Demoda liste örnek depoya (Yıldız Ev & Yaşam) aittir. Kurum kurulumunda İSG uzmanı kendi bölge ve ekipman listesini buradan yükler; şablonlara bakabilirsin.') : null,
    !l.iceAktarma ? el('div', { class: 'dugmeler' }, sablon('bolgeler', 'Bölge'), sablon('varliklar', 'Ekipman')) : null,
    l.iceAktarma && !yaz ? el('p', { class: 'ipucu' }, 'Listeyi İSG uzmanı yükler.') : null,
    l.iceAktarma && yaz ? [
      el('p', { class: 'ipucu' }, 'Önce bölgeleri, sonra ekipmanı yükle. Şablondaki "ÖRNEK" satırını silip kendi satırlarını yaz; Türkçe Excel\'in CSV\'si de okunur. Bir satır hatalıysa hiçbiri yazılmaz, hatalı satırlar numarasıyla gösterilir. Dosyada olmayan kod silinmez.'),
      yukleyici('bolgeler', 'Bölge'), yukleyici('varliklar', 'Ekipman')] : null);
}

function kurumBolumu(a, yaz) {
  const k = a.kurum;
  const SINIF = Object.fromEntries(a.tehlikeSiniflari.map((t) => [t.kod, t]));
  const nace = el('input', { type: 'text', inputmode: 'decimal', maxlength: 8, placeholder: '52.10.90', value: k?.nace ?? '', list: 'nace-listesi', disabled: !yaz, 'aria-describedby': 'nace-kaynak' });
  const liste = el('datalist', { id: 'nace-listesi' }, a.naceListesi.map((x) => el('option', { value: x.nace }, `${x.ad} · ${SINIF[x.sinif].ad}`)));
  const sinif = el('select', { disabled: !yaz }, el('option', { value: '' }, 'Listeden (NACE koduna göre)'), a.tehlikeSiniflari.map((t) => el('option', { value: t.kod, selected: k?.kaynak === 'elle' && k.sinif === t.kod }, `${t.ad} (RD ${t.yil} yılda bir)`)));
  const gerekce = el('textarea', { maxlength: 400, disabled: !yaz, placeholder: 'Sınıfı elle seçtiysen: neden? Ör. Tebliğ Ek-1 satırı ya da işyerinde ayrıca tehlikeli kimyasal depolanıyor.' }, k?.gerekce ?? '');
  const rd = el('input', { type: 'date', value: k?.rdTarihi ?? '', max: isoGun(), disabled: !yaz });
  const onizleme = el('p', { class: 'oneri', role: 'status' });
  const yenile = () => {
    const x = a.naceListesi.find((n) => n.nace === nace.value.trim());
    const s = SINIF[sinif.value] || (x && SINIF[x.sinif]);
    const parca = [];
    if (nace.value.trim() && !/^\d{2}\.\d{2}\.\d{2}$/.test(nace.value.trim())) parca.push('NACE kodu altı haneli olmalı (ör. 52.10.90).');
    else if (nace.value.trim() && !x) parca.push('Bu kod Kalkan\'ın doğrulanmış listesinde yok: sınıfı elle seç ve gerekçeye Tebliğ Ek-1 satırını yaz.');
    else if (x) parca.push(`Listeye göre ${x.nace} "${x.ad}": ${SINIF[x.sinif].ad}.${sinif.value && sinif.value !== x.sinif ? ' Başka sınıf seçtin: gerekçe zorunlu.' : ''}`);
    if (s && rd.value) {
      const [y, m, g] = rd.value.split('-').map(Number);
      const son = new Date(Date.UTC(y + s.yil, m, 0)).getUTCDate();
      parca.push(`Geçerlilik: ${String(Math.min(g, son)).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y + s.yil} (${s.ad}, ${s.yil} yıl).`);
    }
    onizleme.textContent = parca.join(' ');
    onizleme.classList.toggle('gizli', !parca.length);
  };
  for (const x of [nace, sinif, rd]) { x.addEventListener('input', yenile); x.addEventListener('change', yenile); }
  yenile();
  const hata = hataKutusu();
  const kaydet = el('button', { class: 'dugme', type: 'button', onclick: () => islem(kaydet, hata, async () => {
    await api('kurum', { nace: nace.value.trim(), sinif: sinif.value || undefined, gerekce: gerekce.value, rdTarihi: rd.value });
    toast('Kurum bilgisi kaydedildi.'); yonlendir();
  }) }, 'Kaydet');
  return bolum('Kurum: tehlike sınıfı ve RD geçerliliği', 'Tehlike sınıfı NACE kodundan gelir; RD çok tehlikelide 2, tehlikelide 4, az tehlikelide 6 yılda bir yenilenir (RD Yönetmeliği md. 12(1)). Geçerlilik tarihi panoda geri sayılır ve Excel aktarımına yazılır.',
    k?.gecerlilik ? el('p', {}, el('b', {}, `Şu an: NACE ${k.nace} · ${k.sinifAd}${k.kaynak === 'elle' ? ' (elle)' : ''} · geçerlilik ${tarih(k.gecerlilik.gecerlilik)}`)) : el('p', { class: 'bos' }, 'Henüz girilmedi.'),
    el('div', { class: 'izgara' }, el('label', {}, 'NACE kodu (6 hane)', nace, liste), el('label', {}, 'Tehlike sınıfı', sinif), el('label', {}, 'RD\'nin yapıldığı tarih', rd)),
    el('label', {}, 'Gerekçe (sınıfı elle seçtiysen)', gerekce), onizleme,
    el('p', { class: 'soluk kucuk', id: 'nace-kaynak' }, `Liste: ${a.naceKaynagi}. Kalkan'da yalnız iki ikincil kaynağın aynı sınıfı verdiği ${a.naceListesi.length} satır var; başka kodda sınıfı sen seçersin.`),
    yaz ? el('div', { class: 'dugmeler' }, kaydet) : null, hata);
}

function esikBolumu(a, yaz) {
  const girdiler = new Map();
  const satirlar = a.esikler.map((e) => {
    const g = el('input', { type: 'number', inputmode: 'numeric', min: e.en, max: e.enCok, step: 1, value: e.deger, disabled: !yaz, 'aria-label': e.ad });
    girdiler.set(e.kod, g);
    return el('tr', {}, el('td', {}, el('b', {}, e.ad), el('div', { class: 'soluk kucuk' }, e.aciklama)),
      el('td', { 'data-ad': 'Değer' }, g, ` ${e.birim}`), el('td', { 'data-ad': 'Varsayılan', class: 'sayi-h' }, `${e.varsayilan}${e.deger !== e.varsayilan ? ' (değişti)' : ''}`), el('td', { 'data-ad': 'Aralık', class: 'soluk kucuk' }, `${e.en}–${e.enCok}`));
  });
  const gerekce = el('textarea', { maxlength: 400, disabled: !yaz, placeholder: 'Neden değişiyor? Ör. Kurum prosedürü esaslı riske 60 gün termin veriyor.' });
  const hata = hataKutusu();
  const kaydet = el('button', { class: 'dugme', type: 'button', onclick: () => islem(kaydet, hata, async () => {
    const esikler = {};
    for (const e of a.esikler) {
      const v = girdiler.get(e.kod).value.trim();
      if (!/^-?\d+$/.test(v)) throw new Error(`${e.ad}: tam sayı yaz (${e.en}–${e.enCok}).`);
      if (Number(v) !== e.deger) esikler[e.kod] = Number(v);
    }
    if (!Object.keys(esikler).length) throw new Error('Değişen bir eşik yok.');
    const r = await api('ayarlar', { esikler, gerekce: gerekce.value });
    D.katalog = null;   // ekranlar yeni eşiği okusun
    toast(`${r.degisen.length} eşik değişti; öneriler yeni eşikle hesaplanıyor.`); yonlendir();
  }) }, 'Eşikleri kaydet');
  const sifirla = el('button', { class: 'dugme ikincil', type: 'button', onclick: () => islem(sifirla, hata, async () => {
    await api('ayarlar/sifirla', { gerekce: gerekce.value }); D.katalog = null; toast('Eşikler varsayılana döndü.'); yonlendir();
  }) }, 'Varsayılana dön');
  return bolum('Eşikler (Kalkan\'ın varsayılanları, mevzuat değil)', 'Bu sayılar yöntemden ya da mevzuattan gelmez; iş yerinin prosedürüne göre değiştirilebilir. Risk Değerlendirmesi Yönetmeliği md. 12(2)(ç) gereği riske bağlanan her ramak kalanın gözden geçirme önerisi bir ayar değildir, kapatılamaz.',
    el('div', { class: 'tablo-sar' }, el('table', { class: 'kartli' }, el('thead', {}, el('tr', {}, ['Eşik', 'Değer', 'Varsayılan', 'Aralık'].map((b) => el('th', {}, b)))), el('tbody', {}, satirlar))),
    yaz ? [el('label', {}, 'Gerekçe (zorunlu)', gerekce), el('div', { class: 'dugmeler' }, kaydet, sifirla)] : null, hata);
}

function olcekBolumu(a, yaz) {
  const o = a.olcek;
  const OLCEK = [['olasilik', 'Olasılık (O)'], ['frekans', 'Frekans (F)'], ['siddet', 'Şiddet (Ş)']];
  const goster = el('div', { class: 'izgara-3' }, OLCEK.map(([k, ad]) => el('div', {}, el('h3', {}, ad), el('ul', { class: 'kucuk' }, o.tablo[k].map(([v, e]) => el('li', {}, `${sayi(v)}: ${e}`))))));
  const govde = [el('p', {}, el('b', {}, `Kullanılan: ${o.tablo.ad}`), ` (${o.tablo.kaynak})`), goster];
  if (!yaz) return bolum('Fine-Kinney etiket tablosu', null, govde);
  const kaynakTablo = o.kurum || o.varsayilan;
  const secim = el('select', {}, el('option', { value: 'tr', selected: o.secili === 'tr' }, o.varsayilan.ad), el('option', { value: 'kurum', selected: o.secili === 'kurum' }, 'Kurumun kendi tablosu'));
  const ad = el('input', { type: 'text', maxlength: 80, value: o.kurum?.ad ?? '', placeholder: 'Ör. İşyeri RD prosedürü Tablo 2' });
  const kaynak = el('input', { type: 'text', maxlength: 200, value: o.kurum?.kaynak ?? '', placeholder: 'Ör. YEY-İSG-PR-04 rev. 3, Mart 2026' });
  const alanlar = Object.fromEntries(OLCEK.map(([k]) => [k, kaynakTablo[k].map(([v, e]) => el('input', { type: 'text', maxlength: 80, value: e, 'aria-label': `${k} ${v}`, 'data-deger': v }))]));
  const dosya = el('input', { type: 'file', accept: 'application/json,.json' });
  const hata = hataKutusu();
  dosya.addEventListener('change', async () => {
    hata.classList.add('gizli');
    try {
      const f = dosya.files[0];
      if (!f) return;
      if (f.size > 16 * 1024) throw new Error('Dosya 16 KB\'tan büyük olamaz.');
      const t = JSON.parse(await f.text());
      if (t.ad) ad.value = String(t.ad).slice(0, 80);
      if (t.kaynak) kaynak.value = String(t.kaynak).slice(0, 200);
      for (const [k] of OLCEK) (t[k] || []).forEach((s, i) => { if (alanlar[k][i]) alanlar[k][i].value = String(Array.isArray(s) ? s[1] : s?.etiket ?? '').slice(0, 80); });
      secim.value = 'kurum'; kurumKutu.classList.remove('gizli');
      toast('Dosyadaki etiketler forma yazıldı; kaydetmeden önce kontrol et.');
    } catch (e) { hata.textContent = `Dosya okunamadı: ${e.message}`; hata.classList.remove('gizli'); }
  });
  const kurumKutu = el('div', { class: o.secili === 'kurum' ? '' : 'gizli' },
    el('div', { class: 'izgara' }, el('label', {}, 'Tablonun adı', ad), el('label', {}, 'Kaynağı (prosedür, sürüm)', kaynak)),
    el('p', { class: 'ipucu' }, 'Yalnız etiketler değişir; basamak değerleri ve sınıf sınırları (20 / 70 / 200 / 400) sabittir, kayıtlı puanların sayısı ve sınıfı değişmez.'),
    el('div', { class: 'izgara-3' }, OLCEK.map(([k, baslik]) => el('div', {}, el('h3', {}, baslik), alanlar[k].map((g) => el('label', { class: 'satir-etiket' }, sayi(+g.dataset.deger), g))))),
    el('label', {}, 'JSON dosyasından doldur (isteğe bağlı)', dosya));
  secim.addEventListener('change', () => kurumKutu.classList.toggle('gizli', secim.value !== 'kurum'));
  const gerekce = el('textarea', { maxlength: 400, placeholder: 'Neden? Ör. İşyerinin RD prosedürü bu tabloyu kullanıyor.' });
  const kaydet = el('button', { class: 'dugme', type: 'button', onclick: () => islem(kaydet, hata, async () => {
    const tablo = secim.value === 'kurum' ? { ad: ad.value, kaynak: kaynak.value, ...Object.fromEntries(OLCEK.map(([k]) => [k, alanlar[k].map((g) => [+g.dataset.deger, g.value])])) } : undefined;
    const r = await api('olcek', { secim: secim.value, tablo, gerekce: gerekce.value });
    D.katalog = null;
    toast(r.gecis ? `Tablo değişti. ${r.gecis.riskler.length} riskin basamağının anlamı değişti: liste yukarıda.` : 'Tablo değişti.'); yonlendir();
  }) }, 'Tabloyu kaydet');
  return bolum('Fine-Kinney etiket tablosu', 'Varsayılan Türkiye\'de yaygın tablodur. Kurum kendi RD prosedüründeki tabloyu yükleyebilir. Etiket değişince puanlar sessizce yeniden sınıflanmaz: anlamı değişen basamaktaki riskler sana bir kez listelenir.',
    govde, el('label', {}, 'Tablo', secim), kurumKutu, el('label', {}, 'Gerekçe (zorunlu)', gerekce), el('div', { class: 'dugmeler' }, kaydet), hata);
}

SAYFALAR.denetim = async (main) => {
  const [{ kayitlar }, duz] = await Promise.all([api('denetim?limit=150'), duzeltebilir() ? api('duzeltmeler') : null]);
  const EYLEM = { bildirim_eklendi: 'Bildirim geldi', bildirim_islendi: 'Bildirim işlendi', puan_degisti: 'Puan değişti', gozden_gecirildi: 'Gözden geçirildi', risk_eklendi: 'Risk eklendi',
    dof_acildi: 'DÖF açıldı', dof_durum: 'DÖF durumu', dof_yeniden_acildi: 'DÖF yeniden açıldı', dof_kalicilik: '30. gün fotoğrafı', dof_termin: 'DÖF termini değişti', dof_iptal: 'DÖF iptal edildi', ekipman_kullanim_disi: 'Ekipman kullanım dışı', ekipman_kullanima_alindi: 'Ekipman yeniden kullanımda', kontrol_eklendi: 'Kontrol girildi', kontrol_duzeltildi: 'Kontrol düzeltildi', risk_duzeltildi: 'Risk kaydı düzeltildi', bildirim_geri_alindi: 'Bildirim işlemi geri alındı', sentetik_veri: 'Sentetik veri üretildi', giris: 'Giriş', hesap_kilitlendi: 'Hesap kilitlendi (çok yanlış parola)', hesap_kilidi_acildi: 'Hesap kilidi açıldı', kullanici_eklendi: 'Kullanıcı eklendi', kullanici_silindi: 'Kullanıcı silindi', kullanici_rolu: 'Kullanıcı rolü değişti', foto_silindi: 'Fotoğraf silindi', anonimlik_duzeltmesi: 'Anonim kayıttan ad silindi',
    ayar_degisti: 'Eşik değişti', kurum_degisti: 'Kurum bilgisi değişti', olcek_tablosu_degisti: 'Fine-Kinney tablosu değişti', olcek_gecisi: 'Etiketi değişen riskler listelendi', olcek_gecisi_goruldu: 'Etiket listesi görüldü' };
  main.append(sayfaBasi('Denetim kaydı', 'Kim, ne zaman, neyi değiştirdi. Yalnız eklenir; düzenlenemez, silinemez. Son 150 kayıt.'),
    ...(duz ? [sonIslenenler(duz)] : []),
    el('div', { class: 'kart tablo-sar' }, el('table', { class: 'kartli' }, el('thead', {}, el('tr', {}, ['Zaman', 'Kim', 'Eylem', 'Kayıt', 'Ayrıntı'].map((b) => el('th', {}, b)))),
      el('tbody', {}, kayitlar.map((k) => el('tr', {}, el('td', {}, `${k.saatYaklasik ? 'yaklaşık ' : ''}${tarihSaat(k.tarih)}`), el('td', {}, k.kim), el('td', {}, EYLEM[k.eylem] || k.eylem),
        el('td', {}, k.nesne ? (/^R-/.test(k.nesne) ? el('a', { href: `#/risk/${k.nesne}` }, k.nesne) : /^D-/.test(k.nesne) ? el('a', { href: `#/dof/${k.nesne}` }, k.nesne) : k.nesne) : ''),
        el('td', { class: 'kucuk soluk' }, ayrintiMetni(k))))))));
};

/** Denetim satırının ayrıntısı, kodlar yerine ekrandaki adlarla. */
function ayrintiMetni(k) {
  const a = k.ayrinti || {};
  const esikAd = (kod) => ({ ramakKalaEsik: 'eğilim: ramak kala sayısı', ramakKalaGun: 'eğilim: pencere (gün)', dofGeriGun: 'DÖF yeniden açılma (gün)', yenidenKontrolGun: 'kalıcılık fotoğrafı günü',
    dayanakGun: 'dayanağın en çok yaşı (gün)', kontrolUyariGun: 'kontrol yaklaşıyor (gün)', toleransYokTerminGun: 'tolerans gösterilemez termin (gün)', esasliTerminGun: 'esaslı termin (gün)' })[kod] || kod;
  const ekipYaz = (e) => e.map((u) => `${u.ad} (${D.katalog.ekipRolleri?.find((r) => r.kod === u.rol)?.ad || u.rol})`).join(', ');
  const kurumYaz = (x) => (x ? `${x.nace} · ${({ az: 'Az tehlikeli', tehlikeli: 'Tehlikeli', cok: 'Çok tehlikeli' })[x.sinif] || x.sinif}${x.kaynak === 'elle' ? ' (elle)' : ''} · RD ${x.rdTarihi}` : 'yok');
  if (k.eylem === 'hesap_kilitlendi') return `15 dakikada ${a.deneme} yanlış parola; hesap ${a.dakika} dakika kilitli`;
  if (k.eylem === 'hesap_kilidi_acildi') return `${a.deneme} yanlış denemeden sonra kilit İSG uzmanınca açıldı`;
  if (k.eylem === 'ayar_degisti') return [a.varsayilana ? 'varsayılana döndü' : null, ...(a.degisen || []).map((d) => `${esikAd(d.kod)}: ${d.eski} → ${d.yeni}`), a.gerekce ? `gerekçe: ${a.gerekce}` : null].filter(Boolean).join(' · ');
  if (k.eylem === 'kurum_degisti') return `${kurumYaz(a.eski)} → ${kurumYaz(a.yeni)}${a.yeni?.gerekce ? ` · gerekçe: ${a.yeni.gerekce}` : ''}`;
  if (/^olcek_/.test(k.eylem)) return [a.eski && a.yeni ? `${a.eski} → ${a.yeni}` : null, a.kaynak ? `kaynak: ${a.kaynak}` : null, a.degisen?.length ? `basamak: ${a.degisen.join(', ').replace(/olasilik/g, 'O').replace(/frekans/g, 'F').replace(/siddet/g, 'Ş')}` : null,
    a.riskler ? `riskler: ${a.riskler.join(', ') || 'yok'}` : null, a.gerekce ? `gerekçe: ${a.gerekce}` : null].filter(Boolean).join(' · ');
  if (Array.isArray(a.ekip)) k = { ...k, ayrinti: { ...a, ekip: ekipYaz(a.ekip) } };
  const AD = { eskiTermin: 'eski termin', yeniTermin: 'yeni termin', raporNo: 'rapor no', terminGerekce: 'uzun termin gerekçesi', tur: 'tür', etiket: 'etiket', foto: 'fotoğraf', gecikmeli: 'bağlantısız yazıldı', islem: 'işlem', risk: 'risk', yenidenAcilanDof: 'yeniden açılan DÖF', not: 'not', R: 'puan', eski: 'eski', yeni: 'yeni',
    dof: 'dayanak DÖF', onlem: 'önlem kaydı', gerekce: 'gerekçe', ekip: 'değerlendirme ekibi', uyarilar: 'okunan uyarı', sorumlu: 'sorumlu', onlemTuru: 'önlem türü', varlik: 'ekipman', sonuc: 'sonuç', adet: 'adet', neden: 'neden', yontem: 'yöntem', rol: 'rol', kaynak: 'kaynak', bildirim: 'bildirim', kontrol: 'kontrol', once: 'önceki kapanış', kontrolTarihi: 'kontrol tarihi', yapan: 'yapan', yeniKayit: 'yeni kayıt', asil: 'asıl bildirim', degisen: 'değişen', dofKapandi: 'yeniden kapanan DÖF' };
  const bul = (liste, kod) => liste.find((x) => x.kod === kod)?.ad;
  const DEGER = { tur: { ramak_kala: 'ramak kala', bulgu: 'saha bulgusu' }, etiket: { isg: 'İSG', '5s': '5S', '5s,isg': '5S ve İSG' }, islem: { bagla: 'riske bağlandı', yeni_risk: 'yeni risk açıldı', kapat: 'kapatıldı', ayni_olay: 'aynı olayla birleştirildi' },
    sonuc: { uygun: 'uygun', kismen: 'kısmen uygun', uygunsuz: 'uygunsuz' } };
  const deger = (a, v) => {
    if (v === true) return 'evet';
    if (typeof v === 'number') return sayi(v);
    const SOZLUK = { eski: D.katalog.dofDurumlari, yeni: D.katalog.dofDurumlari, rol: D.katalog.roller, ...DEGER };
    const LISTE = { sorumlu: D.katalog.amirler, onlemTuru: D.katalog.onlemTurleri, varlik: D.katalog.varliklar };
    return SOZLUK[a]?.[v] ?? (LISTE[a] && bul(LISTE[a], v)) ?? String(v);
  };
  return Object.entries(k.ayrinti || {}).filter(([a, v]) => v != null && v !== 0 && !['once', 'islemTarihi', 'isleyen'].includes(a)).map(([a, v]) => `${k.eylem === 'sentetik_veri' && a === 'dof' ? 'DÖF' : AD[a] || a}: ${deger(a, v)}`).join(' · ');
}

// --- Yönlendirme ------------------------------------------------------------------------
async function rolSec(rol) {
  await api('rol', { rol });
  await oturumYenile();
}

/** Üst çubuk ve rol kartı gibi formu olmayan düğmelerde hata: sayfanın başına yazılır, sessizce yutulmaz. */
async function soyleyerek(is) {
  document.getElementById('ust-hata')?.remove();
  try { await is(); return true; } catch (err) {
    const p = el('p', { class: 'form-hata', role: 'alert', id: 'ust-hata' }, err.message);
    document.querySelector('main').prepend(p);
    p.scrollIntoView({ block: 'nearest' });
    return false;
  }
}

/**
 * Bağlantı yokken bildirim ekranı (KAL-06): form için gereken liste (bölge, plan, "ne oldu" seçenekleri) telefonda durur, sayfa
 * dosyalarını web/sw.js saklar. Kişi adı, ekipman, risk ya da oturum saklanmaz: çevrimdışı açılan form her zaman anonim ramak kaladır.
 */
const CEVRIMDISI = 'kalkan_bildir_formu', CEVRIMDISI_TAZE = 6 * 3_600_000;
const cevrimdisiKayit = () => { try { return JSON.parse(localStorage.getItem(CEVRIMDISI)); } catch { return null; } };
/** Dosyalar ve liste birlikte yenilenir (en çok 6 saatte bir ya da liste değişince): eski sayfa yeni biçimli listeyle açılmasın. */
async function cevrimdisiHazirla() {
  if (!navigator.serviceWorker || !D.katalog?.bolgeler.length || !(D.alan || !D.demo)) return;   // https değilse servis çalışanı yok
  const { bolgeler, isaretler, kategoriler, sahneler, siniflar } = D.katalog;
  const katalog = { bolgeler, isaretler, kategoriler, sahneler: D.demo ? sahneler : [], siniflar };
  const eski = cevrimdisiKayit();
  if (eski && Date.now() - eski.zaman < CEVRIMDISI_TAZE && JSON.stringify(eski.katalog) === JSON.stringify(katalog)) return;
  try {
    await navigator.serviceWorker.register('sw.js');
    const k = await navigator.serviceWorker.ready, kanal = new MessageChannel();
    kanal.port1.onmessage = () => { try { localStorage.setItem(CEVRIMDISI, JSON.stringify({ zaman: Date.now(), demo: D.demo, katalog })); } catch { /* yer yok: çevrimdışı açılmaz */ } };
    k.active.postMessage({ tur: 'sakla', sahneler: katalog.sahneler.map((s) => `sahne/${s.kod}.svg`) }, [kanal.port2]);
  } catch { /* gizli pencere ya da kapalı: çevrimdışı açılmaz, gerisi aynı çalışır */ }
}
function cevrimdisiAc() {
  const k = cevrimdisiKayit();
  if (!k?.katalog?.bolgeler?.length) return false;
  Object.assign(D, { demo: k.demo, alan: k.demo, oturum: null, oidc: null, katalog: k.katalog, cevrimdisi: true });
  return true;
}

async function oturumYenile() {
  const o = await api('oturum', undefined, { sessiz: true });
  // Bağlantı geldi: formdaki eksik listenin yerine tamamı. Açık form listeyi kullanır; yenisi gelmeden eskisi bırakılmaz.
  if (D.cevrimdisi) { D.katalog = await api('katalog', undefined, { sessiz: true }); D.cevrimdisi = false; }
  D.demo = o.demo; D.alan = o.alan; D.oturum = o.oturum; D.oidc = o.oidc;
  if ((D.alan || !D.demo) && !D.katalog) { try { D.katalog = await api('katalog', undefined, { sessiz: true }); } catch { /* alan yoksa sonra */ } }
  ustBar();
  kuyruguGonder();   // giriş yapılınca ya da rol değişince bekleyenler gider
}

/** Başka sekmede çıkış yapılıp başka hesapla girildiyse söylenir; yarım form silinmesin diye sayfa kendiliğinden yenilenmez. */
async function hesapDenetle() {
  const acilan = D.oturum;
  if (D.demo || !acilan || document.hidden) return;   // demoda hesap yok, rol seçilir
  const o = await api('oturum', undefined, { sessiz: true }).catch(() => null);
  if (!o || D.oturum !== acilan || o.oturum?.kisi === acilan.kisi) return;
  document.getElementById('hesap-degisti')?.remove();
  $('icerik').prepend(el('p', { class: 'form-hata', role: 'alert', id: 'hesap-degisti' },
    o.oturum ? `Bu sekme ${acilan.ad} hesabıyla açıldı; tarayıcıda şu an ${o.oturum.ad} oturumu var. Buradan kayıt yapılmaz. ` : `${acilan.ad} oturumu başka sekmede kapatıldı. `,
    el('button', { type: 'button', class: 'dugme kucuk ikincil', onclick: () => location.reload() }, 'Sekmeyi yenile')));
}

function ustBar() {
  const menu = $('menu'), kutu = $('rol-kutu');
  menu.replaceChildren(); kutu.replaceChildren();
  $('demo-serit').classList.toggle('gizli', !(D.demo && D.alan));
  if (!D.oturum) {
    if (!D.demo) menu.append(el('a', { href: '#/takip' }, 'Bildirimim ne oldu?'));
    return;
  }
  for (const [href, ad] of MENU[D.oturum.rol]) menu.append(el('a', { href }, ad));
  if (D.demo) {
    const sec = el('select', { 'aria-label': 'Rol', onchange: async () => { if (!await soyleyerek(async () => { await rolSec(sec.value); location.hash = ROL_ANASAYFA[sec.value]; })) sec.value = D.oturum?.rol ?? sec.value; } },
      Object.entries(D.katalog?.roller || {}).map(([k, a]) => el('option', { value: k, selected: k === D.oturum.rol }, a)));
    kutu.append(el('span', {}, 'Rol:'), sec);
  } else {
    kutu.append(el('span', {}, D.oturum.ad), el('button', { type: 'button', onclick: () => soyleyerek(async () => { await api('cikis', {}); await oturumYenile(); location.hash = '#/'; }) }, 'Çıkış'));
  }
  isaretle();
}
function isaretle() {
  const h = location.hash.split('?')[0];
  for (const a of $('menu').querySelectorAll('a')) {
    const hedef = a.getAttribute('href');
    if (h === hedef || (hedef !== '#/' && h.startsWith(hedef + '/')) || (h.startsWith('#/risk/') && hedef === '#/riskler')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}

let sira = 0, sonYol = null;
const ANA_BASLIK = document.title;
async function yonlendir() {
  const benim = ++sira;
  const [yol, sorgu] = location.hash.replace(/^#\/?/, '').split('?');
  const [ad, ...param] = yol.split('/');
  const q = new URLSearchParams(sorgu || '');
  const main = $('icerik');
  if (ad === 'bildir' && q.get('kod')) sonKod = q.get('kod');
  if (q.get('ortak') === '1') ortakCihazYap();
  if (D.demo && !D.alan && ad) { location.hash = '#/'; return; }
  // Kurumda giriş yapmadan yalnız bildir (QR kodlu) ve takip açılır.
  if (!D.demo && !D.oturum && !['', 'giris', 'bildir', 'takip'].includes(ad)) { location.hash = '#/'; return; }
  const sayfa = Object.hasOwn(SAYFALAR, ad) ? SAYFALAR[ad] : async () => { throw new ApiHatasi('Bu adreste bir ekran yok.', 404); };
  const yeni = el('div');
  const ROLE_OZEL = { masa: 'uzman', bugun: 'amir' };   // işlem masaları: başka rolde düğmeler yalnız 403 verirdi
  try {
    if (ROLE_OZEL[ad] && D.oturum && D.oturum.rol !== ROLE_OZEL[ad]) throw new ApiHatasi('Bu ekran başka bir rolün çalışma masası.', 403);
    if (!D.katalog && (D.alan || !D.demo)) D.katalog = await api('katalog');
    await sayfa(yeni, param, q);
  } catch (e) {
    if (benim !== sira) return;
    // Başka sekmede hesap değişti ya da oturum kapandı: ekran zaten yeniden çiziliyor, üst çubuk ve menü de şimdiki kişiye döner.
    if (D.oturum && (e.kod === 'hesap_degisti' || e.kod === 'giris')) {
      const eski = D.oturum.kisi;
      await oturumYenile().catch(() => {});
      if (benim !== sira) return;
      if (D.oturum?.kisi !== eski) { if (D.oturum) toast(`Oturum değişti: şu an ${D.oturum.ad}.`); return yonlendir(); }
    }
    yeni.replaceChildren(el('div', { class: 'kart' }, el('h1', {}, e.durum === 403 ? 'Bu sayfa bu rol için değil' : e.durum === 404 ? 'Bulunamadı' : 'Bir sorun oldu'), el('p', {}, e.message),
      el('a', { class: 'dugme', href: D.oturum ? ROL_ANASAYFA[D.oturum.rol] : '#/' }, 'Başlangıca dön')));
  }
  if (benim !== sira) return;
  main.replaceChildren(...yeni.childNodes);
  const bas = main.querySelector('h1');
  document.title = bas && ad ? `${bas.textContent} · Kalkan` : ANA_BASLIK;
  // Ekran değişince odak yeni başlığa geçer (ekran okuyucu duyurur); ilk açılışta ve aynı ekran yenilenince geçmez.
  if (bas && sonYol !== null && sonYol !== yol) { bas.tabIndex = -1; bas.focus({ preventScroll: true }); }
  sonYol = yol;
  isaretle();
  if (location.hostname === 'kalkan.ysfdurak.com') window.olcumKuyruk.push(['ekran', ad || 'baslangic']);
  window.scrollTo(0, 0);
}

// "İçeriğe geç" adresi değiştirmez: değiştirseydi yönlendirme ekranı yeniden çizer, yarım form giderdi (31 Aralık 2026).
document.querySelector('.atla')?.addEventListener('click', (e) => { e.preventDefault(); $('icerik').focus(); });
window.addEventListener('hashchange', yonlendir);
document.addEventListener('visibilitychange', hesapDenetle);
window.addEventListener('online', () => {
  // Çevrimdışı açılmış ekranda form yarım olabilir: yeniden çizilmez, yalnız üst çubuk ve kuyruk yenilenir
  if (D.cevrimdisi) oturumYenile().catch(() => {}); else kuyruguGonder();
});
setInterval(() => { kuyruk.liste().then((l) => l.length && kuyruguGonder()); }, 60_000);
(async () => {
  try { await oturumYenile(); } catch (e) {
    if (e.ag && /^#\/bildir(\?|$)/.test(location.hash) && cevrimdisiAc()) { ustBar(); await yonlendir(); bekleyenSerit(); return; }
    $('icerik').replaceChildren(el('p', { class: 'form-hata' }, e.ag ? e.message : `Sunucuya ulaşılamadı: ${e.message}`)); return; }
  if (!location.hash && D.oturum && (D.alan || !D.demo)) location.hash = '#/';
  yonlendir();
  bekleyenSerit();
  kuyruguGonder();
})();

// Gizlilik bağlantısı (Aralık 2026): yalnız canlı demoda (*.ysfdurak.com) görünür; ölçüm de yalnız orada yapılır.
// Kurum kurulumunda görünmez: kurumun çalışanı ölçülmez, aydınlatmayı kurum kendisi yapar.
(() => { const g = document.getElementById('gizlilik-baglanti'); if (g && /(^|\.)ysfdurak\.com$/.test(location.hostname)) g.hidden = false; })();

OrtakArayuz.sayiAlaniKoru();   // sayfayı kaydırmak odaktaki sayı alanını değiştirmesin
