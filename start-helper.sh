#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/common.sh
source "$ROOT_DIR/scripts/common.sh"

CONFIG_PATH="$ROOT_DIR/helper-config.json"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --config) CONFIG_PATH="$2"; shift 2 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

[[ -f "$CONFIG_PATH" ]] || { echo "Missing helper config: $CONFIG_PATH" >&2; exit 1; }

NODE_HELPER="$ROOT_DIR/cursor-question-minimap-helper.js"
PYTHON_HELPER="$ROOT_DIR/cursor_question_minimap_helper.py"
PID_PATH="$ROOT_DIR/.cursor-question-minimap-helper.pid"
STDOUT_LOG="$ROOT_DIR/cursor-question-minimap-helper.out.log"
STDERR_LOG="$ROOT_DIR/cursor-question-minimap-helper.err.log"

existing_pid=""
if [[ -f "$PID_PATH" ]]; then
  candidate_pid="$(tr -d '[:space:]' < "$PID_PATH" || true)"
  if is_owned_process "$candidate_pid" "$NODE_HELPER" || is_owned_process "$candidate_pid" "$PYTHON_HELPER"; then
    existing_pid="$candidate_pid"
  fi
fi
if [[ -z "$existing_pid" ]]; then
  existing_pid="$(find_owned_pids "$NODE_HELPER" | head -n 1 || true)"
fi
if [[ -z "$existing_pid" ]]; then
  existing_pid="$(find_owned_pids "$PYTHON_HELPER" | head -n 1 || true)"
fi

if test_helper_health "$CONFIG_PATH"; then
  if [[ -n "$existing_pid" ]]; then
    printf '%s\n' "$existing_pid" > "$PID_PATH"
  fi
  echo "Helper already running with pid ${existing_pid:-unknown}"
  exit 0
fi

if [[ -n "$existing_pid" ]]; then
  stop_owned_pid "$existing_pid"
fi
rm -f "$PID_PATH"

RUNTIME_NAME=""
CMD=()
if [[ -f "$NODE_HELPER" ]] && NODE_EXE="$(resolve_node_bin)" && node_supports_builtin_sqlite "$NODE_EXE"; then
  RUNTIME_NAME="Node (node:sqlite)"
  CMD=("$NODE_EXE" "--disable-warning=ExperimentalWarning" "$NODE_HELPER" "--config" "$CONFIG_PATH")
elif [[ -f "$PYTHON_HELPER" ]] && PYTHON_EXE="$(resolve_python_bin)"; then
  RUNTIME_NAME="Python (sqlite3)"
  CMD=("$PYTHON_EXE" "-u" "$PYTHON_HELPER" "--config" "$CONFIG_PATH")
else
  echo "No usable Node (>= 22.5 with node:sqlite) or Python 3 runtime was found for the helper." >&2
  exit 1
fi

nohup "${CMD[@]}" </dev/null >"$STDOUT_LOG" 2>"$STDERR_LOG" &
HELPER_PID=$!
printf '%s\n' "$HELPER_PID" > "$PID_PATH"

for _ in $(seq 1 50); do
  sleep 0.1
  if test_helper_health "$CONFIG_PATH"; then
    echo "Started ${RUNTIME_NAME} helper with pid ${HELPER_PID}"
    exit 0
  fi
  if ! kill -0 "$HELPER_PID" 2>/dev/null; then
    break
  fi
done

rm -f "$PID_PATH"
ERR_TAIL="no stderr log"
if [[ -f "$STDERR_LOG" ]]; then
  ERR_TAIL="$(tail -n 8 "$STDERR_LOG" | tr '\n' ' ')"
fi
echo "Helper failed to become healthy: $ERR_TAIL" >&2
exit 1
