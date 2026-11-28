#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { URL } = require("node:url");

const MAX_BODY_BYTES = 512 * 1024;
const MAX_ENTRIES = 100;
const MAX_ENTRY_BYTES = 64 * 1024;
const BUBBLE_BATCH_SIZE = 32;
const DEFAULT_MAX_LOG_BYTES = 2 * 1024 * 1024;
const SQLITE_BUSY_TIMEOUT_MS = 200;

function configFrom(file) {
  const raw = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  const dbPath = raw.cursorGlobalStorageDb || raw.db_path;
  if (!dbPath || !raw.token) throw new Error("config requires cursorGlobalStorageDb and token");
  return {
    dbPath,
    token: raw.token,
    host: raw.host || "127.0.0.1",
    port: Number(raw.port || 38457),
    diagnosticLogPath: raw.diagnosticLogPath || path.join(path.dirname(file), "cursor-question-minimap-diagnostics.jsonl"),
    diagnosticMaxFileBytes: Number(raw.diagnosticMaxFileBytes || DEFAULT_MAX_LOG_BYTES),
  };
}

const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const yieldTurn = () => new Promise((resolve) => setImmediate(resolve));

// Uses Node's built-in statically linked SQLite so this daemon never maps
// DLLs (.node binaries) from Cursor's mutable installation directory.
function openDb(dbPath) {
  return new DatabaseSync(dbPath, { readOnly: true, timeout: SQLITE_BUSY_TIMEOUT_MS });
}

function isBusyOrLocked(error) {
  return /busy|locked/i.test(`${error?.errstr || ""} ${error?.message || error || ""}`);
}

async function withDb(dbPath, callback, open = openDb) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    let db;
    try {
      db = open(dbPath);
      return await callback(db);
    } catch (error) {
      if (!isBusyOrLocked(error) || attempt === 3) throw error;
      await pause(attempt * 50);
    } finally {
      if (db) {
        try { db.close(); } catch { }
      }
    }
  }
}

function collapse(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function decodeText(value) {
  if (typeof value === "string") return value;
  if (ArrayBuffer.isView(value)) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString("utf8");
  }
  return String(value);
}

function parseJson(value) {
  return value == null ? null : JSON.parse(decodeText(value));
}

function jsonByKey(db, table, key) {
  const safeTable = String(table).replaceAll('"', '""');
  const row = db.prepare(`SELECT value FROM "${safeTable}" WHERE key = ? LIMIT 1`).get(key);
  return row ? parseJson(row.value) : null;
}

function richText(value) {
  const parts = [];
  const visit = (node) => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === "object") {
      if (typeof node.text === "string") parts.push(node.text);
      for (const [key, child] of Object.entries(node)) if (key !== "text") visit(child);
    }
  };
  visit(value);
  return parts.join("");
}

function summarizeText(value) {
  const text = collapse(value);
  return {
    text: text.length <= 140 ? text : text.slice(0, 137) + "...",
    length: text.length,
    simulated: text.slice(0, 21).toLowerCase() === "<system_notification>",
  };
}

// Keep only display text and length from each body. Streaming rows via iterate()
// avoids buffering large JSON blobs; the map restores header order, including duplicates.
function readBubbleBatch(db, prefix, keys) {
  const bodies = new Map();
  if (!keys.length) return bodies;
  const placeholders = keys.map(() => "?").join(", ");
  const statement = db.prepare(`select a.key, a.value from cursorDiskKV a where a.key in (${placeholders})`);
  for (const row of statement.iterate(...keys)) {
    const body = parseJson(row.value);
    if (!body || typeof body !== "object") continue;
    let summary = summarizeText(body.text);
    if (!summary.length) summary = summarizeText(richText(body.richText));
    summary.simulated ||= Boolean(body.isSimulatedMsg);
    bodies.set(row.key.slice(prefix.length), summary);
  }
  return bodies;
}

async function questions(config, composerId, open = openDb) {
  return withDb(config.dbPath, async (db) => {
    const conversation = jsonByKey(db, "cursorDiskKV", "composerData:" + composerId);
    const headers = conversation?.fullConversationHeadersOnly;
    if (!Array.isArray(headers)) return [];
    const prefix = "bubbleId:" + composerId + ":";
    const list = [];
    let weight = 0;
    for (let start = 0; start < headers.length; start += BUBBLE_BATCH_SIZE) {
      if (start > 0) await yieldTurn();
      const batch = headers.slice(start, start + BUBBLE_BATCH_SIZE);
      const keys = [...new Set(batch.filter((h) => h?.bubbleId && !h.grouping?.isSimulatedMsg).map((h) => prefix + h.bubbleId))];
      const bodies = readBubbleBatch(db, prefix, keys);
      for (const [offset, header] of batch.entries()) {
        if (!header || typeof header !== "object" || header.grouping?.isSimulatedMsg) continue;
        const body = bodies.get(String(header.bubbleId));
        const summary = body?.length ? body : summarizeText(header.text);
        if (body?.simulated || summary.simulated) continue;
        const contentHeightHint = Math.max(42, Math.min(220, 42 + Math.floor(summary.length / 3)));
        if (header.type === 1 && header.bubbleId && body && summary.length) {
          list.push({
            bubbleId: header.bubbleId,
            headerIndex: start + offset,
            questionIndex: list.length,
            text: summary.text,
            textLength: summary.length,
            contentHeightHint,
            scrollWeightBefore: weight,
          });
        }
        weight += contentHeightHint;
      }
    }
    if (list.length) {
      const span = Math.max(1, list.length === 1 ? weight - list[0].contentHeightHint : list.at(-1).scrollWeightBefore);
      for (const entry of list) {
        entry.scrollWeightTotal = weight;
        entry.scrollRatioHint = Math.max(0, Math.min(1, Number((entry.scrollWeightBefore / span).toFixed(6))));
      }
    }
    return list;
  }, open);
}

async function resolveComposer(config, visibleBubbleIds, title, open = openDb) {
  return withDb(config.dbPath, async (db) => {
    const ids = new Set();
    const visible = [...new Set(Array.isArray(visibleBubbleIds) ? visibleBubbleIds.map(String) : [])];
    for (let start = 0; start < visible.length; start += BUBBLE_BATCH_SIZE) {
      if (start > 0) await yieldTurn();
      const batch = visible.slice(start, start + BUBBLE_BATCH_SIZE);
      const conditions = batch.map(() => "a.key like ? escape '!'").join(" or ");
      const patterns = batch.map((id) => "bubbleId:%:" + id.replace(/[!%_]/g, "!$&"));
      const statement = db.prepare(`select a.key from cursorDiskKV a
        where a.key >= 'bubbleId:' and a.key < 'bubbleId;' and (${conditions})`);
      for (const { key } of statement.iterate(...patterns)) {
        for (const id of batch) {
          if (key.endsWith(":" + id)) ids.add(key.slice("bubbleId:".length, -id.length - 1));
        }
      }
    }
    if (ids.size === 1) return { status: "ok", composerId: [...ids][0], method: "visibleBubbleId" };
    if (ids.size > 1) return { status: "ambiguous", candidateComposerIds: [...ids].sort(), method: "visibleBubbleId" };
    const normalized = collapse(title).toLowerCase();
    if (!normalized) return { status: "not_found", candidateComposerIds: [], method: "none" };
    const data = jsonByKey(db, "ItemTable", "composer.composerHeaders");
    const matches = [...new Set((Array.isArray(data?.allComposers) ? data.allComposers : [])
      .filter((header) => header?.composerId && collapse(header.name).toLowerCase() === normalized)
      .map((header) => header.composerId))].sort();
    if (matches.length === 1) return { status: "ok", composerId: matches[0], method: "title" };
    if (matches.length > 1) return { status: "ambiguous", candidateComposerIds: matches, method: "title" };
    return { status: "not_found", candidateComposerIds: [], method: "none" };
  }, open);
}

function appendDiagnostics(config, entries) {
  if (!Array.isArray(entries) || entries.length > MAX_ENTRIES) {
    throw Object.assign(new Error("entries_must_be_an_array"), { statusCode: 400 });
  }
  let dropped = 0;
  const receivedAt = new Date().toISOString();
  const lines = entries.flatMap((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) { dropped += 1; return []; }
    const line = Buffer.from(JSON.stringify({ serverReceivedAt: receivedAt, entry }) + "\n", "utf8");
    if (line.length > MAX_ENTRY_BYTES) { dropped += 1; return []; }
    return [line];
  });
  const payload = Buffer.concat(lines);
  const logPath = config.diagnosticLogPath;
  const max = Math.max(MAX_ENTRY_BYTES, config.diagnosticMaxFileBytes);
  let size = fs.existsSync(logPath) ? fs.statSync(logPath).size : 0;
  const rotated = size > 0 && size + payload.length > max;
  if (rotated) {
    const backup = logPath + ".1";
    if (fs.existsSync(backup)) fs.rmSync(backup, { force: true });
    fs.renameSync(logPath, backup);
    size = 0;
  }
  if (payload.length) {
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(logPath, payload);
    size += payload.length;
  }
  return { written: lines.length, dropped, rotated, size };
}

function send(response, status, payload) {
  if (response.writableEnded) return;
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, X-Cursor-Question-Minimap-Token",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  });
  response.end(body);
}

function bodyFrom(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let length = 0;
    request.on("data", (chunk) => {
      length += chunk.length;
      if (length > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("request_body_too_large"), { statusCode: 413 }));
        request.destroy();
      } else {
        chunks.push(chunk);
      }
    });
    request.on("end", () => {
      try {
        const payload = length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
        if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("invalid_json_object");
        resolve(payload);
      } catch (error) {
        reject(Object.assign(error, { statusCode: 400 }));
      }
    });
    request.on("error", reject);
  });
}

function createServer(config, options = {}) {
  const open = options.openDb || openDb;
  const inFlight = new Map();
  function loadQuestions(composerId) {
    if (!inFlight.has(composerId)) {
      const pending = questions(config, composerId, open).finally(() => inFlight.delete(composerId));
      inFlight.set(composerId, pending);
    }
    return inFlight.get(composerId);
  }

  return http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://" + config.host + ":" + config.port);
    try {
      if (request.method === "OPTIONS") return send(response, 200, { status: "ok" });
      if (request.headers["x-cursor-question-minimap-token"] !== config.token) return send(response, 401, { error: "unauthorized" });
      if (request.method === "GET" && url.pathname === "/health") {
        return send(response, 200, {
          status: "ok",
          driver: "node:sqlite",
          diagnosticsEnabled: Boolean(config.diagnosticLogPath),
          diagnosticLogPath: config.diagnosticLogPath,
        });
      }
      if (request.method === "GET" && url.pathname === "/diagnostics/status") {
        const size = (file) => fs.statSync(file, { throwIfNoEntry: false })?.size || 0;
        return send(response, 200, {
          status: "ok",
          enabled: Boolean(config.diagnosticLogPath),
          path: config.diagnosticLogPath,
          size: size(config.diagnosticLogPath),
          backupSize: size(config.diagnosticLogPath + ".1"),
        });
      }
      if (request.method === "GET" && url.pathname === "/questions") {
        const composerId = url.searchParams.get("composerId");
        if (!composerId) return send(response, 400, { error: "composerId is required" });
        return send(response, 200, { status: "ok", composerId, source: "sqlite", questions: await loadQuestions(composerId) });
      }
      if (request.method !== "POST") return send(response, 404, { error: "not_found" });
      const payload = await bodyFrom(request);
      if (url.pathname === "/diagnostics") {
        if (payload.kind !== "layout") return send(response, 400, { error: "unsupported_diagnostic_kind" });
        return send(response, 200, { status: "ok", ...appendDiagnostics(config, payload.entries) });
      }
      if (url.pathname === "/resolve-composer" || url.pathname === "/questions-for-visible-bubbles") {
        const result = await resolveComposer(config, payload.visibleBubbleIds, payload.title || "", open);
        if (url.pathname === "/resolve-composer") return send(response, 200, result);
        return send(response, 200, {
          ...result,
          source: "sqlite",
          questions: result.status === "ok" ? await loadQuestions(result.composerId) : [],
        });
      }
      return send(response, 404, { error: "not_found" });
    } catch (error) {
      const status = error.statusCode || 500;
      send(response, status, { error: status === 400 || status === 413 ? error.message : "helper_error", message: String(error.message || error) });
    }
  });
}

function run(config) {
  const server = createServer(config);
  server.listen(config.port, config.host, () => {
    console.log("Cursor question minimap helper listening on http://" + config.host + ":" + config.port);
  });
  return server;
}

module.exports = { configFrom, openDb, withDb, questions, resolveComposer, appendDiagnostics, createServer, run };

if (require.main === module) {
  const configIndex = process.argv.indexOf("--config");
  if (configIndex < 0 || !process.argv[configIndex + 1]) {
    console.error("Use --config to run the helper.");
    process.exit(2);
  }
  run(configFrom(path.resolve(process.argv[configIndex + 1])));
}
