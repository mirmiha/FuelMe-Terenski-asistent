# FuelMe Terenski asistent

Prototip za popis skladišča na Androidu. [Flutter](aplikacija/) prikazuje inventuro in zalogo, [SvelteKit in Node](erp/) preverjata prijavo ter knjižita spremembe v MariaDB. Mobilni API je privzeto izklopljen. Spodnji postopek ga omogoči samo v začasnem okolju z izmišljenimi podatki.

[Uspešen preizkus na emulatorju API 35](https://github.com/mirmiha/FuelMe-Terenski-asistent/actions/runs/50147819498) · [Prenesi APK z ročnim vnosom v ZIP-u](https://github.com/mirmiha/FuelMe-Terenski-asistent/actions/runs/50147819498/artifacts/17158784380)

## 1. Pripravi testni ERP

Potrebuješ Node 24, npm, Docker, Bash in OpenSSL. V korenu sveže kopije veje `feat/android-prototip` zaženi naslednje ukaze. Vrata 3000 naj bodo prosta.

```sh
cd erp
npm ci
npm run build
bash tests/mobile-demo.sh
```

Skripta zažene MariaDB 10.11 v novem vsebniku, izvede migracije, vstavi dva izmišljena izdelka in zažene ERP na `127.0.0.1:3000`. Izpiše pot do zasebne datoteke z naključno ustvarjenim geslom. Odpri jo lokalno in pusti terminal s strežnikom odprt. Za konec pritisni Ctrl+C. Skripta odstrani vsebnik in začasno geslo. Za ponovitev od začetka znova zaženi zadnji ukaz.

## 2. Namesti APK

1. Prijavi se v GitHub in odpri [Android prototype](https://github.com/mirmiha/FuelMe-Terenski-asistent/actions/workflows/android.yml). Izberi uspešen zagon veje in v razdelku **Artifacts** prenesi **fuelme-debug-apk**. Razširi ZIP.
2. Zaženi emulator ali poveži testni telefon prek USB. Na telefonu omogoči razhroščevanje USB in potrdi računalnik. Potrebuješ Android SDK Platform Tools z ukazom `adb`.
3. V mapi z razširjeno datoteko zaženi ukaze za eno povezano napravo.

```sh
adb devices
adb reverse tcp:3000 tcp:3000
adb install -r app-debug.apk
```

Odpri **FuelMe**. Povezavo `adb reverse` po ponovnem priklopu obnovi. APK je razvojna različica. Privzeti naslov `http://127.0.0.1:3000/erp-picklist-test` prek USB doseže računalnik. Brez strežnika prijava ne bo delovala.

## 3. Pokaži spremembo zaloge

1. Vnesi začasno geslo in izberi **Prijava**.
2. V **Inventuri** ročno vnesi `0209990000001` z začetno ničlo. Izberi **Poišči izdelek** in preveri izbiro **P001 · Testna voda**. Če EAN ni znan, poišči obstoječi izdelek po imenu ali P-šifri in ga izberi.
3. Vnesi rok `2031-05-01` in količino `7`. Izberi **Preglej popis**. Preveri začetnih 5 kosov, preštetih 7 in razliko +2.
4. Izberi **Potrdi popis**. Na zaslonu **Zaloga**, ki se odpre samodejno, pri istem roku preveri **7 kos**.

Pregled shrani vnos v skupni odprti popis. Vrnitev ga ne izbriše. Dodatni vnosi istega izdelka z istim rokom se seštevajo. Pred knjiženjem preveri vse vrstice. Ponovitev iste potrditve zaloge ne spremeni še enkrat.

### Skeniranje s kamero

V novejši različici izberi **Skeniraj kodo** in dovoli dostop do kamere. Usmeri jo v EAN, preveri prebrano številko in izberi **Poišči izdelek**. Če kamera ni na voljo ali dovoljenja ne želiš odobriti, izberi **Vnesi ročno**. Za ponovljiv demo uporabi ročni vnos zgoraj. Prvi povezani APK je različica pred dodatkom kamere.

## Razvoj in preverjanje

Za lokalno gradnjo potrebuješ Flutter 3.47.7 in Android SDK. Iz korena repozitorija izvedi naslednje ukaze.

```sh
cd aplikacija
flutter pub get
flutter analyze
flutter test
flutter build apk --debug
```

APK nastane v `aplikacija/build/app/outputs/flutter-apk/app-debug.apk`. [Workflow](.github/workflows/android.yml) ločeno poroča o gradnji in namestitvi na emulator Android API 35. Za preverjanje API-ja na svežem, še nespremenjenem demo strežniku v drugem terminalu iz korena nastavi `FUELME_QA_PASSWORD_FILE` na izpisano pot in zaženi `ORIGIN=http://127.0.0.1:3000 node erp/tests/mobile-http.mjs`. Test spremeni sintetično zalogo na 9 kosov.

## Obseg in prispevki

Miha Mir je s pomočjo AI pripravil prototip Android, mobilne poti ERP, testno okolje, avtomatizacijo in ta navodila. Obstoječa spletna aplikacija in podatkovni model ostajata v mapi `erp`. [Prvotni prototip](prototip/) in [projektna dokumentacija](dokumentacija/) sta ločena od aplikacije Android.

Odprte naloge vključujejo [prijavo #1](https://github.com/mirmiha/FuelMe-Terenski-asistent/issues/1), [inventuro #2](https://github.com/mirmiha/FuelMe-Terenski-asistent/issues/2), [CI #3](https://github.com/mirmiha/FuelMe-Terenski-asistent/issues/3) in [dokumentacijo #4](https://github.com/mirmiha/FuelMe-Terenski-asistent/issues/4). Preizkus branja črtne kode s fizično kamero je še načrtovan.
