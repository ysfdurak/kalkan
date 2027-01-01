"""Kayıt güvencesi (1 Ocak 2027), gerçek tarayıcı, kurum kipi, kendi sunucusu:
bayat sekmeden puan, yanıtı kaybolan DÖF, araya giren 200 HTML sayfası, başka sekmede değişen hesap.
Kullanım: python3 tests/tarayici/kayit_guvencesi_test.py [chrome-yolu] [kapı]"""
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

KOK = Path(__file__).resolve().parents[2]
chrome = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] else None
kapi = sys.argv[2] if len(sys.argv) > 2 else "8088"
ADRES = f"http://localhost:{kapi}/"
YEREL = ["--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"]   # dışarıya istek yok
PAROLA = "cok-gizli-parola-1"
klasor = tempfile.mkdtemp(prefix="kalkan-guvence-")
ortam = {**os.environ, "DATA_DIR": klasor, "PORT": kapi, "APP_URL": ADRES, "DEMO_MODE": "false", "BILDIRIM_KODU": "depoqr2026", "DAKIKALIK_ISTEK": "5000"}
NODE = ["node", "--disable-warning=ExperimentalWarning"]
for eposta, ad, rol in [("elif@firma.test", "Elif Şahin", "uzman"), ("can@firma.test", "Can Öz", "uzman"), ("ayse@firma.test", "Ayşe Koç", "amir")]:
    subprocess.run([*NODE, "tools/kullanici.js", "ekle", eposta, ad, rol], cwd=KOK, env={**ortam, "KALKAN_PAROLA": PAROLA}, check=True, stdout=subprocess.DEVNULL)
subprocess.run([sys.executable, "tests/ekran/kurum_bolge.py", klasor], cwd=KOK, check=True, stdout=subprocess.DEVNULL)
sunucu = subprocess.Popen([*NODE, "server/index.js"], cwd=KOK, env=ortam, stdout=subprocess.DEVNULL)
hatalar = []


def denetle(ad, kosul, ek=""):
    print(("geçti  " if kosul else "KALDI  ") + ad + ("" if kosul else f" · {ek}"))
    if not kosul:
        hatalar.append(ad)


def gir(s, eposta):
    s.fill("input[type=email]", eposta)
    s.fill("input[type=password]", PAROLA)
    s.get_by_role("button", name="Giriş yap").click()
    s.wait_for_selector("#rol-kutu >> text=Çıkış")


def hata(s):
    return " ".join(s.locator(".form-hata:visible").all_inner_texts())


def api(s, yol, govde=None):
    return s.evaluate("""async ([y, g]) => { const r = await fetch('api/' + y, g ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(g) } : {}); return r.json(); }""", [yol, govde])


def risk_ac(s, no):
    s.goto(f"{ADRES}#/risk/{no}")
    s.wait_for_selector(f"h1:has-text('{no}')")


def puan_sec(s, sira, deger):
    s.locator("section.kart", has=s.locator("h2:has-text('Puanı güncelle')")).locator("select").nth(sira).select_option(deger)


try:
    for _ in range(80):
        try:
            urllib.request.urlopen(ADRES + "healthz", timeout=2)
            break
        except OSError:
            time.sleep(0.1)
    with sync_playwright() as p:
        t = p.chromium.launch(args=YEREL, **({"executable_path": chrome} if chrome else {}))
        b = t.new_context(viewport={"width": 1280, "height": 900})
        b.set_default_timeout(10000)
        A = b.new_page()
        A.on("pageerror", lambda e: hatalar.append(f"sayfa hatası: {e}"))
        A.goto(ADRES)
        gir(A, "elif@firma.test")
        bolge = api(A, "katalog")["bolgeler"][0]["kod"]
        no = api(A, "riskler", {"bolge": bolge, "tehlike": "Kaygan zemin deneme", "risk": "Düşme ve kırık", "onlem": "Uyarı levhası", "o": 1, "f": 3, "s": 15})["id"]
        B = b.new_page()
        B.on("pageerror", lambda e: hatalar.append(f"sayfa hatası (B): {e}"))
        risk_ac(B, no)
        risk_ac(A, no)
        puan_sec(A, 0, "10")
        A.fill("textarea[placeholder^='Neden? Ör. Son 90']", "Son ayda üç kayma oldu")
        A.get_by_role("button", name="Puanı değiştir").click()
        A.wait_for_selector("#toast.goster")
        denetle("normal kullanımda puan kaydedilir", "45 → 450" in A.inner_text("#toast"), A.inner_text("#toast"))
        # B hâlâ 45 gösteriyor; 3 × 3 × 15 = 135 onun için artış, gerçekte 450'den düşüş
        puan_sec(B, 0, "3")
        B.fill("textarea[placeholder^='Neden? Ör. Son 90']", "Zemin hâlâ kaygan, olasılık arttı")
        B.get_by_role("button", name="Puanı değiştir").click()
        B.wait_for_selector(".form-hata:visible")
        denetle("bayat sekme durdurulur, güncel puan söylenir", "sen ekranı açtıktan sonra değişti" in hata(B) and "= 450" in hata(B), hata(B))
        denetle("yazılan gerekçe durur", B.input_value("textarea[placeholder^='Neden? Ör. Son 90']") == "Zemin hâlâ kaygan, olasılık arttı")
        denetle("düşüş kutusu güncel puana göre açılır", B.get_by_text("Puan düşüyor: dayanağı ne?").is_visible())
        denetle("puan değişmedi", api(B, f"riskler/{no}")["R"] == 450)

        # Risk metni iki sekmede: ikisi de durur (B'nin ekranı A'nın düzeltmesinden önce açıldı)
        risk_ac(A, no)
        risk_ac(B, no)
        for s, etiket, metin in ((A, "Tehlike", "Yağ sızıntısı olan zemin"), (B, "Risk", "Düşme, kırık ve kesik")):
            f = s.locator("#risk-duzelt")
            f.locator("summary").click()
            f.locator(f"label:text-matches('^{etiket}$') input").fill(metin)
            f.locator("input[placeholder^='Neden? Ör. Tehlike adı']").fill("Yazım düzeltildi")
            with s.expect_response(lambda r: r.url.endswith("/duzelt") and r.status == 200):
                f.get_by_role("button", name="Metni ya da bölgeyi düzelt").click()
        r = api(A, f"riskler/{no}")
        denetle("risk metni: iki sekmenin düzeltmesi de durur", (r["tehlike"], r["risk"]) == ("Yağ sızıntısı olan zemin", "Düşme, kırık ve kesik"), (r["tehlike"], r["risk"]))

        # Araya giren 200 HTML sayfası
        html = lambda r: r.fulfill(status=200, content_type="text/html", body="<html>Ağ girişi</html>") if r.request.method == "POST" else r.fallback()
        A.route("**/api/**", html)
        risk_ac(A, no)
        A.fill("textarea[placeholder^='Neden? Ör. Son 90']", "Yerinde bakıldı, değişiklik yok")
        A.get_by_role("button", name="Gözden geçirdim").click()
        A.wait_for_selector(".form-hata:visible")
        denetle("200 HTML 'kaydedildi' sayılmaz", "beklenmeyen bir yanıt" in hata(A) and A.input_value("textarea[placeholder^='Neden? Ör. Son 90']") != "", hata(A))
        A.goto(f"{ADRES}#/bildir")
        A.wait_for_selector("#bildir-bolge")
        A.locator("button:has-text('Ramak kala')").first.click()
        A.locator("form .cipler button[aria-pressed]").last.click()
        A.select_option("#bildir-bolge", index=1)
        A.locator("form textarea").fill("Koridorda yağ lekesi vardı, kaydım")
        A.get_by_role("button", name="Gönder").click()
        A.wait_for_selector("text=bildirimin telefonda saklandı")
        denetle("bildirim 200 HTML'de telefonda bekler, silinmez", True)
        A.unroute("**/api/**", html)
        A.evaluate("() => kuyruguGonder()")
        A.wait_for_selector("text=bildirimin alındı")
        denetle("yanıt düzelince bildirim gider", len(api(A, "bildirimler")["bildirimler"]) == 1)

        # Yanıtı kaybolan DÖF
        gelen = []

        def kaybet(r):
            if r.request.method != "POST":
                return r.fallback()
            gelen.append(1)
            if len(gelen) == 1:
                r.fetch()
                return r.abort()
            return r.fallback()
        A.route("**/api/dof", kaybet)
        risk_ac(A, no)
        A.get_by_text("Düzeltici / önleyici faaliyet aç").click()
        k = A.locator("details", has=A.locator("summary:has-text('Düzeltici / önleyici faaliyet aç')"))
        k.locator("textarea").first.fill("Zemine kaymaz bant yapıştırılacak")
        k.locator("select").first.select_option(index=3)
        k.get_by_role("button", name="Faaliyet aç").click()
        A.wait_for_selector(".form-hata:visible")
        denetle("ileti 'kaydedilmedi' demez", "bilinmiyor" in hata(A) and "kaydedilmedi" not in hata(A), hata(A))
        k.get_by_role("button", name="Faaliyet aç").click()
        A.wait_for_selector("h1:has-text('D-001')")
        doflar = api(A, "dof")["doflar"]
        denetle("yeniden basınca tek DÖF", len(gelen) == 2 and len(doflar) == 1, [d["id"] for d in doflar])

        # Başka sekmede hesap değişir
        risk_ac(B, no)
        B.fill("textarea[placeholder^='Neden? Ör. Son 90']", "Yerinde bakıldı, değişiklik yok")
        A.get_by_role("button", name="Çıkış").click()
        A.wait_for_selector("input[type=email]")
        gir(A, "can@firma.test")
        once = len(api(A, f"riskler/{no}")["gecmis"])
        B.get_by_role("button", name="Gözden geçirdim").click()
        B.wait_for_selector(".form-hata:visible")
        denetle("eski sekme yeni kişinin adına yazmaz", "başka bir hesapla açıldı" in hata(B) and "Can Öz" in hata(B) and len(api(A, f"riskler/{no}")["gecmis"]) == once, hata(B))
        B.evaluate("() => hesapDenetle()")
        B.wait_for_selector("#hesap-degisti")
        denetle("sekme öne gelince söylenir, yazılan durur", "Elif Şahin" in B.inner_text("#hesap-degisti") and B.input_value("textarea[placeholder^='Neden? Ör. Son 90']") != "")
        B.evaluate("() => { location.hash = '#/dof'; }")
        B.wait_for_selector("h1:has-text('Düzeltici ve önleyici')")
        denetle("ekran değişince üst çubuk şimdiki kişiyi gösterir", "Can Öz" in B.inner_text("#rol-kutu"), B.inner_text("#rol-kutu"))
        A.get_by_role("button", name="Çıkış").click()
        A.wait_for_selector("input[type=email]")
        B.evaluate("() => { location.hash = '#/riskler'; }")
        B.wait_for_selector("input[type=email]")
        denetle("oturum öteki sekmede kapanınca giriş ekranı gelir", B.inner_text("#rol-kutu").strip() == "")
        t.close()
finally:
    sunucu.terminate()
    sunucu.wait()
    shutil.rmtree(klasor, ignore_errors=True)
if hatalar:
    print("\n".join(hatalar))
    sys.exit(1)
print("Kayıt güvencesi testi geçti.")
