#!/usr/bin/env bash
# scripts/backup-db.sh
# ---------------------------------------------------------------
# Backs up the PostgreSQL database with pg_dump + gzip and
# optionally uploads to S3/R2 when S3_BACKUP_BUCKET (or S3_BUCKET) is set.
#
# Usage:
#   DATABASE_URL=postgresql://... ./scripts/backup-db.sh
#
# Cron: run daily at 02:00 UTC
#   0 2 * * * /path/to/bookzi/scripts/backup-db.sh
# ---------------------------------------------------------------
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL must be set (postgresql://...)}"

if [[ "${DATABASE_URL}" != postgresql://* && "${DATABASE_URL}" != postgres://* ]]; then
  echo "❌ DATABASE_URL must start with postgresql:// or postgres://"
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP=$(date -u +"%Y%m%dT%H%M%SZ")
mkdir -p "$BACKUP_DIR"

echo "📦 Backing up PostgreSQL database..."
BACKUP_FILE="$BACKUP_DIR/bookzi-$TIMESTAMP.sql.gz"
pg_dump "$DATABASE_URL" | gzip > "$BACKUP_FILE"
echo "✅ Backup saved: $BACKUP_FILE ($(du -h "$BACKUP_FILE" | cut -f1))"

# Upload to S3/R2 if configured
BUCKET="${S3_BACKUP_BUCKET:-${S3_BUCKET:-}}"
if [[ -n "$BUCKET" ]]; then
  echo "☁️  Uploading to s3://$BUCKET/backups/..."
  aws s3 cp "$BACKUP_FILE" "s3://$BUCKET/backups/$(basename "$BACKUP_FILE")"
  echo "✅ Uploaded to s3://$BUCKET/backups/$(basename "$BACKUP_FILE")"
fi

# Rotate: keep only the last 14 days of backups
echo "🧹 Rotating backups older than 14 days..."
find "$BACKUP_DIR" -name "bookzi-*.sql.gz" -mtime +14 -delete 2>/dev/null || true
echo "✅ Done."
