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

secret() { head -c 24 /dev/urandom | base64 | tr -d '/+=' ; }
cat > "$ENV_FILE" <<ENV
APP_ENV_FILE=$ENV_FILE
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
INITIAL_ADMIN_USERNAME=admin
INITIAL_ADMIN_PASSWORD=$(secret)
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

echo "==> seed (first install)"
compose exec -T app node_modules/.bin/tsx prisma/seed-base.ts

echo "==> backup now"
compose exec -T backup sh -c '. /etc/backup.env && /usr/local/bin/backup.sh'
ls -l "$BACKUPS"
dump="$(basename "$(ls "$BACKUPS"/epe-db-*.dump | head -1)")"
[[ "$(stat -c %a "$BACKUPS/$dump")" == 600 ]]

echo "==> restore drill into a new database"
compose exec -T backup sh -c ". /etc/backup.env && PGDATABASE= restore.sh /backups/$dump epe_restore_smoke --confirm epe_restore_smoke"
live="$(compose exec -T db psql -U epe -d epe -tAc 'SELECT count(*) FROM users')"
restored="$(compose exec -T db psql -U epe -d epe_restore_smoke -tAc 'SELECT count(*) FROM users')"
echo "users: live=$live restored=$restored"
[[ "$live" == "$restored" && "$live" -ge 1 ]]

echo "SMOKE OK"
