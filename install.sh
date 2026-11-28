#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/common.sh
source "$ROOT_DIR/scripts/common.sh"

TARGET_DIR=""
MAIN_BUNDLE=""
SKIP_START=0
SKIP_AUTOSTART=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target|-t) TARGET_DIR="$2"; shift 2 ;;
    --main-bundle) MAIN_BUNDLE="$2"; shift 2 ;;
    --skip-start) SKIP_START=1; shift ;;
    --skip-autostart) SKIP_AUTOSTART=1; shift ;;
    --help|-h)
      echo "Usage: ./install.sh [--target <workbench-dir-or-Cursor.app>] [--main-bundle <file>] [--skip-start] [--skip-autostart]"
      exit 0
      ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

NODE_EXE="$(resolve_node_bin)" || {
  echo "Node.js is required to install Cursor Question Minimap on macOS." >&2
  echo "Install Node.js 22+ (e.g. 'brew install node') and re-run ./install.sh." >&2
  exit 1
}

RESOLVED_TARGET="$("$NODE_EXE" "$ROOT_DIR/patch-workbench.js" resolve-target ${TARGET_DIR:+--target "$TARGET_DIR"})"
WORKBENCH_HTML="$RESOLVED_TARGET/workbench.html"

if [[ ! -w "$RESOLVED_TARGET" || ! -w "$WORKBENCH_HTML" ]]; then
  echo "No write permission for: $RESOLVED_TARGET" >&2
  echo "If Cursor.app is owned by root, grant ownership to your user or pass a writable --target:" >&2
  echo "  sudo chown -R \"\$(id -un)\" /Applications/Cursor.app" >&2
  exit 1
fi

PATCH_ARGS=("install" "--target" "$RESOLVED_TARGET" "--source-root" "$ROOT_DIR")
if [[ -n "$MAIN_BUNDLE" ]]; then
  PATCH_ARGS+=("--main-bundle" "$MAIN_BUNDLE")
fi
"$NODE_EXE" "$ROOT_DIR/patch-workbench.js" "${PATCH_ARGS[@]}"

HELPER_CONFIG="$ROOT_DIR/helper-config.json"
MAINTENANCE_CONFIG="$ROOT_DIR/.cursor-question-minimap-maintenance.json"
LAUNCH_AGENTS_DIR="$HOME/Library/LaunchAgents"
HELPER_LABEL="com.cursor-question-minimap.helper"
MAINTENANCE_LABEL="com.cursor-question-minimap.maintenance"
HELPER_PLIST="$LAUNCH_AGENTS_DIR/${HELPER_LABEL}.plist"
MAINTENANCE_PLIST="$LAUNCH_AGENTS_DIR/${MAINTENANCE_LABEL}.plist"

write_launch_agent_plist() {
  local plist_path="$1"
  local label="$2"
  local stdout_log="$3"
  local stderr_log="$4"
  shift 4
  mkdir -p "$(dirname "$plist_path")"
  {
    echo '<?xml version="1.0" encoding="UTF-8"?>'
    echo '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">'
    echo '<plist version="1.0">'
    echo '<dict>'
    echo "  <key>Label</key><string>$(xml_escape "$label")</string>"
    echo '  <key>ProgramArguments</key>'
    echo '  <array>'
    local arg
    for arg in "$@"; do
      echo "    <string>$(xml_escape "$arg")</string>"
    done
    echo '  </array>'
    echo '  <key>EnvironmentVariables</key>'
    echo '  <dict>'
    echo '    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>'
    echo '  </dict>'
    echo '  <key>RunAtLoad</key><true/>'
    echo '  <key>KeepAlive</key><true/>'
    echo "  <key>StandardOutPath</key><string>$(xml_escape "$stdout_log")</string>"
    echo "  <key>StandardErrorPath</key><string>$(xml_escape "$stderr_log")</string>"
    echo '</dict>'
    echo '</plist>'
  } > "$plist_path"
}

register_launch_agents() {
  local helper_cmd=()
  if node_supports_builtin_sqlite "$NODE_EXE"; then
    helper_cmd=("$NODE_EXE" "--disable-warning=ExperimentalWarning" "$ROOT_DIR/cursor-question-minimap-helper.js" "--config" "$HELPER_CONFIG")
  elif PYTHON_EXE="$(resolve_python_bin)"; then
    helper_cmd=("$PYTHON_EXE" "-u" "$ROOT_DIR/cursor_question_minimap_helper.py" "--config" "$HELPER_CONFIG")
  else
    echo "Warning: neither Node >= 22.5 (node:sqlite) nor Python 3 found; skipping helper LaunchAgent." >&2
    return 1
  fi

  write_launch_agent_plist "$HELPER_PLIST" "$HELPER_LABEL" \
    "$ROOT_DIR/cursor-question-minimap-helper.out.log" \
    "$ROOT_DIR/cursor-question-minimap-helper.err.log" \
    "${helper_cmd[@]}"

  write_launch_agent_plist "$MAINTENANCE_PLIST" "$MAINTENANCE_LABEL" \
    "$ROOT_DIR/cursor-question-minimap-maintenance.out.log" \
    "$ROOT_DIR/cursor-question-minimap-maintenance.err.log" \
    "$NODE_EXE" "$ROOT_DIR/cursor-question-minimap-maintenance.js" "--config" "$MAINTENANCE_CONFIG"

  echo "Registered macOS LaunchAgents in $LAUNCH_AGENTS_DIR (RunAtLoad + KeepAlive)"
}

if [[ "$SKIP_AUTOSTART" -eq 0 ]]; then
  "$NODE_EXE" "$ROOT_DIR/patch-workbench.js" set-maintenance --config "$MAINTENANCE_CONFIG" --enabled true --target "$RESOLVED_TARGET"
  if [[ "$(uname -s)" == "Darwin" ]]; then
    register_launch_agents || true
  fi
fi

if [[ "$SKIP_START" -eq 0 ]]; then
  started_via_launchd=0
  if [[ "$SKIP_AUTOSTART" -eq 0 && "$(uname -s)" == "Darwin" && -f "$HELPER_PLIST" && -f "$MAINTENANCE_PLIST" ]]; then
    "$ROOT_DIR/stop-helper.sh" >/dev/null 2>&1 || true
    "$ROOT_DIR/stop-maintenance.sh" >/dev/null 2>&1 || true
    if bootstrap_launch_agent "$MAINTENANCE_LABEL" "$MAINTENANCE_PLIST" && bootstrap_launch_agent "$HELPER_LABEL" "$HELPER_PLIST"; then
      for _ in $(seq 1 50); do
        sleep 0.1
        if test_helper_health "$HELPER_CONFIG"; then
          started_via_launchd=1
          echo "Started helper and update guardian via launchd"
          break
        fi
      done
    fi
  fi
  if [[ "$started_via_launchd" -eq 0 ]]; then
    "$ROOT_DIR/start-services.sh" --config "$HELPER_CONFIG"
  fi
fi

echo "Restart Cursor to load Cursor Question Minimap."
