#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT
source "$ROOT/ops/retry-ssh-transport.sh"

cat > "$TEMP_DIR/fake-ssh" <<'FAKE'
#!/usr/bin/env bash
count=0
[[ -f "$FAKE_COUNT_FILE" ]] && count="$(<"$FAKE_COUNT_FILE")"
count=$((count + 1))
printf '%s' "$count" > "$FAKE_COUNT_FILE"
if [[ "${FAKE_MODE:-transient}" == auth ]]; then
  echo 'Permission denied (publickey).' >&2
  exit 255
fi
if ((count < 3)); then
  echo 'ssh: connect to host host port 22: Connection timed out' >&2
  exit 255
fi
if [[ -n "${FAKE_EXPECTED_STDIN:-}" ]]; then
  input="$(cat)"
  [[ "$input" == "$FAKE_EXPECTED_STDIN" ]] || exit 2
fi
echo 'fake ssh succeeded'
FAKE
chmod +x "$TEMP_DIR/fake-ssh"

export SSH_RETRY_ATTEMPTS=4
export SSH_RETRY_INITIAL_DELAY_SECONDS=0
export FAKE_COUNT_FILE="$TEMP_DIR/transient-count"
retry_ssh_transport "$TEMP_DIR/fake-ssh" >/dev/null
[[ "$(<"$FAKE_COUNT_FILE")" == 3 ]]

printf 'deployment payload\n' > "$TEMP_DIR/payload"
export FAKE_COUNT_FILE="$TEMP_DIR/stdin-count"
export FAKE_EXPECTED_STDIN='deployment payload'
SSH_RETRY_STDIN_FILE="$TEMP_DIR/payload" retry_ssh_transport "$TEMP_DIR/fake-ssh" >/dev/null
[[ "$(<"$FAKE_COUNT_FILE")" == 3 ]]

export FAKE_COUNT_FILE="$TEMP_DIR/auth-count"
export FAKE_MODE=auth
if retry_ssh_transport "$TEMP_DIR/fake-ssh" >/dev/null 2>&1; then
  echo 'Expected an authentication error to fail.' >&2
  exit 1
fi
[[ "$(<"$FAKE_COUNT_FILE")" == 1 ]]

echo 'SSH transport retry checks passed.'
