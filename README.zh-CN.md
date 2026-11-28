<div align="center">

# Cursor Question Minimap

**专为 Cursor IDE Agent / Composer 对话面板打造的 ChatGPT 风格悬浮提问横杆（Minimap）、实时搜索大纲与虚拟滚动全历史跳转插件。**

[![CI](https://github.com/cjg1995/cursor-question-minimap/actions/workflows/ci.yml/badge.svg)](https://github.com/cjg1995/cursor-question-minimap/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-v0.6.0-blue.svg)](https://github.com/cjg1995/cursor-question-minimap/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS-0078D6.svg)](#环境要求)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-零第三方依赖-brightgreen.svg)](#工作原理)

[English](./README.md) · **简体中文**

<br />

![Cursor Question Minimap 演示](./docs/assets/demo.gif)

</div>

---

## 为什么做这个插件？

在 Cursor 里进行几十轮长对话排错或开发时，原生体验有三个明显痛点：

- **上下翻找极慢**：想回看 15 轮前自己提过的一个问题，只能不停狂滚鼠标。
- **虚拟列表导致历史搜不到**：Cursor 会把滚出视口的历史消息从 DOM 卸载，单纯扫 DOM 或按 `Ctrl+F` 根本找不到早期提问。
- **Cursor 更新频繁**：手工改过 `workbench.html` 后，几乎每周一更新就会被覆盖还原。

**Cursor Question Minimap** 在 Cursor 对话框内部一次性把这三个问题闭环解决：

| 能力对比 | 网页端 AI 导航插件 | 外部 Cursor 历史查看器 | 通用 Workbench 注入器 | **Cursor Question Minimap** |
| :--- | :---: | :---: | :---: | :---: |
| 在 Cursor Agent 面板内嵌右侧提问横杆 | 仅网页端 | 仅外部窗口 | 需自行开发 | **开箱即用** |
| 悬浮展开提问列表 + 实时搜索高亮 | 仅网页端 | 仅外部窗口 | 不支持 | **开箱即用** |
| 突破虚拟列表限制，加载**未挂载历史提问**（SQLite） | 不涉及 | 仅离线导出 | 不支持 | **全量加载 + 点击跳转** |
| Cursor 更新后自动无感恢复，且绝不卡死应用内更新 | 不涉及 | 不涉及 | 需每次手动重跑 | **全自动且零文件锁** |

---

## 效果预览

### 极简右侧横杆 → 悬浮展开全量历史提问
平时静默收起在 Agent 面板右侧，呈现为一组细腻的短横条，仅当前阅读位置的提问高亮。鼠标移上去后丝滑展开为圆角卡片，完整列出当前会话的所有历史提问（包含尚未挂载到 DOM 的虚拟滚动历史）。

![收起横杆与悬浮展开卡片对比](./docs/assets/preview-rail-vs-popover.png)

### 实时关键词检索高亮 + 原生深色 / 浅色主题自适应
在卡片顶部输入框键入关键词即可即时筛选并高亮匹配片段；所有配色均自动继承 Cursor / VS Code 主题变量（`--vscode-menu-background`、`--vscode-editor-foreground`），深浅主题无缝融合。

![实时搜索高亮与深浅主题适配](./docs/assets/preview-search-and-themes.png)

---

## 核心特性

- **极简短横杆导航**：固定间距（`14px`）、细腻短条（`8px`），长对话自动支持轨道滚动与边缘渐隐，不遮挡对话正文。
- **悬浮卡片 + 实时搜索高亮**：悬停或键盘聚焦平滑展开 `322px` 搜索列表，不区分大小写过滤并保留原文大小写高亮匹配词。
- **只读 SQLite 全量历史补全**：以只读模式分批（每批 32 条）读取 Cursor 本地 `state.vscdb`（`cursorDiskKV`），启动不自动滚动，历史提问立即可见。
- **原生精准定位 + 有界二分回退**：匹配已知版本时直接调用 Cursor 原生 `revealBubble` / 虚拟行定位；遇到全新版本时自动安全降级为有界二分滚动定位，不强改未知源码。
- **多标签 Keep-Alive 隔离**：严格识别 `[data-keep-alive-hidden]`，后台缓存的旧对话标签绝不干扰当前窗口的横杆与高亮。
- **零锁死设计（Windows & macOS 均不卡更新）**：后端 Helper 使用 Node.js 原生内置 **`node:sqlite`**（旧版 Node 自动回退 Python 标准库 `sqlite3`），**绝不加载 Cursor 安装目录内的任何原生二进制**，Windows 告别更新替换 `vscode-sqlite3.node` 报 Error 5，macOS 也不占用 `Cursor.app` 句柄。
- **更新自动静默让路 & 事后无感修复**：独立守护进程检测到 Windows `CodeSetup-*` / `inno_updater` / `is-*.tmp` 或 macOS Squirrel.Mac `ShipIt` / `Cursor.app.tmp` 时自动暂停（`waiting-for-updater`），待更新器完全退出并静默 2 秒后再自动恢复横杆，全程不重启、不强杀 Cursor。
- **零第三方依赖**：纯原生 JS + Shell / PowerShell + Node 内置 `node:sqlite`（可选 Python 标准库 `sqlite3`），无需 `npm install` 或 `pip install`。

---

## 环境要求

- **操作系统**：
  - **macOS**（Apple Silicon 与 Intel 均支持，自动探测 `/Applications/Cursor.app`、`~/Applications/Cursor.app` 及运行中进程；通过原生 `launchd` LaunchAgents 实现开机自启与崩溃自动拉起）
  - **Windows 10 / 11**（自动通过运行中进程、Windows 卸载注册表及默认目录发现 Cursor，支持自定义盘符安装）
- **运行环境**：
  - **Node.js >= 22.5**（推荐，直接使用静态内嵌的 `node:sqlite`，同时驱动 Helper 与更新守护进程；macOS 可用 `brew install node`）
  - 或 **Node.js** + **Python 3.10+**（当 Node 版本低于 22.5 时自动回退到 Python 标准库 `sqlite3`）

---

## 快速开始

### macOS

```bash
git clone https://github.com/cjg1995/cursor-question-minimap.git
cd cursor-question-minimap
./install.sh
```

重启 Cursor 一次即可生效。

- **手动修复（备用）**：`./repair.sh`
- **一键干净卸载**：`./uninstall.sh`（自动卸载 `~/Library/LaunchAgents/com.cursor-question-minimap.*.plist`、停止后台服务并完整还原 `Cursor.app`）

### Windows

```powershell
git clone https://github.com/cjg1995/cursor-question-minimap.git
cd cursor-question-minimap
.\install.ps1
```

重启 Cursor 一次即可生效。

- **一键手动修复（备用）**：双击 **`修复 Cursor 横杆.cmd`**（或 **`repair-minimap.cmd`**），或运行 `.\repair.ps1`。
- **一键干净卸载**：`.\uninstall.ps1`（禁用并停止守护进程与 Helper、清理开机自启与 5 分钟看门狗计划任务，完整还原 `workbench.html` 与 `workbench.desktop.main.js`）。

> 两个系统都请保持克隆目录位置不变：后台 SQLite Helper 与更新守护进程会直接从该目录运行并引用源文件。

---

## 工作原理

```mermaid
flowchart LR
    subgraph Cursor["Cursor IDE（Electron 渲染进程）"]
        DOM["Agent 对话 DOM\n（当前挂载消息）"]
        Bridge["极窄原生桥接\n（revealBubble / scrollBubbleToStart）"]
        UI["cursor-question-minimap.js\n（右侧横杆 + 搜索悬浮卡片）"]
        DOM --> UI
        Bridge <--> UI
    end

    subgraph Helper["本地 SQLite Helper（127.0.0.1:38457）"]
        API["Token 鉴权本地 HTTP API\n（Node 内置 node:sqlite / Python sqlite3）"]
    end

    subgraph Storage["Cursor 用户数据目录（%APPDATA%）"]
        DB[("state.vscdb\n只读访问")]
    end

    subgraph Guardian["独立更新守护进程"]
        Watch["cursor-question-minimap-maintenance.js\n检测到更新器时静默暂停\n更新结束后 2 秒自动恢复"]
    end

    UI <-->|"GET /questions\nPOST /questions-for-visible-bubbles"| API
    API -->|"OPEN_READONLY\n绝不占用 Cursor 安装目录 DLL"| DB
    Watch -.->|"更新后自动恢复注入"| Cursor
```

---

## 隐私与安全说明

- **100% 本地运行**：Helper 仅监听 `127.0.0.1`（默认端口 `38457`），无任何外部网络请求、无统计上报、无遥测。
- **独立随机 Token 鉴权**：安装时自动生成 64 位随机十六进制密钥保存在本地 `helper-config.json`（已被 `.gitignore` 忽略），所有请求均校验 `X-Cursor-Question-Minimap-Token`。
- **数据库严格只读**：以 `{ readOnly: true }` 打开 `state.vscdb`，绝不写入任何数据，也不读取体积庞大的 `composer.content.*` 代码块，仅提取用户提问预览与滚动权重。
- **自动压缩备份**：每次修补 `workbench.html` 或 `workbench.desktop.main.js` 前，都会按原文件 SHA-256 去重生成 `.bak.gz` 备份存入 `backups/`。

---

## 常用参数与进阶用法

```bash
# macOS 自定义 Cursor.app 路径 / 跳过 LaunchAgents / 临时停用守护进程
./install.sh --target "/Applications/Cursor.app"
./install.sh --skip-autostart
./stop-maintenance.sh --disable
```

```powershell
# Windows 手动指定自定义 Cursor workbench 路径 / 跳过自启 / 临时停用守护进程
.\install.ps1 -TargetDir "D:\Tools\Cursor\resources\app\out\vs\code\electron-sandbox\workbench"
.\install.ps1 -SkipAutoStart
.\stop-maintenance.ps1 -Disable
```

---

## 自动化测试

GitHub Actions 在 **`windows-latest`** 与 **`macos-latest`** 双平台持续验证全套测试：

```bash
python -m unittest tests.test_helper_sqlite -v
node --disable-warning=ExperimentalWarning ./tests/helper-sqlite.js
node ./tests/patch-workbench.js
node ./tests/maintenance.js
node ./backtest-coordinate.js
node ./backtest-storage-source.js
node ./tests/conversation-switch.js
node ./tests/run-browser.cjs

# 各平台安装回归测试
bash ./tests/install-smoke.sh                                                  # macOS
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\install-smoke.ps1  # Windows
```

---

## 常见问题

<details>
<summary><strong>为什么 Cursor 应用内更新不会再报 Error 5 拒绝访问？</strong></summary>

本插件的 SQLite Helper 使用 Node.js 静态内嵌的 `node:sqlite`（或 Python 标准库 `sqlite3`），绝不加载 Cursor 安装目录内的 `vscode-sqlite3.node`；同时更新守护进程会检测 `CodeSetup-*` / `inno_updater` 与 `is-*.tmp`，在安装全过程保持静默让路。
</details>

<details>
<summary><strong>Cursor 升级到全新版本后还能用吗？</strong></summary>

可以。更新完成后守护进程会在约 2 秒内自动恢复横杆、悬浮搜索和 SQLite 全量历史。如果新版本变更了 `workbench.desktop.main.js` 的混淆变量名，脚本会自动跳过原生桥接修改（进入 `renderer-only` 模式）并启用有界二分跳转回退，绝不破坏新版本主包。也欢迎提交 [新版本桥接适配 Issue](https://github.com/cjg1995/cursor-question-minimap/issues/new?template=cursor_version_bridge.yml)。
</details>

<details>
<summary><strong>出现“Cursor 安装似乎已损坏”提示怎么办？macOS 需要重新签名吗？</strong></summary>

这与 VS Code 的 *Custom CSS and JS Loader* 同理，属于修改 `workbench.html` 后的内置校验提示。点击提示右上角齿轮选择不再提示即可，随时可通过 `./uninstall.sh`（macOS）或 `.\uninstall.ps1`（Windows）一键还原。macOS 安装脚本刻意**不会**对 `Cursor.app` 做 ad-hoc 重签名，以保留原生 Keychain 登录凭据和 Squirrel.Mac 自动更新能力。
</details>

---

## 免责声明与开源协议

本项目为社区非官方增强工具，与 Anysphere / Cursor 官方无关联。

基于 [MIT License](./LICENSE) 开源。
