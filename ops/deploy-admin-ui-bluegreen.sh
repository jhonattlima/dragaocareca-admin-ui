#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="${ADMIN_UI_RUNTIME_DIR:-/srv/dragaocareca/admin-ui-standalone}"
export ADMIN_UI_RUNTIME_DIR="$ROOT"
COMPOSE=(docker compose --project-name dragaocareca-admin-ui --env-file "$ROOT/ops.env" -f "$ROOT/docker-compose.admin-ui.yml")
ACTIVE_FILE="$ROOT/active-color"
CANDIDATE_FILE="$ROOT/candidate-color"
PROXY_CONFIG_DIR="$ROOT/nginx-conf"
PROXY_CONFIG="$PROXY_CONFIG_DIR/default.conf"
mkdir -p "$PROXY_CONFIG_DIR"
if [[ ! -f "$PROXY_CONFIG" ]]; then
  cp "$ROOT/admin-ui-proxy.conf.template" "$PROXY_CONFIG"
fi

service_for() { printf 'admin-ui-%s' "$1"; }
image_key_for() { printf 'ADMIN_UI_IMAGE_%s' "${1^^}"; }
port_for() { [[ "$1" == blue ]] && printf '18084' || printf '18085'; }
is_color() { [[ "$1" == blue || "$1" == green ]]; }
write_proxy_config() {
  local color="$1" tmp="$PROXY_CONFIG.tmp"
  is_color "$color" || { echo "Invalid Admin UI color: $color" >&2; return 64; }
  cat > "$tmp" <<EOF
server {
  listen 80;
  server_name _;
  location / {
    proxy_pass http://$(service_for "$color"):80;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
  }
}
EOF
  mv "$tmp" "$PROXY_CONFIG"
}
wait_candidate() {
  local color="$1" service
  service="$(service_for "$color")"
  for _ in $(seq 1 30); do
    if "${COMPOSE[@]}" exec -T "$service" wget --spider --quiet http://127.0.0.1/; then return 0; fi
    sleep 2
  done
  "${COMPOSE[@]}" logs --tail=100 "$service" >&2
  return 1
}
bundle_for() {
  local service="$1"
  "${COMPOSE[@]}" exec -T "$service" sh -c 'wget -qO- http://127.0.0.1/ | grep -oE "main\\.[a-f0-9]+\\.js" | head -n 1'
}
wait_gateway() {
  local expected_color="$1" expected_bundle actual_bundle
  expected_bundle="$(bundle_for "$(service_for "$expected_color")")"
  [[ -n "$expected_bundle" ]] || { echo "Could not determine the expected Admin UI bundle for $expected_color" >&2; return 1; }
  for _ in $(seq 1 30); do
    actual_bundle="$(bundle_for admin-ui-gateway 2>/dev/null || true)"
    if [[ "$actual_bundle" == "$expected_bundle" ]]; then
      printf 'Admin UI gateway serves %s from %s\n' "$actual_bundle" "$expected_color"
      return 0
    fi
    sleep 2
  done
  printf 'Admin UI gateway serves %s; expected %s from %s\n' "${actual_bundle:-<no bundle>}" "$expected_bundle" "$expected_color" >&2
  "${COMPOSE[@]}" logs --tail=100 admin-ui-gateway >&2
  return 1
}
cleanup_obsolete() {
  local active old threshold available service container_id image_id active_container_id active_image_id
  [[ ! -f "$CANDIDATE_FILE" ]] || { echo 'Admin UI candidate is still staged; refusing cleanup' >&2; return 1; }
  [[ -f "$ACTIVE_FILE" ]] || { echo 'No active Admin UI slot is recorded; skipping cleanup' >&2; return 0; }
  active="$(<"$ACTIVE_FILE")"
  is_color "$active" || { echo "Invalid active Admin UI color: $active" >&2; return 1; }
  wait_gateway "$active" || { echo 'Admin UI gateway does not serve the recorded active slot; refusing cleanup' >&2; return 1; }
  [[ -f "$ROOT/previous-color" ]] || { echo 'No previous Admin UI slot is recorded; skipping cleanup' >&2; return 0; }
  old="$(<"$ROOT/previous-color")"
  is_color "$old" || { echo "Previous Admin UI slot is not an app-owned color: $old; skipping cleanup"; return 0; }
  [[ "$old" != "$active" ]] || { echo 'Previous slot matches active slot; refusing cleanup' >&2; return 1; }
  threshold="${ADMIN_UI_CLEANUP_BELOW_BYTES:-5368709120}"
  [[ "$threshold" =~ ^[0-9]+$ ]] || { echo 'ADMIN_UI_CLEANUP_BELOW_BYTES must be an integer byte count' >&2; return 1; }
  available="$(df -PB1 "$ROOT" | awk 'NR == 2 { print $4 }')"
  [[ "$available" =~ ^[0-9]+$ ]] || { echo "Could not determine free disk space at $ROOT" >&2; return 1; }
  if (( available >= threshold )); then
    echo "Admin UI cleanup: skipped; ${available} bytes free (threshold ${threshold})"
    return 0
  fi
  service="$(service_for "$old")"
  container_id="$("${COMPOSE[@]}" ps -q "$service" | head -n 1)"
  if [[ -z "$container_id" ]]; then
    echo "Admin UI cleanup: obsolete slot $old is already absent"
    rm -f "$ROOT/previous-color"
    return 0
  fi
  image_id="$(docker inspect --format '{{.Image}}' "$container_id")"
  if [[ "$(docker inspect --format '{{.State.Running}}' "$container_id")" == true ]]; then docker stop "$container_id" >/dev/null; fi
  docker rm "$container_id" >/dev/null
  rm -f "$ROOT/previous-color"
  echo "Admin UI cleanup: removed obsolete slot $old without deleting persistent data"
  active_container_id="$("${COMPOSE[@]}" ps -q "$(service_for "$active")" | head -n 1)"
  active_image_id="$(docker inspect --format '{{.Image}}' "$active_container_id")"
  if [[ "$image_id" != "$active_image_id" && -z "$(docker ps -aq --filter "ancestor=$image_id")" ]]; then
    docker image rm "$image_id" >/dev/null 2>&1 || echo 'Admin UI cleanup: old image retained because Docker still references it'
  else
    echo 'Admin UI cleanup: old image retained because it is shared with the active release or another container'
  fi
}

case "${1:-}" in
  --candidate)
    : "${ADMIN_UI_CANDIDATE_IMAGE:?Set ADMIN_UI_CANDIDATE_IMAGE to the immutable image digest}"
    active=""
    [[ -f "$ACTIVE_FILE" ]] && active="$(<"$ACTIVE_FILE")"
    is_color "$active" || active=""
    if [[ "$active" == blue ]]; then candidate=green; else candidate=blue; fi
    image_key="$(image_key_for "$candidate")"
    sed -i "s#^${image_key}=.*#${image_key}=${ADMIN_UI_CANDIDATE_IMAGE}#" "$ROOT/ops.env"
    "${COMPOSE[@]}" up -d --force-recreate "$(service_for "$candidate")"
    wait_candidate "$candidate"
    printf '%s\n' "$candidate" > "$CANDIDATE_FILE.tmp"
    mv "$CANDIDATE_FILE.tmp" "$CANDIDATE_FILE"
    ;;
  --smoke)
    [[ -f "$CANDIDATE_FILE" ]] || { echo 'No Admin UI candidate is staged' >&2; exit 1; }
    candidate="$(<"$CANDIDATE_FILE")"
    is_color "$candidate" || { echo 'Invalid Admin UI candidate marker' >&2; exit 1; }
    wait_candidate "$candidate"
    ;;
  --promote)
    if [[ ! -f "$CANDIDATE_FILE" ]]; then
      active=""
      [[ -f "$ACTIVE_FILE" ]] && active="$(<"$ACTIVE_FILE")"
      is_color "$active" || { echo 'No Admin UI candidate is staged' >&2; exit 1; }
      wait_gateway "$active"
      printf 'Admin UI candidate was already promoted to %s.\n' "$active"
      exit 0
    fi
    candidate="$(<"$CANDIDATE_FILE")"
    is_color "$candidate" || { echo 'Invalid Admin UI candidate marker' >&2; exit 1; }
    old=""
    [[ -f "$ACTIVE_FILE" ]] && old="$(<"$ACTIVE_FILE")"
    is_color "$old" || old=""
    wait_candidate "$candidate"
    write_proxy_config "$candidate"
    "${COMPOSE[@]}" up -d admin-ui-gateway
    "${COMPOSE[@]}" exec -T admin-ui-gateway nginx -t
    "${COMPOSE[@]}" exec -T admin-ui-gateway nginx -s reload
    if ! wait_gateway "$candidate"; then
      if [[ -n "$old" ]]; then
        write_proxy_config "$old"
        "${COMPOSE[@]}" exec -T admin-ui-gateway nginx -t
        "${COMPOSE[@]}" exec -T admin-ui-gateway nginx -s reload
        wait_gateway "$old"
      fi
      exit 1
    fi
    [[ -n "$old" ]] && printf '%s\n' "$old" > "$ROOT/previous-color"
    printf '%s\n' "$candidate" > "$ACTIVE_FILE.tmp"
    mv "$ACTIVE_FILE.tmp" "$ACTIVE_FILE"
    rm -f "$CANDIDATE_FILE"
    ;;
  --rollback)
    [[ -f "$ROOT/previous-color" ]] || { echo 'No previous Admin UI color is available; it may have been retired after a successful low-disk release' >&2; exit 1; }
    previous="$(<"$ROOT/previous-color")"
    active="$(<"$ACTIVE_FILE")"
    is_color "$previous" && is_color "$active" || { echo 'Invalid Admin UI rollback markers' >&2; exit 1; }
    write_proxy_config "$previous"
    "${COMPOSE[@]}" exec -T admin-ui-gateway nginx -t
    "${COMPOSE[@]}" exec -T admin-ui-gateway nginx -s reload
    wait_gateway "$previous"
    printf '%s\n' "$active" > "$ROOT/previous-color"
    printf '%s\n' "$previous" > "$ACTIVE_FILE.tmp"
    mv "$ACTIVE_FILE.tmp" "$ACTIVE_FILE"
    ;;
  --cleanup-obsolete)
    cleanup_obsolete
    ;;
  *) echo "usage: $0 --candidate|--smoke|--promote|--rollback|--cleanup-obsolete" >&2; exit 64 ;;
esac
