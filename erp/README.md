# FuelMe ERP · Inventura

## Delo s skenerjem

Odpri **Inventura**, izberi skladišče ali avtomat in odpri popis. Po odprtju je polje za sken že izbrano. Skener USB/Bluetooth naj deluje kot tipkovnica (HID) in za kodo pošlje **Enter**.

- Pri EAN-u izberi izdelek v istem polju, kjer iščeš po nazivu ali P-šifri. EAN ostane samo sled skena v popisu; ne ustvari se vezava v katalogu. QR s P-šifro že določi izdelek.
- Vnesi rok trajanja in število kosov ter shrani vnos. Fokus se vrne na polje za skeniranje. Pri več rokih naredi ločen vnos za vsak datum. Več vnosov z istim izdelkom in rokom se ob pregledu sešteje.
- V skladišču odpri **Preglej in potrdi**. Pregled primerja knjiženo in popisano količino po izdelku in točnem datumu roka. Dokler ne potrdiš knjiženja, se zaloga ne spremeni.
- Knjiženje zapiše samo razlike v dnevnik premikov. Nepopisani izdelki, drugi roki in avtomati ostanejo nedotaknjeni. Če se popis ali stanje vmes spremeni, osveži pregled in ponovno preveri razlike. Kjer ni podatka o roku že knjižene pozitivne zaloge in bi lahko šlo za iste kose, sistem ne ugiba.
- Popis avtomata se lahko shrani in zaključi, ne more pa sam knjižiti količin v spirale. Stari zaključeni popisi se ne poknjižijo za nazaj.

## Namestitev samo za obstoječi testni ERP

Cilj: Node 24, `/erp-picklist-test`, baza `fuelme81_picklist_catalog`. Poleg obstoječe inventure z roki (`006_inventura_z_roki.sql`) je potrebna aditivna migracija `007_inventura_knjizenje.sql`. V testni bazi obstoječih tabel ali zapisov ne briši.

1. Preveri izbrano testno shemo in naredi varnostno kopijo trenutne gradnje zunaj javnega korena. Uvozi priloženo migracijo `007`. Stari popisi se ne prepišejo.
2. S testnim računom pred preklopom preveri obstoječi dostop do inventurnih tabel, `stanje_zaklep`, `serije_zaloge` in `premiki_zaloge`. Inventura potrebuje vpis v serije in dnevnik premikov, ne njihovega urejanja ali brisanja. Ne širi pravic samo zato, ker predpreizkus ne uspe.
3. Razširi arhiv v ločeno mapo. Zamenjaj samo `build-erp/` v obstoječi testni Node aplikaciji in ponovno naloži samo njen proces. Ohrani zagonske nastavitve, geslo in okolje. Če LiteSpeed še streže star proces, uporabi nadzorovan restart izključno za testni ERP. Ne prepisuj glavne strani.
4. Odpri prijavo in inventuro; preveri, da je stari zaključeni popis označen kot neknjižen. Poskusno potrjevanje izvedi le s sintetičnimi podatki v ločeni bazi. Če vrneš prejšnjo gradnjo, ne odstranjuj inventurnih tabel in ne briši že potrjenih premikov.

`npm ci`, `npm run check` in `npm run build` uporabljajo isti sklad kot obstoječi ERP. `tests/run-local.sh` uporabi lokalna FuelMe testna gradiva in ločeno sintetično bazo; ne zaganjaj ga proti gostovanju ali produkciji.
