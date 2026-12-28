#!/bin/sh
# Puts a backup back: everything in the database is replaced. Usage: sudo sh restore.sh <file.sql.gz>
set -eu
FILE=$(realpath "${1:?which file? See the folder backups}"); cd "$(dirname "$0")"
gzip -dc "$FILE" | tail -1 | grep -q 'Dump completed' || { echo 'STOPPED: the file is not a complete backup' >&2; exit 1; }
printf 'Everything entered after this backup will be lost. Type RESTORE to go on: '; read -r answer; [ "$answer" = RESTORE ] || { echo 'Nothing was changed'; exit 1; }
sh ./backup.sh
docker compose stop app
MIGRATE_USER=$(sed -n 's/^MIGRATE_USER=//p' migrate.env) MIGRATE_PASSWORD=$(sed -n 's/^MIGRATE_PASSWORD=//p' migrate.env); export MIGRATE_USER MIGRATE_PASSWORD
sql() { docker compose run --rm -T -e MIGRATE_USER -e MIGRATE_PASSWORD mysql 'MYSQL_PWD="$MIGRATE_PASSWORD" exec mysql -N -h"$DB_HOST" -P"$DB_PORT" -u"$MIGRATE_USER" --ssl-mode=REQUIRED --default-character-set=utf8mb4 "$DB_NAME"'; }
TABLES=$(echo "SELECT GROUP_CONCAT(CONCAT('\`', table_name, '\`')) FROM information_schema.tables WHERE table_schema = DATABASE()" | { echo 'SET SESSION group_concat_max_len = 100000;'; cat; } | sql)
if [ -n "$TABLES" ] && [ "$TABLES" != NULL ]; then echo "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE $TABLES;" | sql; fi
gzip -dc "$FILE" | sql
# An older backup gets the tables of the version installed now.
docker compose run --rm -T migrate </dev/null
docker compose up -d app </dev/null
echo "Restored $FILE"
