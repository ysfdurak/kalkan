"""Hesap kilidi (ek karar 19 Aralık 2026): İSG uzmanı Ayarlar'da kilitli hesapları görür ve kilidi açar; açma denetim
kaydına yazılır. 1280 ve 390 px'te yana taşma, "undefined" ve sayfa hatası olmamalı.
Kurum kipinde kendi sunucusunu açar. Kullanım: python3 tests/tarayici/kilit_test.py [chrome-yolu] [kapı]"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

KOK = Path(__file__).resolve().parents[2]
chrome = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] else None
kapi = sys.argv[2] if len(sys.argv) > 2 else "8087"
ADRES = f"http://localhost:{kapi}/"
PAROLA = "cok-gizli-parola-1"
UZUN = "vardiya.amiri.cok.uzun.bir.eposta.adresi.ornegi@depo-yildiz-ev-yasam.firma.test"
klasor = tempfile.mkdtemp(prefix="kalkan-kilit-")
ortam = {**os.environ, "DATA_DIR": klasor, "PORT": kapi, "APP_URL": ADRES, "DEMO_MODE": "false", "BILDIRIM_KODU": "depoqr2026",
         "DAKIKALIK_ISTEK": "5000"}
NODE = ["node", "--disable-warning=ExperimentalWarning"]
for eposta, ad, rol in [("elif@firma.test", "Elif Şahin", "uzman"), (UZUN, "Ayşe Koç", "amir")]:
    subprocess.run([*NODE, "tools/kullanici.js", "ekle", eposta, ad, rol], cwd=KOK, env={**ortam, "KALKAN_PAROLA": PAROLA}, check=True, stdout=subprocess.DEVNULL)
sunucu = subprocess.Popen([*NODE, "server/index.js"], cwd=KOK, env=ortam, stdout=subprocess.DEVNULL)
hatalar = []


def denetle(ad, kosul, ek=""):
    print(("geçti  " if kosul else "KALDI  ") + ad + ("" if kosul else f" · {ek}"))
    if not kosul:
        hatalar.append(ad)


def giris_dene(eposta, parola):
    istek = urllib.request.Request(ADRES + "api/giris", data=json.dumps({"eposta": eposta, "parola": parola}).encode(), headers={"content-type": "application/json"})
    try:
        return urllib.request.urlopen(istek).status
    except urllib.error.HTTPError as h:
        return h.code


def tasma(s):
    return s.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")


try:
    for _ in range(50):
        try:
            urllib.request.urlopen(ADRES + "healthz")
            break
        except OSError:
            time.sleep(0.1)
    for i in range(10):
        giris_dene(UZUN, f"yanlis{i}")
    denetle("10 yanlıştan sonra hesap kilitli", giris_dene(UZUN, PAROLA) == 429)
    with sync_playwright() as p:
        t = p.chromium.launch(executable_path=chrome) if chrome else p.chromium.launch()
        for genislik, yukseklik in [(1280, 800), (390, 844)]:
            s = t.new_context(viewport={"width": genislik, "height": yukseklik}).new_page()
            s.set_default_timeout(8000)
            s.on("pageerror", lambda e: hatalar.append(f"sayfa hatası ({genislik}): {e}"))
            s.goto(ADRES)
            s.fill("input[type=email]", "elif@firma.test")
            s.fill("input[type=password]", PAROLA)
            s.get_by_role("button", name="Giriş yap").click()
            s.wait_for_selector("nav >> text=Ayarlar")
            s.goto(ADRES + "#/ayarlar")
            s.wait_for_selector("h2:has-text('Kilitli hesaplar')")
            kart = s.locator("section.kart", has=s.locator("h2:has-text('Kilitli hesaplar')"))
            metin = kart.inner_text()
            if genislik == 1280:
                denetle("kilitli hesap listede", "Ayşe Koç" in metin and UZUN in metin and "Operasyon yöneticisi" in metin, metin[:300])
            denetle(f"{genislik} px: undefined yok", "undefined" not in s.inner_text("main"))
            denetle(f"{genislik} px: yana taşma yok", tasma(s) <= 0, tasma(s))
            s.screenshot(path=str(Path(klasor).parent / f"kalkan-kilit-{genislik}.png"), full_page=False)
            if genislik == 390:
                kart.get_by_role("button", name="Kilidi aç").click()
                s.wait_for_selector("text=Şu an kilitli hesap yok.")
                denetle("kilit açılınca liste boşalır", True)
                s.goto(ADRES + "#/denetim")
                s.wait_for_selector("text=Hesap kilidi açıldı")
                denetle("denetim ekranında 'Hesap kilidi açıldı'", "İSG uzmanınca açıldı" in s.inner_text("main"))
                denetle("390 px denetim: yana taşma yok", tasma(s) <= 0, tasma(s))
        t.close()
    denetle("açılan hesap doğru parolayla girer", giris_dene(UZUN, PAROLA) == 200)
finally:
    sunucu.terminate()
    sunucu.wait()
    shutil.rmtree(klasor, ignore_errors=True)
if hatalar:
    print("\n".join(hatalar))
    sys.exit(1)
print("Hesap kilidi testi geçti.")
