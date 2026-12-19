"""Ortak cihaz (karar 19 Aralık 2026, C): QR adresinde `?ortak=1` olan cihazda takip kodu saklanmaz, yalnız gönderince
ekranda bir kez görünür; kod tarayıcı geçmişine (adres) de yazılmaz. Kişisel telefonda liste eskisi gibi durur.
Kurum kipinde kendi sunucusunu açar. Kullanım: python3 tests/tarayici/ortak_cihaz_test.py [chrome-yolu] [kapı]"""
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

KOK = Path(__file__).resolve().parents[2]
chrome = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] else None
kapi = sys.argv[2] if len(sys.argv) > 2 else "8086"
ADRES = f"http://localhost:{kapi}/"
klasor = tempfile.mkdtemp(prefix="kalkan-ortak-")
ortam = {**os.environ, "DATA_DIR": klasor, "PORT": kapi, "APP_URL": ADRES, "DEMO_MODE": "false", "BILDIRIM_KODU": "depoqr2026",
         "DAKIKALIK_ISTEK": "5000"}
NODE = ["node", "--disable-warning=ExperimentalWarning"]
subprocess.run([*NODE, "tools/kullanici.js", "ekle", "elif@firma.test", "Elif Şahin", "uzman"], cwd=KOK, env={**ortam, "KALKAN_PAROLA": "cok-gizli-parola-1"}, check=True, stdout=subprocess.DEVNULL)
with sqlite3.connect(Path(klasor) / "kalkan.db") as _b:
    _b.execute("INSERT INTO meta (anahtar, deger) VALUES ('kurum_bolgeler', ?)", ('[{"kod":"TP","ad":"Toplama alanı","kisa":"Toplama"}]',))
sunucu = subprocess.Popen([*NODE, "server/index.js"], cwd=KOK, env=ortam, stdout=subprocess.DEVNULL)
hatalar = []


def denetle(ad, kosul, ek=""):
    print(("geçti  " if kosul else "KALDI  ") + ad + ("" if kosul else f" · {ek}"))
    if not kosul:
        hatalar.append(ad)


def gonder(s, yol, metin):
    s.goto("about:blank")
    s.goto(ADRES + yol)
    s.wait_for_selector("main textarea")
    s.locator("main .cipler[aria-label='Ne oldu?'] button").first.click()
    s.select_option("#bildir-bolge", "TP")
    s.fill("main textarea", metin)
    s.get_by_role("button", name="Gönder", exact=True).click()
    s.wait_for_selector("main .takip-kod")
    return s.inner_text("main .takip-kod").strip()


def liste(s):
    return s.evaluate("() => localStorage.getItem('kalkan_takiplerim')")


try:
    for _ in range(50):
        try:
            urllib.request.urlopen(ADRES + "healthz")
            break
        except OSError:
            time.sleep(0.1)
    with sync_playwright() as p:
        t = p.chromium.launch(executable_path=chrome) if chrome else p.chromium.launch()
        # Kişisel telefon: kod saklanır (eski davranış korunur)
        k = t.new_context(viewport={"width": 390, "height": 844}).new_page()
        k.set_default_timeout(8000)
        k.on("pageerror", lambda e: hatalar.append(f"sayfa hatası: {e}"))
        kod1 = gonder(k, "#/bildir?kod=depoqr2026", "Kişisel telefondan: forklift korna çalmadı.")
        denetle("kişisel telefonda kod saklanır", kod1 in (liste(k) or ""), liste(k))

        # Önce kişisel kipte kod birikmiş bir tablet, sonra ortak QR'la açılıyor
        o = t.new_context(viewport={"width": 1280, "height": 800}).new_page()
        o.set_default_timeout(8000)
        o.on("pageerror", lambda e: hatalar.append(f"sayfa hatası (ortak): {e}"))
        eski = gonder(o, "#/bildir?kod=depoqr2026", "Tablet ortak olmadan önce: palet düştü.")
        denetle("ortak işaretinden önce kod saklanmıştı", eski in (liste(o) or ""))
        kod2 = gonder(o, "#/bildir?kod=depoqr2026&ortak=1", "Ortak tabletten: rampa kenarı ıslak.")
        denetle("ortak cihazda kod gönderince ekranda bir kez görünür", len(kod2) == 8, kod2)
        denetle("ortak cihazda uyarı yazar", "ortak bir cihaz" in o.inner_text("main"), o.inner_text("main")[:300])
        denetle("ortak cihazda kod saklanmaz, eski liste de silinir", liste(o) is None, liste(o))
        o.get_by_role("button", name="Durumuna bak").click()
        o.wait_for_selector("text=İnceleme bekliyor")
        denetle("'Durumuna bak' kodu adrese yazmaz", kod2 not in o.url, o.url)
        # Sonraki kişi (amir dahil) takip ekranını açar: kod listesi yok
        o.goto("about:blank")
        o.goto(ADRES + "#/takip")
        o.wait_for_selector("main input")
        metin = o.inner_text("main")
        denetle("sonraki kişi önceki kodları görmez", kod2 not in metin and eski not in metin and "Bu telefondan gönderdiklerin" not in metin, metin[:400])
        denetle("takip alanı boş açılır", o.input_value("main input") == "")
        # İşaret adreste olmasa da kalır
        kod3 = gonder(o, "#/bildir?kod=depoqr2026", "Ortak tabletten ikinci: kablo yerde.")
        denetle("işaret adres olmadan da kalır", liste(o) is None and len(kod3) == 8, liste(o))
        t.close()
finally:
    sunucu.terminate()
    sunucu.wait()
    shutil.rmtree(klasor, ignore_errors=True)
if hatalar:
    print("\n".join(hatalar))
    sys.exit(1)
print("Ortak cihaz testi geçti.")
