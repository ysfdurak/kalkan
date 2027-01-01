// Ön test kararları (Yusuf, 18 Aralık 2026) — Kalkan:
//   K1 amir yalnız kendine atanan DÖF'ü görür/yürütür; uzman sorumluyu değiştirir (geçmişe eski/yeni)
//   K2 açık DÖF'ü olan kişi silinmez/amirlikten alınmaz: önce devredilir
//   K3 "aynı olay": ikinci bildirim öncekine birleşir, sayımlara bir kez girer, bildirene ad/kod sızmaz
//   K4 kurum kendi bölge ve ekipman listesini içe aktarır (CSV UTF-8/Windows-1254, .xlsx, şablon, satır numaralı hata)
//   K5 5S bulgusu "sonra" fotoğrafı olmadan kapanmaz
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { openStore } from '../server/store.js';
import { servisOlustur } from '../server/servis.js';
import { AMIR, UZMAN, alan, gun, jpeg, kod, kurum, ramakKala } from './yardimci.mjs';

const GUN_MS = 86_400_000;
const AMIR2 = { rol: 'amir', kisi: 'K-HEKINCI' };
const MUDUR = { rol: 'mudur', kisi: 'K-NBOZKURT' };

test('K1 amir yalnız kendine atanan DÖF\'ü görür ve yürütür (liste, ayrıntı, CSV, pano, risk kartı); uzman ve müdür hepsini', () => {
  const { servis, saat } = alan();
  const hepsi = servis.doflar(UZMAN).doflar;
  const benim = hepsi.filter((d) => d.sorumlu === AMIR.kisi), baskasi = hepsi.filter((d) => d.sorumlu !== AMIR.kisi);
  assert.ok(benim.length && baskasi.length, 'örnek veride iki amire de DÖF var');
  assert.deepEqual(servis.doflar(AMIR).doflar.map((d) => d.id).sort(), benim.map((d) => d.id).sort());
  assert.equal(servis.doflar(MUDUR).doflar.length, hepsi.length);
  assert.equal(servis.disaDoflar(AMIR).satirlar.length, benim.length, 'CSV de süzülür');
  assert.ok(servis.pano(AMIR).doflar.every((d) => d.sorumlu === AMIR.kisi), 'pano (Bugün ekranı) yalnız kendininkini taşır');
  const yabanci = baskasi.find((d) => d.durum !== 'kapandi') ?? baskasi[0];
  assert.equal(kod(() => servis.dofDetay(AMIR, yabanci.id)), 'yetki');
  assert.ok(servis.riskDetay(AMIR, yabanci.risk).doflar.every((d) => d.sorumlu === AMIR.kisi), 'risk kartından da görünmez');
  assert.equal(kod(() => servis.dofDurum(AMIR, yabanci.id, { durum: 'dogrulama', fotolar: ['kablo-yeni'] })), 'yetki');
  assert.equal(servis.dofDetay(UZMAN, yabanci.id).id, yabanci.id);
  // Kendi DÖF'ünü yürütür
  const termin = gun(saat.an + 20 * GUN_MS);
  const d = servis.dofAc(UZMAN, { risk: 'R-06', aciklama: 'Kaldırma aparatı takılacak', onlemTuru: 'muhendislik', sorumlu: AMIR.kisi, termin }).id;
  assert.equal(servis.dofDurum(AMIR, d, { durum: 'yapiliyor' }).durum, 'yapiliyor');
});

test('K1b uzman DÖF sorumlusunu değiştirir: olay geçmişi ve denetimde eski/yeni; amir ve müdür değiştiremez', () => {
  const { servis, store, saat } = alan();
  const termin = gun(saat.an + 20 * GUN_MS);
  const d = servis.dofAc(UZMAN, { risk: 'R-06', aciklama: 'Kaldırma aparatı takılacak', onlemTuru: 'muhendislik', sorumlu: AMIR.kisi, termin }).id;
  assert.equal(kod(() => servis.dofSorumlu(AMIR, d, { sorumlu: AMIR2.kisi })), 'yetki', 'amir başkasına veremez');
  assert.equal(kod(() => servis.dofSorumlu(AMIR2, d, { sorumlu: AMIR2.kisi })), 'yetki', 'amir başkasınınkini alamaz');
  assert.equal(kod(() => servis.dofSorumlu(MUDUR, d, { sorumlu: AMIR2.kisi })), 'yetki');
  assert.equal(kod(() => servis.dofSorumlu(UZMAN, d, { sorumlu: 'K-O01' })), 'kural', 'çalışana atanmaz');
  assert.equal(kod(() => servis.dofSorumlu(UZMAN, d, { sorumlu: AMIR.kisi })), 'kural', 'aynı kişi');
  servis.dofDurum(AMIR, d, { durum: 'dogrulama', fotolar: ['kablo-yeni'] });
  const r = servis.dofSorumlu(UZMAN, d, { sorumlu: AMIR2.kisi, gerekce: 'Sevgi yıllık izinde' });
  assert.equal(r.sorumlu, AMIR2.kisi);
  const olay = servis.dofDetay(UZMAN, d).olaylar.at(-1);
  assert.equal(olay.tur, 'sorumlu');
  assert.match(olay.not, /Sevgi Kara → Halil Ekinci.*yıllık izinde/);
  const den = store.get("SELECT ayrinti FROM denetim WHERE eylem = 'dof_sorumlu' AND nesne = ?", d);
  assert.deepEqual(JSON.parse(den.ayrinti), { eski: AMIR.kisi, yeni: AMIR2.kisi, gerekce: 'Sevgi yıllık izinde' });
  assert.equal(kod(() => servis.dofDetay(AMIR, d)), 'yetki', 'eski sorumlu artık görmez');
  assert.equal(servis.dofDetay(AMIR2, d).sorumlu, AMIR2.kisi);
  // Devirden sonra uzman doğrulamadaki işi onaylar.
  assert.equal(servis.dofDurum(UZMAN, d, { durum: 'kapandi' }).durum, 'kapandi');
  assert.equal(kod(() => servis.dofSorumlu(UZMAN, d, { sorumlu: AMIR.kisi })), 'kural', 'kapanmış DÖF devredilmez');
});

test('K1c kurum: personel kodlu amir de kendi DÖF\'ünü görür; başka amirinkini API\'den alamaz; MCP okuyucusu (yönetici) hepsini görür', async (t) => {
  const s = await kurum(t, { MCP_ENABLED: 'true', MCP_ANAHTARLARI: 'elif@firma.test=mcp-anahtar-1234567890abcdef0123456789', KANCA_URL: 'https://kanca.firma.test/k', KANCA_SIRRI: 'k'.repeat(40) });
  s.db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, 1)', 'tolga@firma.test', 'Tolga Öztürk', 'amir', 'P-0091', s.app.parolaOzeti('cok-gizli-parola-1'));
  const tolga = s.tarayici();
  assert.equal((await tolga('/api/giris', { eposta: 'tolga@firma.test', parola: 'cok-gizli-parola-1' })).durum, 200);
  const r = await s.uzman('/api/riskler', { bolge: 'TP', tehlike: 'Koridorda yağ', risk: 'Kayma ve düşme', onlem: 'Yok', o: 3, f: 6, s: 7 });
  const termin = new Date(Date.now() + 10 * GUN_MS + 3 * 3_600_000).toISOString().slice(0, 10);
  const ac = async (sorumlu) => (await s.uzman('/api/dof', { risk: r.veri.id, aciklama: 'Kaymaz zemin kaplaması', onlemTuru: 'muhendislik', sorumlu, termin })).veri.id;
  const dT = await ac('tolga@firma.test'), dA = await ac('ayse@firma.test');
  assert.deepEqual((await tolga('/api/dof')).veri.doflar.map((d) => d.id), [dT]);
  assert.equal((await tolga(`/api/dof/${dA}`)).durum, 403);
  assert.equal((await tolga(`/api/dof/${dA}/durum`, { durum: 'yapiliyor' })).durum, 403);
  assert.equal((await tolga(`/api/dof/${dT}/durum`, { durum: 'yapiliyor' })).durum, 200);
  assert.equal((await s.amir(`/api/dof/${dT}/sorumlu`, { sorumlu: 'ayse@firma.test' })).durum, 403, 'amir başkasının işini kendine alamaz');
  const devir = await s.uzman(`/api/dof/${dA}/sorumlu`, { sorumlu: 'tolga@firma.test' });
  assert.equal(devir.durum, 200, JSON.stringify(devir.veri));
  assert.deepEqual((await tolga('/api/dof')).veri.doflar.map((d) => d.id).sort(), [dA, dT].sort());
  assert.ok(s.giden.some((g) => g.includes('dof_sorumlu_degisti')), 'kanca');
  const mcp = await fetch(`${s.adres}/mcp`, { method: 'POST', headers: { authorization: 'Bearer mcp-anahtar-1234567890abcdef0123456789', 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'dof_listesi', arguments: {} } }) });
  const metin = JSON.stringify(await mcp.json());
  assert.ok(metin.includes(dA) && metin.includes(dT), 'MCP anahtarı yönetici okuyucusudur');
});

test('K2 açık DÖF\'ü olan amir silinmez, amirlikten alınmaz; --devret ile DÖF\'ler devredilir, geçmişe yazılır', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kalkan-k2-'));
  const veri = join(dir, 'veri-henuz-yok');   // ilk çalıştırmada klasör yok: araç açar
  const arac = (...a) => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'tools/kullanici.js', ...a], { env: { ...process.env, DATA_DIR: veri, KALKAN_PAROLA: 'cok-gizli-parola-1' }, encoding: 'utf8' });
  try {
    for (const [e, ad, rol] of [['ayse@firma.test', 'Ayşe Koç', 'amir'], ['tolga@firma.test', 'Tolga Öztürk', 'amir'], ['elif@firma.test', 'Elif Şahin', 'uzman']]) {
      const r = arac('ekle', e, ad, rol);
      assert.equal(r.status, 0, r.stderr);
    }
    let store = openStore(join(veri, 'kalkan.db'));
    store.meta('kurum_bolgeler', JSON.stringify([{ kod: 'TP', ad: 'Toplama' }]));
    const servis = servisOlustur({ store, demo: false });
    const uzman = { rol: 'uzman', kisi: 'elif@firma.test', eposta: 'elif@firma.test' };
    const risk = servis.riskEkle(uzman, { bolge: 'TP', tehlike: 'Koridorda yağ', risk: 'Kayma ve düşme', onlem: 'Yok', o: 3, f: 6, s: 7 }).id;
    const termin = gun(Date.now() + 10 * GUN_MS);
    const d1 = servis.dofAc(uzman, { risk, aciklama: 'Kaymaz zemin kaplaması', onlemTuru: 'muhendislik', sorumlu: 'ayse@firma.test', termin }).id;
    store.close();

    let r = arac('sil', 'ayse@firma.test');
    assert.equal(r.status, 1);
    assert.match(r.stderr, new RegExp(`silinemedi: 1 açık DÖF[\\s\\S]*${d1}[\\s\\S]*--devret`));
    r = arac('ekle', 'ayse@firma.test', 'Ayşe Koç', 'uzman');
    assert.equal(r.status, 1, 'rol değişikliği de DÖF\'ü sahipsiz bırakmaz');
    r = arac('sil', 'ayse@firma.test', '--devret', 'elif@firma.test');
    assert.equal(r.status, 1, 'uzmana devredilmez');
    store = openStore(join(veri, 'kalkan.db'));
    assert.ok(store.get("SELECT 1 FROM kullanici WHERE eposta = 'ayse@firma.test'"), 'reddedilen silme kişiyi silmez');
    store.close();
    r = arac('sil', 'ayse@firma.test', '--devret', 'tolga@firma.test');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, new RegExp(`1 açık DÖF Tolga Öztürk[\\s\\S]*${d1}[\\s\\S]*Silindi`));
    store = openStore(join(veri, 'kalkan.db'));
    assert.equal(store.get('SELECT sorumlu FROM dof WHERE id = ?', d1).sorumlu, 'tolga@firma.test');
    assert.equal(store.get("SELECT 1 FROM kullanici WHERE eposta = 'ayse@firma.test'"), undefined);
    assert.match(store.get("SELECT not_metni FROM dof_olay WHERE dof = ? AND tur = 'sorumlu'", d1).not_metni, /Ayşe Koç → Tolga Öztürk\. Gerekçe: ayse@firma\.test silindiği için/);
    assert.deepEqual(JSON.parse(store.get("SELECT ayrinti FROM denetim WHERE eylem = 'dof_sorumlu'").ayrinti).eski, 'ayse@firma.test');
    store.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('K3 aynı olay: ikinci ve üçüncü bildirim öncekine birleşir; ramak kala sayımına ve 3/90 uyarısına bir kez girer', () => {
  const { servis, saat } = alan('2026-12-17T10:00:00+03:00');
  const r = servis.riskEkle(UZMAN, { bolge: 'TP', tehlike: 'Rampa 3 önünde yağ birikintisi', risk: 'Kayma ve düşme', onlem: 'Yok', o: 3, f: 6, s: 3 }).id;
  saat.an += 60_000;   // bildirimler risk kaydından sonra
  const ekle = () => servis.bildirimEkle(null, { ...ramakKala, aciklama: 'Rampa 3 önünde yağ birikintisi var, kaydım.' });
  const [a, b, c] = [ekle(), ekle(), ekle()];
  assert.equal(kod(() => servis.bildirimIsle(UZMAN, b.id, { islem: 'ayni_olay', asil: a.id })), 'kural', 'önce asıl işlenir (409)');
  servis.bildirimIsle(UZMAN, a.id, { islem: 'bagla', risk: r, not: 'İncelendi, riske eklendi' });
  assert.equal(kod(() => servis.bildirimIsle(AMIR, b.id, { islem: 'ayni_olay', asil: a.id })), 'yetki');
  assert.equal(kod(() => servis.bildirimIsle(UZMAN, b.id, { islem: 'ayni_olay', asil: b.id })), 'kural');
  const sonuc = servis.bildirimIsle(UZMAN, b.id, { islem: 'ayni_olay', asil: a.id });
  assert.deepEqual([sonuc.durum, sonuc.risk, sonuc.ayniOlay], ['baglandi', r, a.id]);
  assert.equal(kod(() => servis.bildirimIsle(UZMAN, c.id, { islem: 'ayni_olay', asil: b.id })), 'kural', 'zincir değil, ilk bildirim seçilir');
  servis.bildirimIsle(UZMAN, c.id, { islem: 'ayni_olay', asil: a.id });
  const detay = servis.riskDetay(UZMAN, r);
  assert.equal(detay.bildirim90, 1, 'tek olay');
  assert.equal(detay.bildirimler.length, 3, 'üç bildirim kartta görünür');
  assert.deepEqual(detay.oneriler.map((o) => o.tur), ['mevzuat'], 'mevzuat önerisi bir olay için gelir; 3/90 eğilim uyarısı yok');
  assert.match(detay.oneriler[0].mesaj, /Bu riske bir ramak kala bağlandı/);
  // Karşılaştırma: aynı üç bildirim ayrı ayrı bağlansaydı eğilim uyarısı çıkardı ve pano üç sayardı.
  const ikinci = alan('2026-12-17T10:00:00+03:00');
  const k = ikinci.servis;
  const r2 = k.riskEkle(UZMAN, { bolge: 'TP', tehlike: 'Rampa 3 önünde yağ birikintisi', risk: 'Kayma ve düşme', onlem: 'Yok', o: 3, f: 6, s: 3 }).id;
  ikinci.saat.an += 60_000;
  for (let i = 0; i < 3; i++) k.bildirimIsle(UZMAN, k.bildirimEkle(null, ramakKala).id, { islem: 'bagla', risk: r2, not: 'İncelendi, riske eklendi' });
  assert.equal(k.riskDetay(UZMAN, r2).bildirim90, 3);
  assert.deepEqual(k.riskDetay(UZMAN, r2).oneriler.map((o) => o.tur), ['mevzuat', 'olasilik']);
  assert.equal(k.pano(UZMAN).sayilar.ramak30 - servis.pano(UZMAN).sayilar.ramak30, 2, 'pano: birleşen iki bildirim sayılmaz');
  // Bildirene: yalnız "birleştirildi"; öbür bildirimin kodu ya da metni yok.
  const tk = servis.takip(c.takip);
  assert.match(tk.ayniOlay, /birleştirildi/);
  assert.ok(!JSON.stringify(tk).includes(a.id) && !JSON.stringify(tk).includes(a.takip), JSON.stringify(tk));
  assert.equal(servis.takip(a.takip).ayniOlay, null);
});

test('K3b kurum: adını yazdıran bildirimin birleşen anonim bildirime adı sızmaz (takip, liste, MCP)', async (t) => {
  const s = await kurum(t);
  const adli = await s.amir('/api/bildirim', { ...ramakKala, adimiYaz: true });
  const anonim = await s.tarayici()('/api/bildirim', { ...ramakKala, kod: 'depoqr2026' });
  assert.equal(anonim.durum, 201);
  assert.equal((await s.uzman(`/api/bildirimler/${adli.veri.id}/isle`, { islem: 'kapat', not: 'Temizlendi, kontrol edildi' })).durum, 200);
  const b = await s.uzman(`/api/bildirimler/${anonim.veri.id}/isle`, { islem: 'ayni_olay', asil: adli.veri.id });
  assert.equal(b.durum, 200, JSON.stringify(b.veri));
  const takip = await s.tarayici()(`/api/takip/${anonim.veri.takip}`);
  const metin = JSON.stringify(takip.veri);
  assert.ok(!/Ayşe|ayse@|B-\d/.test(metin), metin);
  assert.match(takip.veri.ayniOlay, /birleştirildi/);
  const liste = (await s.uzman('/api/bildirimler')).veri.bildirimler.find((x) => x.id === anonim.veri.id);
  assert.equal(liste.bildiren, 'Anonim');
});

test('hesap silinince aynı adlı açık hesap söylenir, kendiliğinden silinmez; aynı adlı yoksa söylenmez', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kalkan-ad-'));
  const arac = (...a) => { const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'tools/kullanici.js', ...a], { env: { ...process.env, DATA_DIR: dir, KALKAN_PAROLA: 'cok-gizli-parola-1' }, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  try {
    for (const [e, ad, rol] of [['isil@firma.test', 'Işıl Koç', 'amir'], ['isil.koc@firma.test', 'IŞIL  KOÇ', 'uzman'], ['isil2@firma.test', 'Işil Kaç', 'uzman']]) arac('ekle', e, ad, rol);
    const ilk = arac('sil', 'isil@firma.test');
    assert.match(ilk, /Silindi[\s\S]*aynı adla 1 hesap daha açık[\s\S]*isil\.koc@firma\.test/);
    assert.ok(!ilk.includes('isil2@firma.test'), 'başka ad listelenmez');
    assert.match(arac('liste'), /isil\.koc@firma\.test/, 'adaş olabilir: silinmez');
    assert.ok(!arac('sil', 'isil.koc@firma.test').includes('DİKKAT'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// --- K4 içe aktarma ---------------------------------------------------------------------------------------------------
function xlsx(satirlar) {
  const paylasilan = [];
  const si = (v) => { const i = paylasilan.indexOf(v); return i >= 0 ? i : paylasilan.push(v) - 1; };
  const kac = (v) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const sayfa = `<?xml version="1.0"?><worksheet><sheetData>${satirlar.map((r, i) => !r ? '' : `<row r="${i + 1}">${r.map((v, j) => `<c r="${String.fromCharCode(65 + j)}${i + 1}" t="s"><v>${si(v)}</v></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const ss = `<?xml version="1.0"?><sst>${paylasilan.map((v) => `<si><t>${kac(v)}</t></si>`).join('')}</sst>`;
  const dosyalar = [['xl/worksheets/sheet1.xml', sayfa, 8], ['xl/sharedStrings.xml', ss, 0]];
  const yerel = [], merkez = [];
  let ofset = 0;
  for (const [ad, icerik, yontem] of dosyalar) {
    const ham = Buffer.from(icerik), veri = yontem ? deflateRawSync(ham) : ham, adB = Buffer.from(ad);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(yontem, 8); l.writeUInt32LE(crc32(ham), 14); l.writeUInt32LE(veri.length, 18); l.writeUInt32LE(ham.length, 22); l.writeUInt16LE(adB.length, 26);
    const m = Buffer.alloc(46); m.writeUInt32LE(0x02014b50, 0); m.writeUInt16LE(yontem, 10); m.writeUInt32LE(crc32(ham), 16); m.writeUInt32LE(veri.length, 20); m.writeUInt32LE(ham.length, 24); m.writeUInt16LE(adB.length, 28); m.writeUInt32LE(ofset, 42);
    yerel.push(l, adB, veri); merkez.push(m, adB);
    ofset += 30 + adB.length + veri.length;
  }
  const md = Buffer.concat(merkez), son = Buffer.alloc(22);
  son.writeUInt32LE(0x06054b50, 0); son.writeUInt16LE(dosyalar.length, 8); son.writeUInt16LE(dosyalar.length, 10); son.writeUInt32LE(md.length, 12); son.writeUInt32LE(ofset, 16);
  return Buffer.concat([...yerel, md, son]);
}
test('.xlsx: arada boş satır varken hata dosyadaki satır numarasıyla söylenir, kayıt aynı okunur', async (t) => {
  const s = await kurum(t, { BOS_KATALOG: '1' });
  const yukle = (govde) => s.uzman('/api/katalog/bolgeler', govde);
  const B = ['Kod', 'Ad'], bos = null;   // null: satır dosyada hiç yok
  let r = await yukle(xlsx([B, bos, bos, bos, ['DEP-A', 'Depo A'], bos, ['kötü kod', 'Hatalı']]));
  assert.equal(r.durum, 400);
  assert.match(r.veri.hata, /(^|\D)7\. satır: Kod "kötü kod"/);
  assert.deepEqual(r.veri.ayrinti.map((x) => x.satir), [7]);
  r = await yukle(xlsx([B, bos, ['DEP-A', 'Depo A'], ...Array(3000).fill(bos), ['DEP-B', 'Depo B']]));
  assert.deepEqual([r.durum, r.veri.eklenen], [200, 2], 'boş satırlar satır sınırına sayılmaz');
  // LibreOffice biçimlendirilmiş son satırı (1.048.576) yazar: boş satır sayılır, okuma uzamaz
  const seyrek = [B, ['DEP-C', 'Depo C']]; seyrek[1_048_575] = [];
  const t0 = Date.now();
  r = await yukle(xlsx(seyrek));
  assert.deepEqual([r.durum, r.veri.eklenen], [200, 1]);
  assert.ok(Date.now() - t0 < 20_000);
  // Başlığı 3. satırda olan dosya
  r = await yukle(xlsx([bos, bos, B, ['DEP-A', 'X']]));
  assert.match(r.veri.hata, /4\. satır/);
});
const win1254 = (metin) => Buffer.from([...metin].map((c) => ({ 'ş': 0xfe, 'Ş': 0xde, 'ğ': 0xf0, 'Ğ': 0xd0, 'ı': 0xfd, 'İ': 0xdd, 'ö': 0xf6, 'Ö': 0xd6, 'ü': 0xfc, 'Ü': 0xdc, 'ç': 0xe7, 'Ç': 0xc7 })[c] ?? c.charCodeAt(0)));

test('K4 kurum boş katalogla açılır (demo deposunun 29 ekipmanı yok); şablon, Windows-1254 CSV ve .xlsx içe aktarılır', async (t) => {
  const s = await kurum(t, { BOS_KATALOG: '1' });
  const pano = (await s.uzman('/api/pano')).veri;
  assert.equal(pano.sayilar.kontrolSorun, 0, 'ilk gün "29 kontrol sorunu" yok');
  assert.deepEqual((await s.uzman('/api/katalog')).veri.bolgeler, []);
  const qr = await s.tarayici()('/api/bildirim', { ...ramakKala, kod: 'depoqr2026' });
  assert.equal(qr.veri.kod, 'katalog_bos');
  // Şablon: başlık + işaretli örnek satır; olduğu gibi yüklenirse örnek satır 2. satırda reddedilir, hiçbir şey yazılmaz.
  const sablon = await fetch(`${s.adres}/api/katalog/sablon/bolgeler.csv`, { headers: { cookie: '' } });
  assert.equal(sablon.status, 401, 'şablon da giriş ister');
  const yukle = (tur, govde, b = s.uzman) => b(`/api/katalog/${tur}`, Buffer.from(govde));
  const sab = await fetch(`${s.adres}/api/katalog/sablon/bolgeler.csv`, { headers: { cookie: await cerez(s, 'elif@firma.test') } });
  const sabHam = Buffer.from(await sab.arrayBuffer());
  const sabMetin = sabHam.toString('utf8');
  assert.match(sabMetin, /^\uFEFFKod;Ad;Kısa ad\r\nÖRNEK-1;/);
  let r = await yukle('bolgeler', sabHam);
  assert.equal(r.durum, 400);
  assert.deepEqual(r.veri.ayrinti.map((x) => x.satir), [2]);
  assert.match(r.veri.hata, /örnek satır/);
  // Türkçe Excel'in CSV'si (Windows-1254, noktalı virgül)
  r = await yukle('bolgeler', win1254('Kod;Ad;Kısa ad\r\nDEP-A;Dökme ürün sahası;Dökme\r\nŞARJ;Akü şarj odası;Şarj\r\nRMP;Rampa önü ve yükleme;\r\n'));
  assert.equal(r.durum, 400, 'Türkçe harfli kod reddedilir, öbür satırlar da yazılmaz');
  assert.deepEqual(r.veri.ayrinti.map((x) => x.satir), [3]);
  r = await yukle('bolgeler', win1254('Kod;Ad;Kısa ad\r\nDEP-A;Dökme ürün sahası;Dökme\r\nSARJ;Akü şarj odası;Şarj\r\nRMP;Rampa önü ve yükleme;\r\n'));
  assert.equal(r.durum, 200, JSON.stringify(r.veri));
  assert.deepEqual([r.veri.eklenen, r.veri.toplam], [3, 3]);
  const bolgeler = (await s.uzman('/api/katalog')).veri.bolgeler;
  assert.deepEqual(bolgeler.map((b) => b.ad), ['Dökme ürün sahası', 'Akü şarj odası', 'Rampa önü ve yükleme']);
  assert.ok(bolgeler.every((b) => [b.x, b.y, b.w, b.h].every(Number.isFinite)), 'plana ızgara yerleşir');
  // Ekipman: .xlsx; bilinmeyen bölge ve tür satır numarasıyla
  r = await yukle('varliklar', xlsx([['Kod', 'Ad', 'Kontrol türü', 'Bölge kodu'], ['FL-1', 'Forklift 1', 'kaldirma', 'DEP-A'], ['YT-9', 'Söndürücü', 'yangın', 'YOK'], ['X', 'Bir şey', 'boya', 'RMP']]));
  assert.equal(r.durum, 400);
  assert.deepEqual(r.veri.ayrinti.map((x) => x.satir), [3, 4]);
  r = await yukle('varliklar', xlsx([['Kod', 'Ad', 'Kontrol türü', 'Bölge kodu'], ['FL-1', 'Forklift 1 & ataşman', 'kaldirma', 'DEP-A'], ['YT-9', 'Yangın söndürücü 9', 'Yangın söndürücü bakımı', 'SARJ']]));
  assert.equal(r.durum, 200, JSON.stringify(r.veri));
  const kontroller = (await s.uzman('/api/kontroller')).veri.kontroller;
  assert.deepEqual(kontroller.map((k) => k.varlik).sort(), ['FL-1', 'YT-9']);
  assert.equal(kontroller.find((k) => k.varlik === 'FL-1').ad, 'Forklift 1 & ataşman');
  // Kullanım: kontrol, bildirim; kontrol kaydı olan ekipmanın türü değişmez; kod silinmez
  assert.equal((await s.amir('/api/kontroller', { varlik: 'FL-1', sonuc: 'uygun', tarih: gun(Date.now()), yapan: 'Muayene firması', raporNo: 'KE-1' })).durum, 201);
  assert.equal((await s.tarayici()('/api/bildirim', { ...ramakKala, bolge: 'RMP', kod: 'depoqr2026' })).durum, 201);
  r = await yukle('varliklar', 'Kod;Ad;Kontrol türü;Bölge kodu\nFL-1;Forklift 1;elektrik;DEP-A\n');
  assert.equal(r.durum, 400);
  assert.match(r.veri.ayrinti[0].hata, /türü değiştirilemez/);
  r = await yukle('varliklar', 'Kod,Ad,Kontrol türü,Bölge kodu\nEP-1,Ana pano,elektrik,SARJ\n');
  assert.equal(r.durum, 200, 'virgül ayraçlı da okunur');
  assert.deepEqual([r.veri.eklenen, r.veri.dosyadaOlmayan, r.veri.toplam], [1, 2, 3], 'dosyada olmayan kod silinmez');
  // Yetki ve sınırlar
  assert.equal((await yukle('bolgeler', 'Kod;Ad\nZZ;Bir bölge\n', s.amir)).durum, 403);
  r = await yukle('bolgeler', `Kod;Ad\n${Array.from({ length: 2001 }, (_, i) => `B${i};Bölge ${i}`).join('\n')}\n`);
  assert.equal(r.veri.kod, 'cok_satir', 'fazla satır sessizce kesilmez');
  assert.equal((await yukle('bolgeler', 'Ad;Kod?\nx;y\n')).veri.kod, 'baslik');
  assert.equal((await yukle('bolgeler', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3]))).durum, 400, '.xls açık iletiyle reddedilir');
  assert.equal((await yukle('bolgeler', Buffer.from([0x50, 0x4b, 3, 4, 0, 0, 0]))).durum, 400, 'bozuk zip 500 vermez');
  const den = s.db.all("SELECT nesne FROM denetim WHERE eylem = 'liste_ice_aktarildi'").map((x) => x.nesne);
  assert.deepEqual(den, ['bolgeler', 'varliklar', 'varliklar']);
});

async function cerez(s, eposta) {
  const r = await fetch(`${s.adres}/api/giris`, { method: 'POST', body: JSON.stringify({ eposta, parola: 'cok-gizli-parola-1' }) });
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

test('K4b önceki sürümden yükseltme: kaydı olan kurum dosyası, kayıtlarının dayandığı listeyle açılır (kodlar boşa düşmez); demoda içe aktarma yok', () => {
  const dosya = join(mkdtempSync(join(tmpdir(), 'kalkan-k4b-')), 'kalkan.db');
  const store = openStore(dosya);
  store.run("INSERT INTO kontrol (id, varlik, tur, tarih, sonuc, kaydeden) VALUES ('K-0001', 'FL-07', 'kaldirma', ?, 'uygun', 'x')", Date.now() - GUN_MS);
  const servis = servisOlustur({ store, demo: false });
  const k = servis.kontroller(UZMAN).kontroller;
  assert.equal(k.length, 29);
  assert.equal(k.find((x) => x.varlik === 'FL-07').durum.durum, 'zamaninda');
  assert.ok(store.get("SELECT 1 FROM denetim WHERE eylem = 'katalog_gecisi'"));
  const demo = alan().servis;
  assert.equal(kod(() => demo.listeIceAktar(UZMAN, 'bolgeler', Buffer.from('Kod;Ad\nA;Alan\n'))), 'demo');
  assert.equal(demo.katalog().varliklar.length, 29, 'demo örnek depoyla kalır');
});

test('K5 5S bulgusu "sonra" fotoğrafı olmadan kapanmaz (demo: hazır sahne, kurum: yüklenen fotoğraf)', async (t) => {
  const { servis } = alan();
  const b = servis.bildirimEkle(AMIR, { tur: 'bulgu', etiket: ['5s'], kategori: 'duzen', bolge: 'TP', aciklama: 'Koridorda boş paletler duruyor.' });
  assert.equal(kod(() => servis.bildirimIsle(AMIR, b.id, { islem: 'kapat', not: 'Alan düzenlendi' })), 'foto_yok');
  assert.equal(servis.bildirimIsle(AMIR, b.id, { islem: 'kapat', not: 'Paletler rampaya taşındı', fotolar: ['duzenli-alan'] }).durum, 'kapandi');
  assert.equal(servis.bildirimler(UZMAN, { risk: undefined }).bildirimler.find((x) => x.id === b.id).fotolar.at(-1).asama, 'sonra');
  const karma = servis.bildirimEkle(AMIR, { tur: 'bulgu', etiket: ['isg', '5s'], kategori: 'duzen', bolge: 'TP', aciklama: 'Söndürücü önünde koli yığını var.' });
  assert.equal(kod(() => servis.bildirimIsle(UZMAN, karma.id, { islem: 'kapat', not: 'Koliler kaldırıldı' })), 'foto_yok', 'İSG+5S de');

  const s = await kurum(t);
  const k = await s.amir('/api/bildirim', { tur: 'bulgu', etiket: ['5s'], kategori: 'duzen', bolge: 'TP', aciklama: 'Koridorda boş paletler duruyor.' });
  assert.equal((await s.amir(`/api/bildirimler/${k.veri.id}/isle`, { islem: 'kapat', not: 'Alan düzenlendi' })).veri.kod, 'foto_yok');
  assert.equal((await s.amir(`/api/bildirimler/${k.veri.id}/isle`, { islem: 'kapat', not: 'Alan düzenlendi', fotolar: ['duzenli-alan'] })).veri.kod, 'foto_yok', 'kurumda çizim kanıt değildir');
  const f = await s.amir('/api/fotograf', jpeg('duzenli'));
  const r = await s.amir(`/api/bildirimler/${k.veri.id}/isle`, { islem: 'kapat', not: 'Paletler rampaya taşındı', fotolar: [f.veri.id] });
  assert.equal(r.durum, 200, JSON.stringify(r.veri));
});
