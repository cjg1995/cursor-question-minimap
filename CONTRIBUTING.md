# Contributing to Cursor Question Minimap

Contributions are welcome — especially native bridge adapters for new Cursor versions, macOS/Linux port improvements, and UI polish!

## Local Verification Suite

This repository has zero third-party `npm` or `pip` dependencies. Run the full verification suite on Windows or macOS (Node.js >= 22.5 + Python 3.10+):

```bash
# Shared (Windows & macOS)
python -m unittest tests.test_helper_sqlite -v
node --disable-warning=ExperimentalWarning ./tests/helper-sqlite.js
node ./tests/patch-workbench.js
node ./tests/maintenance.js
node ./backtest-coordinate.js
node ./backtest-storage-source.js
node ./tests/conversation-switch.js
node ./tests/run-browser.cjs

# Windows install smoke test
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\install-smoke.ps1

# macOS install smoke test
bash ./tests/install-smoke.sh
```

## Architectural Invariants

Please keep these core safety invariants intact in any PR:

1. **Zero binary/DLL coupling to Cursor's install directory**: External daemons (`cursor-question-minimap-helper.js` / `cursor_question_minimap_helper.py`) must never `require()` or `dlopen` native binaries inside Cursor's installation tree (otherwise Windows Inno Setup updates fail with `ERROR_ACCESS_DENIED` code 5, and macOS Squirrel.Mac updates risk open handles inside `Cursor.app`).
2. **Read-only SQLite access**: The helper must never write to Cursor's `state.vscdb`.
3. **Update quiescence**: `cursor-question-minimap-maintenance.js` must pause without probing or patching whenever a Cursor updater (`CodeSetup-*`, `CursorSetup-*`, `inno_updater`, or macOS `ShipIt`) or staging temp artifact (`is-*.tmp`, `Cursor.app.tmp`) is active.
4. **Exact-string bridge patching**: Never patch `workbench.desktop.main.js` with fuzzy regexes. If an exact anchor does not match a new Cursor build, leave the bundle untouched and fall back cleanly to renderer + SQLite seek (`renderer-only`).

## Adding a Native Bridge Adapter for a New Cursor Version

1. Add the new exact original needle and upgraded bridge needle in both `bridge-cursor-3.22.ps1` (Windows) and `patch-workbench.js` (macOS / cross-platform).
2. Add a round-trip install -> idempotency -> upgrade -> uninstall syntax & contract check to `tests/install-smoke.ps1`, `tests/patch-workbench.js`, and `tests/bridge-react-contract.js`.
3. Run the full test suite above and open a Pull Request.
