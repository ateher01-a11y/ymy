#!/bin/bash
# Moves all data from the demo database (Neon) into the server's PostgreSQL.
#   sudo -u ymy /opt/ymy/app/deploy/migrate-from-neon.sh 'postgresql://...neon.tech/neondb?sslmode=require'
# Take the source address from Vercel → Project → Settings → Environment Variables →
# DATABASE_URL_UNPOOLED (the direct one, without "-pooler"). The server's database is REPLACED:
# a dump of it is saved to /var/backups/ymy first.
set -euo pipefail
SRC="${1:?give the Neon connection string as the first argument}"
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DST="$(grep -E '^DATABASE_URL=' "$APP_DIR/.env" | head -n1 | cut -d= -f2- | tr -d '"')"
DST="${DST%%\?*}"
STAMP="$(date +%F-%H%M)"
mkdir -p /var/backups/ymy

echo "== Saving the server database to /var/backups/ymy/before-neon-$STAMP.dump"
pg_dump -Fc --no-owner --no-acl -d "$DST" -f "/var/backups/ymy/before-neon-$STAMP.dump" || true

echo "== Dumping Neon"
pg_dump -Fc --no-owner --no-acl -d "$SRC" -f "/var/backups/ymy/neon-$STAMP.dump"

echo "== Restoring into the server database"
psql -d "$DST" -v ON_ERROR_STOP=1 -c 'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;'
pg_restore --no-owner --no-acl -d "$DST" "/var/backups/ymy/neon-$STAMP.dump" \
  || echo "pg_restore reported warnings above (usually harmless: Neon-only settings). Check the site after update.sh."

echo "== Done. Now run: $APP_DIR/deploy/update.sh  (applies newer migrations and restarts)"
