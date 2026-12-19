# Kalkan MCP kapısı

Kalkan'ın okuma işleri Claude gibi MCP istemcilerine `/mcp` adresinden açılır. Araçların hepsi **salt okumadır**: puan değiştirmek, DÖF kapatmak ve bildirimi riske bağlamak İSG uzmanının arayüzden yapacağı işlerdir; bir yapay zekâ asistanına bırakılmaz.

Demoda araçlar her gün yeniden üretilen ortak vitrin alanını okur (sentetik). Kurum kurulumunda kurumun risk kaydını okur; bildiren adları hiçbir araçta dönmez.

## Bağlantı

`.env`: `MCP_ENABLED=true` ve `MCP_ANAHTARLARI=<kullanıcı e-postası>=<openssl rand -hex 32>`.

**Anahtar kişiye bağlıdır.** Araçlar anahtar sahibinin rolüyle okur, arayüzdeki kuralın aynısı: amir yalnız kendine atanan DÖF'ü görür; anonim ramak kalanın saatini yalnız İSG uzmanı tam görür. Çalışan rolündeki kişiye bağlı anahtar 403 alır; kullanıcı silinince anahtarı da çalışmaz. Kurum kurulumunda bağsız anahtarla sunucu başlamaz; demoda bağsız anahtar vitrin verisini müdür gözüyle okur, kişi koduyla bağlanabilir (`K-SKARA=<anahtar>`). (19 Aralık 2026 MCP turu: önceden MCP her zaman müdür kapsamındaydı.)

- Claude (özel bağlayıcı): adres `https://kalkan.ysfdurak.com/mcp/<anahtar>`
- Başlıkla: `Authorization: Bearer <anahtar>` ve adres `https://kalkan.ysfdurak.com/mcp`

## Araçlar

| Araç | Ne döner |
| --- | --- |
| `pano_ozeti` | Sayılar (esaslı risk, geciken DÖF, kontrol sorunları, son 30 gün ramak kala), en yüksek riskler, aylık eğilim |
| `risk_kaydi` | Bütün riskler puana göre: bölge, tehlike, O/F/Ş, R, sınıf, açık DÖF, öneri sayısı |
| `risk_detayi` | Tek risk: puan geçmişi (gerekçe, kanıt, onaylayan), bağlı bildirimler, DÖF'ler, kontroller, öneriler |
| `oneri_kuyrugu` | Kanıt yüzünden gözden geçirilmesi gereken riskler ve nedenleri |
| `dof_listesi` | DÖF'ler: sorumlu, termin, durum, gecikme, 30. gün durumu (isteğe bağlı durum süzgeci) |
| `dof_detayi` | Tek DÖF'ün olayları, fotoğraf kanıtları, kaynak bildirimi |
| `kontrol_durumu` | Periyodik kontroller, sorunlular önce |
| `bildirimler` | Ramak kala ve bulgular (tür, durum, bölge, risk süzgeçleri; kişi adı yok; anonim ramak kalanın saati 15 dakikaya yuvarlanır, `saatYaklasik: true`; anonim ramak kala kendi numara serisindedir (A-0001…), adlılar B-; liste görünen saate göre sıralıdır) |

## Örnek sorular

- "Bu hafta depo müdürü olarak neye karar vermem gerekiyor?"
- "R-01 neden 270'ten 540'a çıktı, kim onayladı?"
- "Termini geçen DÖF'ler kimin üzerinde?"
- "Süresi geçen kontroller hangi riskleri etkiliyor?"
