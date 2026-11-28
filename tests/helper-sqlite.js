"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawn } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");
const helper = require("../cursor-question-minimap-helper.js");

const roots = [];
const helperSourcePath = path.resolve(__dirname, "..", "cursor-question-minimap-helper.js");

function writeJsonRow(db, table, key, value, asBlob = false) {
  const json = JSON.stringify(value);
  const payload = asBlob ? Buffer.from(json, "utf8") : json;
  db.prepare(`INSERT INTO "${table}"(key, value) VALUES (?, ?)`).run(key, payload);
}

function createFixtureDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cqmn-helper-"));
  roots.push(dir);
  const dbPath = path.join(dir, "state.vscdb");
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode=WAL; CREATE TABLE ItemTable(key TEXT PRIMARY KEY, value BLOB); CREATE TABLE cursorDiskKV(key TEXT PRIMARY KEY, value BLOB);");
  writeJsonRow(db, "ItemTable", "composer.composerHeaders", {
    allComposers: [
      { composerId: "composer-a", name: "Optimize virtual list scroll sync" },
      { composerId: "composer-b", name: "Duplicate title" },
      { composerId: "composer-c", name: "Duplicate title" },
      { composerId: "composer-empty", name: "" },
    ],
  }, true);
  writeJsonRow(db, "cursorDiskKV", "composerData:composer-a", {
    fullConversationHeadersOnly: [
      { bubbleId: "q-1", type: 1, text: "fallback first" },
      { bubbleId: "a-1", type: 2, text: "assistant answer" },
      { bubbleId: "sys-1", type: 1, grouping: { isSimulatedMsg: true } },
      { bubbleId: "q-2", type: 1, text: "fallback second" },
      { bubbleId: "a-2", type: 2, text: "short assistant" },
      { bubbleId: "q-3", type: 1, text: "fallback third" },
      { bubbleId: "tool-1", type: 3, text: "tool output" },
      { bubbleId: "q-missing", type: 1, text: "missing body" },
    ],
  }, true);
  writeJsonRow(db, "cursorDiskKV", "bubbleId:composer-a:q-1", { bubbleId: "q-1", type: 1, text: "  First question\nwith whitespace  " }, true);
  writeJsonRow(db, "cursorDiskKV", "bubbleId:composer-a:a-1", { bubbleId: "a-1", type: 2, text: "assistant long answer " + "details ".repeat(120) }, false);
  writeJsonRow(db, "cursorDiskKV", "bubbleId:composer-a:sys-1", { bubbleId: "sys-1", type: 1, isSimulatedMsg: true, text: "<system_notification>ignore</system_notification>" }, true);
  writeJsonRow(db, "cursorDiskKV", "bubbleId:composer-a:q-2", {
    bubbleId: "q-2",
    type: 1,
    richText: { root: { children: [{ children: [{ text: "Second " }, { text: "question" }] }] } },
  }, true);
  writeJsonRow(db, "cursorDiskKV", "bubbleId:composer-a:a-2", { bubbleId: "a-2", type: 2, text: "short reply" }, false);
  writeJsonRow(db, "cursorDiskKV", "bubbleId:composer-a:q-3", { bubbleId: "q-3", type: 1, text: "Third question" }, false);
  db.close();
  return { dir, dbPath };
}

function requestJson(port, method, urlPath, { token = "secret-token", body } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), "utf8");
    const headers = {};
    if (token !== null) headers["X-Cursor-Question-Minimap-Token"] = token;
    if (payload) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = payload.length;
    }
    const req = http.request({ host: "127.0.0.1", port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) }));
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function main() {
  // 1. Static architectural guard: helper must never reference Cursor's install-dir SQLite binary.
  const source = fs.readFileSync(helperSourcePath, "utf8");
  assert.doesNotMatch(source, /@vscode\/sqlite3|vscode-sqlite3|D:[\\/]cursor/i,
    "helper must not load native modules from Cursor's installation directory");
  assert.match(source, /require\(["']node:sqlite["']\)/, "helper must use Node built-in node:sqlite");
  console.log("PASS helper source has zero references to Cursor install-dir binaries");

  const { dir, dbPath } = createFixtureDb();
  const config = {
    dbPath,
    token: "secret-token",
    host: "127.0.0.1",
    port: 0,
    diagnosticLogPath: path.join(dir, "diagnostics.jsonl"),
    diagnosticMaxFileBytes: 128 * 1024,
  };

  // 2. Read-only enforcement & BLOB/TEXT parsing.
  const ro = helper.openDb(dbPath);
  try {
    assert.throws(() => ro.exec("CREATE TABLE should_fail(id INTEGER)"), /readonly/i);
  } finally {
    ro.close();
  }
  const list = await helper.questions(config, "composer-a");
  assert.deepEqual(list.map((q) => q.bubbleId), ["q-1", "q-2", "q-3"]);
  assert.deepEqual(list.map((q) => q.text), ["First question with whitespace", "Second question", "Third question"]);
  assert.equal(list[0].scrollRatioHint, 0);
  assert.equal(list[2].scrollRatioHint, 1);
  assert.ok(list[1].scrollRatioHint > 0.65 && list[1].scrollRatioHint < 0.9);
  console.log("PASS node:sqlite reads BLOB & TEXT read-only and preserves ratios");

  // 3. Composer resolution & empty-title guard.
  assert.deepEqual(await helper.resolveComposer(config, ["q-2"], "Wrong title"), {
    status: "ok", composerId: "composer-a", method: "visibleBubbleId",
  });
  assert.deepEqual(await helper.resolveComposer(config, [], "Optimize virtual list scroll sync"), {
    status: "ok", composerId: "composer-a", method: "title",
  });
  assert.deepEqual(await helper.resolveComposer(config, [], ""), {
    status: "not_found", candidateComposerIds: [], method: "none",
  });
  assert.deepEqual(await helper.resolveComposer(config, [], "Duplicate title"), {
    status: "ambiguous", candidateComposerIds: ["composer-b", "composer-c"], method: "title",
  });
  console.log("PASS composer resolution handles bubble IDs, titles, empty titles, and ambiguity");

  // 4. Busy/locked retry.
  let attempts = 0;
  const retried = await helper.questions(config, "composer-a", (target) => {
    attempts += 1;
    if (attempts === 1) throw Object.assign(new Error("database is locked"), { errstr: "database is locked" });
    return helper.openDb(target);
  });
  assert.equal(attempts, 2);
  assert.equal(retried.length, 3);
  console.log("PASS transient SQLite busy/locked errors retry automatically");

  // 5. HTTP API contract including driver identity.
  const server = helper.createServer(config);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const unauth = await requestJson(port, "GET", "/health", { token: "wrong" });
    assert.equal(unauth.status, 401);

    const health = await requestJson(port, "GET", "/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.status, "ok");
    assert.equal(health.body.driver, "node:sqlite");

    const qRes = await requestJson(port, "GET", "/questions?composerId=composer-a");
    assert.equal(qRes.status, 200);
    assert.equal(qRes.body.source, "sqlite");
    assert.deepEqual(qRes.body.questions.map((q) => q.bubbleId), ["q-1", "q-2", "q-3"]);

    const vRes = await requestJson(port, "POST", "/questions-for-visible-bubbles", {
      body: { visibleBubbleIds: ["q-1"], title: "" },
    });
    assert.equal(vRes.status, 200);
    assert.equal(vRes.body.composerId, "composer-a");
    assert.equal(vRes.body.questions.length, 3);

    const dRes = await requestJson(port, "POST", "/diagnostics", {
      body: { kind: "layout", entries: [{ sequence: 1 }] },
    });
    assert.equal(dRes.status, 200);
    assert.equal(dRes.body.written, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  console.log("PASS HTTP API contract and driver identity");

  // 6. Real child-process DLL/dylib audit on Windows and macOS: assert zero Cursor install-dir modules loaded.
  if (process.platform === "win32" || process.platform === "darwin") {
    const configPath = path.join(dir, "helper-config.json");
    const probeServer = http.createServer();
    await new Promise((resolve) => probeServer.listen(0, "127.0.0.1", resolve));
    const childPort = probeServer.address().port;
    await new Promise((resolve) => probeServer.close(resolve));
    fs.writeFileSync(configPath, JSON.stringify({
      host: "127.0.0.1",
      port: childPort,
      token: "child-token",
      cursorGlobalStorageDb: dbPath,
      diagnosticLogPath: path.join(dir, "child-diagnostics.jsonl"),
    }));
    const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", helperSourcePath, "--config", configPath], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    try {
      const deadline = Date.now() + 8000;
      let ready = false;
      while (Date.now() < deadline) {
        if (child.exitCode !== null) throw new Error(`Child exited early (${child.exitCode}): ${stderr}`);
        try {
          const res = await requestJson(childPort, "GET", "/health", { token: "child-token" });
          if (res.status === 200 && res.body.driver === "node:sqlite") { ready = true; break; }
        } catch { }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.equal(ready, true, "child helper did not become healthy: " + stderr);
      const qRes = await requestJson(childPort, "GET", "/questions?composerId=composer-a", { token: "child-token" });
      assert.equal(qRes.status, 200);
      assert.equal(qRes.body.questions.length, 3);

      const modulesText = process.platform === "win32"
        ? execFileSync("powershell.exe", [
          "-NoProfile", "-NonInteractive", "-Command",
          `(Get-Process -Id ${child.pid}).Modules.FileName -join "\`n"`,
        ], { encoding: "utf8", windowsHide: true })
        : execFileSync("lsof", ["-p", String(child.pid)], { encoding: "utf8" });
      assert.doesNotMatch(modulesText, /vscode-sqlite3\.node|D:\\cursor\\|Programs\\Cursor\\|Cursor\.app/i,
        "running helper process mapped a module inside Cursor's install directory:\n" + modulesText);
      assert.equal(stderr.trim(), "", "helper stderr should be clean without warnings");
      console.log(`PASS live helper process maps zero native modules from Cursor's install directory (${process.platform})`);
    } finally {
      if (child.exitCode === null) {
        child.kill();
        await new Promise((resolve) => child.once("exit", resolve));
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  for (const dir of roots) {
    const resolved = path.resolve(dir);
    const prefix = path.join(os.tmpdir(), "cqmn-helper-");
    if (!resolved.startsWith(prefix)) throw new Error("Refusing cleanup outside fixture");
    fs.rmSync(resolved, { recursive: true, force: true });
  }
});
