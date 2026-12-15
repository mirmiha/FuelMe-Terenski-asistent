import json
import sqlite3
import unittest
from datetime import datetime
from types import SimpleNamespace

from scripts.uvoz_excel import prepare, catalog, events, documents

STAMP = datetime(2030, 1, 1)


def row(*values):
    return [*values, *([None] * (16-len(values)))], [SimpleNamespace(number_format="mm.yyyy")] * 16


class Migration(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        config = [dict(oznaka="T", list="Test", naziv="Test", ulica="Pot 1", posta="0000",
                       kraj="Kraj", vir="https://example.org", preverjeno="2030-01-01")]
        self.places, self.aliases = prepare(self.db, b"test", json.dumps(config).encode())
        for name in ("ZALOGA", "PREMIKI", "Test", "PICK Test"):
            self.db.execute("INSERT INTO excel_listi VALUES (?,0,'test',1,NULL)", (name,))
        self.names = catalog(self.db, {
            1: row("ID", "Izdelek", "Dobavitelj", "Kategorija", "Opomba", "Min zaloga",
                   "Nabavna cena", "Cena v avtomatu", "Zaloga", "Opozorilo", "Rok 1", "Rok 2",
                   "Rok 3", "RVC / kos", "Odpisano", "Vegan DA/NE"),
            2: row("P001", "Prvi", "D", "K", None, 1, 1.1, 2, 4, "OK", STAMP),
            3: row("D001", "Stari", "D", "K", None, None, 1, 2, 0),
            4: row("P002")
        })
        self.data = {
            "PREMIKI": {
                1: row("Datum", "Ime Izdelka", "ID izdelka", "NABAVA/ODPIS", "Količina",
                       "MESTA IN INV", "RVC", "SRVC", None, "Rok zapadlosti"),
                2: row(STAMP, "Prvi", "P001", "NABAVA", 3)
            },
            "Test": {
                1: row("Datum", "Izdelek", "ID izdelka", "PRODAJA", "Količina", "RVC", "SRVC"),
                2: row(STAMP, "Drug", "P001", "PRODAJA", -1),
                3: row(STAMP, None, None, "PRODAJA", 2),
                4: row(None, None, None, "PRODAJA")
            }
        }

    def test_signed_and_unlinked(self):
        events(self.db, self.data, self.names, self.places, self.aliases)
        self.assertEqual(self.db.execute("SELECT id FROM izdelki").fetchall(), [("P001",)])
        self.assertEqual(self.db.execute("SELECT natancnost FROM excel_roki").fetchone(), ("MESEC",))
        self.assertEqual(self.db.execute(
            "SELECT sifra,kosov,pregled FROM excel_dogodki ORDER BY list,vrstica").fetchall(),
            [("P001", 3, None), (None, -1, "NESKLADEN_NAZIV"), (None, 2, "MANJKA_SIFRA")])

    def test_stale_balance(self):
        self.data["Test"][2] = row(STAMP, "Prvi", "P001", "PRODAJA", 1)
        with self.assertRaisesRegex(ValueError, "razlika"):
            events(self.db, self.data, self.names, self.places, self.aliases)

    def test_returns_and_duplicate_documents(self):
        rows = {2: row("RETURN (VRAČILO) – Test – 02.01.2030 13:15"),
                3: row("ID", "Product", "Qty", "✓"), 4: row("P001", "Prvi", -2, False),
                5: row(None, "TOTAL", -1)}
        with self.assertRaisesRegex(ValueError, "vsota"):
            documents(self.db, {"PICK Test": rows}, self.names, self.places)
        rows[5] = row(None, "TOTAL", -2)
        documents(self.db, {"PICK Test": rows}, self.names, self.places)
        with self.assertRaises(sqlite3.IntegrityError):
            documents(self.db, {"PICK Test": rows}, self.names, self.places)
        self.assertEqual(self.db.execute("SELECT tip,skupaj FROM excel_seznami").fetchone(), ("VRACILO", -2))
