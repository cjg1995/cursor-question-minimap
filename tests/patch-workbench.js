"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { execFileSync } = require("node:child_process");
const patcher = require("../patch-workbench.js");

const roots = [];
const repo = path.resolve(__dirname, "..");

function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cqmn-patcher-"));
  roots.push(root);

  const appBundle = path.join(root, "Cursor.app");
  const target = path.join(appBundle, "Contents", "Resources", "app", "out", "vs", "code", "electron-sandbox", "workbench");
  const mainDir = path.join(appBundle, "Contents", "Resources", "app", "out", "vs", "workbench");
  const sourceRoot = path.join(root, "source");
  fs.mkdirSync(target, { recursive: true });
  fs.mkdirSync(mainDir, { recursive: true });
  fs.mkdirSync(sourceRoot, { recursive: true });

  fs.copyFileSync(path.join(repo, "cursor-question-minimap.js"), path.join(sourceRoot, "cursor-question-minimap.js"));

  // Resolving .app bundle path should locate Contents/Resources/app/.../workbench.
  assert.equal(patcher.resolveCursorWorkbenchDir(appBundle), target);

  const oldHtml = "<html><body>Workbench</body></html>\n";
  const unicodeSentinel = "const unicode=/[\uFF0C\u3002]/;";
  const react324Original = unicodeSentinel + "const fixture={revealBubble:Gn=>{y({selectedBubbleId:Gn}),et(Gn)},onFirstMessageRendered:()=>{}};";
  fs.writeFileSync(path.join(target, "workbench.html"), oldHtml, "utf8");
  const mainFile = path.join(mainDir, "workbench.desktop.main.js");
  fs.writeFileSync(mainFile, react324Original, "utf8");
  const originalHash = crypto.createHash("sha256").update(fs.readFileSync(mainFile)).digest("hex");

  // 1. Install onto macOS Cursor.app layout
  const result = patcher.installWorkbench({ sourceRoot, targetDir: appBundle });
  assert.equal(result.target, target);
  assert.equal(result.bridgeStatus, "injected");

  const htmlAfter = fs.readFileSync(path.join(target, "workbench.html"), "utf8");
  assert.match(htmlAfter, /cursor-question-minimap\.config\.js/);
  assert.match(htmlAfter, /cursor-question-minimap\.js/);
  assert.ok(htmlAfter.indexOf("cursor-question-minimap.config.js") < htmlAfter.indexOf("cursor-question-minimap.js"));
  assert.ok(fs.existsSync(path.join(target, "cursor-question-minimap.js")));
  assert.ok(fs.existsSync(path.join(target, "cursor-question-minimap.config.js")));
  assert.ok(fs.existsSync(path.join(sourceRoot, "helper-config.json")));

  // Verify gzip backup restores exact original bytes
  const backups = fs.readdirSync(path.join(sourceRoot, "backups")).filter((f) => f.startsWith("workbench.desktop.main.js."));
  assert.equal(backups.length, 1);
  const restoredHash = crypto.createHash("sha256").update(zlib.gunzipSync(fs.readFileSync(path.join(sourceRoot, "backups", backups[0])))).digest("hex");
  assert.equal(restoredHash, originalHash);

  // Verify patched bundle syntax and React 3.24 bridge contract
  execFileSync(process.execPath, ["--check", mainFile]);
  execFileSync(process.execPath, [path.join(repo, "tests", "bridge-react-contract.js"), mainFile, "3.24"]);

  // 2. Idempotent re-install leaves files untouched
  const patchedText = fs.readFileSync(mainFile, "utf8");
  assert.ok(patchedText.includes(unicodeSentinel));
  const second = patcher.installWorkbench({ sourceRoot, targetDir: target });
  assert.equal(second.bridgeStatus, "current");
  assert.equal(fs.readFileSync(mainFile, "utf8"), patchedText);

  // 3. Uninstall restores exact original bundle and removes scripts
  patcher.uninstallWorkbench({ sourceRoot, targetDir: appBundle });
  assert.equal(fs.readFileSync(mainFile, "utf8"), react324Original);
  assert.doesNotMatch(fs.readFileSync(path.join(target, "workbench.html"), "utf8"), /cursor-question-minimap/);
  assert.equal(fs.existsSync(path.join(target, "cursor-question-minimap.js")), false);
  assert.equal(fs.existsSync(path.join(target, "cursor-question-minimap.config.js")), false);

  // 4. Unknown future Cursor bundle leaves main bundle untouched
  const futureBundle = "const futureCursorVersion = true;";
  fs.writeFileSync(mainFile, futureBundle, "utf8");
  const fallback = patcher.installWorkbench({ sourceRoot, targetDir: target });
  assert.equal(fallback.bridgeStatus, "unsupported-version");
  assert.equal(fs.readFileSync(mainFile, "utf8"), futureBundle);

  console.log("PASS cross-platform patch-workbench.js (macOS Cursor.app layout, backups, React 3.24 contract, uninstall, fallback)");
}

try {
  main();
} finally {
  for (const dir of roots) {
    const resolved = path.resolve(dir);
    const prefix = path.join(os.tmpdir(), "cqmn-patcher-");
    if (resolved.startsWith(prefix)) fs.rmSync(resolved, { recursive: true, force: true });
  }
}
