#!/usr/bin/env bash
# Restore a backup into a NEW (or empty) database — never over a database that has data (Design §14).
#
#   restore.sh <epe-db-*.dump> <target_db> [--confirm <target_db>]
#              [--uploads <epe-uploads-*.tar.gz> --uploads-dir <empty folder>]
#
#   env: PGHOST PGPORT PGUSER PGPASSWORD (libpq); PGMAINTENANCE_DB (default "postgres") is used
#        to check for and create the target database.
#
# This script contains no command that removes a database. Switching the application to the
# restored database is a manual step: see docs/backup-restore.md.
set -euo pipefail

fail() { echo "restore failed: $*" >&2; exit 1; }
usage() { fail "usage: restore.sh <backup.dump> <target_db> [--confirm <target_db>] [--uploads <file> --uploads-dir <dir>]"; }

[[ $# -ge 2 ]] || usage
DUMP="$1"; TARGET="$2"; shift 2
CONFIRM=""; UPLOADS=""; UPLOADS_DIR=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --confirm) CONFIRM="${2:-}"; shift 2 ;;
    --uploads) UPLOADS="${2:-}"; shift 2 ;;
    --uploads-dir) UPLOADS_DIR="${2:-}"; shift 2 ;;
    *) usage ;;
  esac
done
[[ "$TARGET" =~ ^[a-zA-Z_][a-zA-Z0-9_]{0,62}$ ]] || fail "invalid database name: $TARGET"
MAINT="${PGMAINTENANCE_DB:-postgres}"

verify() {
  [[ -f "$1" ]] || fail "file not found: $1"
  [[ -f "$1.sha256" ]] || fail "checksum file not found: $1.sha256"
  (cd "$(dirname "$1")" && sha256sum -c "$(basename "$1").sha256" > /dev/null 2>&1) \
    || fail "checksum does not match: $1 (the file is damaged or was changed)"
}

# 1. check every input before touching anything
verify "$DUMP"
pg_restore --list "$DUMP" > /dev/null || fail "$DUMP is not a readable pg_dump custom-format file"
if [[ -n "$UPLOADS" || -n "$UPLOADS_DIR" ]]; then
  [[ -n "$UPLOADS" && -n "$UPLOADS_DIR" ]] || fail "--uploads and --uploads-dir go together"
  verify "$UPLOADS"
  if [[ -e "$UPLOADS_DIR" ]] && [[ -n "$(ls -A "$UPLOADS_DIR")" ]]; then
    fail "uploads folder $UPLOADS_DIR is not empty"
  fi
fi

sql() { psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$1" -c "$2"; }
EXISTS="$(sql "$MAINT" "SELECT 1 FROM pg_database WHERE datname = '$TARGET'")"
if [[ "$EXISTS" == "1" ]]; then
  TABLES="$(sql "$TARGET" "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")"
  [[ "$TABLES" == "0" ]] || fail "ฐานข้อมูลปลายทางมีข้อมูลอยู่แล้ว ($TARGET มี $TABLES ตาราง) — ให้ restore ลงฐานข้อมูลใหม่"
fi

# 2. the operator confirms the target by typing its name
if [[ -z "$CONFIRM" ]]; then
  echo "จะ restore $(basename "$DUMP") ลงฐานข้อมูล: $TARGET"
  printf 'พิมพ์ชื่อฐานข้อมูลปลายทางเพื่อยืนยัน: '
  read -r CONFIRM || true
fi
[[ "$CONFIRM" == "$TARGET" ]] || fail "ชื่อที่ยืนยันไม่ตรงกับ $TARGET — ยกเลิก"

# 3. restore
if [[ "$EXISTS" != "1" ]]; then
  sql "$MAINT" "CREATE DATABASE \"$TARGET\"" > /dev/null
  echo "created database $TARGET"
fi
pg_restore --no-owner --no-privileges --exit-on-error -d "$TARGET" "$DUMP" \
  || fail "pg_restore into $TARGET failed — $TARGET may be half restored; do not use it, restore again into a new name"

if [[ -n "$UPLOADS" ]]; then
  mkdir -p "$UPLOADS_DIR"
  tar -xzf "$UPLOADS" -C "$UPLOADS_DIR"
  echo "uploads extracted to $UPLOADS_DIR"
fi

# 4. evidence for the drill log: compare with the live database before switching
echo "restore ok: $TARGET"
for t in users employees evaluation_periods evaluations audit_logs; do
  printf '  %-20s %s\n' "$t" "$(sql "$TARGET" "SELECT count(*) FROM $t")"
done
echo "next: compare these counts with the live database, then follow 'สลับไปใช้ฐานข้อมูลที่ restore' in docs/backup-restore.md"
