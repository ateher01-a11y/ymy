#!/bin/sh
# Nightly database dump to /var/backups/ymy (keeps the last 14). Restore:
#   pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" /var/backups/ymy/ymy-YYYY-MM-DD.dump
set -eu
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DB_URL="$(grep -E '^DATABASE_URL=' "$APP_DIR/.env" | head -n1 | cut -d= -f2- | tr -d '"')"
DIR=/var/backups/ymy
mkdir -p "$DIR"
pg_dump -Fc --no-owner --no-acl -d "${DB_URL%%\?*}" -f "$DIR/ymy-$(date +%F).dump"
find "$DIR" -name 'ymy-*.dump' -mtime +14 -delete
echo "$(date '+%F %T') backup ok"
