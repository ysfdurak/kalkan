// Ön test (kör test öncesi, 18 Aralık 2026) bulgularının testleri.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AMIR, UZMAN, alan, gun, jpeg, kod, kurum } from './yardimci.mjs';

const GUN_MS = 86_400_000;

test('OT18-1 dört göz kullanıcı kararıyla geri alındı (0.5.1): DÖF\'ü doğrulamaya gönderen uzman onu kendisi kapatır; kim gönderdi, kim kapattı geçmişte kalır', () => {
  const { servis, store, saat } = alan();
  const termin = gun(saat.an + 20 * GUN_MS);
  const ac = () => servis.dofAc(UZMAN, { risk: 'R-06', aciklama: 'Elle taşıma için kaldırma aparatı', onlemTuru: 'muhendislik', sorumlu: AMIR.kisi, termin }).id;

  const kendi = ac();
  servis.dofDurum(UZMAN, kendi, { durum: 'dogrulama', fotolar: ['kablo-yeni'] });
  assert.equal(servis.dofDurum(UZMAN, kendi, { durum: 'kapandi' }).durum, 'kapandi', 'gönderen uzman kapatır');
  const olaylar = store.all("SELECT kim, yeni FROM dof_olay WHERE dof = ? AND yeni IN ('dogrulama', 'kapandi') ORDER BY id", kendi);
  assert.deepEqual(olaylar.map((o) => ({ ...o })), [{ kim: UZMAN.kisi, yeni: 'dogrulama' }, { kim: UZMAN.kisi, yeni: 'kapandi' }], 'kim gönderdi, kim kapattı geçmişte');

  // Olağan akış değişmedi: amir gönderir, uzman kapatır; amir kapatamaz.
  const olagan = ac();
  servis.dofDurum(AMIR, olagan, { durum: 'dogrulama', fotolar: ['kablo-yeni'] });
  assert.notEqual(kod(() => servis.dofDurum(AMIR, olagan, { durum: 'kapandi' })), 'kabul', 'amir kapatamaz');
  assert.equal(servis.dofDurum(UZMAN, olagan, { durum: 'kapandi' }).durum, 'kapandi');
});

test('OT18-1b kurumda (dört göz geri alındı): personel kodlu uzman (kodu e-postasından farklı) kendi gönderdiğini API\'den kapatır', async (t) => {
  const s = await kurum(t);
  const ozet = s.app.parolaOzeti('cok-gizli-parola-1');
  s.db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, 1)', 'can@firma.test', 'Can Demir', 'uzman', 'P-0077', ozet);
  s.db.run('INSERT INTO kullanici (eposta, ad, rol, kisi, parola, olusturma) VALUES (?, ?, ?, ?, ?, 1)', 'deniz@firma.test', 'Deniz Ak', 'uzman', 'deniz@firma.test', ozet);
  const giris = async (eposta) => { const b = s.tarayici(); assert.equal((await b('/api/giris', { eposta, parola: 'cok-gizli-parola-1' })).durum, 200); return b; };
  const can = await giris('can@firma.test'), deniz = await giris('deniz@firma.test');
  const r = await can('/api/riskler', { bolge: 'TP', tehlike: 'Koridorda yağ', risk: 'Kayma ve düşme', onlem: 'Yok', o: 3, f: 6, s: 7 });
  assert.equal(r.durum, 201, JSON.stringify(r.veri));
  const termin = new Date(Date.now() + 10 * GUN_MS + 3 * 3_600_000).toISOString().slice(0, 10);
  const d = await can('/api/dof', { risk: r.veri.id, aciklama: 'Kaymaz zemin kaplaması', onlemTuru: 'muhendislik', sorumlu: 'ayse@firma.test', termin });
  assert.equal(d.durum, 201, JSON.stringify(d.veri));
  const foto = await can('/api/fotograf', jpeg('sonra'));
  assert.equal(foto.durum, 201);
  assert.equal((await can(`/api/dof/${d.veri.id}/durum`, { durum: 'dogrulama', fotolar: [foto.veri.id] })).durum, 200);
  const kendi = await can(`/api/dof/${d.veri.id}/durum`, { durum: 'kapandi' });
  assert.equal(kendi.durum, 200, JSON.stringify(kendi.veri));
  assert.equal((await deniz(`/api/dof/${d.veri.id}`)).veri.durum, 'kapandi', 'öbür uzman kapanmış görür');
});

test('OT18-2 takvimde olmayan gün (30 Şubat, 31 Nisan) sessizce sonraki aya kaymaz: kontrol, DÖF termini ve önlem tarihi reddedilir', () => {
  const { servis } = alan('2026-12-17T10:00:00+03:00');
  assert.equal(kod(() => servis.kontrolEkle(AMIR, { varlik: 'RAF-A', sonuc: 'uygun', tarih: '2026-02-30', yapan: 'Raf firması' })), 'kural');
  assert.equal(kod(() => servis.kontrolEkle(AMIR, { varlik: 'RAF-A', sonuc: 'uygun', tarih: '2026-04-31', yapan: 'Raf firması' })), 'kural');
  assert.equal(kod(() => servis.dofAc(UZMAN, { risk: 'R-06', aciklama: 'Kaldırma aparatı alınacak', onlemTuru: 'muhendislik', sorumlu: AMIR.kisi, termin: '2027-02-30' })), 'kural');
  const dogru = servis.dofAc(UZMAN, { risk: 'R-06', aciklama: 'Kaldırma aparatı alınacak', onlemTuru: 'muhendislik', sorumlu: AMIR.kisi, termin: '2027-02-28' });
  assert.equal(gun(servis.dofDetay(UZMAN, dogru.id).termin), '2027-02-28');
  assert.equal(kod(() => servis.puanGuncelle(UZMAN, 'R-06', { o: 1, f: 6, s: 7, gerekce: 'Kaldırma aparatı takıldı, elle taşıma bitti', uyariOkundu: true, onlem: { tur: 'muhendislik', aciklama: 'Kaldırma aparatı takıldı', sorumlu: AMIR.kisi, uygulama: '2026-11-31', fotolar: ['duzenli-alan'] } })), 'kanitsiz_dusus');
});

test('OT18-3 uygunsuz çıkan ekipman, kim kontrol ettiği ve ne onarıldığı yazılmadan "uygun" olmaz', () => {
  const { servis, saat } = alan('2026-12-17T10:00:00+03:00');
  const bugun = gun(saat.an);
  servis.kontrolEkle(AMIR, { varlik: 'FL-05', sonuc: 'uygunsuz', tarih: bugun, not: 'Fren tutmuyor', yapan: 'Ekol Muayene', raporNo: 'KE-1' });
  const durum = () => servis.kontroller(UZMAN).kontroller.find((k) => k.varlik === 'FL-05').durum.durum;
  assert.equal(kod(() => servis.kontrolEkle(AMIR, { varlik: 'FL-05', sonuc: 'uygun', tarih: bugun })), 'onarim_kaniti');
  assert.equal(kod(() => servis.kontrolEkle(AMIR, { varlik: 'FL-05', sonuc: 'uygun', tarih: bugun, yapan: 'Ekol Muayene', raporNo: 'KE-1' })), 'onarim_kaniti');
  assert.equal(kod(() => servis.kontrolEkle(AMIR, { varlik: 'FL-05', sonuc: 'kismen', tarih: bugun, not: 'Korna zayıf' })), 'onarim_kaniti');
  assert.equal(durum(), 'uygunsuz', 'reddedilen kayıt durumu değiştirmez');
  servis.kontrolEkle(AMIR, { varlik: 'FL-05', sonuc: 'uygun', tarih: bugun, yapan: 'Ekol Muayene', raporNo: 'KE-1', not: 'Fren balataları değişti, test edildi' });
  assert.equal(durum(), 'zamaninda');
  // Uygunsuzdan ÖNCEKİ bir güne girilen kayıt onu geçmez; kural ona bakmaz.
  servis.kontrolEkle(AMIR, { varlik: 'FL-05', sonuc: 'uygunsuz', tarih: bugun, not: 'Yine fren', yapan: 'Ekol Muayene', raporNo: 'KE-1' });
  assert.equal(kod(() => servis.kontrolEkle(AMIR, { varlik: 'FL-05', sonuc: 'uygun', yapan: 'Ekol Muayene', raporNo: 'KE-2', tarih: gun(saat.an - 3 * GUN_MS) })), 'kabul');
  assert.equal(durum(), 'uygunsuz');
});
