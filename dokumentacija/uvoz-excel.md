# Enkratna migracija skladišča

Namen je prenesti katalog, naslove in zgodovino brez knjiženja zaloge. Zvezek, preslikava lokacij in vmesna baza ostanejo zunaj repozitorija, gradnje in javnega korena. Arhiv vsebuje tudi poslovne opombe. V testno bazo sodijo samo sintetični podatki.

## Priprava

Uporabi Python 3.12 z openpyxl 3.1 in SQLite s podporo za `serialize`. Za prenos uporabi obstoječi Node 24, Prisma in tsx. Ukaze izvajaj iz `erp/`. Preslikava v UTF-8 je seznam z enim zapisom na prodajni list. Sintetični primer ima obliko

```json
[
  {
    "list": "Test",
    "oznaka": "AVT-TEST",
    "naziv": "Vzorčni center",
    "ulica": "Testna cesta 1",
    "posta": "0000",
    "kraj": "Primer",
    "vir": "https://example.org/",
    "preverjeno": "2030-01-01",
    "aliasi": ["Testna telovadnica"]
  }
]
```

`oznaka` mora ustrezati obstoječemu avtomatu. Za novo lokacijo lahko uporabiš kratko oznako lista. `aliasi` so dodatne točne oznake za stolpec F na listu PREMIKI. Številka računa in druge proste opombe ostanejo v sklicu. Če je na lokaciji več avtomatov, mora biti izvorni list nedvoumno vezan na enega. Pred prenosom preveri preslikavo.

```sh
python scripts/uvoz_excel.py /zasebno/vir.xlsx /zasebno/lokacije.json
python scripts/uvoz_excel.py /zasebno/vir.xlsx /zasebno/lokacije.json --izhod /zasebno/prenos.sqlite
npm run generate
npx --no-install tsx scripts/uvoz-mariadb.ts /zasebno/prenos.sqlite
```

Prvi ukaz izvede preverjanje v pomnilniku. Drugi ustvari novo vmesno bazo in zavrne prepis. Zadnji preveri njeno celovitost brez povezave s strežnikom. Vmesna baza je namenjena prenosu v MariaDB. Tabela `avtomati` v njej vsebuje tudi naslove, `izdelki` pa le ključe za povezovanje s katalogom.

## Pomen podatkov

- `excel_vir` vsebuje prstna odtisa obeh vhodov. `excel_listi` zabeleži tudi skrite liste in število nepraznih vrstic s shranjenimi vrednostmi. PREGLED in pregled_pomoc sta izračunana prikaza. Iz njiju se ne ustvarijo dogodki.
- `excel_katalog` ohrani tudi ukinjene šifre D. V operativni katalog gredo novi izdelki P z dobaviteljem. Pri obstoječi šifri se morata ujemati naziv in dobavitelj. Cene, status in druge že vnesene nastavitve ostanejo nespremenjeni. Prazne rezervirane šifre, SETTINGS, pomožni in stranske opombe so v `excel_dodatki`.
- `excel_roki` hrani rok in natančnost prikaza. Brez potrjene razdelitve kosov po rokih ne nastanejo serije. `zaloga_excel` je kontrolna vrednost. Za začetno stanje uporabi potrjeno inventuro.
- `excel_dogodki` hrani podpisane količine iz PREMIKI in prodajnih listov. Vrstice s samimi prednastavljenimi formulami se izpustijo. Oznaka inventure, negativna prodaja ali besedilo opombe ne sprožijo popravka. Za vsako šifro se preveri nabava minus prodaja in odpis iz dogodkov. Bralnik uporablja shranjene rezultate formul, brez izvajanja makrov ali vsebine celic.
- `excel_seznami` in `excel_postavke` ohranijo pickliste in vračila. Vsota se mora ujemati z vrstico TOTAL. Ponovljena kombinacija avtomata, tipa in časa ustavi pripravo za pregled. Dokumenti se ne prištejejo dogodkom. Ne ustvarijo se spirale ali aktivne polnitve.

Za pregled neujemanj in ločeno analizo prodaje uporabi

```sql
SELECT list, vrstica, pregled, izvorni_id, naziv
FROM excel_dogodki WHERE pregled IS NOT NULL ORDER BY list, vrstica;

SELECT avtomat, sifra, SUM(kosov) AS neto_kosov
FROM excel_dogodki
WHERE tip = 'PRODAJA' AND list <> 'PREMIKI' AND pregled IS NULL
GROUP BY avtomat, sifra;
```

## Zapis v MariaDB

V odobreni ločeni bazi s shemo do 007 najprej izvedi `db/008_excel.sql`. DDL je ločen od podatkovne transakcije. Skripta ne izbere baze ali dodeli pravic. Pred zapisom preveri varnostno kopijo in ciljno shemo. Pri sveži sintetični instanci so predhodne migracije 001, 002, 006 in 007.

Uporabi nastavitve povezave ERP iz okolja in izrecno navedi ujemajoče se ime baze. Primer je namenjen sintetičnemu uvozu.

```sh
npx --no-install tsx scripts/uvoz-mariadb.ts /zasebno/test.sqlite --zapisi primer_picklist_catalog
```

Uvoz v eni transakciji preveri obstoječe povezave, dopolni naslove, doda manjkajoče avtomate, dobavitelje, izdelke in oznako skladišča ter shrani zgodovino. Neujemanje naslova, druga oznaka na isti lokaciji ali konflikt šifre prekine celoten zapis. Enak par vhodov ne ustvari dodatnih vrstic. Drug par je po uspešni migraciji zavrnjen, ker se zgodovina lahko prekriva. Za popravke ohrani izvorno sled. Ne briši oznake uvoza ali zaloge.

## Preizkus

```sh
python -B -m unittest discover -s tests -p test_uvoz_excel.py
npx --no-install tsx --test tests/excel-transfer.test.ts tests/pick-plan.test.ts
npm run check
npm run build
```

Test prenosa uporablja sintetični SQLite v pomnilniku. Zagon na ločeni MariaDB je potreben za potrditev strežniške sintakse, pravic, zaklepanja in obnašanja gonilnika.
