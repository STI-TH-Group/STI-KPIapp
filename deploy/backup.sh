#!/bin/sh
# Writes backups/sti-k-<time>.sql.gz and keeps 30 days. Runs every night, and before every upgrade and restore.
set -eu
cd "$(dirname "$0")"; umask 077; mkdir -p backups
FILE=backups/sti-k-$(date +%Y%m%d-%H%M%S).sql.gz
docker compose run --rm -T mysql 'exec mysqldump -h"$DB_HOST" -P"$DB_PORT" -u"$DB_USER" --ssl-mode=REQUIRED --single-transaction --no-tablespaces --set-gtid-purged=OFF --skip-triggers --skip-add-locks --default-character-set=utf8mb4 "$DB_NAME"' </dev/null | gzip > "$FILE.part"
# A dump that was cut off has no last line.
if gzip -dc "$FILE.part" | tail -1 | grep -q 'Dump completed'; then mv "$FILE.part" "$FILE"; else rm -f "$FILE.part"; echo 'BACKUP FAILED' >&2; exit 1; fi
find backups -name 'sti-k-*.sql.gz' -mtime +30 -exec rm -f {} +
echo "$(date '+%F %T') $FILE $(wc -c < "$FILE") bytes"
