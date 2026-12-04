# Durum

Bu tablo projenin şu anki gerçek durumudur; ayrıntı `docs/` altındaki proje rehberindedir.
Her sürümde ya da doğrulamada güncellenir; `tools/durum-kontrol.mjs` CI'da tutarlılığını denetler (şablon: ysfdurak.com/sablonlar/durum).

| Alan | Değer |
|---|---|
| **Sürüm** | 0.3.0 (canlıda 0.2.0; pilot bitince yayınlanır) |
| **Son doğrulama** | 2026-12-04 · kullanıcı gibi deneyen ajan bulguları düzeltildi (Türkçe bağlantı iletisi), ajan 0 bulgu · önceki: kurum paketi: OIDC (sahte sağlayıcı + tarayıcıda uçtan uca), Excel'e aktarma, web kancası, yedek ve 0.2.0 → 0.3.0 geçiş testi; yük testi 500 kullanıcı p95 6 ms, 171/384 MB, hata 0 (100 eşzamanlı alanda bulunan 500 hatası düzeltildi); bağlantısız bildirim; 44 test + duman testi |
| **Test** | `npm test` (kurallar, önlem zorunluluğu, depolama) |
| **Demo** | https://kalkan.ysfdurak.com |
| **Yayın** | VPS, Docker Compose + Caddy (ters vekil); elle `docker compose up -d` |
| **Bilinen sınır** | Eşikler ve kontrol periyotları varsayılandır; İSG uzmanıyla teyit edilmeli. |
| **Sonraki adım** | 0.3.0'ı pilot bitince (16 Aralık kararlılık kontrolünden sonra) yayına al; kurum girişi için BT'den OIDC kaydı (docs/SUNUCU_KURULUMU.md → Kuruma hazır paket). Pilot ölçütleri (docs/PROJE_REHBERI.md §9) sürüyor. |

Commit bilgisi bilerek bu tabloda yok: belge kendi commit'ini yazamaz; doğrulanan commit, CI çalıştırmasının özetinde görünür.
