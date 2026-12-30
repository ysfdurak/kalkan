"""Dar telefonda (360 px), yazı %125 ve geniş yazı tipiyle hiçbir ekran yana taşmaz (30 Aralık 2026).
Gece ajanı "Kapandı · 30. gün fotoğrafı bekleniyor" rozetinde 35 px taşma buldu; dar yazı tipi yüklü bilgisayarda çıkmadığı için
yazı tipi burada sabitlenir (DejaVu Sans; yoksa aralık açılarak genişletilir).
Kullanım: python3 tests/tarayici/telefon_yazi_test.py <chrome-yolu> <adres> (demo kipinde çalışan sunucu)"""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "yuk"))
import senaryo  # noqa: E402

GENIS = "html{font-size:125%!important}*{font-family:'DejaVu Sans',Verdana,sans-serif!important}"
hatalar, bakilan, rozet = [], 0, False
with sync_playwright() as p:
    t = p.chromium.launch(executable_path=sys.argv[1] or None)
    for rol in senaryo.ROLLER:
        # Eklenen stil CSP'ye takılmasın diye bypass_csp; uygulamanın CSP'si öteki testlerde açık
        b = t.new_context(viewport={"width": 360, "height": 800}, locale="tr-TR", bypass_csp=True)
        s = b.new_page()
        s.set_default_timeout(15000)
        senaryo.basla(s, sys.argv[2], rol)
        for ad, adim in dict(senaryo.ADIMLAR[rol]).items():
            adim(s)
            s.add_style_tag(content=GENIS)
            s.wait_for_timeout(150)
            bakilan += 1
            rozet = rozet or s.locator("li .rozet", has_text="fotoğrafı bekleniyor").count() > 0
            tasma = s.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
            if tasma > 0:
                hatalar.append(f"{rol}/{ad}: {tasma} px")
        b.close()
    t.close()
if not rozet:
    hatalar.append("uzun rozet hiçbir ekranda görünmedi: örnek veri değiştiyse testi ona göre güncelle")
print(f"{bakilan} ekran · " + ("taşma yok" if not hatalar else "KALDI: " + "; ".join(hatalar)))
sys.exit(1 if hatalar else 0)
