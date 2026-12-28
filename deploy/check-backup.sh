#!/bin/sh
# Tells the operator in Telegram when there is no fresh backup (older than 26 hours), here or outside the server.
set -eu
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
setting() { grep -E "^$1=" "$APP_DIR/.env" | head -n1 | cut -d= -f2- | tr -d '"' || true; }
DIR="${BACKUP_DIR:-/var/backups/ymy}"
BAD=""
[ -n "$(find "$DIR" -name 'ymy-*.dump' -mmin -1560 -size +10k 2>/dev/null | head -n1)" ] || BAD="Нет свежей копии базы на сервере."
if [ -n "$(setting BACKUP_REMOTE)" ] && [ -z "$(find "$DIR" -name last-offsite -mmin -1560 2>/dev/null)" ]; then
  BAD="$BAD Копия базы не ушла во внешнее хранилище."
fi
[ -n "$BAD" ] || { echo "$(date '+%F %T') backups fresh"; exit 0; }
echo "$(date '+%F %T') $BAD" >&2
TOKEN="$(setting TELEGRAM_BOT_TOKEN)"
CHATS="$(setting TELEGRAM_CHAT_ID)"
if [ -n "$TOKEN" ]; then
  for CHAT in $(echo "$CHATS" | tr ',' ' '); do
    # The address with the token goes through stdin, so it is not visible in the list of processes.
    printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$TOKEN" |
      curl -fsS -m 20 -o /dev/null -K - --data-urlencode "chat_id=$CHAT" --data-urlencode "text=YMY: $BAD Журнал: /var/log/ymy/backup.log" || true
  done
fi
exit 1
