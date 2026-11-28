<div align="center">

# Cursor Question Minimap

**A ChatGPT-style floating question minimap, instant searchable outline, and virtualized-history jumper built natively inside Cursor IDE's Agent / Composer panel.**

[![CI](https://github.com/cjg1995/cursor-question-minimap/actions/workflows/ci.yml/badge.svg)](https://github.com/cjg1995/cursor-question-minimap/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-v0.6.0-blue.svg)](https://github.com/cjg1995/cursor-question-minimap/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS-0078D6.svg)](#requirements)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-brightgreen.svg)](#how-it-works)

**English** · [简体中文](./README.zh-CN.md)

<br />

![Cursor Question Minimap Demo](./docs/assets/demo.gif)

</div>

---

## Why Cursor Question Minimap?

Long multi-turn Agent / Composer sessions in Cursor quickly become painful to navigate:

- **Endless scrolling** to find a prompt you asked 15 turns ago.
- **Virtualized transcript**: Cursor unmounts off-screen messages from the DOM, so simple DOM scanners or `Ctrl+F` miss older questions entirely.
- **Frequent Cursor updates**: Manual workbench tweaks get wiped out every week when Cursor auto-updates.

**Cursor Question Minimap** solves all three cleanly inside the Agent panel itself:

| Capability | Browser AI Extensions | External Cursor Chat Viewers | Generic Workbench Injectors | **Cursor Question Minimap** |
| :--- | :---: | :---: | :---: | :---: |
| Floating right-edge question rail inside Cursor Agent | No (web only) | No (external UI) | DIY | **Built-in** |
| Hover card + real-time search & match highlighting | Web only | External only | No | **Built-in** |
| Full history for **unmounted virtualized** messages (SQLite) | N/A | Read-only export | No | **Live jump-to-turn** |
| Auto-recovers after Cursor updates without breaking updates | N/A | N/A | Manual re-apply | **Autonomous & lock-free** |

---

## Visual Preview

### Minimal Right-Edge Rail → Hover to Expand Full History
Stays completely out of your way as a compact stack of subtle horizontal bars on the right edge of the Agent pane. Only the active question is highlighted. Hovering smoothly springs open a floating card with every question in the conversation — including virtualized off-screen history loaded passively from SQLite.

![Collapsed Rail vs Expanded Popover](./docs/assets/preview-rail-vs-popover.png)

### Instant Case-Insensitive Search & Native Dark / Light Theme Adaptation
Type in the popover header to filter long conversations immediately with highlighted matches. Colors inherit Cursor / VS Code CSS theme variables (`--vscode-menu-background`, `--vscode-editor-foreground`) automatically.

![Search Highlighting and Theme Adaptation](./docs/assets/preview-search-and-themes.png)

---

## Key Features

- **Minimalist Marker Rail**: Compact fixed-spacing bars (`8px` wide, `14px` pitch) aligned cleanly to the Agent pane with smooth edge fades for long sessions.
- **Instant Searchable Outline**: Hover or focus to open a `322px` floating card with real-time case-insensitive filtering and match highlights.
- **Full Virtualized History via Read-Only SQLite**: Reads Cursor's local `state.vscdb` (`cursorDiskKV`) in read-only batches of 32, merging unmounted historical prompts without ever scrolling on startup.
- **Exact Jump + Bounded Seek Fallback**: Uses Cursor's native `revealBubble` / virtual-row navigation when a bridge adapter matches, and gracefully falls back to a calibrated bounded binary-search seek on newer Cursor builds.
- **Multi-Tab & Keep-Alive Aware**: Honors `[data-keep-alive-hidden]` so inactive retained Agent tabs never hijack the active minimap or scroller.
- **Zero-Lock Updates (Windows & macOS)**: Uses Node.js built-in **`node:sqlite`** (or Python stdlib `sqlite3` fallback) — **never loads native binaries from Cursor's install directory**, so Windows Inno Setup updates never fail with `DeleteFile Error 5` on `vscode-sqlite3.node` and macOS `Cursor.app` updates never hit open handles.
- **Update-Safe Auto-Repair Guardian**: Automatically detects active Cursor updaters (`CodeSetup-*`, `CursorSetup-*`, `inno_updater`, `is-*.tmp` on Windows; Squirrel.Mac `ShipIt` / `Cursor.app.tmp` on macOS), pauses completely until the update settles, and restores the minimap without killing or restarting Cursor.
- **Zero External Dependencies**: Pure JavaScript, Node built-in `node:sqlite`, native shell/PowerShell scripts, and optional Python stdlib `sqlite3`. No `npm install` required.

---

## Requirements

- **OS**:
  - **macOS** (Apple Silicon & Intel — auto-discovers `/Applications/Cursor.app`, `~/Applications/Cursor.app`, or running `Cursor.app`; registers user `launchd` LaunchAgents with `RunAtLoad` + `KeepAlive`)
  - **Windows 10 / 11** (User or System install — auto-discovered via running process, Windows Uninstall registry, or standard paths; registers sign-in auto-start + 5-minute watchdog)
- **Runtime**:
  - **Node.js >= 22.5** (recommended — uses statically built-in `node:sqlite` for both helper and update guardian; on macOS: `brew install node`)
  - Or **Node.js** + **Python 3.10+** (automatically falls back to Python's stdlib `sqlite3` when Node lacks `node:sqlite`)

---

## Quick Start

### macOS

```bash
git clone https://github.com/cjg1995/cursor-question-minimap.git
cd cursor-question-minimap
./install.sh
```

Restart Cursor once.

- **Manual repair (optional)**: `./repair.sh`
- **Clean uninstall**: `./uninstall.sh` (stops & removes `~/Library/LaunchAgents/com.cursor-question-minimap.*.plist`, stops the helper, and restores `Cursor.app`)

### Windows

```powershell
git clone https://github.com/cjg1995/cursor-question-minimap.git
cd cursor-question-minimap
.\install.ps1
```

Restart Cursor once.

- **One-click manual repair (optional)**: Double-click **`repair-minimap.cmd`** (or `修复 Cursor 横杆.cmd`), or run `.\repair.ps1`.
- **Clean uninstall**: `.\uninstall.ps1` (disables & stops guardian and helper, removes auto-start + watchdog task, and restores `workbench.html` and `workbench.desktop.main.js`).

> Keep the cloned folder in place on both platforms — the background helper and update guardian run directly from this directory.

---

## How It Works

```mermaid
flowchart LR
    subgraph Cursor["Cursor IDE (Electron Renderer)"]
        DOM["Agent Transcript DOM\n(Mounted Turns)"]
        Bridge["Narrow Native Bridge\n(revealBubble / scrollBubbleToStart)"]
        UI["cursor-question-minimap.js\n(Rail + Searchable Popover)"]
        DOM --> UI
        Bridge <--> UI
    end

    subgraph Helper["Local SQLite Helper (127.0.0.1:38457)"]
        API["Token-Authenticated HTTP API\n(Node built-in node:sqlite / Python sqlite3)"]
    end

    subgraph Storage["Cursor User Data (%APPDATA% / ~/Library/Application Support)"]
        DB[("state.vscdb\n(Read-Only)")]
    end

    subgraph Guardian["Autonomous Update Guardian"]
        Watch["cursor-question-minimap-maintenance.js\nPauses during CodeSetup / ShipIt\nAuto-restores after update settles"]
    end

    UI <-->|"GET /questions\nPOST /questions-for-visible-bubbles"| API
    API -->|"OPEN_READONLY\nZero locks on Cursor install dir"| DB
    Watch -.->|"Restores workbench.html\n+ renderer after updates"| Cursor
```

### Architecture & Safety Highlights

1. **Zero Binary Coupling to Cursor's Install Tree**
   - The helper daemon uses Node's built-in `node:sqlite` (statically compiled inside `node.exe`) or Python's stdlib `sqlite3`. It **never** loads `@vscode/sqlite3` (`vscode-sqlite3.node`) from Cursor's directory, preventing Windows PE DLL image locks during in-app updates.
2. **Update Quiescence**
   - Before reading or patching any workbench file, `cursor-question-minimap-maintenance.js` checks for running Cursor installer processes (`CodeSetup-*`, `CursorSetup-*`, `inno_updater`) and Inno Setup temporary files (`is-*.tmp`). While an update is in flight, the guardian enters `waiting-for-updater` and waits for `settleMs` (2 seconds) after the updater exits before restoring files.
3. **Exact-String Bridge Patching + Safe Fallback**
   - `workbench.desktop.main.js` is backed up as a SHA-256-deduplicated `.bak.gz` archive in `backups/` before any edit.
   - If a newer Cursor build changes minified identifiers, the installer leaves `workbench.desktop.main.js` untouched (`renderer-only` mode) while keeping the minimap rail, full SQLite history, search, and bounded seek working.

---

## Privacy & Security

- **100% Local**: The helper binds strictly to `127.0.0.1` (default port `38457`) — no outbound network requests, no telemetry, no analytics.
- **Per-Install Random Token**: `install.ps1` generates a 64-character random hex token stored locally in `helper-config.json` (gitignored); every helper API request requires `X-Cursor-Question-Minimap-Token`.
- **Strictly Read-Only Database Access**: Opens Cursor's `state.vscdb` in read-only mode (`{ readOnly: true }`), never writes to it, and never reads large `composer.content.*` code blobs — only human question previews and scroll weight metadata.

---

## Custom Install Paths & Advanced Options

Cursor is discovered automatically from:
- **macOS**: Running `Cursor.app` process → `/Applications/Cursor.app` → `~/Applications/Cursor.app`
- **Windows**: Running `Cursor.exe` process → Windows Uninstall Registry (`HKCU` / `HKLM`) → `%LOCALAPPDATA%\Programs\Cursor` / `%ProgramFiles%\Cursor`

You can also target an explicit directory or skip persistent background services:

```bash
# macOS: custom Cursor.app path or skip LaunchAgents
./install.sh --target "/Applications/Cursor.app"
./install.sh --skip-autostart
./stop-maintenance.sh --disable
```

```powershell
# Windows: custom Cursor workbench directory or skip auto-start / watchdog
.\install.ps1 -TargetDir "D:\Tools\Cursor\resources\app\out\vs\code\electron-sandbox\workbench"
.\install.ps1 -SkipAutoStart
.\stop-maintenance.ps1 -Disable
```

### Layout Diagnostics (Opt-In)

Layout diagnostics are **off by default**. To investigate layout/positioning edge cases:
- Current window only: run `window.__cursorQuestionMinimapDebug.setDiagnosticsEnabled(true)` in DevTools Console.
- Persist across reloads: set `"layoutDiagnostics": true` in `helper-config.json` and reload. Logs rotate at `2 MiB` (`cursor-question-minimap-diagnostics.jsonl`).

---

## Testing

Verified continuously in GitHub Actions on both **`windows-latest`** and **`macos-latest`**:

```bash
python -m unittest tests.test_helper_sqlite -v
node --disable-warning=ExperimentalWarning ./tests/helper-sqlite.js
node ./tests/patch-workbench.js
node ./tests/maintenance.js
node ./backtest-coordinate.js
node ./backtest-storage-source.js
node ./tests/conversation-switch.js
node ./tests/run-browser.cjs

# Platform install smoke tests
bash ./tests/install-smoke.sh                                              # macOS
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\install-smoke.ps1  # Windows
```

---

## FAQ

<details>
<summary><strong>Will Cursor show a "Your Cursor installation appears to be corrupt" banner?</strong></summary>

Modifying `workbench.html` is an unsupported local customization (just like VS Code's *Custom CSS and JS Loader*). If Cursor displays a checksum notice, you can dismiss it with the gear icon → *Don't Show Again*, or revert cleanly anytime with `./uninstall.sh` (macOS) / `.\uninstall.ps1` (Windows). On macOS, the installer intentionally does **not** ad-hoc re-sign `Cursor.app` so your macOS Keychain credentials and Squirrel.Mac updates keep working intact.
</details>

<details>
<summary><strong>Will this break Cursor's in-app updates?</strong></summary>

No. The SQLite helper uses Node's built-in `node:sqlite` (zero native modules loaded from Cursor's install directory), and the update guardian automatically pauses whenever `CodeSetup-*` / `inno_updater` / `is-*.tmp` (Windows) or `ShipIt` / `Cursor.app.tmp` (macOS) are active, resuming only after the updater exits.
</details>

<details>
<summary><strong>What happens when Cursor releases a brand-new version?</strong></summary>

After the update completes, the guardian automatically restores the minimap rail, searchable popover, and SQLite full history within ~2 seconds. If Cursor renamed minified variables in `workbench.desktop.main.js`, the bundle is left untouched (`renderer-only`) and unmounted jumps fall back to bounded seek. You can open a [New Cursor Version Bridge Support](https://github.com/cjg1995/cursor-question-minimap/issues/new?template=cursor_version_bridge.yml) issue to add exact native bridge support.
</details>

---

## Disclaimer & License

This is an unofficial community workbench enhancement and is not affiliated with or endorsed by Anysphere / Cursor.

Released under the [MIT License](./LICENSE).
