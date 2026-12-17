# Projektna dokumentacija

Ti dokumenti opisujejo Android prototip na veji `feat/android-prototip` in obstoječi spletni ERP.

1. [Opis projekta in uporabljene tehnologije](1_FuelMe_Opis_projekta.docx)
2. [Primeri uporabe in scenariji](2_FuelMe_UML_in_scenariji.docx)
3. [Arhitektura baze in mobilni API](3_FuelMe_Arhitektura_baze_CRUD.docx)
4. [Uvoz arhivskih podatkov iz Excela](uvoz-excel.md)

## Kako so deli povezani

```mermaid
flowchart LR
    O[Operater] --> A[Flutter Android]
    A -->|JSON, prijava in inventura| B[SvelteKit / Node.js]
    W[Spletni ERP] --> B
    B -->|Prisma in SQL| D[(MariaDB)]
```

Android aplikacija ne dostopa neposredno do baze. Mobilne poti so pod `/api/mobile/` (za predpono namestitve) in so privzeto izklopljene. V lokalnem demo okolju so omogočene samo za sintetične podatke. Pregled zapiše **vnos popisa**. Šele potrditev zapiše **premik zaloge**. Excelov arhiv je ločen od knjiženega stanja.

## Primeri uporabe in povezave v bazi

```mermaid
flowchart LR
    A[Mobilni operater] --> U1([Prijava])
    A --> U2([Iskanje izdelka po EAN])
    A --> U3([Vnos in pregled inventure])
    A --> U4([Potrditev knjiženja])
    A --> U5([Pregled zaloge])
    B[Spletni operater] --> U6([Priprava pickliste])
    B --> U7([Polnjenje avtomata])
    B --> U8([Pregled premikov])
```

```mermaid
erDiagram
    IZDELKI ||--o{ CRTNE_KODE : "ima"
    IZDELKI ||--o{ SERIJE_ZALOGE : "ima"
    IZDELKI ||--o{ FUELME_VNOSI_POPISA_SERIJ : "je popisan"
    FUELME_POPISI_SERIJ ||--o{ FUELME_VNOSI_POPISA_SERIJ : "vsebuje"
    SERIJE_ZALOGE ||--o{ PREMIKI_ZALOGE : "ima"
    LOKACIJE ||--o{ AVTOMATI : "gosti"
    AVTOMATI ||--o{ SPIRALE : "ima"
```

Za zagon ERP-ja, namestitev APK-ja in scenarij demonstracije glej [glavni README](../README.md).
