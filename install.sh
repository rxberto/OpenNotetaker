#!/usr/bin/env bash
# OpenNotetaker installer: sets up a self-hosted instance with the published Docker images.
#
#   curl -fsSL https://raw.githubusercontent.com/rxberto/OpenNotetaker/main/install.sh -o install.sh
#   less install.sh          # read it first: it's short
#   bash install.sh
#
# What it does (and nothing else):
#   1. checks Docker + Compose v2 and openssl;
#   2. downloads docker-compose.yml and .env.example for the chosen version into --dir;
#   3. writes .env with fresh random secrets (never overwrites an existing .env), mode 600;
#   4. pulls the images and starts the stack (skip with --no-start).
# It never asks for your AI keys (add them later in Settings → AI providers, encrypted at rest)
# and never sends anything anywhere except the downloads from GitHub and ghcr.io.
#
# Options: --dir <path> (default ./opennotetaker)  --version <vX.Y.Z|main> (default latest release)
#          --domain <notes.example.com>  --emails <a@b.com,c@d.com>  --yes (no prompts)  --no-start
set -euo pipefail

REPO="rxberto/OpenNotetaker"
DIR="./opennotetaker"
VERSION=""
DOMAIN="${ONT_DOMAIN:-}"
EMAILS="${ONT_EMAILS:-}"
ASSUME_YES=0
START=1

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
info() { printf '  %s\n' "$*"; }
fail() {
  printf '\033[31m✗ %s\033[0m\n' "$*" >&2
  exit 1
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dir) DIR="${2:?--dir needs a path}"; shift 2 ;;
    --version) VERSION="${2:?--version needs a value}"; shift 2 ;;
    --domain) DOMAIN="${2:?--domain needs a value}"; shift 2 ;;
    --emails) EMAILS="${2:?--emails needs a value}"; shift 2 ;;
    --yes | -y) ASSUME_YES=1; shift ;;
    --no-start) START=0; shift ;;
    -h | --help) sed -n '2,20p' "$0"; exit 0 ;;
    *) fail "Unknown option: $1 (see --help)" ;;
  esac
done

# Prompts read from the terminal even when the script itself comes through a pipe.
ask() {
  local prompt="$1" default="${2:-}" reply=""
  if [[ $ASSUME_YES -eq 1 ]]; then
    printf '%s' "$default"
    return
  fi
  if [[ -r /dev/tty ]]; then
    read -r -p "  $prompt${default:+ [$default]}: " reply </dev/tty || true
  fi
  printf '%s' "${reply:-$default}"
}

bold "OpenNotetaker installer"

# 1. Requirements
command -v docker >/dev/null || fail "Docker is required: https://docs.docker.com/engine/install/"
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 is required (the 'docker compose' plugin)."
command -v openssl >/dev/null || fail "openssl is required to generate the secrets."
command -v curl >/dev/null || fail "curl is required."

# 2. Version + files
if [[ -z "$VERSION" ]]; then
  VERSION="$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" 2>/dev/null |
    sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p' | head -n1 || true)"
  [[ -n "$VERSION" ]] || fail "No published release found yet. Use --version main to build from source instead (see docs/DEPLOY.md)."
fi
[[ "$VERSION" =~ ^(v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?|main)$ ]] || fail "Invalid --version: $VERSION"
info "Version: $VERSION"

mkdir -p "$DIR"
cd "$DIR" || fail "Cannot enter $DIR"
RAW="https://raw.githubusercontent.com/$REPO/$VERSION"
for f in docker-compose.yml .env.example; do
  if [[ -f "$f" ]]; then
    info "$f already exists, keeping it"
  else
    curl -fsSL "$RAW/$f" -o "$f.tmp" || fail "Could not download $f for $VERSION"
    mv "$f.tmp" "$f"
    info "Downloaded $f"
  fi
done

# 3. .env with fresh secrets (never overwritten)
if [[ -f .env ]]; then
  info ".env already exists: keeping your configuration and secrets"
else
  DOMAIN="$(ask "Public domain of this instance (e.g. notes.example.com)" "${DOMAIN:-localhost}")"
  EMAILS="$(ask "Google account(s) allowed to sign in, comma-separated" "$EMAILS")"
  [[ -n "$EMAILS" ]] || fail "At least one allowed email is needed (ALLOWED_EMAILS)."
  [[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || fail "Invalid domain: $DOMAIN"
  # Strict allowlist: these values go into sed replacements and .env (no | & \\ $ quotes or spaces).
  [[ "$EMAILS" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+(,[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+)*$ ]] ||
    fail "Invalid email list (comma-separated, no spaces): $EMAILS"
  if [[ "$DOMAIN" == localhost* ]]; then URL="http://$DOMAIN"; else URL="https://$DOMAIN"; fi

  PG_PASSWORD="$(openssl rand -hex 24)"
  umask 077
  # Written to a temp file and moved into place only when complete: a failure never leaves an
  # empty .env behind (which the next run would then refuse to regenerate).
  trap 'rm -f .env.tmp' EXIT
  {
    sed -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$PG_PASSWORD|" \
      -e "s|^DATABASE_URL=.*|DATABASE_URL=postgres://ont:$PG_PASSWORD@db:5432/opennotetaker|" \
      -e "s|^APP_ENCRYPTION_KEY=.*|APP_ENCRYPTION_KEY=$(openssl rand -base64 32)|" \
      -e "s|^AUTH_SECRET=.*|AUTH_SECRET=$(openssl rand -base64 32)|" \
      -e "s|^AUTH_URL=.*|AUTH_URL=$URL|" \
      -e "s|^ALLOWED_EMAILS=.*|ALLOWED_EMAILS=$EMAILS|" \
      -e "s|^ONT_VERSION=.*|ONT_VERSION=${VERSION#v}|" \
      .env.example
  } >.env.tmp
  grep -q '^APP_ENCRYPTION_KEY=.\{40,\}$' .env.tmp || fail "Could not generate .env"
  chmod 600 .env.tmp
  mv .env.tmp .env
  info "Wrote .env (mode 600) with new random secrets"
  bold "Back up APP_ENCRYPTION_KEY from .env somewhere safe (a password manager)."
  info "Without it, stored API keys, Google/Plaud connections and backups can't be decrypted."
fi

grep -q '^GOOGLE_CLIENT_ID=.\+' .env || {
  bold "Next: Google sign-in"
  info "Create an OAuth client (Web application) and put GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET in .env."
  info "Step by step: https://github.com/$REPO/blob/main/docs/DEPLOY.md#3-google-cloud-login-google-drive-y-google-calendar"
}

# 4. Start
if [[ $START -eq 1 ]]; then
  if [[ "$VERSION" == "main" ]]; then
    fail "--version main has no published images: clone the repo and run 'docker compose up -d --build' (docs/DEPLOY.md)."
  fi
  bold "Pulling images and starting"
  docker compose pull
  docker compose up -d --no-build
  info "Started. The web listens on 127.0.0.1:\${WEB_PORT:-3100}: put your reverse proxy (HTTPS) in front."
  info "Logs: docker compose logs -f worker   (look for 'worker ready')"
else
  info "Not started (--no-start). When ready: cd $DIR && docker compose pull && docker compose up -d --no-build"
fi
bold "Done."
