"""Priprava enkratnega prenosa XLSX v MariaDB. Brez omrežja in izvajanja formul."""
import argparse
import hashlib
import io
import json
import re
import sqlite3
from collections import Counter
from datetime import date, datetime, timezone
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[2]
HEADER = re.compile(r"(PICKLIST|RETURN \(VRAČILO\)) – (.+?) – (\d\d\.\d\d\.\d{4} \d\d:\d\d)")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def number(value, where):
    require(type(value) in (float, int) and int(value) == value, f"{where} – pričakujem celo število")
    return int(value)


def day(value, where):
    require(isinstance(value, datetime), f"{where} – preveri datum")
    return value.date().isoformat()


def key(value):
    return " ".join(str(value).casefold().split())


def prepare(db, source, config):
    # Vmesna baza potrebuje le referenčne ključe in podatke za povezavo z ERP.
    db.executescript("""
        PRAGMA foreign_keys=ON;
        CREATE TABLE izdelki(id TEXT PRIMARY KEY);
        CREATE TABLE avtomati(oznaka TEXT PRIMARY KEY, list TEXT UNIQUE, naziv TEXT UNIQUE,
          ulica TEXT, posta TEXT, kraj TEXT, vir TEXT, preverjeno TEXT);
    """)
    schema = (ROOT / "erp/db/008_excel.sql").read_text(encoding="utf-8")
    archive = schema.split("-- BEGIN ARCHIVE")[1].split("-- END ARCHIVE")[0]
    db.executescript(archive.replace(" ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci", ""))
    db.execute("INSERT INTO excel_vir VALUES (1,?,?,?)", (
        hashlib.sha256(source).hexdigest(), hashlib.sha256(config).hexdigest(),
        datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")))
    places, aliases = {}, {}
    for loc in json.loads(config):
        fields = [loc[k] for k in ("oznaka", "list", "naziv", "ulica", "posta", "kraj", "vir", "preverjeno")]
        require(all(isinstance(x, str) and x.strip() == x and x for x in fields), "Nepopoln naslov")
        require(loc["vir"].startswith("https://") and re.fullmatch(r"\d{4}", loc["posta"]), "Vir ali pošta")
        date.fromisoformat(loc["preverjeno"])
        db.execute("INSERT INTO avtomati VALUES (?,?,?,?,?,?,?,?)", fields)
        places[loc["list"]] = loc["oznaka"]
        for alias in (loc["list"], *loc.get("aliasi", [])):
            require(key(alias) not in aliases, "Dvoumna oznaka lokacije")
            aliases[key(alias)] = loc["oznaka"]
    require(places, "Manjkajo lokacije")
    return places, aliases


def read_sheets(db, book, places):
    types = {"PREGLED": "poročilo", "ZALOGA": "katalog", "PREMIKI": "premiki",
             "PICKLISTE": "dokumenti", "SETTINGS": "nastavitve", "pomožni": "opombe",
             "pregled_pomoc": "izračuni"}
    require((set(places) | {"PREMIKI", "ZALOGA", "PICKLISTE"}).issubset(book.sheetnames),
            "V zvezku manjka obvezen list")
    sheets = {}
    for sheet in book:
        name = sheet.title
        kind = types.get(name)
        if name in places:
            kind = "prodaja"
        elif name.startswith("PICK "):
            kind = "dokumenti"
        require(kind, f"Nepoznan list {name}, preveri preslikavo")
        rows = {}
        for n, cells in enumerate(sheet.iter_rows(), 1):
            if not any(c.value is not None for c in cells):
                continue
            require(not any(c.data_type == "e" for c in cells), f"{name} {n} – napaka v celici")
            values = [c.value for c in cells]
            rows[n] = (values + [None] * max(0, 16-len(values)), cells)
        db.execute("INSERT INTO excel_listi VALUES (?,?,?,?,?)",
                   (name, sheet.sheet_state != "visible", kind, len(rows), places.get(name)))
        sheets[name] = rows
        for n, (r, cells) in rows.items():
            # Stranske tabele, opombe, nastavitve in pomožni vnosi so samo podatki.
            cols = range(len(cells)) if kind in ("nastavitve", "opombe") else ()
            if kind == "prodaja" and n > 1:
                cols = range(8, 11)
            if kind == "premiki" and n > 1:
                cols = (10,)
            for col in cols:
                if r[col] is not None:
                    db.execute("INSERT INTO excel_dodatki VALUES (?,?,?)",
                               (name, cells[col].coordinate, str(r[col])))
    return sheets


def catalog(db, rows):
    require(rows[1][0][:16] == [
        "ID", "Izdelek", "Dobavitelj", "Kategorija", "Opomba", "Min zaloga", "Nabavna cena",
        "Cena v avtomatu", "Zaloga", "Opozorilo", "Rok 1", "Rok 2", "Rok 3", "RVC / kos",
        "Odpisano", "Vegan DA/NE"], "Spremenjena glava ZALOGA")
    names = {}
    for n, (r, cells) in rows.items():
        if n == 1:
            continue
        where = f"ZALOGA {n}"
        sku, title, supplier, category, note, minimum, cost, price, qty = r[:9]
        require(re.fullmatch(r"[PD]\d{3,15}", sku or ""), where)
        if not title:
            require(not any(r[2:9] + r[10:13] + r[14:16]), f"{where} – manjkajoč naziv")
            db.execute("INSERT INTO excel_dodatki VALUES ('ZALOGA',?,?)", (f"A{n}", sku))
            continue
        active = sku.startswith("P")
        require(title.strip() and supplier and category and (not active or minimum is not None), where)
        if minimum is not None:
            require(number(minimum, where) >= 0, where)
        for value in (cost, price):
            require(type(value) in (int, float) and value >= 0 and round(value, 4) == value, where)
        require(r[15] in (None, "DA", "NE"), where)
        if active:
            db.execute("INSERT INTO izdelki VALUES (?)", (sku,))
        db.execute("INSERT INTO excel_katalog VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", (
            sku, sku if active else None, n, title.strip(), supplier.strip(), category.strip(), note,
            minimum, cost, price, number(qty, where), r[14], None if r[15] is None else r[15] == "DA"))
        names[sku] = key(title)
        for k, expiry in enumerate(r[10:13], 1):
            if expiry is not None:
                fmt = cells[k+9].number_format.lower()
                require("m" in fmt and "y" in fmt, f"{where} – neznana natančnost roka")
                db.execute("INSERT INTO excel_roki VALUES (?,?,?,?)",
                           (sku, k, day(expiry, where), "DAN" if "d" in fmt else "MESEC"))
    require(names, "Prazen katalog")
    return names


def events(db, sheets, names, places, aliases):
    balances = Counter()
    for name in ("PREMIKI", *places):
        rows = sheets[name]
        central = name == "PREMIKI"
        expected = (["Datum", "Ime Izdelka", "ID izdelka", "NABAVA/ODPIS", "Količina",
                     "MESTA IN INV", "RVC", "SRVC", None, "Rok zapadlosti"] if central else
                    ["Datum", "Izdelek", "ID izdelka", "PRODAJA", "Količina", "RVC", "SRVC"])
        require(rows[1][0][:len(expected)] == expected, f"Spremenjena glava {name}")
        for n, (r, _) in rows.items():
            if n == 1 or all(r[i] is None for i in (0, 1, 4)):
                continue
            where = f"{name} {n}"
            stamp, title, sku, typ, qty = r[:5]
            require(typ in (("PRODAJA", "NABAVA", "ODPIS") if central else ("PRODAJA",)), where)
            qty = number(qty, where)
            reason = None
            if sku not in names:
                reason = "NEZNANA_SIFRA" if sku else "MANJKA_SIFRA"
            elif key(title) != names[sku]:
                reason = "NESKLADEN_NAZIV"
            if sku:
                balances[sku] += qty if typ == "NABAVA" else -qty
            ref = r[5] if central else None
            machine = aliases.get(key(ref)) if central and ref else places.get(name)
            expiry = day(r[9], where) if central and r[9] is not None else None
            margin = 6 if central else 5
            db.execute("INSERT INTO excel_dogodki VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
                name, n, day(stamp, where), typ, machine, sku, title, None if reason else sku,
                qty, ref, r[margin+2], expiry, r[margin], r[margin+1], reason))
    # Kontrola uporablja izvorno šifro kot SUMIFS, tudi če je povezava sporna.
    for sku, qty, n in db.execute("SELECT sifra,zaloga_excel,vrstica FROM excel_katalog"):
        require(balances[sku] == qty, f"ZALOGA {n} – razlika med dogodki in shranjenim izračunom")


def documents(db, sheets, names, places):
    for name, rows in sheets.items():
        if name != "PICKLISTE" and not name.startswith("PICK "):
            continue
        header = None
        for n, (r, _) in rows.items():
            where = f"{name} {n}"
            if n == 1 and str(r[0]).startswith("Picklists"):
                continue
            match = HEADER.fullmatch(str(r[0]))
            if match:
                typ, gym, stamp = match.groups()
                require(header is None and gym in places, where)
                header, lines = n, []
                stamp = datetime.strptime(stamp, "%d.%m.%Y %H:%M").isoformat(" ")
                kind = "PICKLIST" if typ == "PICKLIST" else "VRACILO"
                continue
            require(header is not None, where)
            if n == header + 1:
                require(r[:4] == ["ID", "Product", "Qty", "✓"], where)
            elif r[0] is None and r[1] == "TOTAL":
                total = number(r[2], where)
                require(lines and sum(row[4] for row in lines) == total, f"{where} – napačna vsota")
                db.execute("INSERT INTO excel_seznami VALUES (?,?,?,?,?,?)",
                           (name, header, places[gym], kind, stamp, total))
                db.executemany("INSERT INTO excel_postavke VALUES (?,?,?,?,?,?)", lines)
                header = None
            else:
                qty = number(r[2], where)
                require(names.get(r[0]) == key(r[1]) and (qty > 0 if kind == "PICKLIST" else qty < 0)
                        and type(r[3]) in (bool, type(None)), where)
                lines.append((name, n, header, r[0], qty, r[3]))
        require(header is None, f"{name} – nedokončan dokument")


def migrate(source, config, output=None):
    book = openpyxl.load_workbook(io.BytesIO(source), read_only=True, data_only=True, keep_links=False)
    db = sqlite3.connect(":memory:")
    try:
        places, aliases = prepare(db, source, config)
        sheets = read_sheets(db, book, places)
        names = catalog(db, sheets["ZALOGA"])
        events(db, sheets, names, places, aliases)
        documents(db, sheets, names, places)
        db.commit()
        require(db.execute("PRAGMA integrity_check").fetchone()[0] == "ok", "Napaka vmesne baze")
        counts = {table: db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] for table in (
            "avtomati", "izdelki", "excel_listi", "excel_katalog", "excel_roki", "excel_dogodki",
            "excel_seznami", "excel_postavke", "excel_dodatki")}
        counts["pregled"] = db.execute("SELECT COUNT(*) FROM excel_dogodki WHERE pregled IS NOT NULL").fetchone()[0]
        if output:
            target = output.resolve()
            require(not target.is_relative_to(ROOT) and target.suffix == ".sqlite", "Izberi .sqlite zunaj Git")
            with target.open("xb") as file:
                file.write(db.serialize())
        return counts
    finally:
        db.close()
        book.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("xlsx", type=Path)
    parser.add_argument("lokacije", type=Path)
    parser.add_argument("--izhod", type=Path, help="Nova zasebna datoteka .sqlite zunaj repozitorija")
    args = parser.parse_args()
    print(migrate(args.xlsx.read_bytes(), args.lokacije.read_bytes(), args.izhod))
