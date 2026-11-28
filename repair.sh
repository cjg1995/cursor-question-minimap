#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/common.sh
source "$ROOT_DIR/scripts/common.sh"

TARGET_DIR=""
MAIN_BUNDLE=""
SKIP_AUTOSTART=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target|-t) TARGET_DIR="$2"; shift 2 ;;
    --main-bundle) MAIN_BUNDLE="$2"; shift 2 ;;
    --skip-autostart) SKIP_AUTOSTART=1; shift ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

NODE_EXE="$(resolve_node_bin)" || { echo "Node.js is required to repair." >&2; exit 1; }

echo "==> Locate Cursor"
RESOLVED_TARGET="$("$NODE_EXE" "$ROOT_DIR/patch-workbench.js" resolve-target ${TARGET_DIR:+--target "$TARGET_DIR"})"
echo "Cursor workbench: $RESOLVED_TARGET"

echo "==> Restart the full-history helper"
"$ROOT_DIR/stop-helper.sh"

echo "==> Reinstall the minimap renderer and Cursor bridge"
INSTALL_ARGS=("--target" "$RESOLVED_TARGET")
if [[ -n "$MAIN_BUNDLE" ]]; then
  INSTALL_ARGS+=("--main-bundle" "$MAIN_BUNDLE")
fi
if [[ "$SKIP_AUTOSTART" -eq 1 ]]; then
  INSTALL_ARGS+=("--skip-autostart")
fi
"$ROOT_DIR/install.sh" "${INSTALL_ARGS[@]}"

echo "==> Verify installed files and helper health"
[[ -f "$RESOLVED_TARGET/cursor-question-minimap.js" ]] || { echo "Renderer was not copied." >&2; exit 1; }
grep -q "cursor-question-minimap.config.js" "$RESOLVED_TARGET/workbench.html" || { echo "workbench.html missing config script." >&2; exit 1; }
grep -q "cursor-question-minimap.js" "$RESOLVED_TARGET/workbench.html" || { echo "workbench.html missing renderer script." >&2; exit 1; }
test_helper_health "$ROOT_DIR/helper-config.json" || { echo "Helper health check failed." >&2; exit 1; }

echo "Repair succeeded: minimap installed and SQLite helper is healthy."
echo "If an open Cursor window has not recovered, run Developer: Reload Window."
