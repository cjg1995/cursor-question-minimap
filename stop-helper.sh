#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/common.sh
source "$ROOT_DIR/scripts/common.sh"

PID_PATH="$ROOT_DIR/.cursor-question-minimap-helper.pid"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --pid-path) PID_PATH="$2"; shift 2 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

NODE_HELPER="$ROOT_DIR/cursor-question-minimap-helper.js"
PYTHON_HELPER="$ROOT_DIR/cursor_question_minimap_helper.py"
stopped_any=0

if [[ -f "$PID_PATH" ]]; then
  pid_val="$(tr -d '[:space:]' < "$PID_PATH" || true)"
  if is_owned_process "$pid_val" "$NODE_HELPER" || is_owned_process "$pid_val" "$PYTHON_HELPER"; then
    stop_owned_pid "$pid_val"
    echo "Stopped helper pid $pid_val"
    stopped_any=1
  else
    echo "Helper pid ${pid_val:-empty} is stale or belongs to another process"
  fi
fi

for needle in "$NODE_HELPER" "$PYTHON_HELPER"; do
  while IFS= read -r orphan; do
    [[ -n "$orphan" ]] || continue
    if kill -0 "$orphan" 2>/dev/null; then
      stop_owned_pid "$orphan"
      echo "Stopped helper pid $orphan"
      stopped_any=1
    fi
  done < <(find_owned_pids "$needle")
done

if [[ "$stopped_any" -eq 0 && ! -f "$PID_PATH" ]]; then
  echo "No running helper process found"
fi
rm -f "$PID_PATH"
