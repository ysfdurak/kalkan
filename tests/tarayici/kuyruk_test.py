"""Bekleyen bildirim kuyruğu, kurum kipinde ve gerçek tarayıcıda (tarama 18 yeniden denetim, N6): yazılan metin, sunucu
kaydedene kadar telefondan silinmez ve başkasının adıyla gitmez. Kendi sunucusunu açar.
Kullanım: python3 tests/tarayici/kuyruk_test.py [chrome-yolu] [kapı]"""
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
kapi = sys.argv[2] if len(sys.argv) > 2 else "8085"
ADRES, PAROLA = f"http://localhost:{kapi}/", "cok-gizli-parola-1"
klasor = tempfile.mkdtemp(prefix="kalkan-kuyruk-")
ortam = {**os.environ, "DATA_DIR": klasor, "PORT": kapi, "APP_URL": ADRES, "DEMO_MODE": "false", "BILDIRIM_KODU": "depoqr2026",
         "SAATLIK_BILDIRIM": "2", "DAKIKALIK_ISTEK": "5000", "KALKAN_PAROLA": PAROLA}
NODE = ["node", "--disable-warning=ExperimentalWarning"]
for eposta, ad, rol in [("ayse@firma.test", "Ayşe Koç", "amir"), ("murat@firma.test", "Murat Özkan", "amir")]:
    subprocess.run([*NODE, "tools/kullanici.js", "ekle", eposta, ad, rol], cwd=KOK, env=ortam, check=True, stdout=subprocess.DEVNULL)
# Kurumun bölge listesi (18 Aralık 2026'dan beri kurum boş katalogla açılır; liste Ayarlar'dan içe aktarılır).
with sqlite3.connect(Path(klasor) / "kalkan.db") as _b:
    _b.execute("INSERT INTO meta (anahtar, deger) VALUES ('kurum_bolgeler', ?)", ('[{"kod":"TP","ad":"Toplama alanı","kisa":"Toplama"}]',))
sunucu = subprocess.Popen([*NODE, "server/index.js"], cwd=KOK, env=ortam, stdout=subprocess.DEVNULL)
hatalar = []


def vt(sql, *p):
    with sqlite3.connect(Path(klasor) / "kalkan.db") as b:
        return b.execute(sql, p).fetchall()


def denetle(ad, kosul, ek=""):
    print(("geçti  " if kosul else "KALDI  ") + ad + ("" if kosul else f" · {ek}"))
    if not kosul:
        hatalar.append(ad)


def kuyruk(s):
    return s.evaluate("() => new Promise(ok => { const a = indexedDB.open('kalkan-kuyruk', 1); a.onupgradeneeded = () => a.result.createObjectStore('bildirim', {keyPath: 'istemciId'}); a.onsuccess = () => { const r = a.result.transaction('bildirim').objectStore('bildirim').getAll(); r.onsuccess = () => { a.result.close(); ok(r.result.map(k => k.govde.aciklama)) } } })")


def giris(s, eposta):
    s.context.clear_cookies()
    s.goto("about:blank")
    s.goto(ADRES + "#/")
    s.fill("input[type=email]", eposta)
    s.fill("input[type=password]", PAROLA)
    s.click("button[type=submit]")
    s.wait_for_selector("text=Sana atanmış faaliyetler")


def yaz(s, metin, yol="#/bildir", foto=None, cevrimdisi=True):
    s.goto("about:blank")   # aynı adrese gitmek sayfayı yenilemez
    s.goto(ADRES + yol)
    s.wait_for_selector("main textarea")
    s.locator("main .cipler[aria-label='Ne oldu?'] button").first.click()
    s.select_option("#bildir-bolge", "TP")
    s.fill("main textarea", metin)
    if foto:
        s.set_input_files("main input[type=file]", foto)
    if cevrimdisi:
        s.context.set_offline(True)
    s.get_by_role("button", name="Gönder", exact=True).click()


def gelsin(s):
    s.context.set_offline(False)
    s.evaluate("() => dispatchEvent(new Event('online'))")
    s.wait_for_timeout(900)


try:
    for _ in range(50):
        try:
            urllib.request.urlopen(ADRES + "healthz")
            break
        except OSError:
            time.sleep(0.1)
    with sync_playwright() as p:
        t = p.chromium.launch(executable_path=chrome) if chrome else p.chromium.launch()
        s = t.new_context(viewport={"width": 390, "height": 844}).new_page()
        s.set_default_timeout(8000)
        s.on("pageerror", lambda e: hatalar.append(f"sayfa hatası: {e}"))

        giris(s, "ayse@firma.test")
        yaz(s, "Ayşe bulgusu: rafta gevşek pim.")
        s.wait_for_selector("text=telefonda saklandı")
        s.context.clear_cookies(name="kalkan_oturum")
        gelsin(s)
        denetle("a) oturum dolunca metin telefonda kalır", kuyruk(s) == ["Ayşe bulgusu: rafta gevşek pim."], kuyruk(s))
        denetle("a) şerit kimin giriş yapacağını söyler", "Ayşe Koç giriş yapınca" in s.inner_text("#bekleyen-serit"), s.inner_text("#bekleyen-serit"))
        giris(s, "murat@firma.test")
        s.wait_for_timeout(900)
        denetle("c) başka amir girince onun adıyla gitmez", vt("SELECT count(*) FROM bildirim")[0][0] == 0 and len(kuyruk(s)) == 1, vt("SELECT bildiren FROM bildirim"))
        giris(s, "ayse@firma.test")
        s.wait_for_timeout(900)
        denetle("a) yazan girince kendi adıyla gider", vt("SELECT bildiren FROM bildirim") == [("ayse@firma.test",)] and not kuyruk(s), vt("SELECT bildiren FROM bildirim"))

        bozuk = {"name": "ekran.jpg", "mimeType": "image/jpeg", "buffer": b"jpeg olmayan bir dosya icerigi"}
        yaz(s, "Bozuk fotoğraflı bulgu metni.", foto=bozuk)
        s.wait_for_selector("text=telefonda saklandı")
        gelsin(s)
        denetle("b) fotoğraf reddedilince metin yine kaydedilir", vt("SELECT count(*) FROM bildirim WHERE aciklama LIKE 'Bozuk%'")[0][0] == 1, kuyruk(s))

        # Hoyrat testi (Aralık 2026): 60 fotoğraf seçilince yalnız 3'ü gidiyor, kimseye söylenmiyordu
        s.goto("about:blank")
        s.goto(ADRES + "#/bildir")
        s.wait_for_selector("main input[type=file]", state="attached")
        s.set_input_files("main input[type=file]", [{**bozuk, "name": f"foto{i}.jpg"} for i in range(5)])
        denetle("fazla fotoğraf seçilince hangilerinin gideceği yazar", "5 seçtin; yalnız şunlar gidecek: foto0.jpg, foto1.jpg, foto2.jpg" in s.inner_text("main"), s.inner_text("main")[-300:])
        s.set_input_files("main input[type=file]", [bozuk])
        denetle("sınırın altında uyarı kalkar", "gidecek" not in s.inner_text("main"))

        s.goto("about:blank")
        s.goto(ADRES + "#/bildir")
        s.wait_for_selector("main textarea")
        s.locator("main .cipler[aria-label='Ne oldu?'] button").first.click()
        s.select_option("#bildir-bolge", "TP")
        s.fill("main textarea", "Oturum kapalıyken yazılan bulgu.")
        s.context.clear_cookies(name="kalkan_oturum")
        s.get_by_role("button", name="Gönder", exact=True).click()
        s.wait_for_timeout(700)
        denetle("bağlantı varken oturum kapandıysa metin saklanır", kuyruk(s) == ["Oturum kapalıyken yazılan bulgu."], kuyruk(s))
        giris(s, "ayse@firma.test")
        s.wait_for_timeout(900)

        # Sunucunun içeriğini reddettiği bekleyen kayıt silinmez; formda açılıp düzeltilir
        yaz(s, "Sunucunun reddettiği metin.")
        s.wait_for_selector("text=telefonda saklandı")
        s.route("**/api/bildirim", lambda r: r.fulfill(status=400, content_type="application/json", body='{"hata":"Bölge seçin."}'))
        gelsin(s)
        denetle("içerik reddinde metin durur", kuyruk(s) == ["Sunucunun reddettiği metin."], kuyruk(s))
        s.unroute("**/api/bildirim")
        if s.locator("#bekleyen-serit a").count():
            s.click("#bekleyen-serit a")
            s.wait_for_function("() => document.querySelector('main textarea')?.value === 'Sunucunun reddettiği metin.'")
            s.get_by_role("button", name="Gönder", exact=True).click()
            s.wait_for_selector("main .takip-kod")
        denetle("formda açılıp gönderilir", vt("SELECT count(*) FROM bildirim WHERE aciklama LIKE 'Sunucunun%'")[0][0] == 1 and not kuyruk(s), kuyruk(s))

        # Anonim çalışan, telefon sınırı 2: üçüncü bildirim kaybolmaz, telefonda bekler
        c = t.new_context(viewport={"width": 390, "height": 844}).new_page()
        c.set_default_timeout(8000)
        for i in range(3):
            yaz(c, f"Çalışan bildirimi {i}: zemin ıslak.", yol="#/bildir?kod=depoqr2026", cevrimdisi=False)
            c.wait_for_timeout(700)
        denetle("sınır dolunca metin telefonda bekler", kuyruk(c) == ["Çalışan bildirimi 2: zemin ıslak."], kuyruk(c))
        izler = c.evaluate("() => new Promise(ok => { const a = indexedDB.open('kalkan-kuyruk', 1); a.onsuccess = () => { const r = a.result.transaction('bildirim').objectStore('bildirim').getAll(); r.onsuccess = () => ok(r.result.some(k => k.kisi || k.ad)) } })")
        denetle("anonim bekleyende kimlik yok", izler is False)

        # Kurumda amirin kendi işi "Sana atanmış"ta
        an = int(time.time() * 1000)
        with sqlite3.connect(Path(klasor) / "kalkan.db") as b:
            b.execute("INSERT INTO risk (id, bolge, tehlike, risk, onlem, o, f, s, olusturma) VALUES ('R-01', 'TP', 'Tehlike', 'Risk', 'yok', 1, 1, 1, ?)", (an,))
            b.execute("INSERT INTO dof (id, risk, aciklama, sorumlu, termin, durum, olusturma) VALUES ('D-001', 'R-01', 'Ayna takılacak', 'ayse@firma.test', ?, 'acik', ?)", (an + 10**9, an))
        giris(s, "ayse@firma.test")
        denetle("kurumda atanmış iş amirin listesinde", "Ayna takılacak" in s.locator("section.kart", has_text="Sana atanmış faaliyetler").first.inner_text())
        t.close()
finally:
    sunucu.terminate()
    sunucu.wait()
    shutil.rmtree(klasor, ignore_errors=True)
if hatalar:
    print("\n".join(hatalar))
    sys.exit(1)
print("Kuyruk testi geçti.")
