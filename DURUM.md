# Durum

Bu tablo projenin şu anki gerçek durumudur; ayrıntı `docs/` altındaki proje rehberindedir.
Her sürümde ya da doğrulamada güncellenir; `tools/durum-kontrol.mjs` CI'da tutarlılığını denetler (şablon: ysfdurak.com/sablonlar/durum).

| Alan | Değer |
|---|---|
| **Sürüm** | 0.2.0 |
| **Son doğrulama** | 2026-12-02 · kıyas: Fine-Kinney 216 birleşim yayımlanmış tabloyla (R = 400 düzeltildi); kontrol hiyerarşisi; axe 0 ihlal; 34 test + duman testi (docs/KIYAS.md) |
| **Test** | `npm test` (kurallar, önlem zorunluluğu, depolama) |
| **Demo** | https://kalkan.ysfdurak.com |
| **Yayın** | VPS, Docker Compose + Caddy (ters vekil); elle `docker compose up -d` |
| **Bilinen sınır** | Eşikler ve kontrol periyotları varsayılandır; İSG uzmanıyla teyit edilmeli. |
| **Sonraki adım** | Pilot bitiş ölçütleri (docs/PROJE_REHBERI.md §9): 14 gün kararlılık, İSG uzmanı onayı, Android'de bildirim (kullanıcı). |

Commit bilgisi bilerek bu tabloda yok: belge kendi commit'ini yazamaz; doğrulanan commit, CI çalıştırmasının özetinde görünür.
