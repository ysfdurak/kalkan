"""Tarayıcı duman testi: demo alanı açılır, dört rolün ana sayfası dolar; CSP ihlali ve konsol hatası yok.
Ekran görüntüleri docs/ekranlar/'a. Kullanım: python3 tests/tarayici/duman_test.py [chrome-yolu] [adres]
Sunucu önceden çalışıyor olmalı (npm run start:dev)."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

chrome = sys.argv[1] if len(sys.argv) > 1 else None
adres = (sys.argv[2] if len(sys.argv) > 2 else "http://localhost:8080/").rstrip("/") + "/"
cikti = Path(__file__).resolve().parents[2] / "docs" / "ekranlar"
cikti.mkdir(parents=True, exist_ok=True)
ROLLER = [("uzman", "#/masa", "Masam"), ("mudur", "#/pano", "Pano"), ("amir", "#/bugun", "Bugün"), ("calisan", "#/bildir", "Ramak kala bildir")]

with sync_playwright() as p:
    tarayici = p.chromium.launch(executable_path=chrome) if chrome else p.chromium.launch()
    hatalar = []
    for ad, boyut, koyu in [("masaustu", {"width": 1280, "height": 900}, False), ("koyu", {"width": 1280, "height": 900}, True), ("telefon", {"width": 390, "height": 844}, False)]:
        sayfa = tarayici.new_context(viewport=boyut, color_scheme="dark" if koyu else "light").new_page()
        sayfa.on("console", lambda m, ad=ad: hatalar.append(f"{ad}: {m.text}") if m.type in ("error", "warning") and "ERR_INTERNET_DISCONNECTED" not in m.text else None)
        sayfa.on("pageerror", lambda e, ad=ad: hatalar.append(f"{ad}: {e}"))
        sayfa.goto(adres)
        sayfa.click("text=Deneme alanını aç")
        sayfa.wait_for_selector("button.rol-karti")
        for rol, yol, baslik in ROLLER:
            sayfa.evaluate("r => fetch('api/rol', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({rol: r})})", rol)
            sayfa.goto(adres + yol)
            sayfa.reload()
            sayfa.wait_for_selector("main h1")
            assert baslik in sayfa.locator("main h1").first.inner_text(), f"{ad}/{rol}: başlık yok"
            assert sayfa.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0, f"{ad}/{rol}: yatay taşma"
            # Denetim 2026-12-02: menünün her kalemi ekranda; uzman masasında doğrulama bekleyen DÖF'ün kanıt fotoğrafı görünür
            gizli = sayfa.evaluate("[...document.querySelectorAll('#menu a')].filter(a => a.getBoundingClientRect().right > innerWidth + 1).map(a => a.innerText)")
            assert not gizli, f"{ad}/{rol}: ekran dışında kalan menü kalemi: {gizli}"
            if yol == "#/masa":
                assert sayfa.evaluate("[...document.querySelectorAll('main li')].some(li => li.innerText.includes('Doğrulama bekliyor') && li.querySelector('.foto-sira img'))"), f"{ad}: onay bekleyen DÖF'te kanıt fotoğrafı yok"
            sayfa.screenshot(path=str(cikti / f"{rol}-{ad}.png"), full_page=False)
        # "İçeriğe geç" (31 Aralık 2026): klavyeyle basınca "Bulunamadı" ekranı açılıyor, yarım bildirim gidiyordu. Son rol çalışan, ekran #/bildir.
        sayfa.locator("main textarea").first.fill("Rampa 2'de yarım kalan bildirim")
        sayfa.locator("a.atla").focus()
        sayfa.keyboard.press("Enter")
        sayfa.wait_for_timeout(500)
        assert "Ramak kala" in sayfa.locator("main h1").first.inner_text() and sayfa.url.endswith("#/bildir"), f"{ad}: İçeriğe geç ekrandan çıkardı: {sayfa.url}"
        assert sayfa.locator("main textarea").first.input_value() == "Rampa 2'de yarım kalan bildirim", f"{ad}: İçeriğe geç yarım bildirimi sildi"
        assert sayfa.evaluate("document.activeElement.id") == "icerik", f"{ad}: İçeriğe geç odağı taşımadı"
        sayfa.evaluate("() => fetch('api/rol', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({rol: 'uzman'})})")
        # Kıyas (Aralık 2026): DÖF açarken önlem türü (kontrol hiyerarşisi) zorunlu, listede rozet olarak görünür
        if ad == "masaustu":
            sayfa.goto(adres + "#/risk/R-01")
            sayfa.reload()
            sayfa.wait_for_selector("text=Düzeltici / önleyici faaliyet aç")
            sayfa.click("text=Düzeltici / önleyici faaliyet aç")
            form = sayfa.locator("details.kart[open]")
            form.locator("textarea").first.fill("Rampa 3 dönüşüne kör nokta aynası takılacak.")
            assert form.locator("select[required]").count() == 1   # türsüz gönderim API'de 400 (tests/api.test.js)
            form.locator("select").first.select_option("muhendislik")
            form.get_by_role("button", name="Faaliyet aç").click()
            sayfa.wait_for_url("**#/dof/D-*")
            sayfa.goto(adres + "#/dof")
            sayfa.reload()
            sayfa.wait_for_selector("main li")
            assert sayfa.locator("main li .rozet:has-text('Mühendislik önlemi')").count() >= 1
            assert sayfa.locator("main li .rozet:has-text('İdari önlem')").count() >= 1, "sentetik veride idari DÖF'ler rozetli"
            sayfa.screenshot(path=str(cikti / "dof-onlem-turu.png"), full_page=False)
        # Bağlantısız ramak kala (Aralık 2026): ağ yokken saklanır, ağ gelince bir kez gönderilir ve takip kodu görünür
        if ad == "telefon":
            sayfa.evaluate("() => fetch('api/rol', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({rol: 'calisan'})})")
            sayfa.goto(adres + "#/bildir")
            sayfa.reload()
            sayfa.wait_for_selector("text=Ramak kala bildir")
            sayfa.locator("main .cipler button").first.click()
            sayfa.select_option("#bildir-bolge", "TP")
            sayfa.locator("main textarea").fill("Toplama koridorunda yağ lekesi, bağlantı yoktu.")
            sayfa.context.set_offline(True)
            sayfa.get_by_role("button", name="Gönder").click()
            sayfa.wait_for_selector("text=Bağlantı yok: bildirimin telefonda saklandı")
            sayfa.wait_for_selector("#bekleyen-serit:not(.gizli)")
            sayfa.screenshot(path=str(cikti / "bildirim-baglantisiz.png"))
            sayfa.context.set_offline(False)
            sayfa.evaluate("window.dispatchEvent(new Event('online'))")
            sayfa.wait_for_selector("text=Bekleyen bildirim gönderildi")
            # Tarama 18: "Bağlantı yok" kartı, bildirim gidince takip kodlu karta döner
            sayfa.wait_for_selector("main .takip-kod")
            assert "Bağlantı yok" not in sayfa.locator("main").inner_text()
            sayfa.goto(adres + "#/takip")
            sayfa.wait_for_selector("text=Bu telefondan gönderdiklerin")
            sayfa.evaluate("() => fetch('api/rol', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({rol: 'uzman'})})")
        sayfa.goto(adres + "#/harita")
        sayfa.reload()
        sayfa.wait_for_selector("svg.plan rect.bolge")
        sayfa.screenshot(path=str(cikti / f"harita-{ad}.png"), full_page=False)
        sayfa.close()
    tarayici.close()
    if hatalar:
        print("\n".join(hatalar))
        sys.exit(1)
    print("Duman testi geçti; ekran görüntüleri:", cikti)
