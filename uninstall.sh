#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/common.sh
source "$ROOT_DIR/scripts/common.sh"

TARGET_DIR=""
MAIN_BUNDLE=""
SKIP_STOP=0
SKIP_AUTOSTART=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target|-t) TARGET_DIR="$2"; shift 2 ;;
    --main-bundle) MAIN_BUNDLE="$2"; shift 2 ;;
    --skip-stop) SKIP_STOP=1; shift ;;
    --skip-autostart) SKIP_AUTOSTART=1; shift ;;
    --help|-h)
      echo "Usage: ./uninstall.sh [--target <workbench-dir-or-Cursor.app>] [--main-bundle <file>] [--skip-stop] [--skip-autostart]"
      exit 0
      ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

LAUNCH_AGENTS_DIR="$HOME/Library/LaunchAgents"
HELPER_LABEL="com.cursor-question-minimap.helper"
MAINTENANCE_LABEL="com.cursor-question-minimap.maintenance"
HELPER_PLIST="$LAUNCH_AGENTS_DIR/${HELPER_LABEL}.plist"
MAINTENANCE_PLIST="$LAUNCH_AGENTS_DIR/${MAINTENANCE_LABEL}.plist"

if [[ "$SKIP_AUTOSTART" -eq 0 ]]; then
  if [[ "$(uname -s)" == "Darwin" ]]; then
    bootout_launch_agent "$MAINTENANCE_LABEL" "$MAINTENANCE_PLIST"
    bootout_launch_agent "$HELPER_LABEL" "$HELPER_PLIST"
    if [[ -f "$MAINTENANCE_PLIST" || -f "$HELPER_PLIST" ]]; then
      rm -f "$MAINTENANCE_PLIST" "$HELPER_PLIST"
      echo "Removed macOS LaunchAgents from $LAUNCH_AGENTS_DIR"
    fi
  fi
  "$ROOT_DIR/stop-maintenance.sh" --disable
fi

NODE_EXE="$(resolve_node_bin)" || {
  echo "Node.js is required to run uninstall.sh." >&2
  exit 1
}

RESOLVED_TARGET="$("$NODE_EXE" "$ROOT_DIR/patch-workbench.js" resolve-target ${TARGET_DIR:+--target "$TARGET_DIR"})"
UNINSTALL_ARGS=("uninstall" "--target" "$RESOLVED_TARGET" "--source-root" "$ROOT_DIR")
if [[ -n "$MAIN_BUNDLE" ]]; then
  UNINSTALL_ARGS+=("--main-bundle" "$MAIN_BUNDLE")
fi
"$NODE_EXE" "$ROOT_DIR/patch-workbench.js" "${UNINSTALL_ARGS[@]}"

if [[ "$SKIP_STOP" -eq 0 ]]; then
  "$ROOT_DIR/stop-helper.sh"
fi

echo "Restart Cursor to unload Cursor Question Minimap."
