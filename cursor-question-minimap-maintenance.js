#!/usr/bin/env node
"use strict";

// Independent of the SQLite helper: updates must not disable their own repair.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const WORKBENCH_SUFFIX = path.join("resources", "app", "out", "vs", "code", "electron-sandbox", "workbench");
const WORKBENCH_DEPTH = WORKBENCH_SUFFIX.split(path.sep).length;
const RENDERER = "cursor-question-minimap.js";
const CONFIG_SCRIPT = "cursor-question-minimap.config.js";
const INNO_TEMP_PATTERN = /^is-[a-z0-9]+\.tmp$/i;
const MAC_STAGING_PATTERN = /^Cursor\.app\.(tmp|update|new)$/i;
const UPDATER_PROCESS_PATTERN = /^(CodeSetup|CursorSetup|CursorUserSetup|CursorSystemSetup|inno_updater)[^"]*\.(exe|tmp)$/i;
const UPDATER_CHECK_CACHE_MS = 2000;

function statKey(file) {
  const s = fs.statSync(file, { throwIfNoEntry: false });
  return s ? `${s.size}:${s.mtimeMs}:${s.ctimeMs}:${s.ino}` : "missing";
}

function resolveCanonicalPath(target) {
  const missing = [];
  let current = path.normalize(target);
  for (;;) {
    try {
      const real = fs.realpathSync.native(current);
      return missing.length ? path.join(real, ...missing.reverse()) : real;
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
      const parent = path.dirname(current);
      if (parent === current) return path.normalize(target);
      missing.push(path.basename(current));
      current = parent;
    }
  }
}

function installRootFor(target) {
  let dir = path.normalize(target);
  for (let i = 0; i < WORKBENCH_DEPTH; i += 1) dir = path.dirname(dir);
  // On macOS, /Applications/Cursor.app/Contents/Resources/... resolves to .../Contents;
  // step up one more level to the .app bundle root.
  if (path.basename(dir).toLowerCase() === "contents" && path.basename(path.dirname(dir)).toLowerCase().endsWith(".app")) {
    return path.dirname(dir);
  }
  return dir;
}

function dirHasPattern(dir, pattern) {
  try {
    return fs.readdirSync(dir).some((name) => pattern.test(name));
  } catch {
    return false;
  }
}

function hasUpdaterArtifacts(target) {
  const root = installRootFor(target);
  if (root.toLowerCase().endsWith(".app")) {
    return dirHasPattern(path.dirname(root), MAC_STAGING_PATTERN);
  }
  const dirs = [root, path.join(root, "resources", "app")];
  if (path.basename(root) === "_") dirs.push(path.dirname(root));
  return dirs.some((dir) => dirHasPattern(dir, INNO_TEMP_PATTERN));
}

function detectRunningUpdaterProcess() {
  if (process.platform === "win32") {
    return new Promise((resolve) => {
      execFile("tasklist.exe", ["/FO", "CSV", "/NH"], { windowsHide: true, timeout: 5000, maxBuffer: 2 * 1024 * 1024 }, (error, stdout) => {
        if (error || !stdout) return resolve(false);
        for (const line of String(stdout).split(/\r?\n/)) {
          const match = /^"([^"]+)"/.exec(line.trim());
          if (match && UPDATER_PROCESS_PATTERN.test(match[1])) return resolve(true);
        }
        resolve(false);
      });
    });
  }
  if (process.platform === "darwin") {
    // Electron autoUpdater on macOS uses Squirrel.Mac's ShipIt helper process.
    return new Promise((resolve) => {
      execFile("pgrep", ["-if", "ShipIt"], { timeout: 3000 }, (error) => resolve(!error));
    });
  }
  return Promise.resolve(false);
}
// Carry the last few bytes across blocks so a split marker is found as well.
function containsBridge(file) {
  const marker = Buffer.from("__cursorQuestionMinimapBridge");
  const block = Buffer.allocUnsafe(64 * 1024 + marker.length - 1);
  const fd = fs.openSync(file, "r");
  let carry = 0;
  try {
    for (;;) {
      const read = fs.readSync(fd, block, carry, 64 * 1024);
      if (!read) return false;
      const end = carry + read;
      if (block.subarray(0, end).includes(marker)) return true;
      carry = Math.min(marker.length - 1, end);
      block.copy(block, 0, end - carry, end);
    }
  } finally { fs.closeSync(fd); }
}

function uniqueTargets(directories) {
  const seen = new Set();
  return directories.filter(target => typeof target === "string" && allowedTarget(target)).map(target => path.normalize(target))
    .filter(target => {
      const real = resolveCanonicalPath(target);
      const key = process.platform === "win32" ? real.toLowerCase() : real;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function hash(file) { return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex"); }
function readJson(file) {
  const contents = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  try { return JSON.parse(contents); }
  catch { throw new Error("Invalid JSON configuration: " + file); } // Never log token-bearing JSON excerpts.
}
function allowedTarget(target) {
  return path.isAbsolute(target) && path.normalize(target).toLowerCase().endsWith(path.sep + WORKBENCH_SUFFIX.toLowerCase());
}
function mainPath(target) { return path.resolve(target, "..", "..", "..", "workbench", "workbench.desktop.main.js"); }
function install(target, sourceRoot) {
  if (process.platform === "win32") {
    return new Promise((resolve, reject) => {
      execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass",
        "-File", path.join(sourceRoot, "install.ps1"), "-TargetDir", target, "-SkipStart", "-SkipAutoStart"],
      { windowsHide: true, timeout: 90000, maxBuffer: 1024 * 1024 }, (error) => error ? reject(error) : resolve());
    });
  }
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [path.join(sourceRoot, "patch-workbench.js"), "install", "--target", target, "--source-root", sourceRoot],
      { timeout: 90000, maxBuffer: 1024 * 1024 }, (error) => error ? reject(error) : resolve());
  });
}

class Maintenance {
  constructor(options = {}) {
    this.sourceRoot = options.sourceRoot || __dirname;
    this.configPath = options.configPath || path.join(this.sourceRoot, ".cursor-question-minimap-maintenance.json");
    this.statusPath = options.statusPath || path.join(path.dirname(this.configPath), ".cursor-question-minimap-maintenance-status.json");
    this.logPath = options.logPath || path.join(path.dirname(this.configPath), "cursor-question-minimap-maintenance.log");
    this.runInstaller = options.runInstaller || install;
    this.isUpdaterRunning = options.isUpdaterRunning || detectRunningUpdaterProcess;
    this.detectUpdaterProcessOverride = typeof options.detectUpdaterProcess === "boolean" ? options.detectUpdaterProcess : null;
    this.detectUpdaterProcess = this.detectUpdaterProcessOverride ?? true;
    this.updaterCheckCache = { checkedAt: -Infinity, active: false };
    this.clock = options.clock || Date.now;
    this.sourceFiles = [RENDERER, "install.ps1", "patch-workbench.js", "bridge-cursor-3.22.ps1", "maintenance-common.ps1", "helper-config.json"]
      .map(name => path.join(this.sourceRoot, name));
    this.targets = new Map();
    this.cache = new Map();
    this.lastPublished = "";
    this.lastHeartbeat = 0;
    this.busy = false;
    this.enabled = true;
    this.pollIntervalMs = 1000;
  }

  log(event, target, message = "") {
    const line = JSON.stringify({ at: new Date(this.clock()).toISOString(), event, target, message }) + "\n";
    if (fs.existsSync(this.logPath) && fs.statSync(this.logPath).size > 512 * 1024) {
      fs.rmSync(this.logPath + ".1", { force: true });
      fs.renameSync(this.logPath, this.logPath + ".1");
    }
    fs.appendFileSync(this.logPath, line);
  }

  cached(file, kind, compute) {
    const key = `${kind}:${file}`;
    const stamp = statKey(file);
    const previous = this.cache.get(key);
    if (previous?.stamp === stamp) return previous.value;
    const value = stamp === "missing" ? null : compute(file);
    this.cache.set(key, { stamp, value });
    return value;
  }

  sourceSignature() {
    return this.sourceFiles.map(statKey).join("|");
  }

  signatureFor(target, sourceSignature = this.sourceSignature()) {
    const htmlFile = path.join(target, "workbench.html");
    const bundleFile = mainPath(target);
    return { signature: [htmlFile, bundleFile, path.join(target, RENDERER), path.join(target, CONFIG_SCRIPT)]
      .map(file => statKey(file)).join("|") + "|" + sourceSignature, sourceSignature };
  }

  probe(target, observed = this.signatureFor(target)) {
    const htmlFile = path.join(target, "workbench.html");
    const bundleFile = mainPath(target);
    const { signature, sourceSignature } = observed;
    const html = this.cached(htmlFile, "html", file => fs.readFileSync(file, "utf8"));
    if (!html || !/<\/html\s*>/i.test(html) || statKey(bundleFile) === "missing") {
      return { signature, ready: false };
    }
    const sourceHash = this.cached(path.join(this.sourceRoot, RENDERER), "hash", hash);
    if (!sourceHash || statKey(path.join(this.sourceRoot, "helper-config.json")) === "missing") {
      return { signature, ready: false };
    }
    const configText = this.cached(path.join(target, CONFIG_SCRIPT), "config", file => fs.readFileSync(file, "utf8"));
    const helper = this.cached(path.join(this.sourceRoot, "helper-config.json"), "json", readJson);
    const rendererCurrent = this.cached(path.join(target, RENDERER), "hash", hash) === sourceHash;
    const injectionCurrent = html.includes(`src="./${RENDERER}"`) && html.includes(`src="./${CONFIG_SCRIPT}"`);
    const configCurrent = Boolean(configText && helper?.token && configText.includes(helper.token)
      && configText.includes(`http://${helper.host || "127.0.0.1"}:${helper.port || 38457}`)
      && /\blayoutDiagnostics\s*:\s*true\b/.test(configText) === (helper.layoutDiagnostics === true));
    // Read a large bundle only when its metadata changed, not on every poll.
    const bridgePresent = this.cached(bundleFile, "bridge", containsBridge);
    return { signature, sourceSignature, ready: true, rendererCurrent, injectionCurrent, configCurrent, bridgePresent,
      baseCurrent: rendererCurrent && injectionCurrent && configCurrent };
  }

  publish(force = false) {
    const targets = [...this.targets].map(([target, state]) => ({ target, status: state.status,
      lastRepairAt: state.lastRepairAt || null, nativeBridge: state.nativeBridge ?? null, error: state.error || null }));
    const summary = JSON.stringify({ enabled: this.enabled, targets });
    const now = this.clock();
    if (!force && summary === this.lastPublished && now - this.lastHeartbeat < 30000) return;
    const state = { running: this.enabled, enabled: this.enabled, pid: process.pid,
      checkedAt: new Date(now).toISOString(), pollIntervalMs: this.pollIntervalMs, targets };
    const temp = this.statusPath + ".tmp";
    fs.writeFileSync(temp, JSON.stringify(state, null, 2));
    fs.renameSync(temp, this.statusPath);
    this.lastPublished = summary;
    this.lastHeartbeat = now;
  }

  async isUpdaterActive(target, forceProcessCheck = false) {
    if (hasUpdaterArtifacts(target)) return { active: true, fresh: true };
    if (!this.detectUpdaterProcess) return { active: false, fresh: true };
    const now = this.clock();
    if (!forceProcessCheck && now - this.updaterCheckCache.checkedAt < UPDATER_CHECK_CACHE_MS) {
      return { active: this.updaterCheckCache.active, fresh: false };
    }
    const active = Boolean(await this.isUpdaterRunning());
    this.updaterCheckCache = { checkedAt: this.clock(), active };
    return { active, fresh: true };
  }

  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const config = this.cached(this.configPath, "settings", readJson);
      if (!config) throw new Error("Missing guardian configuration: " + this.configPath);
      this.enabled = config.enabled === true;
      this.pollIntervalMs = Math.max(250, Number(config.pollIntervalMs) || 1000);
      this.detectUpdaterProcess = this.detectUpdaterProcessOverride ?? (config.detectUpdaterProcess !== false);
      if (!this.enabled) { this.publish(true); return; }
      const settleMs = Math.max(500, Number(config.settleMs) || 2000);
      const targets = uniqueTargets(config.targetDirs || []);
      const sourceSignature = this.sourceSignature();
      for (const target of this.targets.keys()) if (!targets.includes(target)) this.targets.delete(target);
      for (const target of targets) {
        const now = this.clock();
        const state = this.targets.get(target) || { status: "waiting", failures: 0 };
        this.targets.set(target, state);
        try {
          const observed = this.signatureFor(target, sourceSignature);
          if (state.signature === observed.signature &&
              ["healthy", "renderer-only", "waiting-for-installation"].includes(state.status)) continue;
          if (state.signature === observed.signature && state.retryAt > now) {
            state.status = "retry-pending";
            continue;
          }
          if (!fs.existsSync(installRootFor(target))) {
            state.signature = observed.signature;
            state.status = "waiting-for-installation";
            continue;
          }
          // Pause before reading or patching any Cursor files while Inno Setup
          // or background updater is active so we never race DeleteFile/CreateFile.
          const updaterCheck = await this.isUpdaterActive(target);
          if (updaterCheck.active) {
            if (state.status !== "waiting-for-updater") {
              this.log("updater-active", target, "Pausing repair while Cursor updater is running.");
            }
            state.status = "waiting-for-updater";
            state.signature = null;
            state.stableSince = this.clock();
            state.error = null;
            continue;
          }
          const before = this.probe(target, observed);
          if (state.signature !== before.signature) {
            state.signature = before.signature;
            state.stableSince = now;
            state.failures = 0;
            state.retryAt = 0;
            state.error = null;
          }
          if (!before.ready) { state.status = "waiting-for-installation"; continue; }
          state.nativeBridge = before.bridgePresent;
          const handledUnsupported = state.handledSignature === before.signature;
          const sourceChanged = state.installedSourceSignature && state.installedSourceSignature !== before.sourceSignature;
          if (before.baseCurrent && !sourceChanged && (before.bridgePresent || handledUnsupported)) {
            state.status = before.bridgePresent ? "healthy" : "renderer-only";
            state.installedSourceSignature = before.sourceSignature;
            continue;
          }
          if (now - state.stableSince < settleMs) { state.status = "waiting-for-update-to-settle"; continue; }
          if (state.retryAt > now) { state.status = "retry-pending"; continue; }
          if (!updaterCheck.fresh && (await this.isUpdaterActive(target, true)).active) {
            if (state.status !== "waiting-for-updater") {
              this.log("updater-active", target, "Deferring repair because Cursor updater started.");
            }
            state.status = "waiting-for-updater";
            state.signature = null;
            state.stableSince = this.clock();
            state.error = null;
            continue;
          }
          state.status = "repairing";
          this.publish();
          this.log("repair-start", target);
          // Recheck enabled immediately before a write; uninstall disables it first.
          if (readJson(this.configPath).enabled !== true) { this.enabled = false; break; }
          await this.runInstaller(target, this.sourceRoot);
          const after = this.probe(target);
          if (!after.ready || !after.baseCurrent) throw new Error("Renderer verification failed; the updater may still be writing files.");
          state.signature = after.signature;
          state.handledSignature = after.signature;
          state.installedSourceSignature = after.sourceSignature;
          state.stableSince = this.clock();
          state.lastRepairAt = new Date(this.clock()).toISOString();
          state.nativeBridge = after.bridgePresent;
          state.status = after.bridgePresent ? "healthy" : "renderer-only";
          state.failures = 0;
          state.error = null;
          this.log(after.bridgePresent ? "repair-complete" : "repair-renderer-only", target,
            after.bridgePresent ? "Files restored; no Cursor process was restarted." : "Unknown native bridge left untouched; renderer and SQLite fallback restored.");
        } catch (error) {
          // A failed installer may already have copied some files. Those writes
          // must not look like a fresh updater event and reset retry backoff.
          try { state.signature = this.signatureFor(target).signature; state.stableSince = this.clock(); } catch { }
          state.failures += 1;
          state.retryAt = this.clock() + Math.min(300000, 30000 * (2 ** Math.min(state.failures - 1, 4)));
          state.error = String(error.message || error).slice(0, 1000);
          state.status = "retry-pending";
          this.log("repair-error", target, state.error);
        }
      }
      this.publish();
    } finally { this.busy = false; }
  }
}

async function run(configPath) {
  const maintenance = new Maintenance({ configPath });
  let stopping = false;
  const stop = () => { stopping = true; };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  while (!stopping) {
    try { await maintenance.tick(); }
    catch (error) { maintenance.log("guardian-error", "", String(error.message || error)); }
    if (!maintenance.enabled) break;
    await new Promise(resolve => setTimeout(resolve, maintenance.pollIntervalMs));
  }
  maintenance.enabled = false;
  maintenance.publish(true);
}

module.exports = { Maintenance, allowedTarget, mainPath, installRootFor, hasUpdaterArtifacts, resolveCanonicalPath, detectRunningUpdaterProcess };
if (require.main === module) {
  const index = process.argv.indexOf("--config");
  if (index < 0 || !process.argv[index + 1]) {
    console.error("Use --config to start the update guardian.");
    process.exitCode = 2;
  } else run(path.resolve(process.argv[index + 1])).catch(error => { console.error(error.message); process.exitCode = 1; });
}
