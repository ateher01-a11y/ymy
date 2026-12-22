#!/bin/sh
# Database dump to /var/backups/ymy (keeps 14 days). Nightly from cron; update.sh calls it with "before-update".
# With BACKUP_PASSPHRASE and BACKUP_REMOTE in .env an encrypted copy also goes to storage outside this server.
# Restore: deploy/README.ru.md, "Бэкапы и восстановление".
set -eu
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
# "|| true": a setting that is not in .env is simply empty.
setting() { grep -E "^$1=" "$APP_DIR/.env" | head -n1 | cut -d= -f2- | tr -d '"' || true; }
DB_URL="$(setting DATABASE_URL)"
DIR="${BACKUP_DIR:-/var/backups/ymy}"
FILE="$DIR/ymy-$(date +%F)${1:+-$1}.dump"
umask 077
mkdir -p "$DIR"
# Written under a temporary name: a broken dump never replaces a good one.
pg_dump -Fc --no-owner --no-acl -d "${DB_URL%%\?*}" -f "$FILE.tmp"
pg_restore --list "$FILE.tmp" >/dev/null
mv "$FILE.tmp" "$FILE"
find "$DIR" -name 'ymy-*.dump*' -mtime +14 -delete

BACKUP_PASSPHRASE="$(setting BACKUP_PASSPHRASE)"
REMOTE="$(setting BACKUP_REMOTE)"
if [ -z "${1:-}" ] && [ -n "$REMOTE" ]; then
  [ -n "$BACKUP_PASSPHRASE" ] || { echo "BACKUP_REMOTE is set without BACKUP_PASSPHRASE: nothing sent" >&2; exit 1; }
  export BACKUP_PASSPHRASE
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -in "$FILE" -out "$FILE.enc"
  rclone copy "$FILE.enc" "$REMOTE"
  rm -f "$FILE.enc"
  date +%s > "$DIR/last-offsite"
fi
echo "$(date '+%F %T') backup ok"
