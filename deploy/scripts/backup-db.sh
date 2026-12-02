#!/usr/bin/env bash
# ==============================================================================
# ACADEX Encrypted Daily PostgreSQL Backup Script
# ==============================================================================
# Runs `pg_dump -Fc` (compressed custom format), encrypts with `age` (preferred)
# or `gpg`, generates a SHA-256 checksum, rotates local backups (>30 days),
# and optionally pushes to offsite object storage via `rclone`.
#
# Cron example (daily at 02:15 AM):
#   15 2 * * * /opt/acadex/deploy/scripts/backup-db.sh >> /var/log/acadex-backup.log 2>&1
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"

if [ -f "$ROOT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env"
  set +a
fi

BACKUP_DIR="${BACKUP_DIR:-/var/backups/acadex}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.prod.yml}"
PG_USER="${POSTGRES_USER:-acadex_migrator}"
PG_DB="${POSTGRES_DB:-acadex}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

RAW_DUMP="$BACKUP_DIR/acadex_${TIMESTAMP}.dump"
trap 'rm -f "$RAW_DUMP"' EXIT

echo "[$(date -u +%FT%TZ)] Starting PostgreSQL backup of database '$PG_DB'..."

if command -v docker >/dev/null 2>&1 && docker compose -f "$COMPOSE_FILE" ps -q db >/dev/null 2>&1; then
  docker compose -f "$COMPOSE_FILE" exec -T db \
    pg_dump -U "$PG_USER" -d "$PG_DB" -Fc --no-owner --no-acl > "$RAW_DUMP"
elif [ -n "${DATABASE_MIGRATE_URL:-}" ]; then
  pg_dump "$DATABASE_MIGRATE_URL" -Fc --no-owner --no-acl > "$RAW_DUMP"
else
  echo "ERROR: Neither running Docker 'db' container nor DATABASE_MIGRATE_URL found." >&2
  exit 1
fi

if [ ! -s "$RAW_DUMP" ]; then
  echo "ERROR: Dump file is empty — aborting." >&2
  exit 1
fi

ENCRYPTED_FILE=""
if [ -n "${BACKUP_AGE_RECIPIENT:-}" ]; then
  command -v age >/dev/null 2>&1 || { echo "ERROR: 'age' is required when BACKUP_AGE_RECIPIENT is set." >&2; exit 1; }
  ENCRYPTED_FILE="${RAW_DUMP}.age"
  age -r "$BACKUP_AGE_RECIPIENT" -o "$ENCRYPTED_FILE" "$RAW_DUMP"
elif [ -n "${BACKUP_GPG_RECIPIENT:-}" ]; then
  command -v gpg >/dev/null 2>&1 || { echo "ERROR: 'gpg' is required when BACKUP_GPG_RECIPIENT is set." >&2; exit 1; }
  ENCRYPTED_FILE="${RAW_DUMP}.gpg"
  gpg --batch --yes --trust-model always -e -r "$BACKUP_GPG_RECIPIENT" -o "$ENCRYPTED_FILE" "$RAW_DUMP"
else
  echo "ERROR: Set BACKUP_AGE_RECIPIENT or BACKUP_GPG_RECIPIENT in .env — refusing to store unencrypted student PII backups." >&2
  exit 1
fi

chmod 600 "$ENCRYPTED_FILE"
sha256sum "$ENCRYPTED_FILE" > "${ENCRYPTED_FILE}.sha256"
rm -f "$RAW_DUMP"

echo "[$(date -u +%FT%TZ)] Encrypted backup created: $ENCRYPTED_FILE ($(du -h "$ENCRYPTED_FILE" | awk '{print $1}'))"

if [ -n "${BACKUP_RCLONE_REMOTE:-}" ]; then
  command -v rclone >/dev/null 2>&1 || { echo "ERROR: 'rclone' not installed for offsite sync." >&2; exit 1; }
  echo "[$(date -u +%FT%TZ)] Uploading backup to $BACKUP_RCLONE_REMOTE..."
  rclone copy "$ENCRYPTED_FILE" "$BACKUP_RCLONE_REMOTE"
  rclone copy "${ENCRYPTED_FILE}.sha256" "$BACKUP_RCLONE_REMOTE"
fi

# Rotate expired local backups
find "$BACKUP_DIR" -type f \( -name "acadex_*.dump.age*" -o -name "acadex_*.dump.gpg*" \) -mtime "+${RETENTION_DAYS}" -delete
echo "[$(date -u +%FT%TZ)] Backup & rotation completed successfully."

