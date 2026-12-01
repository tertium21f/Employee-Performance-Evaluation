#!/bin/sh
# Backup service: check the backup disk is mounted, hand the connection settings to cron, run crond.
set -eu
: "${BACKUP_DIR:=/backups}"
if [ ! -d "$BACKUP_DIR" ] || [ ! -w "$BACKUP_DIR" ]; then
  echo "backup: $BACKUP_DIR is missing or not writable — mount a separate disk/NAS folder there (BACKUP_DIR in .env)" >&2
  exit 1
fi
# busybox crond does not pass the container environment to jobs: keep it in a root-only file
umask 077
export -p | grep -E "^export (PG[A-Z]+|BACKUP_[A-Z_]+|UPLOAD_DIR|TZ)=" > /etc/backup.env
echo "${BACKUP_CRON:-0 2 * * *} . /etc/backup.env && /usr/local/bin/backup.sh > /proc/1/fd/1 2>&1" > /etc/crontabs/root
echo "backup: scheduled '${BACKUP_CRON:-0 2 * * *}' ($TZ), retention ${BACKUP_RETENTION_DAYS:-30} days, target $BACKUP_DIR"
exec "$@"
