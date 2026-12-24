#!/usr/bin/env bash
# Usage:  bash deploy.sh [PORT]
# Default port: 8090 (80 & 8080 are taken on this VPS)
# Run as root on the VPS.
set -euo pipefail
PORT="${1:-8090}"
WEBROOT="/var/www/movieverse"

echo "==> Building MovieVerse..."
npm ci --no-audit --no-fund
npm run build

echo "==> Ensuring nginx is installed..."
if ! command -v nginx >/dev/null 2>&1; then
  if command -v apt-get >/dev/null 2>&1; then
    apt-get update -qq && apt-get install -y -qq nginx
  elif command -v dnf >/dev/null 2>&1; then
    dnf install -y -q nginx
  elif command -v yum >/dev/null 2>&1; then
    yum install -y -q nginx
  else
    echo "No supported package manager found (need apt/dnf/yum)."; exit 1
  fi
fi

echo "==> Deploying to $WEBROOT (port $PORT)..."
mkdir -p "$WEBROOT"
rm -rf "$WEBROOT"/*
cp -r dist/. "$WEBROOT/"

# Write nginx config (Debian/Ubuntu vs RHEL/Fedora)
if [ -d /etc/nginx/sites-available ]; then
  CONF=/etc/nginx/sites-available/movieverse.conf
  ln -sf "$CONF" /etc/nginx/sites-enabled/movieverse.conf
  [ -f /etc/nginx/sites-enabled/default ] && rm -f /etc/nginx/sites-enabled/default
else
  CONF=/etc/nginx/conf.d/movieverse.conf
fi

cat > "$CONF" <<NGINX
server {
    listen ${PORT};
    server_name _;
    root ${WEBROOT};
    index index.html;
    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;
    location / {
        try_files \$uri \$uri/ /index.html;
    }
    location ~* \.(js|css|woff2?|svg|png|webp|json)\$ {
        expires 30d;
        add_header Cache-Control "public";
    }
}
NGINX
echo "Wrote $CONF"

nginx -t
systemctl enable --now nginx 2>/dev/null || true
systemctl reload nginx 2>/dev/null || systemctl start nginx

IP=$(curl -s4 --max-time 5 ifconfig.me || echo "YOUR-VPS-IP")
echo ""
echo "======================================================"
echo "  MovieVerse is live:   http://${IP}:${PORT}"
echo "======================================================"
