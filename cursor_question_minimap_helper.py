import argparse
import json
import re
import sqlite3
import time
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import NamedTuple
from urllib.parse import parse_qs, urlparse

BUBBLE_BATCH_SIZE = 32
DIAGNOSTIC_MAX_BODY_BYTES = 512 * 1024
DIAGNOSTIC_MAX_ENTRIES_PER_BATCH = 100
DIAGNOSTIC_MAX_ENTRY_BYTES = 64 * 1024
DIAGNOSTIC_DEFAULT_MAX_FILE_BYTES = 2 * 1024 * 1024



def open_readonly_connection(db_path):
    absolute = Path(db_path).resolve()
    uri = f"file:{absolute.as_posix()}?mode=ro"
    conn = sqlite3.connect(uri, uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def _loads_json_blob(value):
    if value is None:
        return None
    if isinstance(value, bytes):
        value = value.decode("utf-8")
    elif isinstance(value, memoryview):
        value = bytes(value).decode("utf-8")
    return json.loads(value)


def _read_json_by_key(conn, table, key):
    safe_table = table.replace('"', '""')
    row = conn.execute(
        f'SELECT value FROM "{safe_table}" WHERE key = ? LIMIT 1',
        (key,),
    ).fetchone()
    if row is None:
        return None
    return _loads_json_blob(row["value"])


def _with_sqlite_retry(callback, attempts=3, delay_seconds=0.05):
    last_error = None
    for attempt in range(1, attempts + 1):
        try:
            return callback()
        except sqlite3.OperationalError as exc:
            message = str(exc).lower()
            if "locked" not in message and "busy" not in message:
                raise
            last_error = exc
            if attempt == attempts:
                break
            time.sleep(delay_seconds * attempt)
    raise last_error


def _extract_rich_text(value):
    parts = []

    def visit(node):
        if isinstance(node, dict):
            text = node.get("text")
            if isinstance(text, str):
                parts.append(text)
            for key, child in node.items():
                if key != "text":
                    visit(child)
        elif isinstance(node, list):
            for child in node:
                visit(child)

    visit(value)
    return "".join(parts)


def _collapse_whitespace(text):
    if text is None:
        return ""
    return re.sub(r"\s+", " ", str(text)).strip()


def trim_display_text(text, max_chars=140):
    return _truncate_display(_collapse_whitespace(text), max_chars)


def _truncate_display(collapsed, max_chars):
    if max_chars is None or len(collapsed) <= max_chars:
        return collapsed
    if max_chars <= 3:
        return collapsed[:max_chars]
    return collapsed[: max_chars - 3] + "..."


def extract_bubble_text(bubble, header):
    bubble = bubble or {}
    header = header or {}

    text = _collapse_whitespace(bubble.get("text"))
    if text:
        return bubble.get("text")

    rich_text = _collapse_whitespace(_extract_rich_text(bubble.get("richText")))
    if rich_text:
        return rich_text

    return header.get("text", "")


def _load_composer_headers_from_conn(conn):
    data = _read_json_by_key(conn, "ItemTable", "composer.composerHeaders")
    composers = data.get("allComposers", []) if isinstance(data, dict) else []
    return [
        item
        for item in composers
        if isinstance(item, dict) and item.get("composerId")
    ]


def load_composer_headers(db_path):
    def load():
        conn = open_readonly_connection(db_path)
        try:
            return _load_composer_headers_from_conn(conn)
        finally:
            conn.close()

    return _with_sqlite_retry(load)


def _content_height_hint(text_length):
    return max(42, min(220, 42 + text_length // 3))


def _clamp_ratio(value):
    return max(0, min(1, value))


class _BubbleSummary(NamedTuple):
    text: str
    length: int
    simulated: bool


def _is_simulated_header(header):
    grouping = header.get("grouping")
    return isinstance(grouping, dict) and grouping.get("isSimulatedMsg")


def _text_summary(value, max_chars):
    text = _collapse_whitespace(value)
    return _BubbleSummary(_truncate_display(text, max_chars), len(text), text[:21].lower() == "<system_notification>")


def _read_bubble_batch(conn, prefix, headers, max_chars):
    keys = list(dict.fromkeys(
        prefix + str(h["bubbleId"]) for h in headers
        if isinstance(h, dict) and h.get("bubbleId") and not _is_simulated_header(h)
    ))
    bodies = {}
    if keys:
        placeholders = ", ".join("?" for _ in keys)
        rows = conn.execute(f"select a.key, a.value from cursorDiskKV a where a.key in ({placeholders})", keys)
        for row in rows:
            body = _loads_json_blob(row["value"])
            if isinstance(body, dict):
                text, length, simulated = _text_summary(body.get("text"), max_chars)
                if not length:
                    text, length, simulated = _text_summary(_extract_rich_text(body.get("richText")), max_chars)
                bodies[row["key"][len(prefix):]] = _BubbleSummary(text, length, simulated or bool(body.get("isSimulatedMsg")))
    return bodies


def load_user_questions(db_path, composer_id, max_text_chars=140):
    def load():
        conn = open_readonly_connection(db_path)
        try:
            data = _read_json_by_key(conn, "cursorDiskKV", f"composerData:{composer_id}")
            headers = data.get("fullConversationHeadersOnly") if isinstance(data, dict) else None
            if not isinstance(headers, list):
                return []
            questions = []
            weight = 0
            for start in range(0, len(headers), BUBBLE_BATCH_SIZE):
                batch = headers[start:start + BUBBLE_BATCH_SIZE]
                bodies = _read_bubble_batch(conn, f"bubbleId:{composer_id}:", batch, max_text_chars)
                for offset, header in enumerate(batch):
                    if not isinstance(header, dict) or _is_simulated_header(header):
                        continue
                    bubble_id = header.get("bubbleId")
                    body = bodies.get(str(bubble_id))
                    if body and body.simulated:
                        continue
                    text, length, simulated = body if body and body.length else _text_summary(header.get("text"), max_text_chars)
                    if simulated:
                        continue
                    hint = _content_height_hint(length)
                    if header.get("type") == 1 and bubble_id and body and text:
                        questions.append({
                            "bubbleId": bubble_id, "headerIndex": start + offset, "questionIndex": len(questions),
                            "text": text, "textLength": length, "contentHeightHint": hint, "scrollWeightBefore": weight,
                        })
                    weight += hint
            if questions:
                span = max(1, weight - questions[0]["contentHeightHint"] if len(questions) == 1
                           else questions[-1]["scrollWeightBefore"])
                for entry in questions:
                    entry["scrollWeightTotal"] = weight
                    entry["scrollRatioHint"] = _clamp_ratio(round(entry["scrollWeightBefore"] / span, 6))
            return questions
        finally:
            conn.close()

    return _with_sqlite_retry(load)


def _escape_like(value):
    return str(value).replace("!", "!!").replace("%", "!%").replace("_", "!_")


def _composer_id_from_bubble_key(key, bubble_id):
    prefix = "bubbleId:"
    suffix = f":{bubble_id}"
    if not key.startswith(prefix) or not key.endswith(suffix):
        return None
    return key[len(prefix): -len(suffix)]


def _resolve_by_title(headers, title):
    normalized_title = _collapse_whitespace(title).lower()
    if not normalized_title:
        return None

    matches = [
        header["composerId"]
        for header in headers
        if _collapse_whitespace(header.get("name")).lower() == normalized_title
    ]
    unique_matches = sorted(set(matches))
    if len(unique_matches) == 1:
        return {
            "status": "ok",
            "composerId": unique_matches[0],
            "method": "title",
        }
    if len(unique_matches) > 1:
        return {
            "status": "ambiguous",
            "candidateComposerIds": unique_matches,
            "method": "title",
        }
    return None


def resolve_composer_from_visible_bubbles(db_path, visible_bubble_ids, title=""):
    def resolve():
        conn = open_readonly_connection(db_path)
        try:
            composer_ids = set()
            visible = list(dict.fromkeys(str(value) for value in visible_bubble_ids or []))
            for start in range(0, len(visible), BUBBLE_BATCH_SIZE):
                batch = visible[start:start + BUBBLE_BATCH_SIZE]
                conditions = " or ".join("a.key like ? escape '!'" for _ in batch)
                patterns = [f"bubbleId:%:{_escape_like(bubble_id)}" for bubble_id in batch]
                rows = conn.execute(
                    "select a.key from cursorDiskKV a where a.key >= 'bubbleId:' and a.key < 'bubbleId;' "
                    f"and ({conditions})", patterns,
                )
                for row in rows:
                    for bubble_id in batch:
                        composer_id = _composer_id_from_bubble_key(row["key"], bubble_id)
                        if composer_id:
                            composer_ids.add(composer_id)

            if len(composer_ids) == 1:
                return {
                    "status": "ok",
                    "composerId": next(iter(composer_ids)),
                    "method": "visibleBubbleId",
                }
            if len(composer_ids) > 1:
                return {
                    "status": "ambiguous",
                    "candidateComposerIds": sorted(composer_ids),
                    "method": "visibleBubbleId",
                }

            headers = _load_composer_headers_from_conn(conn)
            title_result = _resolve_by_title(headers, title)
            if title_result:
                return title_result

            return {
                "status": "not_found",
                "candidateComposerIds": [],
                "method": "none",
            }
        finally:
            conn.close()

    return _with_sqlite_retry(resolve)


def append_diagnostic_entries(log_path, entries, max_file_bytes=DIAGNOSTIC_DEFAULT_MAX_FILE_BYTES):
    path = Path(log_path).resolve()
    serialized = []
    dropped = 0
    received_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    for entry in list(entries or [])[:DIAGNOSTIC_MAX_ENTRIES_PER_BATCH]:
        if not isinstance(entry, dict):
            dropped += 1
            continue
        line = json.dumps(
            {"serverReceivedAt": received_at, "entry": entry},
            ensure_ascii=False,
            separators=(",", ":"),
        ).encode("utf-8") + b"\n"
        if len(line) > DIAGNOSTIC_MAX_ENTRY_BYTES:
            dropped += 1
            continue
        serialized.append(line)

    if not serialized:
        return {
            "written": 0,
            "dropped": dropped,
            "rotated": False,
            "size": path.stat().st_size if path.exists() else 0,
        }

    payload = b"".join(serialized)
    path.parent.mkdir(parents=True, exist_ok=True)
    max_file_bytes = max(DIAGNOSTIC_MAX_ENTRY_BYTES, int(max_file_bytes))
    current_size = path.stat().st_size if path.exists() else 0
    rotated = current_size > 0 and current_size + len(payload) > max_file_bytes
    if rotated:
        backup = path.with_name(path.name + ".1")
        if backup.exists():
            backup.unlink()
        path.replace(backup)

    with open(path, "ab") as handle:
        handle.write(payload)

    return {
        "written": len(serialized),
        "dropped": dropped,
        "rotated": rotated,
        "size": path.stat().st_size,
    }


def load_config(path):
    config_path = Path(path).resolve()
    with open(config_path, "r", encoding="utf-8") as handle:
        raw = json.load(handle)
    db_path = raw.get("cursorGlobalStorageDb") or raw.get("db_path")
    token = raw.get("token")
    host = raw.get("host", "127.0.0.1")
    port = int(raw.get("port", 38457))
    diagnostic_log_path = raw.get("diagnosticLogPath") or str(
        config_path.with_name("cursor-question-minimap-diagnostics.jsonl")
    )
    diagnostic_max_file_bytes = int(
        raw.get("diagnosticMaxFileBytes", DIAGNOSTIC_DEFAULT_MAX_FILE_BYTES)
    )
    if not db_path:
        raise ValueError("config requires cursorGlobalStorageDb")
    if not token:
        raise ValueError("config requires token")
    return {
        "db_path": db_path,
        "token": token,
        "host": host,
        "port": port,
        "diagnostic_log_path": diagnostic_log_path,
        "diagnostic_max_file_bytes": diagnostic_max_file_bytes,
    }


def make_handler(config):
    db_path = config["db_path"]
    token = config["token"]
    diagnostic_log_path = config.get("diagnostic_log_path")
    diagnostic_max_file_bytes = config.get("diagnostic_max_file_bytes", DIAGNOSTIC_DEFAULT_MAX_FILE_BYTES)
    diagnostic_lock = threading.Lock()

    class QuestionMinimapHandler(BaseHTTPRequestHandler):
        server_version = "CursorQuestionMinimapHelper/0.1"

        def log_message(self, fmt, *args):
            return

        def _send_json(self, status, payload):
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            try:
                self.send_response(status)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Cursor-Question-Minimap-Token")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
                self.end_headers()
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
                # The renderer may be reloaded or cancel an obsolete request while
                # SQLite is still being read. This is expected and must not flood
                # the helper error log or affect later requests.
                return

        def _authorized(self):
            return self.headers.get("X-Cursor-Question-Minimap-Token") == token

        def _read_json_body(self):
            length = int(self.headers.get("Content-Length", "0") or "0")
            if length <= 0:
                return {}
            if length > DIAGNOSTIC_MAX_BODY_BYTES:
                raise ValueError("request_body_too_large")
            return json.loads(self.rfile.read(length).decode("utf-8"))

        def do_OPTIONS(self):
            self._send_json(200, {"status": "ok"})

        def do_GET(self):
            if not self._authorized():
                self._send_json(401, {"error": "unauthorized"})
                return
            parsed = urlparse(self.path)
            if parsed.path == "/health":
                self._send_json(200, {
                    "status": "ok",
                    "driver": "python:sqlite3",
                    "diagnosticsEnabled": bool(diagnostic_log_path),
                    "diagnosticLogPath": str(diagnostic_log_path or ""),
                })
                return
            if parsed.path == "/diagnostics/status":
                log_file = Path(diagnostic_log_path) if diagnostic_log_path else None
                backup_file = log_file.with_name(log_file.name + ".1") if log_file else None
                self._send_json(200, {
                    "status": "ok",
                    "enabled": bool(log_file),
                    "path": str(log_file or ""),
                    "size": log_file.stat().st_size if log_file and log_file.exists() else 0,
                    "backupSize": backup_file.stat().st_size if backup_file and backup_file.exists() else 0,
                })
                return
            if parsed.path == "/questions":
                query = parse_qs(parsed.query)
                composer_id = (query.get("composerId") or [""])[0]
                if not composer_id:
                    self._send_json(400, {"error": "composerId is required"})
                    return
                self._send_json(200, {
                    "status": "ok",
                    "composerId": composer_id,
                    "source": "sqlite",
                    "questions": load_user_questions(db_path, composer_id),
                })
                return
            self._send_json(404, {"error": "not_found"})

        def do_POST(self):
            if not self._authorized():
                self._send_json(401, {"error": "unauthorized"})
                return
            parsed = urlparse(self.path)
            try:
                body = self._read_json_body()
            except json.JSONDecodeError:
                self._send_json(400, {"error": "invalid_json"})
                return
            except ValueError:
                self._send_json(413, {"error": "request_body_too_large"})
                return
            if not isinstance(body, dict):
                self._send_json(400, {"error": "invalid_json_object"})
                return
            if parsed.path == "/diagnostics":
                if not diagnostic_log_path:
                    self._send_json(503, {"error": "diagnostics_disabled"})
                    return
                if body.get("kind") != "layout":
                    self._send_json(400, {"error": "unsupported_diagnostic_kind"})
                    return
                entries = body.get("entries")
                if not isinstance(entries, list):
                    self._send_json(400, {"error": "entries_must_be_an_array"})
                    return
                if len(entries) > DIAGNOSTIC_MAX_ENTRIES_PER_BATCH:
                    self._send_json(400, {"error": "too_many_entries"})
                    return
                try:
                    with diagnostic_lock:
                        result = append_diagnostic_entries(
                            diagnostic_log_path,
                            entries,
                            diagnostic_max_file_bytes,
                        )
                except OSError as exc:
                    self._send_json(500, {
                        "error": "diagnostic_write_failed",
                        "message": str(exc),
                    })
                    return
                self._send_json(200, {
                    "status": "ok",
                    **result,
                })
                return
            if parsed.path == "/resolve-composer":
                result = resolve_composer_from_visible_bubbles(
                    db_path,
                    body.get("visibleBubbleIds", []),
                    body.get("title", ""),
                )
                self._send_json(200, result)
                return
            if parsed.path == "/questions-for-visible-bubbles":
                result = resolve_composer_from_visible_bubbles(
                    db_path,
                    body.get("visibleBubbleIds", []),
                    body.get("title", ""),
                )
                if result.get("status") != "ok":
                    self._send_json(200, {**result, "source": "sqlite", "questions": []})
                    return
                composer_id = result["composerId"]
                self._send_json(200, {
                    **result,
                    "source": "sqlite",
                    "questions": load_user_questions(db_path, composer_id),
                })
                return
            self._send_json(404, {"error": "not_found"})

    return QuestionMinimapHandler


def run_server(config):
    server = ThreadingHTTPServer((config["host"], config["port"]), make_handler(config))
    print(f"Cursor question minimap helper listening on http://{config['host']}:{config['port']}", flush=True)
    server.serve_forever()


def main(argv=None):
    parser = argparse.ArgumentParser(description="Read Cursor composer questions from SQLite.")
    parser.add_argument("--db", help="Path to Cursor state.vscdb")
    parser.add_argument("--composer-id", help="Composer ID to read")
    parser.add_argument("--config", help="Path to helper JSON configuration")
    args = parser.parse_args(argv)

    if args.config:
        run_server(load_config(args.config))
        return 0

    if args.db and args.composer_id:
        questions = load_user_questions(args.db, args.composer_id)
        print(json.dumps(questions, ensure_ascii=False, indent=2))
        return 0

    parser.error("Use --config to run the helper or --db plus --composer-id to print questions")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
