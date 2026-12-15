# FuelMe ERP · Skladišče

## Zaloga in priprava za avtomat

V **Zalogi** filter »Rok v skladišču« pokaže izdelke s pretečenimi serijami, z rokom od danes do vključno 30 dni ali brez znanega roka. Skladišče prikazuje fizične kose. Za pripravo in izračun primanjkljaja štejejo samo kosi z veljavnim rokom. Datum velja do konca dneva po času v Ljubljani, mesečni rok do zadnjega dne v mesecu.

1. V **Picklistah** izberi avtomat in klikni **Grem polnit**. Odpre se prazen osnutek za današnji datum. Ime in datum lahko pred ustvarjanjem spremeniš. Za nadaljevanje obstoječe pickliste odpri njen osnutek.
2. Skener naj po vsaki kodi pošlje Enter. Vsak sken EAN ali P-šifre doda en kos ne glede na velikost pakiranja. Pet skenov iste kode doda pet kosov. Skeniraš lahko zaporedoma. Pred odhodom preveri potrjeno količino in morebitne zavrnjene skene.
3. Neznan EAN ostane v osnutku s številom skenov. Izberi izdelek in klikni **Poveži EAN**. Povezava velja za vse pickliste, pakiranje pri inventuri ostane nespremenjeno. Izdelke brez prostora sistem shrani ločeno. Pred potrditvijo priprave nastavi spirale in izberi **Razporedi v spirale** ali odstrani odvečne kose. Pri razporejenih postavkah s **Shrani** popravi količino ali z 0 umakni postavko.
4. Preveri količine in serije. Serije se porabljajo po najbližjem veljavnem roku (FEFO) glede na poznejšega od današnjega datuma in datuma pickliste. Osnutek še ne rezervira zaloge.
5. **Potrdi pripravo** prenese kose iz skladišča na picklisto. Ob spremembi razdelitve osveži osnutek in ponovno preveri serije. Na terenu vnesi ostanek in dodano količino. Če je rok medtem potekel, pusti te kose za vračilo. Po koncu potrdi vračilo preostalih kosov.

Popravljanje osnutka uporablja stolpca `planirano` in pri ponovni uporabi umaknjene postavke `izdelek_id` v tabeli `postavke_polnitve`. Pri preverjanju pravic testnega računa upoštevaj tudi ti posodobitvi.

Pred uporabo novega osnutka je potrebna migracija `db/009_pick_skeni.sql`. Za `pick_skeni` preveri dostop SELECT, INSERT in UPDATE, za `pick_ean` pa SELECT in INSERT. Povezavo kode z izdelkom potrdi šele po preverjanju embalaže.

## Delo s skenerjem

Odpri **Inventura**, izberi skladišče ali avtomat in odpri popis. Po odprtju je polje za sken že izbrano. Skener USB/Bluetooth naj deluje kot tipkovnica (HID) in za kodo pošlje **Enter**.

- Pri znanem EAN-u potrdi predlog iz kataloga ali poišči izdelek po nazivu ali P-šifri. Gumb za pakiranje prišteje toliko kosov, kot jih za izbrani izdelek določa skenirana koda. Pri neznanem EAN-u izberi izdelek ročno. Sken se shrani samo v popis. QR s P-šifro že določi izdelek.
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
