#!/usr/bin/env bash
# ==============================================================================
# ACADEX Monthly Automated Backup Restore Verification Script
# ==============================================================================
# Decrypts the most recent backup, verifies its SHA-256 checksum, restores it
# into an ephemeral PostgreSQL database (`acadex_restore_verify`), checks core
# table accessibility, and drops the ephemeral database cleanly.
#
# Required env:
#   BACKUP_AGE_IDENTITY=/root/acadex-backup.key   (for .age backups)
#   OR GPG private key in keyring                 (for .gpg backups)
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
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.prod.yml}"
PG_USER="${POSTGRES_USER:-acadex_migrator}"
TEST_DB="acadex_restore_verify"

LATEST_FILE="$(find "$BACKUP_DIR" -maxdepth 1 -type f \( -name "acadex_*.dump.age" -o -name "acadex_*.dump.gpg" \) | sort | tail -n 1)"
if [ -z "$LATEST_FILE" ]; then
  echo "ERROR: No encrypted backup files found in $BACKUP_DIR" >&2
  exit 1
fi

echo "[$(date -u +%FT%TZ)] Verifying latest backup: $LATEST_FILE"

if [ -f "${LATEST_FILE}.sha256" ]; then
  sha256sum -c "${LATEST_FILE}.sha256"
fi

TMP_DUMP="$(mktemp /tmp/acadex_restore_XXXXXX.dump)"
cleanup() {
  rm -f "$TMP_DUMP"
  docker compose -f "$COMPOSE_FILE" exec -T db \
    psql -U "$PG_USER" -d postgres -c "DROP DATABASE IF EXISTS ${TEST_DB};" >/dev/null 2>&1 || true
}
trap cleanup EXIT

if [[ "$LATEST_FILE" == *.age ]]; then
  if [ -z "${BACKUP_AGE_IDENTITY:-}" ] || [ ! -f "$BACKUP_AGE_IDENTITY" ]; then
    echo "ERROR: Set BACKUP_AGE_IDENTITY to your age private key path." >&2
    exit 1
  fi
  age -d -i "$BACKUP_AGE_IDENTITY" -o "$TMP_DUMP" "$LATEST_FILE"
else
  gpg --batch --yes -d -o "$TMP_DUMP" "$LATEST_FILE"
fi

docker compose -f "$COMPOSE_FILE" exec -T db psql -U "$PG_USER" -d postgres -v ON_ERROR_STOP=1 <<SQL
DROP DATABASE IF EXISTS ${TEST_DB};
CREATE DATABASE ${TEST_DB};
SQL

docker compose -f "$COMPOSE_FILE" exec -T db \
  pg_restore -U "$PG_USER" -d "$TEST_DB" --no-owner --no-acl < "$TMP_DUMP"

echo "[$(date -u +%FT%TZ)] Running sanity row-count checks on restored DB..."
docker compose -f "$COMPOSE_FILE" exec -T db psql -U "$PG_USER" -d "$TEST_DB" -v ON_ERROR_STOP=1 <<'SQL'
SELECT
  (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public') AS public_tables,
  (SELECT count(*) FROM "School") AS schools,
  (SELECT count(*) FROM "Student") AS students,
  (SELECT count(*) FROM "JournalEntry") AS journal_entries;
SQL

echo "[$(date -u +%FT%TZ)] RESTORE VERIFICATION PASSED cleanly for $LATEST_FILE."

