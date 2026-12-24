"""Yanlış işlemin geri alınması ekranda (KAL-05, 24 Aralık 2026): İSG uzmanı yanlış bağlanan bildirimi Masam'dan geri alır, yanlış
tarihli kontrolü düzeltir; depo müdürü de görür, operasyon yöneticisi görmez. Telefon ve bilgisayar genişliğinde taşma yok.
Kullanım: python3 tests/tarayici/duzeltme_test.py [chrome-yolu] [adres] [ekran-görüntüsü-klasörü]   (sunucu çalışıyor olmalı)"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

chrome = sys.argv[1] if len(sys.argv) > 1 else None
adres = sys.argv[2] if len(sys.argv) > 2 else "http://localhost:8080/"
klasor = Path(sys.argv[3]) if len(sys.argv) > 3 else None
hatalar = []
with sync_playwright() as p:
    t = p.chromium.launch(executable_path=chrome) if chrome else p.chromium.launch()
    for ad, en in (("bilgisayar", 1280), ("telefon", 390)):
        s = t.new_context(viewport={"width": en, "height": 900}).new_page()
        s.on("pageerror", lambda e: hatalar.append(str(e)))
        s.on("console", lambda m: hatalar.append(m.text) if m.type == "error" and "403" not in m.text else None)

        def git(rol, yol):
            s.evaluate("r => fetch('api/rol', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({rol: r})})", rol)
            s.goto(adres + yol); s.reload(); s.wait_for_selector("main h1")

        def cek(isim):
            assert s.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{ad} {isim}: yana taşma"
            if klasor: s.screenshot(path=str(klasor / f"{isim}-{ad}.png"), full_page=True)

        s.goto(adres); s.click("text=Deneme alanını aç"); s.wait_for_selector("button.rol-karti")
        git("uzman", "#/masa")
        kutu = s.locator("section, .kart", has=s.locator("h2", has_text="Gelen kutusu")).first
        ilk = kutu.locator("li", has=s.locator("button", has_text="Riske bağla")).first
        kod = ilk.locator(".sag.soluk").first.inner_text()
        ilk.locator("select").first.select_option(index=1)
        ilk.get_by_role("button", name="Riske bağla").click()
        s.wait_for_selector("text=Bağlandı:")
        s.locator("#son-islenen > summary").click()
        satir = s.locator("#son-islenen li").first
        assert kod in satir.inner_text(), (kod, satir.inner_text())
        satir.locator("details.duzelt > summary").click()
        satir.get_by_role("button", name="Geri al").click()
        assert "Neden geri aldığını yaz" in satir.inner_text(), "gerekçesiz geri alınmaz"
        satir.locator("details.duzelt input").fill("Bu olay rampada oldu, risk yanlış seçilmiş")
        cek("geri-al")
        satir.get_by_role("button", name="Geri al").click()
        s.wait_for_selector("text=gelen kutusuna döndü")
        s.wait_for_selector("text=Düzeltilen kayıtlar (1)")
        assert kod in s.locator("section, .kart", has=s.locator("h2", has_text="Gelen kutusu")).first.inner_text(), "bildirim gelen kutusunda"

        git("uzman", "#/kontroller")
        s.locator("#kontrol-duzelt > summary").click()
        f = s.locator("#kontrol-duzelt")
        f.locator("select").first.select_option(index=1)
        f.locator("input[placeholder^='Neden']").fill("Rapor tarihi yerine başka gün girilmiş")
        f.get_by_role("button", name="Düzelt").click()
        assert "Hiçbir değer değişmedi" in f.inner_text(), "aynı kayıt yeniden yazılmaz"
        gun = s.evaluate("new Date(Date.now() - 200 * 864e5).toISOString().slice(0, 10)")
        f.locator("input[type=date]").fill(gun)
        for i in (0, 1):  # raporlu türde boş kalmasın
            kutucuk = f.locator(".izgara").nth(2).locator("input").nth(i)
            if not kutucuk.input_value(): kutucuk.fill("KE-2026-77")
        cek("kontrol-duzelt")
        f.get_by_role("button", name="Düzelt").click()
        s.wait_for_selector("text=Düzeltilen kayıtlar (1)")
        cek("kontrol-gecmis")

        git("mudur", "#/kontroller"); assert s.locator("#kontrol-duzelt").count() == 1
        git("mudur", "#/denetim"); assert s.locator("#son-islenen").count() == 1 and "Kontrol düzeltildi" in s.locator("main").inner_text()
        cek("denetim")
        git("amir", "#/kontroller"); assert s.locator("#kontrol-duzelt").count() == 0, "operasyon yöneticisi düzeltemez"
        s.context.close()
    t.close()
if hatalar:
    print("\n".join(hatalar)); sys.exit(1)
print("Düzeltme ekranı testi geçti")
