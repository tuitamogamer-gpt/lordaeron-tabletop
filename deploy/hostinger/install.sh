#!/usr/bin/env bash
# Puts the game and its online rooms on a Hostinger VPS (or any Debian/Ubuntu server). Run it on the server as root:
#
#   curl -fsSL https://raw.githubusercontent.com/tuitamogamer-gpt/lordaeron-tabletop/main/deploy/hostinger/install.sh | bash
#
# Optional settings, given before `bash`:
#   DOMAIN=srv123456.hstgr.cloud   a name that points to this server: the game is then served over HTTPS (ports 80 and 443)
#   PUBLIC_PORT=3005               without DOMAIN: the port the game answers on (80 by default)
#   GAME_REF=main                  the branch or tag to run
# Run it again at any time to update to the newest version; rooms in play are kept.
set -euo pipefail
REPO="${REPO:-https://github.com/tuitamogamer-gpt/lordaeron-tabletop.git}"
GAME_REF="${GAME_REF:-main}"
DIR="${DIR:-/opt/lordaeron-tabletop}"
PUBLIC_PORT="${PUBLIC_PORT:-80}"
DOMAIN="${DOMAIN:-}"

if ! command -v docker >/dev/null 2>&1; then
  echo "Installing Docker…"
  curl -fsSL https://get.docker.com | sh
fi
if ! command -v git >/dev/null 2>&1; then apt-get update -y && apt-get install -y git; fi

if [ -d "$DIR/.git" ]; then
  git -C "$DIR" fetch --depth 1 origin "$GAME_REF"
  git -C "$DIR" checkout -q -B "$GAME_REF" FETCH_HEAD
else
  git clone --depth 1 --branch "$GAME_REF" "$REPO" "$DIR"
fi
cd "$DIR"
{
  echo "PUBLIC_PORT=$PUBLIC_PORT"
  echo "BUILD_COMMIT=$(git rev-parse --short HEAD)"
  [ -n "$DOMAIN" ] && echo "DOMAIN=$DOMAIN"
} > .env

if [ -n "$DOMAIN" ]; then
  docker compose -f docker-compose.yml -f docker-compose.https.yml up -d --build --remove-orphans
  ADDRESS="https://$DOMAIN"
else
  docker compose up -d --build --remove-orphans
  ADDRESS="http://$(curl -fsS4 --max-time 5 https://ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')$([ "$PUBLIC_PORT" = 80 ] || echo ":$PUBLIC_PORT")"
fi
docker image prune -f >/dev/null 2>&1 || true
echo
echo "Lordaeron is running at $ADDRESS"
echo "Open it, choose Multiplayer, create a room and share its link."
