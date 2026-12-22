#!/bin/bash
# Updates the portal to the latest code of the branch and restarts it without dropping visitors.
# Run as the "ymy" user from any folder:   /opt/ymy/app/deploy/update.sh
# The first install (install.sh) also uses it; with SKIP_PULL=1 it builds the current files.
# Order: database backup, migrations (they only add), build in a separate folder, a trial start of the new
# build on a spare port, swap, restart, check. If the new version does not answer, the previous one comes back.
set -euo pipefail
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$APP_DIR"
[ -f .env ] || { echo "No $APP_DIR/.env: copy deploy/env.production.example and fill it in" >&2; exit 1; }
NEW=.next-new
PREV=.next-prev
TRIAL_PORT="${TRIAL_PORT:-3001}"

# healthy PORT SECONDS: waits until the site on this port answers and reaches its database.
healthy() {
  for _ in $(seq 1 "$2"); do
    curl -fsS -m 5 "http://127.0.0.1:$1/api/health" 2>/dev/null | grep -q '"ok":true' && return 0
    sleep 1
  done
  return 1
}

if [ "${SKIP_PULL:-0}" != "1" ]; then
  BRANCH="$(git rev-parse --abbrev-ref HEAD)"
  echo "== Fetching branch $BRANCH"
  git fetch --prune origin "$BRANCH"
  git reset --hard "origin/$BRANCH"
fi
echo "== Version: $(git log -1 --format='%h %s')"

# Variables from .env for the build and the scripts (Next.js reads .env itself at run time).
set -a; . ./.env; set +a
export BUILD_SHA="$(git rev-parse HEAD)"

# The running site still uses node_modules, so they are reinstalled only when the list of packages changed.
if ! cmp -s package-lock.json node_modules/.ymy-lock; then
  echo "== Installing packages"
  npm ci --no-audit --no-fund
  cp package-lock.json node_modules/.ymy-lock
fi

if [ -d .next ]; then
  echo "== Database backup"
  "$APP_DIR/deploy/backup-db.sh" before-update
fi

echo "== Database: client, migrations, demo data on an empty base, admins"
npx prisma generate
npx prisma migrate deploy
npx tsx scripts/deploy-db.ts
npx tsx scripts/blog-build.ts

echo "== Building"
# The live site keeps running on the previous build until the swap below.
rm -rf "$NEW"
NEXT_DIST_DIR="$NEW" NODE_OPTIONS="--max-old-space-size=3072" npx next build

echo "== Trial start on port $TRIAL_PORT"
NEXT_DIST_DIR="$NEW" NODE_ENV=production node node_modules/next/dist/bin/next start -p "$TRIAL_PORT" -H 127.0.0.1 >/tmp/ymy-trial.log 2>&1 &
TRIAL=$!
trap 'kill "$TRIAL" 2>/dev/null || true' EXIT
if ! healthy "$TRIAL_PORT" 60 || ! curl -fsS -m 30 -o /dev/null "http://127.0.0.1:$TRIAL_PORT/ru"; then
  echo "The new version does not start. The site keeps working on the previous one. Log: /tmp/ymy-trial.log" >&2
  exit 1
fi
kill "$TRIAL"; wait "$TRIAL" 2>/dev/null || true
trap - EXIT

echo "== Switching"
rm -rf "$PREV"
[ -d .next ] && mv .next "$PREV"
mv "$NEW" .next
if pm2 describe ymy >/dev/null 2>&1; then
  pm2 reload ymy --update-env
else
  pm2 start deploy/ecosystem.config.cjs
fi
if ! healthy 3000 60; then
  echo "The new version does not answer, going back" >&2
  [ -d "$PREV" ] && "$APP_DIR/deploy/rollback.sh"
  exit 1
fi
pm2 save >/dev/null
# Customs tariffs take minutes to download: in the background, at low priority, one load at a time. The site already works.
LOG=/var/log/ymy/tariffs.log
[ -w /var/log/ymy ] || LOG=/tmp/ymy-tariffs.log
setsid nohup flock -n /tmp/ymy-tariffs.lock nice -n 19 npx tsx --require ./scripts/server-only.cjs scripts/load-tariffs.ts >>"$LOG" 2>&1 </dev/null &
echo "Customs tariffs are loading in the background, the site does not wait for them. Log: $LOG"
echo "== Done: $(git log -1 --format='%h %s')"
