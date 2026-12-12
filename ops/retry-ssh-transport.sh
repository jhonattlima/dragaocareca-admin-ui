#!/usr/bin/env bash

# Retry only transient SSH/SCP transport failures. Authentication, host-key,
# and remote command errors fail immediately so retries do not hide real faults.
retry_ssh_transport() {
  local attempt max_attempts delay output status stdin_file
  max_attempts="${SSH_RETRY_ATTEMPTS:-4}"
  delay="${SSH_RETRY_INITIAL_DELAY_SECONDS:-5}"
  stdin_file="${SSH_RETRY_STDIN_FILE:-}"
  output="$(mktemp)"

  for ((attempt = 1; attempt <= max_attempts; attempt++)); do
    if [[ -n "$stdin_file" ]]; then
      if "$@" <"$stdin_file" >"$output" 2>&1; then
        cat "$output"
        rm -f "$output"
        return 0
      else
        status=$?
      fi
    elif "$@" >"$output" 2>&1; then
      cat "$output"
      rm -f "$output"
      return 0
    else
      status=$?
    fi

    cat "$output"
    if ! grep -Eiq \
      'ssh: connect to host .* (Connection timed out|Connection refused|No route to host)|Connection timed out|Connection reset( by peer)?|Broken pipe|Operation timed out|Temporary failure in name resolution|kex_exchange_identification:.*(closed|reset)|Connection closed by .*port' \
      "$output"; then
      rm -f "$output"
      return "$status"
    fi

    if ((attempt == max_attempts)); then
      printf 'SSH/SCP transport failed after %s attempts.\n' "$attempt" >&2
      rm -f "$output"
      return "$status"
    fi

    printf 'Transient SSH/SCP transport error; retry %s/%s in %ss.\n' \
      "$((attempt + 1))" "$max_attempts" "$delay" >&2
    sleep "$delay"
    delay=$((delay * 2))
  done
}
