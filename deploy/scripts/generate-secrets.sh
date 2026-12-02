#!/usr/bin/env bash
set -euo pipefail

OUT_FILE="${1:-.env}"
if [ -f "$OUT_FILE" ]; then
  echo "Refusing to overwrite existing $OUT_FILE. Pass a new filename or back up $OUT_FILE first." >&2
  exit 1
fi

rand_hex() {
  openssl rand -hex 32
}

PG_ADMIN_PASS="$(rand_hex)"
PG_APP_PASS="$(rand_hex)"
REDIS_PASS="$(rand_hex)"
JWT_SEC="$(rand_hex)"
QR_SEC="$(rand_hex)"
GATE_SEC="$(rand_hex)"
WA_VERIFY="$(rand_hex)"

cp .env.example "$OUT_FILE"
chmod 600 "$OUT_FILE"

sed -i.bak \
  -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${PG_ADMIN_PASS}|" \
  -e "s|^POSTGRES_APP_PASSWORD=.*|POSTGRES_APP_PASSWORD=${PG_APP_PASS}|" \
  -e "s|^DATABASE_URL=.*|DATABASE_URL=postgresql://acadex_app:${PG_APP_PASS}@db:5432/acadex?connection_limit=20\&pool_timeout=15|" \
  -e "s|^DATABASE_MIGRATE_URL=.*|DATABASE_MIGRATE_URL=postgresql://acadex_migrator:${PG_ADMIN_PASS}@db:5432/acadex|" \
  -e "s|^REDIS_PASSWORD=.*|REDIS_PASSWORD=${REDIS_PASS}|" \
  -e "s|^REDIS_URL=.*|REDIS_URL=redis://:${REDIS_PASS}@redis:6379|" \
  -e "s|^JWT_SECRET=.*|JWT_SECRET=${JWT_SEC}|" \
  -e "s|^QR_SIGNING_SECRET=.*|QR_SIGNING_SECRET=${QR_SEC}|" \
  -e "s|^GATE_SECRET=.*|GATE_SECRET=${GATE_SEC}|" \
  -e "s|^WHATSAPP_VERIFY_TOKEN=.*|WHATSAPP_VERIFY_TOKEN=${WA_VERIFY}|" \
  "$OUT_FILE"
rm -f "${OUT_FILE}.bak"

echo "Generated hardened $OUT_FILE (mode 600). Now set APP_DOMAIN, ACME_EMAIL, and third-party API keys."

