#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONFIG_PATH="$ROOT_DIR/helper-config.json"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --config) CONFIG_PATH="$2"; shift 2 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

# Keep repair independent of SQLite loading/health, especially after an update.
errors=()
if ! "$ROOT_DIR/start-maintenance.sh"; then
  errors+=("Update guardian failed to start")
fi
if ! "$ROOT_DIR/start-helper.sh" --config "$CONFIG_PATH"; then
  errors+=("Full-history helper failed to start")
fi

if [[ ${#errors[@]} -gt 0 ]]; then
  printf '%s; ' "${errors[@]}" >&2
  echo >&2
  exit 1
fi
