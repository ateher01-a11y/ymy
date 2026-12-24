#!/bin/sh
# Calls one scheduled job of the portal, the way Vercel Cron did:
#   deploy/cron-call.sh fx | tariffs | sources | comtrade | commodities
# Reads CRON_SECRET from the app's .env; the call goes to the local Node process, not through nginx.
set -eu
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SECRET="$(grep -E '^CRON_SECRET=' "$APP_DIR/.env" | head -n1 | cut -d= -f2- | tr -d '"')"
[ -n "$SECRET" ] || { echo "CRON_SECRET is empty in $APP_DIR/.env" >&2; exit 1; }
curl -fsS --max-time 900 -H "Authorization: Bearer $SECRET" "http://127.0.0.1:3000/api/cron/$1"
echo
