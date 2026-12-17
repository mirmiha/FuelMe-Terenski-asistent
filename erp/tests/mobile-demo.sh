#!/usr/bin/env bash
# Disposable database only. Never accept a caller's database or credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
test -f build-erp/handler.js || { echo 'Najprej izvedi npm ci in npm run build.'; exit 1; }
umask 077
tmp=$(mktemp -d)
export FUELME_ADMIN_AUTH_FILE="$tmp/admin.json"
export FUELME_QA_PASSWORD_FILE="${FUELME_QA_PASSWORD_FILE:-$tmp/password}"
export FUELME_DB_NAME=fuelme_local_picklist_catalog FUELME_DB_USER=mobile_demo
export FUELME_DB_HOST=127.0.0.1 FUELME_MOBILE_TEST=1 HOST=127.0.0.1 PORT=3000
export FUELME_BASE_PATH=/erp-picklist-test ORIGIN=http://127.0.0.1:3000
export FUELME_DB_PASSWORD
FUELME_DB_PASSWORD=$(openssl rand -hex 24)
export MARIADB_DATABASE="$FUELME_DB_NAME" MARIADB_USER="$FUELME_DB_USER" MARIADB_PASSWORD="$FUELME_DB_PASSWORD"
container=$(docker run --rm -d -p 127.0.0.1::3306 -e MARIADB_RANDOM_ROOT_PASSWORD=1 \
  -e MARIADB_DATABASE -e MARIADB_USER -e MARIADB_PASSWORD mariadb:10.11)
cleanup() {
  if [[ -n ${web:-} ]]; then kill "$web" 2>/dev/null || true; fi
  docker stop "$container" >/dev/null || true
  if [[ -n ${created:-} ]]; then unlink "$FUELME_QA_PASSWORD_FILE"; fi
  unlink "$FUELME_ADMIN_AUTH_FILE" 2>/dev/null || true
  rmdir "$tmp"
}
trap cleanup EXIT
export FUELME_DB_PORT
FUELME_DB_PORT=$(docker port "$container" 3306/tcp | cut -d: -f2)
for i in {1..90}; do
  if docker exec "$container" healthcheck.sh --connect --innodb_initialized >/dev/null 2>&1; then break; fi
  sleep 1
done
sql() {
  docker exec -i "$container" sh -c 'MYSQL_PWD="$MARIADB_PASSWORD" mariadb -u "$MARIADB_USER" "$MARIADB_DATABASE"'
}
for file in db/00{1,2,6,7}_*.sql; do sql < "$file"; done
sql <<'SQL'
INSERT INTO dobavitelji (id,naziv) VALUES (1,'Demo');
INSERT INTO izdelki (id,naziv,dobavitelj_id,kategorija) VALUES
  ('P001','Testna voda',1,'Demo'),('P002','Testni sok',1,'Demo');
INSERT INTO crtne_kode VALUES ('0209990000001','P001',1);
INSERT INTO mesta_zaloge (id,oznaka) VALUES (1,'SKLADISCE');
INSERT INTO serije_zaloge (id,izdelek_id,rok_trajanja,natancnost_roka) VALUES (1,'P001','2031-05-01','DAN');
INSERT INTO premiki_zaloge (idempotencijski_kljuc,tip,serija_id,kosov,do_mesta_id)
  VALUES ('mobile-demo','ZACETNO',1,5,1);
SQL
node --input-type=module <<'JS'
import {randomBytes, scryptSync} from 'node:crypto';
import {writeFileSync} from 'node:fs';
const password = randomBytes(10).toString('hex');
const salt = randomBytes(16);
writeFileSync(process.env.FUELME_ADMIN_AUTH_FILE, JSON.stringify({
  version: 1, salt: salt.toString('hex'), hash: scryptSync(password, salt, 32).toString('hex'),
  sessionKey: randomBytes(32).toString('hex')
}), {flag:'wx',mode:0o600});
writeFileSync(process.env.FUELME_QA_PASSWORD_FILE, password+'\n', {flag:'wx',mode:0o600});
JS
created=1
echo "Datoteka z začasnim geslom: $FUELME_QA_PASSWORD_FILE"
node app-staging.cjs &
web=$!
wait "$web"
