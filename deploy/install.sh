#!/bin/sh
# Installs or upgrades STI K on this server. Run it from a clone of the repository; see deploy/README.md.
#   sudo sh deploy/install.sh --with-db     first time, database in a container on this machine
#   sudo sh deploy/install.sh --external    first time, database on an existing MySQL 8.4 server
#   sudo sh deploy/install.sh               upgrade: backup, new version, and back to the old one if it isn't healthy
# Options for the first time: --https (needs tls/cert.pem and tls/key.pem)  --port 80
set -eu
SRC=$(cd "$(dirname "$0")/.." && pwd); DIR=${STIK_DIR:-/opt/sti-kpi}; MODE='' HTTPS='' PORT=80
stop() { echo "STOPPED: $*" >&2; exit 1; }
while [ $# -gt 0 ]; do case $1 in
  --with-db|--external) MODE=$1;; --https) HTTPS=1;; --port) PORT=${2:-}; shift;; *) stop "unknown option $1";; esac; shift; done
case $PORT in ''|*[!0-9]*) stop 'the port is a number';; esac

echo '1. Checks'
[ "$(id -u)" = 0 ] || stop 'run this with sudo'
docker compose version >/dev/null 2>&1 || stop 'Docker with Compose is missing, see step 1 in deploy/README.md'
docker info >/dev/null 2>&1 || stop 'Docker is not running: systemctl enable --now docker'
[ "$(df -Pk "$(docker info -f '{{.DockerRootDir}}')" 2>/dev/null | awk 'NR==2{print $4}' || echo 9999999)" -gt 3000000 ] || stop 'less than 3 GB free for Docker'
umask 077
secret() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
setting() { sed -n "s/^$1=//p" "$DIR/.env" | tail -1; }

if [ ! -f "$DIR/.env" ]; then
  [ -n "$MODE" ] || stop 'first installation: choose --with-db or --external'
  echo "2. Settings in $DIR"
  mkdir -p "$DIR/backups" "$DIR/tls"
  FILES=compose.yaml HOST='' DBPORT=3306 APP='' MIG='' BAK=''
  if [ "$MODE" = --with-db ]; then
    docker volume inspect sti-k-db-data >/dev/null 2>&1 && stop 'a database volume sti-k-db-data exists already. Bring back its settings instead of making new ones'
    FILES=$FILES:compose.db.yaml HOST=db APP=$(secret) MIG=$(secret) BAK=$(secret); echo "MYSQL_ROOT_PASSWORD=$(secret)" > "$DIR/db.env"; fi
  SECURE=false; if [ -n "$HTTPS" ]; then FILES=$FILES:compose.https.yaml SECURE=true; fi
  db() { printf 'DB_HOST=%s\nDB_PORT=%s\nDB_NAME=sti_k\n' "$HOST" "$DBPORT"; }
  { db; printf 'DB_USER=sti_k_app\nDB_PASSWORD=%s\nCOOKIE_SECURE=%s\nTRUST_PROXY=false\nENVIRONMENT_NAME=\nACCESS_TEAM=\nACCESS_AUD=\n' "$APP" "$SECURE"; } > "$DIR/app.env"
  { db; printf 'MIGRATE_USER=sti_k_migrate\nMIGRATE_PASSWORD=%s\n' "$MIG"; } > "$DIR/migrate.env"
  { db; printf 'DB_USER=sti_k_backup\nMYSQL_PWD=%s\n' "$BAK"; } > "$DIR/backup.env"
  printf 'COMPOSE_FILE=%s\nSTIK_PORT=%s\nSTIK_VERSION=\n' "$FILES" "$PORT" > "$DIR/.env"
fi
for f in app.env migrate.env backup.env; do
  grep -Eq '^DB_HOST=.' "$DIR/$f" && grep -Eq '^(DB_PASSWORD|MIGRATE_PASSWORD|MYSQL_PWD)=.' "$DIR/$f" || stop "fill in DB_HOST and the password in $DIR/$f, then run: sudo sh deploy/install.sh   (database and logins: deploy/database.sql)"; done
FILES=$(setting COMPOSE_FILE)
case $FILES in *https*) [ -s "$DIR/tls/cert.pem" ] && [ -s "$DIR/tls/key.pem" ] || stop "put the certificate in $DIR/tls/cert.pem and its key in $DIR/tls/key.pem, then run: sudo sh deploy/install.sh"
  chown -R 1000:1000 "$DIR/tls"; chmod 500 "$DIR/tls";; esac

OLD=$(setting STIK_VERSION)
GIT=$(git -c safe.directory='*' -C "$SRC" rev-parse --short HEAD 2>/dev/null || date +%Y%m%d%H%M%S)
NEW=$(sed -n 's/^ *"version": "\([^"]*\)".*/\1/p' "$SRC/package.json" | head -1)-$GIT
echo "3. Building $NEW"
docker build -q -t "sti-k:$NEW" "$SRC" >/dev/null
if [ -n "$OLD" ]; then echo '4. Backup before the upgrade'; sh "$DIR/backup.sh"; fi

# The files of the running version stay beside the new ones, for switching back.
for f in compose.yaml compose.db.yaml compose.https.yaml backup.sh restore.sh; do
  if [ -f "$DIR/$f" ]; then cp "$DIR/$f" "$DIR/$f.old"; fi; done
cp "$SRC/compose.yaml" "$SRC/compose.db.yaml" "$SRC/compose.https.yaml" "$SRC/deploy/backup.sh" "$SRC/deploy/restore.sh" "$DIR/"
cd "$DIR"
use() { sed -i "s/^STIK_VERSION=.*/STIK_VERSION=$1/" .env; }
back() { if [ -n "$OLD" ]; then
    for f in compose.yaml compose.db.yaml compose.https.yaml backup.sh restore.sh; do if [ -f "$f.old" ]; then cp "$f.old" "$f"; fi; done
    use "$OLD"; docker compose up -d app </dev/null; echo "switched back to $OLD"; else use ''; fi; }
use "$NEW"

case $FILES in *compose.db.yaml*)
  echo '5. Database'
  docker compose up -d db </dev/null || { back; stop 'the database container did not start'; }
  root() { docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -h127.0.0.1 -uroot'; }
  i=0; until echo 'SELECT 1' | root >/dev/null 2>&1; do i=$((i+1)); [ $i -lt 90 ] || { back; stop 'the database did not start: docker logs sti-k-db'; }; sleep 1; done
  value() { sed -n "s/^$2=//p" "$1" | tail -1; }
  sed -e "s/CHANGE_ME_APP/$(value app.env DB_PASSWORD)/" -e "s/CHANGE_ME_MIGRATE/$(value migrate.env MIGRATE_PASSWORD)/" -e "s/CHANGE_ME_BACKUP/$(value backup.env MYSQL_PWD)/" "$SRC/deploy/database.sql" | root;; esac

echo '6. Tables'
docker compose run --rm -T migrate </dev/null || { back; stop 'the database was not updated, see the message above'; }
echo '7. Start'
docker compose up -d app </dev/null || { back; stop 'the app did not start'; }
i=0; until [ "$(docker inspect -f '{{.State.Health.Status}}' sti-k-app 2>/dev/null)" = healthy ]; do
  i=$((i+1)); if [ $i -ge 60 ]; then docker logs --tail 20 sti-k-app; back; stop 'the new version is not healthy'; fi; sleep 1; done
if [ -d /etc/cron.d ]; then printf '# Nightly backup of STI K\n30 1 * * * root sh %s/backup.sh >> %s/backups/backup.log 2>&1\n' "$DIR" "$DIR" > /etc/cron.d/sti-kpi; chmod 644 /etc/cron.d/sti-kpi; fi
docker images sti-k --format '{{.Tag}}' | grep -vxF -e "$NEW" -e "${OLD:-$NEW}" | tail -n +2 | while read -r t; do docker rmi "sti-k:$t" >/dev/null 2>&1 || true; done
echo "DONE: STI K $NEW is running on port $(setting STIK_PORT). Settings: $DIR"
[ -n "$OLD" ] || echo "Next, the first administrator: cd $DIR && sudo docker compose exec app node scripts/create-admin.js admin \"Administrator\""
