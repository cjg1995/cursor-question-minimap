"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { Maintenance, mainPath, allowedTarget, installRootFor, hasUpdaterArtifacts, resolveCanonicalPath } = require("../cursor-question-minimap-maintenance.js");

const roots = [];
const repo = path.resolve(__dirname, "..");
function write(file, value) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, value); }
function fixture({ realInstaller = false, unknownBridge = false, fail = false, isUpdaterRunning = async () => false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cqmn-maintenance-"));
  roots.push(root);
  const sourceRoot = path.join(root, "source");
  const target = path.join(root, "Cursor", "resources", "app", "out", "vs", "code", "electron-sandbox", "workbench");
  const configPath = path.join(root, "guardian.json");
  let now = Date.now();
  let calls = 0;
  if (realInstaller) {
    for (const name of ["cursor-question-minimap.js", "install.ps1", "patch-workbench.js", "bridge-cursor-3.22.ps1", "maintenance-common.ps1", "cursor-question-minimap-maintenance.js"]) {
      write(path.join(sourceRoot, name), fs.readFileSync(path.join(repo, name)));
    }
    write(path.join(sourceRoot, "helper-config.json"), JSON.stringify({ host: "127.0.0.1", port: 38457, token: "fixture-token" }));
  } else {
    write(path.join(sourceRoot, "cursor-question-minimap.js"), 'console.log("fixture-renderer-1");');
    for (const name of ["install.ps1", "patch-workbench.js", "bridge-cursor-3.22.ps1", "maintenance-common.ps1"]) write(path.join(sourceRoot, name), "fixture");
    write(path.join(sourceRoot, "helper-config.json"), JSON.stringify({ host: "127.0.0.1", port: 38457, token: "fixture-token-not-a-real-secret" }));
  }
  const originalMain = unknownBridge ? "const completelyNewCursorImplementation = true;" : 'const fixture={revealBubble:Yt=>{a({selectedBubbleId:Yt}),Oe(Yt)},onFirstMessageRendered:()=>{}};';
  write(path.join(target, "workbench.html"), "<html><body>Fixture</body></html>");
  write(mainPath(target), originalMain);
  const settings = { enabled: true, targetDirs: [target], pollIntervalMs: 1000, settleMs: 2000 };
  write(configPath, JSON.stringify(settings));
  const fakeInstaller = async () => {
    calls += 1;
    if (fail) throw new Error("Fixture file is locked by the updater");
    const helper = JSON.parse(fs.readFileSync(path.join(sourceRoot, "helper-config.json"), "utf8"));
    fs.copyFileSync(path.join(sourceRoot, "cursor-question-minimap.js"), path.join(target, "cursor-question-minimap.js"));
    write(path.join(target, "cursor-question-minimap.config.js"), `window.__cursorQuestionMinimapHelper={baseUrl:"http://127.0.0.1:38457",token:"${helper.token}"};`);
    write(path.join(target, "workbench.html"), '<html><body>Fixture</body><script src="./cursor-question-minimap.config.js"></script><script src="./cursor-question-minimap.js" type="module"></script></html>');
    if (!unknownBridge) write(mainPath(target), "const __cursorQuestionMinimapBridge = {}; // fixture");
  };
  const guardian = new Maintenance({ sourceRoot, configPath, isUpdaterRunning, clock: () => now, ...(realInstaller ? {} : { runInstaller: fakeInstaller }) });
  return { root, sourceRoot, target, configPath, guardian, settings, originalMain,
    get calls() { return calls; },
    advance(ms = 2100) { now += ms; },
    setEnabled(enabled) { settings.enabled = enabled; write(configPath, JSON.stringify(settings)); },
    async settle() { await guardian.tick(); now += 2100; await guardian.tick(); },
    get status() { return guardian.targets.get(target); }
  };
}

async function main() {
  {
    const f = fixture();
    await f.guardian.tick();
    assert.equal(f.calls, 0, "do not write during update debounce");
    f.advance(1000); await f.guardian.tick(); assert.equal(f.calls, 0);
    f.advance(1100); await f.guardian.tick();
    assert.equal(f.calls, 1); assert.equal(f.status.status, "healthy");
    const modifiedAt = fs.statSync(path.join(f.target, "workbench.html")).mtimeMs;
    for (let i = 0; i < 10; i++) { f.advance(); await f.guardian.tick(); }
    assert.equal(f.calls, 1); assert.equal(fs.statSync(path.join(f.target, "workbench.html")).mtimeMs, modifiedAt);
    console.log("PASS stable-file debounce, complete repair, healthy no-op");

    write(path.join(f.target, "workbench.html"), "<html><body>Updated</body></html>");
    write(mainPath(f.target), f.originalMain);
    fs.rmSync(path.join(f.target, "cursor-question-minimap.js"));
    fs.rmSync(path.join(f.target, "cursor-question-minimap.config.js"));
    await f.settle();
    assert.equal(f.calls, 2); assert.equal(f.status.status, "healthy");
    console.log("PASS update overwrites/removes every patch file: automatic recovery");

    write(path.join(f.sourceRoot, "cursor-question-minimap.js"), 'console.log("fixture-renderer-2");');
    await f.settle();
    assert.equal(f.calls, 3);
    assert.equal(fs.readFileSync(path.join(f.target, "cursor-question-minimap.js"), "utf8"), 'console.log("fixture-renderer-2");');
    console.log("PASS new local renderer is automatically propagated");

    write(path.join(f.sourceRoot, "bridge-cursor-3.22.ps1"), "fixture-new-bridge-adapter-with-same-renderer");
    await f.settle(); assert.equal(f.calls, 4);
    console.log("PASS bridge-only source changes also trigger an automatic upgrade");

    f.setEnabled(false);
    write(path.join(f.target, "workbench.html"), "<html>Uninstalled</html>");
    f.advance(); await f.guardian.tick();
    assert.equal(f.calls, 4); assert.equal(f.guardian.enabled, false);
    assert.equal(JSON.parse(fs.readFileSync(f.guardian.statusPath, "utf8")).running, false);
    console.log("PASS disabled/uninstalled guardian never reinjects");
  }
  {
    const f = fixture();
    write(path.join(f.target, "workbench.html"), "<html>Still writing");
    await f.settle(); assert.equal(f.calls, 0);
    write(path.join(f.target, "workbench.html"), "<html>Update completed</html>");
    await f.guardian.tick(); f.advance(1000);
    write(path.join(f.target, "workbench.html"), "<html>A second updater write</html>");
    await f.guardian.tick(); f.advance(1100); await f.guardian.tick();
    assert.equal(f.calls, 0, "each updater write resets the debounce");
    f.advance(1000); await f.guardian.tick(); assert.equal(f.calls, 1);
    console.log("PASS partial installation and repeated updater writes are deferred");
  }
  {
    const f = fixture({ unknownBridge: true });
    const alias = path.join(f.root, "Alias");
    fs.symlinkSync(path.join(f.root, "Cursor"), alias, process.platform === "win32" ? "junction" : "dir");
    f.settings.targetDirs.push(path.join(alias, path.relative(path.join(f.root, "Cursor"), f.target)));
    write(f.configPath, JSON.stringify(f.settings));
    await f.settle();
    assert.equal(f.guardian.targets.size, 1, "a junction to the same installation must not launch a second installer");
    assert.equal(f.status.status, "renderer-only");
    assert.equal(fs.readFileSync(mainPath(f.target), "utf8"), f.originalMain);
    for (let i = 0; i < 12; i++) { f.advance(); await f.guardian.tick(); }
    assert.equal(f.calls, 1);
    console.log("PASS aliased installations share one guardian and unknown bundles are left untouched");
    const marker = Buffer.from("__cursorQuestionMinimapBridge");
    write(mainPath(f.target), Buffer.concat([Buffer.alloc(65536 - 5), marker, Buffer.alloc(100)]));
    await f.settle();
    assert.equal(f.status.nativeBridge, true, "a native marker split across read blocks must still be found");
    // Deduplicate symlink/junction aliases even when out/.../workbench is deleted mid-update.
    fs.rmSync(path.join(f.root, "Cursor", "resources", "app", "out"), { recursive: true, force: true });
    await f.guardian.tick();
    assert.equal(f.guardian.targets.size, 1, "missing leaf directories under an aliased install root must still deduplicate");
    assert.equal(resolveCanonicalPath(f.settings.targetDirs[1]).toLowerCase(), resolveCanonicalPath(f.target).toLowerCase());
    console.log("PASS aliased installations stay deduplicated even while out/ is removed mid-update");
  }
  {
    // Active Inno Setup temp file in install root pauses probing and repair until update finishes.
    const f = fixture();
    const cursorRoot = installRootFor(f.target);
    assert.equal(cursorRoot, path.join(f.root, "Cursor"));
    const tempMarker = path.join(cursorRoot, "is-J4F01.tmp");
    write(tempMarker, "inno-temp");
    assert.equal(hasUpdaterArtifacts(f.target), true);
    await f.settle();
    assert.equal(f.calls, 0, "guardian must not repair while Inno Setup is-*.tmp exists");
    assert.equal(f.status.status, "waiting-for-updater");
    fs.rmSync(tempMarker);
    assert.equal(hasUpdaterArtifacts(f.target), false);
    await f.guardian.tick();
    assert.equal(f.calls, 0, "guardian must wait full settleMs after updater finishes");
    assert.equal(f.status.status, "waiting-for-update-to-settle");
    f.advance(2100);
    await f.guardian.tick();
    assert.equal(f.calls, 1);
    assert.equal(f.status.status, "healthy");
    console.log("PASS Inno Setup temp files pause guardian and settle cleanly after update");
  }
  {
    // Active updater process pauses guardian and aborts repair if updater starts during settleMs.
    let updaterRunning = true;
    const f = fixture({ isUpdaterRunning: async () => updaterRunning });
    await f.settle();
    assert.equal(f.calls, 0, "guardian must not touch files while updater process is running");
    assert.equal(f.status.status, "waiting-for-updater");

    updaterRunning = false;
    f.advance(2500);
    await f.guardian.tick();
    assert.equal(f.status.status, "waiting-for-update-to-settle");
    assert.equal(f.calls, 0);

    // Updater starts right before settleMs completes -> pre-install check must abort.
    updaterRunning = true;
    f.advance(2100);
    await f.guardian.tick();
    assert.equal(f.calls, 0, "pre-install recheck must abort when updater starts during settle");
    assert.equal(f.status.status, "waiting-for-updater");

    // Once updater exits and settleMs elapses, repair completes.
    updaterRunning = false;
    f.advance(2500);
    await f.guardian.tick();
    assert.equal(f.calls, 0);
    f.advance(2100);
    await f.guardian.tick();
    assert.equal(f.calls, 1);
    assert.equal(f.status.status, "healthy");
    console.log("PASS active updater process pauses guardian and aborts late races");
  }
  {
    // macOS Cursor.app bundle root resolution and Squirrel.Mac staging detection.
    const macRoot = fs.mkdtempSync(path.join(os.tmpdir(), "cqmn-maintenance-"));
    roots.push(macRoot);
    const macApp = path.join(macRoot, "Cursor.app");
    const macTarget = path.join(macApp, "Contents", "Resources", "app", "out", "vs", "code", "electron-sandbox", "workbench");
    fs.mkdirSync(macTarget, { recursive: true });
    assert.equal(allowedTarget(macTarget), true);
    assert.equal(installRootFor(macTarget), macApp);
    assert.equal(hasUpdaterArtifacts(macTarget), false);
    const stagingDir = path.join(macRoot, "Cursor.app.tmp");
    fs.mkdirSync(stagingDir);
    assert.equal(hasUpdaterArtifacts(macTarget), true);
    fs.rmSync(stagingDir, { recursive: true, force: true });
    assert.equal(hasUpdaterArtifacts(macTarget), false);
    console.log("PASS macOS Cursor.app layout and staging artifact detection");
  }
  {
    const f = fixture({ fail: true });
    await f.settle(); assert.equal(f.calls, 1); assert.equal(f.status.status, "retry-pending");
    f.advance(20000); await f.guardian.tick(); assert.equal(f.calls, 1);
    f.advance(10001); await f.guardian.tick(); assert.equal(f.calls, 2);
    f.advance(30001); await f.guardian.tick(); assert.equal(f.calls, 2, "retry delay increases after another failure");
    console.log("PASS locked-file retry uses bounded backoff");
  }
  {
    const f = fixture();
    let failures = 0;
    f.guardian.runInstaller = async () => {
      failures += 1;
      write(path.join(f.target, "cursor-question-minimap.config.js"), `// partial install ${failures}`);
      throw new Error("Failure after a partial file write");
    };
    await f.settle(); assert.equal(failures, 1);
    f.advance(10000); await f.guardian.tick();
    assert.equal(failures, 1, "partial writes do not bypass retry backoff");
    console.log("PASS partially failed installation cannot reset its own retry backoff");
  }
  {
    const f = fixture();
    const installer = f.guardian.runInstaller;
    let release;
    let started;
    const waitStarted = new Promise(resolve => { started = resolve; });
    f.guardian.runInstaller = async () => { started(); await new Promise(resolve => { release = resolve; }); await installer(); };
    await f.guardian.tick(); f.advance();
    const pending = f.guardian.tick();
    await waitStarted;
    await f.guardian.tick();
    assert.equal(f.calls, 0);
    release(); await pending; assert.equal(f.calls, 1);
    console.log("PASS overlapping watchdog ticks cannot launch concurrent repairs");
  }
  {
    const f = fixture();
    f.settings.targetDirs = [path.join(f.root, "not-a-workbench")];
    write(f.configPath, JSON.stringify(f.settings));
    await f.settle(); assert.equal(f.calls, 0);
    assert.equal(allowedTarget(f.target), true); assert.equal(allowedTarget(f.root), false);
    console.log("PASS only explicit workbench-layout targets are eligible");
  }
  {
    const f = fixture();
    write(path.join(f.sourceRoot, "helper-config.json"), '{"token":"fixture-secret-should-not-be-logged",broken');
    await f.guardian.tick();
    assert.doesNotMatch(fs.readFileSync(f.guardian.logPath, "utf8"), /fixture-secret-should-not-be-logged/);
    assert.doesNotMatch(fs.readFileSync(f.guardian.statusPath, "utf8"), /fixture-secret-should-not-be-logged/);
    const logBefore = fs.readFileSync(f.guardian.logPath, "utf8");
    f.advance(1000); await f.guardian.tick();
    assert.equal(fs.readFileSync(f.guardian.logPath, "utf8"), logBefore, "configuration failures also honor retry backoff");
    console.log("PASS malformed token configuration does not leak JSON contents to logs/status");
  }
  {
    const f = fixture({ realInstaller: true });
    await f.settle(); assert.equal(f.status.status, "healthy");
    assert.equal(fs.readFileSync(path.join(f.target, "cursor-question-minimap.js"), "utf8"), fs.readFileSync(path.join(repo, "cursor-question-minimap.js"), "utf8"));
    write(path.join(f.target, "workbench.html"), "<html><body>After update</body></html>");
    write(mainPath(f.target), f.originalMain);
    fs.rmSync(path.join(f.target, "cursor-question-minimap.js"));
    await f.settle(); assert.equal(f.status.status, "healthy");
    assert.match(fs.readFileSync(mainPath(f.target), "utf8"), /__cursorQuestionMinimapBridge/);
    console.log("PASS real PowerShell installer is invoked automatically after simulated Cursor update");

    write(mainPath(f.target), "const futureCursorHasDifferentInternals = true;");
    await f.settle(); assert.equal(f.status.status, "renderer-only", f.status.error);
    assert.equal(fs.readFileSync(mainPath(f.target), "utf8"), "const futureCursorHasDifferentInternals = true;");
    console.log("PASS real installer preserves an unknown future bundle and keeps renderer fallback");
  }
  {
    // Exercise the real autonomous process, not just the controller test hook.
    const f = fixture({ realInstaller: true });
    f.settings.pollIntervalMs = 250;
    f.settings.settleMs = 500;
    f.settings.detectUpdaterProcess = false;
    write(f.configPath, JSON.stringify(f.settings));
    const child = spawn(process.execPath, [path.join(f.sourceRoot, "cursor-question-minimap-maintenance.js"), "--config", f.configPath],
      { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", data => { stderr += data; });
    const waitFor = async predicate => {
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        if (child.exitCode !== null) throw new Error(`Guardian exited early (${child.exitCode}): ${stderr}`);
        try { if (predicate()) return; } catch (error) { if (error.code !== "ENOENT") throw error; }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      throw new Error("Autonomous guardian timed out: " + stderr);
    };
    const status = () => JSON.parse(fs.readFileSync(f.guardian.statusPath, "utf8"));
    try {
      await waitFor(() => status().targets[0]?.status === "healthy");
      const firstRepair = status().targets[0].lastRepairAt;
      write(path.join(f.target, "workbench.html"), "<html>Autonomous update fixture</html>");
      write(mainPath(f.target), f.originalMain);
      fs.rmSync(path.join(f.target, "cursor-question-minimap.js"));
      await waitFor(() => status().targets[0]?.status === "healthy" && status().targets[0].lastRepairAt !== firstRepair);
      assert.equal(fs.readFileSync(path.join(f.target, "cursor-question-minimap.js"), "utf8"), fs.readFileSync(path.join(repo, "cursor-question-minimap.js"), "utf8"));
      f.setEnabled(false);
      write(path.join(f.target, "workbench.html"), "<html>After disable</html>");
      const stopped = new Promise(resolve => child.once("exit", resolve));
      await Promise.race([stopped, new Promise((_, reject) => setTimeout(() => reject(new Error("Guardian ignored disable")), 5000))]);
      assert.equal(fs.readFileSync(path.join(f.target, "workbench.html"), "utf8"), "<html>After disable</html>");
      console.log("PASS autonomous background process repairs an update and exits on disable without UI interaction");
    } finally {
      if (child.exitCode === null) { child.kill(); await new Promise(resolve => child.once("exit", resolve)); }
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  for (const root of roots) {
    const resolved = path.resolve(root);
    const prefix = path.join(os.tmpdir(), "cqmn-maintenance-");
    if (!resolved.startsWith(prefix)) throw new Error("Refusing cleanup outside a test fixture");
    fs.rmSync(resolved, { recursive: true, force: true });
  }
});
