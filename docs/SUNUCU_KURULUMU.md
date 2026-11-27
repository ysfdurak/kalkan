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

**QR bağlantısı:** `https://kalkan.firma.local/#/bildir?kod=<BILDIRIM_KODU>`. Bölge başına ayrı QR basmak isterseniz aynı bağlantı yeterli; bölge formda seçilir.

**Fotoğraflar** `/data/foto/` altındadır. Konum ve cihaz bilgisi (EXIF, PNG metin parçaları) diske yazılmadan önce silinir. Bağlanmamış yüklemeler 1 gün, kapanmış kayıtların fotoğrafları `FOTO_SAKLAMA_GUN` (varsayılan 730) gün sonra silinir.

**Yedek:** `kalkan.db` ve `foto/` klasörü. ysfdurak.com ortak yedek betiğinde birim adı `kalkan_kalkan-data`.

**KVKK:** Fotoğrafta yüz ve plaka olabilir; bildirim anonim olabilir ama amir ve uzman adları kayıtlıdır. Aydınlatma metni ve saklama süresi kurumun KVKK sorumlusuyla belirlenmelidir.
