#!/bin/bash
# Updates the portal to the latest code of the branch and restarts it without dropping visitors.
# Run as the "ymy" user from any folder:   /opt/ymy/app/deploy/update.sh
# The first install (install.sh) also uses it; with SKIP_PULL=1 it builds the current files.
set -euo pipefail
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$APP_DIR"
[ -f .env ] || { echo "No $APP_DIR/.env: copy deploy/env.production.example and fill it in" >&2; exit 1; }

if [ "${SKIP_PULL:-0}" != "1" ]; then
  BRANCH="$(git rev-parse --abbrev-ref HEAD)"
  echo "== Fetching branch $BRANCH"
  git fetch --prune origin "$BRANCH"
  git reset --hard "origin/$BRANCH"
fi
echo "== Version: $(git log -1 --format='%h %s')"

# Variables from .env for the build and the scripts (Next.js reads .env itself at run time).
set -a; . ./.env; set +a

echo "== Installing packages"
npm ci --no-audit --no-fund

echo "== Database: client, migrations, demo data on an empty base, admins"
npx prisma generate
npx prisma migrate deploy
npx tsx scripts/deploy-db.ts
npx tsx scripts/blog-build.ts

echo "== Building"
# The live site keeps running on the previous build until the restart below.
NODE_OPTIONS="--max-old-space-size=3072" npx next build

echo "== Restarting"
if pm2 describe ymy >/dev/null 2>&1; then
  pm2 reload ymy --update-env
else
  pm2 start deploy/ecosystem.config.cjs
fi
pm2 save >/dev/null
echo "== Done: $(git log -1 --format='%h %s')"
