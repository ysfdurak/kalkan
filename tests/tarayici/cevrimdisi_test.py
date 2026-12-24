"""Bağlantı yokken QR ile bildirim (KAL-06), kurum kipinde ve gerçek tarayıcıda. Kendi sunucusunu açar.
Denenen: sayfa bir kez açıldıysa bağlantısız yeniden açılır, doldurulan bildirim bağlantı gelince bir kez gider; bağlantı
varken saklanan dosya hiç kullanılmaz (sürüm karışmaz); telefonda kişi, ekipman ya da oturum saklanmaz.
Kullanım: python3 tests/tarayici/cevrimdisi_test.py [chrome-yolu] [kapı]"""
import os
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import Error, sync_playwright

KOK = Path(__file__).resolve().parents[2]
chrome = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] else None
kapi = sys.argv[2] if len(sys.argv) > 2 else "8086"
ADRES = f"http://localhost:{kapi}/"
QR = ADRES + "#/bildir?kod=depoqr2026"
klasor = tempfile.mkdtemp(prefix="kalkan-cevrimdisi-")
ortam = {**os.environ, "DATA_DIR": klasor, "PORT": kapi, "APP_URL": ADRES, "DEMO_MODE": "false", "BILDIRIM_KODU": "depoqr2026", "DAKIKALIK_ISTEK": "5000", "KALKAN_PAROLA": "cok-gizli-parola-1"}
NODE = ["node", "--disable-warning=ExperimentalWarning"]
subprocess.run([*NODE, "tools/kullanici.js", "ekle", "ayse@firma.test", "Ayşe Koç", "amir"], cwd=KOK, env=ortam, check=True, stdout=subprocess.DEVNULL)
with sqlite3.connect(Path(klasor) / "kalkan.db") as b:
    b.execute("INSERT INTO meta (anahtar, deger) VALUES ('kurum_bolgeler', ?)", ('[{"kod":"TP","ad":"Toplama alanı","kisa":"Toplama"}]',))
sunucu = subprocess.Popen([*NODE, "server/index.js"], cwd=KOK, env=ortam, stdout=subprocess.DEVNULL)
hatalar = []


def denetle(ad, kosul, ek=""):
    print(("geçti  " if kosul else "KALDI  ") + ad + ("" if kosul else f" · {ek}"))
    if not kosul:
        hatalar.append(ad)


def kayitlar():
    with sqlite3.connect(Path(klasor) / "kalkan.db") as b:
        return b.execute("SELECT aciklama, bildiren FROM bildirim").fetchall()


try:
    for _ in range(100):
        try:
            urllib.request.urlopen(ADRES + "healthz", timeout=1).read()
            break
        except OSError:
            time.sleep(0.1)
    with sync_playwright() as p:
        t = p.chromium.launch(executable_path=chrome) if chrome else p.chromium.launch()
        b = t.new_context(viewport={"width": 390, "height": 844})
        s = b.new_page()
        s.goto(QR)
        s.wait_for_selector("main textarea")
        s.wait_for_function("() => localStorage.getItem('kalkan_bildir_formu')", timeout=15000)
        saklanan = s.evaluate("""async () => { const y = []; for (const ad of await caches.keys()) for (const i of await (await caches.open(ad)).keys()) y.push(new URL(i.url).pathname);
          return { yollar: y, depolar: await caches.keys(), form: Object.keys(JSON.parse(localStorage.getItem('kalkan_bildir_formu')).katalog) } }""")
        denetle("yalnız sayfa dosyaları saklanır, /api saklanmaz", "/app.js" in saklanan["yollar"] and not any(y.startswith("/api") for y in saklanan["yollar"]) and saklanan["depolar"] == ["kalkan-bildirim"], saklanan)
        denetle("telefonda kişi ve ekipman listesi durmaz", saklanan["form"] == ["bolgeler", "isaretler", "kategoriler", "sahneler", "siniflar"], saklanan["form"])
        # Bağlantı varken saklanan kullanılmaz: depodaki app.js bozulsa da sayfa sunucudan gelir
        s.evaluate("async () => { const d = await caches.open('kalkan-bildirim'); await d.put(new URL('app.js', location.href).href, new Response('throw 1', { headers: { 'content-type': 'text/javascript' } })); localStorage.removeItem('kalkan_bildir_formu') }")
        s.close()
        s = b.new_page()
        s.goto(QR)
        s.wait_for_selector("main textarea", timeout=8000)
        denetle("bağlantı varken sayfa her zaman sunucudan gelir", True)
        s.wait_for_function("() => localStorage.getItem('kalkan_bildir_formu')", timeout=15000)   # takım yenilendi
        s.close()
        # QR bağlantısızken okutulur
        b.set_offline(True)
        s = b.new_page()
        s.goto(QR)
        s.wait_for_selector("main textarea", timeout=15000)
        denetle("bağlantı yokken form açılır ve söylenir", "Bağlantı yok" in s.inner_text("main"), s.inner_text("main")[:200])
        s.screenshot(path=str(Path(klasor) / "cevrimdisi.png"))
        s.click(".cipler button >> nth=0")
        s.select_option("#bildir-bolge", "TP")
        s.fill("main textarea", "Koridorda yağ lekesi vardı, kaydım.")
        s.click("button[type=submit]")
        s.wait_for_selector("text=telefonda saklandı", timeout=8000)
        denetle("bağlantısızken hiçbir kayıt sunucuya gitmedi", kayitlar() == [])
        b.set_offline(False)
        s.wait_for_selector(".takip-kod", timeout=15000)
        denetle("bağlantı gelince bir kez ve anonim gider", kayitlar() == [("Koridorda yağ lekesi vardı, kaydım.", None)], kayitlar())
        s.goto("about:blank")
        # Başka ekran çevrimdışı açılmaz: eski veri gösterilmez, nedeni yazar
        b.set_offline(True)
        s.goto(ADRES + "#/giris")
        s.wait_for_selector(".form-hata", timeout=15000)
        denetle("öteki ekranlar bağlantı ister", "ulaşılamıyor" in s.inner_text("main"), s.inner_text("main")[:200])
        # Hiç açılmamış telefonda yapacak bir şey yok (belgede yazar): tarayıcının kendi iletisi
        b2 = t.new_context(offline=True)
        try:
            b2.new_page().goto(QR)
            denetle("hiç açılmamış telefonda sayfa gelmez", False)
        except Error:
            denetle("hiç açılmamış telefonda sayfa gelmez", True)
        t.close()
finally:
    sunucu.terminate()
    sunucu.wait(10)
print("ekran görüntüsü:", Path(klasor) / "cevrimdisi.png")
sys.exit(1 if hatalar else 0)
