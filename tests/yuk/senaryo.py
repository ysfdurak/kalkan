"""Kalkan yük senaryosu: bir vardiyada ekranların gerçek kullanımı.

Ağırlıklar (alan uzmanı gözüyle, 300 kişilik bir depo): çalışanlar telefondan ramak kala bildirir ve takip eder;
operasyon yöneticileri günün bildirimlerine bakar; İSG uzmanı masasında DÖF açar; müdür panoya arada bir bakar.
Çalıştırma: python ../ysfdurak.com/sablonlar/kurum-paketi/yuk/tarayici.py --senaryo tests/yuk/senaryo.py ...
Kurum kipi (tek veritabanı, girişli): YUK_KURUM_PAROLA ve YUK_BILDIRIM_KODU verilirse çalışan QR bağlantısıyla (?kod=)
bildirir, diğer roller yuk-<rol>@firma.test ile giriş yapar (hesaplar: tools/yuk-kurum-tohum.mjs).
"""
import os
import random

ROLLER = {"calisan": 8, "amir": 3, "uzman": 1, "mudur": 1}
ROL_EKRAN = {"calisan": 390, "amir": 390}
ANA = {"uzman": "#/masa", "mudur": "#/pano", "amir": "#/bugun", "calisan": "#/bildir"}
ADRES = {}
KURUM_PAROLA = os.environ.get("YUK_KURUM_PAROLA")
KOD = os.environ.get("YUK_BILDIRIM_KODU")


def basla(sayfa, adres, rol):
    ADRES[id(sayfa)] = adres
    if KURUM_PAROLA:
        if rol == "calisan":
            sayfa.goto(adres + f"#/bildir?kod={KOD}")
            sayfa.wait_for_selector("#bildir-bolge")
            return
        sayfa.goto(adres)
        sayfa.fill("input[type=email]", f"yuk-{rol}@firma.test")
        sayfa.fill("input[type=password]", KURUM_PAROLA)
        sayfa.get_by_role("button", name="Giriş yap").click()
        sayfa.wait_for_url("**" + ANA[rol])
        sayfa.wait_for_selector("main h1")
        return
    sayfa.goto(adres)
    sayfa.click("text=Deneme alanını aç")
    sayfa.wait_for_selector("button.rol-karti")
    sayfa.locator("button.rol-karti").filter(has_text={"calisan": "Çalışan", "amir": "Operasyon yöneticisi", "uzman": "İSG uzmanı", "mudur": "Depo müdürü"}[rol]).first.click()
    # Rol kartları sayfasında da main h1 var: rolün ana sayfası açılana (çerez yazılıp oturum yenilenene) kadar bekle,
    # yoksa sonraki ekran varsayılan rolle çizilir ve sunucu 403 döner.
    sayfa.wait_for_url("**" + ANA[rol])
    sayfa.wait_for_selector("main h1")


def git(sayfa, yol, bekle="main h1"):
    hedef = ADRES[id(sayfa)] + yol
    # Aynı #/adrese goto hashchange doğurmaz (ekran "Teşekkürler"de kalır): kullanıcı menüye basmış gibi yenile.
    if sayfa.url == hedef:
        sayfa.reload()
    else:
        sayfa.goto(hedef)
    sayfa.wait_for_selector(bekle)


def bildirim_ac(sayfa):
    git(sayfa, f"#/bildir?kod={KOD}" if KURUM_PAROLA and KOD else "#/bildir", "#bildir-bolge")
    # Amir ve uzman aynı formu "saha turu bulgusu" olarak açar (tür çipleri + bulgu türü); çalışan doğrudan ramak kala.
    sayfa.locator("main .cipler[aria-label='Ne oldu?'] button").nth(random.randrange(3)).click()
    sayfa.select_option("#bildir-bolge", random.choice(["TP", "SV", "MK"]))
    sayfa.locator("main textarea").fill("Koridorda devrilmek üzere palet, forklift geçişinde dikkat.")
    sayfa.get_by_role("button", name="Gönder").click()
    sayfa.wait_for_selector("text=bildirimin alındı")


def takip(sayfa):
    git(sayfa, "#/takip", "main h1")


def gunun_bildirimleri(sayfa):
    git(sayfa, "#/bugun", "main h1")


def harita(sayfa):
    git(sayfa, "#/harita", "svg.plan rect.bolge")


def masa(sayfa):
    git(sayfa, "#/masa", "main li")


def risk_ac(sayfa):
    git(sayfa, f"#/risk/R-0{random.randint(1, 9)}", "main h1")


def dof_ac(sayfa):
    git(sayfa, "#/risk/R-01", "text=Düzeltici / önleyici faaliyet aç")
    sayfa.click("text=Düzeltici / önleyici faaliyet aç")
    form = sayfa.locator("details.kart[open]")
    form.locator("textarea").first.fill("Rampa dönüşüne kör nokta aynası takılacak.")   # ikinci alan: termin gerekçesi (19 Aralık 2026)
    form.locator("select").first.select_option("muhendislik")
    form.get_by_role("button", name="Faaliyet aç").click()
    sayfa.wait_for_url("**#/dof/D-*")


def dof_listesi(sayfa):
    git(sayfa, "#/dof", "main li")


def pano(sayfa):
    git(sayfa, "#/pano", "main h1")


ADIMLAR = {
    "calisan": [("bildirim_ac", bildirim_ac), ("bildirim_ac", bildirim_ac), ("takip", takip)],
    "amir": [("gunun_bildirimleri", gunun_bildirimleri), ("harita", harita), ("bildirim_ac", bildirim_ac)],
    "uzman": [("masa", masa), ("risk_ac", risk_ac), ("dof_ac", dof_ac), ("dof_listesi", dof_listesi), ("harita", harita)],
    "mudur": [("pano", pano), ("harita", harita), ("dof_listesi", dof_listesi)],
}
