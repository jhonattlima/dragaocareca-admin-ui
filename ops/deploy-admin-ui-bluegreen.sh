#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="${ADMIN_UI_RUNTIME_DIR:-/srv/dragaocareca/admin-ui-standalone}"
COMPOSE=(docker compose --project-name dragaocareca-admin-ui --env-file "$ROOT/ops.env" -f "$ROOT/docker-compose.admin-ui.yml")
LEGACY="${ADMIN_UI_LEGACY_CONTAINER:-dragaocareca-admin-web-1}"
url="http://127.0.0.1:${ADMIN_UI_HTTP_PORT:-18084}/"
check() { curl --fail --silent --show-error --max-time 10 "$url" >/dev/null; }
case "${1:-}" in
  --candidate)
    sed -i 's/^ADMIN_UI_NETWORK_ALIAS=.*/ADMIN_UI_NETWORK_ALIAS=admin-web-candidate/' "$ROOT/ops.env"
    "${COMPOSE[@]}" up -d --force-recreate
    for _ in $(seq 1 30); do check && exit 0; sleep 2; done
    "${COMPOSE[@]}" logs --tail=100; exit 1 ;;
  --smoke) check ;;
  --promote)
    check || { echo 'Admin UI candidate is not healthy' >&2; exit 1; }
    docker stop "$LEGACY" >/dev/null 2>&1 || true
    sed -i 's/^ADMIN_UI_NETWORK_ALIAS=.*/ADMIN_UI_NETWORK_ALIAS=admin-web/' "$ROOT/ops.env"
    "${COMPOSE[@]}" up -d --force-recreate
    for _ in $(seq 1 30); do check && exit 0; sleep 2; done
    "${COMPOSE[@]}" logs --tail=100; exit 1 ;;
  --rollback) "${COMPOSE[@]}" down || true; docker start "$LEGACY" >/dev/null 2>&1 || true ;;
  *) echo "usage: $0 --candidate|--smoke|--promote|--rollback" >&2; exit 64 ;;
esac
