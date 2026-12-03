#!/usr/bin/env bash
# scripts/restore-db.sh
# ---------------------------------------------------------------
# Restores the PostgreSQL database from a .sql.gz or .sql backup.
#
# Usage:
#   DATABASE_URL=postgresql://... ./scripts/restore-db.sh backups/bookzi-20260717T020000Z.sql.gz
# ---------------------------------------------------------------
set -euo pipefail

BACKUP_FILE="${1:-}"

if [[ -z "$BACKUP_FILE" ]]; then
  echo "Usage: $0 <backup-file.sql.gz|backup-file.sql>"
  echo ""
  echo "Available backups:"
  ls -1t backups/ 2>/dev/null | head -10 || echo "  (no backups directory)"
  exit 1
fi

if [[ ! -f "$BACKUP_FILE" ]]; then
  echo "❌ Backup file not found: $BACKUP_FILE"
  exit 1
fi

: "${DATABASE_URL:?DATABASE_URL must be set to restore a PostgreSQL backup}"

if [[ "$BACKUP_FILE" == *.sql.gz ]]; then
  echo "📥 Restoring PostgreSQL from: $BACKUP_FILE"
  gunzip -c "$BACKUP_FILE" | psql "$DATABASE_URL"
  echo "✅ Restore complete."
elif [[ "$BACKUP_FILE" == *.sql ]]; then
  echo "📥 Restoring PostgreSQL from: $BACKUP_FILE"
  psql "$DATABASE_URL" < "$BACKUP_FILE"
  echo "✅ Restore complete."
else
  echo "❌ Unsupported backup format (expected .sql.gz or .sql): $BACKUP_FILE"
  exit 1
fi
