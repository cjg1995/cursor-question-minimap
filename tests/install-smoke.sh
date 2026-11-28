#!/usr/bin/env bash
set -euo pipefail

SOURCE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/cqmn-macos-smoke.XXXXXX")"
REPO_COPY="$TMP_ROOT/repo"
APP_BUNDLE="$TMP_ROOT/Cursor.app"
TARGET_DIR="$APP_BUNDLE/Contents/Resources/app/out/vs/code/electron-sandbox/workbench"
MAIN_DIR="$APP_BUNDLE/Contents/Resources/app/out/vs/workbench"

cleanup() {
  if [[ -x "$REPO_COPY/stop-helper.sh" ]]; then
    "$REPO_COPY/stop-helper.sh" >/dev/null 2>&1 || true
  fi
  if [[ -x "$REPO_COPY/stop-maintenance.sh" ]]; then
    "$REPO_COPY/stop-maintenance.sh" --disable >/dev/null 2>&1 || true
  fi
  rm -rf "$TMP_ROOT"
}
trap cleanup EXIT

mkdir -p "$REPO_COPY/scripts" "$TARGET_DIR" "$MAIN_DIR"

for f in \
  cursor-question-minimap.js \
  cursor-question-minimap-helper.js \
  cursor_question_minimap_helper.py \
  cursor-question-minimap-maintenance.js \
  patch-workbench.js \
  install.sh \
  uninstall.sh \
  repair.sh \
  start-services.sh \
  start-helper.sh \
  stop-helper.sh \
  start-maintenance.sh \
  stop-maintenance.sh
do
  cp "$SOURCE_ROOT/$f" "$REPO_COPY/$f"
done
cp "$SOURCE_ROOT/scripts/common.sh" "$REPO_COPY/scripts/common.sh"
chmod +x "$REPO_COPY"/*.sh "$REPO_COPY/scripts/common.sh"

# Create fixture SQLite state.vscdb
DB_PATH="$TMP_ROOT/state.vscdb"
python3 - "$DB_PATH" <<'PY'
import json, sqlite3, sys
conn = sqlite3.connect(sys.argv[1])
cur = conn.cursor()
cur.execute("CREATE TABLE ItemTable(key TEXT PRIMARY KEY, value BLOB)")
cur.execute("CREATE TABLE cursorDiskKV(key TEXT PRIMARY KEY, value BLOB)")
cur.execute("INSERT INTO cursorDiskKV VALUES (?, ?)", ("composerData:c-mac", json.dumps({
    "fullConversationHeadersOnly": [{"bubbleId": "q-1", "type": 1, "text": "mac question"}]
})))
cur.execute("INSERT INTO cursorDiskKV VALUES (?, ?)", ("bubbleId:c-mac:q-1", json.dumps({
    "bubbleId": "q-1", "type": 1, "text": "Hello from macOS smoke test"
})))
conn.commit()
conn.close()
PY

# Pick an ephemeral free localhost port so tests never collide with running helpers.
FREE_PORT="$(node -e 'const s=require("node:http").createServer(); s.listen(0,"127.0.0.1",()=>{console.log(s.address().port); s.close();});')"
cat > "$REPO_COPY/helper-config.json" <<EOF
{
  "host": "127.0.0.1",
  "port": ${FREE_PORT},
  "token": "macos-smoke-token",
  "cursorGlobalStorageDb": "${DB_PATH}"
}
EOF

printf '<html><body>macOS Workbench</body></html>\n' > "$TARGET_DIR/workbench.html"
MAIN_JS="$MAIN_DIR/workbench.desktop.main.js"
printf 'const fixture={revealBubble:Gn=>{y({selectedBubbleId:Gn}),et(Gn)},onFirstMessageRendered:()=>{}};\n' > "$MAIN_JS"

# 1. Install via install.sh (passing Cursor.app directly, skipping host LaunchAgents)
"$REPO_COPY/install.sh" --target "$APP_BUNDLE" --skip-autostart

grep -q 'cursor-question-minimap.config.js' "$TARGET_DIR/workbench.html"
grep -q 'cursor-question-minimap.js' "$TARGET_DIR/workbench.html"
[[ -f "$TARGET_DIR/cursor-question-minimap.js" ]]
[[ -f "$TARGET_DIR/cursor-question-minimap.config.js" ]]
node --check "$MAIN_JS"
node "$SOURCE_ROOT/tests/bridge-react-contract.js" "$MAIN_JS" 3.24

# 2. Verify live SQLite helper started by install.sh responds with node:sqlite + real question
HEALTH="$(curl -fsS -H "X-Cursor-Question-Minimap-Token: macos-smoke-token" "http://127.0.0.1:${FREE_PORT}/health")"
node -e 'const h=JSON.parse(process.argv[1]); if (h.status!=="ok" || h.driver!=="node:sqlite") throw new Error("Unexpected health: " + process.argv[1]);' "$HEALTH"

QUESTIONS="$(curl -fsS -H "X-Cursor-Question-Minimap-Token: macos-smoke-token" "http://127.0.0.1:${FREE_PORT}/questions?composerId=c-mac")"
node -e 'const q=JSON.parse(process.argv[1]); if (q.questions.length!==1 || q.questions[0].text!=="Hello from macOS smoke test") throw new Error("Unexpected questions: " + process.argv[1]);' "$QUESTIONS"

# 3. Verify repair.sh succeeds cleanly
"$REPO_COPY/repair.sh" --target "$APP_BUNDLE" --skip-autostart

# 4. Verify uninstall.sh stops helper and restores Cursor.app cleanly
"$REPO_COPY/uninstall.sh" --target "$APP_BUNDLE" --skip-autostart

if grep -q 'cursor-question-minimap' "$TARGET_DIR/workbench.html"; then
  echo "uninstall.sh left script references in workbench.html" >&2
  exit 1
fi
[[ ! -f "$TARGET_DIR/cursor-question-minimap.js" ]]
[[ ! -f "$TARGET_DIR/cursor-question-minimap.config.js" ]]
if grep -q '__cursorQuestionMinimapBridge' "$MAIN_JS"; then
  echo "uninstall.sh left bridge in workbench.desktop.main.js" >&2
  exit 1
fi
if curl -fsS --max-time 1 -H "X-Cursor-Question-Minimap-Token: macos-smoke-token" "http://127.0.0.1:${FREE_PORT}/health" >/dev/null 2>&1; then
  echo "uninstall.sh did not stop the helper server" >&2
  exit 1
fi

echo "PASS macOS install.sh / repair.sh / uninstall.sh end-to-end smoke test"
