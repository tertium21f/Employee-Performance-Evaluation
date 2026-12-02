#!/usr/bin/env bash
# Run the system for real on an office Mac with Docker Desktop, switched on only during evaluation
# rounds and office hours (docs/mac-office.md). Compose project "epe-office"; settings in .office/
# (git-ignored); data in Docker volumes. Backups, chosen at setup: every day to a NAS / drive that
# stays connected, or only at the end of a round to a USB drive plugged in for 'close'.
#
#   bash scripts/mac-office.sh setup     first install (asks web address, backup mode, admin password)
#   bash scripts/mac-office.sh start     every morning / start of a round (daily mode: backs up at once)
#   bash scripts/mac-office.sh stop      end of the day (data is kept)
#   bash scripts/mac-office.sh backup    back up now
#   bash scripts/mac-office.sh close     end of a round: back up, keep a copy in archive/, stop
#   bash scripts/mac-office.sh status    is everything running?
#   bash scripts/mac-office.sh cert      save the HTTPS root certificate to the Desktop (for users' devices)
#   bash scripts/mac-office.sh update    after pulling a new version: back up, rebuild, restart
#   bash scripts/mac-office.sh compose … any docker compose command for this install (logs, restore)
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT=epe-office
DIR=.office
ENV_FILE="$DIR/env"
LAST_USB="$DIR/last-usb"
# round mode: docker-compose.yml needs BACKUP_DIR set, but the backup service is never started —
# each backup runs once against the USB folder given at that moment
ROUND_PLACEHOLDER=/Volumes/plug-in-the-usb-drive-at-close
FILES=(-f docker-compose.yml)
# only behind a TLS-inspecting proxy: OFFICE_BUILD_CA=/path/ca.crt bash scripts/mac-office.sh setup
if [[ -n "${OFFICE_BUILD_CA:-}" ]]; then
  export SMOKE_BUILD_CA="$OFFICE_BUILD_CA"
  FILES+=(-f scripts/smoke.compose.yml)
fi
compose() { docker compose -p "$PROJECT" --env-file "$ENV_FILE" "${FILES[@]}" "$@"; }
die() {
  echo "error: $*" >&2
  exit 1
}
setting() { sed -n "s/^$1=//p" "$ENV_FILE" | tr -d '"'; }
round_mode() { [[ "$(setting BACKUP_MODE)" == "round" ]]; }

need_docker() {
  docker info > /dev/null 2>&1 \
    || die "Docker is not running: open Docker Desktop, wait for 'Engine running', then try again."
}
need_setup() {
  [[ -f "$DIR/installed" ]] || die "not installed yet: run 'bash scripts/mac-office.sh setup' first."
}

# A folder typed or dragged in from Finder (which escapes spaces and adds a trailing space) must
# exist, be writable and be safe to write into the settings file. Prints the cleaned path.
clean_folder() {
  local f="$1" answer
  f="${f%"${f##*[![:space:]]}"}"
  f="${f//\\ / }"
  f="${f%/}"
  [[ -d "$f" ]] || die "folder '$f' does not exist — connect the drive/NAS and create the folder in Finder first"
  [[ -w "$f" ]] || die "cannot write to '$f'"
  [[ "$f" =~ ^[^\'\"\$\`]+$ ]] || die "please use a folder whose path has no quotes, \$ or backticks"
  case "$f" in
    /Volumes/*) ;;
    *)
      echo "     Warning: '$f' is not on an external drive or NAS (/Volumes/...). Backups on this" >&2
      echo "     Mac's own disk are lost together with the Mac." >&2
      read -r -p "     Use it anyway? Type yes: " answer
      [[ "$answer" == "yes" ]] || die "cancelled"
      ;;
  esac
  printf '%s' "$f"
}

# daily mode: the always-on backup service writes to the NAS / drive in BACKUP_DIR
backup_daily() { compose exec -T backup sh -c '. /etc/backup.env && /usr/local/bin/backup.sh'; }

# round mode: ask for the USB folder (remembering the last one), then run the backup once.
# $1 = archive name for 'close' (empty: plain backup)
backup_round() {
  local last="" usb
  [[ -f "$LAST_USB" ]] && last="$(cat "$LAST_USB")"
  echo "Plug in the backup USB drive. Backup folder on it (drag it from Finder, e.g. /Volumes/USB/epe)."
  if [[ -n "$last" ]]; then
    read -r -p "     Folder [$last]: " usb
    usb="${usb:-$last}"
  else
    read -r -p "     Folder: " usb
  fi
  # explicit returns: callers use `backup_round || die`, which switches off set -e in here
  usb="$(clean_folder "$usb")" || return 1
  [[ -n "$usb" && -d "$usb" ]] || return 1
  printf '%s\n' "$usb" > "$LAST_USB"
  [[ -f "$usb/.epe-backup-target" ]] || touch "$usb/.epe-backup-target" || return 1
  BACKUP_DIR="$usb" compose run --rm --no-deps -T -e NAME="${1:-}" backup sh -c '
    set -e
    /usr/local/bin/backup.sh
    [ -n "$NAME" ] || exit 0
    mkdir -p "/backups/archive/$NAME"
    db=$(ls -t /backups/epe-db-*.dump | head -n 1)
    up=$(ls -t /backups/epe-uploads-*.tar.gz | head -n 1)
    cp -p "$db" "$db.sha256" "$up" "$up.sha256" "/backups/archive/$NAME/"
    cd "/backups/archive/$NAME" && sha256sum -c ./*.sha256' || return 1
  BACKUP_WHERE="$usb"
}

# db, app and Caddy must be healthy. Daily mode then starts the backup service; round mode never does.
# Images are rebuilt only at setup/update, so a morning 'start' also works without internet.
bring_up() {
  local build=()
  [[ "${1:-}" == "--build" ]] && build=(--build)
  compose up -d "${build[@]}" --wait --wait-timeout 900 db app caddy
  if round_mode; then
    [[ ${#build[@]} -gt 0 ]] && compose build backup
    return 0
  fi
  compose up -d "${build[@]}" backup
  local i
  for i in $(seq 1 30); do
    [[ "$(compose ps --format '{{.State}}' backup 2> /dev/null)" == "running" ]] && break
    sleep 2
  done
  sleep 3 # crond and /etc/backup.env are ready a moment after the container starts
}

save_cert() {
  local dest="$HOME/Desktop"
  [[ -d "$dest" ]] || dest="$PWD"
  compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$dest/epe-root-ca.crt"
  echo "root certificate saved: $dest/epe-root-ca.crt (install it on users' devices — docs/mac-office.md §6)"
}

ask_settings() {
  local default domain mode bdir backup_lines
  default="$( (scutil --get LocalHostName 2> /dev/null || hostname -s) | tr '[:upper:]' '[:lower:]').local"
  echo "1/3  Web address users type in the browser."
  echo "     Press Enter for this Mac's network name, or type a name your IT set up in DNS"
  echo "     (e.g. epe.company.local), or this Mac's fixed IP address."
  read -r -p "     Address [$default]: " domain
  domain="${domain:-$default}"
  [[ "$domain" =~ ^[A-Za-z0-9.-]+$ ]] || die "the address may only contain letters, digits, dots and dashes"

  echo "2/3  Backups:"
  echo "     1 = every day, automatically, to a NAS or drive that stays connected"
  echo "     2 = only at the end of each round, to a USB drive you plug in when you run 'close'"
  read -r -p "     Choose 1 or 2 [1]: " mode
  case "${mode:-1}" in
    1)
      echo "     Backup folder on the NAS or drive (connect it first; e.g. /Volumes/Backup/epe)."
      echo "     Tip: drag the folder from Finder into this window to type its path."
      read -r -p "     Folder: " bdir
      bdir="$(clean_folder "$bdir")"
      touch "$bdir/.epe-backup-target"
      backup_lines="BACKUP_MODE=daily
BACKUP_DIR=\"$bdir\"
# office hours only: noon and 17:00 every day (plus one on every 'start')
BACKUP_CRON=\"0 12,17 * * *\""
      ;;
    2)
      echo "     OK: no drive is needed now. Keep a USB drive for 'close' at the end of each round."
      backup_lines="BACKUP_MODE=round
BACKUP_DIR=$ROUND_PLACEHOLDER"
      ;;
    *) die "please answer 1 or 2" ;;
  esac

  mkdir -p "$DIR"
  chmod 700 "$DIR"
  (
    umask 077
    cat > "$ENV_FILE" << EOF
APP_DOMAIN=$domain
APP_URL=https://$domain
NEXTAUTH_URL=https://$domain
NEXTAUTH_SECRET=$(openssl rand -base64 32)
POSTGRES_USER=epe
POSTGRES_PASSWORD=$(openssl rand -hex 24)
POSTGRES_DB=epe
TZ=Asia/Bangkok
TLS_MODE=internal
HTTP_PORT=80
HTTPS_PORT=443
BACKUP_RETENTION_DAYS=60
$backup_lines
EOF
  )
}

# sets ADMIN_PASSWORD for cmd_setup
ask_password() {
  local pw2
  echo "3/3  Password for the first administrator 'admin' (at least 10 characters; you change it at first login)."
  read -r -s -p "     Password: " ADMIN_PASSWORD
  echo
  read -r -s -p "     Again: " pw2
  echo
  [[ "$ADMIN_PASSWORD" == "$pw2" ]] || die "the passwords do not match"
  ((${#ADMIN_PASSWORD} >= 10)) || die "the password must have at least 10 characters"
}

cmd_setup() {
  [[ -f "$DIR/installed" ]] && die "already installed. Use 'start'."
  need_docker
  if [[ -f "$ENV_FILE" ]]; then
    echo "Resuming an unfinished setup (address and backup choice kept in $ENV_FILE)."
  else
    ask_settings
  fi
  ask_password
  echo "==> building and starting (first time: 10-20 minutes)"
  bring_up --build
  echo "==> creating roles, settings, grading scale and the administrator"
  INITIAL_ADMIN_PASSWORD="$ADMIN_PASSWORD" compose exec -T -e INITIAL_ADMIN_USERNAME=admin \
    -e INITIAL_ADMIN_PASSWORD app node_modules/.bin/tsx prisma/seed-base.ts
  unset ADMIN_PASSWORD
  if ! round_mode; then
    echo "==> first backup"
    backup_daily
  fi
  touch "$DIR/installed"
  save_cert
  echo
  echo "Installed: $(setting APP_URL)  (login: admin + the password you typed)"
  echo
  echo "Next (docs/mac-office.md):"
  echo "  - keep a copy of $ENV_FILE somewhere safe (password manager / locked USB): it holds the database password"
  echo "  - install epe-root-ca.crt from the Desktop on users' computers and phones (§6)"
  round_mode && echo "  - backups happen only at 'close': plug in the USB drive then"
  return 0
}

cmd_start() {
  need_setup
  need_docker
  echo "==> starting"
  bring_up
  if round_mode; then
    echo "==> backups: at the end of the round ('close', with the USB drive plugged in)"
  elif backup_daily; then
    echo "==> backup ok"
  else
    echo "WARNING: the backup did not run — is the NAS / external drive connected? ($(setting BACKUP_DIR))" >&2
    echo "         The system works, but connect the drive and run: bash scripts/mac-office.sh backup" >&2
  fi
  echo
  echo "Ready: $(setting APP_URL)   (end of the day: bash scripts/mac-office.sh stop)"
}

cmd_backup() {
  need_setup
  need_docker
  if round_mode; then
    backup_round "" || die "backup failed — check the USB drive and try again."
    echo "==> backup saved to $BACKUP_WHERE — unplug the USB drive and keep it somewhere safe"
  else
    backup_daily
  fi
}

cmd_close() {
  need_setup
  need_docker
  local name
  name="round-$(date +%Y%m%d-%H%M)"
  echo "==> backing up"
  if round_mode; then
    backup_round "$name" || die "backup failed — nothing was stopped. Check the USB drive and run 'close' again."
    echo "==> archived to $BACKUP_WHERE/archive/$name — unplug the USB drive and keep it somewhere safe"
  else
    backup_daily || die "backup failed — nothing was stopped. Connect the NAS / drive and run 'close' again."
    # keep the newest backup outside the folder that retention prunes (it only looks one level deep)
    compose exec -T -e NAME="$name" backup sh -c '
      set -e
      mkdir -p "/backups/archive/$NAME"
      db=$(ls -t /backups/epe-db-*.dump | head -n 1)
      up=$(ls -t /backups/epe-uploads-*.tar.gz | head -n 1)
      cp -p "$db" "$db.sha256" "$up" "$up.sha256" "/backups/archive/$NAME/"
      cd "/backups/archive/$NAME" && sha256sum -c ./*.sha256'
    echo "==> archived to $(setting BACKUP_DIR)/archive/$name"
  fi
  compose stop
  echo "Round closed and system stopped. Next round: bash scripts/mac-office.sh start"
}

cmd_update() {
  need_setup
  need_docker
  echo "==> backing up before the update"
  if round_mode; then
    backup_round "" || die "backup failed — not updating. Check the USB drive and try again."
  else
    backup_daily || die "backup failed — not updating. Connect the NAS / drive and try again."
  fi
  echo "==> rebuilding and restarting (database changes are applied automatically)"
  bring_up --build
  compose ps
}

case "${1:-}" in
  setup) cmd_setup ;;
  start) cmd_start ;;
  stop)
    need_setup
    need_docker
    compose stop
    echo "Stopped (data is kept). Start again: bash scripts/mac-office.sh start"
    ;;
  backup) cmd_backup ;;
  close) cmd_close ;;
  update) cmd_update ;;
  status)
    need_setup
    need_docker
    compose ps
    ;;
  cert)
    need_setup
    need_docker
    save_cert
    ;;
  compose)
    need_setup
    shift
    compose "$@"
    ;;
  *)
    sed -n '2,17p' "$0" | sed 's/^# \{0,1\}//'
    exit 2
    ;;
esac
