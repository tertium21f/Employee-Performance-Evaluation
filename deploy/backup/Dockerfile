# Backup service (Design §14): postgres client tools + busybox crond, daily pg_dump at 02:00 Asia/Bangkok.
FROM postgres:16-alpine
# postgres:16-alpine already ships bash, tzdata, busybox crond, sha256sum and the pg client tools
ENV TZ=Asia/Bangkok BACKUP_DIR=/backups UPLOAD_DIR=/uploads BACKUP_STATE_DIR=/var/lib/epe-backup
COPY deploy/backup/backup.sh /usr/local/bin/backup.sh
COPY deploy/restore/restore.sh /usr/local/bin/restore.sh
COPY deploy/backup/entrypoint.sh /usr/local/bin/backup-entrypoint.sh
COPY deploy/backup/healthcheck.sh /usr/local/bin/backup-healthcheck.sh
RUN chmod 755 /usr/local/bin/backup.sh /usr/local/bin/restore.sh /usr/local/bin/backup-entrypoint.sh /usr/local/bin/backup-healthcheck.sh
ENTRYPOINT ["/usr/local/bin/backup-entrypoint.sh"]
CMD ["crond", "-f", "-l", "8"]
