#!/usr/bin/env bash
# Zero-leak sealed PRODUCTION importer on Oregon.
# Reads RSA-OAEP-256+A256GCM sealed JSON from stdin or --in <file> (never argv).
# Unseals into /etc/kedu-wake/wake.env (0600) and staged route file, zeroizes & unlinks the one-time prod private key,
# and ONLY activates nginx route + kedu-wake.service when --activate is explicitly passed.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root (sudo)." >&2
  exit 1
fi

KEY_FILE="/etc/kedu-wake/prod-import.key.pem"
ENV_OUT="/etc/kedu-wake/wake.env"
STAGED_ROUTE="/etc/kedu-wake/prod-route.conf.staged"
LIVE_ROUTE="/etc/nginx/kedu-wake-route.conf"
IN_FILE="-"
ACTIVATE="0"

while [ $# -gt 0 ]; do
  case "$1" in
    --in) IN_FILE="$2"; shift 2 ;;
    --activate) ACTIVATE="1"; shift ;;
    *) echo "Usage: $0 [--in <sealed.json>] [--activate]" >&2; exit 2 ;;
  esac
done

if [ ! -f "$KEY_FILE" ]; then
  echo '{"imported":false,"error":"prod_one_time_key_missing_or_already_consumed"}' >&2
  exit 1
fi

mkdir -p /etc/kedu-wake /var/lib/kedu-wake
systemctl stop kedu-wake.service 2>/dev/null || true
rm -f /var/lib/kedu-wake/wake-relay.sqlite /var/lib/kedu-wake/wake-relay.sqlite-wal /var/lib/kedu-wake/wake-relay.sqlite-shm

RECEIPT=$(/usr/bin/node /opt/kedu-wake/import-sealed.mjs import \
  --key-file "$KEY_FILE" \
  --in "$IN_FILE" \
  --env-out "$ENV_OUT" \
  --route-out "$STAGED_ROUTE")

chown kedu-wake:kedu-wake "$ENV_OUT" /etc/kedu-wake /var/lib/kedu-wake
chmod 0600 "$ENV_OUT"
chmod 0700 /etc/kedu-wake /var/lib/kedu-wake
chown root:www-data "$STAGED_ROUTE"
chmod 0640 "$STAGED_ROUTE"

if [ "$ACTIVATE" = "1" ]; then
  cp -p "$STAGED_ROUTE" "$LIVE_ROUTE"
  chown root:www-data "$LIVE_ROUTE"
  chmod 0640 "$LIVE_ROUTE"
  nginx -t >/dev/null
  systemctl reload nginx
  systemctl start kedu-wake.service
  sleep 1
  systemctl is-active kedu-wake.service >/dev/null
  printf '%s\n' "$RECEIPT" | /usr/bin/node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));d.routeActivated=true;console.log(JSON.stringify(d,null,2))"
else
  printf '%s\n' "$RECEIPT" | /usr/bin/node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));d.routeActivated=false;console.log(JSON.stringify(d,null,2))"
fi
