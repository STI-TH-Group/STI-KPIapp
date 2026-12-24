#!/bin/bash
# Creates schema sti_kpi in the MySQL 8 Docker container on this server.
# Usage (as root):  bash kpi.sh [container-name]
# Needs install_mysql8.sql in the same folder. Safe to run twice.
cd "$(dirname "$0")" || exit 1
SQL=install_mysql8.sql
[ -f "$SQL" ] || { echo "ERROR: $SQL not found in $(pwd)"; exit 1; }

C="$1"
if [ -z "$C" ]; then
  LIST=$(docker ps --format '{{.Names}} {{.Image}}' | awk '$2 ~ /(^|\/)mysql(-server)?(:|@|$)/ {print $1}')
  if [ "$(echo "$LIST" | grep -c .)" -ne 1 ]; then
    echo "Could not pick one running MySQL container. Containers here:"
    docker ps -a --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'
    echo "Run again with the name:  bash kpi.sh NAME"
    exit 1
  fi
  C="$LIST"
fi
echo "Container: $C"

read -rsp "MySQL root password (nothing shows while typing): " MYSQL_PWD; echo
export MYSQL_PWD
my() { docker exec -i -e MYSQL_PWD "$C" mysql -uroot "$@"; }

V=$(my -N -e "SELECT VERSION()" </dev/null) || { echo "ERROR: could not log in. Nothing was changed."; exit 1; }
echo "MySQL version: $V"
case "$V" in *MariaDB*|5.*) echo "ERROR: this is not MySQL 8. Nothing was changed."; exit 1;; esac

my < "$SQL" >/dev/null || { echo "ERROR: install stopped, see the message above."; exit 1; }

N=$(my -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='sti_kpi'" </dev/null)
my -t -e "SHOW TABLES FROM sti_kpi" </dev/null
if [ "$N" = 22 ]; then echo "OK: sti_kpi has 22 tables"; else echo "CHECK: expected 22 tables, found $N"; fi

echo "Data storage:"
M=$(docker inspect "$C" --format '{{range .Mounts}}{{.Type}} {{.Source}} -> {{.Destination}}{{"\n"}}{{end}}')
echo "$M"
echo "$M" | grep -q -- '-> /var/lib/mysql$' || echo "WARNING: /var/lib/mysql is not on a volume. Data is lost if the container is removed."
