#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/common.sh
source "$ROOT_DIR/scripts/common.sh"

DISABLE=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --disable|-d) DISABLE=1; shift ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

MAINTENANCE_CONFIG="$ROOT_DIR/.cursor-question-minimap-maintenance.json"
GUARDIAN_SCRIPT="$ROOT_DIR/cursor-question-minimap-maintenance.js"
PID_PATH="$ROOT_DIR/.cursor-question-minimap-maintenance.pid"

if [[ "$DISABLE" -eq 1 ]]; then
  if NODE_EXE="$(resolve_node_bin)"; then
    "$NODE_EXE" "$ROOT_DIR/patch-workbench.js" set-maintenance --config "$MAINTENANCE_CONFIG" --enabled false
  fi
fi

while IFS= read -r pid; do
  [[ -n "$pid" ]] || continue
  if [[ "$DISABLE" -eq 1 ]]; then
    # Give an in-flight repair a moment to finish cleanly after seeing enabled=false.
    for _ in $(seq 1 25); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.2
    done
  fi
  if kill -0 "$pid" 2>/dev/null; then
    stop_owned_pid "$pid"
  fi
  echo "Stopped update guardian pid $pid"
done < <(find_owned_pids "$GUARDIAN_SCRIPT")

rm -f "$PID_PATH"
