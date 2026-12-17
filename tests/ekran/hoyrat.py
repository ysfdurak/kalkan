#!/usr/bin/env python3
"""Hoyrat kullanıcı: her ekranda absürt işler yapar, uygulamanın ayakta kalıp kalmadığına bakar.
Kaynak: ysfdurak.com/sablonlar/ekran-testleri/hoyrat.py (yanında ekran_testleri.py ister)

  yazi   her alana çok uzun metin, boşluksuz tek kelime, emoji, HTML, 1e308, eksi, 0001 yılı yazar, bütün düğmelere basar
  dosya  dosya alanına aynı anda 60 dosya, dev dosya, boş dosya, uzantısı yalan dosya, 200 harfli ad verir
  seri   formu makul doldurur, her düğmeye art arda 10 kez basar (çift kayıt)
  sekme  aynı işi aynı anda 4 sekmede yapar
  maymun tohumlu rastgele: tıkla, yaz, seç, geri, yenile, döndür, bağlantıyı kes

Kırmızı sayılanlar: sayfa hatası, 5xx, çalışan HTML, donma, boş ekran, ekranda undefined/NaN, yana taşma, çift kayıt,
reddedilip söylenmeyen istek. Anlamlı ret (4xx + ileti) doğru davranıştır.

Kullanım: python3 hoyrat.py --adres http://127.0.0.1:8000/ --ayar tests/ekran/ekran.json [--yalniz dosya] [--tohum 7] [--adet 60]
Ekran listesi ayardaki "duzen" bölümünden gelir; isteğe bağlı "hoyrat": {"haric": "seçici", "cift_olur": ["/api/yol"]}.
Yalnız yerel adreste koşar: canlı siteyi doldurmasın.
"""
import argparse
import collections
import json
import random
import sys
import time
from urllib.parse import urlparse

from ekran_testleri import METIN, SIZINTI, TASMA, Error, Kosu, sync_playwright

BOLUMLER = ("yazi", "dosya", "seri", "sekme", "maymun")
HTML = '"><img src=x onerror="window.__calisti=1"><b>kalin</b>'
METINLER = {"20.000 harf": "Çok uzun yazı. " * 1334, "boşluksuz 600 harf": "W" * 600, "HTML": HTML, "emoji ve ters yön": "👩‍👩‍👧‍👦🏴‍☠️\u202eters\u202c\u200b" * 20,
            "yalnız boşluk": "     ", "tırnak": "'; DROP TABLE x;-- \" \\ %00 {{7*7}} ${1}", "satırlar": "a\n" * 2000}
SAYILAR = ["1e308", "-999999999", "0.0000001", "99999999999999999999"]
TARIHLER = ["0001-01-01", "9999-12-31"]
JPEG = bytes.fromhex("ffd8ffe000104a46494600010100000100010000ffdb004300" + "08" * 64 + "ffc0000b080001000101011100ffc40014000100000000000000000000000000000009ffc40014100100000000000000000000000000000000ffda0008010100003f0054dfffd9")
DUGME = "main button:visible, main [role=button]:visible, dialog button:visible, form button:visible"
ALAN = "input:visible, textarea:visible, [contenteditable=true]:visible"
# Alanları gerçek kullanıcı gibi (olaylarıyla) doldurur; maxlength'i tarayıcı uygular.
MAKUL = """h => { const gor = e => e.offsetParent && !(h && e.closest(h)) && !e.disabled && !e.readOnly, b = new Date(Date.now() + 108e5).toISOString();
  const yaz = (e, v) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, v); for (const o of ['input', 'change']) e.dispatchEvent(new Event(o, {bubbles: true})) };
  document.querySelectorAll('details').forEach(d => d.open = true);
  for (const e of document.querySelectorAll('select')) if (gor(e) && !e.value) { const o = [...e.options].find(x => x.value && !x.disabled); if (o) yaz(e, o.value) }
  const grup = new Set(); for (const e of document.querySelectorAll('input[type=radio]')) if (gor(e) && !grup.has(e.name)) { grup.add(e.name); if (!document.querySelector(`input[name="${CSS.escape(e.name)}"]:checked`)) e.click() }
  for (const e of document.querySelectorAll('input[type=checkbox][required]')) if (gor(e) && !e.checked) e.click();
  for (const e of document.querySelectorAll('input, textarea')) { if (!gor(e) || e.value || /radio|checkbox|file|search|button|submit/.test(e.type)) continue;
    yaz(e, e.type === 'number' ? String(e.min || 1) : e.type === 'date' ? b.slice(0, 10) : e.type === 'datetime-local' ? b.slice(0, 16) : e.type === 'time' ? '08:30' : e.type === 'email' ? 'deneme@ornek.test' : 'Deneme: koridorda yağ lekesi var, temizlenmesi gerekiyor.') } }"""


def dosyalar():
    """(ad, dosya listesi). Dev dosya bellekte üretilir; tek seferde 50 MB, tarayıcı aracının üst sınırıdır."""
    d = lambda ad, tur, veri: {"name": ad, "mimeType": tur, "buffer": veri}
    return [("60 dosya birden", [d(f"foto-{i}.jpg", "image/jpeg", JPEG) for i in range(60)]),
            ("45 MB dosya", [d("dev.jpg", "image/jpeg", JPEG[:-2] + b"\x00" * 45_000_000 + JPEG[-2:])]),
            ("boş dosya", [d("bos.jpg", "image/jpeg", b"")]),
            ("uzantısı yalan", [d("program.jpg", "image/jpeg", b"MZ\x90\x00" * 500)]),
            ("HTML dosyası", [d("sayfa.html", "text/html", HTML.encode())]),
            ("200 harfli ad", [d("ğ😀" * 50 + "<b>" + "x" * 90 + ".jpg", "image/jpeg", JPEG)])]


class Hoyrat(Kosu):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        h = self.ayar.get("hoyrat", {})
        self.haric, self.cift_olur, self.ozet, self.sayac, self.basilan = h.get("haric", ""), h.get("cift_olur", []), collections.OrderedDict(), collections.Counter(), set()

    def not_et(self, bolum, tur, ekran, ileti):
        """Aynı sorun her ekranda yeniden yazılmaz; kaç ekranda görüldüğü yazılır."""
        oz = (bolum, tur, ileti.split(" (")[0][:90])   # ayraç içi: hangi harekette; aynı sorunu çoğaltmasın
        if oz not in self.ozet:
            print(f"  + [{bolum}] {tur} · {ekran}: {ileti[:200]}", flush=True)   # uzun koşu kesilirse bulgular kaybolmasın
        self.ozet.setdefault(oz, [ileti]).append(ekran)

    def ekran(self, k, bolum):
        s = self.ac(k.get("sayfa", ""), next(iter(self.dil_ek)), (390, 844), True)
        s.on("dialog", lambda d: d.accept())
        s.hareket, s.istek = "açılış", []
        ad = k.get("ad") or k.get("sayfa") or "açılış"
        s.on("pageerror", lambda e: self.not_et(bolum, "sayfa hatası", ad, f"{str(e).splitlines()[0]} ({s.hareket})"))
        def yanit(r):
            if r.request.method != "GET":
                self.sayac["kabul edilen istek" if r.status < 300 else "reddedilen istek" if r.status < 500 else "5xx"] += 1
                s.istek.append((r.request.method, urlparse(r.url).path, r.status, r))
            if r.status >= 500:
                self.not_et(bolum, "sunucu hatası", ad, f"{r.request.method} {urlparse(r.url).path} {r.status} ({s.hareket})")
        s.on("response", yanit)
        self.adimlar(s, k.get("adimlar", []))
        s.evaluate("() => document.querySelectorAll('details').forEach(d => d.open = true)")
        return s, ad

    def saglam(self, s, ad, bolum):
        """Her hareketten sonra: ekran canlı mı, dolu mu, yazılan HTML çalıştı mı?"""
        t = time.time()
        try:
            v = s.evaluate("() => ({calisti: !!window.__calisti, metin: document.body.innerText, yana: document.documentElement.scrollWidth - innerWidth})")
        except Error as e:
            if "destroyed" in str(e) or "navigat" in str(e):
                s.wait_for_load_state()
                return
            return self.not_et(bolum, "ekran yanıt vermiyor", ad, f"{str(e).splitlines()[0][:80]} ({s.hareket})")
        if time.time() - t > 3:
            self.not_et(bolum, "donma", ad, f"{time.time() - t:.0f} sn yanıt yok ({s.hareket})")
        if v["calisti"]:
            self.not_et(bolum, "yazılan HTML çalıştı", ad, f"metin kod gibi çalıştı ({s.hareket})")
        if len(v["metin"].strip()) < 15:
            self.not_et(bolum, "boş ekran", ad, f"ekranda yazı yok ({s.hareket})")
        if m := SIZINTI.search(v["metin"].replace(HTML, "")):
            self.not_et(bolum, "ekranda kalmış değer", ad, f"{m[0]} ({s.hareket})")
        if v["yana"] > 2:
            tasan = s.evaluate(TASMA, self.haric)
            self.not_et(bolum, "yana taşma", ad, f"{(tasan or ['sayfa'])[0][:70]} ({s.hareket})")

    def bas(self, s, d, kez=1):
        """Düğmeye basar; istek reddedildiyse ekranda bir söz çıkmış olmalı."""
        once, n = s.evaluate(METIN), len(s.istek)
        if kez == 1:
            d.click(timeout=1500, no_wait_after=True)
        else:
            d.evaluate("(e, n) => { for (let i = 0; i < n; i++) e.click() }", kez)
        s.wait_for_timeout(350)
        yeni = s.istek[n:]
        self.sayac["basış"] += kez
        return yeni, [x for x in s.evaluate(METIN).splitlines() if x.strip() and x not in once]

    def dugmeler(self, s, en_cok=10):
        """Ekrandaki düğmelerin yazıları; aynı yazılılardan biri yeter (tablodaki 40 "Aç" düğmesi)."""
        return s.evaluate("""([q, h]) => { const g = new Set(); return [...document.querySelectorAll(q.replaceAll(':visible', ''))].filter(e => e.offsetParent && !e.disabled && !(h && e.closest(h)))
          .map(e => (e.innerText || e.getAttribute('aria-label') || '').trim()).filter(y => y && !g.has(y) && g.add(y)) }""", [DUGME, self.haric])[:en_cok]

    def dugme(self, s, yazi):
        return s.locator(DUGME).filter(has_text=yazi).first if s.locator(DUGME).filter(has_text=yazi).count() else s.get_by_role("button", name=yazi).first

    def yazi(self, k):
        for ad_m, metin in METINLER.items():
            s, ad = self.ekran(k, "yazi")
            s.hareket = ad_m
            if not s.locator(ALAN).count():
                s.context.close()
                return
            s.evaluate(MAKUL, self.haric)
            for i, a in enumerate(s.locator(ALAN).all()):
                try:
                    tur = a.evaluate("e => e.type || 'text'")
                    if tur in ("checkbox", "radio", "file", "range", "color", "button", "submit"):
                        continue
                    if tur in ("date", "datetime-local", "month", "time"):
                        if tur == "date":
                            a.fill(TARIHLER[i % 2], timeout=1500)
                    elif tur == "number":
                        a.fill(SAYILAR[(i + len(ad_m)) % len(SAYILAR)], timeout=1500)
                    else:
                        a.fill(metin if a.evaluate("e => e.tagName") != "INPUT" else metin.replace("\n", " "), timeout=4000)
                    self.sayac["yazılan alan"] += 1
                except Error:   # alan yeniden çizildi ya da kapalı
                    continue
            s.wait_for_timeout(300)
            self.saglam(s, ad, "yazi")
            for yazi in self.dugmeler(s):
                s.hareket = f"{ad_m}, sonra \"{yazi[:30]}\""
                try:
                    yeni, soz = self.bas(s, self.dugme(s, yazi))
                except Error:
                    continue
                ret = [x for x in yeni if 400 <= x[2] < 500]
                if ret and not soz:
                    self.not_et("yazi", "reddedildi ama söylenmedi", ad, f"{ret[0][1]} {ret[0][2]} ({s.hareket})")
                self.saglam(s, ad, "yazi")
            s.context.close()

    def dosya(self, k):
        s, ad = self.ekran(k, "dosya")
        n = s.locator("input[type=file]").count()
        s.context.close()
        for i in range(n):
            for ad_d, liste in dosyalar():
                s, ad = self.ekran(k, "dosya")
                s.hareket = ad_d
                a = s.locator("input[type=file]").nth(i)
                if len(liste) > 1 and not a.evaluate("e => e.multiple"):
                    s.context.close()
                    continue
                s.evaluate(MAKUL, self.haric)
                once = s.evaluate(METIN)
                try:
                    a.set_input_files(liste, timeout=20000)
                except Error as e:
                    self.not_et("dosya", "dosya verilemedi", ad, f"{ad_d}: {str(e).splitlines()[0][:80]}")
                    s.context.close()
                    continue
                self.sayac["verilen dosya"] += len(liste)
                s.wait_for_timeout(1500)
                # Kimi uygulama seçince, kimi gönderince yükler: aynı bölümdeki son düğme (Gönder, Kaydet) da basılır.
                soz = [x for x in s.evaluate(METIN).splitlines() if x.strip() and x not in once]   # seçince çıkan uyarı, gönderince ekrandan kalkabilir
                if not s.istek:
                    a.evaluate("""e => { const g = (x => [...x.querySelectorAll('button')].filter(b => b.offsetParent && !b.disabled)); let k = e.parentElement;
                      while (k && k !== document.body && !g(k).length) k = k.parentElement; const hep = g(k || document.body), son = hep.filter(x => e.compareDocumentPosition(x) & 4), b = son.length ? son : hep;
                      (b.find(x => /gönder|kaydet|yükle|ekle|aç|send|save|upload|submit/i.test(x.innerText)) || b.at(-1))?.click() }""")
                    s.hareket = f"{ad_d}, gönder"
                for _ in range(40):
                    s.wait_for_timeout(250)
                    if s.istek or s.evaluate(METIN) != once:
                        break
                else:
                    self.not_et("dosya", "dosya sessizce yutuldu", ad, ad_d)
                s.wait_for_timeout(2500)
                soz += [x for x in s.evaluate(METIN).splitlines() if x.strip() and x not in once]
                giden = [x for x in s.istek if x[2] < 300 and "image" in (x[3].request.headers.get("content-type") or "")]
                self.sayac["sunucuya giden dosya"] += len(giden)
                if len(liste) > 1 and giden and len(giden) < len(liste) and not any(str(len(liste)) in x or str(len(liste) - len(giden)) in x or "en çok" in x.lower() for x in soz):
                    self.not_et("dosya", "fazla dosya söylenmeden atıldı", ad, f"{len(liste)} dosyadan {len(giden)} tanesi gitti")
                if ad_d in ("boş dosya", "uzantısı yalan", "HTML dosyası") and giden:
                    self.not_et("dosya", "görsel olmayan dosya kabul edildi", ad, ad_d)
                self.saglam(s, ad, "dosya")
                s.context.close()

    def seri(self, k):
        s, ad = self.ekran(k, "seri")
        s.evaluate(MAKUL, self.haric)
        liste = self.dugmeler(s, 12)
        s.context.close()
        for yazi in liste:
            if (ad.split()[-1], yazi) in self.basilan:   # aynı ekran başka rolde ikinci kez denenmez
                continue
            self.basilan.add((ad.split()[-1], yazi))
            s, ad = self.ekran(k, "seri")
            s.hareket = f"\"{yazi[:40]}\" 10 kez"
            s.evaluate(MAKUL, self.haric)
            try:
                yeni, _ = self.bas(s, self.dugme(s, yazi), 10)
                s.wait_for_timeout(500)
                self.cift(s, "seri", ad, s.istek)
            except Error:
                pass
            self.saglam(s, ad, "seri")
            s.context.close()

    def cift(self, s, bolum, ad, istekler):
        yanit = collections.defaultdict(set)
        for _, yol, durum, r in istekler:
            if 200 <= durum < 300 and not any(x in yol for x in self.cift_olur):
                try:
                    v = r.json()
                    yanit[yol].add(str(v.get("id") or v.get("no") or v.get("kod") or json.dumps(v, sort_keys=True)) if isinstance(v, dict) else str(v))
                except (Error, ValueError):
                    continue
        for yol, v in yanit.items():
            if len(v) > 1:
                self.not_et(bolum, "tek iş birden çok kayıt açtı", ad, f"{yol}: {len(v)} ayrı kayıt ({s.hareket})")

    def sekme(self, k):
        """Aynı oturumda 4 sekme aynı düğmeye aynı anda basar: 5xx, kilitlenme, yarım kayıt."""
        s, ad = self.ekran(k, "sekme")
        s.evaluate(MAKUL, self.haric)
        liste = self.dugmeler(s, 6)
        sekmeler = [s]
        for _ in range(3):
            y = s.context.new_page()
            y.on("dialog", lambda d: d.accept())
            y.on("pageerror", lambda e: self.not_et("sekme", "sayfa hatası", ad, str(e).splitlines()[0]))
            y.on("response", lambda r: r.status >= 500 and self.not_et("sekme", "sunucu hatası", ad, f"{r.request.method} {urlparse(r.url).path} {r.status}"))
            y.goto(s.url)
            y.wait_for_timeout(300)
            sekmeler.append(y)
        for yazi in liste:
            s.hareket = f"4 sekmede \"{yazi[:40]}\""
            for y in sekmeler:
                try:
                    y.evaluate(MAKUL, self.haric)
                    self.sayac["eş zamanlı basış"] += 1
                    self.dugme(y, yazi).evaluate("e => { setTimeout(() => e.click(), 1000 - Date.now() % 1000) }", timeout=1000)
                except Error:
                    continue
            s.wait_for_timeout(1500)
            self.saglam(s, ad, "sekme")
        s.context.close()

    def maymun(self, k):
        tohum = self.tohum or 7
        r = random.Random(f"{tohum}-{k.get('ad') or k.get('sayfa')}")
        s, ad = self.ekran(k, "maymun")
        for adim in range(self.adet or 40):
            is_ = r.choices(["tikla", "yaz", "sec", "geri", "yenile", "dondur", "kes", "tus"], [40, 20, 12, 5, 3, 3, 3, 8])[0]
            try:
                if is_ == "tikla":
                    h = s.locator("button:visible, a[href^='#']:visible, summary:visible, label:visible, [role=button]:visible")
                    n = h.count()
                    if not n:
                        continue
                    d = h.nth(r.randrange(n))
                    s.hareket = f"tohum {tohum}, adım {adim}: tıkla \"{' '.join(d.inner_text(timeout=800).split())[:25]}\""
                    d.click(timeout=800, no_wait_after=True)
                elif is_ == "yaz":
                    h = s.locator(ALAN)
                    if not h.count():
                        continue
                    ad_m = r.choice(list(METINLER))
                    s.hareket = f"tohum {tohum}, adım {adim}: yaz {ad_m}"
                    h.nth(r.randrange(h.count())).fill(METINLER[ad_m].replace("\n", " "), timeout=1500)
                elif is_ == "sec":
                    h = s.locator("select:visible")
                    if not h.count():
                        continue
                    d = h.nth(r.randrange(h.count()))
                    s.hareket = f"tohum {tohum}, adım {adim}: seç"
                    d.select_option(index=r.randrange(d.locator("option").count()), timeout=800)
                elif is_ == "geri":
                    s.hareket = f"tohum {tohum}, adım {adim}: geri"
                    if s.evaluate("() => history.length > 2"):
                        s.evaluate("() => history.back()")
                elif is_ == "yenile":
                    s.hareket = f"tohum {tohum}, adım {adim}: yenile"
                    s.reload()
                elif is_ == "dondur":
                    s.hareket = f"tohum {tohum}, adım {adim}: döndür"
                    s.set_viewport_size({"width": 844, "height": 390} if s.viewport_size["width"] == 390 else {"width": 390, "height": 844})
                elif is_ == "kes":
                    s.hareket = f"tohum {tohum}, adım {adim}: bağlantı gitti geldi"
                    s.context.set_offline(True)
                    h = s.locator("button:visible")
                    if h.count():
                        h.nth(r.randrange(h.count())).click(timeout=800, no_wait_after=True)
                    s.wait_for_timeout(200)
                    s.context.set_offline(False)
                else:
                    s.hareket = f"tohum {tohum}, adım {adim}: tuş"
                    s.keyboard.press(r.choice(["Escape", "Enter", "Tab", "End", "Backspace"]))
            except Error:
                s.context.set_offline(False)
                continue
            self.sayac["rastgele hareket"] += 1
            s.wait_for_timeout(120)
            if urlparse(s.url).netloc != urlparse(self.adres).netloc:
                s.goto(self.adres)
            self.saglam(s, ad, "maymun")
        s.context.close()


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--adres", required=True)
    p.add_argument("--ayar", required=True)
    p.add_argument("--yalniz", choices=BOLUMLER)
    p.add_argument("--ekran", help="adında bu geçen ekranlar")
    p.add_argument("--tohum", type=int)
    p.add_argument("--adet", type=int)
    a = p.parse_args()
    if urlparse(a.adres).hostname not in ("localhost", "127.0.0.1", "::1"):
        print("HATA yalnız yerel adreste koşar: canlı siteye binlerce kayıt ve dev dosya göndermez")
        return 2
    with open(a.ayar, encoding="utf-8") as f:
        ayar = json.load(f)
    ekranlar = [{"sayfa": x} if isinstance(x, str) else x for x in ayar.get("duzen", [])]
    ekranlar = [x for x in ekranlar if not a.ekran or a.ekran in (x.get("ad") or x.get("sayfa") or "")]
    if not ekranlar:
        print("HATA ekran listesi boş (ayardaki duzen bölümü)")
        return 2
    with sync_playwright() as pw:
        t = pw.chromium.launch()
        h = Hoyrat(t, a.adres, ayar, a.tohum, a.adet)
        for bolum in [a.yalniz] if a.yalniz else BOLUMLER:
            for k in ekranlar:
                try:
                    getattr(h, bolum)(k)
                except Error as e:   # denetim yarım kaldıysa temiz sayılmaz
                    h.not_et(bolum, "denetim tamamlanamadı", k.get("ad") or k.get("sayfa"), str(e).splitlines()[0][:120])
            print(f"{bolum} bitti", flush=True)
        t.close()
    for (bolum, tur, _), (ileti, *yer) in h.ozet.items():
        yer = list(dict.fromkeys(yer))
        print(f"BULGU [{bolum}] {tur} · {yer[0]}" + (f" ve {len(yer) - 1} ekran daha" if len(yer) > 1 else "") + f": {ileti}")
    print(f"ÖZET {len(ekranlar)} ekran · {len(h.ozet)} bulgu · " + " · ".join(f"{n} {x}" for x, n in h.sayac.items()))
    if not h.sayac:
        print("HATA hiçbir hareket yapılamadı")
        return 2
    return 1 if h.ozet else 0


if __name__ == "__main__":
    sys.exit(main())
