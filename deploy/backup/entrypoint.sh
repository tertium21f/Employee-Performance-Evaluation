#!/bin/sh
# Backup service: check the backup disk is mounted, hand the connection settings to cron, run crond.
set -eu
: "${BACKUP_DIR:=/backups}"
if [ ! -f "$BACKUP_DIR/.epe-backup-target" ] || [ ! -w "$BACKUP_DIR" ]; then
  echo "backup: $BACKUP_DIR is not the marked backup disk — mount the NAS/separate disk at BACKUP_DIR and create .epe-backup-target there once (docs/backup-restore.md)" >&2
  exit 1
fi
: "${BACKUP_STATE_DIR:=/var/lib/epe-backup}"
export BACKUP_STATE_DIR
mkdir -p "$BACKUP_STATE_DIR" && touch "$BACKUP_STATE_DIR/started"
# busybox crond does not pass the container environment to jobs: keep it in a root-only file
umask 077
export -p | grep -E "^export (PG[A-Z]+|BACKUP_[A-Z_]+|UPLOAD_DIR|TZ)=" > /etc/backup.env
echo "${BACKUP_CRON:-0 2 * * *} . /etc/backup.env && /usr/local/bin/backup.sh > /proc/1/fd/1 2>&1" > /etc/crontabs/root
echo "backup: scheduled '${BACKUP_CRON:-0 2 * * *}' ($TZ), retention ${BACKUP_RETENTION_DAYS:-30} days, target $BACKUP_DIR"
exec "$@"
