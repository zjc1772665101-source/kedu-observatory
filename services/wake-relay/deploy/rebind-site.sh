#!/usr/bin/env bash
# Atomically provision isolated staging or prod pairing for kedu-wake.service on Oregon.
# Rotates URL prefix, auth token, AES-GCM control/vault keys, scope, and clears prior SQLite state.
# Never prints secrets to stdout.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root (sudo)." >&2
  exit 1
fi

ENV_NAME="${1:-}"
OWNER_SHA256="${2:-}"
EPOCH="${3:-1}"
ORIGIN="${KEDU_WAKE_ORIGIN:-https://relay.example.com}"

if [[ ! "$ENV_NAME" =~ ^(staging|prod|selftest)$ ]]; then
  echo "Usage: $0 <staging|prod|selftest> <OWNER_SHA256_64HEX> [epoch]" >&2
  exit 2
fi
if [[ ! "$OWNER_SHA256" =~ ^[a-f0-9]{64}$ ]]; then
  echo "Invalid OWNER_SHA256 (must be 64 lowercase hex)." >&2
  exit 2
fi

HANDOFF_DIR="/root/kedu-wake-handoff/${ENV_NAME}"
rm -rf "$HANDOFF_DIR"
mkdir -p "$HANDOFF_DIR" /etc/kedu-wake /var/lib/kedu-wake
chmod 700 /root/kedu-wake-handoff "$HANDOFF_DIR"

# Generate fresh isolated bundle into root-only 0600 files
SUMMARY=$(/usr/bin/node /opt/kedu-wake/cli.mjs keygen \
  --owner-sha256 "$OWNER_SHA256" \
  --origin "$ORIGIN" \
  --epoch "$EPOCH" \
  --out-dir "$HANDOFF_DIR")

WAKE_PATH=$(grep '^KEDU_WAKE_PATH=' "$HANDOFF_DIR/oregon.env" | cut -d= -f2-)

# Stop service cleanly before resetting state dir for clean environment switch
systemctl stop kedu-wake.service 2>/dev/null || true
rm -f /var/lib/kedu-wake/wake-relay.sqlite /var/lib/kedu-wake/wake-relay.sqlite-wal /var/lib/kedu-wake/wake-relay.sqlite-shm

install -o kedu-wake -g kedu-wake -m 0600 "$HANDOFF_DIR/oregon.env" /etc/kedu-wake/wake.env
chown -R kedu-wake:kedu-wake /etc/kedu-wake /var/lib/kedu-wake
chmod 700 /etc/kedu-wake /var/lib/kedu-wake

# Write isolated nginx exact-path snippet (root:www-data 0640)
cat > /etc/nginx/kedu-wake-route.conf <<EOF
location = ${WAKE_PATH} {
    limit_except POST { deny all; }
    limit_req zone=kedu_wake_rl burst=20 nodelay;
    if (\$http_cf_ray = "") { return 444; }
    if (\$http_x_kedu_relay_auth = "") { return 403; }
    client_max_body_size 16k;
    proxy_pass http://127.0.0.1:18930;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header CF-Ray \$http_cf_ray;
    proxy_set_header X-Kedu-Relay-Auth \$http_x_kedu_relay_auth;
    proxy_set_header Content-Type \$http_content_type;
    proxy_read_timeout 12s;
    proxy_connect_timeout 3s;
    access_log off;
}
EOF
chown root:www-data /etc/nginx/kedu-wake-route.conf
chmod 0640 /etc/nginx/kedu-wake-route.conf

nginx -t
systemctl reload nginx
systemctl start kedu-wake.service
sleep 1
systemctl is-active kedu-wake.service >/dev/null

printf '%s\n' "$SUMMARY"
