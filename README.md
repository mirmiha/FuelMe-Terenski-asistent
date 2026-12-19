# FuelMe Terenski asistent

Orodje za zalogo, skladiščno inventuro in polnjenje prodajnih avtomatov FuelMe. Spletni ERP je na veji `main`; Android prototip je na veji `feat/android-prototip` in še ni združen z `main`.

## Kaj je na kateri veji

| Veja | Tehnologije | Kaj vsebuje |
|---|---|---|
| `main` | SvelteKit 2, Svelte 5, TypeScript, Vite, Node.js 24 | Spletni ERP: zaloga, skladiščna inventura, pickliste, polnjenje in premiki zaloge. |
| `main` | MariaDB, Prisma 7, migracije SQL | Katalog, črtne kode, serije z roki, avtomati in evidenca premikov. |
| `feat/android-prototip` | Flutter 3.47.7, Dart 3.13.5, SvelteKitov mobilni JSON API | Android prijava, inventura in pregled zaloge. Demo uporablja ločeno MariaDB s sintetičnimi podatki v Dockerju. |
| `feat/android-prototip` | GitHub Actions, Android emulator API 35 | Statična analiza, testi, gradnja testnega APK-ja in preizkus poteka inventure z ročnim vnosom EAN. |

## Struktura veje `main`

```text
.
├── erp/
│   ├── src/                 # Spletni vmesnik in strežniška logika
│   ├── db/                  # Migracije MariaDB
│   ├── prisma/              # Prisma shema
│   └── tests/               # Preverjanja ERP-ja
├── dokumentacija/           # Projektni dokumenti in navodila za uvoz iz Excela
├── prototip/index.html      # Zgodnji samostojni HTML prototip
└── README.md
```

Android veja dodatno vsebuje `aplikacija/` (Flutter), mobilne poti v `erp/src/routes/api/mobile/` in `.github/workflows/android.yml` (preverjanje in gradnja APK-ja). V njej je tudi [posodobljena šolska dokumentacija](https://github.com/mirmiha/FuelMe-Terenski-asistent/tree/feat/android-prototip/dokumentacija).

## Zagon in demonstracija

- **Spletni ERP:** [navodila za razvoj, inventuro in testno namestitev](erp/README.md).
- **Android:** [navodila za namestitev APK-ja in demonstracijo](https://github.com/mirmiha/FuelMe-Terenski-asistent/blob/feat/android-prototip/README.md) · [PR #6](https://github.com/mirmiha/FuelMe-Terenski-asistent/pull/6) · [uspešen emulator test in APK](https://github.com/mirmiha/FuelMe-Terenski-asistent/actions/runs/50156787781).

Mobilni API ni objavljen na gostovanju. APK za prijavo potrebuje lokalni demo ERP. Branje EAN s fizično kamero še ni bilo preverjeno.
