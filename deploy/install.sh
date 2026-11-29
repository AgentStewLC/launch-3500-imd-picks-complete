#!/usr/bin/env bash
# One-command installation of the IMD PICKS backend on a SEPARATE, fresh Ubuntu 22.04/24.04 VPS (not the server of
# IMD agent #1927). Run as root or with sudo:
#
#   curl -fsSL https://raw.githubusercontent.com/identity-md-launches/launch-3500-imd-picks-complete/main/deploy/install.sh \
#     | sudo ARCHIVE_DOMAIN=archive.example.org ACME_EMAIL=ops@example.org bash
#
# or, from a checkout:  sudo ARCHIVE_DOMAIN=... ACME_EMAIL=... deploy/install.sh
#
# What it does: installs Docker Engine + Compose from Ubuntu's repositories, enables unattended security upgrades,
# opens only SSH/HTTP/HTTPS in ufw, checks out the source to /opt/imd-picks, writes deploy/.env (mode 600) from
# deploy/.env.example, creates an EMPTY deploy/secrets/keeper_key (mode 600), builds the image, starts every service
# and waits for /health. It never asks for, generates or transmits a private key. Re-running it upgrades in place.
set -euo pipefail
REPO_URL="${REPO_URL:-https://github.com/identity-md-launches/launch-3500-imd-picks-complete.git}"
REF="${REF:-main}"
DIR="${INSTALL_DIR:-/opt/imd-picks}"
DRY="${DRY_RUN:-0}"
say() { printf '\n==> %s\n' "$*"; }
run() { if [ "$DRY" = 1 ]; then echo "+ $*"; else "$@"; fi; }

[ "$DRY" = 1 ] || [ "$(id -u)" = 0 ] || { echo "Run as root (sudo)." >&2; exit 1; }
if [ -r /etc/os-release ]; then . /etc/os-release; else ID=unknown; fi
[ "${ID:-}" = ubuntu ] || [ "$DRY" = 1 ] || { echo "This installer supports Ubuntu only (found ${ID:-unknown})." >&2; exit 1; }

say "Packages: Docker, Compose, firewall, automatic security updates"
run apt-get update -y
run env DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl git ufw unattended-upgrades docker.io docker-compose-v2
run systemctl enable --now docker
run dpkg-reconfigure -f noninteractive unattended-upgrades

say "Firewall: allow SSH, HTTP, HTTPS only"
run ufw allow OpenSSH
run ufw allow 80/tcp
run ufw allow 443/tcp
run ufw allow 443/udp
run ufw --force enable

say "Source: $REPO_URL ($REF) -> $DIR"
if [ -d "$DIR/.git" ]; then run git -C "$DIR" fetch --depth 1 origin "$REF"; run git -C "$DIR" checkout -q FETCH_HEAD
else run git clone --depth 1 --branch "$REF" "$REPO_URL" "$DIR"; fi

say "Configuration: $DIR/deploy/.env (mode 600)"
ENV="$DIR/deploy/.env"
if [ "$DRY" != 1 ]; then
  umask 077
  [ -f "$ENV" ] || cp "$DIR/deploy/.env.example" "$ENV"
  set_kv() { if [ -n "$2" ]; then sed -i "s|^$1=.*|$1=$2|" "$ENV"; fi; }
  set_kv ARCHIVE_DOMAIN "${ARCHIVE_DOMAIN:-}"
  set_kv ACME_EMAIL "${ACME_EMAIL:-}"
  set_kv RPC_URL "${RPC_URL:-}"
  set_kv ALERT_WEBHOOK_URL "${ALERT_WEBHOOK_URL:-}"
  chmod 600 "$ENV"
  mkdir -p "$DIR/deploy/secrets"; chmod 700 "$DIR/deploy/secrets"
  [ -f "$DIR/deploy/secrets/keeper_key" ] || : > "$DIR/deploy/secrets/keeper_key"
  # The key file is readable by its owner only: the container's `node` user (uid 1000), never group or world.
  # (Earlier installers used 0644, which let every local account read the verifier key.) Empty = read-only keeper.
  chown 1000:1000 "$DIR/deploy/secrets/keeper_key" 2>/dev/null || echo "warning: could not chown keeper_key to uid 1000; run the installer as root" >&2
  chmod 600 "$DIR/deploy/secrets/keeper_key"
  grep -q '^ARCHIVE_DOMAIN=.\+' "$ENV" || { echo "Set ARCHIVE_DOMAIN (a DNS name pointing at this VPS) in $ENV, then re-run." >&2; exit 2; }
  grep -q '^ACME_EMAIL=.\+' "$ENV" || { echo "Set ACME_EMAIL in $ENV, then re-run." >&2; exit 2; }
fi

say "Build and start (restart: unless-stopped, health checks, autoheal)"
run docker compose -f "$DIR/deploy/docker-compose.yml" --project-directory "$DIR/deploy" up -d --build --remove-orphans

say "Waiting for the indexer health check"
if [ "$DRY" != 1 ]; then
  for i in $(seq 1 60); do
    s=$(docker inspect -f '{{.State.Health.Status}}' imd-picks-indexer-1 2>/dev/null || echo starting)
    [ "$s" = healthy ] && { echo "indexer healthy"; break; }
    sleep 10
  done
  docker compose -f "$DIR/deploy/docker-compose.yml" --project-directory "$DIR/deploy" ps
fi
cat <<MSG

Done. Public read-only endpoints (after DNS and the certificate are in place):
  https://\$ARCHIVE_DOMAIN/health        indexer/keeper health (503 when stale)
  https://\$ARCHIVE_DOMAIN/reports/<id>  verified report archive
  https://\$ARCHIVE_DOMAIN/k/health      sports ingestion health
  https://\$ARCHIVE_DOMAIN/status.json   monitor summary
The keeper is READ-ONLY until the verifier's key is placed in $DIR/deploy/secrets/keeper_key by the operator
(then: docker compose -f $DIR/deploy/docker-compose.yml restart indexer). Customer payments stay closed in the site.
MSG
