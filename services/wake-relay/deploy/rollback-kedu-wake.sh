#!/usr/bin/env bash
# Instant rollback for kedu-wake.service & nginx route.
# Restores pre-deployment nginx site config without touching other host services.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root (sudo)." >&2
  exit 1
fi

BACKUP_DIR="${1:-/var/backups/kedu-wake}"
NGINX_SITE_CONF="${NGINX_SITE_CONF:-/etc/nginx/sites-available/kedu-site.conf}"
systemctl disable --now kedu-wake.service 2>/dev/null || true
if [ -f "$BACKUP_DIR/site.conf.bak" ]; then
  cp -p "$BACKUP_DIR/site.conf.bak" "$NGINX_SITE_CONF"
fi
rm -f /etc/nginx/kedu-wake-route.conf /etc/nginx/conf.d/kedu-wake-limit.conf
nginx -t
systemctl reload nginx
echo "kedu-wake rolled back cleanly; nginx site config restored."
