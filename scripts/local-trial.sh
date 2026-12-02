#!/usr/bin/env bash
# Try the whole system on your own computer (macOS Terminal, or Git Bash on Windows) with Docker
# Desktop. Runs as its own compose project "epe-trial" at https://localhost:8443 with demo data.
# Everything it creates lives in .local-trial/ (git-ignored). NOT for production — see docs/deployment.md.
#
#   bash scripts/local-trial.sh          start (first run: build, seed, demo data)
#   bash scripts/local-trial.sh stop     stop; data is kept for next start
#   bash scripts/local-trial.sh reset    delete the trial database and files, start over next time
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT=epe-trial
DIR=.local-trial
ENV_FILE="$DIR/env"
FILES=(-f docker-compose.yml)
# only behind a TLS-inspecting proxy: LOCAL_TRIAL_BUILD_CA=/path/ca.crt bash scripts/local-trial.sh
if [[ -n "${LOCAL_TRIAL_BUILD_CA:-}" ]]; then
  export SMOKE_BUILD_CA="$LOCAL_TRIAL_BUILD_CA"
  FILES+=(-f scripts/smoke.compose.yml)
fi
compose() { docker compose -p "$PROJECT" --env-file "$ENV_FILE" "${FILES[@]}" "$@"; }

if ! docker info > /dev/null 2>&1; then
  echo "Docker is not running: open Docker Desktop, wait until it says it is running, then try again." >&2
  exit 1
fi

case "${1:-start}" in
  stop)
    [[ -f "$ENV_FILE" ]] && compose stop
    echo "Stopped. Data is kept: run 'bash scripts/local-trial.sh' to start again."
    exit 0
    ;;
  reset)
    read -r -p "Delete the trial database, photos and settings in $DIR? Type yes: " answer
    [[ "$answer" == "yes" ]] || { echo "Cancelled."; exit 1; }
    # -p epe-trial: only this trial project's containers and volumes, never another stack
    [[ -f "$ENV_FILE" ]] && compose down -v --remove-orphans
    rm -rf "$DIR"
    echo "Trial removed."
    exit 0
    ;;
  start) ;;
  *)
    echo "usage: bash scripts/local-trial.sh [start|stop|reset]" >&2
    exit 2
    ;;
esac

if [[ ! -f "$ENV_FILE" ]]; then
  mkdir -p "$DIR/backup"
  touch "$DIR/backup/.epe-backup-target"
  cat > "$ENV_FILE" << EOF
APP_DOMAIN=localhost
APP_URL=https://localhost:8443
NEXTAUTH_URL=https://localhost:8443
NEXTAUTH_SECRET=$(openssl rand -base64 32)
POSTGRES_USER=epe
POSTGRES_PASSWORD=$(openssl rand -hex 24)
POSTGRES_DB=epe
TZ=Asia/Bangkok
TLS_MODE=internal
HTTP_PORT=8080
HTTPS_PORT=8443
BACKUP_DIR=./$DIR/backup
BACKUP_RETENTION_DAYS=7
EOF
  chmod 600 "$ENV_FILE"
fi

echo "==> starting (the first run builds the app: 5-15 minutes)"
compose up -d --build --wait --wait-timeout 600

if [[ ! -f "$DIR/seeded" ]]; then
  echo "==> first run: roles, settings, administrator and demo data"
  INITIAL_ADMIN_PASSWORD="Trial-$(openssl rand -hex 6)"
  export INITIAL_ADMIN_PASSWORD
  compose exec -T -e INITIAL_ADMIN_USERNAME=admin -e INITIAL_ADMIN_PASSWORD app node_modules/.bin/tsx prisma/seed-base.ts
  # the image runs with NODE_ENV=production, where the demo seed refuses to run: this is a trial
  compose exec -T -e NODE_ENV=development -e ALLOW_DEMO_SEED=1 app node_modules/.bin/tsx prisma/seed-demo.ts
  # a throwaway local trial: the password is shown once and kept only in this git-ignored folder
  printf '%s\n' "$INITIAL_ADMIN_PASSWORD" > "$DIR/admin-password.txt"
  chmod 600 "$DIR/admin-password.txt"
  unset INITIAL_ADMIN_PASSWORD
  touch "$DIR/seeded"
fi

cat << EOF

Ready: https://localhost:8443
  The browser warns about the certificate the first time — this is your own computer: choose
  "Advanced" -> "Proceed to localhost" (Chrome/Edge) or "Show details" -> "visit this website" (Safari).

  Demo accounts (password Demo@12345): hr.demo (HR), sup.warehouse (supervisor), approver.demo (approver)
  Administrator: admin / $(cat "$DIR/admin-password.txt") (you are asked to change it at first login)

  Stop:  bash scripts/local-trial.sh stop      Start over:  bash scripts/local-trial.sh reset
EOF
