#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/common.sh
source "$ROOT_DIR/scripts/common.sh"

MAINTENANCE_CONFIG="$ROOT_DIR/.cursor-question-minimap-maintenance.json"
GUARDIAN_SCRIPT="$ROOT_DIR/cursor-question-minimap-maintenance.js"
PID_PATH="$ROOT_DIR/.cursor-question-minimap-maintenance.pid"
STATUS_PATH="$ROOT_DIR/.cursor-question-minimap-maintenance-status.json"
STDOUT_LOG="$ROOT_DIR/cursor-question-minimap-maintenance.out.log"
STDERR_LOG="$ROOT_DIR/cursor-question-minimap-maintenance.err.log"

[[ -f "$MAINTENANCE_CONFIG" ]] || exit 0
ENABLED="$(read_json_field "$MAINTENANCE_CONFIG" enabled || true)"
[[ "$ENABLED" == "true" || "$ENABLED" == "True" ]] || exit 0

existing_pid="$(find_owned_pids "$GUARDIAN_SCRIPT" | head -n 1 || true)"
if [[ -n "$existing_pid" ]]; then
  printf '%s\n' "$existing_pid" > "$PID_PATH"
  echo "Update guardian already running with pid $existing_pid"
  exit 0
fi

NODE_EXE="$(resolve_node_bin)" || { echo "Node.js is required for the update guardian. Install via 'brew install node'." >&2; exit 1; }

nohup "$NODE_EXE" "$GUARDIAN_SCRIPT" --config "$MAINTENANCE_CONFIG" </dev/null >"$STDOUT_LOG" 2>"$STDERR_LOG" &
GUARDIAN_PID=$!
printf '%s\n' "$GUARDIAN_PID" > "$PID_PATH"

for _ in $(seq 1 50); do
  sleep 0.1
  if [[ -f "$STATUS_PATH" ]]; then
    status_running="$(read_json_field "$STATUS_PATH" running || true)"
    status_pid="$(read_json_field "$STATUS_PATH" pid || true)"
    if [[ ("$status_running" == "true" || "$status_running" == "True") && "$status_pid" == "$GUARDIAN_PID" ]]; then
      echo "Started update guardian with pid $GUARDIAN_PID"
      exit 0
    fi
  fi
  if ! kill -0 "$GUARDIAN_PID" 2>/dev/null; then
    break
  fi
done

echo "The update guardian did not become ready; check cursor-question-minimap-maintenance.err.log." >&2
exit 1
