# Sunucu kurulumu

Kalkan kalıcı veri (risk kaydı, fotoğraflar), giriş ve gece işleri (süre dolan kontroller, demo temizliği) gerektirdiği için **VPS'te** çalışır; statik bir sayfa olarak yayınlanamaz.

## kalkan.ysfdurak.com (portföy demosu)

Ortak altyapı (VPS, Docker, Caddy, `web` ağı) hazırsa kurulum tek komuttur. Ortak altyapının kendisi: [ysfdurak.com → sunucu/README.md](https://github.com/ysfdurak/ysfdurak.com/blob/main/sunucu/README.md).

1. **Cloudflare:** DNS'te `kalkan` için A kaydı aç (sunucu IP'si, proxy açık: turuncu bulut).
2. **Sunucuda:**
   ```bash
   ssh yusuf@SUNUCU_IP
   cd ~/ysfdurak.com && git pull
   bash ~/ysfdurak.com/sunucu/kurulum-kalkan.sh
   ```
   Betik kodu çeker, `.env`'i demo moduyla ve bir MCP anahtarıyla üretir (yalnız sen okuyabilirsin), konteyneri kurar ve Caddy'yi yeniden başlatır.
3. **Kontrol:** `https://kalkan.ysfdurak.com` açılmalı, "Deneme alanını aç" bir alan açmalı. `curl -sI https://kalkan.ysfdurak.com | grep -i content-security` CSP başlığını göstermeli.

### Demo modunda ne olur?

- Her ziyaretçiye ayrı bir SQLite dosyası (`/data/demo/<kimlik>.db`) açılır, 12 aylık sentetik veriyle dolar (yaklaşık 10 ms). Son kullanımdan 24 saat sonra silinir.
- Aynı anda en çok 200 alan, bir IP'den saatte en çok 5 alan açılır. IP hiçbir yere yazılmaz; yalnız bellekte tuzlu özeti tutulur.
- Gerçek fotoğraf yüklenmez, hazır sahne görselleri seçilir. Giriş yoktur, rol seçilir.
- MCP her gün yeniden üretilen ortak vitrin alanını (`/data/vitrin.db`) okur.

## Güncelleme

Aynı betiği tekrar çalıştır. Kodu çeker ve yeniden derler, `.env`'e ve veriye dokunmaz.

## Sık kullanılanlar

| İş | Komut |
| --- | --- |
| Kayıtlar | `sudo docker logs --tail 50 kalkan` |
| Açık demo alanı sayısı | `sudo docker exec kalkan sh -c 'ls /data/demo/*.db 2>/dev/null \| wc -l'` |
| MCP anahtarı | `grep MCP_ANAHTARLARI ~/kalkan/.env` |
| Bellek | `sudo docker stats --no-stream kalkan` |

## Kurum içi kurulum (gerçek veri)

Docker olan herhangi bir sunucuda:

```bash
git clone https://github.com/ysfdurak/kalkan.git && cd kalkan
cp .env.example .env
#   DEMO_MODE=false
#   APP_URL=https://kalkan.firma.local/
#   BILDIRIM_KODU=$(openssl rand -hex 8)    ← sahadaki QR bağlantısına girer
docker network create web 2>/dev/null || true
cd deploy && docker compose -f docker-compose.ortak.yml up -d --build
```

Önüne HTTPS veren bir ters vekil (Caddy, Nginx) koyun; çerezler `APP_URL` https ise `Secure` olur.

**Kullanıcılar** (çalışan hesabı gerekmez, QR ile bildirir):

```bash
docker exec -it kalkan node tools/kullanici.js ekle elif@firma.com "Elif Şahin" uzman
docker exec -it kalkan node tools/kullanici.js ekle ayse@firma.com "Ayşe Koç" amir
docker exec -it kalkan node tools/kullanici.js ekle nihat@firma.com "Nihat Bozkurt" mudur
docker exec kalkan node tools/kullanici.js liste
```

Parola en az 12 karakterdir, ekrana yazılmaz; veritabanına yalnız scrypt özeti yazılır.

Açık DÖF'ü olan amir silinmez: `node tools/kullanici.js sil ayse@firma.com --devret tolga@firma.com` DÖF'leri devredip siler.

**Bölge ve ekipman listesi:** kurum boş listeyle açılır; İSG uzmanı Ayarlar → Bölge ve ekipman listesinden yükler (CSV UTF-8 ya da
Windows-1254, Excel .xlsx; şablon ekranda). Ayrıntı: `kurulum/KURULUM.md`.

**QR bağlantısı:** `https://kalkan.firma.local/#/bildir?kod=<BILDIRIM_KODU>`. Bölge başına ayrı QR basmak isterseniz aynı bağlantı yeterli; bölge formda seçilir. **Ortak cihaz** (vardiyanın ortak tableti, kiosk): bağlantının sonuna `&ortak=1` ekleyin; o cihazda takip kodu saklanmaz, yalnız gönderince bir kez görünür ve "Durumuna bak" kodu adres çubuğuna yazmaz.

**Giriş sınırı:** 15 dakikada hesap başına 10, dış IP başına 100 yanlış parola. Depoda herkes aynı dış IP'den çıktığı için IP sınırı yalnız toplu taramaya karşıdır; tek hesaba kaba kuvveti hesap sınırı durdurur. Hesap kilitlenince ileti "bu hesap için" der ve denetim kaydına `Hesap kilitlendi` satırı düşer (hesap varsa). Ağ sınırı dolduğunda doğru parola yine girer; yalnız yanlış parola bekler (ve hesap sayacına sayılır). İSG uzmanı kilidi **Ayarlar → Kilitli hesaplar**'dan açabilir (kendi kilidini açamaz); açma denetim kaydına `Hesap kilidi açıldı` diye yazılır. Kilit sayaçları bellektedir: sunucu yeniden başlarsa bütün kilitler açılır. **Anonim ramak kala saati:** amir, müdür ve MCP 15 dakikaya yuvarlanmış saati görür; tam saati İSG uzmanı görür. **Anonim ramak kala numarası:** anonim bildirimler kendi serisini alır (A-0001, A-0002…), adlı bildirimler ve bulgular B- serisinde kalır; böylece anonim bildirimin numarası adlı bildirimlerin tam saatleri arasına sıkışmaz. 0.6.2'den önce gelen bildirimler numarasını korur (eski anonimler B- kalır). Uzman dışındakilere listeler, harita ve denetim kaydı ekranda görünen (yuvarlanmış) saate göre sıralı gider; müdürün denetim satırlarında sıra numarası yoktur.

**Fotoğraf numarası:** anonim ramak kalanın fotoğrafları kendi serisini alır (FA-00001…), adlı kayıtların fotoğrafları F- serisinde kalır; numara fotoğraf kayda bağlanırken verilir, yükleme (`POST /api/fotograf`) rastgele bir geçici anahtar (`FG-…`) döner. 0.6.3'ten önce bağlanmış fotoğrafların numarası değişmez. **Fotoğraflar** `/data/foto/` altındadır. Konum ve cihaz bilgisi (EXIF, PNG metin parçaları) diske yazılmadan önce silinir. Bağlanmamış yüklemeler 1 gün, kapanmış kayıtların fotoğrafları `FOTO_SAKLAMA_GUN` (varsayılan 730) gün sonra silinir.

**Yedek:** `kalkan.db` ve `foto/` klasörü. ysfdurak.com ortak yedek betiğinde birim adı `kalkan_kalkan-data`.

**Bildirim sınırı:** `SAATLIK_BILDIRIM` telefon başına (20), `SAATLIK_BILDIRIM_AG` dış IP başına (300) saatlik sınırdır. Telefonu ayırmak için 7 günlük rastgele bir çerez (`kalkan_cihaz`) kullanılır; değeri hiçbir kayda yazılmaz ve bildirimle eşlenmez. Çerezi olmayan ya da son bir saatte alınmış telefonlar ağ payının en çok yarısını doldurur. Sınıra takılan bildirim telefonda bekler ve kendiliğinden gönderilir. Giriş yapmış kişi anonim bildirirse adı denetim kaydına da yazılmaz; eski sürümün yazdığı adlar açılışta silinir ve veritabanı dosyası sıkıştırılır. **Güncellemeden önce alınmış yedeklerde bu adlar kalır:** yeni sürümle yedek aldıktan sonra eski yedekleri silin. Eski fotoğrafların sonuna eklenmiş konum/cihaz verisi de bakımda parça parça temizlenir.

**KVKK:** Fotoğrafta yüz ve plaka olabilir; bildirim anonim olabilir ama amir ve uzman adları kayıtlıdır. Aydınlatma metni ve saklama süresi kurumun KVKK sorumlusuyla belirlenmelidir.

## Kuruma hazır paket (Aralık 2026)

Ortak parçalar `ysfdurak.com/sablonlar/kurum-paketi`'den kopyalandı; nasıl çalıştıkları ve neden böyle yapıldıkları oradaki
README'de (öğretici). Burada yalnız Kalkan'a özgü olanlar.

### Kurum hesabıyla giriş (OIDC)

Kişi kurum hesabıyla ilk girişte açılır ve rolü her girişte gruptan güncellenir (BT gruptan çıkarınca yetki de gider).
`OIDC_ROLLER` boşsa yalnız `tools/kullanici.js` ile eklenmiş kişi girer, rolü Kalkan'daki kayıttır. Çalışan rolü girişe
eşlenemez: çalışanlar QR ile girişsiz bildirir. E-posta + parola girişi de açık kalır (BT kesintisinde yedek yol).

```bash
# .env (Entra ID örneği; dönüş adresi kimlik sağlayıcıya yazılır: <APP_URL>api/giris/oidc/donus)
OIDC_ISSUER=https://login.microsoftonline.com/<kiraci-kimligi>/v2.0
OIDC_ISTEMCI=<uygulama (istemci) kimliği>
OIDC_SIRRI=<istemci sırrı>
OIDC_ROLLER=ISG-Uzmanlari=uzman,Depo-Mudurleri=mudur,Vardiya-Amirleri=amir    # en yetkili önce; Entra grup nesne kimliğini gönderir
```

Ayar hatası (http issuer, kısa sır, olmayan rol) sunucuyu başlatmaz ve nedenini yazar. Girişler denetim kaydına `yontem: oidc` ile düşer.

### Excel'e aktarma

Risk kaydı (**Risk kaydı → Excel'e aktar**, `/api/disa/riskler.csv`) ve DÖF listesi (`/api/disa/dof.csv`). Okuma yetkisi olan rol (amir, uzman, müdür) indirir; çalışan 403 alır. Dosya Türkçe Excel'de çift tıkla doğru açılır (UTF-8 BOM, noktalı virgül, ondalık virgül); `=`, `+`, `-`, `@` ile başlayan metin formül olarak çalışmaz.

### Web kancası

`.env`: `KANCA_URL=https://…` ve `KANCA_SIRRI=$(openssl rand -hex 32)`. Olaylar: `bildirim_alindi` (`id, takip, tur, kategori, bolge`; bildiren adı **gönderilmez**) , `dof_acildi` (`id, risk, onlemTuru, sorumlu, termin`) ve `dof_sorumlu_degisti` (`id, sorumlu, eski`). **Anonim ramak kala** (ad yazılmamış) olayı anında değil, 15 dakikalık dilimin sonunda (ör. 14:37'deki bildirim 14:45'te) o dilimin öteki anonim bildirimleriyle birlikte gider; gövdedeki `zaman` da dilim sonudur. Böylece kurumun kanalında varış saati, amire gösterilen yuvarlanmış saatten fazlasını vermez. Bekleyen olay veritabanında durur; sunucu yeniden başlarsa vadesi gelince gönderilir. Adlı bildirimler ve DÖF olayları hemen gider. Biçim, imza doğrulama örneği ve teslim kuralları: kurum paketi README → "Web kancası".

### Yedek ve geri yükleme

```bash
docker exec kalkan node tools/yedek.mjs al /data/yedek          # çalışırken alınır; en yeni 14 yedek kalır
docker exec kalkan node tools/yedek.mjs dogrula /data/yedek/<dosya>
cd deploy && docker compose -f docker-compose.ortak.yml stop kalkan
docker compose -f docker-compose.ortak.yml run --rm kalkan node tools/yedek.mjs geri-yukle /data/yedek/<dosya>
docker compose -f docker-compose.ortak.yml start kalkan
```

Geri yükleme mevcut veriyi silmez, `/data/kalkan.db.eski-<zaman>` olarak saklar. Her gece için sunucunun cron'una:
`15 3 * * * docker exec kalkan node tools/yedek.mjs al /data/yedek`. Yedek klasörünü sunucu dışına da kopyalayın.

### Sürüm yükseltme

`tests/surum-gecisi.test.js` canlıdaki sürümün kendi koduyla ürettiği veritabanını (`tests/veri/surum-0.2.0.db`) her commit'te
açar; göçlerin satır kaybettirmediğini ve yedek → geri yükleme döngüsünü denetler. Yükseltmeden önce yine de yedek alın.

### İzleme

`/healthz` → `{"ok":true,"surum":"0.3.0","calismaSn":…}`. Uptime Kuma'da "HTTP(s) - Anahtar kelime" izleyicisi, anahtar `"ok":true`.

### Kapasite (yük testi, Aralık 2026)

| Sanal kullanıcı | İstek | p50 | p95 | p99 | Hata | En çok bellek / konteyner sınırı |
|---|---|---|---|---|---|---|
| 500 | 86.562 | 1 ms | 6 ms | 16 ms | 0 | 171 / 384 MB |
| 500 × 2 tur, 2× hız (stres) | 173.124 | 2 ms | 20 ms | 42 ms | 0 | 180 / 384 MB |

Gerçek tarayıcı katmanı (15 kullanıcı, rol senaryosu: `tests/yuk/senaryo.py`) ve onun kaydının 60 saniyeye yayılarak 500 kullanıcıyla
oynatılması. Kurum modunda tek veritabanı olduğu için bellek bundan düşüktür (deneme alanı açılmaz).

Yük testi 100 eşzamanlı ziyaretçide %4 HTTP 500 (`database is not open`) buldu: deneme alanı sınırı (40) aşılınca en eski alan kapatılıyor, o alanı kullanan istek kapanmış veritabanına yazıyordu. Sayaçla düzeltildi (`server/alanlar.js`, `tests/alanlar.test.js`); açık alan sınırı 100.

**Yük testi** (canlıda değil, yerelde aynı bellek sınırıyla; ayrıntı ve tuzaklar: [kurum paketi README](https://github.com/ysfdurak/ysfdurak.com/tree/main/sablonlar/kurum-paketi#6-y%C3%BCk-testi-iki-katman)):

```bash
export ANAHTAR=$(openssl rand -hex 32)
DEMO_MODE=true YUK_TESTI_ANAHTARI=$ANAHTAR DEMO_MAX=1000 PORT=8095 APP_URL=http://127.0.0.1:8095/ node --max-old-space-size=192 server/index.js &
python ../ysfdurak.com/sablonlar/kurum-paketi/yuk/tarayici.py --adres http://127.0.0.1:8095/ --senaryo tests/yuk/senaryo.py \
  --kullanici 15 --sure 120 --anahtar $ANAHTAR --har 'tmp/yuk-{rol}.har'
node ../ysfdurak.com/sablonlar/kurum-paketi/yuk/oynat.mjs --har tmp/yuk-calisan.har:8,tmp/yuk-amir.har:3,tmp/yuk-uzman.har:1,tmp/yuk-mudur.har:1 --adres http://127.0.0.1:8095/ \
  --kullanici 500 --yayilma 60 --anahtar $ANAHTAR --yeni-kimlik istemciId --pid $(pgrep -f "server/index.js" | head -1)
```

## Yapay zekâ bağlantısı (MCP) ve dışarıya giden veri

MCP için ayrı bir "MCP'siz sürüm" yoktur: tek paket, bağlantı bir ayarla açılır. Kurum kurulumunda varsayılan **kapalıdır**;
açma kararı kurumun BT'sinindir (yapay zekâ kullanım politikasına bakın).

| Durum | Nasıl | Dışarıya ne gider |
|---|---|---|
| Kapalı (varsayılan) | Ayar yazılmaz | Hiçbir şey. `/mcp` 404 döner; yapay zekâ aracı sunucuya bağlanamaz. |
| Açık | `MCP_ENABLED=true` ve `MCP_ANAHTARLARI` (en az 32 karakter) | Yalnız kurumun bağladığı yapay zekâ istemcisi (ör. Claude) bir araç çağırdığında, o aracın döndürdüğü kayıtlar o istemciye gider. Sunucu kendiliğinden hiçbir yere veri göndermez. Araç listesi: README → MCP. |

Kapalı kipin testi CI'da koşar (`/mcp` → 404). Portföy demosu (ysfdurak.com) bağlantıyı açık çalıştırır.
