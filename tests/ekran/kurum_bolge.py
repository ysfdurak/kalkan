"""Kurum kipindeki hoyrat ve tarayıcı testleri için örnek bölge listesi yazar.

Kurum 0.5.0'dan beri boş bölge listesiyle açılır; liste olmadan bildirim formu doldurulamaz.
Kullanım: python3 tests/ekran/kurum_bolge.py <DATA_DIR>
"""
import json, sqlite3, sys
from pathlib import Path

klasor = Path(sys.argv[1] if len(sys.argv) > 1 else "tmp/kurum")
with sqlite3.connect(klasor / "kalkan.db") as b:
    b.execute("INSERT OR REPLACE INTO meta (anahtar, deger) VALUES ('kurum_bolgeler', ?)",
              (json.dumps([{"kod": "TP", "ad": "Toplama alanı", "kisa": "Toplama"}], ensure_ascii=False),))
print("kurum_bolgeler yazıldı:", klasor / "kalkan.db")
