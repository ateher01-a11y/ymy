#!/bin/bash
# Puts the previous build of the site back (update.sh keeps one). Run as the "ymy" user:
#   /opt/ymy/app/deploy/rollback.sh
# The database stays as it is: migrations only add tables and columns, so the previous build works with it.
set -euo pipefail
cd "$(cd "$(dirname "$0")/.." && pwd)"
[ -d .next-prev ] || { echo "No previous build to go back to" >&2; exit 1; }
rm -rf .next-failed
mv .next .next-failed
mv .next-prev .next
pm2 reload ymy --update-env
echo "Previous build is running. The failed one is in .next-failed"
