# Durum

Bu tablo projenin şu anki gerçek durumudur; ayrıntı `docs/` altındaki proje rehberindedir.
Her sürümde ya da doğrulamada güncellenir; `tools/durum-kontrol.mjs` CI'da tutarlılığını denetler (şablon: ysfdurak.com/sablonlar/durum).

| Alan | Değer |
|---|---|
| **Sürüm** | 0.3.2. 0.3.2: güvenlik (giriş sınırı eşzamanlı denemeleri de sayar, kurum girişi yalnız başlatıldığı tarayıcıda tamamlanır), anonim bildirim ve kanıt kuralları, risk puanı boş başlar. 0.3.1: kurum kurulumunda "Geri bildirim ver" (adres ve kapatma ortamdan), arayüz dosyaları genel istek sınırına girmez |
| **Son doğrulama** | 2026-12-17 · 0.3.2: npm test; 0.3.1 koduyla üretilen kurum verisi yeni sürümle açıldı (satır kaybı yok, bütünlük tamam) · önceki: 2026-12-15 · kurum kurulumunda "Geri bildirim ver" (ağ isteği yok; KALKAN_GERI_BILDIRIM_ADRES / =kapali): npm test (tests/geri-bildirim.test.js dahil), kurum kipinde yerel sunucu ve gerçek Chromium (kurum adresi, kapalı; dış istek ve sayfa hatası yok) · önceki: 2026-12-04 · kullanıcı gibi deneyen ajan bulguları düzeltildi (Türkçe bağlantı iletisi), ajan 0 bulgu |
| **Test** | `npm test` (kurallar, önlem zorunluluğu, depolama) |
| **Demo** | https://kalkan.ysfdurak.com |
| **Yayın** | VPS, Docker Compose + Caddy (ters vekil); elle `docker compose up -d` |
| **Bilinen sınır** | Eşikler ve kontrol periyotları varsayılandır; İSG uzmanıyla teyit edilmeli. |
| **Sonraki adım** | 0.3.0'ı pilot bitince (16 Aralık kararlılık kontrolünden sonra) yayına al; kurum girişi için BT'den OIDC kaydı (docs/SUNUCU_KURULUMU.md → Kuruma hazır paket). Pilot ölçütleri (docs/PROJE_REHBERI.md §9) sürüyor. |

Commit bilgisi bilerek bu tabloda yok: belge kendi commit'ini yazamaz; doğrulanan commit, CI çalıştırmasının özetinde görünür.
