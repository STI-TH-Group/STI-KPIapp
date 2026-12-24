#!/bin/bash
# Second step after kpi.sh: applies migration 009 and creates the app's MySQL account.
# Usage (as root):  bash kpi2.sh [container-name]
# Needs 009_entry_submission.sql in the same folder. Safe to run again (also to change the app password).
cd "$(dirname "$0")" || exit 1
SQL=009_entry_submission.sql
[ -f "$SQL" ] || { echo "ERROR: $SQL not found in $(pwd)"; exit 1; }
APP=sti_kpi_app
APP_HOST="${APP_HOST:-192.168.90.220}"   # the only computer this account may connect from

C="$1"
if [ -z "$C" ]; then
  LIST=$(docker ps --format '{{.Names}} {{.Image}}' | awk '$2 ~ /(^|\/)mysql(-server)?(:|@|$)/ {print $1}')
  if [ "$(echo "$LIST" | grep -c .)" -ne 1 ]; then
    echo "Could not pick one running MySQL container. Containers here:"
    docker ps -a --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'
    echo "Run again with the name:  bash kpi2.sh NAME"
    exit 1
  fi
  C="$LIST"
fi
echo "Container: $C"

read -rp "MySQL admin user (press Enter for root): " ADMIN; ADMIN="${ADMIN:-root}"
read -rsp "MySQL password of $ADMIN (nothing shows while typing): " MYSQL_PWD; echo
export MYSQL_PWD
my() { docker exec -i -e MYSQL_PWD "$C" mysql -u"$ADMIN" --default-character-set=utf8mb4 "$@"; }
val() { my -N -e "$1" </dev/null; }

val "SELECT 1" >/dev/null || { echo "ERROR: could not log in. Nothing was changed."; exit 1; }
[ "$(val "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='sti_kpi' AND table_name IN ('org_unit','period','base_kpi','schema_migration')")" = 4 ] \
  || { echo "ERROR: sti_kpi is not installed here. Run kpi.sh first. Nothing was changed."; exit 1; }

[ "$(val "SELECT COUNT(*) FROM information_schema.user_privileges WHERE privilege_type='CREATE USER' AND is_grantable='YES' AND grantee=CONCAT(\"'\",REPLACE(CURRENT_USER(),'@',\"'@'\"),\"'\")")" = 1 ] \
  || { echo "ERROR: $ADMIN may not create accounts. Use a full admin user. Nothing was changed."; exit 1; }

# 1) Tables
my sti_kpi < "$SQL" || { echo "ERROR: the table step stopped, see the message above."; exit 1; }
N=$(val "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='sti_kpi'")
D=$(val "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='sti_kpi' AND table_name='base_kpi' AND column_name='detail_json'")
if [ "$N" = 23 ] && [ "$D" = 1 ]; then echo "OK 1/2: sti_kpi has 23 tables"; else echo "ERROR: expected 23 tables and base_kpi.detail_json, found $N and $D"; exit 1; fi

# 2) Account: rights on sti_kpi only
HAS=$(val "SELECT COUNT(*) FROM mysql.user WHERE user='$APP' AND host='$APP_HOST'")
echo
echo "Password for the app account $APP (NOT the password of $ADMIN)."
echo "At least 12 letters or numbers. Write it down: the app on $APP_HOST needs it."
[ "$HAS" = 1 ] && echo "The account exists already. Press Enter to keep its password."
while :; do
  read -rsp "New app password: " P1 || { echo; echo "ERROR: no password given. Account not changed."; exit 1; }; echo
  [ -z "$P1" ] && [ "$HAS" = 1 ] && break
  if ! [[ "$P1" =~ ^[A-Za-z0-9._@#%+=-]{12,64}$ ]]; then echo "Use 12 to 64 English letters, numbers or . _ @ # % + = -"; continue; fi
  [ "$P1" = "$MYSQL_PWD" ] && { echo "Do not reuse the password of $ADMIN."; continue; }
  read -rsp "Same password again: " P2; echo
  [ "$P1" = "$P2" ] && break
  echo "The two passwords differ. Try again."
done
{
  if [ -n "$P1" ]; then
    printf "CREATE USER IF NOT EXISTS '%s'@'%s' IDENTIFIED BY '%s';\n" "$APP" "$APP_HOST" "$P1"
    printf "ALTER USER '%s'@'%s' IDENTIFIED BY '%s';\n" "$APP" "$APP_HOST" "$P1"
  fi
  printf 'GRANT ALL PRIVILEGES ON `sti\\_kpi`.* TO '"'%s'@'%s'"';\n' "$APP" "$APP_HOST"
} | my || { echo "ERROR: the account step stopped, see the message above. The tables are fine."; exit 1; }

echo "Rights of the account:"
val "SHOW GRANTS FOR '$APP'@'$APP_HOST'"
echo "OK 2/2: account $APP is ready, from $APP_HOST only"
