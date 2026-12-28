#!/bin/bash
# Updates the portal to the latest code of the branch and restarts it without dropping visitors.
# Run from any folder as root (then the schedule in /etc/cron.d/ymy is updated too) or as the "ymy" user:
#   /opt/ymy/app/deploy/update.sh
# The first install (install.sh) also uses it; with SKIP_PULL=1 it builds the current files.
# Order: database backup, migrations (they only add), build in a separate folder, a trial start of the new
# build on a spare port, swap, restart, check. If the new version does not answer, the previous one comes back.
set -euo pipefail
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
# A copy of this script outside the app folder updates the usual place.
[ -f "$APP_DIR/deploy/update.sh" ] || APP_DIR=/opt/ymy/app
cd "$APP_DIR"
OWNER="$(stat -c %U .)"
CRON=/etc/cron.d/ymy

# As root: the site is updated by its own user, root only installs the schedule.
if [ "$(id -u)" = 0 ] && [ "$OWNER" != root ]; then
  sudo -u "$OWNER" -H env SKIP_PULL="${SKIP_PULL:-0}" TRIAL_PORT="${TRIAL_PORT:-3001}" BY_ROOT=1 bash "$(realpath "$0")"
  NEXT_CRON="$(mktemp)"
  sed "s|__APP__|$APP_DIR|g" deploy/ymy.cron > "$NEXT_CRON"
  if awk -v u="$OWNER" '/^[0-9*]/ && $6 != u { bad = 1 } END { exit bad }' "$NEXT_CRON"; then
    cmp -s "$NEXT_CRON" "$CRON" || { install -m 644 "$NEXT_CRON" "$CRON"; echo "== Schedule updated: $CRON"; }
  else
    echo "Schedule NOT updated: deploy/ymy.cron has a job of another user than $OWNER" >&2
  fi
  rm -f "$NEXT_CRON"
  exit 0
fi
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

# The proxy for outgoing requests lives in .env, which updates never touch. If it was written by hand into a pm2 file
# or only into the running process, it is moved to .env once. An empty OUTBOUND_PROXY= in .env means "no proxy".
remember_proxy() {
  grep -q '^OUTBOUND_PROXY=' .env && return 0
  local found
  found="$( { cat deploy/ecosystem.config.cjs ../ecosystem.config.cjs 2>/dev/null; pm2 jlist 2>/dev/null; } | node -e '
    const t = require("node:fs").readFileSync(0, "utf8").replace(/^\s*\/\/.*$/gm, "");
    const get = (n) => new RegExp(`\\b${n}"?\\s*:\\s*"([^"]+)"`).exec(t)?.[1] ?? "";
    const proxy = get("HTTPS_PROXY"), direct = get("NO_PROXY");
    if (/^https?:\/\/[\w.:@%-]+\/?$/.test(proxy)) console.log(`OUTBOUND_PROXY="${proxy}"` + (/^[\w.,:*-]+$/.test(direct) ? `\nOUTBOUND_NO_PROXY="${direct}"` : ""));
  ' || true)"
  [ -n "$found" ] || return 0
  printf '\n# Proxy for outgoing requests (moved here by update.sh)\n%s\n' "$found" >> .env
  echo "== Proxy settings are saved in .env"
}

# Why the proxy can't be used now; nothing = it works. A real request goes through it the way the site sends one: an open
# port is not enough. Any answer of OpenAI counts, also "no key".
proxy_problem() {
  node --use-env-proxy -e 0 >/dev/null 2>&1 || { echo "Node $(node -v) is too old for it, 22.21 or newer is needed"; return 0; }
  local out=""
  for _ in 1 2; do
    out="$(HTTPS_PROXY="$OUTBOUND_PROXY" NO_PROXY="" timeout -k 2 20 node --use-env-proxy -e '
      const say = (t) => { console.log(t); process.exit(); };
      fetch("https://api.openai.com/v1/models").then((r) => say(`ok ${r.status}`), (e) => say(e.cause?.code || e.cause?.message || e.message));' 2>/dev/null || true)"
    case "$out" in "ok "*) return 0;; esac
    sleep 2
  done
  case "$out" in
    ECONNREFUSED) echo "nothing listens on its address (ECONNREFUSED)";;
    UND_ERR_CONNECT_TIMEOUT) echo "it accepts connections, but nothing comes back from api.openai.com (its own link to the outside is down)";;
    *) echo "a request to api.openai.com does not pass through it (${out:-no answer in 20 seconds})";;
  esac
}

# The settings the running process was started with.
running_proxy() {
  pm2 jlist 2>/dev/null | node -e '
    const t = require("node:fs").readFileSync(0, "utf8"), i = t.indexOf("[{");
    const e = i < 0 ? null : JSON.parse(t.slice(i)).find((p) => p.name === "ymy")?.pm2_env;
    const flag = [e?.node_args ?? []].flat().includes("--use-env-proxy");
    console.log(e?.YMY_OUTBOUND ?? (flag || e?.HTTPS_PROXY ? "by hand" : ""));'
}

# pm2 keeps the flags and variables a process was created with, so other proxy settings need a new process.
start_site() {
  local want=""
  [ -n "${OUTBOUND_PROXY:-}" ] && want="$OUTBOUND_PROXY|${OUTBOUND_NO_PROXY:-}"
  if pm2 describe ymy >/dev/null 2>&1; then
    if [ "$(running_proxy)" = "$want" ]; then pm2 reload ymy --update-env; return; fi
    echo "== Proxy settings changed: the process is created anew"
    pm2 delete ymy
  fi
  pm2 start deploy/ecosystem.config.cjs
}

remember_proxy
if [ "${SKIP_PULL:-0}" != "1" ]; then
  BRANCH="$(git rev-parse --abbrev-ref HEAD)"
  echo "== Fetching branch $BRANCH"
  git fetch --prune origin "$BRANCH"
  git reset --hard "origin/$BRANCH"
  # From here on the new version of this script works.
  SKIP_PULL=1 exec bash "$APP_DIR/deploy/update.sh"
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
PROXY_NOTE=""
export OUTBOUND_PROXY="${OUTBOUND_PROXY:-}" OUTBOUND_NO_PROXY="${OUTBOUND_NO_PROXY:-}"
if [ -n "$OUTBOUND_PROXY" ]; then
  PROBLEM="$(proxy_problem)"
  if [ -n "$PROBLEM" ]; then
    PROXY_NOTE="OFF: $PROBLEM. The site works without it, ChatGPT may not answer. Fix it and run the update again"
    OUTBOUND_PROXY=""
  else
    PROXY_NOTE="on, $(echo "$OUTBOUND_PROXY" | sed 's|//.*@|//|')"
  fi
fi
start_site
if [ -n "$OUTBOUND_PROXY" ] && ! healthy 3000 60; then
  PROXY_NOTE="OFF: the site does not start with it. Look at: pm2 logs ymy"
  OUTBOUND_PROXY=""
  start_site
fi
if ! healthy 3000 60; then
  echo "The new version does not answer, going back" >&2
  [ -d "$PREV" ] && "$APP_DIR/deploy/rollback.sh"
  exit 1
fi
pm2 save >/dev/null
# The health check only proves that the server and the database answer. Pages of each kind are opened too, and what
# failed is shown with the reason from the log, so a broken section is noticed now and not by visitors.
BROKEN=""
for PAGE in /ru /ru/catalog /ru/catalog/metals /ru/hs/2710 /ru/blog; do
  CODE="$(curl -s -m 60 -o /dev/null -w '%{http_code}' "http://127.0.0.1:3000$PAGE" || true)"
  [ "$CODE" = 200 ] || BROKEN="$BROKEN $PAGE ($CODE)"
done
if [ -n "$BROKEN" ]; then
  echo "== WARNING: these pages do not open:$BROKEN. The last errors of the site:" >&2
  pm2 logs ymy --err --nostream --lines 40 >&2 || true
fi
# Customs tariffs take minutes to download: in the background, at low priority, one load at a time. The site already works.
LOG=/var/log/ymy/tariffs.log
[ -w /var/log/ymy ] || LOG=/tmp/ymy-tariffs.log
setsid nohup flock -n /tmp/ymy-tariffs.lock nice -n 19 npx tsx --require ./scripts/server-only.cjs scripts/load-tariffs.ts >>"$LOG" 2>&1 </dev/null &
echo "Customs tariffs are loading in the background, the site does not wait for them. Log: $LOG"
if [ "${BY_ROOT:-0}" != 1 ] && [ -f "$CRON" ] && ! sed "s|__APP__|$APP_DIR|g" deploy/ymy.cron | cmp -s - "$CRON"; then
  echo "The schedule $CRON is older than the code: run this script as root once to update it"
fi
[ -z "$PROXY_NOTE" ] || echo "== Proxy: $PROXY_NOTE"
echo "== Done: $(git log -1 --format='%h %s')"
