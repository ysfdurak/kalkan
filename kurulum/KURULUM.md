# Kalkan: kurumda kurulum (Docker)

Kalkan kurumun kendi sunucusunda Docker ile çalışır; veri kurum ağında, `/data` biriminde kalır. İş güvenliği: ramak kala bildirimi (QR ile girişsiz), risk kaydı ve DÖF takibi.

> **Kısaca:** [Sürümler](https://github.com/ysfdurak/kalkan/releases) sayfasından `kalkan-<sürüm>-kurulum-kiti.zip`
> indirin → `.env.ornek`'i `.env` olarak kopyalayıp doldurun → `docker compose up -d` → önüne HTTPS veren ters vekil koyun.

## 1. Gerekenler

| Gereken | Not |
|---|---|
| Linux sunucu (ya da Windows Server + Docker) | 1 çekirdek, 512 MB bellek yeter |
| Docker Engine 24+ ve Compose | `docker compose version` |
| HTTPS veren ters vekil | Caddy, nginx ya da IIS (ARR). Uygulama yalnız `127.0.0.1:8080` dinler. |
| İnternet | **Gerekmez.** İnternetsiz sunucuda imaj arşivi kullanılır (aşağıda). |

## 2. Paketi indirip doğrulayın

```bash
sha256sum -c SHA256SUMS.txt --ignore-missing
unzip kalkan-<sürüm>-kurulum-kiti.zip && cd kalkan-<sürüm>-kurulum-kiti
```

**İnternetsiz sunucu:** imajı arşivden yükleyin; compose aynı adı bulur ve dışarıdan çekmez.

```bash
gunzip -c kalkan-<sürüm>-docker-imaji.tar.gz | docker load
```

## 3. Ayarlar ve çalıştırma

```bash
cp .env.ornek .env
nano .env        # aşağıdaki tablodaki zorunlu alanlar
docker compose up -d
docker compose ps            # "healthy" görünmeli
curl -s http://127.0.0.1:8080/healthz
```

| Ayar | Ne yazılır |
|---|---|
| `APP_URL` | Kullanıcıların açacağı HTTPS adres (ör. `https://kalkan.kurum.local/`) |
| `BILDIRIM_KODU` | 8-64 harf/rakam; sahadaki QR bağlantısına girer: `openssl rand -hex 8` |
| `OIDC_*` | İsteğe bağlı: kurum hesabıyla giriş (Entra ID); boşsa e-posta + parola |

**Kullanıcılar:** `docker exec -it kalkan node tools/kullanici.js ekle elif@kurum.com "Elif Şahin" uzman` (roller: uzman, amir, mudur). Çalışanlar hesapsız, QR ile bildirir: `<APP_URL>#/bildir?kod=<BILDIRIM_KODU>`. Vardiyanın **ortak tableti** ya da kiosk için QR'a `&ortak=1` ekleyin (`<APP_URL>#/bildir?kod=<BILDIRIM_KODU>&ortak=1`): o cihazda takip kodu saklanmaz, yalnız gönderince ekranda bir kez görünür (sonraki kişi öncekilerin kodunu görmez). İşaret cihazda kalır; kaldırmak için tarayıcının site verisi silinir.

**Bölge ve ekipman listesi (ilk iş):** Kalkan kurumda boş listeyle açılır (demo deposunun bölgeleri ve ekipmanı gelmez). İSG uzmanı
**Ayarlar → Bölge ve ekipman listesi**'nden önce bölge, sonra ekipman listesini yükler: şablonu (CSV) indirip doldurun ya da kendi
Excel dosyanızı (.xlsx, ilk sayfa) ya da Türkçe Excel'in "CSV (virgülle ayrılmış)" kaydını yükleyin. Şablondaki `ÖRNEK` satırı
silinmeden yüklenirse reddedilir; bir satır hatalıysa hiçbiri yazılmaz, hatalı satırlar numarasıyla gösterilir. Kod silinmez
(eski kayıtlar ona bağlı kalır). Liste yüklenene kadar QR bildirimi "bölge listesi yüklenmedi" der.

**Kişi ayrılınca:** açık DÖF'ü olan operasyon yöneticisi silinmez ve rolü amirlikten alınmaz; araç DÖF'leri listeler. Devretmek için:
`docker exec -it kalkan node tools/kullanici.js sil ayse@kurum.com --devret tolga@kurum.com` (her DÖF'ün geçmişine ve denetim
kaydına eski/yeni sorumlu yazılır). Tek DÖF'ü İSG uzmanı ekrandan da devreder (DÖF → Sorumluyu değiştir).

**0.4.x'ten yükseltme:** kayıtları olan kurum dosyası ilk açılışta, kayıtlarının dayandığı (eski sürümde sabit olan) bölge ve
ekipman listesiyle açılır; denetim kaydına `katalog_gecisi` yazılır. Sonra Ayarlar'dan kendi listenizi yükleyip adları
güncelleyebilirsiniz (aynı kod = güncelleme).

## 4. HTTPS (ters vekil)

```caddy
# Caddyfile örneği
kalkan.kurum.local {
    reverse_proxy 127.0.0.1:8080
}
```

nginx'te `proxy_pass http://127.0.0.1:8080;` ile `proxy_set_header Host $host; proxy_set_header X-Forwarded-Proto https;
proxy_set_header X-Forwarded-For $remote_addr;`
satırları yeter. `APP_URL` bu adresle aynı olmalı (çerezler buna göre `Secure` olur).

## 5. BT için: veri nerede, dışarıya ne gider?

| Soru | Cevap |
|---|---|
| Veri nerede? | `/data` Docker biriminde (kalkan.db ve fotoğraflar; fotoğraflarda konum/cihaz bilgisi silinir). |
| Yedek | `docker compose exec kalkan node tools/yedek.mjs al /data/yedek` (çalışırken alınır, kendini denetler, son 14 yedek kalır), sonra sunucu dışına: `docker compose cp kalkan:/data/yedek ./yedek`. Fotoğraflar ayrı dosyadır, onları da alın: `docker compose cp kalkan:/data/foto ./foto`. Çalışan veritabanının dosyasını doğrudan kopyalamayın (`tar`, `cp`): kopya bozuk çıkabilir. |
| Geri yükleme | `docker compose stop kalkan` → `docker compose run --rm kalkan node tools/yedek.mjs geri-yukle /data/yedek/<dosya>` → `docker compose start kalkan`. Eski veri silinmez, `.eski-<zaman>` adıyla saklanır. |
| Dışarıya ne gider? | Hiçbir şey. İsteğe bağlı web kancası (`KANCA_URL`) tanımlanırsa yalnız oraya olay gönderilir (anonim ramak kala 15 dakikalık dilim sonunda toplu). |
| Kap güvenliği | Kök dosya sistemi salt okunur, Linux yetkileri kapalı, yetki yükseltme yok, bellek ve süreç sınırlı (`compose.yml`). |
| 0.6.2'ye geçerken | Anonim ramak kala bildirimleri bundan sonra kendi serisini alır (A-0001…); adlı bildirimler ve bulgular B- serisinde sürer. Var olan kayıtların numarası değişmez, göç ya da ayar yoktur. Kurumun web kancası alıcısı bildirim numarasını `B-` diye denetliyorsa `A-` de kabul edecek biçimde güncellenmeli. |
| 0.6.3'e geçerken | Anonim ramak kalanın fotoğrafları kendi serisini alır (FA-00001…); `POST /api/fotograf` artık sıralı numara değil rastgele geçici anahtar (`FG-…`) döner, sıralı numara fotoğraf kayda bağlanınca verilir. Arayüz için değişiklik yok; fotoğrafı API ile yükleyip numarasını saklayan bir kurum entegrasyonu numarayı kaydın fotoğraf listesinden okumalı. Var olan fotoğrafların numarası değişmez. DÖF termini API'de `YYYY-AA-GG` ya da `GG.AA.YYYY` ile verilebilir. |
| Güncelleme | `.env`'de `SURUM`'u yeni sürüme yazın → `docker compose pull && docker compose up -d` (internetsiz: yeni imaj arşivini `docker load`). Veri birimi korunur. |
| Claude bağlantısı (MCP) | Varsayılan **kapalı** (`MCP_ENABLED=false`). Açılırsa erişim anahtarla; ayrıntı depodaki `docs/MCP.md`. |

Ayrıntılı sunucu notları ve kurum hesabıyla giriş (OIDC): depodaki [docs/SUNUCU_KURULUMU.md](https://github.com/ysfdurak/kalkan/blob/main/docs/SUNUCU_KURULUMU.md).

## 6. Kullanıyorsanız haber verin (isteğe bağlı)

Uygulama kendiliğinden bildirim göndermez. Kurumunuzda kullanıyorsanız [bir e-posta](mailto:iletisim@ysfdurak.com?subject=Kalkan%20kurumda%20kullan%C4%B1l%C4%B1yor)
bizi sevindirir ve güvenlik güncellemelerinden haberdar olmanızı sağlar.

## 7. Lisans

PolyForm Shield 1.0.0: kişisel, okul ve kurum içi kullanım ücretsizdir ve izin gerektirmez; satış ve rakip ürün yazılı
izne bağlıdır (`LICENSE.md`).

---

## English summary

Kalkan runs on your own server with Docker; data stays in the `/data` volume on your network. Download the install kit
from [Releases](https://github.com/ysfdurak/kalkan/releases), copy `.env.ornek` to `.env` and fill in the required
settings, then `docker compose up -d` and put an HTTPS reverse proxy in front (the app listens on `127.0.0.1:8080`).
No internet needed: load the image archive with `docker load`. Each release is smoke-tested in CI in a container with
no network, a read-only root and no Linux capabilities. MCP (Claude connection) is off by default. Nothing is sent out
unless you configure it. Licence: PolyForm Shield 1.0.0 (free for personal, school and internal use).
