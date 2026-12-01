#!/usr/bin/env bash
# Backup service health (final review I6): the target is the marked backup disk, crond runs, the
# last run did not fail, and a backup succeeded within BACKUP_MAX_AGE_HOURS (default 26 — one daily
# run plus slack; a fresh container gets the same grace from its start time).
set -uo pipefail
BACKUP_DIR="${BACKUP_DIR:-/backups}"
STATE="${BACKUP_STATE_DIR:-/var/lib/epe-backup}"
MAX_MIN=$(( ${BACKUP_MAX_AGE_HOURS:-26} * 60 ))
older() { [[ -n "$(find "$1" -maxdepth 0 -mmin +"$MAX_MIN" 2>/dev/null)" ]]; }

[[ -f "$BACKUP_DIR/.epe-backup-target" ]] || { echo "backup disk not mounted (no .epe-backup-target)"; exit 1; }
if [[ -z "${HEALTH_SKIP_CROND:-}" ]]; then pgrep crond > /dev/null || { echo "crond not running"; exit 1; }; fi
if [[ -f "$STATE/last-failure" ]] && { [[ ! -f "$STATE/last-success" ]] || [[ "$STATE/last-failure" -nt "$STATE/last-success" ]]; }; then
  echo "last backup failed — see: docker compose logs backup"; exit 1
fi
if [[ -f "$STATE/last-success" ]]; then
  older "$STATE/last-success" && { echo "no successful backup in the last ${BACKUP_MAX_AGE_HOURS:-26} hours"; exit 1; }
elif [[ -f "$STATE/started" ]]; then
  older "$STATE/started" && { echo "no successful backup since the service started"; exit 1; }
fi
echo ok
