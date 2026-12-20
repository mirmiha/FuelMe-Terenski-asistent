#!/usr/bin/env bash
set -euo pipefail
app="$(cd "$(dirname "$0")"/.. && pwd)"
test -s "$app/build-erp/handler.js" || { echo "Najprej zgradi aplikacijo: npm run build"; exit 1; }
workspace="$(dirname "$app")"
dbroot="$workspace/fuelme-db-local"
root="$dbroot/root/usr"
datadir="$(mktemp -d "${TMPDIR:-/tmp}/fuelme-inventura-qa.XXXXXX")"
export LD_LIBRARY_PATH="$root/lib/x86_64-linux-gnu"
export FUELME_ADMIN_AUTH_FILE="$dbroot/admin.json"
export FUELME_QA_PASSWORD_FILE="$dbroot/web-secret"
set -a
source "$dbroot/runtime.env"
set +a
export FUELME_DB_NAME=fuelme_local_picklist_catalog
export PORT="${FUELME_QA_HTTP_PORT:-43149}"
export FUELME_DB_PORT="${FUELME_QA_DB_PORT:-43319}"
export FUELME_DB_HOST=127.0.0.1 ORIGIN="http://127.0.0.1:$PORT"
export FUELME_QA_CLIENT="$root/bin/mariadb" FUELME_QA_INSTALLER="$dbroot/installer.cnf"
admin() { "$root/bin/mariadb" --defaults-file="$dbroot/installer.cnf" --host=127.0.0.1 --port="$FUELME_DB_PORT" "$@"; }
catalog() { admin --database="$FUELME_DB_NAME" "$@"; }
cleanup() {
  if [[ -n "${web_pid:-}" ]]; then kill "$web_pid" 2>/dev/null || true; fi
  if [[ -n "${db_pid:-}" ]]; then kill "$db_pid" 2>/dev/null || true; fi
}
trap cleanup EXIT
python3 - "$FUELME_DB_PORT" "$PORT" <<'PYTHON'
import socket, sys
ports = [int(p) for p in sys.argv[1:]]
assert len(set(ports)) == 2 and all(1024 <= p <= 65535 for p in ports)
for port in ports:
    try:
        with socket.socket() as test:
            test.bind(("127.0.0.1", port))
    except OSError as err:
        raise SystemExit(f"Lokalna QA vrata {port} niso na voljo: {err}") from err
PYTHON
"$root/bin/mariadb-install-db" --no-defaults --basedir="$root" --datadir="$datadir" --auth-root-authentication-method=socket --auth-root-socket-user="$(id -un)" --skip-test-db >"$datadir/install.log" 2>&1
"$root/sbin/mariadbd" --no-defaults --basedir="$root" --datadir="$datadir" --bind-address=127.0.0.1 --port="$FUELME_DB_PORT" --socket= --pid-file="$datadir/server.pid" --log-error="$datadir/server.log" --init-file="$dbroot/catalog-initialization.sql" &
db_pid=$!
for i in {1..60}; do if admin -e 'SELECT 1' >/dev/null 2>&1; then break; fi; sleep .25; done
catalog < "$workspace/FuelMe_katalog_picklist/db/001_baza.sql"
catalog < "$workspace/FuelMe_katalog_picklist/db/002_pravila_zaloge.sql"
catalog < "$workspace/FuelMe_katalog_picklist/db/003_katalog_in_avtomati.sql"
sed -e "s/(502,'P001','2031-05-01','MESEC')/(502,'P001','2031-05-01','DAN')/" -e "s/(503,'P001',NULL,NULL)/(503,'P003',NULL,NULL)/" "$dbroot/zaloga-preview/fixture.sql" | catalog
catalog -e "INSERT INTO serije_zaloge(id,izdelek_id,rok_trajanja,natancnost_roka) VALUES (505,'P001','2032-04-04','DAN'); INSERT INTO premiki_zaloge(idempotencijski_kljuc,tip,serija_id,kosov,do_mesta_id) VALUES ('celovita-qa-untouched','ZACETNO',505,7,(SELECT id FROM mesta_zaloge WHERE oznaka='SKLADISCE'));"
for sql in "$app"/db/006*.sql "$app"/db/007*.sql "$app"/db/008*.sql "$app"/db/009*.sql "$app"/db/010*.sql; do
  test -f "$sql" || { echo "Manjka migracija: $sql"; exit 1; }
  catalog < "$sql"
done
sed -e 's/IME_TESTNE_BAZE/fuelme_local_picklist_catalog/g' -e 's/NOVI_TESTNI_UPORABNIK/pick_runtime/g' -e "s/@'localhost'/@'127.0.0.1'/g" "$workspace/FuelMe_katalog_picklist/db/pravice.PREDLOGA.sql" | catalog
sed -e 's/IME_TESTNE_BAZE/fuelme_local_picklist_catalog/g' -e 's/UPORABNIK_TESTNE_APLIKACIJE/pick_runtime/g' -e "s/@'localhost'/@'127.0.0.1'/g" "$app/db/pravice-inventura.PREDLOGA.sql" | catalog
# QA numbers are generated locally, not imported from the user's catalogue.
catalog -e "INSERT INTO crtne_kode VALUES ('0209990000001','P001',1),('0209990000002','P001',12);"
catalog -e "INSERT INTO premiki_zaloge(idempotencijski_kljuc,tip,serija_id,kosov,do_mesta_id) VALUES ('celovita-qa-eight','ZACETNO',501,6,(SELECT id FROM mesta_zaloge WHERE oznaka='SKLADISCE'));"
cd "$app"
node app-staging.cjs > "$datadir/web.log" 2>&1 &
web_pid=$!
for i in {1..50}; do if curl -fsS "$ORIGIN/erp-picklist-test/prijava" >/dev/null 2>&1; then break; fi; sleep .25; done
if ! node tests/inventory-http.mjs; then cat "$datadir/web.log"; exit 1; fi
if [[ "${FUELME_QA_HOLD:-}" == 1 ]]; then echo "QA odprt: $ORIGIN/erp-picklist-test/inventura"; sleep 200; fi
