# FuelMe Terensko

## Struktura repozitorija

```text
.
├── README.md
├── .gitattributes
├── dokumentacija/
│   ├── 1_FuelMe_Opis_projekta.docx
│   ├── 2_FuelMe_UML_in_scenariji.docx
│   └── 3_FuelMe_Arhitektura_baze_CRUD.docx
└── prototip/
    └── index.html
```

## Predvidene mape za implementacijo

```text
.
├── aplikacija/                 # Skupni projekt Flutter za Android in splet
│   ├── lib/                    # Zasloni, modeli in odjemalec API-ja
│   ├── android/
│   ├── web/
│   └── test/
├── api/                        # PHP REST API
│   ├── public/                 # Javna vstopna točka API-ja
│   └── src/                    # Prijava, zaloga in prodaja
└── podatkovna-baza/
    └── migracije/              # SQL za strukturo baze MariaDB
```

## FuelMe Informator

Mapa [informator/](informator/) vsebuje spletni prikaz izdelkov in urejanje avtomatov
za [avtomati.fuelme.si](https://avtomati.fuelme.si/).

- `informator/vir/` vsebuje predlogo, katalog izdelkov in skripto za sestavljanje.
- `informator/stran/` vsebuje sestavljeno stran, slike in PHP za objavo.
- Navodila za cPanel in prijavo so v [NAMESTITEV.txt](informator/NAMESTITEV.txt).

Sestavljanje in lokalni predogled iz korena repozitorija:

```sh
python3 informator/vir/sestavi.py
mkdir -p informator/.local
FUELME_ADMIN_CONFIG="$PWD/informator/.local/admin-config.php" php -S 127.0.0.1:8766 -t informator/stran
```

Za lokalno prijavo na `/admin/` potrebuješ v navedeni zasebni datoteki PHP tabelo
z vrednostma `username` in `password_hash`. Geslo zgosti s PHP funkcijo `password_hash()`.
Lokalna konfiguracija in shranjene postavitve so zunaj spletne mape.

### GitHub Actions

Pipeline **FuelMe Informator** se zažene ob spremembah Informatorja na vejah
`main` in `informator` ter pri zahtevah za združitev v `main`. Preveri, da je
`informator/stran/` sestavljena iz trenutnih virov, preveri PHP in preizkusi
izbiro fitnesa ter začetne postavitve. Po uspešnem zagonu je v **Actions →
FuelMe Informator → Artifacts** na voljo `dist.zip` za razširitev v korensko
mapo poddomene v cPanelu. Objava na gostovanje poteka ročno.
