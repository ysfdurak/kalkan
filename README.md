# Kalkan

**Yaşayan İSG risk değerlendirmesi.** Risk değerlendirmesi kanunen yapılır ama çoğu zaman imzalanıp dolaba konur. Kalkan'da sahadan gelen her ramak kala bildirimi, saha turu fotoğrafı ve süresi geçen periyodik kontrol, risk kaydına kanıt olarak bağlanır. Puanı İSG uzmanı değiştirir; her değişikliğin arkasında kanıt, tarih ve onaylayan durur.

Demo, kurgusal Yıldız Ev & Yaşam deposunun son 12 ayının **sentetik** verisiyle açılır. Ticari olmayan bir portföy projesidir. Arayüz Türkçedir.

> Kalkan bir İSG uzmanının yerine geçmez. Puanı uzman verir; Kalkan kanıtı toplar, süreyi sayar ve neyin değiştiğini gösterir.

![İSG uzmanının masası](docs/ekranlar/uzman-masaustu.png)

## Ne yapar

- **Ramak kala, 30 saniyede:** Çalışan QR'dan açar, ne olduğunu ve nerede olduğunu (plana dokunarak) seçer, fotoğraf ekler. İsterse adını yazmaz; takip koduyla ne olduğunu görür.
- **Saha turu:** Vardiya amiri bulguyu İSG ya da 5S olarak etiketler. İSG bulgusu risk kaydına, 5S bulgusu bölgenin düzen göstergesine gider.
- **Yaşayan risk kaydı (Fine-Kinney):** R = O × F × Ş. Kanıt geldiğinde Kalkan "gözden geçir" önerisi üretir: riske bağlanan her ramak kala (Risk Değerlendirmesi Yönetmeliği md. 12(2)(ç)), süresi geçen ya da uygunsuz kontrol, geri gelen DÖF. Son 90 günde 3 ramak kala ayrıca "olasılığı yükselt" eğilim uyarısı verir (Kalkan'ın eşiği, mevzuat değil). "Tolerans gösterilemez" riske uzun terminli DÖF açılırsa uyarı çıkar ve gerekçe istenir. Puanı yalnız uzman değiştirir; **puan düşürmek doğrulanmış bir DÖF'e ya da kanıtlı yeni bir önleme bağlı olmalıdır.** Aynı DÖF bir kez ve kapanışından sonraki 90 gün içinde dayanak olur; riskin dayandığı kontrol uygunsuzken ya da süresi geçmişken puan düşmez.
- **Bağlantısız bildirim (0.3.0):** Saha ağı koparsa bildirim (fotoğrafıyla) telefonda bekler, bağlantı gelince bir kez gönderilir; saat yazıldığı an olarak kaydedilir.
- **Kuruma hazır (0.3.0):** Kurum hesabıyla giriş (OIDC: Entra ID, Google Workspace, Keycloak; gruptan rol), risk kaydı ve DÖF'ü Excel'e aktarma, olayları kurumun sistemine gönderen web kancası, yedek aracı. 500 kullanıcılık yük testiyle ölçüldü (docs/SUNUCU_KURULUMU.md → Kuruma hazır paket).
- **Kontrol hiyerarşisi (0.2.0):** Her DÖF ortadan kaldırma, ikame, mühendislik, idari ya da KKD olarak işaretlenir. Yüksek risk yalnız talimat ya da KKD ile düşürülürse Kalkan uyarır (6331 md. 5, ISO 45001 8.1.2).
- **DÖF ve doğrulama:** "Yapıldı" demek DÖF'ü kapatmaz. Amir "sonra" fotoğrafıyla doğrulamaya gönderir, uzman onaylar ya da gerekçeyle geri çevirir; 30. gün kalıcılık fotoğrafı istenir. Kapanan işin konusu 30 gün içinde yeniden bildirilirse DÖF kendiliğinden yeniden açılır.
- **Periyodik kontroller:** Raf, kaldırma ekipmanı, yangın söndürücü, elektrik tesisatı. Süresi geçen ya da uygunsuz kontrol, ona dayanan riskleri gözden geçirme kuyruğuna alır.
- **Risk haritası ve pano:** Bölgeler en yüksek riskin sınıfına göre renkli; müdür için "bu hafta karar gerektirenler" tek cümle.
- **Denetim kaydı:** Kim, ne zaman, neyi değiştirdi. Yalnız eklenir.
- **MCP:** Claude risk kaydını, öneri kuyruğunu, DÖF'leri ve kontrolleri okuyabilir (salt okuma).

## Yapı

```
src/cekirdek/  katalog (bölge, risk, kontrol türü, kişi, ayarlar) · kurallar (puan, DÖF durum makinesi, öneriler) · üretici (hikâyeli sentetik veri)
server/        servis (rol denetimi + iş akışı) ─┬─ web kapısı  /api  ─▶ arayüz (web/)
                                                 └─ MCP kapısı  /mcp  ─▶ Claude ve diğer MCP istemcileri (salt okuma)
               store (SQLite, alan başına bir dosya) · alanlar (demo alanları, vitrin) · foto (EXIF temizliği)
```

## Kendi bilgisayarında dene

Node.js 22.13 ya da üstü gerekir.

```bash
npm install
npm run start:dev      # http://localhost:8080 → "Deneme alanını aç"
npm test               # kurallar, sentetik veri, API, MCP
```

Kurum kurulumu (gerçek veri, giriş, fotoğraf): [docs/SUNUCU_KURULUMU.md](docs/SUNUCU_KURULUMU.md). MCP: [docs/MCP.md](docs/MCP.md).

## Belgeler

- [Proje rehberi](docs/PROJE_REHBERI.md): kararlar, mimari, kod turu, testler, mülakat soruları (yaşayan rehber)
- [Sunucu kurulumu](docs/SUNUCU_KURULUMU.md): kalkan.ysfdurak.com ve kurum içi kurulum

## Doğrulanacaklar

Fine-Kinney sınıf sınırları, kontrol periyotları ve yasal süreler Türkiye'de yaygın kullanılan değerlerdir; `src/cekirdek/katalog.js` içinde kaynak notuyla durur. Gerçek kullanımdan önce bir İSG uzmanı ve iş yerinin kendi risk değerlendirmesi esas alınmalıdır.

## Lisans

Bu proje [PolyForm Shield 1.0.0](LICENSE.md) lisansıyla yayınlanır. Kaynak kodu açıktır, ancak resmi anlamda bir "açık kaynak" lisansı değildir. Katalog verisi, sentetik veri senaryosu ve sahne görselleri de aynı lisansa tabidir.

- **Serbest:** Kişiler, okullar ve şirketler kendi işlerinde ücretsiz kullanabilir, değiştirebilir ve kendi bilgisayarlarına ya da sunucularına kurabilir. İzin almak gerekmez.
- **Yazılı izin gerekir:** Yazılımı satmak, adını değiştirip ürün gibi sunmak ya da bununla (ücretsiz olsa bile) rakip bir ürün veya hizmet sunmak.
- **Garanti yok:** Yazılım olduğu gibi sunulur. Bağlayıcı olan İngilizce lisans metnidir.
- Üçüncü taraf bileşenler kendi lisanslarına tabidir.

Kurumunuzda kullanıyorsanız haber verirseniz sevinirim: kurulumda yardımcı olabilir, kurumunuza özel ihtiyaçları birlikte değerlendirebiliriz. Kurum içi kurulum için [docs/SUNUCU_KURULUMU.md](docs/SUNUCU_KURULUMU.md) yeterlidir (`DEMO_MODE=false`). İletişim: iletisim@ysfdurak.com

### License (English)

Released under [PolyForm Shield 1.0.0](LICENSE.md). The source is available, but this is not an OSI "open source" licence. The catalogue data, synthetic data scenario and scene illustrations are covered by the same licence.

- **Free:** individuals, schools and companies may use it in their own work, change it and run it on their own computers or servers. No permission needed.
- **Needs written permission:** selling it, rebranding it as a product, or providing a product or service that competes with it (even free of charge).
- **No warranty:** provided as is. The English licence text is binding.
- Third-party components keep their own licences.

Using it in your organisation? I'd be glad to hear from you: I can help with setup and look at your organisation's needs together. Contact: contact@ysfdurak.com
