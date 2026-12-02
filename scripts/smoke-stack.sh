#!/usr/bin/env bash
# End-to-end smoke test of the production stack on Docker Engine (M11):
#   build → up (db, app, caddy, backup) → HTTPS health through Caddy → seed → backup → restore drill.
# Runs as its own compose project "epe-smoke" with throwaway secrets, ports 8080/8443 and a
# temporary backup folder, and removes only that project's containers and volumes at the end.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT=epe-smoke
ENV_FILE=.env.smoke
WORK="$(mktemp -d)"
BACKUPS="$WORK/backups"
mkdir -p "$BACKUPS"
touch "$BACKUPS/.epe-backup-target" # the operator marks the backup disk once (docs/backup-restore.md)
FILES=(-f docker-compose.yml)
# behind a TLS-inspecting proxy (CI sandbox): SMOKE_BUILD_CA=/path/ca.crt bash scripts/smoke-stack.sh
if [[ -n "${SMOKE_BUILD_CA:-}" ]]; then FILES+=(-f scripts/smoke.compose.yml); fi
compose() { docker compose -p "$PROJECT" --env-file "$ENV_FILE" "${FILES[@]}" "$@"; }
finish() {
  status=$?
  if [[ $status -ne 0 ]]; then
    echo "---- logs ----"
    compose logs --tail 60 || true
  fi
  compose down -v --remove-orphans > /dev/null 2>&1 || true
  rm -rf "$WORK" "$ENV_FILE"
  exit $status
}
trap finish EXIT

# the same generator docs/deployment.md tells operators to use (URL-safe: it goes into DATABASE_URL)
secret() { openssl rand -hex 24; }
ADMIN_PASSWORD="$(secret)"
cat > "$ENV_FILE" <<ENV
APP_DOMAIN=localhost
APP_URL=https://localhost:8443
NEXTAUTH_URL=https://localhost:8443
NEXTAUTH_SECRET=$(secret)
TLS_MODE=internal
HTTP_PORT=8080
HTTPS_PORT=8443
POSTGRES_USER=epe
POSTGRES_PASSWORD=$(secret)
POSTGRES_DB=epe
BACKUP_DIR=$BACKUPS
BACKUP_RETENTION_DAYS=30
TZ=Asia/Bangkok
ENV
chmod 600 "$ENV_FILE"

echo "==> build and start"
compose up -d --build --wait --wait-timeout 300

echo "==> health through Caddy (HTTPS)"
health="$(curl -kfsS https://localhost:8443/api/health)"
echo "$health"
grep -q '"status":"ok"' <<< "$health"
curl -kfsSI https://localhost:8443/login | grep -qi '^strict-transport-security:'
if curl -fsS --max-time 3 http://localhost:3000/api/health > /dev/null 2>&1; then
  echo "app port 3000 must not be published" >&2; exit 1
fi

echo "==> caddy internal root certificate (docs/deployment.md §3)"
compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$WORK/root.crt"
grep -q "BEGIN CERTIFICATE" "$WORK/root.crt"

echo "==> the app sees only what it needs (no admin/db/backup secrets)"
app_env="$(compose exec -T app env)"
for leaked in INITIAL_ADMIN_PASSWORD POSTGRES_PASSWORD BACKUP_DIR; do
  if grep -q "^$leaked=" <<< "$app_env"; then echo "app container must not receive $leaked" >&2; exit 1; fi
done

echo "==> seed (first install) — admin credentials passed for this command only"
# exactly as docs/deployment.md: the value comes from the shell, never from the command line
export INITIAL_ADMIN_PASSWORD="$ADMIN_PASSWORD"
compose exec -T -e INITIAL_ADMIN_USERNAME=admin -e INITIAL_ADMIN_PASSWORD app node_modules/.bin/tsx prisma/seed-base.ts
unset INITIAL_ADMIN_PASSWORD

echo "==> backup now"
compose exec -T backup sh -c '. /etc/backup.env && /usr/local/bin/backup.sh'
ls -l "$BACKUPS"
dump="$(basename "$(ls "$BACKUPS"/epe-db-*.dump | head -1)")"
[[ "$(stat -c %a "$BACKUPS/$dump")" == 600 ]]

echo "==> restore drill into a new database"
compose exec -T backup sh -c ". /etc/backup.env && restore.sh /backups/$dump epe_restore_smoke --confirm epe_restore_smoke"
# the live database is refused as a restore target
if compose exec -T backup sh -c ". /etc/backup.env && restore.sh /backups/$dump epe --confirm epe" > /dev/null 2>&1; then
  echo "restore into the live database must be refused" >&2; exit 1
fi
live="$(compose exec -T db psql -U epe -d epe -tAc 'SELECT count(*) FROM users')"
restored="$(compose exec -T db psql -U epe -d epe_restore_smoke -tAc 'SELECT count(*) FROM users')"
echo "users: live=$live restored=$restored"
[[ "$live" == "$restored" && "$live" -ge 1 ]]

echo "==> backup health"
compose exec -T backup /usr/local/bin/backup-healthcheck.sh

echo "==> uploads restore into the app volume (docs/backup-restore.md §4)"
compose exec -T app sh -c 'mkdir -p /app/data/uploads/branding && echo logo > /app/data/uploads/branding/smoke.webp'
compose exec -T backup sh -c '. /etc/backup.env && /usr/local/bin/backup.sh' > /dev/null
up="$(basename "$(ls -t "$BACKUPS"/epe-uploads-*.tar.gz | head -1)")"
compose exec -T app sh -c 'rm -rf /app/data/uploads/branding'
compose exec -T backup sh -c "restore.sh uploads /backups/$up /backups/restore-uploads-smoke"
compose run --rm --no-deps --user root --entrypoint sh -v "$BACKUPS/restore-uploads-smoke:/src:ro" app \
  -c 'cp -a /src/. /app/data/uploads/ && chown -R app:app /app/data/uploads'
compose exec -T app sh -c 'test "$(cat /app/data/uploads/branding/smoke.webp)" = logo && test "$(stat -c %U /app/data/uploads/branding/smoke.webp)" = app'

echo "==> backup without the NAS marker is refused"
rm "$BACKUPS/.epe-backup-target"
if compose exec -T backup sh -c '. /etc/backup.env && /usr/local/bin/backup.sh' > /dev/null 2>&1; then
  echo "backup must refuse an unmarked target" >&2; exit 1
fi
if compose exec -T backup /usr/local/bin/backup-healthcheck.sh > /dev/null; then
  echo "health must fail without the marker" >&2; exit 1
fi

echo "SMOKE OK"
