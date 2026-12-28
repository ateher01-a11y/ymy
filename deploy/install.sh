#!/bin/bash
# First install of the YMY portal on a clean VPS (Ubuntu 22.04/24.04 or Debian 12), as root:
#   DOMAIN=ymy.ru LE_EMAIL=you@example.com ADMIN_EMAILS=you@example.com bash install.sh
# Optional: BRANCH (default main), REPO (default git@github.com:ateher01-a11y/ymy.git),
#           NEON_URL (move the demo data from Neon instead of loading fresh demo data),
#           APP_PORT is fixed at 3000 (see ecosystem.config.cjs).
# Safe to run again: finished steps are skipped, .env and the database are never overwritten.
set -euo pipefail

DOMAIN="${DOMAIN:?set DOMAIN, e.g. DOMAIN=ymy.ru}"
LE_EMAIL="${LE_EMAIL:-}"
BRANCH="${BRANCH:-main}"
REPO="${REPO:-git@github.com:ateher01-a11y/ymy.git}"
ADMIN_EMAILS="${ADMIN_EMAILS:-}"
NEON_URL="${NEON_URL:-}"
APP_USER=ymy
APP_DIR=/opt/ymy/app
NODE_MAJOR=22
PG_MAJOR=17

[ "$(id -u)" = 0 ] || { echo "Run as root (sudo -i)" >&2; exit 1; }
. /etc/os-release
case "$ID" in ubuntu|debian) ;; *) echo "This script is for Ubuntu or Debian, found: $PRETTY_NAME" >&2; exit 1;; esac
as_app() { sudo -u "$APP_USER" -H bash -c "cd '$APP_DIR' 2>/dev/null || cd ~; $*"; }
step() { echo; echo "===== $*"; }

step "1/10 System packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq ca-certificates curl gnupg git nginx certbot python3-certbot-nginx ufw cron dnsutils lsb-release sudo

step "2/10 Swap (the build needs about 3 GB of memory)"
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$MEM_MB" -lt 6000 ] && ! swapon --show | grep -q .; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "4 GB swap added (RAM: ${MEM_MB} MB)"
else
  echo "Not needed (RAM: ${MEM_MB} MB)"
fi

step "3/10 Node.js $NODE_MAJOR and pm2"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_$NODE_MAJOR.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  apt-get update -q && apt-get install -yq nodejs
fi
command -v pm2 >/dev/null || npm install -g pm2
echo "node $(node -v), pm2 $(pm2 -v)"

step "4/10 PostgreSQL $PG_MAJOR"
if ! command -v psql >/dev/null || ! ls /usr/lib/postgresql/ | grep -qx "$PG_MAJOR"; then
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor --yes -o /etc/apt/keyrings/pgdg.gpg
  echo "deb [signed-by=/etc/apt/keyrings/pgdg.gpg] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" > /etc/apt/sources.list.d/pgdg.list
  apt-get update -q && apt-get install -yq "postgresql-$PG_MAJOR"
fi
systemctl enable --now postgresql

step "5/10 User $APP_USER and access to GitHub"
id "$APP_USER" >/dev/null 2>&1 || useradd -m -s /bin/bash "$APP_USER"
install -d -o "$APP_USER" -g "$APP_USER" /opt/ymy /var/log/ymy /var/backups/ymy
KEY=/home/$APP_USER/.ssh/id_ed25519
if [ ! -f "$KEY" ]; then
  sudo -u "$APP_USER" mkdir -p -m 700 "/home/$APP_USER/.ssh"
  sudo -u "$APP_USER" ssh-keygen -q -t ed25519 -N "" -C "ymy-deploy@$(hostname)" -f "$KEY"
fi
sudo -u "$APP_USER" sh -c "ssh-keyscan -t ed25519 github.com >> ~/.ssh/known_hosts 2>/dev/null; sort -u -o ~/.ssh/known_hosts ~/.ssh/known_hosts"
if [ ! -d "$APP_DIR/.git" ]; then
  until sudo -u "$APP_USER" -H git ls-remote "$REPO" >/dev/null 2>&1; do
    echo
    echo "The server needs read access to the private repository. Add this key on GitHub:"
    echo "  github.com/ateher01-a11y/ymy → Settings → Deploy keys → Add deploy key (leave 'Allow write access' off)"
    echo
    cat "$KEY.pub"
    echo
    read -r -p "Press Enter after adding the key... " _
  done
  sudo -u "$APP_USER" -H git clone --branch "$BRANCH" "$REPO" "$APP_DIR"
fi

step "6/10 Database and .env"
if [ ! -f "$APP_DIR/.env" ]; then
  DB_PASS=$(openssl rand -hex 24)
  if sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$APP_USER'" | grep -q 1; then
    sudo -u postgres psql -qc "ALTER ROLE $APP_USER WITH LOGIN PASSWORD '$DB_PASS'"
  else
    sudo -u postgres psql -qc "CREATE ROLE $APP_USER WITH LOGIN PASSWORD '$DB_PASS'"
  fi
  sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='ymy'" | grep -q 1 \
    || sudo -u postgres createdb -O "$APP_USER" ymy
  sed -e "s|^DATABASE_URL=.*|DATABASE_URL=\"postgresql://$APP_USER:$DB_PASS@127.0.0.1:5432/ymy?schema=public\"|" \
      -e "s|^CRON_SECRET=.*|CRON_SECRET=$(openssl rand -hex 32)|" \
      -e "s|^PUBLIC_URL=.*|PUBLIC_URL=https://$DOMAIN|" \
      -e "s|^SITE_URL=.*|SITE_URL=https://$DOMAIN|" \
      -e "s|^ADMIN_EMAILS=.*|ADMIN_EMAILS=$ADMIN_EMAILS|" \
      -e "s|no-reply@ymy.ru|no-reply@$DOMAIN|" \
      "$APP_DIR/deploy/env.production.example" > "$APP_DIR/.env"
  chown "$APP_USER:$APP_USER" "$APP_DIR/.env" && chmod 600 "$APP_DIR/.env"
  echo ".env created: $APP_DIR/.env (database password and CRON_SECRET generated)"
  if [ -n "$NEON_URL" ]; then
    as_app "deploy/migrate-from-neon.sh '$NEON_URL'"
  fi
else
  echo ".env already exists: left as is"
fi

step "7/10 Build and start (5–20 minutes the first time)"
as_app "SKIP_PULL=1 deploy/update.sh"
env PATH="$PATH" pm2 startup systemd -u "$APP_USER" --hp "/home/$APP_USER" >/dev/null
systemctl enable "pm2-$APP_USER" >/dev/null 2>&1 || true

step "8/10 nginx"
sed "s/__DOMAIN__/$DOMAIN/g" "$APP_DIR/deploy/nginx-ymy.conf" > /etc/nginx/sites-available/ymy
ln -sf /etc/nginx/sites-available/ymy /etc/nginx/sites-enabled/ymy
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

step "9/10 Scheduled jobs, backups, firewall"
sed "s|__APP__|$APP_DIR|g" "$APP_DIR/deploy/ymy.cron" > /etc/cron.d/ymy && chmod 644 /etc/cron.d/ymy
cat > /etc/logrotate.d/ymy <<ROT
/var/log/ymy/*.log {
  weekly
  rotate 8
  compress
  missingok
  notifempty
}
ROT
sudo -u "$APP_USER" -H pm2 install pm2-logrotate >/dev/null 2>&1 || true
ufw allow OpenSSH >/dev/null && ufw allow 'Nginx Full' >/dev/null && ufw --force enable >/dev/null
echo "cron: /etc/cron.d/ymy; firewall: SSH, 80, 443"

step "10/10 HTTPS certificate"
SERVER_IP=$(curl -fsS4 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
DNS_IP=$(dig +short A "$DOMAIN" | tail -n1)
if [ "$DNS_IP" = "$SERVER_IP" ] && [ -n "$LE_EMAIL" ]; then
  WWW=""; [ "$(dig +short A "www.$DOMAIN" | tail -n1)" = "$SERVER_IP" ] && WWW="-d www.$DOMAIN"
  certbot --nginx --non-interactive --agree-tos --redirect -m "$LE_EMAIL" -d "$DOMAIN" $WWW
  echo "HTTPS is on: https://$DOMAIN"
else
  echo "Skipped: $DOMAIN points to ${DNS_IP:-nothing}, this server is $SERVER_IP (or LE_EMAIL is empty)."
  echo "After switching the domain's A record to $SERVER_IP, run:"
  echo "  certbot --nginx --redirect -m YOUR_EMAIL -d $DOMAIN -d www.$DOMAIN"
fi

echo
echo "Ready. Check: curl -I http://127.0.0.1:3000/ru   |   logs: sudo -u $APP_USER pm2 logs ymy"
echo "Updates from now on: sudo -u $APP_USER $APP_DIR/deploy/update.sh"
