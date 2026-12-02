#!/usr/bin/env bash
# Daily backup of the database (pg_dump -Fc) and the uploads folder (Requirements §11, Design §14).
#   env: PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE  (libpq)
#        BACKUP_DIR            required — a separate disk / NAS mount, NOT a Docker volume
#        BACKUP_RETENTION_DAYS default 30 (integer ≥ 1)
#        UPLOAD_DIR            optional — archived as epe-uploads-*.tar.gz when set
#        BACKUP_NOW            optional — timestamp override (tests)
#        BACKUP_STATE_DIR      optional — where last-success / last-failure are recorded (health check)
#
# BACKUP_DIR must contain the marker file .epe-backup-target, created once by the operator on the
# backup disk/NAS: an unmounted mount point is an empty folder on the server's own disk, and backing
# up there would defeat separate storage (final review I1).
# Files are written with umask 077 (600), as *.partial first, and pruned only after a good backup.
set -euo pipefail
umask 077

fail() { echo "backup failed: $*" >&2; exit 1; }

BACKUP_DIR="${BACKUP_DIR:-}"
RETENTION="${BACKUP_RETENTION_DAYS:-30}"
STATE_DIR="${BACKUP_STATE_DIR:-}"
record() { if [[ -n "$STATE_DIR" ]]; then mkdir -p "$STATE_DIR" && touch "$STATE_DIR/$1"; fi; }
[[ -n "$BACKUP_DIR" ]] || { record last-failure; fail "BACKUP_DIR is not set"; }
[[ -d "$BACKUP_DIR" ]] || { record last-failure; fail "BACKUP_DIR $BACKUP_DIR does not exist (is the backup disk mounted?)"; }
BACKUP_DIR="$(cd "$BACKUP_DIR" && pwd -P)"
[[ "$BACKUP_DIR" != "/" ]] || { record last-failure; fail "BACKUP_DIR must not be /"; }
[[ -f "$BACKUP_DIR/.epe-backup-target" ]] || {
  record last-failure
  fail "$BACKUP_DIR has no .epe-backup-target marker — is the NAS/backup disk mounted? (create the marker once on the backup disk: docs/backup-restore.md)"
}
[[ -w "$BACKUP_DIR" ]] || { record last-failure; fail "BACKUP_DIR $BACKUP_DIR is not writable"; }
[[ "$RETENTION" =~ ^[1-9][0-9]*$ ]] || { record last-failure; fail "BACKUP_RETENTION_DAYS must be a whole number ≥ 1"; }
: "${PGDATABASE:?PGDATABASE is not set}"

chmod 700 "$BACKUP_DIR" 2>/dev/null || echo "warning: could not chmod 700 $BACKUP_DIR" >&2
STAMP="${BACKUP_NOW:-$(date +%Y%m%d-%H%M%S)}"
DB_FILE="$BACKUP_DIR/epe-db-$STAMP.dump"
UP_FILE="$BACKUP_DIR/epe-uploads-$STAMP.tar.gz"

finish() {
  status=$?
  rm -f "$DB_FILE.partial" "$UP_FILE.partial"
  if [[ $status -eq 0 ]]; then record last-success; rm -f "${STATE_DIR:-/nonexistent}/last-failure"; else record last-failure; fi
}
trap finish EXIT

checksum() { (cd "$(dirname "$1")" && sha256sum "$(basename "$1")" > "$(basename "$1").sha256"); }

pg_dump --format=custom --no-owner --file="$DB_FILE.partial" || fail "pg_dump of $PGDATABASE failed"
mv "$DB_FILE.partial" "$DB_FILE"
# umask 077 already made it 600; some NAS/external-drive filesystems refuse chmod — warn only
chmod 600 "$DB_FILE" 2>/dev/null || echo "warning: could not chmod 600 $DB_FILE" >&2
checksum "$DB_FILE"
echo "backup ok: $(basename "$DB_FILE") $(du -h "$DB_FILE" | cut -f1)"

if [[ -n "${UPLOAD_DIR:-}" ]]; then
  [[ -d "$UPLOAD_DIR" ]] || fail "UPLOAD_DIR $UPLOAD_DIR does not exist"
  tar -czf "$UP_FILE.partial" -C "$UPLOAD_DIR" . || fail "archiving $UPLOAD_DIR failed"
  mv "$UP_FILE.partial" "$UP_FILE"
  chmod 600 "$UP_FILE" 2>/dev/null || echo "warning: could not chmod 600 $UP_FILE" >&2
  checksum "$UP_FILE"
  echo "backup ok: $(basename "$UP_FILE") $(du -h "$UP_FILE" | cut -f1)"
fi

# Retention: only our own files, only directly in BACKUP_DIR, only after this backup succeeded.
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'epe-*' -mtime +"$((RETENTION - 1))" -print -delete \
  | sed 's/^/pruned: /'
