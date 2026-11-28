import json
import http.client
import sqlite3
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import cursor_question_minimap_helper as helper_module
from cursor_question_minimap_helper import (
    load_composer_headers,
    load_user_questions,
    make_handler,
    open_readonly_connection,
    resolve_composer_from_visible_bubbles,
    trim_display_text,
)


def write_json(cur, table, key, value):
    cur.execute(
        f"INSERT INTO {table}(key, value) VALUES (?, ?)",
        (key, json.dumps(value, ensure_ascii=False)),
    )


class HelperSqliteParserTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "state.vscdb"
        conn = sqlite3.connect(self.db_path)
        cur = conn.cursor()
        cur.execute("CREATE TABLE ItemTable(key TEXT PRIMARY KEY, value BLOB)")
        cur.execute("CREATE TABLE cursorDiskKV(key TEXT PRIMARY KEY, value BLOB)")
        write_json(cur, "ItemTable", "composer.composerHeaders", {
            "allComposers": [
                {
                    "composerId": "composer-a",
                    "name": "Optimize virtual list scroll sync",
                    "subtitle": "feature branch",
                    "updatedAt": 100,
                },
                {
                    "composerId": "composer-b",
                    "name": "Duplicate title",
                    "subtitle": "older",
                    "updatedAt": 50,
                },
            ]
        })
        write_json(cur, "cursorDiskKV", "composerData:composer-a", {
            "fullConversationHeadersOnly": [
                {"bubbleId": "q-1", "type": 1, "text": "fallback first"},
                {"bubbleId": "a-1", "type": 2, "text": "assistant answer"},
                {
                    "bubbleId": "sys-1",
                    "type": 1,
                    "grouping": {"isSimulatedMsg": True, "isRenderable": True},
                },
                {"bubbleId": "q-2", "type": 1, "text": "fallback second"},
                {"bubbleId": "a-2", "type": 2, "text": "short assistant"},
                {"bubbleId": "q-3", "type": 1, "text": "fallback third"},
                {"bubbleId": "tool-1", "type": 3, "text": "tool output"},
                {"bubbleId": "q-missing", "type": 1, "text": "missing body"},
            ]
        })
        write_json(cur, "cursorDiskKV", "composerData:composer-b", {
            "fullConversationHeadersOnly": [
                {"bubbleId": "q-b", "type": 1, "text": "other question"},
            ]
        })
        write_json(cur, "cursorDiskKV", "bubbleId:composer-a:q-1", {
            "bubbleId": "q-1",
            "type": 1,
            "text": "  First question\nwith whitespace  ",
        })
        write_json(cur, "cursorDiskKV", "bubbleId:composer-a:a-1", {
            "bubbleId": "a-1",
            "type": 2,
            "text": "assistant long answer " + ("details " * 120),
        })
        write_json(cur, "cursorDiskKV", "bubbleId:composer-a:sys-1", {
            "bubbleId": "sys-1",
            "type": 1,
            "isSimulatedMsg": True,
            "text": "<system_notification>task finished</system_notification><user_query>ignore</user_query>",
        })
        write_json(cur, "cursorDiskKV", "bubbleId:composer-a:q-2", {
            "bubbleId": "q-2",
            "type": 1,
            "richText": {
                "root": {
                    "children": [
                        {"children": [{"text": "Second "}, {"text": "question"}]},
                    ]
                }
            },
        })
        write_json(cur, "cursorDiskKV", "bubbleId:composer-a:a-2", {
            "bubbleId": "a-2",
            "type": 2,
            "text": "short reply",
        })
        write_json(cur, "cursorDiskKV", "bubbleId:composer-a:q-3", {
            "bubbleId": "q-3",
            "type": 1,
            "text": "Third question",
        })
        write_json(cur, "cursorDiskKV", "bubbleId:composer-b:q-b", {
            "bubbleId": "q-b",
            "type": 1,
            "text": "Other composer question",
        })
        conn.commit()
        conn.close()

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_trim_display_text_collapses_whitespace_and_limits_length(self):
        text = trim_display_text(" alpha\n  beta\tgamma " + ("x" * 200), max_chars=23)
        self.assertEqual(text, "alpha beta gamma xxx...")

    def test_load_composer_headers_reads_all_composers(self):
        headers = load_composer_headers(self.db_path)
        self.assertEqual([item["composerId"] for item in headers], ["composer-a", "composer-b"])

    def test_load_user_questions_filters_human_messages_in_order(self):
        questions = load_user_questions(self.db_path, "composer-a")
        self.assertEqual([item["bubbleId"] for item in questions], ["q-1", "q-2", "q-3"])
        self.assertEqual([item["questionIndex"] for item in questions], [0, 1, 2])
        self.assertEqual([item["headerIndex"] for item in questions], [0, 3, 5])
        self.assertEqual(questions[0]["text"], "First question with whitespace")
        self.assertEqual(questions[1]["text"], "Second question")
        self.assertEqual(questions[2]["text"], "Third question")
        self.assertNotIn("assistant answer", json.dumps(questions))
        self.assertNotIn("system_notification", json.dumps(questions))
        self.assertNotIn("tool output", json.dumps(questions))

    def test_load_user_questions_includes_weighted_scroll_ratios(self):
        questions = load_user_questions(self.db_path, "composer-a")
        ratios = [item["scrollRatioHint"] for item in questions]
        self.assertEqual(ratios[0], 0)
        self.assertEqual(ratios[-1], 1)
        self.assertGreater(ratios[1], 0.65)
        self.assertLess(ratios[1], 0.9)

    def test_load_user_questions_preserves_leading_offset_for_first_question(self):
        conn = sqlite3.connect(self.db_path)
        cur = conn.cursor()
        write_json(cur, "cursorDiskKV", "composerData:composer-leading", {
            "fullConversationHeadersOnly": [
                {"bubbleId": "lead-1", "type": 2, "text": "leading context " + ("details " * 80)},
                {"bubbleId": "lead-q-1", "type": 1, "text": "fallback leading first"},
                {"bubbleId": "lead-a-1", "type": 2, "text": "middle answer"},
                {"bubbleId": "lead-q-2", "type": 1, "text": "fallback leading second"},
            ]
        })
        write_json(cur, "cursorDiskKV", "bubbleId:composer-leading:lead-q-1", {
            "bubbleId": "lead-q-1",
            "type": 1,
            "text": "Leading first question",
        })
        write_json(cur, "cursorDiskKV", "bubbleId:composer-leading:lead-q-2", {
            "bubbleId": "lead-q-2",
            "type": 1,
            "text": "Leading second question",
        })
        conn.commit()
        conn.close()

        questions = load_user_questions(self.db_path, "composer-leading")
        self.assertEqual([item["bubbleId"] for item in questions], ["lead-q-1", "lead-q-2"])
        self.assertGreater(questions[0]["scrollRatioHint"], 0)
        self.assertLess(questions[0]["scrollRatioHint"], questions[1]["scrollRatioHint"])
        self.assertEqual(questions[1]["scrollRatioHint"], 1)

    def test_resolve_composer_prefers_visible_bubble_ids(self):
        result = resolve_composer_from_visible_bubbles(
            self.db_path,
            visible_bubble_ids=["q-2"],
            title="Wrong title",
        )
        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["composerId"], "composer-a")
        self.assertEqual(result["method"], "visibleBubbleId")

    def test_resolve_composer_falls_back_to_title(self):
        result = resolve_composer_from_visible_bubbles(
            self.db_path,
            visible_bubble_ids=[],
            title="Optimize virtual list scroll sync",
        )
        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["composerId"], "composer-a")
        self.assertEqual(result["method"], "title")

    def test_open_readonly_connection_rejects_writes(self):
        conn = open_readonly_connection(self.db_path)
        with self.assertRaises(sqlite3.OperationalError):
            conn.execute("CREATE TABLE should_fail(id INTEGER)")
        conn.close()

    def test_load_user_questions_retries_locked_database_once(self):
        original = helper_module.open_readonly_connection
        calls = {"count": 0}

        def flaky_open(db_path):
            calls["count"] += 1
            if calls["count"] == 1:
                raise sqlite3.OperationalError("database is locked")
            return original(db_path)

        helper_module.open_readonly_connection = flaky_open
        try:
            questions = helper_module.load_user_questions(self.db_path, "composer-a")
        finally:
            helper_module.open_readonly_connection = original

        self.assertEqual(calls["count"], 2)
        self.assertEqual([item["bubbleId"] for item in questions], ["q-1", "q-2", "q-3"])


class HelperHttpApiTests(unittest.TestCase):
    def setUp(self):
        self.parser_fixture = HelperSqliteParserTests()
        self.parser_fixture.setUp()
        self.db_path = self.parser_fixture.db_path
        self.diagnostic_log_path = Path(self.parser_fixture.temp_dir.name) / "diagnostics.jsonl"
        config = {
            "db_path": str(self.db_path),
            "token": "secret-token",
            "diagnostic_log_path": str(self.diagnostic_log_path),
            "diagnostic_max_file_bytes": 128 * 1024,
        }
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(config))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_address[1]

    def tearDown(self):
        self.server.shutdown()
        self.thread.join(timeout=3)
        self.server.server_close()
        self.parser_fixture.tearDown()

    def request(self, method, path, body=None, token="secret-token"):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        headers = {}
        if token is not None:
            headers["X-Cursor-Question-Minimap-Token"] = token
        if body is not None:
            body = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        conn.request(method, path, body=body, headers=headers)
        response = conn.getresponse()
        payload = response.read().decode("utf-8")
        conn.close()
        return response.status, json.loads(payload)

    def test_health_requires_valid_token(self):
        status, payload = self.request("GET", "/health", token="wrong")
        self.assertEqual(status, 401)
        self.assertEqual(payload["error"], "unauthorized")

        status, payload = self.request("GET", "/health")
        self.assertEqual(status, 200)
        self.assertEqual(payload["status"], "ok")

    def test_resolve_composer_endpoint(self):
        status, payload = self.request("POST", "/resolve-composer", {
            "visibleBubbleIds": ["q-2"],
            "title": "Wrong title",
        })
        self.assertEqual(status, 200)
        self.assertEqual(payload["composerId"], "composer-a")
        self.assertEqual(payload["method"], "visibleBubbleId")

    def test_questions_endpoint_returns_only_user_questions(self):
        status, payload = self.request("GET", "/questions?composerId=composer-a")
        self.assertEqual(status, 200)
        self.assertEqual(payload["status"], "ok")
        self.assertEqual(payload["composerId"], "composer-a")
        self.assertEqual(payload["source"], "sqlite")
        self.assertEqual([item["bubbleId"] for item in payload["questions"]], ["q-1", "q-2", "q-3"])

    def test_questions_for_visible_bubbles_combines_resolution_and_questions(self):
        status, payload = self.request("POST", "/questions-for-visible-bubbles", {
            "visibleBubbleIds": ["q-1"],
            "title": "Wrong title",
        })
        self.assertEqual(status, 200)
        self.assertEqual(payload["composerId"], "composer-a")
        self.assertEqual(len(payload["questions"]), 3)


    def test_diagnostics_endpoint_persists_layout_batch(self):
        entry = {
            "schemaVersion": 1,
            "type": "layout",
            "sequence": 7,
            "calculation": {"left": 1074, "viewportLeft": 1378},
            "suspicious": ["agent-scroller-right-inside-viewport"],
        }
        status, payload = self.request("POST", "/diagnostics", {
            "kind": "layout",
            "rendererVersion": "0.5.23",
            "entries": [entry],
        })
        self.assertEqual(status, 200)
        self.assertEqual(payload["status"], "ok")
        self.assertEqual(payload["written"], 1)
        self.assertTrue(self.diagnostic_log_path.exists())

        lines = self.diagnostic_log_path.read_text(encoding="utf-8").splitlines()
        persisted = json.loads(lines[-1])
        self.assertEqual(persisted["entry"]["sequence"], 7)
        self.assertEqual(
            persisted["entry"]["suspicious"],
            ["agent-scroller-right-inside-viewport"],
        )

        status, diagnostics = self.request("GET", "/diagnostics/status")
        self.assertEqual(status, 200)
        self.assertEqual(diagnostics["status"], "ok")
        self.assertEqual(Path(diagnostics["path"]), self.diagnostic_log_path)
        self.assertGreater(diagnostics["size"], 0)


if __name__ == "__main__":
    unittest.main()
